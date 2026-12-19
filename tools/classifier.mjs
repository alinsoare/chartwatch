/* JS port of the measures in tools/classify_instrument.py, run on the closes
 * the backtest trades. tests/fixtures/classifier/measures.json pins it to the
 * Python functions.
 */

const BARS_6M = 126;
const BARS_1Y = 252;
const BARS_3Y = 756;
const MA_BARS = 200;
const MA_SHIFT = 21;

const BANDS = {
  ret_6m: [3, [-0.2, -0.05, 0.05, 0.2]],
  ret_1y: [2, [-0.25, -0.08, 0.08, 0.25]],
  ret_3y_per_year: [1, [-0.15, -0.05, 0.05, 0.15]],
  from_1y_high: [1, [-0.35, -0.2, -0.1, -0.04]],
};
const TREND_WEIGHT = 1;
// Twice the total weight (3 + 2 + 1 + 1 + 1).
const RAW_DIVISOR = 16;

const good = (v) => Number.isFinite(v) && v > 0;

function allGood(closes, from, to) {
  for (let i = from; i < to; i += 1) if (!good(closes[i])) return false;
  return true;
}

const band = (value, edges) => edges.filter((e) => value > e).length - 2;

// A measure whose lookback holds a non-positive or non-finite close is left out.
export function classifierMeasures(closes) {
  const n = closes.length;
  const out = {};
  if (n === 0) return out;
  const last = closes[n - 1];
  const lastOk = good(last);
  if (n > BARS_6M && lastOk && good(closes[n - BARS_6M - 1])) {
    out.ret_6m = last / closes[n - BARS_6M - 1] - 1;
  }
  if (n > BARS_1Y) {
    if (lastOk && good(closes[n - BARS_1Y - 1])) out.ret_1y = last / closes[n - BARS_1Y - 1] - 1;
    if (lastOk && allGood(closes, n - BARS_1Y - 1, n)) {
      let high = -Infinity;
      for (let i = n - BARS_1Y - 1; i < n; i += 1) if (closes[i] > high) high = closes[i];
      out.from_1y_high = last / high - 1;
    }
  }
  if (n > BARS_3Y && lastOk && good(closes[n - BARS_3Y - 1])) {
    out.ret_3y_per_year = (last / closes[n - BARS_3Y - 1]) ** (1 / 3) - 1;
  }
  if (
    n >= MA_BARS + MA_SHIFT &&
    lastOk &&
    allGood(closes, n - MA_BARS - MA_SHIFT, n - MA_SHIFT) &&
    allGood(closes, n - MA_BARS, n)
  ) {
    let ma = 0;
    for (let i = n - MA_BARS; i < n; i += 1) ma += closes[i];
    ma /= MA_BARS;
    let before = 0;
    for (let i = n - MA_BARS - MA_SHIFT; i < n - MA_SHIFT; i += 1) before += closes[i];
    before /= MA_BARS;
    out.trend = (last > ma ? 1 : -1) + (ma > before ? 1 : -1);
  }
  return out;
}

// A missing measure scores 0 points and keeps its weight, unlike classify() in
// Python, which drops the weight on histories under 757 closes.
export function classifierRaw(closes) {
  const m = classifierMeasures(closes);
  let points = 0;
  for (const [key, [weight, edges]] of Object.entries(BANDS)) {
    if (key in m) points += weight * band(m[key], edges);
  }
  if ("trend" in m) points += TREND_WEIGHT * m.trend;
  return points / RAW_DIVISOR;
}
