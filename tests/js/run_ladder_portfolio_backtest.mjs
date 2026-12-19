/* Portfolio ladder backtest tests. Dev-time only; run: node tests/js/run_ladder_portfolio_backtest.mjs */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";
import {
  atrSeries,
  cleanBars,
  dayKey,
  ladderEvidence,
  loadSeries,
  mulberry32,
  parseArgs,
  parseEntry,
  parseExit,
  parseProtect,
  parseReserve,
  parseSizing,
  parseTrend,
  psarSeries,
  readCatalog,
  readSymbolList,
  renderTable,
  riseStatsSeries,
  runPortfolio,
  shadowK,
  shadowLadders,
  swingReadingAt,
  swingReadings,
  swingTriggers,
  trendSeries,
} from "../../tools/ladder_portfolio_backtest.mjs";
import { classifierRaw } from "../../tools/classifier.mjs";
import { computeSwingStructure } from "../../web/indicators/ob-structure.js";
import { smaSeededEma } from "../../web/indicators/series-math.js";

const DAY = 86_400;
// 2026-01-05 00:00 UTC
const T0 = 1_767_571_200;

let failures = 0;

function check(name, condition, detail = "") {
  if (!condition) {
    failures += 1;
    console.error(`FAIL ${name}${detail ? `: ${detail}` : ""}`);
  }
}

function close(a, b, eps = 1e-6) {
  return Math.abs(a - b) < eps;
}

/** exitPeaks: { eventDay: peakBarDay } for tp-peak; plain exitDays default their peak to the day before. */
function instrument(closes, entryDays, exitDays = [], exitPeaks = {}, highs = {}) {
  const bars = closes.map((c, i) => ({ time: T0 + i * DAY, open: c, high: highs[i] ?? c, low: c, close: c }));
  const peakOf = (i) => (i in exitPeaks ? exitPeaks[i] : exitDays.includes(i) ? i - 1 : -1);
  return {
    bars,
    entry: closes.map((_, i) => entryDays.includes(i)),
    exit: closes.map((_, i) => exitDays.includes(i) || i in exitPeaks),
    exitPeak: closes.map((_, i) => peakOf(i)),
  };
}

const run = (series, sizing, capital, exitMode, entryMode = "score") =>
  runPortfolio({ series: new Map(Object.entries(series)), sizing: parseSizing(sizing), capital, start: "2026-01-01", end: null, exitMode, entryMode });

{
  // Score signal on day 3; bullish patterns on day 0 (too early) and day 1 (inside the 3-bar window).
  const withPatterns = (bull, bear = []) => {
    const a = instrument([100, 100, 100, 100, 100, 100], [3]);
    a.bullish = a.bars.map((_, i) => bull[i] ?? null);
    a.bearish = a.bars.map((_, i) => bear[i] ?? null);
    return { A: a };
  };
  const openDay = (r) => r.openAtEnd[0]?.openDate ?? r.closed[0]?.openDate;
  check("entry score ignores patterns", openDay(run(withPatterns({ 1: "hammer" }), "pct:50/50", 1000, "tp")) === "2026-01-08");
  check("entry candle opens on the pattern bar", openDay(run(withPatterns({ 1: "hammer" }), "pct:50/50", 1000, "tp", "candle")) === "2026-01-06");
  check("confirm: pattern within 3 bars confirms the signal", openDay(run(withPatterns({ 1: "hammer" }), "pct:50/50", 1000, "tp", "confirm")) === "2026-01-08");
  check("confirm: pattern 3 bars back is too old", run(withPatterns({ 0: "hammer" }), "pct:50/50", 1000, "tp", "confirm").openAtEndCount === 0);
  check("confirm:name filters the pattern", run(withPatterns({ 1: "hammer" }), "pct:50/50", 1000, "tp", "confirm:engulfing").openAtEndCount === 0);

  const tpSeries = (bear) => {
    const a = instrument([100, 110, 112, 115], [0]);
    a.bullish = a.bars.map(() => null);
    a.bearish = a.bars.map((_, i) => bear[i] ?? null);
    return { A: a };
  };
  const candle = run(tpSeries({ 1: null, 2: "engulfing" }), "pct:50/50", 1000, "tp-candle");
  check("tp-candle: sells at the close of a bearish pattern above TP", candle.closed[0]?.closeDate === "2026-01-07" && close(candle.closed[0].price, 112), JSON.stringify(candle.closed));
  const under = run({ A: { ...tpSeries({ 1: "star" }).A, bars: tpSeries({}).A.bars.map((b, i) => (i === 1 ? { ...b, high: 104, close: 104, open: 104, low: 104 } : b)) } }, "pct:50/50", 1000, "tp-candle");
  check("tp-candle: a bearish pattern under TP does not sell", under.closedCount === 0, JSON.stringify(under.closed));
}

{
  const r = run(
    {
      A: instrument([100, 110, 110, 110], [0]),
      B: instrument([50, 50, 50, 50], [2]),
    },
    "pct:50/50",
    1000,
  );
  const realizedA = 500 * 0.1 * 0.9;
  check("pct: first ladder closes at TP", r.closedCount === 1 && r.closed[0].symbol === "A");
  check("pct: realized net is taxed gain", close(r.realizedNet, realizedA), String(r.realizedNet));
  check(
    "pct: later ladder sized from capital + realized",
    r.openAtEnd.length === 1 && close(r.openAtEnd[0].invested, 0.5 * (1000 + realizedA)),
    JSON.stringify(r.openAtEnd),
  );
}

{
  const r = run(
    {
      A: instrument([100, 100], [0]),
      B: instrument([100, 100], [0]),
    },
    "pct:60/40",
    1000,
  );
  check("blocked: second entry exceeds cash", r.blocked.entries === 1 && r.openAtEndCount === 1, JSON.stringify(r.blocked));
  check("blocked: alphabetical entry wins", r.openAtEnd[0]?.symbol === "A");
}

{
  const r = run(
    {
      A: instrument([100, 95, 120, 90], [0, 2]),
      B: instrument([40, 44, 30, 31], [0]),
    },
    "static",
    5000,
  );
  check(
    "accounting: end equity = capital + realized + unrealized",
    close(r.endEquity, 5000 + r.realizedNet + r.openUnrealized),
    `${r.endEquity} vs ${5000 + r.realizedNet + r.openUnrealized}`,
  );
  check("static: R1 is 300", r.closed.every((c) => c.rung > 1 || close(c.invested, 300)));
  check("no same-day re-entry after a close", !r.openAtEnd.some((l) => l.symbol === "A" && l.openDate === "2026-01-07"));
}

{
  const series = { A: instrument([100, 110, 112, 115], [0], [2]) };
  const tp = run(series, "pct:50/50", 1000, "tp");
  const macd = run(series, "pct:50/50", 1000, "tp-macd");
  check("tp: closes on first TP-reached day", tp.closed[0]?.closeDate === "2026-01-06", JSON.stringify(tp.closed));
  check("tp-macd: holds TP-reached day without exit event", macd.closed[0]?.closeDate === "2026-01-07", JSON.stringify(macd.closed));
  check("tp-macd: realizes the confirmed day's close", close(macd.realizedNet, 500 * 0.12 * 0.9), String(macd.realizedNet));
  check("tp-macd: counts held TP-reached days", macd.heldPastTpDays === 1 && tp.heldPastTpDays === 0);

  const noExit = run({ A: instrument([100, 110, 112, 115], [0]) }, "pct:50/50", 1000, "tp-macd");
  check("tp-macd: never closes without an exit event", noExit.closedCount === 0 && noExit.openAtEndCount === 1);

  let threw = false;
  try {
    run(series, "static", 1000, "macd-only");
  } catch {
    threw = true;
  }
  check("unknown exit mode is refused", threw);
}

{
  // pct:50/50 from 1000: R1 = 500 at 100, formula TP ≈ 108.89. The day-3 event's peak bar is day 2.
  const peak = (closes, highs = { 2: 113.5 }, peaks = { 3: 2 }) =>
    run({ A: instrument(closes, [0], [], peaks, highs) }, "pct:50/50", 1000, "tp-peak");

  const held = run({ A: instrument([100, 110, 109], [0]) }, "pct:50/50", 1000, "tp-peak");
  check("tp-peak: TP reached without an event holds", held.closedCount === 0 && held.openAtEndCount === 1);

  const eventDay = peak([100, 110, 112, 114]);
  check("tp-peak: never sells on the event day", eventDay.closedCount === 0, JSON.stringify(eventDay.closed));

  const nextDay = peak([100, 110, 112, 111, 114]);
  check("tp-peak: sells after the event at the peak-bar high", nextDay.closed[0]?.closeDate === "2026-01-09", JSON.stringify(nextDay.closed));
  check("tp-peak: realizes that close", close(nextDay.realizedNet, 500 * 0.14 * 0.9), String(nextDay.realizedNet));

  const below = peak([100, 110, 112, 111, 113.2]);
  check("tp-peak: a close under the peak-bar high waits", below.closedCount === 0 && below.openAtEndCount === 1);

  const floor = peak([100, 104, 105, 106, 108, 109], { 2: 105 });
  check("tp-peak: target never drops below formula TP", floor.closed[0]?.closeDate === "2026-01-10" && floor.closed[0].net > 0, JSON.stringify(floor.closed));

  const ratchet = peak([100, 110, 112, 111, 110, 111, 112], { 2: 113.5, 4: 110 }, { 3: 2, 5: 4 });
  check("tp-peak: a lower later peak does not lower the target", ratchet.closedCount === 0, JSON.stringify(ratchet.closed));

  const fall = peak([100, 110, 112, 111, 105, 101]);
  check("tp-peak: no fallback sale when the price drops back", fall.closedCount === 0 && fall.openAtEndCount === 1);

  // Day 1 at 70 buys R2; the day-2 event's peak (day 0, high 100) predates that buy and must not set a target.
  const reset = run({ A: instrument([100, 70, 85, 101], [0], [], { 2: 0 }) }, "pct:50/50", 1000, "tp-peak");
  check("tp-peak: a rung buy resets the peak", reset.closedCount === 0 && reset.openAtEnd[0]?.rung === 2, JSON.stringify({ c: reset.closed, o: reset.openAtEnd }));
}

{
  // pct:50/50 from 1000: R1 = 500 at 100, formula TP ≈ 108.89.
  const withArrays = (closes, extra) => ({ A: { ...instrument(closes, [0]), ...extra } });
  const flat = (n, v) => new Array(n).fill(v);

  const trail = run(withArrays([100, 110, 115, 120, 118, 113], { atr: flat(6, 2) }), "pct:50/50", 1000, "atr:2");
  check("atr: sells on a close under highest close - k*ATR", trail.closed[0]?.closeDate === "2026-01-10" && trail.closed[0].reason === "atr", JSON.stringify(trail.closed));

  const floor = run(withArrays([100, 110, 109, 108], { atr: flat(4, 10) }), "pct:50/50", 1000, "atr:2");
  check("atr: stop never sits below formula TP", floor.closed[0]?.closeDate === "2026-01-08", JSON.stringify(floor.closed));

  const notArmed = run(withArrays([100, 105, 90, 104], { atr: flat(4, 1) }), "pct:50/50", 1000, "atr:2");
  check("atr: does nothing before TP is reached", notArmed.closedCount === 0);

  const sar = run(withArrays([100, 110, 112, 111], { psarAbove: [false, false, false, true] }), "pct:50/50", 1000, "psar");
  check("psar: sells when SAR flips above price after TP", sar.closed[0]?.closeDate === "2026-01-08", JSON.stringify(sar.closed));

  const sarEarly = run(withArrays([100, 104, 106, 107], { psarAbove: flat(4, true) }), "pct:50/50", 1000, "psar");
  check("psar: a bearish SAR before TP does not sell", sarEarly.closedCount === 0);

  const sarFloor = run(withArrays([100, 110, 112, 108], { psarAbove: flat(4, false) }), "pct:50/50", 1000, "psar");
  check("psar: a close back under formula TP sells", sarFloor.closed[0]?.closeDate === "2026-01-08", JSON.stringify(sarFloor.closed));

  const res = run(withArrays([100, 110, 114, 116], { resistance: [115, 115, 115, 115] }), "pct:50/50", 1000, "resistance");
  check("resistance: holds past TP until the resistance close", res.closed[0]?.closeDate === "2026-01-08", JSON.stringify(res.closed));

  const resLow = run(withArrays([100, 110], { resistance: [104, 104] }), "pct:50/50", 1000, "resistance");
  check("resistance: below formula TP falls back to TP", resLow.closed[0]?.closeDate === "2026-01-06", JSON.stringify(resLow.closed));

  const bars = Array.from({ length: 40 }, (_, i) => {
    const c = 100 + (i < 20 ? i : 40 - i);
    return { time: T0 + i * DAY, open: c, high: c + 0.5, low: c - 0.5, close: c };
  });
  const atr = atrSeries(bars);
  check("atrSeries: Wilder ATR(14) of a 1/bar trend with 1.0 range", atr[13] === null && close(atr[14], 1.5) && close(atr[39], 1.5), String(atr[14]));
  const above = psarSeries(bars);
  check("psarSeries: below price in the uptrend, above after the turn", above[15] === false && above[30] === true);

  for (const bad of ["atr:", "atr:0", "sar"]) {
    let threw = false;
    try {
      parseExit(bad);
    } catch {
      threw = true;
    }
    check(`parseExit rejects ${bad}`, threw);
  }
}

{
  // Explicit OHLC bars: [open, high, low, close]. pct:50/50 from 1000: R1 = 500 at 100, TP ≈ 108.89.
  const ohlc = (rows, entryDays = [0]) => ({
    A: { bars: rows.map(([o, h, l, c], i) => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c })), entry: rows.map((_, i) => entryDays.includes(i)) },
  });
  const tp = 100 * (1 + 0.08 / 0.9);

  const touch = run(ohlc([[100, 100, 100, 100], [102, 110, 101, 104]]), "pct:50/50", 1000, "tp");
  check("limit: TP touched intraday sells at TP", close(touch.closed[0]?.price, tp) && close(touch.realizedNet, 40), JSON.stringify(touch.closed));

  // @9/7: R1 net 9% → TP 110. A 109.5 high (above the default 108.89) does not sell; 110.5 sells at 110.
  const custom = run(ohlc([[100, 100, 100, 100], [102, 109.5, 101, 104], [104, 110.5, 103, 105]]), "pct:50/50@9/7", 1000, "tp");
  check("custom net TP moves the limit", custom.closedCount === 1 && close(custom.closed[0].price, 110) && close(custom.realizedNet, 45), JSON.stringify(custom.closed));

  const gap = run(ohlc([[100, 100, 100, 100], [112, 113, 111, 112]]), "pct:50/50", 1000, "tp");
  check("limit: a gap above TP fills at the open", close(gap.closed[0]?.price, 112), JSON.stringify(gap.closed));

  const miss = run(ohlc([[100, 100, 100, 100], [102, 108.5, 101, 108]]), "pct:50/50", 1000, "tp");
  check("limit: a high under TP does not sell", miss.closedCount === 0);

  // R2 trigger 76.4: bought at the trigger, not the 85 close, so its TP (≈91.43) is hit by the 92 high.
  const rung = run(ohlc([[100, 100, 100, 100], [90, 92, 70, 85], [86, 92, 85, 90]]), "pct:50/50", 1000, "tp");
  // The tax falls on R2's gain alone; R1's loss at that price is not netted against it.
  const rungPx = rung.closed[0]?.price;
  const rungNet = 500 * (rungPx / 100 - 1) + 0.9 * 500 * (rungPx / 76.4 - 1);
  check("limit: rung buys at its trigger when the low reaches it", rung.closed[0]?.rung === 2 && close(rung.realizedNet, rungNet, 1e-6), JSON.stringify(rung.closed));

  const gapDown = run(ohlc([[100, 100, 100, 100], [60, 62, 58, 61]]), "pct:50/50", 1000, "tp");
  check("limit: a gap below the trigger buys at the open", gapDown.openAtEnd[0]?.rung === 2 && close(gapDown.openAtEnd[0].unrealized, 500 * 0.61 + (500 / 60) * 61 - 1000), JSON.stringify(gapDown.openAtEnd));

  const both = run(ohlc([[100, 100, 100, 100], [100, 110, 70, 90]]), "pct:50/50", 1000, "tp");
  check("limit: TP fills before a rung on the same bar", both.closedCount === 1 && both.closed[0].rung === 1);
}

{
  // pct:50/50@8/5 from 1000: R1 = 500 at 100, net TP 8% → 108.89, midpoint 104.44; boosted net TP 13% → 114.44.
  const ohlc = (rows) => ({
    A: { bars: rows.map(([o, h, l, c], i) => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c })), entry: rows.map((_, i) => i === 0) },
  });
  const be = (rows) => run(ohlc(rows), "pct:50/50@8/5", 1000, "tp-be");
  const flat = [100, 100, 100, 100];
  const mid = [102, 105, 101, 105];
  const tpBoost = 100 * (1 + 0.13 / 0.9);

  const boosted = be([flat, mid, [105, 115, 104, 110]]);
  check("tp-be: past the midpoint the TP moves to the next Fibonacci net", boosted.closed[0]?.reason === "tp" && close(boosted.closed[0].price, tpBoost) && close(boosted.realizedNet, 65), JSON.stringify(boosted.closed));

  const underMid = be([flat, [102, 104.4, 101, 104], [104, 109, 103, 108]]);
  check("tp-be: a close under the midpoint keeps the decision TP", close(underMid.closed[0]?.price, 100 * (1 + 0.08 / 0.9)), JSON.stringify(underMid.closed));

  const stopped = be([flat, mid, [104, 106, 99, 100]]);
  check("tp-be: the stop sells at breakeven when the low reaches it", stopped.closed[0]?.reason === "sl-be" && close(stopped.closed[0].price, 100) && close(stopped.realizedNet, 0), JSON.stringify(stopped.closed));

  const gapped = be([flat, mid, [98, 99, 97, 98]]);
  check("tp-be: a gap under the stop fills at the open", close(gapped.closed[0]?.price, 98) && close(gapped.realizedNet, -10), JSON.stringify(gapped.closed));

  const sameBar = be([flat, mid, [105, 120, 99, 110]]);
  check("tp-be: the stop is checked before the TP on the same bar", sameBar.closed[0]?.reason === "sl-be", JSON.stringify(sameBar.closed));

  const dipped = be([flat, [100, 101, 98, 99], [99, 106, 99, 105], [105, 109, 104, 108]]);
  check("tp-be: a close under the rung entry switches the boost off for the ladder", dipped.closed[0]?.reason === "tp" && close(dipped.closed[0].price, 100 * (1 + 0.08 / 0.9)), JSON.stringify(dipped.closed));

  const once = be([flat, mid, [105, 106, 104, 106], [106, 107, 105, 107], [107, 113, 106, 112]]);
  check("tp-be: the stop and the raised TP are set once", once.closedCount === 0 && once.openAtEndCount === 1, JSON.stringify(once.closed));
}

{
  // R1 = 500 at 100. Last close 105 (under TP 108.89): holding R1 gains 25 gross, 22.5 after tax. A loss is untaxed.
  const rows = (closes) => ({ A: { bars: closes.map((c, i) => ({ time: T0 + i * DAY, open: c, high: c, low: c, close: c })), entry: closes.map((_, i) => i === 0) } });
  const up = run(rows([100, 102, 105]), "pct:50/50", 1000, "tp");
  check("r1Hold: first R1 held to the last close, taxed on a gain", close(up.r1HoldNet, 22.5) && close(up.r1HoldInvested, 500), JSON.stringify([up.r1HoldNet, up.r1HoldInvested]));
  const down = run(rows([100, 98, 95]), "pct:50/50", 1000, "tp");
  check("r1Hold: a loss is not taxed", close(down.r1HoldNet, -25), String(down.r1HoldNet));
  const reentry = run({ A: { ...rows([100, 100, 100, 100, 120]).A, entry: [true, false, false, true, false], bars: [100, 100, 109, 100, 120].map((c, i) => ({ time: T0 + i * DAY, open: c, high: c, low: c, close: c })) } }, "pct:50/50", 1000, "tp");
  check("r1Hold: only the first ladder's R1 counts", close(reentry.r1HoldInvested, 500) && close(reentry.r1HoldNet, 500 * 0.2 * 0.9), JSON.stringify([reentry.r1HoldNet, reentry.r1HoldInvested]));
}

{
  // pct:50 is one rung: 500 at 100. A close at 150 would sell under tp; hold keeps it and values it at the last close.
  const rows = [100, 150, 120].map((c, i) => ({ time: T0 + i * DAY, open: c, high: c, low: c, close: c }));
  const held = run({ A: { bars: rows, entry: [true, false, false] } }, "pct:50", 1000, "hold");
  const sold = run({ A: { bars: rows, entry: [true, false, false] } }, "pct:50", 1000, "tp");
  check("hold: never sells", held.closedCount === 0 && held.openAtEndCount === 1 && close(held.openUnrealized, 100), JSON.stringify([held.closedCount, held.openUnrealized]));
  check("tp: sells the same position at the TP", sold.closedCount === 1, JSON.stringify(sold.closed));
}

{
  const bar = (i, c, o = c) => ({ time: T0 + i * DAY, open: o, high: Math.max(o, c), low: Math.min(o, c), close: c });
  const split = [bar(0, 300), bar(1, 306), bar(2, 5.2, 5.1), bar(3, 5.3)];
  const cs = cleanBars(split);
  check("cleanBars: back-adjusts a split by open / previous close", close(cs.bars[1].close, 5.1) && close(cs.bars[0].close, 300 * (5.1 / 306)) && cs.adjustments[0]?.kind === "split", JSON.stringify(cs));

  const spike = [bar(0, 100), bar(1, 5000), bar(2, 4990), bar(3, 101), bar(4, 102)];
  const cp = cleanBars(spike);
  check("cleanBars: drops a reverting spike", cp.bars.length === 3 && cp.bars.map((b) => b.close).join() === "100,101,102" && cp.adjustments[0]?.kind === "spike", JSON.stringify(cp));

  const calm = [bar(0, 100), bar(1, 140), bar(2, 70)];
  check("cleanBars: leaves ordinary moves alone", cleanBars(calm).adjustments.length === 0);
}

{
  // [open, high, low, close] rows; signal on day 1 with open 100.
  const limitSeries = (rows, entryDays = [1], macdDays = entryDays) => ({
    A: {
      bars: rows.map(([o, h, l, c], i) => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c })),
      entry: rows.map((_, i) => entryDays.includes(i)),
      macd: rows.map((_, i) => macdDays.includes(i)),
    },
  });
  const flat = [99, 99, 99, 99];
  const lim = (rows, entryDays, macdDays) => run(limitSeries(rows, entryDays, macdDays), "pct:50/50", 1000, "tp", "macd-limit");
  const first = (r) => r.openAtEnd[0] ?? r.closed[0];

  const next = lim([flat, [100, 104, 98, 103], [102, 103, 99.5, 101], flat]);
  check("macd-limit: fills the next day at the signal bar's open", first(next)?.openDate === "2026-01-07" && close(next.openAtEnd[0].invested, 500), JSON.stringify(next.openAtEnd));
  const sameDay = lim([flat, [100, 104, 98, 103], [104, 106, 103, 105], [105, 106, 104, 105]]);
  check("macd-limit: the signal bar never fills its own order", sameDay.openAtEndCount === 0 && sameDay.closedCount === 0);
  const third = lim([flat, [100, 104, 98, 103], [104, 106, 103, 105], [104, 105, 99, 100], [100, 101, 99.9, 100]]);
  check("macd-limit: live on the second day after the signal", first(third)?.openDate === "2026-01-08");
  const expired = lim([flat, [100, 104, 98, 103], [104, 106, 103, 105], [105, 106, 104, 105], [101, 101, 95, 96]]);
  check("macd-limit: expires after two days", expired.openAtEndCount === 0 && expired.closedCount === 0);
  const gap = lim([flat, [100, 104, 98, 103], [95, 96, 94, 95], flat]);
  check("macd-limit: a gap below the limit buys at the open", gap.openAtEnd[0] && close(gap.openAtEnd[0].unrealized, (500 / 95) * 99 - 500), JSON.stringify(gap.openAtEnd));
  const atClose = run(limitSeries([flat, [100, 104, 98, 103], flat], [1], [1]), "pct:50/50", 1000, "tp", "macd");
  check("macd: buys at the signal close", first(atClose)?.openDate === "2026-01-06" && close(atClose.openAtEnd[0].unrealized, (500 / 103) * 99 - 500), JSON.stringify(atClose.openAtEnd));
  check("macd: skips score signals without MACD", run(limitSeries([flat, [100, 104, 98, 103], flat], [1], []), "pct:50/50", 1000, "tp", "macd").openAtEndCount === 0);
  const noMacd = lim([flat, [100, 104, 98, 103], [102, 103, 99.5, 101], flat], [1], []);
  check("macd-limit: needs the MACD trigger in the score", noMacd.openAtEndCount === 0);
  const refreshed = lim([flat, [100, 104, 98, 103], [106, 107, 105, 106], [106, 107, 100.5, 101], [101, 102, 100, 101]], [1, 2]);
  check("macd-limit: a newer signal replaces the pending order", first(refreshed)?.openDate === "2026-01-08" && close(refreshed.openAtEnd[0].unrealized, (500 / 106) * 101 - 500), JSON.stringify(refreshed.openAtEnd));
}

{
  // Daily bars from 2026-01-26 (Mon); February's first Monday is 2026-02-02, March's is 2026-03-02.
  const start = 1_769_385_600;
  const days = 40;
  const bars = Array.from({ length: days }, (_, i) => ({ time: start + i * DAY, open: 100, high: 100.5, low: 99.5, close: 100.2 }));
  const m = runPortfolio({ series: new Map([["A", { bars, entry: bars.map(() => false) }]]), sizing: parseSizing("pct:10/10"), capital: 1000, start: "2026-01-01", end: null, entryMode: "monthly" });
  const open = m.openAtEnd[0] ?? m.closed[0];
  check("monthly: first buy at the open of the month's first Monday", open?.openDate === "2026-02-02", JSON.stringify(open));
  check("monthly: bought at the open", close(m.openAtEnd[0].invested, 100) && close(m.openAtEnd[0].unrealized, 0.2), JSON.stringify(m.openAtEnd));

  const holiday = bars.filter((b) => b.time !== start + 7 * DAY);
  const h = runPortfolio({ series: new Map([["A", { bars: holiday, entry: holiday.map(() => false) }]]), sizing: parseSizing("pct:10/10"), capital: 1000, start: "2026-01-01", end: null, entryMode: "monthly" });
  check("monthly: a Monday holiday moves the buy to the next bar", (h.openAtEnd[0] ?? h.closed[0])?.openDate === "2026-02-03", JSON.stringify(h.openAtEnd));

  const tp = bars.map((b, i) => (i === 10 ? { ...b, high: 200 } : b));
  const t = runPortfolio({ series: new Map([["A", { bars: tp, entry: tp.map(() => false) }]]), sizing: parseSizing("pct:10/10"), capital: 1000, start: "2026-01-01", end: null, entryMode: "monthly" });
  check("monthly: after a close, the next entry waits for the next first Monday", t.closedCount === 1 && t.openAtEnd[0]?.openDate === "2026-03-02", JSON.stringify({ c: t.closed, o: t.openAtEnd }));
}

{
  const bars = [100, 100, 100, 100].map((c, i) => ({ time: T0 + i * DAY, open: c, high: c, low: c, close: c }));
  const mk = (score, scoreCandle) => ({ A: { bars, entry: score.map((x) => x >= 2), score, scoreCandle } });
  const openOn = (r) => (r.openAtEnd[0] ?? r.closed[0])?.openDate;
  check("score:3 skips a score of 2", openOn(run(mk([2, 3, 0, 0], [3, 3, 0, 0]), "pct:50/50", 1000, "tp", "score:3")) === "2026-01-06");
  check("score+candle:3 uses the candle-inclusive score", openOn(run(mk([2, 2, 0, 0], [3, 2, 0, 0]), "pct:50/50", 1000, "tp", "score+candle:3")) === "2026-01-05");
}

for (const bad of ["candle:doji", "confirm:", "signal", "score:", "score+candle:x"]) {
  let threw = false;
  try {
    parseEntry(bad);
  } catch {
    threw = true;
  }
  check(`parseEntry rejects ${bad}`, threw);
}

for (const bad of ["pct:", "pct:1/2/3/4/5", "fixed", "pct:8/13@9", "pct:8/13@"]) {
  let threw = false;
  try {
    parseSizing(bad);
  } catch {
    threw = true;
  }
  check(`parseSizing rejects ${bad}`, threw);
}

// ---- Trend protection ----
{
  const mkBars = (closes) => closes.map((c, i) => ({ time: T0 + i * DAY, open: c, high: c, low: c, close: c }));
  const rising = mkBars(Array.from({ length: 250 }, (_, i) => 100 + i));
  const at = (mode, bars, i) => {
    const t = trendSeries(bars, mode);
    return { ok: t.ok[i], strength: t.strength[i] };
  };
  const expect = {
    sma200: 349 / 249.5 - 1,
    "sma200-slope": 249.5 / 229.5 - 1,
    "ema50-200": smaSeededEma(rising.map((b) => b.close), 50)[249] / smaSeededEma(rising.map((b) => b.close), 200)[249] - 1,
    mom126: 349 / 223 - 1,
  };
  for (const [mode, strength] of Object.entries(expect)) {
    const r = at(mode, rising, 249);
    check(`trend ${mode}: rising series is OK with the formula strength`, r.ok === true && close(r.strength, strength, 1e-12), JSON.stringify(r));
  }

  const wavy = mkBars(Array.from({ length: 300 }, (_, i) => 100 + 15 * Math.sin(i / 9) + (i % 7) + i * 0.05));
  const closes = wavy.map((b) => b.close);
  const e50 = smaSeededEma(closes, 50);
  const e200 = smaSeededEma(closes, 200);
  const t = trendSeries(wavy, "ema50-200");
  let parity = true;
  for (let i = 199; i < 300; i++) parity = parity && t.strength[i] === e50[i] / e200[i] - 1;
  check("trend ema50-200: strength equals smaSeededEma ratio exactly", parity);

  let causal = true;
  for (const mode of Object.keys(expect)) {
    const full = trendSeries(wavy, mode);
    for (const i of [130, 199, 220, 250, 299]) {
      const cut = wavy.slice(0, i + 1);
      const trunc = trendSeries(cut, mode);
      const changedTail = trendSeries([...wavy.slice(0, i + 1), ...mkBars([1, 5000, 3]).map((b, k) => ({ ...b, time: T0 + (i + 1 + k) * DAY }))], mode);
      causal = causal && trunc.ok[i] === full.ok[i] && trunc.strength[i] === full.strength[i] && changedTail.ok[i] === full.ok[i] && changedTail.strength[i] === full.strength[i];
    }
  }
  check("trend: readings never use later bars", causal);

  for (const [mode, known] of [["sma200", 199], ["ema50-200", 199], ["sma200-slope", 219], ["mom126", 126]]) {
    const before = at(mode, wavy, known - 1);
    const on = at(mode, wavy, known);
    check(`trend ${mode}: unknown one index before ${known}`, before.ok === null && before.strength === null, JSON.stringify(before));
    check(`trend ${mode}: known at ${known}`, typeof on.ok === "boolean" && Number.isFinite(on.strength), JSON.stringify(on));
  }

  for (const v of [100, 33.33, 12.34, 1.1, 7.77]) {
    const equal = mkBars(new Array(250).fill(v));
    check(`trend: equal closes at ${v} read not OK (sma200, sma200-slope, mom126)`, at("sma200", equal, 249).ok === false && at("sma200-slope", equal, 249).ok === false && at("mom126", equal, 249).ok === false);
  }
  const edge = (gap) => mkBars([...new Array(199).fill(100), 100 * (1 + gap)]);
  const tight = at("sma200", edge(5e-13), 199);
  check("trend sma200: relative gap 5e-13 is equal (not OK, strength 0)", tight.ok === false && tight.strength === 0, JSON.stringify(tight));
  const wide = at("sma200", edge(3e-12), 199);
  check("trend sma200: relative gap 3e-12 is OK", wide.ok === true && wide.strength > 0, JSON.stringify(wide));
  const zeroRef = mkBars(Array.from({ length: 130 }, (_, i) => (i === 0 ? 0 : 10 + i)));
  const z = at("mom126", zeroRef, 126);
  check("trend mom126: a zero reference close is unknown", z.ok === null && z.strength === null, JSON.stringify(z));
}

// withTrend(s, ok, strength) injects per-bar readings for mode "sma200".
const MODE = "sma200";
const withTrend = (s, ok, strength = ok.map(() => null)) => ({ ...s, trend: { [MODE]: { ok, strength } } });
const runT = (series, sizing, capital, opts = {}, exitMode = "tp", entryMode = "score") =>
  runPortfolio({ series: new Map(Object.entries(series)), sizing: parseSizing(sizing), capital, start: "2026-01-01", end: null, exitMode, entryMode, ...opts });
const ohlcRows = (rows, entryDays = [0]) => ({
  bars: rows.map(([o, h, l, c], i) => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c })),
  entry: rows.map((_, i) => entryDays.includes(i)),
});
const strip = (r) => {
  const { trendMode, protect, reservePct, ...rest } = r;
  return rest;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const symbols = (r) => r.openAtEnd.map((l) => l.symbol).sort().join();

{
  const base = { A: instrument([100, 95, 120, 90], [0, 2]), B: instrument([40, 44, 30, 31], [0]) };
  const def = runT(base, "static", 5000);
  const off = runT(base, "static", 5000, { trendMode: null, protect: [], reservePct: 0 });
  check("options: default call equals the explicit-off call", same(def, off));
  check("options: result records off options", def.trendMode === null && Array.isArray(def.protect) && def.protect.length === 0 && def.reservePct === 0);
  const modeOnly = runT(base, "static", 5000, { trendMode: "mom126" });
  check("options: trendMode with empty protect equals unprotected", same(strip(modeOnly), strip(def)) && modeOnly.trendMode === "mom126");
  const rec = runT(base, "static", 5000, { trendMode: "sma200", protect: ["rank", "no-rungs"], reservePct: 15 });
  check("options: results record the options", rec.trendMode === "sma200" && same(rec.protect, ["rank", "no-rungs"]) && rec.reservePct === 15);
  for (const [name, opts] of [
    ["unknown trendMode", { trendMode: "sma100", protect: [] }],
    ["unknown protection", { trendMode: "sma200", protect: ["stop"] }],
    ["reserve -1", { reservePct: -1 }],
    ["reserve 100", { reservePct: 100 }],
    ["protect without trendMode", { protect: ["rank"] }],
  ]) {
    let threw = false;
    try {
      runT(base, "static", 5000, opts);
    } catch {
      threw = true;
    }
    check(`runPortfolio refuses ${name}`, threw);
  }
  const zero = runT(base, "static", 5000, { reservePct: 0 });
  check("reserve 0 equals the default run", same(strip(zero), strip(def)));
}

{
  // Same-day entries: capital 1000, pct:40/40 funds two.
  const three = (readings) =>
    Object.fromEntries(Object.entries(readings).map(([k, [ok, st]]) => [k, withTrend(instrument([100, 100], [0]), [ok, ok], [st, st])]));
  const s3 = three({ A: [false, -0.05], B: [true, 0.02], C: [true, 0.1] });
  const ranked = runT(s3, "pct:40/40", 1000, { trendMode: MODE, protect: ["rank"] });
  check("rank: OK strongest first, blocked counted", symbols(ranked) === "B,C" && ranked.blocked.entries === 1, JSON.stringify([symbols(ranked), ranked.blocked]));
  const plain = runT(s3, "pct:40/40", 1000, { trendMode: MODE });
  check("rank off: alphabetical funding", symbols(plain) === "A,B" && plain.blocked.entries === 1, JSON.stringify([symbols(plain), plain.blocked]));

  const s6 = three({ D: [null, null], E: [false, 0.5], F: [true, 0.01] });
  check("rank: OK before unknown before not OK (F first)", symbols(runT(s6, "pct:60/40", 1000, { trendMode: MODE, protect: ["rank"] })) === "F");
  const { F, ...noF } = s6;
  check("rank: unknown before not OK (D over E)", symbols(runT(noF, "pct:60/40", 1000, { trendMode: MODE, protect: ["rank"] })) === "D");

  const tie = three({ G: [true, 0.05], H: [true, 0.05] });
  check("rank: equal strength goes alphabetical", symbols(runT(tie, "pct:60/40", 1000, { trendMode: MODE, protect: ["rank"] })) === "G");
  const noCash = { A: instrument([100, 100, 100], [0]), G: withTrend(instrument([100, 100, 100], [1]), [true, true, true], [0.05, 0.05, 0.05]), H: withTrend(instrument([100, 100, 100], [1]), [true, true, true], [0.05, 0.05, 0.05]) };
  const nc = runT(noCash, "pct:60/40", 1000, { trendMode: MODE, protect: ["rank"] });
  check("rank: no cash blocks every candidate", symbols(nc) === "A" && nc.blocked.entries === 2, JSON.stringify([symbols(nc), nc.blocked]));

  const rankOpts = { trendMode: MODE, protect: ["rank"] };
  const okPair = three({ B: [true, 0.02], C: [true, 0.1] });
  check("rank: stronger OK opens when cash covers one", symbols(runT(okPair, "pct:60/40", 1000, rankOpts)) === "C");
  const notOkPair = three({ X: [false, -0.2], Y: [false, -0.05] });
  check("rank: stronger not OK opens when cash covers one", symbols(runT(notOkPair, "pct:60/40", 1000, rankOpts)) === "Y");
}

{
  // A takes profit on day 1 (realized 599.4), Z opens on day 2, B is tested on day 3 with Z still open.
  // Reserve 60% of capital + realized (1599.4) blocks B; the capital-only bound (600) would not.
  const flat4 = [[100, 100, 100, 100], [100, 100, 100, 100], [100, 100, 100, 100], [100, 100, 100, 100]];
  const series = {
    A: ohlcRows([[100, 100, 100, 100], [322, 322, 322, 322], [322, 322, 322, 322], [322, 322, 322, 322]]),
    Z: ohlcRows(flat4, [2]),
    B: ohlcRows(flat4, [3]),
  };
  const r = runT(series, "pct:30/30/30", 1000, { reservePct: 60 });
  check("reserve basis: B is blocked by capital + realized", symbols(r) === "Z" && r.blocked.entries === 1, JSON.stringify([symbols(r), r.blocked, r.realizedNet]));
}

{
  // pct:50/50 from 1000: R1 500 at 100; R2 trigger 76.4, bought at min(open, trigger).
  const rowsFall = [[100, 100, 100, 100], [90, 92, 70, 85]];
  const stay = (r) => r.openAtEnd[0]?.rung === 1 && r.blocked.adds === 0;
  const bought = (r) => r.openAtEnd[0]?.rung === 2;
  const noRungs = (s) => runT({ A: s }, "pct:50/50", 1000, { trendMode: MODE, protect: ["no-rungs"] });

  check("no-rungs: a not-OK entry never adds, no blocked add", stay(noRungs(withTrend(ohlcRows(rowsFall), [false, true]))));
  check("no-rungs: an OK entry keeps R2", bought(noRungs(withTrend(ohlcRows(rowsFall), [true, false]))));
  check("no-rungs: an unknown entry keeps R2", bought(noRungs(withTrend(ohlcRows(rowsFall), [null, false]))));
  const later = [[100, 100, 100, 100], [100, 100, 100, 100], [90, 92, 70, 85]];
  check("no-rungs: stays suppressed after the reading turns OK", stay(noRungs(withTrend(ohlcRows(later), [false, true, true]))));

  const fallAt3 = [[100, 100, 100, 100], [100, 100, 100, 100], [100, 100, 100, 100], [100, 100, 100, 100], [90, 92, 70, 85]];
  check("entry trend: score reads its own bar (bad at 3)", stay(noRungs(withTrend(ohlcRows(fallAt3, [3]), [true, true, true, false, true]))));
  check("entry trend: score reads its own bar (OK at 3, bad at 2)", bought(noRungs(withTrend(ohlcRows(fallAt3, [3]), [true, true, false, true, true]))));

  const mstart = 1_769_385_600 + 7 * DAY;
  const monthly = (ok) => {
    const rows = [[100, 100.5, 99.5, 100], [100, 100.5, 99.5, 100], [90, 92, 70, 85]];
    const bars = rows.map(([o, h, l, c], i) => ({ time: mstart + i * DAY, open: o, high: h, low: l, close: c }));
    return runT({ A: withTrend({ bars, entry: bars.map(() => false) }, ok) }, "pct:50/50", 1000, { trendMode: MODE, protect: ["no-rungs"] }, "tp", "monthly");
  };
  check("entry trend: monthly on the first bar is unknown and keeps R2", bought(monthly([false, false, false])));
  // Monthly entry on a later bar k: bars from 01-26, first Monday 02-02 is index 7.
  const lateMonthly = (ok) => {
    const bars = Array.from({ length: 9 }, (_, i) => {
      const r = i === 8 ? [90, 92, 70, 85] : [100, 100.5, 99.5, 100];
      return { time: 1_769_385_600 + i * DAY, open: r[0], high: r[1], low: r[2], close: r[3] };
    });
    const arr = (kReading, prevReading) => bars.map((_, i) => (i === 7 ? kReading : i === 6 ? prevReading : true));
    return runT({ A: withTrend({ bars, entry: bars.map(() => false) }, arr(...ok)) }, "pct:50/50", 1000, { trendMode: MODE, protect: ["no-rungs"] }, "tp", "monthly");
  };
  check("entry trend: monthly reads k-1 (bad at k-1)", stay(lateMonthly([true, false])));
  check("entry trend: monthly reads k-1 (OK at k-1, bad at k)", bought(lateMonthly([false, true])));

  const flat = [99, 99, 99, 99];
  const lim = (rows, ok) => {
    const s = {
      bars: rows.map(([o, h, l, c], i) => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c })),
      entry: rows.map((_, i) => i === 1),
      macd: rows.map((_, i) => i === 1),
    };
    return runT({ A: withTrend(s, ok) }, "pct:50/50", 1000, { trendMode: MODE, protect: ["no-rungs"] }, "tp", "macd-limit");
  };
  const next1 = [flat, [100, 104, 98, 103], [102, 103, 99.5, 101], [95, 96, 70, 80]];
  check("entry trend: macd-limit reads the signal bar (bad at s, OK at s+1)", stay(lim(next1, [true, false, true, true])));
  const next2 = [flat, [100, 104, 98, 103], [104, 106, 103, 105], [104, 105, 99, 100], [95, 96, 70, 80]];
  check("entry trend: macd-limit fill on s+2 reads s (bad at s)", stay(lim(next2, [true, false, true, true, true])));
  check("entry trend: macd-limit fill on s+2 reads s, not s+1", bought(lim(next2, [true, true, false, true, true])));

  const gated = (ok, rows = rowsFall) => runT({ A: withTrend(ohlcRows(rows), ok) }, "pct:50/50", 1000, { trendMode: MODE, protect: ["gated-rungs"] });
  const g = gated([true, false]);
  check(
    "gated-rungs: previous close OK fills at the trigger",
    bought(g) && close(g.openAtEnd[0].unrealized, 500 * 0.85 + (500 / 76.4) * 85 - 1000),
    JSON.stringify(g.openAtEnd),
  );
  const same_ = gated([false, true], [[100, 100, 100, 100], [80, 92, 70, 85]]);
  check("gated-rungs: the same-bar reading does not arm the limit", stay(same_));
  const arming = gated([false, true, true], [[100, 100, 100, 100], [80, 92, 70, 75], [72, 73, 71, 72]]);
  check(
    "gated-rungs: arming below the trigger fills at the open",
    bought(arming) && close(arming.openAtEnd[0].unrealized, 500 * 0.72 + (500 / 72) * 72 - 1000),
    JSON.stringify(arming.openAtEnd),
  );
  check("gated-rungs: an unknown previous reading arms the limit", bought(gated([null, false])));
}

{
  const rc = (rows, entryDays, rungConfirm = "score") => runT({ A: ohlcRows(rows, entryDays) }, "pct:50/50", 1000, { rungConfirm });
  const fallBelow = [[100, 100, 100, 100], [90, 92, 70, 75]];
  const fallBack = [[100, 100, 100, 100], [90, 92, 70, 85]];
  const confirmed = rc(fallBelow, [0, 1]);
  check(
    "rung-confirm score: score bar closing below the trigger buys at the close",
    confirmed.openAtEnd[0]?.rung === 2 && close(confirmed.openAtEnd[0].unrealized, 500 * 0.75 + (500 / 75) * 75 - 1000),
    JSON.stringify(confirmed.openAtEnd),
  );
  const noScore = rc(fallBelow, [0]);
  check("rung-confirm score: no score on the bar, no add and no blocked add", noScore.openAtEnd[0]?.rung === 1 && noScore.blocked.adds === 0);
  check("rung-confirm score: score bar closing back above the trigger does not buy", rc(fallBack, [0, 1]).openAtEnd[0]?.rung === 1);
  const off = rc(fallBack, [0], null);
  check("rung-confirm off: the limit still fills at the trigger", off.openAtEnd[0]?.rung === 2 && off.rungConfirm === null);
  check("rung-confirm: result records the mode", confirmed.rungConfirm === "score");
  check("rung-confirm: parseArgs reads the list", JSON.stringify(parseArgs(["--rung-confirm", "none,score"]).rungConfirm) === JSON.stringify([null, "score"]));
  let threw = false;
  try {
    parseArgs(["--rung-confirm", "macd"]);
  } catch {
    threw = true;
  }
  check("rung-confirm: unknown mode is rejected", threw);
}

{
  const rows = (r1) => ohlcRows([[100, 100, 100, 100], r1]);
  const pair = (reservePct) =>
    runT({ A: rows([90, 92, 70, 85]), B: rows([100, 100, 100, 100]) }, "pct:40/40", 1000, { reservePct });
  const r30 = pair(30);
  check(
    "reserve 30: B blocked, A's R2 fills into the reserve",
    symbols(r30) === "A" && r30.blocked.entries === 1 && r30.blocked.adds === 0 && r30.openAtEnd[0].rung === 2 && close(r30.minCash, 200),
    JSON.stringify([r30.blocked, r30.openAtEnd, r30.minCash]),
  );
  const r0 = pair(0);
  check("reserve 0: both open and A's R2 is a blocked add", symbols(r0) === "A,B" && r0.blocked.entries === 0 && r0.blocked.adds === 1);
  const r20 = pair(20);
  check("reserve 20: exactly at the bound is allowed", symbols(r20) === "A,B" && close(r20.minCash, 200), JSON.stringify([symbols(r20), r20.minCash]));
}

{
  const flatRows = [[100, 100, 100, 100], [100, 100, 100, 100], [100, 100, 100, 100]];
  const dropRows = [[100, 100, 100, 100], [90, 92, 70, 85], [85, 86, 84, 85]];
  const mk = (rows, ok, st) => withTrend(ohlcRows(rows), ok, ok.map(() => st));
  const series = {
    A: mk(dropRows, [true, false, false], 0.1),
    B: mk(dropRows, [false, true, true], -0.1),
    C: mk([[100, 100, 100, 100], [105, 120, 105, 110], [110, 110, 110, 110]], [true, true, true], 0.05),
    D: mk(flatRows, [false, true, true], -0.2),
  };
  const r = runT(series, "pct:30/30/30", 1000, { trendMode: MODE, protect: ["rank", "no-rungs", "gated-rungs"], reservePct: 20 });
  check("combined options: an R2 is bought", r.openAtEnd.some((l) => l.rung >= 2) && symbols(r) === "A", JSON.stringify(r.openAtEnd));
  check("combined options: entries are blocked and a ladder is open", r.blocked.entries === 2 && r.openAtEndCount === 1, JSON.stringify(r.blocked));
  check("combined options: a ladder takes profit", r.closedCount === 1 && r.closed[0].symbol === "C" && r.realizedNet !== 0, JSON.stringify(r.closed));
  check("combined options: cash never negative", r.minCash >= -1e-9, String(r.minCash));
  check("combined options: end equity = capital + realized + unrealized", close(r.endEquity, 1000 + r.realizedNet + r.openUnrealized), `${r.endEquity}`);
}

{
  // Computed path: no injected trend. Falling series, entry at bar 219, R2 trigger reached on bar 220.
  const closes = Array.from({ length: 221 }, (_, i) => 400 - i);
  const bars = closes.map((c, i) => (i === 220 ? { time: T0 + i * DAY, open: 180, high: 180, low: 130, close: 150 } : { time: T0 + i * DAY, open: c, high: c, low: c, close: c }));
  const s = { bars, entry: bars.map((_, i) => i === 219) };
  const guarded = runT({ A: s }, "pct:50/50", 1000, { trendMode: "sma200", protect: ["no-rungs"] });
  const free = runT({ A: s }, "pct:50/50", 1000, { trendMode: "sma200" });
  check("computed trend: no-rungs suppresses R2", guarded.openAtEnd[0]?.rung === 1 && guarded.blocked.adds === 0, JSON.stringify(guarded.openAtEnd));
  check("computed trend: unprotected run buys R2", free.openAtEnd[0]?.rung === 2, JSON.stringify(free.openAtEnd));
}

{
  for (const [fn, good, bad] of [
    [parseTrend, ["sma200", "sma200-slope", "ema50-200", "mom126"], ["sma100", "", "none"]],
    [parseReserve, ["0", "20", "99.5"], ["-1", "100", "abc", ""]],
  ]) {
    for (const g of good) check(`parser accepts ${g}`, (() => { try { fn(g); return true; } catch { return false; } })());
    for (const b of bad) check(`parser rejects "${b}"`, (() => { try { fn(b); return false; } catch { return true; } })());
  }
  check("parseProtect: none is empty", same(parseProtect("none"), []));
  check("parseProtect: combination", same(parseProtect("rank+gated-rungs"), ["rank", "gated-rungs"]));
  check("parseReserve: number", parseReserve("20") === 20);

  const throwsNaming = (argv, re) => {
    try {
      parseArgs(argv);
      return false;
    } catch (e) {
      return re.test(e.message);
    }
  };
  check("parseArgs refuses --trend sma100", throwsNaming(["--trend", "sma100", "--protect", "none"], /--trend/));
  check("parseArgs refuses --protect stop", throwsNaming(["--trend", "sma200", "--protect", "stop"], /--protect/));
  check("parseArgs refuses --protect empty", throwsNaming(["--trend", "sma200", "--protect", ""], /--protect/));
  check("parseArgs refuses --protect none+rank", throwsNaming(["--trend", "sma200", "--protect", "none+rank"], /--protect/));
  check("parseArgs refuses --protect without --trend", throwsNaming(["--protect", "rank"], /--trend|--protect/));
  check("parseArgs refuses --trend without --protect", throwsNaming(["--trend", "sma200"], /--trend|--protect/));
  for (const v of ["-1", "100", "abc"]) check(`parseArgs refuses --reserve ${v}`, throwsNaming(["--reserve", v], /--reserve/));

  const d = parseArgs([]);
  check("parseArgs defaults: options off", same(d.trend, [null]) && same(d.protect, [[]]) && same(d.reserve, [0]));
  const o = parseArgs(["--trend", "sma200,mom126", "--protect", "none,rank+gated-rungs", "--reserve", "0,20"]);
  check("parseArgs reads the option lists", same(o.trend, ["sma200", "mom126"]) && same(o.protect, [[], ["rank", "gated-rungs"]]) && same(o.reserve, [0, 20]));
  const rOnly = parseArgs(["--reserve", "10"]);
  check("parseArgs: reserve alone is allowed", same(rOnly.reserve, [10]));

  const base = { A: instrument([100, 100], [0]) };
  const plain = [runT(base, "pct:50/50", 1000)];
  const withOpt = [runT(base, "pct:50/50", 1000), runT(base, "pct:50/50", 1000, { trendMode: "sma200", protect: [] })];
  const header = (rs) => renderTable(rs).split("\n").find((l) => l.startsWith("Entry"));
  check("table: default has no Protect column", !header(plain).includes("Protect"));
  const lines = renderTable(withOpt).split("\n");
  check("table: Protect column when an option is used", /Protect$/.test(lines[0]) && /sma200 none r0$/.test(lines[2]) && /- none r0$/.test(lines[1]), lines.join("|"));
}

{
  // Two bars on one day for A: only the first may fund the entry.
  const bars = [T0, T0 + 3600, T0 + DAY].map((time) => ({ time, open: 100, high: 100, low: 100, close: 100 }));
  const dup = (extra = {}) => runT({ A: { bars, entry: [true, true, false], macd: [true, true, false] } }, "pct:40/40", 1000, extra);
  for (const [name, extra] of [["default", {}], ["rank", { trendMode: MODE, protect: ["rank"] }]]) {
    const r = dup(extra);
    check(`duplicate same-day bars fund once (${name})`, close(r.minCash, 600) && close(r.endEquity, 1000) && r.openAtEndCount === 1, JSON.stringify([r.minCash, r.endEquity]));
    check(`duplicate same-day bars keep the equity identity (${name})`, close(r.endEquity, 1000 + r.realizedNet + r.openUnrealized));
  }
  // Signal on day 0; day 1 holds a fill, a new signal, then a second fill bar.
  const limBars = [T0, T0 + DAY, T0 + DAY + 3600, T0 + DAY + 7200].map((time) => ({ time, open: 100, high: 100, low: 100, close: 100 }));
  const limSeries = { A: { bars: limBars, entry: [true, false, true, false], macd: [true, false, true, false] } };
  for (const [name, extra] of [["default", {}], ["rank", { trendMode: MODE, protect: ["rank"] }]]) {
    const r = runT(limSeries, "pct:40/40", 1000, extra, "tp", "macd-limit");
    check(`duplicate same-day bars fund once under macd-limit (${name})`, close(r.minCash, 600) && close(r.endEquity, 1000) && r.openAtEndCount === 1, JSON.stringify([r.minCash, r.endEquity, r.openAtEndCount]));
  }
}

{
  const cap = (series, maxOpen, extra = {}) =>
    runPortfolio({ series: new Map(Object.entries(series)), sizing: parseSizing("pct:20/20"), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: "score", maxOpen, ...extra });
  const r = cap({ A: instrument([100, 100], [0]), B: instrument([100, 100], [0]), C: instrument([100, 100], [0]) }, 2);
  check("maxOpen: A and B open, C blocked", r.openAtEnd.map((l) => l.symbol).join() === "A,B" && r.blocked.entries === 1, JSON.stringify([r.openAtEnd, r.blocked]));
  check("maxOpen: recorded on the result", r.maxOpen === 2 && cap({ A: instrument([100, 100], [0]) }, null).maxOpen === null);

  const freed = cap({ A: instrument([100, 110, 110], [0]), B: instrument([50, 50, 50], [0]), D: instrument([30, 30, 30], [1]) }, 2);
  check("maxOpen: a same-day close frees the slot", freed.closed.length === 1 && freed.closed[0].symbol === "A" && freed.openAtEnd.map((l) => l.symbol).join() === "B,D" && freed.blocked.entries === 0, JSON.stringify([freed.closed, freed.openAtEnd, freed.blocked]));

  for (const bad of [0, -1, 1.5, "20"]) {
    let threw = false;
    try {
      cap({ A: instrument([100, 100], [0]) }, bad);
    } catch {
      threw = true;
    }
    check(`maxOpen refuses ${JSON.stringify(bad)}`, threw);
  }

  const three = { A: instrument([100, 95, 120, 90], [0, 2]), B: instrument([40, 44, 30, 31], [0]), C: instrument([60, 60, 66, 66], [1]) };
  const { maxOpen: capped, ...cappedRest } = cap(three, 3);
  const { maxOpen: none, ...noneRest } = cap(three, null);
  check("maxOpen: a cap that never binds changes nothing", JSON.stringify(cappedRest) === JSON.stringify(noneRest) && capped === 3 && none === null);
  const omitted = runPortfolio({ series: new Map(Object.entries(three)), sizing: parseSizing("pct:20/20"), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: "score" });
  const nulls = cap(three, null, { seed: null, escalationStepPct: null, tpCapPts: null, triggersPct: null });
  check("tuning options passed as explicit nulls equal omitting them", JSON.stringify(nulls) === JSON.stringify(omitted));
}

{
  const gen = mulberry32(1);
  const first = [gen(), gen(), gen()];
  const want = [0.6270739405881613, 0.002735721180215478, 0.5274470399599522];
  check("mulberry32(1) first three outputs", first.every((x, k) => x === want[k]), JSON.stringify(first));

  const opts = (series, sizing, extra = {}) =>
    runPortfolio({ series: new Map(Object.entries(series)), sizing: parseSizing(sizing), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: "score", ...extra });
  const abc = () => ({ A: instrument([100, 100], [0]), B: instrument([100, 100], [0]), C: instrument([100, 100], [0]) });
  const without = (r, ...keys) => JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => !keys.includes(k))));

  const r1 = opts(abc(), "pct:40/40", { seed: 1 });
  check("seed 1 funds C and A, blocks B", r1.openAtEnd.map((l) => l.symbol).sort().join() === "A,C" && r1.blocked.entries === 1 && r1.seed === 1, JSON.stringify([r1.openAtEnd, r1.blocked]));
  check("seed recorded null by default", opts(abc(), "pct:40/40").seed === null);
  check("repeated seed 7 is deep-equal", JSON.stringify(opts(abc(), "pct:60/40", { seed: 7 })) === JSON.stringify(opts(abc(), "pct:60/40", { seed: 7 })));
  const opened = new Set();
  for (let seed = 1; seed <= 20; seed++) for (const l of opts(abc(), "pct:60/40", { seed }).openAtEnd) opened.add(l.symbol);
  check("seeds 1-20 open at least two different symbols", opened.size >= 2, [...opened].join());

  const singles = () => ({ A: instrument([100, 100, 100], [0]), B: instrument([100, 100, 100], [1]), C: instrument([100, 100, 100], [2]) });
  check("single-candidate days draw nothing", without(opts(singles(), "pct:20/20", { seed: 5 }), "seed") === without(opts(singles(), "pct:20/20"), "seed"));

  for (const bad of [-1, 1.5, 2 ** 32, "1", NaN]) {
    let threw = false;
    try {
      opts(abc(), "pct:40/40", { seed: bad });
    } catch {
      threw = true;
    }
    check(`seed refuses ${JSON.stringify(bad)}`, threw);
  }
  let rankThrew = false;
  try {
    opts(abc(), "pct:40/40", { seed: 1, trendMode: "sma200", protect: ["rank"] });
  } catch {
    rankThrew = true;
  }
  check("seed with rank is refused", rankThrew);
  check("seed 0 and 2^32-1 are accepted", opts(abc(), "pct:40/40", { seed: 0 }).seed === 0 && opts(abc(), "pct:40/40", { seed: 2 ** 32 - 1 }).seed === 2 ** 32 - 1);

  check("seed 1 funded order is unsorted C,A", r1.openAtEnd.map((l) => l.symbol).join() === "C,A", r1.openAtEnd.map((l) => l.symbol).join());

  const multi = { A: instrument([100, 100, 100], [0]), B: instrument([100, 100, 100], [0]), C: instrument([100, 100, 100], [0]), D: instrument([100, 100, 100], [0]), E: instrument([100, 100, 100], [1]), F: instrument([100, 100, 100], [1]), G: instrument([100, 100, 100], [1]) };
  const seq = opts(multi, "pct:10/10", { seed: 1 }).openAtEnd.map((l) => l.symbol).join();
  check("seed 1 funds D,B,A,C then E,F,G across two multi-candidate days", seq === "D,B,A,C,E,F,G", seq);

  const lone = { X: instrument([100, 100, 100], [0]), A: instrument([100, 100, 100], [1]), B: instrument([100, 100, 100], [1]), C: instrument([100, 100, 100], [1]), D: instrument([100, 100, 100], [1]) };
  const loneSeq = opts(lone, "pct:10/10", { seed: 1 }).openAtEnd.map((l) => l.symbol).join();
  check("a single-candidate day draws nothing from the stream", loneSeq === "X,D,B,A,C", loneSeq);

  const quiet = { X: instrument([100, 100, 100], []), A: instrument([100, 100, 100], [1]), B: instrument([100, 100, 100], [1]), C: instrument([100, 100, 100], [1]), D: instrument([100, 100, 100], [1]) };
  const quietSeq = opts(quiet, "pct:10/10", { seed: 1 }).openAtEnd.map((l) => l.symbol).join();
  check("a day with no candidates draws nothing from the stream", quietSeq === "D,B,A,C", quietSeq);
  const mixed = { X: instrument([100, 100, 100, 100], []), Y: instrument([100, 100, 100, 100], [1]), A: instrument([100, 100, 100, 100], [2]), B: instrument([100, 100, 100, 100], [2]), C: instrument([100, 100, 100, 100], [2]), D: instrument([100, 100, 100, 100], [2]) };
  const mixedSeq = opts(mixed, "pct:10/10", { seed: 1 }).openAtEnd.map((l) => l.symbol).join();
  check("empty, single and multi-candidate days draw only on the multi day", mixedSeq === "Y,D,B,A,C", mixedSeq);

  const dupBars = [T0, T0 + 3600, T0 + DAY].map((time) => ({ time, open: 100, high: 100, low: 100, close: 100 }));
  const dup = opts({ A: { bars: dupBars, entry: [true, true, false] } }, "pct:40/40", { seed: 1 });
  check("duplicate same-day bars fund once under a seed", close(dup.minCash, 600) && close(dup.endEquity, 1000) && dup.openAtEndCount === 1 && close(dup.endEquity, 1000 + dup.realizedNet + dup.openUnrealized), JSON.stringify([dup.minCash, dup.endEquity, dup.openAtEndCount]));
}

{
  const fixture = (extra = {}, highs = { 200: 107 }) =>
    runPortfolio({
      series: new Map([["A", instrument(Array(201).fill(100), [0], [], {}, highs)]]),
      sizing: parseSizing("pct:50/50@5/3"),
      capital: 1000,
      start: "2026-01-01",
      end: null,
      exitMode: "tp",
      entryMode: "score",
      ...extra,
    });
  const without = (r, ...keys) => JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => !keys.includes(k))));
  const sold = (r) => (r.closedCount === 1 && r.closed[0].closeDate === "2026-07-24" ? r.closed[0].price : null);
  check("escalation: default step does not sell at 107", fixture().closedCount === 0);
  for (const step of [0, 0.5]) {
    const r = fixture({ escalationStepPct: step });
    check(`escalation: step ${step} sells at 105.56`, sold(r) != null && close(sold(r), 100 * (1 + 5 / 0.9 / 100), 1e-6) && r.escalationStepPct === step, JSON.stringify(r.closed));
  }
  for (const bad of [-1, NaN, Infinity, "1"]) {
    let threw = false;
    try {
      fixture({ escalationStepPct: bad });
    } catch {
      threw = true;
    }
    check(`escalationStepPct refuses ${JSON.stringify(bad)}`, threw);
  }
  check("escalation: step 1 changes nothing", without(fixture({ escalationStepPct: 1 }), "escalationStepPct") === without(fixture(), "escalationStepPct") && fixture().escalationStepPct === null);

  const trig = (extra = {}, sizing = "pct:50/50") => {
    const bars = [
      { time: T0, open: 100, high: 100, low: 100, close: 100 },
      { time: T0 + DAY, open: 90, high: 90, low: 79, close: 90 },
    ];
    return runPortfolio({ series: new Map([["A", { bars, entry: [true, false] }]]), sizing: parseSizing(sizing), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: "score", ...extra });
  };
  const t1 = trig({ triggersPct: [-20] });
  check("triggers [-20] buys R2 at 80", close(t1.openInvested, 1000) && close(t1.openUnrealized, 12.5), JSON.stringify([t1.openInvested, t1.openUnrealized]));
  check("triggers default does not buy R2", close(trig().openInvested, 500) && trig().triggersPct === null);
  const bads = [
    [[-20, -35], "pct:50/50"],
    [[-35, -20], "pct:8/13/21"],
    [[-20, -20], "pct:8/13/21"],
    [[0], "pct:50/50"],
    [[-100], "pct:50/50"],
    [[5], "pct:50/50"],
    [[], "pct:50/50"],
    ["-20", "pct:50/50"],
  ];
  for (const [list, sizing] of bads) {
    let threw = false;
    try {
      trig({ triggersPct: list }, sizing);
    } catch {
      threw = true;
    }
    check(`triggersPct refuses ${JSON.stringify(list)} on ${sizing}`, threw);
  }
  check("triggers [-23.6, -38.2] changes nothing", without(trig({ triggersPct: [-23.6, -38.2] }, "pct:4/6.5/10.5@5/3/2"), "triggersPct") === without(trig({}, "pct:4/6.5/10.5@5/3/2"), "triggersPct"));
}

{
  const fixture = (extra = {}) =>
    runPortfolio({
      series: new Map([["A", instrument(Array(201).fill(100), [0], [], {}, { 200: 107 })]]),
      sizing: parseSizing("pct:50/50@5/3"),
      capital: 1000,
      start: "2026-01-01",
      end: null,
      exitMode: "tp",
      entryMode: "score",
      ...extra,
    });
  const without = (r, ...keys) => JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => !keys.includes(k))));
  const c1 = fixture({ tpCapPts: 1 });
  check("tpCapPts 1 sells at 106.67", c1.closedCount === 1 && close(c1.closed[0].price, 100 * (1 + 6 / 0.9 / 100), 1e-6) && c1.tpCapPts === 1, JSON.stringify(c1.closed));
  const c0 = fixture({ tpCapPts: 0 });
  check("tpCapPts 0 sells at 105.56", c0.closedCount === 1 && close(c0.closed[0].price, 100 * (1 + 5 / 0.9 / 100), 1e-6), JSON.stringify(c0.closed));
  check("tpCapPts 3 does not sell", fixture({ tpCapPts: 3 }).closedCount === 0);
  for (const bad of [-1, NaN, "3"]) {
    let threw = false;
    try {
      fixture({ tpCapPts: bad });
    } catch {
      threw = true;
    }
    check(`tpCapPts refuses ${JSON.stringify(bad)}`, threw);
  }
  const c4 = fixture({ tpCapPts: 1, sizing: parseSizing("pct:50/50@4/3") });
  check("tpCapPts uses the run's own net TPs", c4.closedCount === 1 && close(c4.closed[0].price, 100 * (1 + 5 / 0.9 / 100), 1e-6), JSON.stringify(c4.closed));
  check("tpCapPts 1000 changes nothing", without(fixture({ tpCapPts: 1000 }), "tpCapPts") === without(fixture(), "tpCapPts") && fixture().tpCapPts === null);
  const f1 = fixture({ fixedTpFromRung: 1 });
  check("fixedTpFromRung 1 sells R1 at its unescalated 105.56", f1.closedCount === 1 && close(f1.closed[0].price, 100 * (1 + 5 / 0.9 / 100), 1e-6) && f1.fixedTpFromRung === 1, JSON.stringify(f1.closed));
  check("fixedTpFromRung 2 leaves R1 escalated", fixture({ fixedTpFromRung: 2 }).closedCount === 0 && fixture().fixedTpFromRung === null);
  const f1c = fixture({ fixedTpFromRung: 1, tpCapPts: 1 });
  check("fixedTpFromRung wins over tpCapPts on its rungs", f1c.closedCount === 1 && close(f1c.closed[0].price, 100 * (1 + 5 / 0.9 / 100), 1e-6), JSON.stringify(f1c.closed));
  for (const bad of [0, 1.5, "2"]) {
    let threw = false;
    try {
      fixture({ fixedTpFromRung: bad });
    } catch {
      threw = true;
    }
    check(`fixedTpFromRung refuses ${JSON.stringify(bad)}`, threw);
  }
  check("fixed-tp-from: parseArgs reads the list", JSON.stringify(parseArgs(["--fixed-tp-from", "none,4"]).fixedTpFrom) === JSON.stringify([null, 4]));
  let threwArg = false;
  try {
    parseArgs(["--fixed-tp-from", "0"]);
  } catch {
    threwArg = true;
  }
  check("fixed-tp-from: rung 0 is rejected", threwArg);
}

{
  const mk = (rows, entry) => ({
    bars: rows.map(([open, high, low, close], i) => ({ time: T0 + i * DAY, open, high, low, close })),
    entry: rows.map((_, i) => entry.includes(i)),
  });
  // Day 0 entries; day 1 dips to the -20% trigger; day 3 hits the capped TP and frees a slot for E.
  const path5 = [[100, 100, 100, 100], [80, 80, 75, 78], [90, 90, 90, 90], [130, 130, 130, 130], [130, 130, 130, 130]];
  const half = path5.map((r) => r.map((x) => x * 0.5));
  const series = new Map([["A", mk(path5, [0])], ["B", mk(path5, [0])], ["C", mk(path5, [0])], ["D", mk(half, [0, 3])], ["E", mk(path5, [3])]]);
  const r = runPortfolio({ series, sizing: parseSizing("pct:20/20@5/3"), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: "score", maxOpen: 2, seed: 3, escalationStepPct: 0.5, tpCapPts: 2, triggersPct: [-20] });
  check("combined: the fixture exercises closes, rung adds and blocked entries", r.closedCount === 2 && r.rungAtClose.R2 === 2 && r.blocked.entries === 2 && r.openAtEndCount === 1, JSON.stringify([r.closedCount, r.rungAtClose, r.blocked, r.openAtEndCount]));
  check("combined: cash never negative", r.minCash >= 0 && close(r.minCash, 200), String(r.minCash));
  const ladders = [...r.closed.map((c) => [c.openDate, c.closeDate]), ...r.openAtEnd.map((l) => [l.openDate, null])];
  const days = ["2026-01-05", "2026-01-06", "2026-01-07", "2026-01-08", "2026-01-09"];
  const openCounts = days.map((d) => ladders.filter(([o, c]) => o <= d && (c === null || c > d)).length);
  check("combined: never more than 2 open ladders", openCounts.every((n) => n <= 2) && Math.max(...openCounts) === 2, openCounts.join());
  check("combined: end equity is capital plus realized plus unrealized", close(r.endEquity, 1000 + r.realizedNet + r.openUnrealized) && close(r.endEquity, 1333), String(r.endEquity));
}

const CLI = fileURLToPath(new URL("../../tools/ladder_portfolio_backtest.mjs", import.meta.url));
{
  const flat = [100, 100, 100, 100, 100, 100];
  const runMin = (series, minHistory, sizing = "pct:50/50") =>
    runPortfolio({ series: new Map(Object.entries(series)), sizing: parseSizing(sizing), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: "score", minHistory });
  const openDays = (r) => [...r.openAtEnd, ...r.closed].map((l) => l.openDate);

  const early = runMin({ A: instrument(flat, [2, 3]) }, 4);
  check("minHistory 4: signal on bar 2 is ignored, bar 3 opens", same(openDays(early), ["2026-01-08"]), JSON.stringify(openDays(early)));
  check("minHistory 4: blocked entries stay 0", early.blocked.entries === 0);
  check("minHistory 4 records its value", early.minHistory === 4);
  check("minHistory 3 admits bar 2", same(openDays(runMin({ A: instrument(flat, [2]) }, 3)), ["2026-01-07"]));

  const two = { A: instrument(flat, [2]), B: instrument(flat, [2]) };
  check("without minHistory the second same-day signal is blocked", runMin(two, null, "pct:60/40").blocked.entries === 1);
  const ineligible = runMin(two, 4, "pct:60/40");
  check("ineligible signals are not offered, so not blocked", ineligible.blocked.entries === 0 && ineligible.openAtEndCount === 0);

  // Rung adds are not gated: the ladder opens on bar 3 and adds on bar 5 while d + 1 < N is never consulted.
  const dip = ohlcRows([[100, 100, 100, 100], [100, 100, 100, 100], [100, 100, 100, 100], [100, 100, 100, 100], [100, 100, 60, 70]], [3]);
  const added = runMin({ A: dip }, 4);
  check("minHistory leaves rung adds alone", added.openAtEnd[0]?.rung >= 2, JSON.stringify(added.openAtEnd));

  {
    const rows = [[99, 99, 99, 99], [100, 104, 100, 103], [98, 103, 97, 101], [99, 100, 97, 99], [99, 99, 99, 99]];
    const mk = (days) => ({ A: { ...ohlcRows(rows, days), macd: rows.map((_, i) => days.includes(i)) } });
    const goLimit = (days, minHistory) => {
      const r = runPortfolio({ series: new Map(Object.entries(mk(days))), sizing: parseSizing("pct:50/50"), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: "macd-limit", minHistory });
      return openDays(r);
    };
    check("macd-limit: an ineligible order filling does not remove an eligible same-bar order", same(goLimit([1, 2], 3), ["2026-01-08"]), JSON.stringify(goLimit([1, 2], 3)));
    check("macd-limit: the eligible order alone fills the same way", same(goLimit([2], 3), ["2026-01-08"]));
    check("macd-limit: without minHistory the earlier order fills first", same(goLimit([1, 2], null), goLimit([1], null)));
  }

  for (const bad of [0, -1, 1.5, "420", NaN]) {
    let msg = null;
    try {
      runMin({ A: instrument(flat, [3]) }, bad);
    } catch (e) {
      msg = e.message;
    }
    check(`minHistory ${JSON.stringify(bad)} is refused naming minHistory`, msg !== null && /minHistory/.test(msg), String(msg));
  }

  const withN1 = runMin({ A: instrument(flat, [0, 3]), B: instrument(flat, [2]) }, 1);
  const { minHistory: _mh, rungReach: _rr, stuckAtEnd: _sa, ...n1 } = withN1;
  const base = runMin({ A: instrument(flat, [0, 3]), B: instrument(flat, [2]) }, null);
  check("minHistory 1 equals null apart from the key", same(n1, base) && withN1.minHistory === 1);
  check("minHistory null adds no key", !("minHistory" in base));
}

const SW_PS = 0.01;
const SW_PARAMS = { pivotBars: 3, confirmPoints: 50 };
const swingWalk = (seed, n) => {
  const rng = mulberry32(seed);
  let prev = 100;
  return Array.from({ length: n }, (_, i) => {
    const c = 100 + 0.97 * (prev - 100) + (rng() - 0.5) * 3;
    const o = prev;
    prev = c;
    return { time: T0 + i * DAY, open: o, high: Math.max(o, c) + rng() * 0.5, low: Math.min(o, c) - rng() * 0.5, close: c };
  });
};
// Shortest prefix 0..j whose structure confirms each pivot, with the confirmationBarIndex that prefix reports.
const firstConfirming = (bars) => {
  const m = new Map();
  for (let j = 0; j < bars.length; j++) {
    for (const p of computeSwingStructure(bars.slice(0, j + 1), SW_PS, SW_PARAMS).pivots) {
      const key = `${p.isHigh ? "H" : "L"}${p.barTime}`;
      if (p.isConfirmed && !m.has(key)) m.set(key, { j, c: p.confirmationBarIndex, isHigh: p.isHigh, time: p.barTime });
    }
  }
  return m;
};

{
  // Swing readings (task 3.2).
  const PS = SW_PS;
  const PARAMS = SW_PARAMS;
  const NULL_READING = { H: null, Hp: null, L: null, Lp: null, Lpp: null, lowerLowTime: null };
  const walk = swingWalk;
  const timesOf = (r) => [r.H?.time, r.Hp?.time, r.L?.time, r.Lp?.time, r.lowerLowTime].filter((t) => t != null);
  const bars700 = walk(7, 700);
  const full = swingReadings(bars700, PS);

  check("readings: one per bar", full.length === 700);
  check("readings: the walk gives non-null readings", full.filter((r) => r.H && r.Hp && r.L && r.Lp).length > 300, String(full.filter((r) => r.H && r.Hp && r.L && r.Lp).length));
  check("readings: some lower low is recorded", full.some((r) => r.lowerLowTime !== null));
  for (const r of full) {
    const keys = Object.keys(r).join();
    if (keys !== "H,Hp,L,Lp,Lpp,lowerLowTime") {
      check("readings: shape", false, keys);
      break;
    }
  }
  const sample = full.find((r) => r.H && r.L);
  check("readings: pivots carry time and extreme", typeof sample.H.time === "number" && typeof sample.H.high === "number" && typeof sample.L.time === "number" && typeof sample.L.low === "number", JSON.stringify(sample));

  // Prefix invariance, strict: every k, with the tail removed and with the tail replaced by garbage.
  let prefixBad = -1;
  const garbage = (b) => ({ ...b, open: b.open * 7, high: b.high * 9, low: b.low / 5, close: b.close * 3 });
  for (let k = 0; k < 700 && prefixBad < 0; k++) {
    const cut = swingReadingAt(bars700.slice(0, k + 1), k, PS);
    const dirty = swingReadingAt([...bars700.slice(0, k + 1), ...bars700.slice(k + 1).map(garbage)], k, PS);
    if (!isDeepStrictEqual(cut, full[k]) || !isDeepStrictEqual(dirty, full[k])) prefixBad = k;
  }
  check("readings: reading k is identical with the bars after k removed or replaced, for every k", prefixBad < 0, `first differing k ${prefixBad}`);
  for (const k of [0, 8, 9, 10, 57, 250, 418, 419, 420, 421, 699]) {
    const sub = swingReadings(bars700.slice(0, k + 1), PS);
    check(`readings: swingReadings on the first ${k + 1} bars equals the full run's first ${k + 1}`, sub.length === k + 1 && isDeepStrictEqual(sub, full.slice(0, k + 1)));
  }
  check("readings: the strict deep-equal rejects a changed reading", !isDeepStrictEqual({ ...full[300], lowerLowTime: 1 }, full[300]));

  // A high pivot is read only from the bar after the confirmationBarIndex its shortest confirming prefix reports.
  {
    let tested = 0;
    for (const seed of [11, 12, 13, 14, 15, 16, 17, 18]) {
      const bars = walk(seed, 160);
      const readings = swingReadings(bars, PS);
      for (const piv of firstConfirming(bars).values()) {
        if (!piv.isHigh) continue;
        const c = piv.c;
        tested += 1;
        const early = readings.slice(0, c + 1).findIndex((r) => timesOf(r).includes(piv.time));
        check(`readings: shortest confirming prefix of the high at ${piv.time} ends at c + 1`, piv.j === c + 1, `j ${piv.j}, c ${c}`);
        check(`readings: the high at ${piv.time} (c ${c}) is absent before bar ${c + 1}`, early < 0, `first read at ${early}`);
        check(`readings: the high at ${piv.time} is read on bar ${c + 1}`, timesOf(readings[c + 1]).includes(piv.time), JSON.stringify(readings[c + 1]));
      }
    }
    check("readings: the confirmation fixtures exercised enough high pivots", tested >= 20, String(tested));
  }

  // Short history, base pivots, window edge.
  const nine = swingReadings(bars700.slice(0, 9), PS);
  check("readings: under 10 bars are all null", nine.length === 9 && nine.every((r) => isDeepStrictEqual(r, NULL_READING)));
  check("readings: the first 9 readings of a long series are all null", full.slice(0, 9).every((r) => isDeepStrictEqual(r, NULL_READING)));
  {
    let baseSeen = 0;
    let leaked = 0;
    for (let i = 20; i < 700; i += 7) {
      const win = bars700.slice(Math.max(0, i - 419), i + 1);
      const st = computeSwingStructure(win, PS, PARAMS);
      const baseTimes = st.pivots.filter((p) => !p.isConfirmed).map((p) => p.barTime);
      baseSeen += baseTimes.length;
      leaked += timesOf(full[i]).filter((t) => baseTimes.includes(t)).length;
    }
    check("readings: windows with base pivots were checked", baseSeen >= 100, String(baseSeen));
    check("readings: base pivots are never read", leaked === 0, String(leaked));
  }
  {
    // Old structure, then 640 strictly rising bars with no pivots: only a window shorter than the history can forget it.
    const head = walk(21, 80);
    const last = head[79].close;
    const bars = Array.from({ length: 700 }, (_, i) => {
      if (i < 80) return head[i];
      const c = last + (i - 79);
      return { time: T0 + i * DAY, open: c, high: c + 0.2, low: c - 0.2, close: c };
    });
    const r = swingReadings(bars, PS);
    check("readings: the old structure is read while inside the window", r[419].H !== null && r[419].L !== null, JSON.stringify(r[419]));
    let stale = 0;
    for (let i = 500; i < 700; i++) if (!isDeepStrictEqual(r[i], NULL_READING)) stale += 1;
    check("readings: nothing older than 419 bars is read", stale === 0, String(stale));
  }
  {
    // The window is exactly 420 bars: windows of 419 and 421 bars give different readings on this walk.
    const ref = (i, size) => {
      const win = bars700.slice(Math.max(0, i - size + 1), i + 1);
      const c = computeSwingStructure(win, PS, PARAMS).pivots.filter((p) => p.isConfirmed);
      const out = { H: null, Hp: null, L: null, Lp: null, Lpp: null, lowerLowTime: null };
      const last = (isHigh, below) => {
        for (let k = below - 1; k >= 0; k--) if (c[k].isHigh === isHigh) return k;
        return -1;
      };
      const hi = last(true, c.length);
      if (hi >= 0) {
        out.H = { time: c[hi].barTime, high: c[hi].high };
        const hp = last(true, hi);
        if (hp >= 0) out.Hp = { time: c[hp].barTime, high: c[hp].high };
        const li = last(false, hi);
        if (li >= 0) {
          out.L = { time: c[li].barTime, low: c[li].low };
          const lp = last(false, li);
          if (lp >= 0) {
            out.Lp = { time: c[lp].barTime, low: c[lp].low };
            for (let k = last(false, lp); k >= 0; k = last(false, k)) {
              if (c[k].low < c[lp].low) {
                out.Lpp = { time: c[k].barTime, low: c[k].low };
                break;
              }
            }
          }
        }
      }
      const lows = c.filter((p) => !p.isHigh);
      for (let k = 1; k < lows.length; k++) if (lows[k].low < lows[k - 1].low) out.lowerLowTime = lows[k].barTime;
      return out;
    };
    let mismatch420 = 0;
    let differs419 = 0;
    let differs421 = 0;
    for (let i = 420; i < 700; i++) {
      const r420 = ref(i, 420);
      if (!isDeepStrictEqual(full[i], r420)) mismatch420 += 1;
      if (!isDeepStrictEqual(ref(i, 419), r420)) differs419 += 1;
      if (!isDeepStrictEqual(ref(i, 421), r420)) differs421 += 1;
    }
    check("readings: every reading from bar 420 on equals the reading of exactly the last 420 bars", mismatch420 === 0, String(mismatch420));
    check("readings: the walk tells a 419-bar window from a 420-bar one", differs419 > 0, String(differs419));
    check("readings: the walk tells a 421-bar window from a 420-bar one", differs421 > 0, String(differs421));
  }
  {
    // A lower low is strictly below the confirmed low before it: equal lows are not lower lows.
    const legs = (points) => {
      const cl = [];
      for (let k = 0; k < points.length - 1; k++) for (let st = 0; st < 6; st++) cl.push(points[k] + ((points[k + 1] - points[k]) * st) / 6);
      cl.push(points[points.length - 1]);
      return cl.map((c, i) => ({ time: T0 + i * DAY, open: c, high: c + 0.2, low: c - 0.2, close: c }));
    };
    const equal = legs([100, 110, 90, 115, 90, 120, 90, 125, 90, 130, 95, 140, 100]);
    const confirmedLows = computeSwingStructure(equal, PS, PARAMS).pivots.filter((p) => p.isConfirmed && !p.isHigh);
    check("lower low: the fixture confirms equal lows", confirmedLows.length >= 3 && confirmedLows[0].low === confirmedLows[1].low && confirmedLows[1].low === confirmedLows[2].low, JSON.stringify(confirmedLows.map((p) => p.low)));
    const rEq = swingReadingAt(equal, equal.length - 1, PS);
    check("lower low: equal confirmed lows leave lowerLowTime null", rEq.lowerLowTime === null, JSON.stringify(rEq));
    const falling = legs([100, 110, 95, 115, 90, 120, 85, 125, 90, 130]);
    const lows = computeSwingStructure(falling, PS, PARAMS).pivots.filter((p) => p.isConfirmed && !p.isHigh);
    const rFall = swingReadingAt(falling, falling.length - 1, PS);
    check("lower low: a strictly lower confirmed low sets lowerLowTime to its bar time", lows.length >= 2 && rFall.lowerLowTime === lows[lows.length - 1].barTime && lows[lows.length - 1].low < lows[lows.length - 2].low, JSON.stringify([rFall, lows.map((p) => [p.barTime, p.low])]));
  }
  {
    const times = bars700.map((b) => b.time);
    let old = 0;
    for (let i = 0; i < 700; i++) {
      const lo = times[Math.max(0, i - 419)];
      old += timesOf(full[i]).filter((t) => t < lo || t > times[i]).length;
    }
    check("readings: every pivot time lies inside the window", old === 0, String(old));
  }
}

{
  // Swing triggers on injected readings (task 3.3).
  const NULL_READING = { H: null, Hp: null, L: null, Lp: null, Lpp: null, lowerLowTime: null };
  const rdg = ({ ht = 2, h = 120, hp = 110, l = 100, lp = null, ll = null } = {}) => ({
    H: { time: T0 + ht * DAY, high: h },
    Hp: hp === null ? null : { time: T0 + (ht - 2) * DAY, high: hp },
    L: l === null ? null : { time: T0 + (ht - 1) * DAY, low: l },
    Lp: lp === null ? null : { time: T0 + (ht - 3) * DAY, low: lp },
    lowerLowTime: ll,
  });
  const flat = (closes) => closes.map((c, i) => ({ time: T0 + i * DAY, open: c, high: c, low: c, close: c }));
  const from = (n, at, r) => Array.from({ length: n }, (_, i) => (i >= at ? r : NULL_READING));
  const fired = (t) => t.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
  const T1 = "swing-hh";
  const T2 = "swing-hh-hl";
  const closes = [100, 100, 100, 100, 100, 112, 109, 108];

  check("parseEntry accepts swing-hh", parseEntry("swing-hh").kind === "swing-hh" && parseEntry("swing-hh").label === "swing-hh");
  check("parseEntry accepts swing-hh-hl", parseEntry("swing-hh-hl").kind === "swing-hh-hl");
  for (const bad of ["swing", "swing-hl", "swing-hh-hl:2", "swing-hh,", ""]) {
    let threw = false;
    try {
      parseEntry(bad);
    } catch {
      threw = true;
    }
    check(`parseEntry refuses ${JSON.stringify(bad)}`, threw);
  }

  const t1 = swingTriggers(flat(closes), from(8, 5, rdg()), T1);
  check("T1: one entry per bar", t1.length === 8);
  check("T1 fires on bar 6 only", same(fired(t1), [6]), JSON.stringify(fired(t1)));
  check("T1 records the rise (L.low, H.high)", t1[6]?.rise?.low === 100 && t1[6]?.rise?.high === 120, JSON.stringify(t1[6]));
  check("T1 records the high's bar time", t1[6]?.hTime === T0 + 2 * DAY, JSON.stringify(t1[6]));
  check("T1 does not fire on the first bar of the reading when the close is above the midpoint", t1[5] === null);

  check("T2 fires on bar 6 with L'.low 95", same(fired(swingTriggers(flat(closes), from(8, 5, rdg({ lp: 95 })), T2)), [6]));
  check("T2 rise equals T1's", swingTriggers(flat(closes), from(8, 5, rdg({ lp: 95 })), T2)[6]?.rise?.high === 120);
  for (const lp of [100, 104, null]) {
    check(`T2 never fires with L'.low ${lp}`, fired(swingTriggers(flat(closes), from(8, 5, rdg({ lp })), T2)).length === 0);
    check(`T1 still fires on bar 6 with L'.low ${lp}`, same(fired(swingTriggers(flat(closes), from(8, 5, rdg({ lp })), T1)), [6]));
  }

  for (const [name, r] of [["no higher high", rdg({ h: 110, hp: 110 })], ["a lower high", rdg({ h: 105, hp: 110 })], ["no H'", rdg({ hp: null })], ["no L", rdg({ l: null, lp: 95 })]]) {
    check(`${name}: neither trigger fires`, fired(swingTriggers(flat(closes), from(8, 0, r), T1)).length === 0 && fired(swingTriggers(flat(closes), from(8, 0, { ...r, Lp: rdg({ lp: 95 }).Lp }), T2)).length === 0);
  }
  check("the midpoint itself does not fire", fired(swingTriggers(flat([112, 110, 110.5, 109.999]), from(4, 0, rdg()), T1)).join() === "3");
  check("all-null readings never fire", fired(swingTriggers(flat(closes), from(8, 99, rdg()), T1)).length === 0);

  {
    const n = 12;
    const cs = new Array(n).fill(105);
    const h2 = rdg({ ht: 7, h: 130, hp: 120, l: 100, lp: 90 });
    const readings = (ll) => Array.from({ length: n }, (_, i) => (i < 5 ? NULL_READING : i === 5 ? rdg({ lp: 90, ll }) : i < 8 ? rdg({ lp: 90 }) : h2));
    for (const mode of [T1, T2]) {
      const t = swingTriggers(flat(cs), readings(T0 + 3 * DAY), mode);
      check(`${mode}: a lower low after H cancels it for good, and a later higher high fires`, same(fired(t), [8]), JSON.stringify(fired(t)));
      check(`${mode}: the later trigger records its own rise`, t[8]?.rise?.high === 130 && t[8]?.hTime === T0 + 7 * DAY);
      const same2 = swingTriggers(flat(cs), readings(T0 + 2 * DAY), mode);
      check(`${mode}: a lower low at H's own time does not cancel`, same(fired(same2), [5, 8]), JSON.stringify(fired(same2)));
      const before = swingTriggers(flat(cs), readings(T0 + 1 * DAY), mode);
      check(`${mode}: a lower low before H does not cancel`, same(fired(before), [5, 8]), JSON.stringify(fired(before)));
    }
    const onFirst = swingTriggers(flat(cs), Array.from({ length: n }, (_, i) => (i < 5 ? NULL_READING : rdg({ ll: T0 + 3 * DAY }))), T1);
    check("a cancelled high never fires when its first reading already shows the lower low", fired(onFirst).length === 0);
  }
  {
    const cs = [100, 100, 100, 120, 100, 100];
    const t = swingTriggers(flat(cs), from(6, 0, rdg()), T1);
    check("a fired high does not fire again when the close dips again", same(fired(t), [0]), JSON.stringify(fired(t)));
    const tt = swingTriggers(flat(cs), from(6, 0, rdg({ lp: 95 })), T2);
    check("T2 is tracked separately from T1", same(fired(tt), [0]));
  }
  {
    const prefixed = swingTriggers(flat(closes), from(8, 5, rdg()), T1);
    for (let k = 0; k < 8; k++) {
      const cut = swingTriggers(flat(closes).slice(0, k + 1), from(8, 5, rdg()).slice(0, k + 1), T1);
      check(`T1 decision on bar ${k} is the same with the later bars removed`, isDeepStrictEqual(cut, prefixed.slice(0, k + 1)));
    }
  }

  // runPortfolio with the swing modes.
  const rows = (spec) => spec.map(([o, h, l, c], i) => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c }));
  const swingSeries = (rowSpec, readings) => ({ bars: rows(rowSpec), entry: rowSpec.map(() => false), swing: readings });
  const runS = (series, sizing = "pct:50/50", opts = {}, mode = T1) =>
    runPortfolio({ series: new Map(Object.entries(series)), sizing: parseSizing(sizing), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: mode, ...opts });
  const F = [100, 100, 100, 100];
  const TPB = [100, 130, 100, 130];
  {
    // H1 fires on bar 2 and opens on bar 3; H2 fires on bar 6 with the ladder open and is dropped; the ladder closes by TP on bar 8.
    const rs = (i) => (i < 2 ? NULL_READING : i < 6 ? rdg({ ht: 1, h: 120, hp: 110, l: 100 }) : rdg({ ht: 5, h: 140, hp: 120, l: 100 }));
    const spec = [F, F, F, F, F, F, F, F, TPB, F, F, F];
    const r = runS({ A: swingSeries(spec, spec.map((_, i) => rs(i))) });
    check("swing: opens at the next open after the fire bar", r.closed[0]?.openDate === "2026-01-08", JSON.stringify(r.closed));
    check("swing: a trigger fired with the ladder open is dropped, not counted and not kept", r.closedCount === 1 && r.openAtEndCount === 0 && r.blocked.entries === 0, JSON.stringify([r.closedCount, r.openAtEndCount, r.blocked]));
    check("swing: records the entry mode", r.entryMode === T1);
    check("swing: no entryFill key", !("entryFill" in r));
  }
  {
    // The ladder closes by TP on bar 6, the same bar H2 fires: a ladder opens at bar 7's open.
    const rs = (i) => (i < 1 ? NULL_READING : i < 6 ? rdg({ ht: 0, h: 120, hp: 110, l: 100 }) : i === 6 ? rdg({ ht: 5, h: 200, hp: 120, l: 100 }) : NULL_READING);
    const spec = [F, F, F, F, F, F, TPB, [128, 128, 128, 128], [128, 128, 128, 128]];
    const r = runS({ A: swingSeries(spec, spec.map((_, i) => rs(i))) });
    check("swing: a ladder closed by TP on the fire bar does not block it", r.closedCount === 1 && r.openAtEndCount === 1 && r.openAtEnd[0].openDate === "2026-01-12", JSON.stringify([r.closed, r.openAtEnd]));
  }
  {
    // Two triggers on the same bar; 600 + 600 does not fit in 1000.
    const rs = (i) => (i < 1 ? NULL_READING : rdg({ ht: 0 }));
    const spec = [F, F, F, F];
    const r = runS({ A: swingSeries(spec, spec.map((_, i) => rs(i))), B: swingSeries(spec, spec.map((_, i) => rs(i))) }, "pct:60/40");
    check("swing: an unaffordable trigger counts as one blocked entry", r.openAtEndCount === 1 && r.blocked.entries === 1, JSON.stringify([r.openAtEndCount, r.blocked]));
    const capped = runS({ A: swingSeries(spec, spec.map((_, i) => rs(i))), B: swingSeries(spec, spec.map((_, i) => rs(i))) }, "pct:20/20", { maxOpen: 1 });
    check("swing: the open-ladder cap blocks one entry", capped.openAtEndCount === 1 && capped.blocked.entries === 1, JSON.stringify([capped.openAtEndCount, capped.blocked]));
  }
  {
    // A trigger on bar 0 with start on bar 1 does not fill; the next one does.
    const rs = (i) => (i === 0 ? rdg({ ht: 0 }) : NULL_READING);
    const spec = [F, F, F, F];
    const r = runS({ A: swingSeries(spec, spec.map((_, i) => rs(i))) }, "pct:50/50", { start: "2026-01-06" });
    check("swing: a trigger on a bar before start does not fill", r.openAtEndCount === 0 && r.closedCount === 0 && r.blocked.entries === 0);
    const last = runS({ A: swingSeries(spec, spec.map((_, i) => (i === 3 ? rdg({ ht: 0 }) : NULL_READING))) });
    check("swing: a trigger on the last bar does not fill", last.openAtEndCount === 0 && last.blocked.entries === 0);
  }
  {
    const rs = (i) => (i === 1 ? rdg({ ht: 0 }) : NULL_READING);
    const spec = [F, F, F, F];
    const mk = () => ({ A: swingSeries(spec, spec.map((_, i) => rs(i))) });
    const base = runS(mk());
    const prefix = runS({ A: { ...mk().A, bars: mk().A.bars.slice(0, 3), entry: [false, false, false], swing: spec.slice(0, 3).map((_, i) => rs(i)) } });
    check("swing: the fill is identical when later bars are removed", base.openAtEnd[0]?.openDate === "2026-01-07" && prefix.openAtEnd[0]?.openDate === "2026-01-07");
  }
}

{
  // Next-open R1 fill (task 3.4).
  const rowsOf = (spec) => spec.map(([o, h, l, c], i) => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c }));
  const mkS = (spec, days) => ({ bars: rowsOf(spec), entry: spec.map((_, i) => days.includes(i)) });
  const runN = (series, entryFill, opts = {}, entryMode = "score", sizing = "pct:50/50") =>
    runPortfolio({ series: new Map(Object.entries(series)), sizing: parseSizing(sizing), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode, entryFill, ...opts });
  const F = [100, 100, 100, 100];
  const TPB = [100, 130, 100, 130];

  const spec = [F, F, F, F, [97, 97, 97, 97], [97, 97, 97, 97]];
  const next = runN({ A: mkS(spec, [3]) }, "next-open");
  const same3 = runN({ A: mkS(spec, [3]) }, null);
  check("entryFill next-open opens on bar 4's day", next.openAtEnd[0]?.openDate === "2026-01-09", JSON.stringify(next.openAtEnd));
  check("entryFill next-open fills at 97, not 100", close(next.endEquity, 1000), String(next.endEquity));
  check("entryFill null opens on bar 3's day at 100", same3.openAtEnd[0]?.openDate === "2026-01-08" && close(same3.endEquity, 985), JSON.stringify([same3.openAtEnd, same3.endEquity]));
  check("entryFill is recorded only when set", next.entryFill === "next-open" && !("entryFill" in same3));
  const { entryFill: _e, ...rest } = next;
  const off = runN({ A: mkS(spec, [3]) }, null);
  check("entryFill null equals omitting it", same(off, runPortfolio({ series: new Map([["A", mkS(spec, [3])]]), sizing: parseSizing("pct:50/50"), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: "score" })));
  check("entryFill leaves the other fields to the fill alone", rest.blocked.entries === 0 && rest.closedCount === 0);

  const lastBar = runN({ A: mkS([F, F, F, F], [3]) }, "next-open");
  check("a signal on the last bar does not fill and is not blocked", lastBar.openAtEndCount === 0 && lastBar.blocked.entries === 0);
  const beforeStart = runN({ A: mkS([F, F, F, F], [0]) }, "next-open", { start: "2026-01-06" });
  check("a signal on a bar before start does not fill", beforeStart.openAtEndCount === 0 && beforeStart.blocked.entries === 0);
  const onStart = runN({ A: mkS([F, F, F, F], [1]) }, "next-open", { start: "2026-01-06" });
  check("a signal on the start day fills on the next bar", onStart.openAtEnd[0]?.openDate === "2026-01-07", JSON.stringify(onStart.openAtEnd));

  {
    // Open after bar 3's closes, closes by TP on bar 4: nothing opens on bar 4.
    const r = runN({ A: mkS([F, F, F, F, TPB, F, F], [0, 3]) }, "next-open");
    check("a ladder still open after the decision bar blocks the fill even when it closes on the fill bar", r.closedCount === 1 && r.openAtEndCount === 0 && r.blocked.entries === 0, JSON.stringify([r.closed, r.openAtEnd, r.blocked]));
    // Closed by TP on bar 3 with a signal on bar 3: opens at bar 4's open.
    const q = runN({ A: mkS([F, F, F, TPB, [128, 128, 128, 128], [128, 128, 128, 128]], [0, 3]) }, "next-open");
    check("a ladder closed by TP on the decision bar does not block it", q.closedCount === 1 && q.openAtEndCount === 1 && q.openAtEnd[0].openDate === "2026-01-09", JSON.stringify([q.closed, q.openAtEnd]));
    const NULL_READING = { H: null, Hp: null, L: null, Lp: null, Lpp: null, lowerLowTime: null };
    const hit = { H: { time: T0, high: 120 }, Hp: { time: T0 - 2 * DAY, high: 110 }, L: { time: T0 - DAY, low: 100 }, Lp: null, Lpp: null, lowerLowTime: null };
    const hit2 = { ...hit, H: { time: T0 + 2 * DAY, high: 200 } };
    const sw = { bars: rowsOf([F, F, F, TPB, [128, 128, 128, 128], [128, 128, 128, 128]]), entry: [false, false, false, false, false, false], swing: [hit, NULL_READING, NULL_READING, hit2, NULL_READING, NULL_READING] };
    const s = runN({ A: sw }, null, {}, "swing-hh");
    check("a swing trigger on the bar the ladder closed by TP opens at the next open", s.closedCount === 1 && s.openAtEndCount === 1 && s.openAtEnd[0].openDate === "2026-01-09", JSON.stringify([s.closed, s.openAtEnd]));
    const sn = runN({ A: sw }, "next-open", {}, "swing-hh");
    check("entryFill next-open with a swing mode is the same run", same(sn.openAtEnd, s.openAtEnd) && sn.entryFill === "next-open");
  }

  for (const [entryMode, fill] of [["monthly", "next-open"], ["macd-limit", "next-open"], ["score", "next-close"], ["score", ""], ["score", "NEXT-OPEN"], ["score", true], ["score", 1]]) {
    let msg = null;
    try {
      runN({ A: mkS(spec, [3]) }, fill, {}, entryMode);
    } catch (e) {
      msg = e.message;
    }
    check(`entryFill ${JSON.stringify(fill)} with ${entryMode} is refused naming entryFill`, msg !== null && /entryFill/.test(msg), String(msg));
  }
  for (const entryMode of ["score:2", "score+candle:2", "macd", "candle", "confirm"]) {
    let msg = null;
    try {
      runN({ A: { ...mkS(spec, [3]), score: spec.map(() => 3), scoreCandle: spec.map(() => 3), macd: spec.map(() => true), bullish: spec.map(() => "hammer") } }, "next-open", {}, entryMode);
    } catch (e) {
      msg = e.message;
    }
    check(`entryFill next-open is accepted with ${entryMode}`, msg === null, String(msg));
  }

  {
    // The decision bar d, not the fill bar, is what no-rungs and minHistory read.
    const fall = [F, F, [90, 92, 70, 85]];
    const withTrend2 = (ok) => ({ ...mkS(fall, [0]), trend: { [MODE]: { ok, strength: ok.map(() => null) } } });
    const nr = (ok, fill) => runN({ A: withTrend2(ok) }, fill, { trendMode: MODE, protect: ["no-rungs"] });
    check("no-rungs reads bar d on a next-open entry: not OK at d, OK after, no add", nr([false, true, true], "next-open").openAtEnd[0]?.rung === 1);
    check("no-rungs reads bar d on a next-open entry: OK at d, not OK after, adds", nr([true, false, false], "next-open").openAtEnd[0]?.rung === 2);
    const mh = (n) => runN({ A: mkS([F, F, F, F, F], [2]) }, "next-open", { minHistory: n });
    check("minHistory reads the decision bar on a next-open entry: d + 1 = N fills", mh(3).openAtEnd[0]?.openDate === "2026-01-08", JSON.stringify(mh(3).openAtEnd));
    check("minHistory reads the decision bar on a next-open entry: d + 1 < N does not", mh(4).openAtEndCount === 0 && mh(4).blocked.entries === 0);
  }
}

{
  // Swing entries on real computeSwingStructure output (task 3.3): readings are computed by the tool itself.
  const mkSeries = (bars) => ({ bars, entry: bars.map(() => false) });
  const runReal = (bars, kind, swing) =>
    runPortfolio({ series: new Map([["A", swing ? { ...mkSeries(bars), swing } : mkSeries(bars)]]), sizing: parseSizing("pct:10/10"), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: kind });
  const openDates = (r) => [...r.closed.map((c) => c.openDate), ...r.openAtEnd.map((l) => l.openDate)].sort();

  let triggers = 0;
  for (const kind of ["swing-hh", "swing-hh-hl"]) {
    for (let seed = 31; seed <= 46; seed++) {
      const bars = swingWalk(seed, 200);
      const readings = swingReadings(bars, SW_PS);
      const first = firstConfirming(bars);
      swingTriggers(bars, readings, kind).forEach((t, i) => {
        if (!t) return;
        triggers += 1;
        const conf = first.get(`H${t.hTime}`);
        check(`${kind} seed ${seed}: the trigger on bar ${i} is not before the bar after its high's confirmation`, conf !== undefined && i >= conf.c + 1, JSON.stringify([i, conf]));
        const firstRead = readings.findIndex((r) => r.H?.time === t.hTime);
        check(`${kind} seed ${seed}: the trigger on bar ${i} is not before the first reading holding the high`, i >= firstRead, `first read ${firstRead}`);
      });
    }
  }
  check("real readings: the fixtures fired enough triggers", triggers >= 20, String(triggers));

  for (const kind of ["swing-hh", "swing-hh-hl"]) {
    for (const seed of [31, 32, 33]) {
      const bars = swingWalk(seed, 200);
      check(`${kind} seed ${seed}: computed readings equal injected swingReadings`, same(runReal(bars, kind), runReal(bars, kind, swingReadings(bars, SW_PS))));
    }
  }

  // Altering the bars after bar k + 1 never changes a ladder opened up to day k + 1.
  let ladders = 0;
  for (const kind of ["swing-hh", "swing-hh-hl"]) {
    for (const seed of [31, 32]) {
      const bars = swingWalk(seed, 160);
      const base = openDates(runReal(bars, kind));
      for (let k = 12; k < bars.length - 3; k += 2) {
        const altered = bars.map((b, i) => (i <= k + 1 ? b : { ...b, open: b.open * 1.3 + 3, high: b.high * 1.6 + 5, low: b.low * 0.5, close: b.close * 0.7 }));
        const day = dayKey(bars[k + 1].time);
        const a = openDates(runReal(altered, kind)).filter((d) => d <= day);
        const b = base.filter((d) => d <= day);
        ladders += b.length;
        if (!same(a, b)) {
          check(`${kind} seed ${seed}: ladders opened up to bar ${k + 1} change when later bars change`, false, JSON.stringify([a, b]));
          break;
        }
      }
    }
  }
  check("lookahead run: ladders were opened", ladders >= 40, String(ladders));
}

{
  // Funding priority by classifier value (task 3.5).
  const flatBars = (n) => Array.from({ length: n }, (_, i) => ({ time: T0 + i * DAY, open: 100, high: 100, low: 100, close: 100 }));
  const withRaw = (raw, entryDays = [0]) => ({ bars: flatBars(raw.length), entry: raw.map((_, i) => entryDays.includes(i)), classifier: raw });
  const runP = (series, sizing, opts = {}) =>
    runPortfolio({ series: new Map(Object.entries(series)), sizing: parseSizing(sizing), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: "score", ...opts });
  const PRI = { priority: "classifier" };
  const order = (r) => r.openAtEnd.map((l) => l.symbol).join();
  const opened = (r) => [...r.closed.map((c) => c.symbol), ...r.openAtEnd.map((l) => l.symbol)].join();

  const s3 = { A: withRaw([-0.2, -0.2]), B: withRaw([0.1, 0.1]), C: withRaw([0.5, 0.5]) };
  const p3 = runP(s3, "pct:40/40", PRI);
  check("priority: highest raw funded first, the rest blocked", symbols(p3) === "B,C" && p3.blocked.entries === 1, JSON.stringify([symbols(p3), p3.blocked]));
  const a3 = runP(s3, "pct:40/40");
  check("priority off: alphabetical funding", symbols(a3) === "A,B" && a3.blocked.entries === 1, JSON.stringify([symbols(a3), a3.blocked]));
  check("priority is recorded only when set", p3.priority === "classifier" && !("priority" in a3));
  check("priority null equals omitting it", same(runP(s3, "pct:40/40", { priority: null }), a3));

  const s4 = { A: withRaw([0.1, 0.1]), B: withRaw([0.3, 0.3]), C: withRaw([0.2, 0.2]), D: withRaw([-0.1, -0.1]) };
  const p4 = runP(s4, "pct:30/30", PRI);
  check("priority: descending order over four candidates", symbols(p4) === "A,B,C" && p4.blocked.entries === 1, JSON.stringify([symbols(p4), p4.blocked]));
  const p4b = runP(s4, "pct:40/40", PRI);
  check("priority: the two strongest of four", symbols(p4b) === "B,C", symbols(p4b));

  const tie = { D: withRaw([0.25, 0.25]), E: withRaw([0.25, 0.25]) };
  check("priority: a tie goes alphabetical", symbols(runP(tie, "pct:60/40", PRI)) === "D");
  const tie3 = { B: withRaw([0.25, 0.25]), C: withRaw([0.25, 0.25]), A: withRaw([0.1, 0.1]), Z: withRaw([0.3, 0.3]) };
  check("priority: ties after a stronger one go alphabetical", symbols(runP(tie3, "pct:40/40", PRI)) === "B,Z", symbols(runP(tie3, "pct:40/40", PRI)));
  const negTie = { Q: withRaw([-0.25, -0.25]), P: withRaw([-0.25, -0.25]) };
  check("priority: negative ties go alphabetical", symbols(runP(negTie, "pct:60/40", PRI)) === "P");
  {
    const noCash = { A: withRaw([0, 0, 0], [0]), D: withRaw([0.25, 0.25, 0.25], [1]), E: withRaw([0.25, 0.25, 0.25], [1]) };
    const nc = runP(noCash, "pct:60/40", PRI);
    check("priority: no cash blocks every candidate", symbols(nc) === "A" && nc.blocked.entries === 2, JSON.stringify([symbols(nc), nc.blocked]));
  }

  for (const [name, opts] of [
    ["rank", { trendMode: MODE, protect: ["rank"] }],
    ["a seed", { seed: 3 }],
    ["seed 0", { seed: 0 }],
    ["the string rank", { priority: "rank" }],
    ["Classifier", { priority: "Classifier" }],
    ["an empty string", { priority: "" }],
    ["true", { priority: true }],
    ["1", { priority: 1 }],
  ]) {
    let msg = null;
    try {
      runP(s3, "pct:40/40", { ...PRI, ...opts });
    } catch (e) {
      msg = e.message;
    }
    check(`priority refused with ${name}`, msg !== null && /priority/.test(msg), String(msg));
  }
  {
    // trendMode without rank is not a conflict.
    let msg = null;
    try {
      runP(s3, "pct:40/40", { ...PRI, trendMode: MODE, protect: ["no-rungs"] });
    } catch (e) {
      msg = e.message;
    }
    check("priority is allowed with the other protections", msg === null, String(msg));
  }

  {
    // A precomputed array is read at the decision bar d: next-open entry on bar 1, fill on bar 2.
    const rawSeries = { A: withRaw([0.1, 0.1, 0.1], [1]), Z: withRaw([-0.9, 0.9, -0.9], [1]) };
    const r = runP(rawSeries, "pct:60/40", { ...PRI, entryFill: "next-open" });
    check("priority reads the precomputed value at d, not d - 1 or d + 1", order(r) === "Z", order(r));
    const closeFill = runP(rawSeries, "pct:60/40", PRI);
    check("priority reads the precomputed value at the signal bar for a close fill", order(closeFill) === "Z", order(closeFill));
  }
  {
    const dupBars = [T0, T0 + 3600, T0 + DAY].map((time) => ({ time, open: 100, high: 100, low: 100, close: 100 }));
    const dup = runP({ A: { bars: dupBars, entry: [true, true, false], classifier: [0, 0, 0] } }, "pct:40/40", PRI);
    check("duplicate same-day bars fund once under priority", close(dup.minCash, 600) && close(dup.endEquity, 1000) && dup.openAtEndCount === 1, JSON.stringify([dup.minCash, dup.endEquity, dup.openAtEndCount]));
  }

  {
    // Computed from the closes 0..d: P and Q differ only on the last close up to d (P) or the one after it (Q).
    const n = 302;
    const d = 299;
    const build = (closes) => ({ bars: closes.map((c, i) => ({ time: T0 + i * DAY, open: c, high: c, low: c, close: c })), entry: closes.map((_, i) => i === d) });
    const pCloses = Array.from({ length: n }, (_, i) => (i === d ? 130 : 100));
    const qCloses = Array.from({ length: n }, (_, i) => (i > d ? 130 : 100));
    const raw = (c, k) => classifierRaw(c.slice(0, k + 1));
    check("priority fixture: P leads at d", raw(pCloses, d) > raw(qCloses, d) + 0.5, JSON.stringify([raw(pCloses, d), raw(qCloses, d)]));
    check("priority fixture: P and Q tie at d - 1", raw(pCloses, d - 1) === raw(qCloses, d - 1));
    check("priority fixture: Q leads at d + 1", raw(qCloses, d + 1) > raw(pCloses, d + 1) + 0.5, JSON.stringify([raw(pCloses, d + 1), raw(qCloses, d + 1)]));
    const series = { A: build(qCloses), Z: build(pCloses) };
    for (const [name, extra] of [["close fill", {}], ["next-open", { entryFill: "next-open" }]]) {
      const r = runP(series, "pct:60/40", { ...PRI, ...extra });
      check(`priority computed from closes 0..d (${name})`, order(r) === "Z" && r.blocked.entries === 1, JSON.stringify([order(r), r.blocked]));
      const later = { A: build(qCloses.map((c, i) => (i > d + 1 ? c * 0.4 : c))), Z: build(pCloses.map((c, i) => (i > d + 1 ? c * 3 : c))) };
      check(`priority order does not move when closes after d + 1 change (${name})`, opened(runP(later, "pct:60/40", { ...PRI, ...extra })) === "Z");
    }
    const swapped = { A: build(pCloses), Z: build(qCloses) };
    check("priority computed: the winner follows the closes, not the name", order(runP(swapped, "pct:60/40", PRI)) === "A");
    const precomputed = { A: { ...build(qCloses), classifier: qCloses.map(() => 0.9) }, Z: build(pCloses) };
    const pre = runP(precomputed, "pct:60/40", PRI);
    check("a precomputed classifier array replaces the computation", opened(pre) === "A" && pre.blocked.entries === 1, JSON.stringify([pre.closed, pre.openAtEnd, pre.blocked]));
  }
}

{
  // Scaled ladder (task 3.6): swing-hh trigger on bar 1, R1 fills at bar 2's open.
  const NULLR = { H: null, Hp: null, L: null, Lp: null, Lpp: null, lowerLowTime: null };
  const rdgOf = (l, h) => ({ H: { time: T0, high: h }, Hp: { time: T0 - 2 * DAY, high: h - 5 }, L: { time: T0 - DAY, low: l }, Lp: null, lowerLowTime: null });
  const bar = ([o, h, l, c], i) => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c });
  const flat = (p) => [p, p, p, p];
  const mk = (rows, l = 100, h = 120, fill = 108) => {
    const spec = [flat(100), flat(l), flat(fill), ...rows];
    return { A: { bars: spec.map(bar), entry: spec.map(() => false), swing: spec.map((_, i) => (i === 0 ? NULLR : rdgOf(l, h))) } };
  };
  const runL = (series, opts = {}, sizing = "pct:30/30/30", mode = "swing-hh") =>
    runPortfolio({ series: new Map(Object.entries(series)), sizing: parseSizing(sizing), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: mode, ladder: "scaled", ...opts });
  const identity = (r) => close(r.endEquity, 1000 + r.realizedNet + r.openUnrealized);

  const only = runL(mk([flat(108)]));
  check("scaled: records ladder only when set", only.ladder === "scaled" && !("ladder" in runL(mk([flat(108)]), { ladder: null })));
  check("scaled: opens R1 at 108 and holds", only.openAtEndCount === 1 && only.openAtEnd[0].rung === 1 && close(only.openInvested, 300), JSON.stringify(only.openAtEnd));
  {
    const below = runL(mk([[110, 119.99, 109, 115]]));
    check("scaled: no sale under 120", below.closedCount === 0, JSON.stringify(below.closed));
    const hit = runL(mk([[110, 120.001, 109, 115]]));
    check("scaled: R1 sells at 120 for a 10% net", hit.closedCount === 1 && close(hit.closed[0].price, 120, 1e-6) && close(hit.closed[0].net, 30, 1e-6) && hit.closed[0].rung === 1, JSON.stringify(hit.closed));
  }
  {
    const r2 = runL(mk([[101, 102, 99, 100]]));
    check("scaled: R2 buys at 100 on a bar with low 99", r2.openAtEnd[0]?.rung === 2 && close(r2.openInvested, 600) && close(r2.endEquity, 400 + (300 / 108 + 3) * 100), JSON.stringify([r2.openAtEnd, r2.endEquity]));
    const touch = runL(mk([[101, 102, 100, 101]]));
    check("scaled: a low exactly at 100 buys R2", touch.openAtEnd[0]?.rung === 2);
    const miss = runL(mk([[101, 102, 100.01, 101]]));
    check("scaled: a low above 100 does not buy R2", miss.openAtEnd[0]?.rung === 1);
    const gap = runL(mk([[99, 99.5, 98.5, 99]]));
    check("scaled: R2 buys at min(open, 100) = 99 on a gap under it", gap.openAtEnd[0]?.rung === 2 && close(gap.endEquity, 400 + (300 / 108 + 300 / 99) * 99), JSON.stringify([gap.endEquity]));

    const r3 = runL(mk([[101, 102, 99, 100], [88, 90, 85, 88]]));
    check("scaled: R3 buys at 88 when the bar opens under 90", r3.openAtEnd[0]?.rung === 3 && close(r3.openInvested, 900) && close(r3.endEquity, 100 + (300 / 108 + 3 + 300 / 88) * 88), JSON.stringify([r3.openAtEnd, r3.endEquity]));
    const r3at = runL(mk([[101, 102, 99, 100], [92, 93, 90, 91]]));
    check("scaled: R3 rests at 90 and buys at 90", r3at.openAtEnd[0]?.rung === 3 && close(r3at.endEquity, 100 + (300 / 108 + 3 + 300 / 90) * 91), JSON.stringify([r3at.openAtEnd, r3at.endEquity]));
    const r3miss = runL(mk([[101, 102, 99, 100], [92, 93, 90.01, 91]]));
    check("scaled: a low above 90 does not buy R3", r3miss.openAtEnd[0]?.rung === 2);
    check("scaled: the identity holds", identity(r3) && identity(r3at) && identity(gap));
  }
  {
    // R2 gaps to 80, and R3 still rests at 90 (no re-anchoring below R2's fill).
    const r = runL(mk([[80, 80, 78, 80], [92, 93, 89.5, 91]]));
    check("scaled: a gap-down R2 does not move R3", r.openAtEnd[0]?.rung === 3 && close(r.endEquity, 100 + (300 / 108 + 300 / 80 + 300 / 90) * 91), JSON.stringify([r.openAtEnd, r.endEquity]));
  }
  {
    // Net TPs 10 / 6 / 4 % on the blended average, checked at the exact exit prices.
    const avg2 = 600 / (300 / 108 + 3);
    const exit2 = avg2 * (1 + 0.06 / 0.9);
    const nosale2 = runL(mk([[101, 102, 99, 100], [100, exit2 - 0.01, 99.5, 100]]));
    check("scaled: R2 TP not reached just under its exit price", nosale2.closedCount === 0 && nosale2.openAtEnd[0]?.rung === 2, JSON.stringify(nosale2.closed));
    const sale2 = runL(mk([[101, 102, 99, 100], [100, exit2 + 0.01, 99.5, 100]]));
    check("scaled: R2 TP sells at its exit price for a 6% net on 600", sale2.closedCount === 1 && sale2.closed[0].rung === 2 && close(sale2.closed[0].price, exit2, 1e-6) && close(sale2.closed[0].net, 36, 1e-6), JSON.stringify(sale2.closed));
    const avg3 = 900 / (300 / 108 + 3 + 300 / 88);
    const exit3 = avg3 * (1 + 0.04 / 0.9);
    const nosale3 = runL(mk([[101, 102, 99, 100], [88, 90, 85, 88], [88, exit3 - 0.01, 87, 88]]));
    check("scaled: R3 TP not reached just under its exit price", nosale3.closedCount === 0, JSON.stringify(nosale3.closed));
    const sale3 = runL(mk([[101, 102, 99, 100], [88, 90, 85, 88], [88, exit3 + 0.01, 87, 88]]));
    check("scaled: R3 TP sells for a 4% net on 900", sale3.closedCount === 1 && sale3.closed[0].rung === 3 && close(sale3.closed[0].price, exit3, 1e-6) && close(sale3.closed[0].net, ((p) => (300 / 108) * (p - 108) + 0.9 * (3 * (p - 100) + (300 / 88) * (p - 88)))(sale3.closed[0].price), 1e-6), JSON.stringify(sale3.closed));
  }
  {
    // A different rise gives different nets: (100, 150) is r = 0.5, R1 net 25%, exit 108 * (1 + 0.25 / 0.9).
    const big = runL(mk([[110, 108 * (1 + 0.25 / 0.9) + 0.01, 109, 115]], 100, 150, 108), {}, "pct:30/30/30");
    check("scaled: the R1 net is 50r percent", big.closedCount === 1 && close(big.closed[0].net, 75, 1e-6), JSON.stringify(big.closed));
  }
  {
    // R1 buys at 98, under L: R2 still rests at 100.
    const under = mk([[102, 103, 101, 102]], 100, 120, 98);
    check("scaled: after an R1 under L, a bar with low 101 buys nothing", runL(under).openAtEnd[0]?.rung === 1);
    const later = mk([[102, 103, 101, 102], [103, 103, 99.5, 100]], 100, 120, 98);
    const r = runL(later);
    check("scaled: R1 at 98, R2 buys on the first later bar reaching 100, at 100", r.openAtEnd[0]?.rung === 2 && close(r.endEquity, 400 + (300 / 98 + 3) * 100), JSON.stringify([r.openAtEnd, r.endEquity]));
  }
  {
    // R3 never buys when its level is not positive: rise (10, 30) gives 0, (10, 40) gives -5.
    for (const [l, h] of [[10, 30], [10, 40]]) {
      const rows = [[12, 12, 9, 10], [5, 5, 0, 2]];
      const r = runL(mk(rows, l, h, 15));
      check(`scaled: no R3 for rise (${l}, ${h})`, r.openAtEnd[0]?.rung === 2 && close(r.openInvested, 600) && Number.isFinite(r.endEquity), JSON.stringify([r.openAtEnd, r.endEquity]));
    }
    const ok = runL(mk([[12, 12, 9, 10], [5, 5, 2.4, 3]], 10, 25, 15));
    check("scaled: R3 level 2.5 for rise (10, 25) buys at 2.5 or below", ok.openAtEnd[0]?.rung === 3, JSON.stringify(ok.openAtEnd));
  }
  {
    const withHl = runL(mk([flat(108)]), {}, "pct:30/30/30", "swing-hh-hl");
    check("scaled: accepted with swing-hh-hl", withHl.ladder === "scaled");
  }
  for (const [name, opts, sizing, mode] of [
    ["entry score", {}, "pct:30/30/30", "score"],
    ["entry macd-limit", {}, "pct:30/30/30", "macd-limit"],
    ["static sizing", {}, "static", "swing-hh"],
    ["pct:50/50", {}, "pct:50/50", "swing-hh"],
    ["four rungs", {}, "pct:20/20/20/20", "swing-hh"],
    ["net TPs", {}, "pct:8/13/21@8/5/3", "swing-hh"],
    ["triggersPct", { triggersPct: [-20, -35] }, "pct:30/30/30", "swing-hh"],
    ["rungConfirm score", { rungConfirm: "score" }, "pct:30/30/30", "swing-hh"],
    ["the value scale", { ladder: "scale" }, "pct:30/30/30", "swing-hh"],
    ["the value true", { ladder: true }, "pct:30/30/30", "swing-hh"],
    ["an empty value", { ladder: "" }, "pct:30/30/30", "swing-hh"],
  ]) {
    let msg = null;
    try {
      runL(mk([flat(108)]), opts, sizing, mode);
    } catch (e) {
      msg = e.message;
    }
    check(`scaled ladder refused with ${name}`, msg !== null && /ladder/.test(msg), String(msg));
  }
}

{
  // Lower-low exit (task 3.7).
  const NULLR = { H: null, Hp: null, L: null, Lp: null, Lpp: null, lowerLowTime: null };
  const bar = ([o, h, l, c], i) => ({ time: T0 + i * DAY, open: o, high: h, low: l, close: c });
  const flat = (p) => [p, p, p, p];
  const llFrom = (n, from, ll) => Array.from({ length: n }, (_, i) => (i >= from ? { ...NULLR, lowerLowTime: ll } : NULLR));
  const mkS = (rows, entryDays, swing) => ({ bars: rows.map(bar), entry: rows.map((_, i) => entryDays.includes(i)), swing });
  const runX = (series, opts = {}, sizing = "pct:50/50", mode = "score") =>
    runPortfolio({ series: new Map(Object.entries(series)), sizing: parseSizing(sizing), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: mode, swingExit: "lower-low", ...opts });
  const LL = T0 + 3 * DAY;
  const rows11 = (rest) => [...Array.from({ length: 7 }, () => flat(100)), ...rest];

  {
    const a = mkS(rows11([flat(80), flat(80), flat(80), flat(80)]), [0], llFrom(11, 6, LL));
    const b = mkS(Array.from({ length: 11 }, () => flat(100)), [9], Array.from({ length: 11 }, () => NULLR));
    const r = runX({ A: a, B: b });
    check("swingExit: A sells on bar 7 at 80 for -100", r.closedCount === 1 && r.closed[0].symbol === "A" && close(r.closed[0].price, 80) && close(r.closed[0].net, -100) && r.closed[0].closeDate === "2026-01-12" && r.closed[0].reason === "lower-low", JSON.stringify(r.closed));
    check("swingExit: exitReasons counts one lower-low", same(r.exitReasons, { "lower-low": 1 }), JSON.stringify(r.exitReasons));
    check("swingExit: the loss lowers the basis, B's R1 is 450", r.openAtEndCount === 1 && r.openAtEnd[0].symbol === "B" && close(r.openAtEnd[0].invested, 450), JSON.stringify(r.openAtEnd));
    check("swingExit: realized net is the loss and the identity holds", close(r.realizedNet, -100) && close(r.endEquity, 1000 + r.realizedNet + r.openUnrealized), JSON.stringify([r.realizedNet, r.endEquity]));
    check("swingExit: recorded only when set", r.swingExit === "lower-low" && !("swingExit" in runX({ A: a, B: b }, { swingExit: null })));
    check("swingExit null equals omitting it", same(runX({ A: a, B: b }, { swingExit: null }), runPortfolio({ series: new Map(Object.entries({ A: a, B: b })), sizing: parseSizing("pct:50/50"), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: "score" })));
  }
  {
    // The sale is decided on bar j and executed at the open of j + 1, not j and not j + 2.
    const rows = rows11([[70, 70, 70, 70], [60, 60, 60, 60], [50, 50, 50, 50], [40, 40, 40, 40]]);
    for (const [from, price, day] of [[6, 70, "2026-01-12"], [5, 100, "2026-01-11"], [7, 60, "2026-01-13"]]) {
      const r = runX({ A: mkS(rows, [0], llFrom(11, from, LL)) });
      check(`swingExit: a lower low first read on bar ${from} sells at bar ${from + 1}'s open`, r.closedCount === 1 && close(r.closed[0].price, price) && r.closed[0].closeDate === day, JSON.stringify(r.closed));
    }
  }
  {
    // Bar 7 opens at 70 with a TP-reaching high and an R2-reaching low: the sale at the open comes first.
    const rows = rows11([[70, 130, 60, 100], flat(100), flat(100), flat(100)]);
    const r = runX({ A: mkS(rows, [0], llFrom(11, 6, LL)) });
    check("swingExit: the open sale precedes that bar's TP and rung checks", r.closedCount === 1 && close(r.closed[0].price, 70) && r.closed[0].reason === "lower-low" && close(r.closed[0].invested, 500) && close(r.closed[0].net, -150) && r.closed[0].rung === 1, JSON.stringify(r.closed));
  }
  {
    // A lower low already read at the decision bar does not sell; a stable value stays quiet.
    const rows = rows11([flat(80), flat(80), flat(80), flat(80)]);
    const known = mkS(rows, [2], llFrom(11, 0, LL));
    const r = runX({ A: known });
    check("swingExit: a lower low already known at decision does not sell", r.closedCount === 0 && r.openAtEndCount === 1 && !("lower-low" in r.exitReasons), JSON.stringify([r.closed, r.exitReasons]));
    const swing = Array.from({ length: 11 }, (_, i) => (i < 3 ? { ...NULLR, lowerLowTime: LL } : { ...NULLR, lowerLowTime: LL + DAY }));
    const newer = runX({ A: mkS(rows, [2], swing) });
    check("swingExit: a newer lower low after the decision sells at the next open", newer.closedCount === 1 && close(newer.closed[0].price, 100) && newer.closed[0].closeDate === "2026-01-09", JSON.stringify(newer.closed));
    const older = Array.from({ length: 11 }, (_, i) => (i < 3 ? { ...NULLR, lowerLowTime: LL } : { ...NULLR, lowerLowTime: LL - DAY }));
    check("swingExit: an older time than the stored one does not sell", runX({ A: mkS(rows, [2], older) }).closedCount === 0);
    const gone = Array.from({ length: 11 }, (_, i) => (i < 3 ? { ...NULLR, lowerLowTime: LL } : NULLR));
    check("swingExit: a reading without a lower low does not sell", runX({ A: mkS(rows, [2], gone) }).closedCount === 0);
  }
  {
    // First on the last bar: the ladder stays open; one bar earlier it sells at the last bar's open.
    const rows = [flat(100), flat(100), flat(100), flat(100), flat(100), flat(100), flat(100), flat(80)];
    const last = runX({ A: mkS(rows, [0], llFrom(8, 7, LL)) });
    check("swingExit: a lower low first read on the last bar leaves the ladder open", last.closedCount === 0 && last.openAtEndCount === 1 && !("lower-low" in last.exitReasons), JSON.stringify([last.closed, last.openAtEnd]));
    const prev = runX({ A: mkS(rows, [0], llFrom(8, 6, LL)) });
    check("swingExit: one bar before the last it sells at the last open", prev.closedCount === 1 && close(prev.closed[0].price, 80) && prev.closed[0].closeDate === "2026-01-12", JSON.stringify(prev.closed));
  }
  {
    // A TP sale on bar j stands, even when bar j's reading shows a newer lower low.
    const rows = [flat(100), flat(100), flat(100), [100, 130, 100, 130], flat(60), flat(60)];
    const r = runX({ A: mkS(rows, [0], llFrom(6, 3, LL)) });
    check("swingExit: a TP sale on bar j stands", r.closedCount === 1 && r.closed[0].reason === "tp" && r.closed[0].closeDate === "2026-01-08" && !("lower-low" in r.exitReasons) && r.openAtEndCount === 0, JSON.stringify([r.closed, r.exitReasons]));
  }
  {
    // The fill bar counts: a swing-hh ladder fills at bar 2's open, its reading there is newer than at the decision bar 1.
    const trig = { H: { time: T0, high: 120 }, Hp: { time: T0 - 2 * DAY, high: 110 }, L: { time: T0 - DAY, low: 100 }, Lp: null, Lpp: null, lowerLowTime: null };
    const swing = [NULLR, trig, { ...trig, lowerLowTime: T0 + DAY }, { ...trig, lowerLowTime: T0 + DAY }, { ...trig, lowerLowTime: T0 + DAY }];
    const rows = [flat(100), flat(100), flat(100), flat(80), flat(60)];
    const r = runX({ A: mkS(rows, [], swing) }, {}, "pct:50/50", "swing-hh");
    check("swingExit: a lower low read on the fill bar sells at the next open", r.closedCount === 1 && close(r.closed[0].price, 80) && r.closed[0].closeDate === "2026-01-08", JSON.stringify(r.closed));
    const quiet = [NULLR, trig, trig, trig, trig];
    const q = runX({ A: mkS(rows, [], quiet) }, {}, "pct:50/50", "swing-hh");
    check("swingExit: no newer lower low, the swing ladder stays open", q.closedCount === 0 && q.openAtEndCount === 1);
    const late = [NULLR, trig, trig, { ...trig, lowerLowTime: T0 + 2 * DAY }, { ...trig, lowerLowTime: T0 + 2 * DAY }];
    const l = runX({ A: mkS(rows, [], late) }, {}, "pct:50/50", "swing-hh");
    check("swingExit: a lower low on bar 3 sells at bar 4's open", l.closedCount === 1 && close(l.closed[0].price, 60) && l.closed[0].closeDate === "2026-01-09", JSON.stringify(l.closed));
  }
  for (const value of ["lower-lows", "Lower-Low", "", true, 1]) {
    let msg = null;
    try {
      runX({ A: mkS(rows11([flat(80)]), [0], llFrom(8, 6, LL)) }, { swingExit: value });
    } catch (e) {
      msg = e.message;
    }
    check(`swingExit refuses ${JSON.stringify(value)} naming swingExit`, msg !== null && /swingExit/.test(msg), String(msg));
  }
  {
    // Real readings: strictly lower confirmed lows sell, equal ones do not.
    const legs = (points) => {
      const cl = [];
      for (let k = 0; k < points.length - 1; k++) for (let st = 0; st < 6; st++) cl.push(points[k] + ((points[k + 1] - points[k]) * st) / 6);
      cl.push(points[points.length - 1]);
      return cl.map((c, i) => ({ time: T0 + i * DAY, open: c, high: c + 0.2, low: c - 0.2, close: c }));
    };
    const real = (bars) => runX({ A: { bars, entry: bars.map((_, i) => i === 0) } }, {}, "pct:50/50@500/500");
    const falling = legs([100, 110, 95, 115, 90, 120, 85, 125, 90, 130]);
    const readings = swingReadings(falling, SW_PS);
    const j = readings.findIndex((x) => x.lowerLowTime !== null);
    const f = real(falling);
    check("swingExit on real readings: a strictly lower low sells at the next open", j > 0 && f.closedCount === 1 && f.closed[0].reason === "lower-low" && close(f.closed[0].price, falling[j + 1].open) && f.closed[0].closeDate === dayKey(falling[j + 1].time), JSON.stringify([j, f.closed]));
    const equal = legs([100, 110, 90, 115, 90, 120, 90, 125, 90, 130, 95, 140, 100]);
    const e = real(equal);
    check("swingExit on real readings: equal lows never sell", e.closedCount === 0 && e.openAtEndCount === 1 && !("lower-low" in e.exitReasons), JSON.stringify([e.closed, e.exitReasons]));
  }
}

{
  // Reporting (task 3.8): rungReach, stuckAtEnd, conditional keys, Tuning tokens.
  const NEW_KEYS = ["minHistory", "entryFill", "priority", "ladder", "swingExit"];
  const REPORT_KEYS = [...NEW_KEYS, "rungReach", "stuckAtEnd"];
  const mk = (closes, highs = {}, assetClass) => ({ ...instrument(closes, [0], [], {}, highs), ...(assetClass === undefined ? {} : { assetClass }) });
  const go = (series, sizing, extra = {}, capital = 100000) =>
    runPortfolio({ series: new Map(Object.entries(series)), sizing: parseSizing(sizing), capital, start: "2026-01-01", end: null, exitMode: "tp", entryMode: "score", ...extra });
  const flat8 = (v = 100) => new Array(8).fill(v);

  {
    const base = go({ A: mk(flat8()), B: mk(flat8()) }, "pct:10/10/10");
    check("default run carries none of the new keys", REPORT_KEYS.every((k) => !(k in base)), Object.keys(base).join());
    for (const key of NEW_KEYS) {
      const off = go({ A: mk(flat8()) }, "pct:10/10/10", { [key]: null });
      check(`${key} null: no new key at all`, REPORT_KEYS.every((k) => !(k in off)), Object.keys(off).join());
    }
    check("off values give the same result as omitting every option", same(go({ A: mk(flat8()) }, "pct:10/10/10", { minHistory: null, entryFill: null, priority: null, ladder: null, swingExit: null }), go({ A: mk(flat8()) }, "pct:10/10/10")));
    const sets = { minHistory: 1, entryFill: "next-open", priority: "classifier", swingExit: "lower-low" };
    for (const [key, value] of Object.entries(sets)) {
      const r = go({ A: mk(flat8()) }, "pct:10/10/10", { [key]: value });
      check(`${key} set: records ${key}, rungReach and stuckAtEnd, and no other new option key`, r[key] === value && "rungReach" in r && "stuckAtEnd" in r && NEW_KEYS.every((k) => k === key || !(k in r)), Object.keys(r).join());
    }
    const swing = Array.from({ length: 8 }, () => ({ H: null, Hp: null, L: null, Lp: null, lowerLowTime: null }));
    const sw = go({ A: { ...mk(flat8()), swing } }, "pct:10/10/10", { entryMode: "swing-hh" });
    check("a swing entry mode alone adds rungReach and stuckAtEnd but no option key", "rungReach" in sw && "stuckAtEnd" in sw && NEW_KEYS.every((k) => !(k in sw)), Object.keys(sw).join());
  }

  {
    // Three STOCK, two ETF and three OTHER ladders; "reached R2" means the active rung is 2 or deeper, open or closed.
    const reached3 = [100, 100, 85, 60, 60, 60, 60, 60];
    const reached2 = [100, 85, 85, 85, 85, 85, 85, 85];
    const series = {
      ST1: mk(reached3, {}, "STOCK"),
      ST2: mk(reached2, {}, "STOCK"),
      ST3: mk(flat8(), {}, "STOCK"),
      ET1: mk(flat8(), { 2: 1000 }, "ETF"),
      ET2: mk(reached2, { 4: 1000 }, "ETF"),
      OT1: mk(reached2, {}, "CRYPTO"),
      OT2: mk(flat8()),
      OT3: mk(flat8(), {}, "INDEX"),
    };
    const r = go(series, "pct:10/10/10", { minHistory: 1, triggersPct: [-10, -20] });
    check("fixture: closed and open ladders both present", r.closedCount === 2 && r.openAtEndCount === 6, JSON.stringify([r.closedCount, r.openAtEndCount]));
    check("fixture: the closed ETF ladders closed at rung 1 and 2", same(r.closed.map((c) => [c.symbol, c.rung]).sort(), [["ET1", 1], ["ET2", 2]]), JSON.stringify(r.closed.map((c) => [c.symbol, c.rung])));
    check("rungReach counts ladders and R2-or-deeper per class", same(r.rungReach, { STOCK: { ladders: 3, reachedR2: 2 }, ETF: { ladders: 2, reachedR2: 1 }, OTHER: { ladders: 3, reachedR2: 1 } }), JSON.stringify(r.rungReach));
    const total = Object.values(r.rungReach).reduce((s, c) => s + c.ladders, 0);
    check("rungReach ladders sum to closedCount + openAtEndCount", total === r.closedCount + r.openAtEndCount, String(total));
    const none = go({ A: mk(flat8(), {}, "STOCK") }, "pct:10/10/10", { minHistory: 1 });
    check("rungReach with no deep ladder: every reachedR2 is 0, absent classes are zero", same(none.rungReach, { STOCK: { ladders: 1, reachedR2: 0 }, ETF: { ladders: 0, reachedR2: 0 }, OTHER: { ladders: 0, reachedR2: 0 } }), JSON.stringify(none.rungReach));
    const empty = go({ A: { ...mk(flat8()), entry: flat8().map(() => false) } }, "pct:10/10/10", { minHistory: 1 });
    check("rungReach with no ladder: all zero", same(empty.rungReach, { STOCK: { ladders: 0, reachedR2: 0 }, ETF: { ladders: 0, reachedR2: 0 }, OTHER: { ladders: 0, reachedR2: 0 } }) && same(empty.stuckAtEnd, { count: 0, invested: 0 }), JSON.stringify([empty.rungReach, empty.stuckAtEnd]));
    const lower = go({ A: mk(reached2, {}, "etf") }, "pct:10/10", { minHistory: 1, triggersPct: [-10] });
    check("an asset class other than STOCK and ETF in any case counts as OTHER", lower.rungReach.OTHER.ladders === 1 && lower.rungReach.ETF.ladders === 0 && lower.rungReach.STOCK.ladders === 0, JSON.stringify(lower.rungReach));
  }

  {
    // stuckAtEnd: the active rung's exit price more than 50% above the last close, on the open ladders.
    const T = { triggersPct: [-99], minHistory: 1 };
    const path1 = (last) => [100, 100, 100, 100, 100, last];
    const probe = go({ P: mk(path1(100), { 5: 1e6 }) }, "pct:50/50", T, 1000);
    const E = probe.closed[0].price;
    check("probe: the exit price is above the entry", probe.closedCount === 1 && E > 100, String(E));
    const lo = (E / 1.5) * (1 - 1e-6);
    const hi = (E / 1.5) * (1 + 1e-6);
    const stuck = (cs) => go(Object.fromEntries(cs.map((c, k) => [`Q${k}`, mk(path1(c))])), "pct:50/50", T, 1000);
    check("stuckAtEnd: just inside 50% is stuck, just outside is not", same(stuck([lo, hi]).stuckAtEnd, { count: 1, invested: 500 }) && same(stuck([hi]).stuckAtEnd, { count: 0, invested: 0 }) && same(stuck([lo]).stuckAtEnd, { count: 1, invested: 500 }), JSON.stringify([stuck([lo, hi]).stuckAtEnd, stuck([hi]).stuckAtEnd, stuck([lo]).stuckAtEnd]));
    check("stuckAtEnd sums every stuck ladder", same(stuck([lo, lo]).stuckAtEnd, { count: 2, invested: 1000 }), JSON.stringify(stuck([lo, lo]).stuckAtEnd));
    check("stuckAtEnd ignores a ladder at its exit price", stuck([E]).stuckAtEnd.count === 0 && stuck([E * 1.2]).stuckAtEnd.count === 0);
    // Rung 2 active: its own exit price counts, not rung 1's.
    const T2 = { triggersPct: [-10], minHistory: 1 };
    const path2 = (last) => [100, 85, 85, 85, 85, last];
    const probe2 = go({ P: mk(path2(85), { 5: 1e6 }) }, "pct:50/50", T2, 1000);
    const E2 = probe2.closed[0].price;
    check("probe 2: closed at rung 2 above the blended cost", probe2.closed[0].rung === 2 && E2 > 85, JSON.stringify(probe2.closed));
    const s2 = (c) => go({ Q: mk(path2(c)) }, "pct:50/50", T2, 1000);
    const lo2 = s2((E2 / 1.5) * (1 - 1e-6));
    const hi2 = s2((E2 / 1.5) * (1 + 1e-6));
    check("stuckAtEnd on rung 2 uses the active rung's exit price", lo2.openAtEnd[0].rung === 2 && same(lo2.stuckAtEnd, { count: 1, invested: 1000 }) && hi2.openAtEnd[0].rung === 2 && same(hi2.stuckAtEnd, { count: 0, invested: 0 }), JSON.stringify([lo2.stuckAtEnd, hi2.stuckAtEnd, lo2.openAtEnd]));
    const closedOnly = go({ P: mk(path1(100), { 5: 1e6 }) }, "pct:50/50", T, 1000);
    check("stuckAtEnd ignores closed ladders", closedOnly.openAtEndCount === 0 && same(closedOnly.stuckAtEnd, { count: 0, invested: 0 }));
  }

  {
    // Accounting with every new option on a multi-instrument fixture.
    const series = {};
    for (let seed = 31; seed <= 40; seed++) series[`W${seed}`] = { bars: swingWalk(seed, 260), entry: new Array(260).fill(false), assetClass: seed % 2 ? "STOCK" : "ETF" };
    const r = go(series, "pct:30/30/30", { entryMode: "swing-hh", ladder: "scaled", priority: "classifier", minHistory: 30, swingExit: "lower-low", maxOpen: 6 }, 2000);
    check("accounting fixture is non-trivial", r.closedCount >= 3 && r.blocked.entries > 0 && (r.exitReasons["lower-low"] ?? 0) > 0, JSON.stringify([r.closedCount, r.blocked, r.exitReasons]));
    check("accounting: cash never negative and equity identity", r.minCash >= -1e-9 && close(r.endEquity, r.capital + r.realizedNet + r.openUnrealized, 1e-6), JSON.stringify([r.minCash, r.endEquity, r.realizedNet, r.openUnrealized]));
    const total = Object.values(r.rungReach).reduce((s, c) => s + c.ladders, 0);
    check("accounting fixture: rungReach sums to closed plus open", total === r.closedCount + r.openAtEndCount && r.rungReach.STOCK.ladders > 0 && r.rungReach.ETF.ladders > 0 && r.rungReach.OTHER.ladders === 0, JSON.stringify(r.rungReach));
  }

  {
    // Tuning tokens in the one complete order.
    const plain = go({ A: mk(flat8()) }, "pct:50/50");
    const lines = (rs) => renderTable(rs).split("\n");
    const ORDER = [
      ["maxOpen", 20, "max20"],
      ["seed", 7, "seed7"],
      ["escalationStepPct", 0.5, "esc0.5"],
      ["tpCapPts", 3, "cap+3"],
      ["triggersPct", [-20, -35], "trg-20/-35"],
      ["rungConfirm", "score", "rc-score"],
      ["fixedTpFromRung", 4, "tpfix-R4"],
      ["minHistory", 420, "min420"],
      ["entryFill", "next-open", "fill-next"],
      ["priority", "classifier", "prio-cls"],
      ["ladder", "scaled", "scaled"],
      ["swingExit", "lower-low", "ll-exit"],
    ];
    const everything = Object.fromEntries(ORDER.map(([k, v]) => [k, v]));
    const full = lines([plain, { ...plain, ...everything }]);
    check("tokens: all twelve in the stated order", full[2].endsWith("  max20 seed7 esc0.5 cap+3 trg-20/-35 rc-score tpfix-R4 min420 fill-next prio-cls scaled ll-exit") && full[1].endsWith("  -"), full.join("|"));
    for (const [field, value, token] of ORDER) {
      const alone = lines([plain, { ...plain, [field]: value }]);
      check(`tokens: ${field} alone shows only ${token}`, / Tuning$/.test(alone[0]) && alone[1].endsWith("  -") && alone[2].endsWith(`  ${token}`) && alone[2].split("  ").pop() === token, alone.join("|"));
    }
    const lonely = lines([plain, plain]);
    check("tokens: no Tuning column when no run sets any option", !lonely[0].includes("Tuning"));
    const neighbours = lines([plain, { ...plain, maxOpen: 20, priority: "classifier", swingExit: "lower-low" }, { ...plain, priority: "classifier" }]);
    check("tokens: old and new tokens share one cell", neighbours[0].endsWith("Max ladder  Tuning") && neighbours[2].endsWith("  max20 prio-cls ll-exit") && neighbours[3].endsWith("  prio-cls") && neighbours[1].endsWith("  -"), neighbours.join("|"));
    for (const [field, value] of [["minHistory", 420], ["entryFill", "next-open"], ["priority", "classifier"], ["ladder", "scaled"], ["swingExit", "lower-low"]]) {
      const only = lines([{ ...plain, [field]: value }]);
      check(`tokens: a new option alone (${field}) adds the Tuning column`, / Tuning$/.test(only[0]), only[0]);
    }
    const both = lines([plain, { ...plain, trendMode: "sma200", priority: "classifier" }]);
    check("tokens: Protect before Tuning with a new token", /Protect +Tuning$/.test(both[0]) && /sma200 none r0 +prio-cls$/.test(both[2]), both.join("|"));
    const swingRun = go({ A: { ...mk(flat8()), swing: Array.from({ length: 8 }, () => ({ H: null, Hp: null, L: null, Lp: null, lowerLowTime: null })) } }, "pct:50/50", { entryMode: "swing-hh" });
    check("tokens: a swing entry alone adds no Tuning column", !lines([swingRun])[0].includes("Tuning") && lines([swingRun])[1].startsWith("swing-hh"));
  }

  {
    // loadSeries: assetClass from the catalog; swing readings only when asked, from bar 0, with the catalog's point size.
    const db = new DatabaseSync(":memory:");
    db.exec("CREATE TABLE bars (symbol TEXT NOT NULL, timeframe TEXT NOT NULL, ts INTEGER NOT NULL, open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL)");
    const walk = swingWalk(33, 120);
    const ins = db.prepare("INSERT INTO bars VALUES (?, 'd1', ?, ?, ?, ?, ?, 0)");
    for (const s of ["AAA", "BBB", "CCC"]) for (const b of walk) ins.run(s, b.time, b.open, b.high, b.low, b.close);
    const catalog = new Map([["AAA", { pointSize: 0.01, assetClass: "ETF" }], ["BBB", { pointSize: 0.5, assetClass: "STOCK" }]]);
    const startDay = dayKey(walk[60].time);
    const plain = loadSeries(db, ["AAA", "BBB", "CCC"], startDay, catalog);
    check("loadSeries default: no swing readings", [...plain.series.values()].every((s) => !("swing" in s)));
    check("loadSeries: assetClass from the catalog, and not STOCK or ETF for an unknown symbol", plain.series.get("AAA").assetClass === "ETF" && plain.series.get("BBB").assetClass === "STOCK" && !["STOCK", "ETF"].includes(plain.series.get("CCC").assetClass), JSON.stringify([...plain.series].map(([k, s]) => [k, s.assetClass])));
    const withSwing = loadSeries(db, ["AAA", "BBB", "CCC"], startDay, catalog, { swing: true });
    const bars = cleanBars(walk).bars;
    check("loadSeries swing: readings equal swingReadings on all cleaned bars, from bar 0, with the catalog point size", same(withSwing.series.get("AAA").swing, swingReadings(bars, 0.01)) && same(withSwing.series.get("BBB").swing, swingReadings(bars, 0.5)) && withSwing.series.get("AAA").swing.length === bars.length);
    check("loadSeries swing: the point size matters in this fixture", !same(swingReadings(bars, 0.01), swingReadings(bars, 0.5)));
    check("loadSeries swing: an unknown symbol reads with point size 0.01", same(withSwing.series.get("CCC").swing, swingReadings(bars, 0.01)));
    check("loadSeries swing: the other fields are unchanged", same(withSwing.series.get("AAA").entry, plain.series.get("AAA").entry) && withSwing.series.get("AAA").assetClass === "ETF");
    const dropped = loadSeries(db, ["AAA"], startDay, catalog, { dropTriggers: ["fvg"] }).series.get("AAA");
    const allOff = loadSeries(db, ["AAA"], startDay, catalog, { dropTriggers: ["fvg", "ob", "macd"] }).series.get("AAA");
    const base = plain.series.get("AAA");
    check("dropTriggers: dropping a trigger never adds an entry", dropped.entry.every((e, k) => !e || base.entry[k]));
    check("dropTriggers: dropping every trigger leaves no entry", allOff.entry.every((e) => !e));
    check("dropTriggers: the other fields are unchanged", base.exit.every((e, k) => e === dropped.exit[k]));
    const L = { openDate: "2025-01-02", closeDate: "2025-01-12", net: 90, legs: [{ amount: 1000, volume: 10, day: "2025-01-02" }, { amount: 500, volume: 4, day: "2025-01-05" }] };
    const evClosed = ladderEvidence(L, "2025-01-12", null, 0.1);
    check("ladderEvidence: a ladder closing on the day counts at full weight with its euro-days", evClosed.n === 90 && evClosed.e === 1000 * 10 + 500 * 7, JSON.stringify(evClosed));
    check("ladderEvidence: a closed ladder halves after a year", Math.abs(ladderEvidence(L, "2026-01-13", null, 0.1).n - 45) < 1e-9);
    check("ladderEvidence: nothing before the open day or without a mark", ladderEvidence(L, "2025-01-01", 100, 0.1) === null && ladderEvidence(L, "2025-01-08", null, 0.1) === null);
    const evOpen = ladderEvidence(L, "2025-01-08", 110, 0.1);
    check("ladderEvidence: an open ladder is marked at the close, taxed when positive, over the legs bought so far", evOpen !== null && Math.abs(evOpen.n - (10 * 110 - 1000 + 4 * 110 - 500) * 0.9) < 1e-9 && evOpen.e === 1000 * 6 + 500 * 3, JSON.stringify(evOpen));
    check("ladderEvidence: an open loss is not taxed", ladderEvidence(L, "2025-01-08", 90, 0.1).n === 10 * 90 - 1000 + 4 * 90 - 500);
    check("shadowK: median euro-days of ladders closed before the cutoff", shadowK(new Map([["A", [L, { ...L, closeDate: "2025-02-01" }]]]), "2025-01-20") === 13500 && shadowK(new Map(), "2025-01-20") === 0);
    const scaled = shadowLadders({ closed: [{ ...L }], openAtEnd: [] }, 0.5)[0];
    check("shadowLadders: scale halves net, amounts and volumes", scaled.net === 45 && scaled.legs[0].amount === 500 && scaled.legs[1].volume === 2 && L.net === 90);
    check("shadowLadders: closed and open-at-end shapes", shadowLadders({ closed: [L], openAtEnd: [{ openDate: "2025-03-01", legs: L.legs }] }).map((x) => x.closeDate).join() === "2025-01-12,");
    check("parseArgs --rise-gate / --one-per-day", isDeepStrictEqual(parseArgs(["--rise-gate", "none,p33,median,p90"]).riseGate, [null, "p33", "median", "p90"]) && isDeepStrictEqual(parseArgs(["--one-per-day", "yes"]).onePerDay, ["yes"]) && isDeepStrictEqual(parseArgs([]).riseGate, [null]));
    const rs = riseStatsSeries(bars, 0.01);
    const rsCut = riseStatsSeries(bars.slice(0, 300), 0.01);
    check("riseStatsSeries: a reading never uses later bars", rsCut.every((v, k) => isDeepStrictEqual(v, rs[k])));
    const rsLast = rs.filter(Boolean).at(-1);
    check("riseStatsSeries: percentiles are ordered and the swing count never falls", rsLast !== undefined && rsLast.p33 <= rsLast.median && rsLast.median <= rsLast.p90 && rs.filter(Boolean).every((v, k, a) => k === 0 || v.n >= a[k - 1].n));
    for (const [label, args] of [
      ["a static sizing", { sizing: parseSizing("static"), riseGate: "p33" }],
      ["a bad percentile", { sizing: parseSizing("pct:8/13/21@8/5/3"), riseGate: "p50" }],
      ["a priority", { sizing: parseSizing("pct:8/13/21@8/5/3"), riseGate: "p33", priority: "classifier" }],
      ["one-per-day without a ranking", { sizing: parseSizing("pct:8/13/21@8/5/3"), onePerDay: "yes" }],
    ]) {
      let threw = false;
      try {
        runPortfolio({ series: new Map(), capital: 1000, start: "2024-01-01", ...args });
      } catch {
        threw = true;
      }
      check(`riseGate: rejects ${label}`, threw);
    }
    check("parseArgs --drop-trigger", isDeepStrictEqual(parseArgs(["--drop-trigger", "fvg,ob"]).dropTriggers, ["fvg", "ob"]) && parseArgs([]).dropTriggers.length === 0);
    let badTrigger = false;
    try {
      parseArgs(["--drop-trigger", "candle"]);
    } catch {
      badTrigger = true;
    }
    check("parseArgs --drop-trigger rejects an unknown trigger", badTrigger);
    const off = loadSeries(db, ["AAA"], startDay, catalog, { swing: false });
    check("loadSeries swing false: no readings", !("swing" in off.series.get("AAA")));
    db.close();
  }

  {
    // parseArgs for the new options.
    const throwsNaming = (argv, re) => {
      try {
        parseArgs(argv);
        return false;
      } catch (e) {
        return re.test(e.message);
      }
    };
    const d = parseArgs([]);
    check("parseArgs defaults: new options off", same(d.minHistory, [null]) && same(d.entryFill, [null]) && same(d.priority, [null]) && same(d.ladder, [null]) && same(d.swingExit, [null]), JSON.stringify([d.minHistory, d.entryFill, d.priority, d.ladder, d.swingExit]));
    const o = parseArgs(["--min-history", "none,420", "--entry-fill", "none,next-open", "--priority", "none,classifier", "--ladder", "none,scaled", "--swing-exit", "none,lower-low", "--entry", "swing-hh,swing-hh-hl", "--sizing", "pct:8/13/21"]);
    check("parseArgs reads --min-history", same(o.minHistory, [null, 420]), JSON.stringify(o.minHistory));
    check("parseArgs reads --entry-fill", same(o.entryFill, [null, "next-open"]));
    check("parseArgs reads --priority", same(o.priority, [null, "classifier"]));
    check("parseArgs reads --ladder", same(o.ladder, [null, "scaled"]));
    check("parseArgs reads --swing-exit", same(o.swingExit, [null, "lower-low"]));
    check("parseArgs reads the swing entries", same(o.entry, ["swing-hh", "swing-hh-hl"]));
    check("parseArgs --min-history 1 is accepted", same(parseArgs(["--min-history", "1"]).minHistory, [1]));
    check("parseArgs accepts scaled with a swing entry and a 3-rung pct sizing", same(parseArgs(["--ladder", "scaled", "--entry", "swing-hh-hl", "--sizing", "pct:8/13/21,pct:4/6.5/10.5"]).ladder, ["scaled"]));
    check("parseArgs accepts next-open with score", same(parseArgs(["--entry-fill", "next-open", "--entry", "score,candle"]).entryFill, ["next-open"]));
    check("parseArgs accepts priority with protections other than rank", same(parseArgs(["--priority", "classifier", "--trend", "sma200", "--protect", "no-rungs"]).priority, ["classifier"]));

    for (const [argv, re] of [
      [["--entry", "swing"], /--entry(?!-)/],
      [["--entry", "swing-hh,swing-x"], /--entry(?!-)/],
      [["--entry", ""], /--entry(?!-)/],
      [["--entry-fill", "open"], /--entry-fill/],
      [["--entry-fill", "none,open"], /--entry-fill/],
      [["--entry-fill", ""], /--entry-fill/],
      [["--entry-fill", "next-open", "--entry", "monthly"], /--entry-fill/],
      [["--entry-fill", "next-open", "--entry", "macd-limit"], /--entry-fill/],
      [["--entry-fill", "none,next-open", "--entry", "score,macd-limit"], /--entry-fill/],
      [["--priority", "score"], /--priority/],
      [["--priority", ""], /--priority/],
      [["--priority", "classifier", "--seed", "1"], /--priority/],
      [["--priority", "none,classifier", "--seed", "1,2"], /--priority/],
      [["--priority", "classifier", "--trend", "sma200", "--protect", "rank"], /--priority/],
      [["--priority", "classifier", "--trend", "sma200", "--protect", "none,no-rungs+rank"], /--priority/],
      [["--ladder", "steep"], /--ladder/],
      [["--ladder", ""], /--ladder/],
      [["--ladder", "scaled", "--entry", "score", "--sizing", "pct:8/13/21"], /--ladder/],
      [["--ladder", "scaled", "--entry", "swing-hh,score", "--sizing", "pct:8/13/21"], /--ladder/],
      [["--ladder", "scaled", "--entry", "swing-hh"], /--ladder/],
      [["--ladder", "scaled", "--entry", "swing-hh", "--sizing", "static"], /--ladder/],
      [["--ladder", "scaled", "--entry", "swing-hh", "--sizing", "pct:50/50"], /--ladder/],
      [["--ladder", "scaled", "--entry", "swing-hh", "--sizing", "pct:20/20/20/20"], /--ladder/],
      [["--ladder", "scaled", "--entry", "swing-hh", "--sizing", "pct:8/13/21@8/5/3"], /--ladder/],
      [["--ladder", "scaled", "--entry", "swing-hh", "--sizing", "pct:8/13/21,pct:50/50"], /--ladder/],
      [["--ladder", "scaled", "--entry", "swing-hh", "--sizing", "pct:8/13/21", "--triggers", "-20/-35"], /--ladder/],
      [["--ladder", "scaled", "--entry", "swing-hh", "--sizing", "pct:8/13/21", "--rung-confirm", "score"], /--ladder/],
      [["--swing-exit", "ll"], /--swing-exit/],
      [["--swing-exit", "none,ll"], /--swing-exit/],
      [["--swing-exit", ""], /--swing-exit/],
      [["--min-history", "0"], /--min-history/],
      [["--min-history", "-1"], /--min-history/],
      [["--min-history", "1.5"], /--min-history/],
      [["--min-history", "x"], /--min-history/],
      [["--min-history", "420,x"], /--min-history/],
      [["--min-history", ""], /--min-history/],
    ]) check(`parseArgs refuses ${argv.join(" ")}`, throwsNaming(argv, re));
  }
}

{
  // Static R1 = 300 at 3000: R2's 500 shortfall is under one share's price, which the whole-share rule would count as reached.
  const hpTp = run({ A: ohlcRows([[3000, 3000, 3000, 3000], [3000, 3300, 3000, 3100]]) }, "static", 10000, "tp");
  check("exact rungs: a high-priced R1-only ladder closes at R1's net TP", hpTp.closedCount === 1 && hpTp.closed[0].rung === 1 && close(hpTp.closed[0].price, 3000 * (1 + 0.08 / 0.9)) && close(hpTp.closed[0].net, 24) && same(hpTp.rungAtClose, { R1: 1 }), JSON.stringify(hpTp.closed));
  const hpR2 = run({ A: ohlcRows([[3000, 3000, 3000, 3000], [2900, 2950, 2200, 2300]]) }, "static", 10000, "tp");
  check("exact rungs: a high-priced R1-only ladder buys R2 at its trigger", hpR2.openAtEnd[0]?.rung === 2 && close(hpR2.openAtEnd[0].invested, 800) && close(hpR2.minCash, 10000 - 800) && close(hpR2.endEquity, 10000 - 800 + (300 / 3000 + 500 / 2292) * 2300), JSON.stringify(hpR2.openAtEnd));

  const cent = run({ A: ohlcRows([[500.01, 500.01, 500.01, 500.01], [500.01, 500.01, 500.01, 500.01], [500.01, 500.01, 500.01, 500.01]]) }, "static", 10000, "tp");
  check("exact rungs: a shortfall one cent under the share price keeps rung 1", cent.openAtEnd[0]?.rung === 1 && close(cent.openAtEnd[0].invested, 300), JSON.stringify(cent.openAtEnd));

  // A share price of 1e9 is millions of times the 500 shortfall, so only a tiny scaled price keeps the whole-share rule out.
  const giga = run({ A: ohlcRows([[1e9, 1e9, 1e9, 1e9], [1e9, 1e9, 1e9, 1e9], [1e9, 1e9, 1e9, 1e9]]) }, "static", 10000, "tp");
  check("exact rungs: a share price of 1e9 keeps rung 1", giga.openAtEnd[0]?.rung === 1 && close(giga.openAtEnd[0].invested, 300) && close(giga.minCash, 10000 - 300), JSON.stringify(giga.openAtEnd));

  const rel = (a, b) => close(a, b, 1e-9 * Math.max(1, Math.abs(a)));
  // At 1e9 per rung one ulp of the invested amount is far above an absolute epsilon; R3's -90% trigger is never reached.
  const p = 56.74;
  const lo = p * 0.75;
  const huge = runT({ A: ohlcRows([[p, p, p, p], [p * 0.9, p * 0.9, lo, lo], [lo, lo, lo, lo], [lo, lo, lo, lo]]) }, "pct:10/10/10", 1e10, { triggersPct: [-20, -90] });
  check("exact rungs: R2 of 1e9 is bought once and counted as rung 2", huge.openAtEnd[0]?.rung === 2 && rel(huge.openAtEnd[0].invested, 2e9) && rel(huge.minCash, 8e9), JSON.stringify([huge.openAtEnd, huge.minCash]));

  // A buys R1, R2 at 76.4 and R3 at 61.8 then closes; B closes on R1; C stays on R1; D stays on R2.
  const fixture = (m) => {
    const rows = (list) => ohlcRows(list.map((r) => r.map((x) => x * m)));
    return {
      A: rows([[100, 100, 100, 100], [80, 80, 75, 75], [70, 70, 60, 60], [60, 90, 60, 85], [85, 85, 85, 85]]),
      B: rows([[50, 50, 50, 50], [50, 56, 50, 55], [55, 55, 55, 55], [55, 55, 55, 55], [55, 55, 55, 55]]),
      C: rows([[20, 20, 20, 20], [20, 20, 20, 20], [20, 20, 20, 20], [20, 20, 20, 20], [20, 20, 20, 20]]),
      D: rows([[100, 100, 100, 100], [80, 80, 70, 72], [72, 72, 72, 72], [72, 72, 72, 72], [72, 72, 72, 72]]),
    };
  };
  const one = run(fixture(1), "pct:1/2/3", 10000, "tp");
  const big = run(fixture(1024), "pct:1/2/3", 10000, "tp");
  const shape = (r) => r.closed.map(({ symbol, openDate, closeDate, rung, reason }) => ({ symbol, openDate, closeDate, rung, reason }));
  check("price unit: the fixture closes R3 and R1 ladders and holds R1 and R2", same(one.rungAtClose, { R1: 1, R3: 1 }) && same(one.openAtEnd.map((l) => l.rung), [1, 2]), JSON.stringify([one.rungAtClose, one.openAtEnd]));
  check("price unit: prices x 1024 close the same ladders with the same rungs", same(shape(one), shape(big)) && same(one.rungAtClose, big.rungAtClose), JSON.stringify([shape(one), shape(big)]));
  check("price unit: prices x 1024 give the same net and invested", one.closed.length === big.closed.length && one.closed.every((c, k) => rel(c.net, big.closed[k].net) && rel(c.invested, big.closed[k].invested)), JSON.stringify([one.closed, big.closed]));
  check("price unit: prices x 1024 give the same end equity and open-at-end rungs", rel(one.endEquity, big.endEquity) && same(one.openAtEnd.map((l) => [l.symbol, l.rung]), big.openAtEnd.map((l) => [l.symbol, l.rung])), JSON.stringify([one.endEquity, big.endEquity, one.openAtEnd, big.openAtEnd]));

  const lastFill = runT({ A: ohlcRows([[95, 95, 95, 95], [100, 100, 88, 90]]) }, "pct:50/50", 1000, { entryFill: "next-open" });
  const l = lastFill.openAtEnd[0];
  check("end valuation: R1 filled at 100 on a last bar closing at 90 is 10% down", l && close(l.invested, 500) && close(l.unrealized, -0.1 * l.invested) && close(lastFill.endEquity, 500 + 5 * 90), JSON.stringify([lastFill.openAtEnd, lastFill.endEquity]));

  // R2 trigger -20% from 100 is 80; the last bar buys it there and closes at 85.
  const lastRung = runT({ A: ohlcRows([[100, 100, 100, 100], [90, 90, 78, 85]]) }, "pct:50/50", 1000, { triggersPct: [-20] });
  const r2 = lastRung.openAtEnd[0];
  check("end valuation: a rung bought on the last bar is valued at the close", r2?.rung === 2 && close(r2.invested, 1000) && close(r2.unrealized, (5 + 500 / 80) * 85 - 1000) && close(lastRung.endEquity, (5 + 500 / 80) * 85), JSON.stringify([lastRung.openAtEnd, lastRung.endEquity]));
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ladder-cli-"));
try {
  const cli = (args) => spawnSync(process.execPath, [CLI, ...args], { encoding: "utf8" });
  const noDb = path.join(tmp, "no-such-dir", "market.db");
  const write = (name, text) => {
    const p = path.join(tmp, name);
    fs.writeFileSync(p, text);
    return p;
  };
  const dbFile = path.join(tmp, "market.db");
  {
    const db = new DatabaseSync(dbFile);
    db.exec("CREATE TABLE bars (symbol TEXT NOT NULL, timeframe TEXT NOT NULL, ts INTEGER NOT NULL, open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL, PRIMARY KEY (symbol, timeframe, ts)) WITHOUT ROWID");
    const ins = db.prepare("INSERT INTO bars VALUES (?, 'd1', ?, ?, ?, ?, ?, 0)");
    for (const symbol of ["X.US", "Y.DE"]) {
      for (let i = 0; i < 30; i++) {
        const c = 100 + i * 0.1;
        ins.run(symbol, T0 + i * DAY, c, c + 0.5, c - 0.5, c);
      }
    }
    db.close();
  }
  const list = write("list.csv", "symbol,name\nX.US,Ex\n Y.DE ,Why\n\nZ.US,Zed\nX.US,Ex again\n");

  {
    const throwsNaming = (argv, re) => {
      try {
        parseArgs(argv);
        return false;
      } catch (e) {
        return re.test(e.message);
      }
    };
    const d = parseArgs([]);
    check("parseArgs defaults: tuning off", same(d.maxOpen, [null]) && same(d.seed, [null]) && same(d.escStep, [null]) && same(d.tpCap, [null]) && same(d.triggers, [null]) && d.symbols === null);
    const o = parseArgs(["--max-open", "10,none,20", "--seed", "1,2", "--esc-step", "0,0.5", "--tp-cap", "none,3", "--triggers", "-20/-35,-23.6/-38.2", "--sizing", "pct:4/6.5/10.5@5/3/2"]);
    check("parseArgs reads --max-open", same(o.maxOpen, [10, null, 20]), JSON.stringify(o.maxOpen));
    check("parseArgs reads --seed", same(o.seed, [1, 2]));
    check("parseArgs reads --esc-step", same(o.escStep, [0, 0.5]));
    check("parseArgs reads --tp-cap", same(o.tpCap, [null, 3]));
    check("parseArgs reads --triggers", same(o.triggers, [[-20, -35], [-23.6, -38.2]]), JSON.stringify(o.triggers));
    check("parseArgs accepts seed bounds", same(parseArgs(["--seed", "0,4294967295"]).seed, [0, 4294967295]));
    check("parseArgs accepts triggers for the static sizing", same(parseArgs(["--triggers", "-20/-35/-50", "--sizing", "static"]).triggers, [[-20, -35, -50]]));

    for (const [argv, re] of [
      [["--max-open", "0"], /--max-open/],
      [["--max-open", "x"], /--max-open/],
      [["--max-open", "10,0"], /--max-open/],
      [["--max-open", "1.5"], /--max-open/],
      [["--max-open", ""], /--max-open/],
      [["--seed", "-1"], /--seed/],
      [["--seed", "1.5"], /--seed/],
      [["--seed", "4294967296"], /--seed/],
      [["--seed", "1,x"], /--seed/],
      [["--seed", ""], /--seed/],
      [["--esc-step", "-1"], /--esc-step/],
      [["--esc-step", "x"], /--esc-step/],
      [["--esc-step", ""], /--esc-step/],
      [["--tp-cap", "-2"], /--tp-cap/],
      [["--tp-cap", "abc"], /--tp-cap/],
      [["--tp-cap", ""], /--tp-cap/],
      [["--triggers", "-20/-35", "--sizing", "pct:50/50"], /--triggers/],
      [["--triggers", "-35/-20", "--sizing", "pct:4/6.5/10.5"], /--triggers/],
      [["--triggers", "-20/-20", "--sizing", "pct:4/6.5/10.5"], /--triggers/],
      [["--triggers", "0", "--sizing", "pct:50/50"], /--triggers/],
      [["--triggers", "-100", "--sizing", "pct:50/50"], /--triggers/],
      [["--triggers", "5", "--sizing", "pct:50/50"], /--triggers/],
      [["--triggers", "x", "--sizing", "pct:50/50"], /--triggers/],
      [["--triggers", "", "--sizing", "pct:50/50"], /--triggers/],
      [["--triggers", "-20", "--sizing", "pct:50/50,pct:4/6.5/10.5"], /--triggers/],
      [["--triggers", "-20"], /--triggers/],
      [["--seed", "1", "--trend", "sma200", "--protect", "rank"], /--seed/],
      [["--seed", "1", "--trend", "sma200", "--protect", "none,gated-rungs+rank"], /--seed/],
    ]) check(`parseArgs refuses ${argv.join(" ")}`, throwsNaming(argv, re));
    check("parseArgs allows --seed with protections other than rank", same(parseArgs(["--seed", "1", "--trend", "sma200", "--protect", "no-rungs"]).seed, [1]));

    const lines = (rs) => renderTable(rs).split("\n");
    const base = { A: instrument([100, 100], [0]) };
    const mkRun = (extra = {}) => runPortfolio({ series: new Map(Object.entries(base)), sizing: parseSizing("pct:50/50"), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", entryMode: "score", ...extra });
    const plain = mkRun();
    const tuned = { ...plain, maxOpen: 20, seed: 7, triggersPct: [-20, -35] };
    check("table: no Tuning column by default", !lines([plain, plain])[0].includes("Tuning"));
    const t = lines([plain, tuned]);
    check("table: header ends with Tuning", / Tuning$/.test(t[0]) && t[0].endsWith("Max ladder  Tuning"), t[0]);
    check("table: untuned row shows -", /\s-$/.test(t[1]) && !t[1].includes("max"), t[1]);
    check("table: tuned row shows max20 seed7 trg-20/-35", t[2].endsWith("  max20 seed7 trg-20/-35"), t[2]);
    const all = lines([{ ...plain, maxOpen: 20, seed: 7, escalationStepPct: 0.5, tpCapPts: 3, triggersPct: [-20] }]);
    check("table: all five tokens in order", all[1].endsWith("  max20 seed7 esc0.5 cap+3 trg-20"), all[1]);
    for (const [field, value, token] of [
      ["maxOpen", 20, "max20"],
      ["seed", 7, "seed7"],
      ["escalationStepPct", 0.5, "esc0.5"],
      ["tpCapPts", 3, "cap+3"],
      ["triggersPct", [-20, -35], "trg-20/-35"],
      ["seed", 0, "seed0"],
      ["escalationStepPct", 0, "esc0"],
      ["tpCapPts", 0, "cap+0"],
      ["fixedTpFromRung", 4, "tpfix-R4"],
    ]) {
      const alone = lines([plain, { ...plain, [field]: value }]);
      check(`table: ${field} ${JSON.stringify(value)} alone shows ${token}`, / Tuning$/.test(alone[0]) && alone[1].endsWith("  -") && alone[2].endsWith(`  ${token}`) && !alone[2].includes("max") === (field !== "maxOpen"), alone.join("|"));
    }
    const both = lines([plain, { ...tuned, trendMode: "sma200" }]);
    check("table: Protect comes before Tuning", /Protect +Tuning$/.test(both[0]) && /sma200 none r0 +max20 seed7 trg-20\/-35$/.test(both[2]) && /- none r0 +-$/.test(both[1]), both.join("|"));
    const protOnly = lines([plain, { ...plain, trendMode: "sma200" }]);
    check("table: Protect alone has no Tuning column", /Protect$/.test(protOnly[0]) && !protOnly[0].includes("Tuning"));
  }

  {
    const fixed = ["--db", dbFile, "--symbols", list, "--start", "2026-01-05", "--json"];
    const res = cli(fixed);
    check("symbols CLI exits 0", res.status === 0, res.stderr);
    let out = {};
    try {
      out = JSON.parse(res.stdout);
    } catch (e) {
      check("symbols CLI prints JSON", false, res.stdout.slice(0, 200));
    }
    check("symbols CLI: 2 instruments, missing Z.US, file: label", out.instruments === 2 && same(out.missing, ["Z.US"]) && out.universe === `file:${list}`, JSON.stringify([out.instruments, out.missing, out.universe]));
    const text = cli(["--db", dbFile, "--symbols", list, "--start", "2026-01-05"]);
    check("symbols CLI text header names the label", text.status === 0 && text.stdout.split("\n")[0] === `Universe file:${list}: 2 instruments (no D1 bars: Z.US)`, text.stdout.split("\n")[0]);
    const late = cli(["--db", dbFile, "--symbols", list, "--start", "2027-01-01", "--json"]);
    check("symbols CLI: no bars on or after --start is missing", late.status === 0 && same(JSON.parse(late.stdout).missing, ["X.US", "Y.DE", "Z.US"]), late.stdout.slice(0, 200));

    const tuning = cli([...fixed, "--max-open", "10,none", "--seed", "1,2", "--tp-cap", "3", "--sizing", "pct:4/6.5/10.5@5/3/2"]);
    check("tuning CLI exits 0", tuning.status === 0, tuning.stderr);
    const rs = JSON.parse(tuning.stdout).results;
    check("tuning CLI prints four results in order", rs.length === 4 && same(rs.map((x) => [x.maxOpen, x.seed]), [[10, 1], [10, 2], [null, 1], [null, 2]]), JSON.stringify(rs.map((x) => [x.maxOpen, x.seed])));
    check("tuning CLI records tpCapPts 3 and null esc and triggers", rs.every((x) => x.tpCapPts === 3 && x.escalationStepPct === null && x.triggersPct === null));
    const trg = JSON.parse(cli([...fixed, "--esc-step", "0.5", "--triggers", "-20/-35,-23.6/-38.2", "--sizing", "pct:4/6.5/10.5@5/3/2"]).stdout).results;
    check("tuning CLI records esc and triggers", same(trg.map((x) => [x.escalationStepPct, x.triggersPct, x.maxOpen, x.seed, x.tpCapPts]), [[0.5, [-20, -35], null, null, null], [0.5, [-23.6, -38.2], null, null, null]]), JSON.stringify(trg.map((x) => x.triggersPct)));
    const plainRun = JSON.parse(cli([...fixed, "--sizing", "pct:4/6.5/10.5@5/3/2"]).stdout).results[0];
    check("tuning CLI without options records nulls", ["maxOpen", "seed", "escalationStepPct", "tpCapPts", "triggersPct"].every((k) => plainRun[k] === null));
    const tuningText = cli(["--db", dbFile, "--symbols", list, "--start", "2026-01-05", "--max-open", "10", "--seed", "4", "--sizing", "pct:50/50"]);
    check("tuning CLI text table shows the Tuning cell", tuningText.status === 0 && /Tuning$/m.test(tuningText.stdout) && /max10 seed4$/m.test(tuningText.stdout), tuningText.stdout);

    const refuse = (name, args, re) => {
      const r = cli(args);
      check(`CLI refuses ${name} before opening the database`, r.status !== 0 && r.status !== null && re.test(r.stderr) && r.stdout === "", `${r.status} ${r.stderr}`);
    };
    const empty = write("empty.csv", "symbol,name\n");
    const noCol = write("nocol.csv", "ticker,name\nX.US,Ex\n");
    const blank = write("blank.csv", "symbol\n\n  \n");
    refuse("a missing --symbols file", ["--db", noDb, "--symbols", path.join(tmp, "absent.csv")], /--symbols/);
    refuse("a --symbols file without a symbol column", ["--db", noDb, "--symbols", noCol], /--symbols/);
    refuse("a header-only --symbols file", ["--db", noDb, "--symbols", empty], /--symbols/);
    refuse("a --symbols file with only blank rows", ["--db", noDb, "--symbols", blank], /--symbols/);
    refuse("--symbols with --universe", ["--db", noDb, "--symbols", list, "--universe", "catalog"], /--symbols/);
    refuse("--universe before --symbols", ["--db", noDb, "--universe", "watchlist", "--symbols", list], /--symbols/);
    for (const [name, args, opt] of [
      ["--max-open 0", ["--max-open", "0"], "--max-open"],
      ["--max-open x", ["--max-open", "x"], "--max-open"],
      ["--seed -1", ["--seed", "-1"], "--seed"],
      ["--seed 1.5", ["--seed", "1.5"], "--seed"],
      ["--esc-step -1", ["--esc-step", "-1"], "--esc-step"],
      ["--tp-cap -2", ["--tp-cap", "-2"], "--tp-cap"],
      ["--tp-cap abc", ["--tp-cap", "abc"], "--tp-cap"],
      ["--triggers -20/-35 with pct:50/50", ["--triggers", "-20/-35", "--sizing", "pct:50/50"], "--triggers"],
      ["--triggers -35/-20 with 3 rungs", ["--triggers", "-35/-20", "--sizing", "pct:4/6.5/10.5"], "--triggers"],
      ["--seed with rank", ["--seed", "1", "--trend", "sma200", "--protect", "rank"], "--seed"],
    ]) refuse(name, ["--db", noDb, "--symbols", list, ...args], new RegExp(opt));
    for (const [name, args, opt] of [
      ["--entry swing", ["--entry", "swing"], "--entry(?!-)"],
      ["--entry-fill open", ["--entry-fill", "open"], "--entry-fill"],
      ["--entry-fill next-open with monthly", ["--entry-fill", "next-open", "--entry", "monthly"], "--entry-fill"],
      ["--priority score", ["--priority", "score"], "--priority"],
      ["--priority classifier --seed 1", ["--priority", "classifier", "--seed", "1"], "--priority"],
      ["--ladder steep", ["--ladder", "steep"], "--ladder"],
      ["--ladder scaled --entry score", ["--ladder", "scaled", "--entry", "score"], "--ladder"],
      ["--ladder scaled with static sizing", ["--ladder", "scaled", "--entry", "swing-hh", "--sizing", "static"], "--ladder"],
      ["--swing-exit ll", ["--swing-exit", "ll"], "--swing-exit"],
      ["--min-history 0", ["--min-history", "0"], "--min-history"],
      ["--min-history x", ["--min-history", "x"], "--min-history"],
    ]) {
      const r = cli(["--db", noDb, "--symbols", list, ...args]);
      check(`CLI refuses ${name} naming the option, with no database error`, r.status === 1 && new RegExp(opt).test(r.stderr) && !/unable to open|database/i.test(r.stderr) && r.stdout === "", `${r.status} ${r.stderr}`);
    }

    // Off values equal omitted flags, as text and as JSON.
    const offFlags = ["--min-history", "none", "--entry-fill", "none", "--priority", "none", "--ladder", "none", "--swing-exit", "none"];
    for (const extra of [[], ["--json"]]) {
      const a = cli(["--db", dbFile, "--symbols", list, "--start", "2026-01-05", "--sizing", "pct:50/50", ...extra]);
      const b = cli(["--db", dbFile, "--symbols", list, "--start", "2026-01-05", "--sizing", "pct:50/50", ...offFlags, ...extra]);
      check(`CLI off values equal no flags${extra.length ? " (json)" : ""}`, a.status === 0 && b.status === 0 && a.stdout === b.stdout && a.stdout.length > 0 && !/rungReach|stuckAtEnd|minHistory|swingExit/.test(b.stdout) && !/Tuning/.test(b.stdout), `${a.stderr}${b.stderr}`);
    }

    // Four swing results on a real-structure series, with catalog classes.
    const catalog = readCatalog();
    const stock = [...catalog].find(([, c]) => c.assetClass === "STOCK")[0];
    const etf = [...catalog].find(([, c]) => c.assetClass === "ETF")[0];
    const walkDb = path.join(tmp, "walk.db");
    {
      const db = new DatabaseSync(walkDb);
      db.exec("CREATE TABLE bars (symbol TEXT NOT NULL, timeframe TEXT NOT NULL, ts INTEGER NOT NULL, open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL, PRIMARY KEY (symbol, timeframe, ts)) WITHOUT ROWID");
      const ins = db.prepare("INSERT INTO bars VALUES (?, 'd1', ?, ?, ?, ?, ?, 0)");
      [[stock, 31], [etf, 32], ["ZZ.NOCATALOG", 33]].forEach(([symbol, seed]) => {
        for (const b of swingWalk(seed, 700)) ins.run(symbol, b.time, b.open, b.high, b.low, b.close);
      });
      db.close();
    }
    const walkList = write("walk.csv", `symbol\n${stock}\n${etf}\nZZ.NOCATALOG\n`);
    const startAt = dayKey(T0 + 430 * DAY);
    const sw = cli(["--db", walkDb, "--symbols", walkList, "--start", startAt, "--capital", "10000", "--sizing", "pct:20/20/20", "--entry", "swing-hh,swing-hh-hl", "--swing-exit", "none,lower-low", "--priority", "classifier", "--min-history", "420", "--json"]);
    check("swing CLI exits 0", sw.status === 0, sw.stderr);
    const swOut = JSON.parse(sw.stdout);
    const rs2 = swOut.results;
    check("swing CLI prints four results in order with their own entry and swingExit", rs2.length === 4 && same(rs2.map((x) => [x.entryMode, x.swingExit ?? null]), [["swing-hh", null], ["swing-hh", "lower-low"], ["swing-hh-hl", null], ["swing-hh-hl", "lower-low"]]), JSON.stringify(rs2.map((x) => [x.entryMode, x.swingExit])));
    check("swing CLI records priority and minHistory in every result, and no entryFill or ladder", rs2.every((x) => x.priority === "classifier" && x.minHistory === 420 && !("entryFill" in x) && !("ladder" in x)));
    check("swing CLI: the none swingExit runs carry no swingExit key", rs2.filter((_, k) => k % 2 === 0).every((x) => !("swingExit" in x)));
    check("swing CLI: the fixture trades", rs2.some((x) => x.closedCount + x.openAtEndCount >= 2), JSON.stringify(rs2.map((x) => [x.closedCount, x.openAtEndCount])));
    for (const [k, x] of rs2.entries()) {
      const sum = Object.values(x.rungReach).reduce((a, c) => a + c.ladders, 0);
      check(`swing CLI result ${k}: rungReach ladders sum to closedCount + openAtEndCount`, sum === x.closedCount + x.openAtEndCount && same(Object.keys(x.rungReach), ["STOCK", "ETF", "OTHER"]), JSON.stringify([x.rungReach, x.closedCount, x.openAtEndCount]));
      const per = (symbol) => x.closed.filter((c) => c.symbol === symbol).length + x.openAtEnd.filter((l) => l.symbol === symbol).length;
      check(`swing CLI result ${k}: classes come from the catalog`, x.rungReach.STOCK.ladders === per(stock) && x.rungReach.ETF.ladders === per(etf) && x.rungReach.OTHER.ladders === per("ZZ.NOCATALOG"), JSON.stringify([x.rungReach, per(stock), per(etf), per("ZZ.NOCATALOG")]));
      check(`swing CLI result ${k}: stuckAtEnd is shaped and within the open ladders`, Number.isInteger(x.stuckAtEnd.count) && x.stuckAtEnd.count <= x.openAtEndCount && x.stuckAtEnd.invested >= 0 && (x.stuckAtEnd.count > 0) === (x.stuckAtEnd.invested > 0));
    }
    const swText = cli(["--db", walkDb, "--symbols", walkList, "--start", startAt, "--capital", "10000", "--sizing", "pct:20/20/20", "--entry", "swing-hh", "--swing-exit", "lower-low", "--priority", "classifier", "--min-history", "420", "--ladder", "scaled", "--entry-fill", "next-open"]);
    check("swing CLI text shows the Tuning tokens", swText.status === 0 && /  min420 fill-next prio-cls scaled ll-exit$/m.test(swText.stdout), swText.stdout + swText.stderr);
  }

  {
    const f = (name, text) => readSymbolList(write(name, text));
    check("readSymbolList trims, dedupes and ignores other columns", same(f("r1.csv", "name,symbol\nA,X.US\nB, Y.DE \n\nC,X.US\n"), ["X.US", "Y.DE"]));
    check("readSymbolList uses the quoting rules of the catalog CSV", same(f("r2.csv", 'name,symbol\n"Foo, Inc",X.US\n"Bar ""B""",Y.DE\n'), ["X.US", "Y.DE"]), JSON.stringify(f("r2.csv", 'name,symbol\n"Foo, Inc",X.US\n"Bar ""B""",Y.DE\n')));
    check("readSymbolList keeps file order", same(f("r3.csv", "symbol\nZ.US\nA.US\nM.US\n"), ["Z.US", "A.US", "M.US"]));
    for (const [name, text] of [["e1.csv", "name\nA\n"], ["e2.csv", "symbol\n"], ["e3.csv", ""]]) {
      let msg = null;
      try {
        f(name, text);
      } catch (e) {
        msg = e.message;
      }
      check(`readSymbolList refuses ${name} naming --symbols`, msg !== null && /--symbols/.test(msg), String(msg));
    }
    let missingMsg = null;
    try {
      readSymbolList(path.join(tmp, "absent.csv"));
    } catch (e) {
      missingMsg = e.message;
    }
    check("readSymbolList refuses a missing file naming --symbols", missingMsg !== null && /--symbols/.test(missingMsg), String(missingMsg));
  }

{
  // A split after bar k must not change the reading or trigger on bar k: the structure sees the scale known at k.
  const CUT = 150;
  const SCALE = 100;
  const walk = swingWalk(33, 220);
  const rawBars = walk.map((b, j) => (j < CUT ? { ...b, open: b.open * SCALE, high: b.high * SCALE, low: b.low * SCALE, close: b.close * SCALE } : { ...b }));
  rawBars[CUT].open = rawBars[CUT - 1].close / SCALE;
  const load = (bars, kind) => {
    const db = new DatabaseSync(":memory:");
    db.exec("CREATE TABLE bars (symbol TEXT NOT NULL, timeframe TEXT NOT NULL, ts INTEGER NOT NULL, open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL)");
    const ins = db.prepare("INSERT INTO bars VALUES ('S', 'd1', ?, ?, ?, ?, ?, 0)");
    for (const b of bars) ins.run(b.time, b.open, b.high, b.low, b.close);
    const s = loadSeries(db, ["S"], dayKey(bars[0].time), new Map([["S", { pointSize: SW_PS, assetClass: "ETF" }]]), { swing: true }).series.get("S");
    return { s, triggers: swingTriggers(s.bars, s.swing, kind) };
  };
  const fullLoad = load(rawBars, "swing-hh");
  const preLoad = load(rawBars.slice(0, CUT), "swing-hh");
  const toAdjusted = (p) => (p === null ? null : p * (fullLoad.s.bars[0].close / preLoad.s.bars[0].close));
  const near = (a, b) => (a === null || b === null ? a === b : Math.abs(a - b) <= 1e-9 * Math.abs(b));
  const level = (x, k) => (x === null ? null : x[k]);
  const sameReading = (a, b) =>
    ["H", "Hp"].every((f) => (a[f]?.time ?? null) === (b[f]?.time ?? null) && near(level(a[f], "high"), toAdjusted(level(b[f], "high")))) &&
    ["L", "Lp"].every((f) => (a[f]?.time ?? null) === (b[f]?.time ?? null) && near(level(a[f], "low"), toAdjusted(level(b[f], "low")))) &&
    a.lowerLowTime === b.lowerLowTime;
  check("split fixture: cleanBars detects the split at the cut", cleanBars(rawBars).adjustments.some((a) => a.kind === "split"));
  const badReads = [];
  for (let k = 0; k < CUT; k++) if (!sameReading(fullLoad.s.swing[k], preLoad.s.swing[k])) badReads.push(k);
  check("split fixture: readings before a split equal those from the history cut before it", badReads.length === 0, `${badReads.length} differ, first ${badReads[0]}`);
  const trig = (t) => t.map((x, k) => (x ? k : -1)).filter((k) => k >= 0).filter((k) => k < CUT);
  check("split fixture: trigger days before a split equal those from the history cut before it", trig(fullLoad.triggers).join() === trig(preLoad.triggers).join() && trig(preLoad.triggers).length > 0, `${trig(fullLoad.triggers)} vs ${trig(preLoad.triggers)}`);
}

} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

{
  // 2025 returns: A +10%, M +50%, Z +100%; all three signal on the last bar.
  const mk = (closes) => ({
    bars: closes.map((c, i) => ({ time: Date.UTC(2025, 11, 29 + i) / 1000, open: c, high: c, low: c, close: c })),
    entry: closes.map((_, i) => i === closes.length - 1),
    exit: closes.map(() => false),
    exitPeak: closes.map(() => -1),
  });
  const flat = (v) => Array(5).fill(v);
  const series = new Map([["A", mk([100, 105, 110, ...flat(110)])], ["M", mk([100, 125, 150, ...flat(150)])], ["Z", mk([100, 150, 200, ...flat(200)])]]);
  const go = (extra = {}) => runPortfolio({ series, sizing: parseSizing("pct:10/10"), capital: 1000, start: "2025-12-29", end: null, exitMode: "tp", entryMode: "score", fundingRank: "prior-year", ...extra });
  const opened = (extra) => go(extra).openAtEnd.map((l) => l.symbol).sort().join();
  check("bottomPct 33 funds the weakest and excludes the best", opened({ bottomPct: 33 }) === "A", opened({ bottomPct: 33 }));
  check("bottomPct 66 keeps the weakest two", opened({ bottomPct: 66 }) === "A,M", opened({ bottomPct: 66 }));
  check("bottomPct 100 equals no filter", JSON.stringify(go({ bottomPct: 100 })) === JSON.stringify(go()) && opened() === "A,M,Z");
  check("bottomPct counts the R1s it drops", go({ bottomPct: 33 }).blocked.bottomRank === 2);
  for (const bad of [{ bottomPct: 50, fundingRank: null }, { bottomPct: 0 }, { bottomPct: 101 }, { bottomPct: 50, topPct: 50 }]) {
    let threw = false;
    try {
      go(bad);
    } catch {
      threw = true;
    }
    check(`bottomPct ${JSON.stringify(bad)} is rejected`, threw);
  }
}

{
  const mk = () => new Map([["A", instrument([100, 110, 112, 115], [0], [2])], ["B", instrument([50, 55, 56, 57], [0], [2])]]);
  const base = { sizing: parseSizing("pct:50/50"), capital: 1000, start: "2026-01-01", end: null };
  const plain = runPortfolio({ series: mk(), ...base, exitMode: "tp" });
  const one = runPortfolio({ series: mk(), strategies: [{ name: "x", sizing: base.sizing, exitMode: "tp" }], winnerAt: () => "x", capital: 1000, start: base.start, end: null });
  check("winner gate: a single always-winning strategy equals the plain run", one.endEquity === plain.endEquity && one.closedCount === plain.closedCount);
  const none = runPortfolio({ series: mk(), strategies: [{ name: "x", sizing: base.sizing }], winnerAt: () => "y", capital: 1000, start: base.start, end: null });
  check("winner gate: a non-winning strategy opens nothing", none.closedCount === 0 && none.openAtEndCount === 0 && none.endEquity === 1000);
  const firstDay = dayKey(mk().get("A").bars[0].time);
  const two = runPortfolio({ series: mk(), strategies: [{ name: "tp", sizing: base.sizing }, { name: "hold", sizing: base.sizing, exitMode: "hold" }], winnerAt: (d) => (d === firstDay ? "hold" : "tp"), capital: 1000, start: base.start, end: null });
  check("winner gate: a ladder keeps its opening strategy's exit", two.closedCount === 0 && two.openAtEndCount >= 1, JSON.stringify([two.closedCount, two.openAtEndCount]));
}

{
  const hold = (extra) => runPortfolio({ capital: 1000, start: "2026-01-01", end: null, exitMode: "hold", ...extra });
  const day1 = dayKey(T0 + DAY);
  const entries = new Map([["A", instrument([100, 100, 100, 100, 100], [0])], ["B", instrument([50, 50, 50, 50, 50], [3])]]);
  const cut = hold({ series: entries, sizing: parseSizing("pct:10/10"), entriesEnd: day1 });
  check("entriesEnd: no ladder opens after the day", cut.openAtEnd.map((o) => o.symbol).join() === "A");
  check("entriesEnd: null opens every signal", hold({ series: entries, sizing: parseSizing("pct:10/10") }).openAtEndCount === 2);

  const sized = hold({ series: new Map([["A", instrument([100, 100, 100], [0])], ["B", instrument([50, 50, 50], [0])]]), sizing: parseSizing("pct:50/50"), sizingBySymbol: new Map([["B", parseSizing("pct:10/10")]]) });
  const invested = (r, symbol) => r.openAtEnd.find((o) => o.symbol === symbol).invested;
  check("sizingBySymbol: a listed symbol uses its own sizing, the rest the default", close(invested(sized, "A"), 500, 1) && close(invested(sized, "B"), 100, 1), JSON.stringify(sized.openAtEnd.map((o) => [o.symbol, o.invested])));

  const profit = () => new Map([["A", instrument([100, 110, 112, 112, 112, 112], [0])], ["B", instrument([50, 50, 50, 50, 50, 50], [3])]]);
  const floating = runPortfolio({ series: profit(), sizing: parseSizing("pct:50/50@5/5"), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp" });
  const fixed = runPortfolio({ series: profit(), sizing: parseSizing("pct:50/50@5/5"), capital: 1000, start: "2026-01-01", end: null, exitMode: "tp", fixedBasis: true });
  check("fixedBasis: the first ladder realizes a profit", floating.closedCount === 1 && floating.realizedNet > 0);
  check("fixedBasis: rung size follows realized profit by default", invested(floating, "B") > 500 + 1, String(invested(floating, "B")));
  check("fixedBasis: rung size stays on the initial capital", close(invested(fixed, "B"), 500, 1), String(invested(fixed, "B")));
}

{
  // Prior-year returns: A +10%, M +50%, Z +100%, D flat; cash funds two of the three R1s that signal on the last bar.
  const mk = (closes, signal = true) => ({
    bars: closes.map((c, i) => ({ time: Date.UTC(2025, 11, 29 + i) / 1000, open: c, high: c, low: c, close: c })),
    entry: closes.map((_, i) => signal && i === closes.length - 1),
    exit: closes.map(() => false),
    exitPeak: closes.map(() => -1),
  });
  const flat = (v) => Array(5).fill(v);
  const series = new Map([["A", mk([100, 105, 110, ...flat(110)])], ["M", mk([100, 125, 150, ...flat(150)])], ["Z", mk([100, 150, 200, ...flat(200)])], ["D", mk([100, 100, 100, ...flat(100)], false)]]);
  const go = (extra = {}) => runPortfolio({ series, sizing: parseSizing("pct:50/50"), capital: 200, start: "2025-12-29", end: null, exitMode: "hold", entryMode: "score", fundingRank: "prior-year", ...extra });
  const opened = (r) => r.openAtEnd.map((o) => o.symbol).sort().join();
  const groups = new Map([["A", "stock"], ["M", "stock"], ["D", "stock"], ["Z", "etf"]]);
  check("fundingGroups: without groups the best prior-year return is funded first", opened(go()) === "M,Z", opened(go()));
  check("fundingGroups: groups interleave by size, the larger group first", opened(go({ fundingGroups: groups })) === "A,M", opened(go({ fundingGroups: groups })));
  let threw = false;
  try {
    go({ fundingRank: null, fundingGroups: groups });
  } catch {
    threw = true;
  }
  check("fundingGroups: needs a fundingRank", threw);
}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("ladder portfolio backtest: all passed");
