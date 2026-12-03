/* Instrument scorecard tests. Dev-time only; run: node tests/js/run_instrument_scorecard.mjs */

import { annualVolPct, correlation, maxDrawdownPct, mulberry32, sample, scoreOf, selectTop, signalStats } from "../../tools/instrument_scorecard.mjs";

const DAY = 86_400;
const T0 = 1_767_571_200;

let failures = 0;

function check(name, condition, detail = "") {
  if (!condition) {
    failures += 1;
    console.error(`FAIL ${name}${detail ? `: ${detail}` : ""}`);
  }
}

const close = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const bar = (i, c, high = c, low = c) => ({ time: T0 + i * DAY, open: c, high, low, close: c });
const OPTS = { horizon: 5, tpNetPct: 8, r2Pct: -23.6 };

check("flat series has zero vol", annualVolPct([100, 100, 100, 100]) === 0);
{
  const v = annualVolPct([100, 110, 100, 110, 100]);
  const r = Math.log(1.1);
  const sd = Math.sqrt((4 * r * r) / 3);
  check("vol annualizes daily log returns", close(v, sd * Math.sqrt(252) * 100), String(v));
}
check("max drawdown peak to trough", close(maxDrawdownPct([100, 120, 90, 130, 117]), -25));
check("max drawdown zero when rising", maxDrawdownPct([1, 2, 3]) === 0);

{
  // TP = 100 × (1 + 0.08 / 0.9) ≈ 108.89; hit on bar 3 (high 109).
  const bars = [bar(0, 100), bar(1, 101), bar(2, 102), bar(3, 105, 109), bar(4, 100), bar(5, 100), bar(6, 100), bar(7, 100), bar(8, 100), bar(9, 100), bar(10, 100), bar(11, 100)];
  const entry = bars.map((_, i) => i === 0 || i === 2 || i === 4);
  const s = signalStats(bars, entry, 0, bars.length - 1, OPTS);
  // Signal 2 is inside the first one's life and is skipped; signal 4 never hits within 5 bars.
  check("sequential signals", s.signals === 2, JSON.stringify(s));
  check("hit rate", close(s.hitRate, 0.5));
  check("median days mixes hit and horizon", close(s.medianDays, (3 + Math.round((5 * 365) / 252)) / 2), String(s.medianDays));
  check("no R2 touch", s.r2Rate === 0);
}
{
  const bars = [bar(0, 100), bar(1, 80, 80, 76), bar(2, 80), bar(3, 80), bar(4, 80), bar(5, 80)];
  const s = signalStats(bars, [true, false, false, false, false, false], 0, 5, OPTS);
  check("R2 touch counted at −23.6%", s.r2Rate === 1 && s.hitRate === 0);
  const cut = signalStats(bars, [true, false, false, false, false, false], 0, 4, OPTS);
  check("signal without full horizon before cutoff is ignored", cut.signals === 0);
}
check("score formula", close(scoreOf({ hitRate: 0.8, medianDays: 40, r2Rate: 0.25 }), 1.5));
check("score floors median days at 5", close(scoreOf({ hitRate: 1, medianDays: 1, r2Rate: 0 }), 20));

{
  const a = new Map();
  const b = new Map();
  const c = new Map();
  for (let i = 0; i < 100; i++) {
    const x = Math.sin(i);
    a.set(`d${i}`, x);
    b.set(`d${i}`, 2 * x + 0.1);
    c.set(`d${i}`, -x);
  }
  check("correlation of scaled copy is 1", close(correlation(a, b), 1));
  check("correlation of negation is -1", close(correlation(a, c), -1));
  check("too few common days gives null", correlation(a, new Map([["d1", 1]])) === null);

  const returns = new Map([["A", a], ["B", b], ["C", c]]);
  const rows = [{ symbol: "A", score: 3 }, { symbol: "B", score: 2 }, { symbol: "C", score: 1 }];
  const { picked, skipped } = selectTop(rows, returns, 5, 0.85);
  check("correlated clone skipped", picked.map((r) => r.symbol).join() === "A,C", picked.map((r) => r.symbol).join());
  check("skip names the clash", skipped[0]?.symbol === "B" && skipped[0]?.with === "A");
  check("top caps the pick", selectTop(rows, returns, 1, 0.85).picked.length === 1);
}

{
  const s1 = sample([1, 2, 3, 4, 5, 6], 3, mulberry32(7));
  const s2 = sample([1, 2, 3, 4, 5, 6], 3, mulberry32(7));
  check("seeded sample is reproducible", s1.join() === s2.join() && new Set(s1).size === 3);
}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("instrument scorecard: all passed");
