/* Candlestick pattern tests. Run: node tests/js/run_candles.mjs */

import { detectCandlePatterns } from "../../web/indicators/candles.js";

let failures = 0;

function check(name, condition, detail = "") {
  if (!condition) {
    failures += 1;
    console.error(`FAIL ${name}${detail ? `: ${detail}` : ""}`);
  }
}

// 30 bars stepping 1 per bar, each with a 0.5 body in the trend's direction; ATR(14) ≈ 1.25.
function trend(dir, n = 30, start = dir < 0 ? 200 : 100) {
  const bars = [];
  for (let i = 0; i < n; i++) {
    const close = start + dir * i;
    const open = close - dir * 0.5;
    bars.push({ open, high: Math.max(open, close) + 0.25, low: Math.min(open, close) - 0.25, close });
  }
  return bars;
}

const last = (bars) => bars[bars.length - 1].close;
const at = (bars, extra) => {
  const all = [...bars, ...extra];
  const r = detectCandlePatterns(all);
  return { bull: r.bullish[all.length - 1], bear: r.bearish[all.length - 1], all: r };
};

{
  const { all } = at(trend(-1), []);
  check("plain downtrend has no patterns", all.bullish.every((x) => x === null) && all.bearish.every((x) => x === null));
  const up = detectCandlePatterns(trend(1));
  check("plain uptrend has no patterns", up.bullish.every((x) => x === null) && up.bearish.every((x) => x === null));
}

{
  const d = trend(-1);
  const L = last(d);
  const r = at(d, [{ open: L - 0.1, high: L + 0.9, low: L - 0.2, close: L + 0.8 }]);
  check("bullish engulfing after a decline", r.bull === "engulfing", String(r.bull));
  const small = at(d, [{ open: L - 0.1, high: L + 0.4, low: L - 0.2, close: L + 0.3 }]);
  check("body that does not cover the prior body is not engulfing", small.bull === null, String(small.bull));
  const u = trend(1);
  const H = last(u);
  const e = at(u, [{ open: H + 0.1, high: H + 0.2, low: H - 0.9, close: H - 0.8 }]);
  check("bearish engulfing after a rise", e.bear === "engulfing", String(e.bear));
  const wrongTrend = at(u, [{ open: H, high: H + 0.1, low: H - 1.4, close: H - 1.2 }, { open: H - 1.3, high: H - 0.2, low: H - 1.4, close: H - 0.3 }]);
  check("bullish engulfing needs a prior decline", wrongTrend.bull === null, String(wrongTrend.bull));
}

{
  const d = trend(-1);
  const L = last(d);
  const r = at(d, [
    { open: L, high: L + 0.1, low: L - 2.1, close: L - 2 },
    { open: L - 2.1, high: L - 1.9, low: L - 2.3, close: L - 2 },
    { open: L - 2, high: L - 0.4, low: L - 2.05, close: L - 0.5 },
  ]);
  check("morning star", r.bull === "star", String(r.bull));
  const weak = at(d, [
    { open: L, high: L + 0.1, low: L - 2.1, close: L - 2 },
    { open: L - 2.1, high: L - 1.9, low: L - 2.3, close: L - 2 },
    { open: L - 2, high: L - 1.4, low: L - 2.05, close: L - 1.5 },
  ]);
  check("star third bar must close past the first body's midpoint", weak.bull !== "star", String(weak.bull));
  const u = trend(1);
  const H = last(u);
  const e = at(u, [
    { open: H, high: H + 2.1, low: H - 0.1, close: H + 2 },
    { open: H + 2.1, high: H + 2.3, low: H + 1.9, close: H + 2 },
    { open: H + 2, high: H + 2.05, low: H + 0.4, close: H + 0.5 },
  ]);
  check("evening star", e.bear === "star", String(e.bear));
}

{
  const d = trend(-1);
  const L = last(d);
  const hammer = { open: L - 1, high: L - 0.85, low: L - 2.5, close: L - 0.9 };
  check("hammer after a decline", at(d, [hammer]).bull === "hammer");
  const u = trend(1);
  const H = last(u);
  check("hammer shape after a rise is not bullish", at(u, [{ open: H + 1, high: H + 1.15, low: H - 0.5, close: H + 1.1 }]).bull === null);
  const star = { open: H + 1, high: H + 2.6, low: H + 0.95, close: H + 0.9 + 0.2 };
  check("shooting star after a rise", at(u, [star]).bear === "shooting-star", String(at(u, [star]).bear));
  const tiny = { open: L - 1, high: L - 0.99, low: L - 1.3, close: L - 0.98 };
  check("pin bar under half an ATR is ignored", at(d, [tiny]).bull === null);
}

{
  const short = trend(-1, 15);
  const L = last(short);
  check("no pattern before the trend average exists", at(short, [{ open: L - 0.1, high: L + 0.9, low: L - 0.2, close: L + 0.8 }]).bull === null);
}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("candles: all passed");
