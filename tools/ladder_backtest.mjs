#!/usr/bin/env node
/**
 * Sequential ladder backtest harness.
 *
 * Runs the frozen ladder engine and settings in tools/ladder/ (kept for the
 * backtests after the reports page stopped projecting ladders) together with the
 * live web/reports/rank.js and web/screener/score.js, so rankings and the
 * accumulation-screener score are the app's own code, not a reimplementation.
 *
 * Usage: node tools/ladder_backtest.mjs <ticker> <bars.json> [maxEntries] [signal] [closeAtEnd] [startDate] [exitMode]
 *
 * exitMode (optional, default "tp"): when an open ladder is closed.
 *   "tp"      — close the day the active rung's take-profit target is reached
 *               (unchanged behaviour).
 *   "tp-macd" — close only on a day the active rung's TP target is reached AND
 *               scoreInstrument() on the bars up to that day reports
 *               macdExit === true (a MACD positive-peak exit event); a
 *               TP-reached day without it keeps the ladder open.
 *   Any other value prints a usage message to stderr and exits non-zero before
 *   any bars are read. The chosen mode is echoed as `exitMode` in the output.
 *
 * startDate (optional, default "2026-01-01"): ISO date (YYYY-MM-DD) the
 * simulation starts scanning from. Indicator warm-up still comes from
 * whatever history precedes it in bars.json.
 *
 * closeAtEnd (optional, default "0"): pass "1" to force-liquidate any
 * position still open on the last available bar, realized at that day's
 * close via the ladder's own sell-now projection (gross unrealized result,
 * tax applied to a gain only, never to a loss — same rule report-parser uses
 * for every other figure). Such an entry is reported with status
 * "closed-at-end", distinct from "success" (which only ever means the
 * take-profit target was actually reached), so a forced liquidation never
 * inflates the real success rate.
 *
 * bars.json: array of { time: <unix seconds>, open, high, low, close }, sorted
 * ascending by time, daily bars.
 *
 * signal (optional, default "score"):
 *   "score" — entry gate is the full chartwatch score >= 2 (FVG D1 / OB D1 /
 *             MACD trough triggers + conditional distance component).
 *   "macd"  — entry gate is the MACD negative-trough trigger alone.
 *   "fvg"   — entry gate is the bullish D1 FVG touch trigger alone.
 *   "ob"    — entry gate is the demand D1 order-block touch trigger alone.
 *   Each single-trigger mode ignores the other two triggers and the distance
 *   component entirely, regardless of the resulting total score.
 *   "monday" — R1 is NOT score-gated at all: a new entry opens on the first
 *             Monday (by the bar's own UTC day-of-week) seen while no ladder
 *             is open, filled at that Monday bar's OPEN price (a daily-bar
 *             proxy for "London opening time" — intraday London-open data
 *             isn't available from daily OHLC). R2+ are unaffected by this
 *             mode: they still depend purely on price crossing each rung's
 *             re-anchored effective trigger (the real recommendation logic),
 *             with no score gate at all, at any score.
 *   "monday-score1" — hybrid: entries are only even considered on Mondays
 *             (same open-price fill as "monday"), but that Monday is skipped
 *             unless the chartwatch score is >=1 (any single trigger fired,
 *             the loosest gate — score>=2 is the live app's own bar for a
 *             "screened" instrument, this is deliberately looser). A skipped
 *             Monday waits for the following Monday, not the next day.
 *   "monday-macd" — hybrid: entries are only considered on Mondays, and that
 *             Monday is skipped unless the MACD negative-trough trigger
 *             specifically fired (ignoring FVG D1/OB D1/distance).
 *   "score-distance" — stricter than "score": requires BOTH the full score
 *             >=2 AND that the `distance` component itself contributed a
 *             point (i.e. a real 30-day-pivot/window-high target at least 3%
 *             away). A day that reaches score>=2 purely from two structural
 *             triggers (e.g. FVG D1 + OB D1) with no headroom to a target is
 *             rejected under this mode, unlike plain "score".
 *
 * Rule: starting 2026-01-01, when no ladder is open, open a new R1 entry the
 * first day the entry signal fires. While a ladder is open, add the next rung
 * the day its
 * re-anchored effective trigger is crossed, and close the whole position the
 * day the active rung's escalating take-profit target is reached (using the
 * daily close). No losers / no stop-loss: an unfinished ladder at the end of
 * the data is reported "ongoing", not a failure. Stop opening new entries once
 * maxEntries (default 10) have been opened.
 */
import { computeLadders } from "./ladder/ladder.js";
import { computeRankings } from "../web/reports/rank.js";
import { defaultSettings } from "./ladder/settings.js";
import { scoreInstrument } from "../web/screener/score.js";
import { STATIC_SCHEDULE } from "./ladder_static_schedule.mjs";

const [
  ,
  ,
  ticker,
  barsPath,
  maxEntriesArg,
  signalArg,
  closeAtEndArg,
  startDateArg,
  exitModeArg,
] = process.argv;
const VALID_EXIT_MODES = ["tp", "tp-macd"];
if (!ticker || !barsPath) {
  console.error(
    "Usage: node tools/ladder_backtest.mjs <ticker> <bars.json> [maxEntries] [signal] [closeAtEnd] [startDate] [exitMode: tp|tp-macd]",
  );
  process.exit(1);
}
if (exitModeArg !== undefined && !VALID_EXIT_MODES.includes(exitModeArg)) {
  console.error(
    `Unknown exitMode "${exitModeArg}". Usage: node tools/ladder_backtest.mjs <ticker> <bars.json> [maxEntries] [signal] [closeAtEnd] [startDate] [exitMode: ${VALID_EXIT_MODES.join("|")}]`,
  );
  process.exit(1);
}
const EXIT_MODE = exitModeArg ?? "tp";
const MAX_ENTRIES = Number(maxEntriesArg) || 10;
const VALID_SIGNALS = [
  "score",
  "macd",
  "fvg",
  "ob",
  "monday",
  "monday-score1",
  "monday-macd",
  "score-distance",
];
const SIGNAL = VALID_SIGNALS.includes(signalArg) ? signalArg : "score";
const CLOSE_AT_END = closeAtEndArg === "1";
const POINT_SIZE = 0.01;
const START_DATE = new Date(`${startDateArg || "2026-01-01"}T00:00:00Z`);

const fs = await import("node:fs");
const allBars = JSON.parse(fs.readFileSync(barsPath, "utf8"));
// Normalize to the shape score.js / ladder.js expect.
const bars = allBars.map((b) => ({
  time: b.time,
  open: b.open,
  high: b.high,
  low: b.low,
  close: b.close,
}));

function dateOf(bar) {
  return new Date(bar.time * 1000);
}

function scoreAsOf(i) {
  // bars[0..i] inclusive; bar i is the "forming"/newest bar per the shared
  // screening conventions (today's bar is used for the touch test, excluded
  // from zone detection internally by the indicator modules).
  const slice = bars.slice(0, i + 1);
  return scoreInstrument({
    enabled: true,
    seriesByTimeframe: { h1: [], d1: slice },
    pointSize: POINT_SIZE,
  });
}

const SINGLE_TRIGGER_SOURCE = { macd: "MACD", fvg: "FVG D1", ob: "OB D1", "monday-macd": "MACD" };

/** Entry gate: either the full chartwatch score (>=2 or >=1) or a single named trigger alone. */
function entryFires(sc) {
  if (sc.status !== "screened") return false;
  const wantSource = SINGLE_TRIGGER_SOURCE[SIGNAL];
  if (wantSource) {
    return sc.reasons.some((r) => r.source === wantSource);
  }
  if (SIGNAL === "monday-score1") return sc.score >= 1;
  if (SIGNAL === "score-distance") {
    return sc.score >= 2 && sc.reasons.some((r) => r.source === "distance");
  }
  return sc.score >= 2;
}

const IS_MONDAY_MODE = SIGNAL.startsWith("monday");
const MONDAY_GATED = SIGNAL === "monday-score1" || SIGNAL === "monday-macd";

const settings = { ...defaultSettings(), ...STATIC_SCHEDULE };

let openLegs = null;
let entryCount = 0;
const closedEntries = [];
let ongoing = null;

const startIndex = bars.findIndex((b) => dateOf(b) >= START_DATE);
if (startIndex < 0) {
  console.error("No bars on/after 2026-01-01 in the supplied data");
  process.exit(1);
}

for (let i = startIndex; i < bars.length; i++) {
  const bar = bars[i];
  const price = bar.close;
  const today = dateOf(bar);

  if (!openLegs) {
    if (entryCount >= MAX_ENTRIES) break;

    let opens = false;
    let openScore = null;
    let openReasons = [];
    let fillPrice = price; // close, for the score-gated (non-Monday) modes

    if (IS_MONDAY_MODE) {
      // Daily-bar proxy for "London opening time": only a Monday bar is ever
      // considered while no ladder is open, filled at that bar's own OPEN
      // price. A Monday that fails its gate (hybrid modes only) is skipped
      // outright — the next check is the following Monday, not the next day.
      if (today.getUTCDay() === 1) {
        if (!MONDAY_GATED) {
          opens = true;
          fillPrice = bar.open;
        } else {
          const sc = scoreAsOf(i);
          if (entryFires(sc)) {
            opens = true;
            fillPrice = bar.open;
            openScore = sc.score;
            openReasons = sc.reasons.map((r) => r.source);
          }
        }
      }
    } else {
      const sc = scoreAsOf(i);
      if (entryFires(sc)) {
        opens = true;
        openScore = sc.score;
        openReasons = sc.reasons.map((r) => r.source);
      }
    }

    if (opens) {
      openLegs = [
        {
          ticker,
          name: ticker,
          category: "ETF",
          direction: "long",
          positionId: "1",
          volume: settings.rungAmountsEur[0] / fillPrice,
          openPrice: fillPrice,
          currentPrice: fillPrice,
          openAt: today,
        },
      ];
      entryCount += 1;
      openLegs._openDate = today;
      openLegs._openScore = openScore;
      openLegs._openReasons = openReasons;
      openLegs._openWeekday = today.getUTCDay();
    }
    continue;
  }

  // Position open: refresh current price on every leg, then ask the real
  // ladder engine for this ticker's state as of today.
  for (const leg of openLegs) leg.currentPrice = price;

  const parsed = {
    metadata: { asOf: today, equity: null, equityUndeterminable: true },
    closedTrades: [],
    openLegs,
  };
  const rankings = computeRankings(parsed);
  const ladders = computeLadders(parsed, rankings, settings);
  const lad = ladders[0];
  const activeIdx = lad.activeRung - 1; // ladder.js reports 1-based
  const activeLevel = lad.levels[activeIdx];

  if (activeLevel.reached && (EXIT_MODE === "tp" || scoreAsOf(i).macdExit === true)) {
    closedEntries.push({
      entry: entryCount,
      openDate: openLegs._openDate.toISOString().slice(0, 10),
      openScore: openLegs._openScore,
      openReasons: openLegs._openReasons,
      basePrice: openLegs[0].openPrice,
      closeDate: today.toISOString().slice(0, 10),
      closePrice: price,
      rungAtClose: lad.activeRung,
      rungsUsed: openLegs.length,
      daysHeld: lad.ageDays,
      periodsHeld: lad.periodsHeld,
      effectiveNetTpPct: activeLevel.effectiveNetPct,
      netProfit: activeLevel.netProfitEur,
      invested: lad.invested,
      status: "success",
    });
    openLegs = null;
    continue;
  }

  if (lad.recommendation && lad.recommendation.tier === lad.activeRung + 1) {
    const rungIdx = lad.recommendation.tier - 1;
    openLegs.push({
      ticker,
      name: ticker,
      category: "ETF",
      direction: "long",
      positionId: String(openLegs.length + 1),
      volume: settings.rungAmountsEur[rungIdx] / price,
      openPrice: price,
      currentPrice: price,
      openAt: today,
    });
  }

  if (i === bars.length - 1) {
    ongoing = {
      entry: entryCount,
      openDate: openLegs._openDate.toISOString().slice(0, 10),
      openScore: openLegs._openScore,
      openReasons: openLegs._openReasons,
      basePrice: openLegs[0].openPrice,
      asOfDate: today.toISOString().slice(0, 10),
      currentPrice: price,
      activeRung: lad.activeRung,
      rungsUsed: openLegs.length,
      daysHeld: lad.ageDays,
      periodsHeld: lad.periodsHeld,
      effectiveNetTpPct: activeLevel.effectiveNetPct,
      distanceToTargetPct: activeLevel.offsetPct,
      invested: lad.invested,
      unrealized: lad.unrealized,
      sellNowGross: lad.sellNow.gross,
      sellNowNet: lad.sellNow.net,
      status: "ongoing",
    };
  }
}

// Optional forced liquidation: sell any still-open position at the last
// available day's close (the ladder's own sell-now projection — gross
// unrealized result, tax applied to a gain only, per report-parser rules),
// so every entry ends up realized rather than left open.
let forcedClose = null;
if (CLOSE_AT_END && ongoing) {
  forcedClose = {
    ...ongoing,
    closeDate: ongoing.asOfDate,
    closePrice: ongoing.currentPrice,
    netProfit: ongoing.sellNowNet,
    grossProfit: ongoing.sellNowGross,
    status: "closed-at-end",
  };
  closedEntries.push(forcedClose);
  ongoing = null;
}

const trueSuccesses = closedEntries.filter((e) => e.status === "success").length;
const totalRealizedNet = closedEntries.reduce((s, e) => s + (e.netProfit ?? 0), 0);

const result = {
  ticker,
  entrySignal: SIGNAL,
  closeAtEnd: CLOSE_AT_END,
  exitMode: EXIT_MODE,
  dataFrom: bars[0] ? dateOf(bars[0]).toISOString().slice(0, 10) : null,
  dataTo: bars[bars.length - 1] ? dateOf(bars[bars.length - 1]).toISOString().slice(0, 10) : null,
  totalEntries: entryCount,
  closedEntries,
  ongoing,
  successCount: trueSuccesses,
  forcedCloseCount: forcedClose ? 1 : 0,
  successRate: entryCount > 0 ? trueSuccesses / entryCount : null,
  totalRealizedNet,
};

console.log(JSON.stringify(result, null, 2));
