/* Portfolio ladder backtest tests. Dev-time only; run: node tests/js/run_ladder_portfolio_backtest.mjs */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import {
  atrSeries,
  cleanBars,
  mulberry32,
  parseArgs,
  parseEntry,
  parseExit,
  parseProtect,
  parseReserve,
  parseSizing,
  parseTrend,
  psarSeries,
  readSymbolList,
  renderTable,
  runPortfolio,
  trendSeries,
} from "../../tools/ladder_portfolio_backtest.mjs";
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
  check("limit: rung buys at its trigger when the low reaches it", rung.closed[0]?.rung === 2 && close(rung.realizedNet, 50), JSON.stringify(rung.closed));

  const gapDown = run(ohlc([[100, 100, 100, 100], [60, 62, 58, 61]]), "pct:50/50", 1000, "tp");
  check("limit: a gap below the trigger buys at the open", gapDown.openAtEnd[0]?.rung === 2 && close(gapDown.openAtEnd[0].unrealized, 500 * 0.61 + (500 / 60) * 61 - 1000), JSON.stringify(gapDown.openAtEnd));

  const both = run(ohlc([[100, 100, 100, 100], [100, 110, 70, 90]]), "pct:50/50", 1000, "tp");
  check("limit: TP fills before a rung on the same bar", both.closedCount === 1 && both.closed[0].rung === 1);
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

} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("ladder portfolio backtest: all passed");
