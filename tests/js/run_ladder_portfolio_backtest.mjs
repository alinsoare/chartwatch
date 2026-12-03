/* Portfolio ladder backtest tests. Dev-time only; run: node tests/js/run_ladder_portfolio_backtest.mjs */

import { atrSeries, cleanBars, parseEntry, parseExit, parseSizing, psarSeries, runPortfolio } from "../../tools/ladder_portfolio_backtest.mjs";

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

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("ladder portfolio backtest: all passed");
