/* MA slope buy signal (ADR 0007), shared by the chart indicator and the
 * signals build. Pure and import-free so the build's import allowlist holds.
 *
 * Closes are oldest first; the newest bar is treated as still forming and
 * never reports a signal.
 */

export const MA_SLOPE = Object.freeze({
  fast: 70,
  slow: 1500,
  rise: 3,
  // slow + rise + 1 (defined previous condition) + 1 (forming bar)
  minBars: 1505,
  // Sell state: fast SMA falling `fall` bars running; slow bound is fast + fall + 1 (forming bar).
  fall: 2,
  sellMinBars: 73,
  recentBuyBars: 20,
});

/* Fresh sum over the window, never a running sum: the verdict at t must not
 * depend on bars before the window, or a display slice and the full history
 * could disagree on a near tie. */
export function smaAt(closes, t, n) {
  if (t < n - 1 || t >= closes.length) return NaN;
  let sum = 0;
  for (let i = t - n + 1; i <= t; i++) sum += closes[i];
  return sum / n;
}

export function smaSeries(closes, n) {
  const out = new Array(closes.length).fill(NaN);
  for (let t = n - 1; t < closes.length; t++) out[t] = smaAt(closes, t, n);
  return out;
}

// Equivalent to SMA_n[t] > SMA_n[t-1] without floating-point drift.
export function risesAt(closes, t, n) {
  if (t < n || t >= closes.length) return null;
  return closes[t] > closes[t - n];
}

export function conditionAt(closes, t, params = MA_SLOPE) {
  const { fast, slow, rise } = params;
  const first = Math.max(fast, slow) + rise - 1;
  if (t < first || t >= closes.length) return null;
  for (let k = 0; k < rise; k++) {
    if (!risesAt(closes, t - k, fast) || !risesAt(closes, t - k, slow)) return false;
  }
  return smaAt(closes, t, fast) > smaAt(closes, t, slow);
}

export function signalIndices(closes, params = MA_SLOPE) {
  const n = closes.length;
  const out = [];
  if (n < params.minBars) return out;
  let prev = conditionAt(closes, Math.max(params.fast, params.slow) + params.rise - 1, params);
  for (let t = Math.max(params.fast, params.slow) + params.rise; t <= n - 2; t++) {
    const cur = conditionAt(closes, t, params);
    if (cur && prev === false) out.push(t);
    prev = cur;
  }
  return out;
}

export function latestSignal(series, params = MA_SLOPE) {
  if (!Array.isArray(series) || series.length < params.minBars) {
    return { status: "insufficient-history", time: null };
  }
  const indices = signalIndices(series.map((bar) => bar.c), params);
  if (!indices.length) return { status: "no-signal", time: null };
  return { status: "buy", time: series[indices[indices.length - 1]].t };
}

// Equivalent to SMA_n[t] < SMA_n[t-1] without floating-point drift.
export function fallsAt(closes, t, n) {
  if (t < n || t >= closes.length) return null;
  return closes[t] < closes[t - n];
}

export function sellConditionAt(closes, t, params = MA_SLOPE) {
  const { fast, fall } = params;
  if (t < fast + fall - 1 || t >= closes.length) return null;
  for (let k = 0; k < fall; k++) {
    if (!fallsAt(closes, t - k, fast)) return false;
  }
  return true;
}

/* Facts for the reports page, taken at the newest complete bar (N-2). */
export function d1Facts(series, params = MA_SLOPE) {
  const bars = Array.isArray(series) ? series.length : 0;
  const facts = { bars, close: null, close_time: null, sell: null, recent_buys: [] };
  if (bars < 2) return facts;
  const last = bars - 2;
  facts.close = series[last].c;
  facts.close_time = series[last].t;
  const closes = series.map((bar) => bar.c);
  if (bars >= params.sellMinBars) facts.sell = sellConditionAt(closes, last, params);
  const indices = signalIndices(closes, params);
  for (let i = indices.length - 1; i >= 0; i--) {
    const barsAgo = last - indices[i];
    if (barsAgo >= params.recentBuyBars) break;
    facts.recent_buys.push({ time: series[indices[i]].t, bars_ago: barsAgo });
  }
  return facts;
}
