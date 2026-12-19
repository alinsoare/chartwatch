/* Concurrent-ladder backtest tests. Dev-time only; run: node tests/js/run_ladder_multi_backtest.mjs */

import { runMulti } from "../../tools/ladder_multi_backtest.mjs";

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

/** One bar per close; `lows` and `highs` override a bar's range. */
function instrument(closes, entryDays, { lows = {}, highs = {} } = {}) {
  return {
    bars: closes.map((c, i) => ({ time: T0 + i * DAY, open: c, high: highs[i] ?? c, low: lows[i] ?? c, close: c })),
    entry: closes.map((_, i) => entryDays.includes(i)),
  };
}

const run = (s, opts) => runMulti({ series: new Map([["A", s]]), start: "2026-01-01", rungs: [300, 500, 800, 1300], tpPct: 13, ...opts });

{
  // Flat price: ladders never reach TP or R2, so only the cap and the gate decide how many open.
  const s = instrument(Array(10).fill(100), [0, 1, 2, 3, 4, 5, 6]);
  check("cap 1 holds one ladder", run(s, { cap: 1 }).openAtEndCount === 1);
  check("cap 5 without gate opens five", run(s, { cap: 5 }).openAtEndCount === 5);
  const gated = run(s, { cap: 5, gate: "r2plus" });
  check("gate blocks a second R1 while the first is at R1", gated.openAtEndCount === 1 && gated.blocked.gate === 6, JSON.stringify(gated.blocked));
}

{
  // R1 on day 0 at 100; day 2 low reaches -23.6% (76.4) so R2 fills; the gate then lets a second R1 open at the close.
  const s = instrument([100, 100, 90, 90, 90], [0, 2, 3], { lows: { 2: 70 } });
  const r = run(s, { cap: 5, gate: "r2plus" });
  check("R2 fill opens the gate for the next R1 on the same bar", r.openAtEndCount === 2, `open ${r.openAtEndCount}`);
  check("the second ladder is independent: a signal while it is at R1 is dropped", r.blocked.gate === 1, JSON.stringify(r.blocked));
  const ladders = r.openAtEnd.map((l) => l.rung).sort();
  check("one ladder at R2, one at R1", ladders.join() === "1,2", ladders.join());
}

{
  // R1 at 100, TP at about 100 * (1 + 0.13 / 0.9): a high above it sells the ladder and later signals reopen.
  const s = instrument([100, 100, 100, 100, 100], [0, 3], { highs: { 2: 120 } });
  const r = run(s, { cap: 1 });
  check("TP closes the ladder", r.closedCount === 1 && r.closed[0].rung === 1, JSON.stringify(r.closed));
  check("net after tax is 13% of the rung", Math.abs(r.closed[0].net - 300 * 0.13) < 0.5, String(r.closed[0].net));
  check("a new ladder opens after the sale", r.openAtEndCount === 1);
}

{
  // A signal on the bar where the instrument's ladder sold is dropped.
  const s = instrument([100, 100, 100], [0, 1], { highs: { 1: 120 } });
  const r = run(s, { cap: 5 });
  check("no R1 on a bar where a ladder sold", r.closedCount === 1 && r.openAtEndCount === 0, `${r.closedCount} closed, ${r.openAtEndCount} open`);
}

{
  // €500 of cash covers one R1 (300) only.
  const s = instrument(Array(5).fill(100), [0, 1, 2]);
  const r = run(s, { cap: 5, capital: 500 });
  check("cash caps the number of R1s", r.openAtEndCount === 1 && r.blocked.cash === 2, JSON.stringify(r.blocked));
}

{
  // Day 0 funds R1 (300); a second R1 on day 1 needs a 300 top-up. A TP on day 3 returns cash and profit, so a later R1 needs none.
  const s = instrument([100, 100, 100, 100, 100, 100], [0, 1, 4], { highs: { 3: 120 } });
  const r = run(s, { cap: 5 });
  check("funding: initial, top-ups and total", r.funding.initial === 300 && r.funding.topups === 300 && r.funding.topupCount === 1 && r.funding.total === 600, JSON.stringify(r.funding));
}

{
  // The total cap counts open ladders across instruments; the gate stays per instrument.
  const flat = () => instrument(Array(5).fill(100), [0, 1]);
  const r = runMulti({ series: new Map([["A", flat()], ["B", flat()], ["C", flat()]]), start: "2026-01-01", rungs: [300, 500, 800, 1300], tpPct: 13, cap: Infinity, totalCap: 2 });
  check("total cap limits ladders across instruments", r.openAtEndCount === 2 && r.blocked.totalCap > 0, JSON.stringify(r.blocked));
}

{
  // R2 fills on day 2, R3 on day 4 (low 60 reaches -38.2%). The day-3 signal opens a ladder under the R2 gate but is dropped under the R3 gate.
  const s = instrument([100, 100, 90, 90, 62, 62], [0, 3, 5], { lows: { 2: 70, 4: 60 } });
  const r2 = run(s, { cap: 5, gate: "r2plus" });
  const r3 = run(s, { cap: 5, gate: "r3plus" });
  check("R2 gate ends with three ladders, R3 gate with two", r2.openAtEndCount === 3 && r3.openAtEndCount === 2, `${r2.openAtEndCount} ${r3.openAtEndCount}`);
  check("R3 gate blocks the day-3 signal", r3.blocked.gate === 1 && r2.blocked.gate === 0, `${JSON.stringify(r2.blocked)} ${JSON.stringify(r3.blocked)}`);
  
}

{
  // €300 covers one R1; a €300 top-up on 2026-01-07 funds the signal that was dropped for cash on day 1.
  const s = instrument(Array(6).fill(100), [0, 1, 4]);
  const r = run(s, { cap: 5, capital: 300, topups: [{ from: "2026-01-07", amount: 300 }] });
  check("top-up funds a later R1", r.openAtEndCount === 2 && r.blocked.cash === 1 && r.deposited === 600, JSON.stringify({ open: r.openAtEndCount, blocked: r.blocked, deposited: r.deposited }));
}

{
  // A seed only reorders which same-day signal gets the cash; it never changes how many ladders open.
  const flat = () => instrument(Array(4).fill(100), [0]);
  const series = new Map(["A", "B", "C", "D"].map((k) => [k, flat()]));
  const opts = { series, start: "2026-01-01", rungs: [300, 500, 800, 1300], capital: 600, cap: 1 };
  const seeded = new Set([1, 2, 3, 4, 5, 6].map((seed) => runMulti({ ...opts, seed }).openAtEnd.map((l) => l.symbol).sort().join()));
  check("seeded order picks different instruments", seeded.size > 1, [...seeded].join(" | "));
  check("every seed opens two ladders", [1, 2, 3].every((seed) => runMulti({ ...opts, seed }).openAtEndCount === 2));
}

{
  // Cash for one R1: Z gained 100% over the prior year and A 10%, so the YTD rank funds Z although A sorts first.
  const bars = (closes) => closes.map((c, i) => ({ time: Date.UTC(2025, 11, 29 + i) / 1000, open: c, high: c, low: c, close: c }));
  const mk = (closes) => ({ bars: bars(closes), entry: closes.map((_, i) => i === 3) });
  const series = new Map([["A", mk([100, 105, 110, 110])], ["Z", mk([100, 150, 200, 200])]]);
  const opts = { series, start: "2025-12-29", rungs: [300, 500, 800, 1300], capital: 300, cap: 1 };
  check("alphabetical order funds A", runMulti(opts).openAtEnd[0].symbol === "A");
  check("YTD rank funds the instrument with the best return", runMulti({ ...opts, fundingRank: "ytd" }).openAtEnd[0].symbol === "Z");
}

{
  // R2 fills at 76.4 on day 1; on day 2 a high of 85 is above R2's own target (about 83.2) but far below R1's (about 108.9).
  const s = instrument([100, 80, 80, 80], [0], { lows: { 1: 70 }, highs: { 2: 85 } });
  const r = run(s, { cap: 1, perRungTp: true, tpPct: 8 });
  check("per-rung TP sells R2 alone", r.closedCount === 1 && r.closed[0].rung === 2, JSON.stringify(r.closed));
  check("R2 net after tax is 8% of the rung", Math.abs(r.closed[0].net - 500 * 0.08) < 0.5, String(r.closed[0].net));
  check("R1 stays open", r.openAtEndCount === 1 && Math.abs(r.openAtEnd[0].invested - 300) < 1e-6, JSON.stringify(r.openAtEnd));
}

{
  // A TP list gives each rung its own target: R1 at 8% is still held at a high of 105, R2 at 4% sells.
  const s = instrument([100, 80, 80, 80], [0], { lows: { 1: 70 }, highs: { 2: 85 } });
  const r = run(s, { cap: 1, perRungTp: true, tpPct: [30, 8, 8, 8] });
  check("a TP list sets one target per rung", r.closedCount === 1 && r.closed[0].rung === 2 && r.openAtEndCount === 1, JSON.stringify(r.closed));
  let threw = false;
  try { run(s, { cap: 1, tpPct: [8, 8, 8, 8] }); } catch { threw = true; }
  check("a TP list needs perRungTp", threw);
}

{
  // 2025 favours Z (+100% against +10%); by the signal day 2026 favours A (+82% against 0%), so the YTD rank picks A and the prior-year rank stays on Z.
  const days = (closes) => closes.map((c, i) => ({ time: Date.UTC(2025, 11, 29 + i) / 1000, open: c, high: c, low: c, close: c }));
  const closesA = [100, 105, 110, ...Array(25).fill(0).map((_, k) => 110 + (k + 1) * 3.6)];
  const closesZ = [100, 150, 200, ...Array(25).fill(200)];
  const mk = (closes) => ({ bars: days(closes), entry: closes.map((_, i) => i === closes.length - 1) });
  const series = new Map([["A", mk(closesA)], ["Z", mk(closesZ)]]);
  const opts = { series, start: "2025-12-29", rungs: [300, 500, 800, 1300], capital: 300, cap: 1 };
  check("YTD rank funds the instrument leading this year", runMulti({ ...opts, fundingRank: "ytd" }).openAtEnd[0].symbol === "A");
  check("prior-year rank funds the instrument that led last year", runMulti({ ...opts, fundingRank: "prior-year" }).openAtEnd[0].symbol === "Z");
}

{
  // 2025 returns: A +10%, M +50%, Z +100%. All three signal on the last bar; the ranks are -Infinity before 2026, so the cut is read on 2026 bars only.
  const days = (closes) => closes.map((c, i) => ({ time: Date.UTC(2025, 11, 29 + i) / 1000, open: c, high: c, low: c, close: c }));
  const mk = (closes, entryDays) => ({ bars: days(closes), entry: closes.map((_, i) => entryDays.includes(i)) });
  const flat = (v) => Array(5).fill(v);
  const series = new Map([["A", mk([100, 105, 110, ...flat(110)], [7])], ["M", mk([100, 125, 150, ...flat(150)], [7])], ["Z", mk([100, 150, 200, ...flat(200)], [7])]]);
  const opts = { series, start: "2025-12-29", rungs: [300, 500, 800, 1300], capital: 10000, cap: 5, fundingRank: "prior-year" };
  const opened = (topPct) => runMulti({ ...opts, topPct }).openAtEnd.map((l) => l.symbol).sort().join();
  check("topPct 100 opens only the best-ranked instrument", opened(100) === "Z", opened(100));
  check("topPct 50 opens the upper half", opened(50) === "M,Z", opened(50));
  const cut = runMulti({ ...opts, topPct: 100 });
  check("topPct counts the R1s it drops", cut.blocked.topRank === 2, JSON.stringify(cut.blocked));
  check("topPct unset leaves the result and the blocked keys unchanged", opened(null) === "A,M,Z" && !("topRank" in runMulti(opts).blocked));

  // A is alone on day 3, so it passes the cut and opens; on the last bar it is ranked last and reaches its R2 trigger: the rung still fills.
  const gap = (s) => ({ bars: s.bars.filter((_, i) => i !== 3), entry: s.entry.filter((_, i) => i !== 3) });
  const aBars = days([100, 105, 110, 110, 110, 110, 110, 80]);
  aBars[7].low = 70;
  const dip = new Map([["A", { bars: aBars, entry: aBars.map((_, i) => i === 3) }], ["M", gap(series.get("M"))], ["Z", gap(series.get("Z"))]]);
  const rungs = runMulti({ ...opts, series: dip, topPct: 100 }).openAtEnd.find((l) => l.symbol === "A");
  check("topPct does not gate the rungs of an open ladder", rungs?.rung === 2, JSON.stringify(rungs));
  for (const bad of [{ topPct: 50, fundingRank: null }, { topPct: 0 }, { topPct: 101 }]) {
    let threw = false;
    try { runMulti({ ...opts, ...bad }); } catch { threw = true; }
    check(`topPct ${JSON.stringify(bad)} is rejected`, threw);
  }
}

{
  // 2025 returns: A +10%, M +50%, Z +100%; all three signal on the last bar.
  const days = (closes) => closes.map((c, i) => ({ time: Date.UTC(2025, 11, 29 + i) / 1000, open: c, high: c, low: c, close: c }));
  const mk = (closes, entryDays) => ({ bars: days(closes), entry: closes.map((_, i) => entryDays.includes(i)) });
  const flat = (v) => Array(5).fill(v);
  const series = new Map([["A", mk([100, 105, 110, ...flat(110)], [7])], ["M", mk([100, 125, 150, ...flat(150)], [7])], ["Z", mk([100, 150, 200, ...flat(200)], [7])]]);
  const opts = { series, start: "2025-12-29", rungs: [300, 500, 800, 1300], capital: 10000, cap: 5, fundingRank: "prior-year" };
  const opened = (bottomPct) => runMulti({ ...opts, bottomPct }).openAtEnd.map((l) => l.symbol).sort().join();
  check("bottomPct 33 funds the weakest and excludes the best", opened(33) === "A", opened(33));
  check("bottomPct 66 keeps the weakest two", opened(66) === "A,M", opened(66));
  check("bottomPct 100 equals no filter", JSON.stringify(runMulti({ ...opts, bottomPct: 100 })) === JSON.stringify(runMulti(opts)));
  check("bottomPct counts the R1s it drops", runMulti({ ...opts, bottomPct: 33 }).blocked.bottomRank === 2);
  const tied = new Map(series).set("B", series.get("A"));
  check("bottomPct includes ties at the cut", runMulti({ ...opts, series: tied, bottomPct: 25 }).openAtEnd.map((l) => l.symbol).sort().join() === "A,B");

  // Z is alone on day 3, so it opens; on the last bar it is the best-ranked and reaches its R2 trigger: the rung still fills.
  const gap = (s) => ({ bars: s.bars.filter((_, i) => i !== 3), entry: s.entry.filter((_, i) => i !== 3) });
  const zBars = days([100, 150, 200, 200, 200, 200, 200, 160]);
  zBars[7].low = 150;
  const dip = new Map([["A", gap(series.get("A"))], ["M", gap(series.get("M"))], ["Z", { bars: zBars, entry: zBars.map((_, i) => i === 3) }]]);
  const rungs = runMulti({ ...opts, series: dip, bottomPct: 33 }).openAtEnd.find((l) => l.symbol === "Z");
  check("bottomPct does not gate the rungs of an open ladder", rungs?.rung === 2, JSON.stringify(rungs));
  for (const bad of [{ bottomPct: 50, fundingRank: null }, { bottomPct: 0 }, { bottomPct: 101 }, { bottomPct: 50, topPct: 50 }]) {
    let threw = false;
    try { runMulti({ ...opts, ...bad }); } catch { threw = true; }
    check(`bottomPct ${JSON.stringify(bad)} is rejected`, threw);
  }
}

{
  // R1 100 and R2 76.4 sell together at the ladder target; the tax is 10% of R2's gain only, not of the ladder's total.
  const s = instrument([100, 80, 80, 80], [0], { lows: { 1: 70 }, highs: { 2: 100 } });
  const px = (800 / (3 + 500 / 76.4)) * (1 + 0.13 / 0.9);
  const gain2 = 500 * (px / 76.4 - 1);
  const expected = 300 * (px / 100 - 1) + gain2 - 0.1 * gain2;
  const r = run(s, { cap: 1 });
  check("tax is charged on the winning rung only", r.closedCount === 1 && Math.abs(r.closed[0].net - expected) < 1e-6, `${r.closed[0]?.net} vs ${expected}`);
  const old = run(s, { cap: 1, taxOnGains: false });
  check("taxOnGains false taxes the ladder total", old.closed[0].net > r.closed[0].net);
}

{
  // Held buys: every signal buys a fixed amount, a price far above any TP sells nothing, cash caps the count.
  const s = instrument([100, 100, 200, 200, 200], [0, 1, 3], { highs: { 2: 400 } });
  const r = run(s, { rungs: [300], cap: Infinity, hold: true, capital: 1000 });
  check("hold buys on every signal and never sells", r.closedCount === 0 && r.openAtEndCount === 3, `${r.closedCount} closed, ${r.openAtEndCount} open`);
  check("unrealized gain counts the day-3 buy at 200", Math.abs(r.unrealized - (300 * 1 + 300 * 1)) < 1e-6, String(r.unrealized));
  const tight = run(s, { rungs: [300], cap: Infinity, hold: true, capital: 700 });
  check("hold stops buying when cash runs out", tight.openAtEndCount === 2 && tight.blocked.cash === 1, JSON.stringify(tight.blocked));
  let rejected = false;
  try { run(s, { rungs: [300, 500], hold: true }); } catch { rejected = true; }
  check("hold with several rungs is rejected", rejected);
}

try {
  run(instrument([100], []), { cap: 0 });
  check("cap 0 is rejected", false);
} catch {}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("ladder multi backtest: all passed");
