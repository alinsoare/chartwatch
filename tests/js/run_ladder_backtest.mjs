/* Ladder backtest harness tests (exit mode). Dev-time only; run: node tests/js/run_ladder_backtest.mjs */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeLadders } from "../../web/reports/ladder.js";
import { computeRankings } from "../../web/reports/rank.js";
import { defaultSettings } from "../../web/reports/settings.js";
import { scoreInstrument } from "../../web/screener/score.js";
import { STATIC_SCHEDULE } from "../../tools/ladder_static_schedule.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HARNESS = path.join(HERE, "..", "..", "tools", "ladder_backtest.mjs");
const GOLDEN = path.join(HERE, "..", "fixtures", "ladder_backtest", "default.json");

// The golden argument tuple, defined once: [ticker, maxEntries, signal, closeAtEnd, startDate].
const GOLDEN_ARGS = ["SYNTH", "10", "monday", "0", "2026-01-01"];

const POINT_SIZE = 0.01;
const BAR_COUNT = 900;
// 2024-01-01 (a Monday) 00:00 UTC; ~730 bars of warm-up precede 2026-01-01.
const FIRST_TIME = 1_704_067_200;
const DAY = 86_400;

let failures = 0;

function checkTrue(name, condition) {
  if (!condition) {
    failures += 1;
    console.error(`FAIL ${name}`);
  }
}

/** Deterministic oscillating daily bars (no randomness). */
function makeSyntheticBars(count = BAR_COUNT) {
  const bars = [];
  let prevClose = 100;
  for (let i = 0; i < count; i++) {
    const close =
      100 + 0.03 * i + 14 * Math.sin(i / 9) + 5 * Math.sin(i / 3.1) + 2 * Math.cos(i / 1.7);
    const open = prevClose;
    const high = Math.max(open, close) + 1.2 + 0.5 * Math.abs(Math.sin(i * 1.3));
    const low = Math.min(open, close) - 1.2 - 0.5 * Math.abs(Math.cos(i * 0.9));
    bars.push({ time: FIRST_TIME + i * DAY, open, high, low, close });
    prevClose = close;
  }
  return bars;
}

const bars = makeSyntheticBars();

if (process.argv[2] === "--bars-out") {
  // Helper used once to capture the golden fixture from the unmodified harness.
  fs.writeFileSync(process.argv[3], JSON.stringify(bars));
  process.exit(0);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chartwatch-ladder-backtest-"));
const barsPath = path.join(tmpDir, "bars.json");
fs.writeFileSync(barsPath, JSON.stringify(bars));

function runHarness(exitMode) {
  const [ticker, maxEntries, signal, closeAtEnd, startDate] = GOLDEN_ARGS;
  const args = [HARNESS, ticker, barsPath, maxEntries, signal, closeAtEnd, startDate];
  if (exitMode !== undefined) args.push(exitMode);
  const res = spawnSync(process.execPath, args, {
    encoding: "utf8",
    timeout: 60_000,
    input: "",
  });
  return res;
}

function parseOut(res) {
  try {
    return JSON.parse(res.stdout);
  } catch {
    return null;
  }
}

function macdExitAsOf(closeDate) {
  const end = bars.findIndex(
    (b) => new Date(b.time * 1000).toISOString().slice(0, 10) === closeDate,
  );
  if (end < 0) return undefined;
  return scoreInstrument({
    enabled: true,
    seriesByTimeframe: { h1: [], d1: bars.slice(0, end + 1) },
    pointSize: POINT_SIZE,
  }).macdExit;
}

function isoDay(bar) {
  return new Date(bar.time * 1000).toISOString().slice(0, 10);
}

/**
 * Independent oracle: rebuild one entry's ladder day by day with the real
 * production modules (computeRankings / computeLadders), from the entry's
 * recorded open date and base price, and report each day on which the active
 * rung's TP is reached (before the entry's recorded close, and on it).
 * Rung adds follow the real recommendation, exactly as the live ladder does.
 */
function replayEntry(entry) {
  const settings = { ...defaultSettings(), ...STATIC_SCHEDULE };
  const openIdx = bars.findIndex((b) => isoDay(b) === entry.openDate);
  const closeIdx = bars.findIndex((b) => isoDay(b) === entry.closeDate);
  if (openIdx < 0 || closeIdx <= openIdx) return null;
  const legs = [
    {
      ticker: "SYNTH",
      name: "SYNTH",
      category: "ETF",
      direction: "long",
      positionId: "1",
      volume: STATIC_SCHEDULE.rungAmountsEur[0] / entry.basePrice,
      openPrice: entry.basePrice,
      currentPrice: entry.basePrice,
      openAt: new Date(bars[openIdx].time * 1000),
    },
  ];
  const reachedDays = [];
  let atClose = null;
  for (let i = openIdx + 1; i <= closeIdx; i++) {
    const price = bars[i].close;
    const today = new Date(bars[i].time * 1000);
    for (const leg of legs) leg.currentPrice = price;
    const parsed = {
      metadata: { asOf: today, equity: null, equityUndeterminable: true },
      closedTrades: [],
      openLegs: legs,
    };
    const lad = computeLadders(parsed, computeRankings(parsed), settings)[0];
    if (lad.levels[lad.activeRung - 1].reached) {
      reachedDays.push(isoDay(bars[i]));
      if (i === closeIdx) atClose = { activeRung: lad.activeRung, rungs: legs.length };
    }
    if (i < closeIdx && lad.recommendation && lad.recommendation.tier === lad.activeRung + 1) {
      const rungIdx = lad.recommendation.tier - 1;
      legs.push({
        ticker: "SYNTH",
        name: "SYNTH",
        category: "ETF",
        direction: "long",
        positionId: String(legs.length + 1),
        volume: STATIC_SCHEDULE.rungAmountsEur[rungIdx] / price,
        openPrice: price,
        currentPrice: price,
        openAt: today,
      });
    }
  }
  return { reachedDays, atClose };
}

try {
  // Generator sanity: enough bars, covers the startDate.
  checkTrue("generator has >= 300 bars", bars.length >= 300);
  checkTrue(
    "generator covers startDate",
    bars.some((b) => new Date(b.time * 1000) >= new Date("2026-01-01T00:00:00Z")),
  );

  // 5.2 default run: exitMode "tp" and equal to the golden once that key is removed.
  const defRes = runHarness(undefined);
  checkTrue("default run exits 0", defRes.status === 0);
  const defStdout = defRes.stdout;
  const def = parseOut(defRes);
  checkTrue("default run prints JSON", def !== null);
  if (def) {
    checkTrue('default run carries exitMode "tp"', def.exitMode === "tp");
    delete def.exitMode;
    const golden = JSON.parse(fs.readFileSync(GOLDEN, "utf8"));
    checkTrue("default run deep-equals golden", JSON.stringify(def) === JSON.stringify(golden));
    checkTrue(
      "golden has at least one success",
      golden.closedEntries.some((e) => e.status === "success"),
    );
  }

  // Explicit "tp" is identical to the default.
  const tpRes = runHarness("tp");
  const tp = parseOut(tpRes);
  checkTrue("explicit tp run exits 0", tpRes.status === 0);
  checkTrue("explicit tp output is byte-identical to default", tpRes.stdout === defStdout);
  checkTrue('explicit tp run carries exitMode "tp"', tp !== null && tp.exitMode === "tp");

  // 5.2 tp-macd run.
  const macdRes = runHarness("tp-macd");
  checkTrue("tp-macd run exits 0", macdRes.status === 0);
  const macd = parseOut(macdRes);
  checkTrue("tp-macd run prints JSON", macd !== null);
  if (macd) {
    checkTrue('tp-macd run carries exitMode "tp-macd"', macd.exitMode === "tp-macd");
    const successes = macd.closedEntries.filter((e) => e.status === "success");
    checkTrue("tp-macd has at least one success", successes.length >= 1);
    for (const e of successes) {
      checkTrue(
        `tp-macd success ${e.closeDate} has macdExit true`,
        macdExitAsOf(e.closeDate) === true,
      );
      // Independently recomputed: the active rung is TP reached on the close
      // day (same rung count as recorded), and the ladder closed on the FIRST
      // day that is both TP reached and macdExit true.
      const replay = replayEntry(e);
      checkTrue(`tp-macd success ${e.closeDate} replays`, replay !== null);
      if (replay) {
        checkTrue(
          `tp-macd success ${e.closeDate} has the active rung TP reached`,
          replay.atClose !== null,
        );
        checkTrue(
          `tp-macd success ${e.closeDate} replays the recorded rung state`,
          replay.atClose !== null &&
            replay.atClose.activeRung === e.rungAtClose &&
            replay.atClose.rungs === e.rungsUsed,
        );
        checkTrue(
          `tp-macd success ${e.closeDate} is the first TP-reached day with macdExit`,
          replay.reachedDays.filter((d) => macdExitAsOf(d) === true)[0] === e.closeDate,
        );
      }
    }
    // The ongoing entry (if any) must not have a TP-reached day with macdExit
    // true: the ladder would have closed on that day. Replayed like a success,
    // with the as-of date standing in for the close date.
    if (macd.ongoing) {
      const replay = replayEntry({ ...macd.ongoing, closeDate: macd.ongoing.asOfDate });
      checkTrue("tp-macd ongoing entry replays", replay !== null);
      if (replay) {
        checkTrue(
          "tp-macd ongoing entry has no TP-reached day with macdExit true",
          replay.reachedDays.every((d) => macdExitAsOf(d) !== true),
        );
      }
    }
    // The MACD gate must actually bite: the default run closes at least once
    // on a day where macdExit is not true.
    if (tp) {
      const gated = tp.closedEntries.some(
        (e) => e.status === "success" && macdExitAsOf(e.closeDate) !== true,
      );
      checkTrue("default run has a TP close without macdExit (gate is meaningful)", gated);
    }
  }

  // Short history: with no score gate (signal "monday") an entry opens on the
  // first Monday, and a TP-reached day can fall before MACD history exists.
  // There macdExit is null, so tp-macd must keep the ladder open.
  const shortBars = Array.from({ length: 30 }, (_, i) => {
    const close = 100 * 1.03 ** i;
    const open = i === 0 ? 100 : 100 * 1.03 ** (i - 1);
    return {
      time: FIRST_TIME + i * DAY,
      open,
      high: Math.max(open, close) * 1.005,
      low: Math.min(open, close) * 0.995,
      close,
    };
  });
  const shortPath = path.join(tmpDir, "short-bars.json");
  fs.writeFileSync(shortPath, JSON.stringify(shortBars));
  // Args: ticker, bars, maxEntries, signal, closeAtEnd, startDate, exitMode.
  const runShort = (exitMode) =>
    spawnSync(
      process.execPath,
      [HARNESS, "SYNTH", shortPath, "1", "monday", "0", "2024-01-01", exitMode],
      { encoding: "utf8", timeout: 60_000, input: "" },
    );
  const shortTp = parseOut(runShort("tp"));
  const shortMacd = parseOut(runShort("tp-macd"));
  checkTrue("short-history tp run prints JSON", shortTp !== null);
  checkTrue("short-history tp-macd run prints JSON", shortMacd !== null);
  if (shortTp && shortMacd) {
    const tpSuccess = shortTp.closedEntries.find((e) => e.status === "success");
    checkTrue("short-history tp run closes on a TP-reached day", tpSuccess !== undefined);
    if (tpSuccess) {
      const closeIdx = shortBars.findIndex(
        (b) => new Date(b.time * 1000).toISOString().slice(0, 10) === tpSuccess.closeDate,
      );
      const macdAtClose = scoreInstrument({
        enabled: true,
        seriesByTimeframe: { h1: [], d1: shortBars.slice(0, closeIdx + 1) },
        pointSize: POINT_SIZE,
      }).macdExit;
      checkTrue("short-history TP close has macdExit null (insufficient)", macdAtClose === null);
    }
    checkTrue(
      "short-history tp-macd never closes without macdExit true",
      shortMacd.closedEntries.every((e) => e.status !== "success"),
    );
    checkTrue("short-history tp-macd keeps the ladder open", shortMacd.ongoing !== null);
  }

  // 5.2 unknown exit mode is refused.
  const badRes = runHarness("macd-only");
  checkTrue("macd-only exits non-zero", badRes.status !== null && badRes.status !== 0);
  checkTrue("macd-only stderr names tp", /\btp\b/.test(badRes.stderr));
  checkTrue("macd-only stderr names tp-macd", badRes.stderr.includes("tp-macd"));
  checkTrue("macd-only stdout is empty", badRes.stdout === "");
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("all ladder backtest checks pass");
