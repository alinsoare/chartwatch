/* Candlestick reversal patterns on D1 bars: engulfing, morning/evening star,
 * hammer/shooting star.
 *
 * - Sizes are measured against ATR(14) of the bar before the pattern, so one
 *   rule set works across instruments with very different price levels.
 * - Stars ignore the textbook gaps: European ETFs open at or near the prior
 *   close, so gap-based stars would almost never fire. Body sizes only.
 * - A reversal needs something to reverse: bullish patterns require the close
 *   of the bar before the reversal bar(s) to be under its SMA(20), bearish ones
 *   above it.
 * The pattern is reported on its last bar, so it is known at that bar's close.
 */

export const CANDLE_DEFAULTS = {
  atrPeriod: 14,
  trendPeriod: 20,
  engulfMinBodyAtr: 0.3,
  starFirstBodyAtr: 1,
  starMiddleBodyRatio: 0.3,
  pinMaxBodyRange: 1 / 3,
  pinMinShadowBody: 2,
  pinMaxOtherShadowRange: 0.25,
  pinMinRangeAtr: 0.5,
};

function wilderAtr(bars, period) {
  const out = new Array(bars.length).fill(null);
  let atr = null;
  let sum = 0;
  for (let i = 1; i < bars.length; i++) {
    const { high, low } = bars[i];
    const prev = bars[i - 1].close;
    const tr = Math.max(high - low, Math.abs(high - prev), Math.abs(low - prev));
    if (i <= period) {
      sum += tr;
      if (i === period) atr = sum / period;
    } else atr = (atr * (period - 1) + tr) / period;
    out[i] = atr;
  }
  return out;
}

function sma(values, period) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

const body = (b) => Math.abs(b.close - b.open);
const isUp = (b) => b.close > b.open;
const isDown = (b) => b.close < b.open;
const upperShadow = (b) => b.high - Math.max(b.open, b.close);
const lowerShadow = (b) => Math.min(b.open, b.close) - b.low;

/**
 * @returns {{ bullish: (string|null)[], bearish: (string|null)[] }}
 *   bullish[i]: "star" | "engulfing" | "hammer"; bearish[i]: "star" | "engulfing" | "shooting-star".
 *   When several patterns end on one bar, the earlier name in that order wins.
 */
export function detectCandlePatterns(bars, options = {}) {
  const o = { ...CANDLE_DEFAULTS, ...options };
  const n = bars.length;
  const atr = wilderAtr(bars, o.atrPeriod);
  const trend = sma(bars.map((b) => b.close), o.trendPeriod);
  const bullish = new Array(n).fill(null);
  const bearish = new Array(n).fill(null);
  const down = (k) => trend[k] != null && bars[k].close < trend[k];
  const up = (k) => trend[k] != null && bars[k].close > trend[k];

  for (let i = 1; i < n; i++) {
    const b = bars[i];
    const p = bars[i - 1];
    const a = atr[i - 1];
    if (a == null || !(a > 0)) continue;

    if (i >= 2) {
      const f = bars[i - 2];
      const fa = atr[i - 2];
      const mid = (f.open + f.close) / 2;
      const starShape = fa != null && body(f) >= o.starFirstBodyAtr * fa && body(p) <= o.starMiddleBodyRatio * body(f);
      if (starShape && isDown(f) && isUp(b) && b.close > mid && down(i - 2)) bullish[i] = "star";
      if (starShape && isUp(f) && isDown(b) && b.close < mid && up(i - 2)) bearish[i] = "star";
    }

    const engulfs = body(p) >= o.engulfMinBodyAtr * a && body(b) > body(p);
    if (!bullish[i] && engulfs && isDown(p) && isUp(b) && b.open <= p.close && b.close >= p.open && down(i - 1)) bullish[i] = "engulfing";
    if (!bearish[i] && engulfs && isUp(p) && isDown(b) && b.open >= p.close && b.close <= p.open && up(i - 1)) bearish[i] = "engulfing";

    const range = b.high - b.low;
    if (range >= o.pinMinRangeAtr * a && body(b) <= o.pinMaxBodyRange * range) {
      const otherMax = o.pinMaxOtherShadowRange * range;
      if (!bullish[i] && lowerShadow(b) >= o.pinMinShadowBody * body(b) && upperShadow(b) <= otherMax && down(i - 1)) bullish[i] = "hammer";
      if (!bearish[i] && upperShadow(b) >= o.pinMinShadowBody * body(b) && lowerShadow(b) <= otherMax && up(i - 1)) bearish[i] = "shooting-star";
    }
  }
  return { bullish, bearish };
}
