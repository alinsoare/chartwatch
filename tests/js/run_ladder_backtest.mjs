/* Ladder backtest harness tests (exit mode). Dev-time only; run: node tests/js/run_ladder_backtest.mjs */

import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { computeLadders } from "../../tools/ladder/ladder.js";
import { computeRankings } from "../../web/reports/rank.js";
import { defaultSettings } from "../../tools/ladder/settings.js";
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
 * Independent oracle: rebuild one entry's ladder day by day with the frozen
 * engine in tools/ladder/ and the live computeRankings, from the entry's
 * recorded open date and base price, and report each day on which the active
 * rung's TP is reached (before the entry's recorded close, and on it).
 * Rung adds follow the engine's own recommendation.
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

// The frozen engine and its settings live under tools/ladder/; the harness takes only
// computeRankings from the page, and the page never imports from tools/.
//
// The import graph comes from Node's own resolver, not a text scan. A child process
// registers a resolve hook and imports every scanned file behind a synthetic entry
// whose first dependency throws: linking resolves the whole static graph (imports
// and re-exports) before anything evaluates, and evaluation then stops before any
// tool body runs, so no backtest executes; dynamic import() is covered by a token
// check below. web/ modules are browser code with no side effects in Node, so they
// are then evaluated as well; that pass blocks any load from tools/ and must complete
// for every module except one needing a DOM or the known missing engine.
// rank.js is served to harness files through a shim exporting only computeRankings,
// so taking any other name fails to link. The shim also star-exports a sentinel name;
// a second halted entry per harness file imports that name, and it links only when
// the file star-re-exports rank.js. A namespace import (import * as / export * as)
// of rank.js is not detectable this way and is rejected by a token check. A relative import whose target is missing
// is stubbed so the rest of the graph still links, and its intended path is judged;
// every missing relative import is a failure.
{
  const ROOT = path.join(HERE, "..", "..");
  const listSources = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) return ent.name === "node_modules" ? [] : listSources(full);
      return /\.m?js$/.test(ent.name) ? [full] : [];
    });
  const lc = (p) => p.toLowerCase();
  const under = (p, ...parts) => lc(p).startsWith(lc(path.join(ROOT, ...parts) + path.sep));
  const isHarness = (p) =>
    under(p, "tools") || (under(p, "tests", "js") && /^run_ladder_.*\.mjs$/i.test(path.basename(p)));
  const rankPath = path.join(ROOT, "web", "reports", "rank.js");
  const rel = (f) => path.relative(ROOT, f);

  checkTrue("engine lives at tools/ladder/ladder.js", fs.existsSync(path.join(ROOT, "tools", "ladder", "ladder.js")));
  checkTrue("ladder settings live at tools/ladder/settings.js", fs.existsSync(path.join(ROOT, "tools", "ladder", "settings.js")));
  checkTrue("engine no longer at web/reports/ladder.js", !fs.existsSync(path.join(ROOT, "web", "reports", "ladder.js")));

  const CHILD = String.raw`
import fs from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
const { root, rankPath, entries } = JSON.parse(process.argv[1]);
const lc = (p) => p.toLowerCase();
const sep = root.includes("\\") ? "\\" : "/";
const under = (p, ...parts) => lc(p).startsWith(lc([root, ...parts].join(sep) + sep));
const isHarness = (p) =>
  under(p, "tools") || (under(p, "tests", "js") && /^run_ladder_.*\.mjs$/i.test(p.split(sep).pop()));
const toPath = (u) => { try { return u && u.startsWith("file:") ? fileURLToPath(u) : null; } catch { return null; } };
const edges = [];
let rankUrl = null;
let evaluatingWeb = false;
registerHooks({
  resolve(spec, ctx, next) {
    if (/^chartwatch-(halt|star|entry|star-entry|missing):/.test(spec)) return { url: spec, shortCircuit: true };
    let r;
    try {
      r = next(spec, ctx);
    } catch (err) {
      const intended = err?.code === "ERR_MODULE_NOT_FOUND" && /^(\.{1,2}\/|\/|file:)/.test(spec) && ctx.parentURL ? new URL(spec, ctx.parentURL).href : null;
      if (!intended) throw err;
      edges.push([toPath(ctx.parentURL) ?? ctx.parentURL, toPath(intended) ?? intended, spec]);
      return { url: "chartwatch-missing:" + encodeURIComponent(intended), format: "module", shortCircuit: true };
    }
    const parent = toPath(ctx.parentURL);
    const child = toPath(r.url);
    edges.push([parent ?? ctx.parentURL ?? null, child ?? r.url, null]);
    if (evaluatingWeb && child && under(child, "tools")) return { url: "chartwatch-halt:", shortCircuit: true };
    if (parent && child && isHarness(parent) && lc(child) === lc(rankPath)) {
      rankUrl = r.url;
      return { ...r, url: "chartwatch-rank:", format: "module", shortCircuit: true };
    }
    return r;
  },
  load(url, ctx, next) {
    if (url.startsWith("chartwatch-missing:")) return { format: "module", source: "", shortCircuit: true };
    if (url === "chartwatch-halt:") return { format: "module", source: "throw new Error('__halt__');", shortCircuit: true };
    if (url === "chartwatch-rank:")
      return {
        format: "module",
        source: "export { computeRankings } from " + JSON.stringify(rankUrl) + '; export * from "chartwatch-star:";',
        shortCircuit: true,
      };
    if (url === "chartwatch-star:") return { format: "module", source: "export const __chartwatch_star__ = 1;", shortCircuit: true };
    if (url.startsWith("chartwatch-star-entry:")) {
      const target = decodeURIComponent(url.slice("chartwatch-star-entry:".length));
      return {
        format: "module",
        source: 'import "chartwatch-halt:";\nimport { __chartwatch_star__ } from ' + JSON.stringify(target) + ";",
        shortCircuit: true,
      };
    }
    if (url.startsWith("chartwatch-entry:")) {
      const target = decodeURIComponent(url.slice("chartwatch-entry:".length));
      return { format: "module", source: 'import "chartwatch-halt:";\nimport ' + JSON.stringify(target) + ";", shortCircuit: true };
    }
    return next(url, ctx);
  },
});
const errors = [];
for (const [file, url] of entries) {
  try {
    await import("chartwatch-entry:" + encodeURIComponent(url));
    errors.push([file, "evaluated past the halt"]);
  } catch (err) {
    if (err?.message !== "__halt__") errors.push([file, String(err?.name) + ": " + String(err?.message ?? err)]);
  }
}
const starred = [];
for (const [file, url] of entries) {
  if (!isHarness(fileURLToPath(url))) continue;
  try {
    await import("chartwatch-star-entry:" + encodeURIComponent(url));
    starred.push(file);
  } catch (err) {
    if (err?.message === "__halt__") starred.push(file);
  }
}
const evalErrors = [];
const webToTools = edges.some(([p, c]) => typeof p === "string" && typeof c === "string" && under(p, "web") && under(c, "tools"));
if (!webToTools) {
  evaluatingWeb = true;
  for (const [file, url] of entries) {
    if (!under(fileURLToPath(url), "web")) continue;
    try {
      await import(url);
    } catch (err) {
      evalErrors.push([file, String(err?.name) + ": " + String(err?.message ?? err)]);
    }
  }
}
fs.writeSync(1, JSON.stringify({ edges, errors, starred, evalErrors, webToTools }));
process.exit(0);
`;
  const scanned = [
    ...listSources(path.join(ROOT, "tools")),
    ...listSources(path.join(ROOT, "web")),
    ...listSources(path.join(ROOT, "tests", "js")),
  ];
  const payload = {
    root: ROOT,
    rankPath,
    entries: scanned.map((f) => [rel(f), pathToFileURL(f).href]),
  };
  const res = spawnSync(process.execPath, ["--no-warnings", "--input-type=module", "-e", CHILD, JSON.stringify(payload)], {
    encoding: "utf8",
    timeout: 120_000,
    maxBuffer: 64 * 1024 * 1024,
  });
  let graph = null;
  try {
    graph = res.status === 0 ? JSON.parse(res.stdout) : null;
  } catch {
    graph = null;
  }
  checkTrue(`import graph probe ran (status ${res.status}, ${String(res.stderr).slice(0, 400)})`, graph !== null);
  if (graph) {
    const fileEdges = graph.edges.filter(([p, c]) => path.isAbsolute(String(p)) && path.isAbsolute(String(c)));
    for (const [p, c, missingSpec] of fileEdges) {
      if (missingSpec === null) continue;
      checkTrue(`${rel(p)} imports a module that exists (${missingSpec})`, false);
    }
    for (const [file, msg] of graph.errors) checkTrue(`${file} links under Node's resolver (${msg})`, false);
    for (const file of graph.starred) checkTrue(`${file} does not star-re-export rank.js`, false);
    // The evaluation pass must take every web/ module to completion, short of needing
    // a DOM.
    for (const [file, msg] of graph.evalErrors) {
      checkTrue(
        `${file} evaluates under Node (${msg})`,
        msg === "ReferenceError: document is not defined",
      );
    }
    checkTrue(
      "import graph probe saw tools/ladder_backtest.mjs -> web/reports/rank.js",
      fileEdges.some(([p, c]) => lc(p) === lc(path.join(ROOT, "tools", "ladder_backtest.mjs")) && lc(c) === lc(rankPath)),
    );
    // Halted files never evaluate, so a dynamic import() is not resolved for them.
    // Every import( token must take a plain string literal, which is then judged by the
    // same rules; tests/js runners outside the harness are exempt (their only rule is
    // the missing web/reports/ladder.js, which crashes the runner when loaded).
    const GAP = String.raw`(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*(?:\n|$))*`;
    const DYN_RE = new RegExp(String.raw`\bimport${GAP}\(`, "g");
    const DYN_LIT_RE = new RegExp(String.raw`${GAP}(?:"([^"\\\x00-\x1f]*)"|'([^'\\\x00-\x1f]*)')${GAP}\)`, "y");
    const NS_RE = new RegExp(String.raw`\b(?:import|export)${GAP}\*${GAP}as\b`);
    const self = lc(path.join(ROOT, "tests", "js", "run_ladder_backtest.mjs"));
    const tokenScoped = scanned.filter((f) => lc(f) !== self && (under(f, "tools") || under(f, "web") || isHarness(f)));
    for (const file of tokenScoped) {
      const src = fs.readFileSync(file, "utf8");
      for (const m of src.matchAll(DYN_RE)) {
        DYN_LIT_RE.lastIndex = m.index + m[0].length;
        const lit = DYN_LIT_RE.exec(src);
        const spec = lit ? (lit[1] ?? lit[2]) : null;
        if (spec !== null && spec.startsWith("node:")) continue;
        const relative = spec !== null && /^\.{1,2}\//.test(spec);
        checkTrue(`${rel(file)} dynamic import takes a relative or node: string literal (at ${m.index})`, relative);
        if (!relative) continue;
        const target = path.resolve(path.dirname(file), spec);
        // import() yields the whole namespace, so it cannot be limited to computeRankings.
        if (isHarness(file)) checkTrue(`${rel(file)} takes rank.js statically by name, not through import()`, lc(target) !== lc(rankPath));
        fileEdges.push([file, target, null]);
      }
      const takesRank = fileEdges.some(([p, c]) => lc(p) === lc(file) && lc(c) === lc(rankPath));
      if (isHarness(file) && takesRank) checkTrue(`${rel(file)} takes rank.js by name, not as a namespace`, !NS_RE.test(src));
    }
    for (const [p, c] of fileEdges) {
      if (isHarness(p) && under(c, "web", "reports")) {
        checkTrue(`${rel(p)} imports only rank.js from web/reports (got ${rel(c)})`, lc(c) === lc(rankPath));
      }
      if (under(p, "tests", "js")) {
        checkTrue(`${rel(p)} does not import web/reports/ladder.js`, lc(c) !== lc(path.join(ROOT, "web", "reports", "ladder.js")));
      }
      if (under(p, "web")) {
        checkTrue(`${rel(p)} does not import from tools/ (got ${rel(c)})`, !under(c, "tools"));
      }
    }
  }
}

// The frozen engine and settings must stay byte-identical to the page modules as they
// stood when copied (the page files change afterwards); the golden fixtures never reach the re-anchor, red-signal or
// floor paths, so only the content digest catches an edit there.
{
  const ROOT = path.join(HERE, "..", "..");
  const sha256 = (rel) => crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, rel))).digest("hex");
  checkTrue(
    "tools/ladder/ladder.js is unchanged",
    sha256("tools/ladder/ladder.js") === "90958a95fffca84c0a4080b22e1b2a67d7515a1f471c273c400ca96ef8009091",
  );
  checkTrue(
    "tools/ladder/settings.js is unchanged",
    sha256("tools/ladder/settings.js") === "d7ee99b0b3d8f68123e2582c54316c565a240a8741f5a2752b494aa1e387c9ae",
  );

  const d = defaultSettings();
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  checkTrue("frozen rungEquityPct", same(d.rungEquityPct, [8, 13, 21]));
  checkTrue("frozen rungTriggersPct", same(d.rungTriggersPct, [null, -23.6, -38.2]));
  checkTrue("frozen rungNetTpPct", same(d.rungNetTpPct, [8, 5, 3]));
  checkTrue("frozen taxRate", d.taxRate === 0.1);
  checkTrue("frozen minNetProfitEur", d.minNetProfitEur === 15);
  checkTrue("frozen escalationStepPct", d.escalationStepPct === 1);
  checkTrue("frozen escalationPeriodDays", d.escalationPeriodDays === 30);
  checkTrue("frozen equityCapPct", d.equityCapPct === 33);
  checkTrue("frozen semaphoreRedDrawdownPct", d.semaphoreRedDrawdownPct === -15);
}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("all ladder backtest checks pass");
