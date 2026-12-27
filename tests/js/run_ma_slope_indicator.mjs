/* Tests for the overlay registry kind and the MA slope indicator. Dev-time only:
 *   node tests/js/run_ma_slope_indicator.mjs
 */

import { allIndicators, registerIndicator } from "../../web/indicators/registry.js";
import "../../web/indicators/ma-slope.js";
import { MA_SLOPE, signalIndices } from "../../web/indicators/ma-slope-signal.js";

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

function throwsNaming(fn, name, label) {
  try {
    fn();
  } catch (err) {
    if (!String(err.message).includes(name)) fail(`${label}: error does not name ${name}: ${err.message}`);
    return;
  }
  fail(`${label}: expected an error`);
}

const T0 = 1_000_000;
const STEP = 86_400;

function barsFrom(cs, offset = 0) {
  return cs.map((c, i) => ({
    time: T0 + (i + offset) * STEP,
    open: c,
    high: c + 0.5,
    low: c - 0.5,
    close: c,
  }));
}

function flatThenRise(flat, extra) {
  const cs = Array.from({ length: flat }, () => 100);
  cs.push(101, 102, 103, ...extra);
  return cs;
}

const ma = allIndicators().find((i) => i.id === "ma-slope");
if (!ma) throw new Error("ma-slope is not registered");
assertEqual(
  { label: ma.label, render: ma.render, minBars: ma.minBars },
  { label: "MA slope", render: "overlay", minBars: 1505 },
  "registration",
);

// Registry kinds.
{
  const overlay = (id, result) => ({
    id,
    label: id,
    minBars: 1,
    render: "overlay",
    compute: () => result,
  });
  registerIndicator(overlay("t-ok", { lines: [{ title: "a", color: "#fff", data: [] }] }));
  registerIndicator(overlay("t-ok2", { lines: [], drawables: [] }));
  const ok = allIndicators().find((i) => i.id === "t-ok");
  assertEqual(ok.render, "overlay", "overlay kind accepted");
  ok.compute([], null);

  throwsNaming(
    () => registerIndicator({ id: "t-bad-kind", label: "x", minBars: 1, render: "sparkle", compute: () => ({}) }),
    "t-bad-kind",
    "unknown kind",
  );
  registerIndicator(overlay("t-pane", { lines: [], paneSeries: [] }));
  throwsNaming(
    () => allIndicators().find((i) => i.id === "t-pane").compute([], null),
    "t-pane",
    "overlay returning paneSeries",
  );
  try {
    allIndicators().find((i) => i.id === "t-pane").compute([], null);
  } catch (err) {
    if (!String(err.message).includes("paneSeries")) fail(`error must name paneSeries: ${err.message}`);
  }
  registerIndicator(overlay("t-badlines", { lines: 5 }));
  throwsNaming(
    () => allIndicators().find((i) => i.id === "t-badlines").compute([], null),
    "t-badlines",
    "overlay lines not an array",
  );
  registerIndicator(overlay("t-nolines", { drawables: [] }));
  throwsNaming(
    () => allIndicators().find((i) => i.id === "t-nolines").compute([], null),
    "t-nolines",
    "overlay missing lines",
  );
  registerIndicator({
    id: "t-zone-lines",
    label: "z",
    minBars: 1,
    compute: () => ({ drawables: [], lines: [] }),
  });
  throwsNaming(
    () => allIndicators().find((i) => i.id === "t-zone-lines").compute([], null),
    "t-zone-lines",
    "zone returning lines",
  );
  registerIndicator({
    id: "t-pane-lines",
    label: "p",
    minBars: 1,
    render: "pane",
    compute: () => ({ paneSeries: [], lines: [] }),
  });
  throwsNaming(
    () => allIndicators().find((i) => i.id === "t-pane-lines").compute([], null),
    "t-pane-lines",
    "pane returning lines",
  );
}

// Two lines and only triangles at the reported signal bars.
{
  const cs = flatThenRise(1598, [103, 103]);
  const bars = barsFrom(cs);
  const out = ma.compute(bars, null);
  assertEqual(out.lines.length, 2, "two lines");
  const [fast, slow] = out.lines;
  if (fast.color === slow.color) fail("lines share a colour");
  for (const line of out.lines) {
    assertEqual(line.data.length, bars.length, `${line.title} covers every bar`);
    line.data.forEach((p, i) => {
      if (p.time !== bars[i].time) fail(`${line.title} time mismatch at ${i}`);
    });
  }
  const firstValue = (line) => line.data.findIndex((p) => "value" in p);
  assertEqual(firstValue(fast), 69, "SMA 70 first value index");
  assertEqual(firstValue(slow), 1499, "SMA 1500 first value index");
  if ("value" in fast.data[68] || Object.keys(fast.data[68]).join() !== "time") fail("warm-up must be a whitespace point");
  const last = bars.length - 1;
  if (!Number.isFinite(fast.data[last].value) || !Number.isFinite(slow.data[last].value)) {
    fail("newest bar must carry both line values");
  }
  assertEqual(fast.data[69].value, 100, "SMA 70 value");

  const idx = signalIndices(cs);
  assertEqual(idx, [1600], "reference signal");
  assertEqual(out.drawables.length, 1, "one drawable");
  const d = out.drawables[0];
  assertEqual(
    { type: d.type, text: d.text, time: d.time, price: d.price, baseline: d.baseline, color: d.color },
    { type: "label", text: "▲", time: bars[1600].time, price: bars[1600].low, baseline: "top", color: "#26a69a" },
    "triangle drawable",
  );
}

// The newest bar has line values and no triangle.
{
  const bars = barsFrom(flatThenRise(1598, []));
  assertEqual(bars.length, 1601, "newest-bar fixture length");
  const out = ma.compute(bars, null);
  assertEqual(out.drawables, [], "no triangle on the newest bar");
  const last = bars.length - 1;
  if (!("value" in out.lines[0].data[last]) || !("value" in out.lines[1].data[last])) {
    fail("newest bar lacks line values");
  }
}

// Too few bars.
{
  const bars = barsFrom(Array.from({ length: 1504 }, () => 100));
  const out = ma.compute(bars, null);
  if (!out.warning || !out.warning.includes("1505") || !out.warning.includes("1504")) {
    fail(`warning must name 1505 and 1504: ${out.warning}`);
  }
  assertEqual(out.lines, [], "no lines below minBars");
  assertEqual(out.drawables ?? [], [], "no drawables below minBars");
  assertEqual(MA_SLOPE.minBars, 1505, "shared minBars");
}

// A slice cut inside a run draws no triangle at its first evaluable bar.
{
  const rising = flatThenRise(1598, []);
  for (let v = 104; v < 104 + 1997; v++) rising.push(v);
  const full = signalIndices(rising);
  assertEqual(full, [1600], "full-series signal");
  const cut = 1700;
  const slice = barsFrom(rising.slice(cut), cut);
  if (slice.length < 1505) fail("slice fixture too short");
  const out = ma.compute(slice, null);
  const first = Math.max(MA_SLOPE.fast, MA_SLOPE.slow) + MA_SLOPE.rise - 1;
  const firstTime = slice[first].time;
  if (out.drawables.some((d) => d.time === firstTime)) fail("triangle at the slice's first evaluable bar");
  assertEqual(out.drawables, [], "slice inside a run draws nothing");
}

// Every triangle in a slice matches the full-series signal.
{
  const cs = flatThenRise(1700, [103, 103]);
  const full = signalIndices(cs).map((i) => T0 + i * STEP);
  assertEqual(full, [T0 + 1702 * STEP], "full signal time");
  const cut = 100;
  const out = ma.compute(barsFrom(cs.slice(cut), cut), null);
  const times = out.drawables.map((d) => d.time);
  assertEqual(times, full, "slice triangles equal full signals");
}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("ok ma-slope indicator");
