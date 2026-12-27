/* Unit tests for the shared MA slope buy signal, sell condition and D1 facts. Dev-time only:
 *   node tests/js/run_ma_slope_signal.mjs
 */

import { readFileSync } from "node:fs";
import {
  MA_SLOPE,
  conditionAt,
  d1Facts,
  fallsAt,
  sellConditionAt,
  latestSignal,
  risesAt,
  signalIndices,
  smaAt,
  smaSeries,
} from "../../web/indicators/ma-slope-signal.js";

let failures = 0;

function fail(message) {
  failures += 1;
  console.error(`FAIL: ${message}`);
}

function assertEqual(actual, expected, label) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) fail(`${label}: got ${a}, expected ${e}`);
}

function closes(length, valueAt) {
  return Array.from({ length }, (_, i) => valueAt(i));
}

function asSeries(cs, t0 = 1_000_000, step = 86_400) {
  return cs.map((c, i) => ({ t: t0 + i * step, c }));
}

// Closes 100 for bars 0–1597, then 101, 102, 103 at bars 1598–1600.
function thirdRisingBase(extra) {
  const cs = closes(1598, () => 100);
  cs.push(101, 102, 103, ...extra);
  return cs;
}

assertEqual(
  { fast: MA_SLOPE.fast, slow: MA_SLOPE.slow, rise: MA_SLOPE.rise, minBars: MA_SLOPE.minBars },
  { fast: 70, slow: 1500, rise: 3, minBars: 1505 },
  "fixed parameters",
);
assertEqual(
  { fall: MA_SLOPE.fall, sellMinBars: MA_SLOPE.sellMinBars, recentBuyBars: MA_SLOPE.recentBuyBars },
  { fall: 2, sellMinBars: 73, recentBuyBars: 20 },
  "sell parameters",
);

// Signal on the third rising bar.
{
  const cs = thirdRisingBase([103, 103]);
  assertEqual(signalIndices(cs), [1600], "third rising bar fires at 1600");
  if (conditionAt(cs, 1598) || conditionAt(cs, 1599)) fail("condition must not hold at 1598 or 1599");
}

// A continuing run does not fire again.
{
  const cs = thirdRisingBase([104, 105, 105]);
  if (!conditionAt(cs, 1601) || !conditionAt(cs, 1602)) fail("condition should hold at 1601 and 1602");
  assertEqual(signalIndices(cs), [1600], "continuing run fires once");
}

// A new run fires again.
{
  const cs = thirdRisingBase([104, 105]);
  while (cs.length < 1700) cs.push(100);
  cs.push(110, 111, 112, 112);
  if (conditionAt(cs, 1603)) fail("condition should break at 1603");
  assertEqual(signalIndices(cs), [1600, 1702], "two runs fire twice");
  const series = asSeries(cs);
  assertEqual(latestSignal(series), { status: "buy", time: series[1702].t }, "latest signal is the later run");
}

// Failure: only two rising bars.
{
  const cs = closes(1598, () => 100);
  cs.push(101, 102);
  while (cs.length < 1700) cs.push(99);
  assertEqual(signalIndices(cs), [], "two-bar rise does not fire");
}

// Failure: both SMAs rise but the fast SMA is not above the slow one.
{
  const cs = closes(1601, (i) => (i <= 102 ? 50 : i <= 1500 ? 200 : 55));
  cs[1598] = 61;
  cs[1599] = 62;
  cs[1600] = 63;
  cs.push(63, 63);
  for (const t of [1598, 1599, 1600]) {
    if (!risesAt(cs, t, 70) || !risesAt(cs, t, 1500)) fail(`fast<=slow fixture: both SMAs should rise at ${t}`);
    if (smaAt(cs, t, 70) > smaAt(cs, t, 1500)) fail(`fast<=slow fixture: SMA70 above SMA1500 at ${t}`);
  }
  assertEqual(signalIndices(cs), [], "fast at or below slow does not fire");
}

// Exact tie: both SMAs rise three bars running and SMA70 === SMA1500 is not above.
{
  const cs = [
    ...closes(10, () => 100),
    ...closes(1430, () => 103),
    ...closes(67, () => 100),
    135,
    170,
    205,
    205,
  ];
  const t = 1509;
  for (const k of [0, 1, 2]) {
    if (!risesAt(cs, t - k, 70) || !risesAt(cs, t - k, 1500)) fail(`exact tie fixture: both SMAs rise at t-${k}`);
  }
  if (!(smaAt(cs, t, 70) === smaAt(cs, t, 1500))) fail("exact tie fixture: SMAs should be equal");
  assertEqual(conditionAt(cs, t), false, "exact tie condition");
  assertEqual(signalIndices(cs), [], "exact tie does not fire");
}

// Failure: a flat 0.1 series never rises.
{
  const cs = closes(10_000, () => 0.1);
  for (let t = 1500; t < cs.length; t++) {
    if (risesAt(cs, t, 70) || risesAt(cs, t, 1500)) {
      fail(`flat 0.1 series reads as rising at ${t}`);
      break;
    }
  }
  assertEqual(signalIndices(cs), [], "flat 0.1 series does not fire");
  assertEqual(latestSignal(asSeries(cs)), { status: "no-signal", time: null }, "flat 0.1 latest signal");
}

// Boundary: 1,505 bars report a signal on bar 1503.
{
  const cs = closes(1501, () => 100);
  cs.push(101, 102, 103, 50);
  assertEqual(cs.length, 1505, "boundary fixture length");
  assertEqual(signalIndices(cs), [1503], "1,505 bars fire at 1503");
  const series = asSeries(cs);
  assertEqual(latestSignal(series), { status: "buy", time: series[1503].t }, "1,505 bars latest signal");
}

// Failure: 1,504 bars are insufficient history.
{
  for (const cs of [closes(1504, () => 100), closes(1504, (i) => 100 + i)]) {
    assertEqual(signalIndices(cs), [], "1,504 bars report no signal index");
    assertEqual(latestSignal(asSeries(cs)), { status: "insufficient-history", time: null }, "1,504 bars");
  }
  assertEqual(latestSignal([]), { status: "insufficient-history", time: null }, "empty series");
}

// Failure: a signal on the forming bar is withheld, then reported once one more bar is stored.
{
  const cs = thirdRisingBase([]);
  if (!conditionAt(cs, 1600)) fail("forming-bar fixture: condition should hold on the newest bar");
  assertEqual(signalIndices(cs), [], "forming bar withheld");
  const series = asSeries(cs);
  assertEqual(latestSignal(series), { status: "no-signal", time: null }, "forming bar latest signal");
  cs.push(104);
  assertEqual(signalIndices(cs), [1600], "reported once the next bar is stored");
}

// A D1 signal appears one session late: Friday's bar newest on Saturday, reported after Monday's bar.
{
  const day = 86_400;
  const cs = thirdRisingBase([]);
  const friday = Date.UTC(2026, 11, 18) / 1000;
  const fridayIndex = cs.length - 1;
  const series = cs.map((c, i) => ({ t: friday - (fridayIndex - i) * day, c }));
  const saturday = latestSignal(series);
  if (saturday.time === friday) fail("Saturday artifact must not carry Friday's timestamp");
  series.push({ t: friday + 3 * day, c: 104 });
  assertEqual(latestSignal(series), { status: "buy", time: friday }, "Monday export carries Friday");
}

// Failure: a run already under way at the warm-up does not fire.
{
  const cs = closes(1600, (i) => 100 + i);
  for (let t = 1502; t < cs.length; t++) {
    if (!conditionAt(cs, t)) {
      fail(`run under way: condition should hold at ${t}`);
      break;
    }
  }
  if (conditionAt(cs, 1501) !== null) fail("condition must be undefined before bar 1502");
  assertEqual(signalIndices(cs), [], "run under way at the warm-up does not fire");
}

// A near tie is judged the same in a slice and in the full history.
{
  const prefixLength = 3000;
  const cs = closes(prefixLength, (i) => 0.1 + (i % 7) * 0.013 + (i % 3) * 0.0007);
  const t = prefixLength + 1502;
  const a = 7.6 / 70;
  for (let i = prefixLength; i <= t; i++) {
    if (i <= t - 1500) cs.push(0.1);
    else if (i <= t - 70) cs.push(a);
    else if (i <= t - 3) cs.push(0.1);
    else cs.push([0.2, 0.3, 0.4][i - (t - 2)]);
  }
  cs.push(0.4);
  const fast = smaAt(cs, t, 70);
  const slow = smaAt(cs, t, 1500);
  if (!(Math.abs(fast - slow) / slow < 1e-9)) fail(`near tie fixture: relative gap ${Math.abs(fast - slow) / slow}`);
  for (const k of [0, 1, 2]) {
    if (!risesAt(cs, t - k, 70) || !risesAt(cs, t - k, 1500)) fail(`near tie fixture: both SMAs rise at t-${k}`);
  }
  const series = asSeries(cs);
  const start = t - 1503;
  const slice = series.slice(start);
  const sliceCloses = cs.slice(start);
  assertEqual(conditionAt(sliceCloses, t - start), conditionAt(cs, t), "near tie verdict in slice and full");
  const fullFires = signalIndices(cs).includes(t);
  const sliceFires = signalIndices(sliceCloses).includes(t - start);
  assertEqual(sliceFires, fullFires, "near tie signal in slice and full");
  if (fullFires) {
    assertEqual(latestSignal(slice).time, latestSignal(series).time, "near tie signal time");
  }
}

// SMA series for display: undefined during warm-up, defined on the newest bar.
{
  const cs = closes(80, (i) => i);
  const sma = smaSeries(cs, 70);
  if (!Number.isNaN(sma[68])) fail(`SMA warm-up should be NaN, got ${sma[68]}`);
  if (!(Math.abs(sma[69] - 34.5) <= 1e-12)) fail(`SMA at 69: ${sma[69]}`);
  if (!(Math.abs(sma[79] - 44.5) <= 1e-12)) fail(`SMA on the newest bar: ${sma[79]}`);
  if (!(Math.abs(smaAt(cs, 69, 70) - 34.5) <= 1e-12)) fail(`smaAt at 69: ${smaAt(cs, 69, 70)}`);
  assertEqual(risesAt(cs, 69, 70), null, "rising undefined before bar n");
  assertEqual(risesAt(cs, 70, 70), true, "rising defined at bar n");
}


// Sell condition.
function sellBase(length, edits) {
  const cs = closes(length, () => 100);
  for (const [i, v] of edits) cs[i] = v;
  return cs;
}

{
  const cs = sellBase(100, [[97, 99], [98, 98]]);
  assertEqual(sellConditionAt(cs, 98), true, "two falling bars hold at 98");
  assertEqual(d1Facts(asSeries(cs)).sell, true, "newest complete bar holds");
}

{
  const cs = sellBase(73, [[70, 99], [71, 98]]);
  assertEqual(sellConditionAt(cs, 71), true, "73-bar boundary holds at 71");
  assertEqual(d1Facts(asSeries(cs)).sell, true, "73 bars are judged");
  assertEqual(sellConditionAt(cs, 70), null, "undefined before bar 71");
  assertEqual(fallsAt(cs, 69, 70), null, "falls undefined before bar 70");
  assertEqual(fallsAt(cs, 70, 70), true, "falls defined at bar 70");
}

{
  const cs = sellBase(72, [[70, 99], [71, 98]]);
  assertEqual(d1Facts(asSeries(cs)).sell, null, "72 bars are insufficient for sell");
}

{
  const cs = sellBase(100, [[98, 99]]);
  assertEqual(sellConditionAt(cs, 98), false, "one falling bar does not hold");
  assertEqual(d1Facts(asSeries(cs)).sell, false, "one falling bar sell is false");
}

{
  const cs = closes(10_000, () => 0.1);
  assertEqual(fallsAt(cs, 5000, 70), false, "flat window never falls");
  assertEqual(sellConditionAt(cs, 5000), false, "flat window does not hold");
  assertEqual(d1Facts(asSeries(cs)).sell, false, "flat 0.1 series does not hold");
}

{
  const cs = sellBase(100, [[98, 99], [99, 98]]);
  assertEqual(d1Facts(asSeries(cs)).sell, false, "forming bar is not judged");
}

// d1Facts fields.
{
  assertEqual(d1Facts([]), { bars: 0, close: null, close_time: null, sell: null, recent_buys: [] }, "empty facts");
  assertEqual(d1Facts(asSeries([5])), { bars: 1, close: null, close_time: null, sell: null, recent_buys: [] }, "one-bar facts");
  const short = asSeries(closes(500, (i) => 100 - i * 0.01));
  const f = d1Facts(short);
  assertEqual(
    [f.bars, f.close, f.close_time, f.sell, f.recent_buys],
    [500, short[498].c, short[498].t, true, []],
    "short series facts",
  );
}

{
  // Buys fire at 1600 and 1702; the newest complete bar is 1704.
  const cs = thirdRisingBase([104, 105]);
  while (cs.length < 1700) cs.push(100);
  cs.push(110, 111, 112, 112, 112, 112);
  const series = asSeries(cs);
  const f = d1Facts(series);
  assertEqual(f.recent_buys, [{ time: series[1702].t, bars_ago: 2 }], "recent buys within 20 bars");
  assertEqual(f.close_time, series[1704].t, "close_time of newest complete bar");
  assertEqual([f.bars, f.close], [1706, series[1704].c], "bars and close of newest complete bar");
}

{
  // Buy at 1702; newest complete bar is 1702 + 19 / 20 / 21.
  const build = (ago) => {
    const cs = thirdRisingBase([104, 105]);
    while (cs.length < 1700) cs.push(100);
    cs.push(110, 111, 112);
    while (cs.length < 1702 + ago + 2) cs.push(112);
    return asSeries(cs);
  };
  assertEqual(d1Facts(build(19)).recent_buys.map((b) => b.bars_ago), [19], "bars_ago 19 is listed");
  assertEqual(d1Facts(build(20)).recent_buys, [], "bars_ago 20 is not listed");
  assertEqual(d1Facts(build(21)).recent_buys, [], "bars_ago 21 is not listed");
}

// The module stays import-free.
{
  const path = "web/indicators/ma-slope-signal.js";
  const src = readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
  const re = /^\s*import\s*(?:[^"';]*?\sfrom\s*)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']|\brequire\s*\(\s*["']([^"']+)["']|\bexport\b[^;]*?\bfrom\s*["']([^"']+)["']/gm;
  for (const m of src.matchAll(re)) fail(`${path}: import "${m[1] ?? m[2] ?? m[3] ?? m[4]}"`);
}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("ok ma-slope signal");
