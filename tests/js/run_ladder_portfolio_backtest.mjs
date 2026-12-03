/* Portfolio ladder backtest tests. Dev-time only; run: node tests/js/run_ladder_portfolio_backtest.mjs */

import { parseSizing, runPortfolio } from "../../tools/ladder_portfolio_backtest.mjs";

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

function instrument(closes, entryDays) {
  const bars = closes.map((c, i) => ({ time: T0 + i * DAY, open: c, high: c, low: c, close: c }));
  return { bars, entry: closes.map((_, i) => entryDays.includes(i)) };
}

const run = (series, sizing, capital) =>
  runPortfolio({ series: new Map(Object.entries(series)), sizing: parseSizing(sizing), capital, start: "2026-01-01", end: null });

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

for (const bad of ["pct:", "pct:1/2/3/4/5", "fixed"]) {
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
