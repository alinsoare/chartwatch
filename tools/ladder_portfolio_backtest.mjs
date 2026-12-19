#!/usr/bin/env node
/**
 * Portfolio ladder backtest: many instruments sharing one cash pool, comparing
 * static EUR rung sizing against %-of-basis sizing (docs/adr/0001).
 *
 * Usage: node tools/ladder_portfolio_backtest.mjs [--db data/market.db]
 *   [--universe watchlist|catalog] [--capital 10000] [--start 2023-12-01]
 *   [--end YYYY-MM-DD] [--sizing static,pct:3/5/8/13,pct:8/13/21@9/7/5,...]
 *   [--exit tp,tp-macd,tp-peak,atr:2.5,psar,resistance,tp-candle]
 *   [--entry score,candle,confirm,confirm:hammer,...]
 *   [--trend sma200,sma200-slope,ema50-200,mom126 --protect none,rank,no-rungs+gated-rungs,...]
 *   [--reserve 0,10,20,...] [--max-open 10,20,none] [--seed 1,2,...]
 *   [--esc-step 0,0.5,...] [--tp-cap 3,5,none] [--triggers -20/-35,...]
 *   [--rung-confirm none,score] [--fixed-tp-from none,4]
 *   [--min-history none,420] [--entry-fill none,next-open] [--priority none,classifier]
 *   [--ladder none,scaled,scaled-mid,scaled-low,scaled-prev] [--swing-exit none,lower-low] [--rise-gate none,p33,median,p90] [--one-per-day none,yes]
 *   [--rank none,shadow] [--rank-from 2015-01-01]
 *   [--drop-trigger fvg,ob,macd] [--symbols list.csv] [--json]
 *
 * Rules, per instrument (one ladder at a time):
 * - Entry: score >= 2 on the bar's close, scored on the most recent
 *   SCAN_BAR_CAP D1 bars like the live screener; filled at that close.
 *   "candle" enters on a bullish candlestick pattern instead; "confirm"
 *   needs the score signal and a bullish pattern ending on that bar or one of
 *   the CONFIRM_BARS - 1 bars before it. ":name" limits either to one pattern.
 *   "score:N" / "score+candle:N": score >= N without / with the screener's
 *   opt-in bullish-candle trigger (+1, and like the other triggers it unlocks
 *   the distance points).
 *   "monthly": no signal; buys at the open of the month's first Monday, or of
 *   the next bar when that Monday has none (holiday).
 *   "macd": score >= 2 with the MACD trough among its reasons, at the close.
 *   "macd-limit": a score >= 2 bar whose reasons include the MACD trough
 *   places a BUY LIMIT at that bar's open, live for the next
 *   LIMIT_LIFE_BARS bars only (never the signal bar itself); it fills when a
 *   bar's low reaches it, at min(open, limit). A newer qualifying signal
 *   replaces a pending order; cash is not reserved until the fill.
 * - Rung levels, TP and escalation come from computeLadders. No stop-loss.
 * - Price-level orders fill intraday like resting limit orders: a rung buys
 *   when the bar's low reaches its effective trigger, at min(open, trigger);
 *   a TP-style target sells when the high reaches it, at max(open, target).
 *   With daily bars the intraday order is unknown, so a TP fill is checked
 *   before a rung fill on the same bar.
 * - Exit "tp": limit at formula TP. "resistance": limit at max(formula TP, the
 *   screener's distance target - last confirmed pivot high in the 30-day
 *   window, else the window high - fixed at the ladder's latest buy).
 *   "tp-peak": after a MACD exit event, limit at max(formula TP, highest
 *   histogram-peak-bar high since the last rung buy), live from the next bar
 *   so the MACD bar has settled; a bar with an exit event never sells, the
 *   target only ratchets up, and a rung buy resets it.
 * - Exit "tp-be": TP as "tp", plus two rules read at each close, per ladder. Rule 2: a close under
 *   the active rung's entry price switches rule 1 off for the ladder (the TP is already the decision
 *   level). Rule 1, once per ladder and only while rule 2 has not fired: a close above the midpoint
 *   between the held average and the TP sets a stop at the held average (breakeven) and raises the
 *   active rung's configured net TP to the next Fibonacci level (8->13, 5->8, 3->5). From the next bar
 *   the stop sells at min(open, stop) when the low reaches it; with daily bars a stop is checked
 *   before the TP on the same bar, the pessimistic order.
 * - Exit "hold": never sells. With a one-rung sizing (`pct:8`) it is the buy-and-hold benchmark for the
 *   ladder: the same signals, funding order and cash pool, R1 only, every position kept to the end. The
 *   "R1 hold net" column ignores the cash pool, so it overstates what a funded account could hold.
 * - Signal exits act at the close of the signal bar: "tp-macd" (close >= TP
 *   with a MACD exit event), "atr:k" (armed once a close reaches TP, sells on a
 *   close under max(formula TP, highest close since - k * ATR(14))), "psar"
 *   (armed the same way, sells on a close under formula TP or with Parabolic
 *   SAR 0.02/0.02/0.2 above price), "tp-candle" (close >= TP on a bar that
 *   completes a bearish candlestick pattern).
 * - D1 bars are cleaned first (cleanBars): one-to-three-bar spikes that revert
 *   are dropped, and unadjusted share splits are back-adjusted.
 * - A buy the cash pool cannot cover is skipped and counted as blocked.
 * - %-of-basis rung amounts are frozen at ladder open from
 *   basis = capital + cumulative realized net profit.
 * - Trend protection (off by default, every signal is still offered for funding):
 *   --trend picks the measure (trendSeries, causal, unknown reads as OK) and
 *   needs --protect; a comma is one run each, "+" combines protections in a run.
 *   "rank" funds a day's R1 entries trend-OK by strength first, then unknown,
 *   then not OK; "no-rungs" never adds a rung to a ladder whose entry trend is
 *   not OK (read at the signal bar; the previous bar for "monthly"); "gated-rungs"
 *   keeps an R2+ buy limit live only when the previous close reads OK.
 *   --reserve X: a new R1 may not leave cash under X% of capital + realized net;
 *   rung adds may use it. Suppressed rungs are not counted as blocked adds.
 * - Tuning (off by default, a comma is one run each): --max-open caps open
 *   ladders (none = no cap); --seed funds a day's R1 entries in a seeded
 *   shuffle instead of alphabetically (not with "rank"); --esc-step replaces
 *   the escalation step; --tp-cap limits each rung's net TP to its base plus
 *   that many points; --triggers replaces R2..Rn triggers (one list per run,
 *   as many values as every requested sizing has rungs minus one).
 * - --drop-trigger fvg,ob,macd (off by default): the listed score triggers never fire in any run, so the
 *   score loses their points and the distance points only they unlocked. Entries only; the MACD exit event stays.
 * - --rung-confirm score (off by default): an R2+ rung buys only at the close
 *   of a bar with score >= 2 that closes at or below its trigger, instead of
 *   resting as a limit. Unconfirmed bars are not counted as blocked adds.
 * - --fixed-tp-from N (off by default): rungs N and deeper keep their configured
 *   net TP with no escalation, so a deep safety-net rung exits at a fixed net
 *   gain on the whole ladder no matter how long it has been held.
 * - Swing triggers: --entry swing-hh / swing-hh-hl fire on a bar whose reading (confirmed pivots in the
 *   SCAN_BAR_CAP bars up to it) shows a higher high and a close under the midpoint of the rise L..H (swing-hh-hl
 *   also needs a higher low); R1 fills at the next open and a trigger that cannot be funded is dropped.
 *   --min-history N: an R1 signal counts only from the Nth bar. --entry-fill next-open: close-filled modes fill
 *   at the next open. --priority classifier: a day's R1 entries are funded by classifier value (not with
 *   --seed or --protect rank). --ladder scaled: R2 at L, R3 at L - (H - L) / 2, net TPs 50r/30r/20r with
 *   r = H / L - 1 (swing entries, pct sizing of three rungs without @, no --triggers or --rung-confirm).
 *   --swing-exit lower-low: sells a ladder at the next open after a newer confirmed lower low.
 *   --rise-gate p33|median|p90: R1 only (rungs are not gated) when the instrument's own percentile of its HL -> HH
 *   rises, over every swing confirmed up to the decision bar, is at least the net TP of R1; implies --one-per-day
 *   and ranks each day's candidates by that percentile, highest first. Needs a pct sizing with @ net TPs and at
 *   least RISE_MIN_SWINGS rises. --one-per-day yes: at most one R1 opens a day (ranked by --priority classifier
 *   unless a gate or a rank orders them); the others are not queued, they enter on a later day only if their entry rule holds again.
 *   --rank shadow: orders each day's R1 candidates by net profit per euro-day, highest first, ties to the instrument
 *   with more euro-days, then alphabetical. Evidence per instrument pools (a) shadow ladders, the strategy replayed alone
 *   on the instrument with unlimited cash and a fixed basis from --rank-from, scaled to --capital, and (b) the run's own ladders. Closed
 *   ladders are weighted 2^(-age / 365 days) from their close; ladders open on the day are marked at its close
 *   (profit taxed like a sale) at weight 1. The score is (net + k * mu) / (euroDays + k): mu is the pooled closed-ladder
 *   rate of all instruments that day, k the median euro-days of shadow ladders closed more than a year before the last bar.
 *   Each comma item is one run; "none" is the off value. Swing readings are computed in loadSeries only for runs
 *   that need them. Runs that use any of these (or a swing entry) also report rungReach (ladders, and those
 *   reaching rung 2 or deeper, per asset class) and stuckAtEnd (open ladders whose exit price is more than 50%
 *   above the last close); the new option keys are written only when set.
 * - --symbols <csv>: a header with a "symbol" column replaces --universe
 *   (not both); bars still come from --db.
 * Within a day: closes first (freeing cash), then adds, then new entries.
 * Prices are taken in each instrument's quote currency with no FX conversion.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeLadders } from "../web/reports/ladder.js";
import { defaultSettings, netProfitFromGross } from "../web/reports/settings.js";
import { STATIC_SCHEDULE } from "./ladder_static_schedule.mjs";
import { macdArrays } from "../web/indicators/macd.js";
import { scoreInstrument, SOURCE_CANDLE, SOURCE_FVG_D1, SOURCE_MACD, SOURCE_OB_D1 } from "../web/screener/score.js";
import { computeRange } from "../web/screener/range.js";
import { isMacdPositivePeak, selectDistanceTarget } from "../web/screener/signals.js";
import { detectCandlePatterns } from "../web/indicators/candles.js";
import { smaSeededEma } from "../web/indicators/series-math.js";
import { computeSwingStructure } from "../web/indicators/ob-structure.js";
import { classifierRaw } from "./classifier.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCAN_BAR_CAP = 420;
const EMPTY_RANKINGS = { ranking: [] };

export const DEFAULT_SIZINGS = [
  "static",
  "pct:3/5/8/13",
  "pct:5/8/13/21",
  "pct:8/12/18/27",
  "pct:8/13/21",
];

/**
 * Year-to-date return of an instrument as read before bar i: its last close against the last close of the prior
 * year. In a year's first YTD_MIN_BARS bars it falls back to the prior year's full return, so the rank is not
 * decided by a few days. Null when there is no prior year to measure against.
 */
const YTD_MIN_BARS = 20;
export const FUNDING_RANKS = ["ytd", "prior-year"];

/** "prior-year" ranks by the previous calendar year's return, fixed for the whole year, so no rank moves mid-year. */
export function ytdReturnFn(series, mode = "ytd") {
  const info = new Map();
  for (const [symbol, s] of series) {
    const years = s.bars.map((b) => Number(dayKey(b.time).slice(0, 4)));
    const first = new Map();
    const last = new Map();
    years.forEach((y, i) => {
      if (!first.has(y)) first.set(y, i);
      last.set(y, i);
    });
    info.set(symbol, { bars: s.bars, years, first, last });
  }
  return (symbol, i) => {
    const { bars, years, first, last } = info.get(symbol);
    if (i < 1) return -Infinity;
    const y = years[i];
    if (mode === "prior-year") {
      const end = last.get(y - 1);
      if (end === undefined) return -Infinity;
      const before = last.get(y - 2);
      return bars[end].close / bars[before === undefined ? first.get(y - 1) : before].close - 1;
    }
    const priorEnd = last.get(y - 1);
    if (priorEnd === undefined) return i - first.get(y) >= YTD_MIN_BARS ? bars[i - 1].close / bars[first.get(y)].close - 1 : -Infinity;
    if (i - first.get(y) >= YTD_MIN_BARS) return bars[i - 1].close / bars[priorEnd].close - 1;
    const before = last.get(y - 2);
    return bars[priorEnd].close / bars[before === undefined ? first.get(y - 1) : before].close - 1;
  };
}

// The ladder studies (ADRs 0001-0005) were run on the static EUR schedule; the page now sizes rungs from equity.
const staticSettings = () => ({ ...defaultSettings(), ...STATIC_SCHEDULE });

export function parseSizing(spec) {
  if (spec === "static") return { label: "static", kind: "static" };
  const list = "(\\d+(?:\\.\\d+)?(?:\\/\\d+(?:\\.\\d+)?)*)";
  const m = new RegExp(`^pct:${list}(?:@${list})?$`).exec(spec);
  if (!m) throw new Error(`Unknown sizing "${spec}" (use static or pct:a/b/c..., optionally @tp1/tp2/... net TP %)`);
  const pcts = m[1].split("/").map(Number);
  const netTps = m[2] ? m[2].split("/").map(Number) : null;
  const base = staticSettings();
  if (pcts.length > base.rungAmountsEur.length) {
    throw new Error(`Sizing "${spec}" has more rungs than the ${base.rungAmountsEur.length} configured`);
  }
  if (netTps && netTps.length !== pcts.length) throw new Error(`Sizing "${spec}" needs one net TP per rung`);
  return { label: spec, kind: "pct", pcts, netTps };
}

function ladderSettings(sizing, basis, escalationStepPct = null, triggersPct = null) {
  const base = staticSettings();
  const n = sizing.kind === "static" ? base.rungAmountsEur.length : sizing.pcts.length;
  const settings =
    sizing.kind === "static"
      ? base
      : {
          ...base,
          rungAmountsEur: sizing.pcts.map((p) => (p / 100) * basis),
          rungTriggersPct: base.rungTriggersPct.slice(0, n),
          rungNetTpPct: sizing.netTps ?? base.rungNetTpPct.slice(0, n),
        };
  if (escalationStepPct !== null) settings.escalationStepPct = escalationStepPct;
  if (triggersPct !== null) settings.rungTriggersPct = [null, ...triggersPct];
  return settings;
}

export function mulberry32(seed) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function dayKey(time) {
  return new Date(time * 1000).toISOString().slice(0, 10);
}

const LIMIT_LIFE_BARS = 2;
const SWING_LIMIT_LIFE_BARS = 20;
// Rung count each ladder mode needs. "scaled" buys R1 at the next open; the other modes rest R1 as a buy limit
// (scaled-mid at the midpoint of the rise, the rest at its low) and place R2 and R3 from the rise L..H.
const LADDER_RUNGS = { scaled: 3, "scaled-mid": 3, "scaled-low": 2, "scaled-prev": 3 };
export const LADDER_MODES = Object.keys(LADDER_RUNGS);
const LIMIT_LADDERS = ["scaled-mid", "scaled-low", "scaled-prev"];
const ladderLevels = (mode, { low, high, lp, lpp }) => {
  const h = high - low;
  if (mode === "scaled") return [null, low, low - h / 2];
  if (mode === "scaled-mid") return [null, low, low - h];
  if (mode === "scaled-low") return [null, low - h];
  return [null, lp, lpp];
};
const ladderEntryLimit = (mode, { low, high }) => (mode === "scaled-mid" ? (low + high) / 2 : low);

export const EXIT_MODES = ["tp", "tp-macd", "tp-peak", "atr:k", "atr-only:k", "atr-arm:P:k", "atr-band:k:min:max", "atr-rung:k1:k2", "psar", "resistance", "tp-candle", "tp-be", "hold"];
const FIB_NET_TPS = [2, 3, 5, 8, 13, 21, 34];
const BULLISH_PATTERNS = ["star", "engulfing", "hammer"];
const CONFIRM_BARS = 3;

export function parseEntry(spec) {
  if (["score", "macd", "macd-limit", "monthly", "swing-hh", "swing-hh-hl"].includes(spec)) return { label: spec, kind: spec };
  const t = /^(score|score\+candle):(\d+)$/.exec(spec ?? "");
  if (t) return { label: spec, kind: t[1] === "score" ? "score-min" : "candle-score-min", min: Number(t[2]) };
  const m = /^(candle|confirm)(?::([a-z-]+))?$/.exec(spec ?? "");
  if (m && (!m[2] || BULLISH_PATTERNS.includes(m[2]))) return { label: spec, kind: m[1], pattern: m[2] ?? null };
  throw new Error(`Unknown entry mode "${spec}" (use score, score:N, score+candle:N, monthly, macd, macd-limit, swing-hh, swing-hh-hl, candle, confirm, optionally :${BULLISH_PATTERNS.join("|")})`);
}

export const TREND_MODES = ["sma200", "sma200-slope", "ema50-200", "mom126"];
export const PROTECTIONS = ["rank", "no-rungs", "gated-rungs"];

export const RUNG_CONFIRMS = ["score"];

export function parseRungConfirm(spec) {
  if (spec === "none" || spec === null) return null;
  if (RUNG_CONFIRMS.includes(spec)) return spec;
  throw new Error(`Unknown --rung-confirm "${spec}" (use none or ${RUNG_CONFIRMS.join(", ")})`);
}

export function parseFixedTpFrom(spec) {
  if (spec === "none" || spec === null) return null;
  if (/^[1-9]\d*$/.test(String(spec))) return Number(spec);
  throw new Error(`Unknown --fixed-tp-from "${spec}" (use none or a rung number from 1)`);
}

export function parseTrend(spec) {
  if (TREND_MODES.includes(spec)) return spec;
  throw new Error(`Unknown --trend "${spec}" (use ${TREND_MODES.join(", ")})`);
}

export function parseProtect(spec) {
  if (spec === "none") return [];
  const items = (spec ?? "").split("+");
  if (!items.every((p) => PROTECTIONS.includes(p)) || new Set(items).size !== items.length) {
    throw new Error(`Unknown --protect "${spec}" (use none or ${PROTECTIONS.join("+")} combinations)`);
  }
  return items;
}

export function parseReserve(spec) {
  const n = /^\d+(?:\.\d+)?$/.test(spec ?? "") ? Number(spec) : NaN;
  if (!(n >= 0 && n < 100)) throw new Error(`Invalid --reserve "${spec}" (use a percentage from 0 up to, not including, 100)`);
  return n;
}

const positive = (x) => Number.isFinite(x) && x > 0;

/** ok[i] true/false/null (unknown) and strength[i], from bars 0..i only. */
export function trendSeries(bars, mode) {
  const n = bars.length;
  const closes = bars.map((b) => b.close);
  const ok = new Array(n).fill(null);
  const strength = new Array(n).fill(null);
  // The rolling-sum SMA of constant closes drifts by ulps; sma modes treat that as equality.
  const set = (i, a, ref, eps = 0) => {
    if (!Number.isFinite(a) || !positive(ref)) return;
    const equal = Math.abs(a / ref - 1) < eps;
    ok[i] = !equal && a > ref;
    strength[i] = equal ? 0 : a / ref - 1;
  };
  if (mode === "sma200" || mode === "sma200-slope") {
    const sma = new Array(n).fill(NaN);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      sum += closes[i];
      if (i >= 200) sum -= closes[i - 200];
      if (i >= 199) sma[i] = sum / 200;
    }
    for (let i = 0; i < n; i++) {
      if (mode === "sma200") set(i, closes[i], sma[i], 1e-12);
      else if (i >= 219) set(i, sma[i], sma[i - 20], 1e-12);
    }
  } else if (mode === "ema50-200") {
    const fast = smaSeededEma(closes, 50);
    const slow = smaSeededEma(closes, 200);
    for (let i = 199; i < n; i++) set(i, fast[i], slow[i]);
  } else if (mode === "mom126") {
    for (let i = 126; i < n; i++) set(i, closes[i], closes[i - 126]);
  } else {
    throw new Error(`Unknown trend mode "${mode}"`);
  }
  return { ok, strength };
}

function firstMondayOf(day) {
  const d = new Date(`${day.slice(0, 8)}01T00:00:00Z`);
  d.setUTCDate(1 + ((8 - d.getUTCDay()) % 7));
  return d.toISOString().slice(0, 10);
}

const SWING_PARAMS = { pivotBars: 3, confirmPoints: 50 };
const SWING_MIN_BARS = SWING_PARAMS.pivotBars * 3 + 1;
const SWING_ENTRY_KINDS = ["swing-hh", "swing-hh-hl"];

/**
 * Reading for bar i from the confirmed pivots of the SCAN_BAR_CAP bars up to i. The indicator treats its newest
 * bar as still forming, so a pivot is first read on the bar after its confirmationBarIndex.
 * Fields: H / Hp = last confirmed high and the one before; L / Lp = last confirmed low before H and the one before L;
 * lowerLowTime = bar time of the latest confirmed low strictly under the confirmed low before it.
 */
export function swingReadingAt(bars, i, pointSize) {
  const reading = { H: null, Hp: null, L: null, Lp: null, Lpp: null, lowerLowTime: null };
  if (i + 1 < SWING_MIN_BARS) return reading;
  const { pivots } = computeSwingStructure(bars.slice(Math.max(0, i - SCAN_BAR_CAP + 1), i + 1), pointSize, SWING_PARAMS);
  const confirmed = pivots.filter((p) => p.isConfirmed);
  const before = (from, isHigh) => {
    for (let k = from - 1; k >= 0; k--) if (confirmed[k].isHigh === isHigh) return k;
    return -1;
  };
  const hi = before(confirmed.length, true);
  if (hi >= 0) {
    reading.H = { time: confirmed[hi].barTime, high: confirmed[hi].high };
    const hpi = before(hi, true);
    if (hpi >= 0) reading.Hp = { time: confirmed[hpi].barTime, high: confirmed[hpi].high };
    const li = before(hi, false);
    if (li >= 0) {
      reading.L = { time: confirmed[li].barTime, low: confirmed[li].low };
      const lpi = before(li, false);
      if (lpi >= 0) {
        reading.Lp = { time: confirmed[lpi].barTime, low: confirmed[lpi].low };
        // The nearest earlier low strictly under Lp, so the third level is always below the second.
        for (let k = before(lpi, false); k >= 0; k = before(k, false)) {
          if (confirmed[k].low < confirmed[lpi].low) {
            reading.Lpp = { time: confirmed[k].barTime, low: confirmed[k].low };
            break;
          }
        }
      }
    }
  }
  let prevLow = null;
  for (const p of confirmed) {
    if (p.isHigh) continue;
    if (prevLow !== null && p.low < prevLow) reading.lowerLowTime = p.barTime;
    prevLow = p.low;
  }
  return reading;
}

/**
 * scales[i] is the product of the split factors cleanBars applied to bar i, i.e. the ratio of its adjusted to its
 * traded price. The confirmation distance is absolute, so reading i uses pointSize * scales[i]: that is the distance
 * the structure had on bar i, before a later split rescaled the history.
 */
export function swingReadings(bars, pointSize, scales = null) {
  return bars.map((_, i) => swingReadingAt(bars, i, scales ? pointSize * scales[i] : pointSize));
}

export function splitScales(bars, adjustments) {
  const splits = adjustments.filter((a) => a.kind === "split");
  if (!splits.length) return null;
  return bars.map((b) => {
    const day = dayKey(b.time);
    return splits.reduce((acc, a) => (a.date > day ? acc * a.factor : acc), 1);
  });
}

const RANK_HALF_LIFE_DAYS = 365;
const dayDiff = (a, b) => Math.max(1, (Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
const legSpecs = (lad) => lad.legs.map((l) => ({ amount: l.volume * l.openPrice, volume: l.volume, day: l.openAt.toISOString().slice(0, 10) }));
const euroDaysAt = (legs, day) => legs.reduce((sum, g) => sum + g.amount * dayDiff(g.day, day), 0);

/** Decayed { n, e } (net, euro-days) of ladder L on `day`, or null when it is not yet open or has no mark. */
export function ladderEvidence(L, day, close, taxRate) {
  if (L.closeDate !== null && L.closeDate <= day) {
    const w = 2 ** (-(dayDiff(L.closeDate, day) - 1) / RANK_HALF_LIFE_DAYS);
    return { n: L.net * w, e: euroDaysAt(L.legs, L.closeDate) * w };
  }
  if (close == null || L.openDate > day) return null;
  const legs = L.legs.filter((g) => g.day <= day);
  if (!legs.length) return null;
  const gross = legs.reduce((sum, g) => sum + g.volume * close - g.amount, 0);
  return { n: gross > 0 ? netProfitFromGross(gross, taxRate) : gross, e: euroDaysAt(legs, day) };
}

/** scale maps the shadow run's basis onto the account's, so shadow and real euro-days pool at the same size. */
export function shadowLadders(result, scale = 1) {
  const legs = (ls) => ls.map((g) => ({ ...g, amount: g.amount * scale, volume: g.volume * scale }));
  return [
    ...result.closed.map((c) => ({ openDate: c.openDate, closeDate: c.closeDate, net: c.net * scale, legs: legs(c.legs) })),
    ...result.openAtEnd.map((o) => ({ openDate: o.openDate, closeDate: null, net: 0, legs: legs(o.legs) })),
  ];
}

/** k: median raw euro-days of the shadow ladders closed before `before`. */
export function shadowK(shadow, before) {
  const values = [];
  for (const ladders of shadow.values()) for (const L of ladders) if (L.closeDate !== null && L.closeDate < before) values.push(euroDaysAt(L.legs, L.closeDate));
  values.sort((a, b) => a - b);
  return values.length ? values[Math.floor((values.length - 1) / 2)] : 0;
}

const RISE_MIN_SWINGS = 5;
const RISE_STATS_CACHE = new WeakMap();

function risePercentile(sorted, f) {
  const pos = f * (sorted.length - 1);
  const lo = Math.floor(pos);
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (pos - lo);
}

/**
 * Per bar: null, or { n, p33, median, p90 } (percent) of the HL -> HH rises (high pivot wick over the preceding low
 * pivot wick) among every pivot confirmed up to that bar. A rise is kept the first time it is seen, keyed by its two
 * pivot times, so later repainting of the window never changes a past reading.
 */
export function riseStatsSeries(bars, pointSize, scales = null) {
  const seen = new Map();
  let sorted = [];
  let stats = null;
  return bars.map((_, i) => {
    if (i + 1 < SWING_MIN_BARS) return null;
    const ps = scales ? pointSize * scales[i] : pointSize;
    const { pivots } = computeSwingStructure(bars.slice(Math.max(0, i - SCAN_BAR_CAP + 1), i + 1), ps, SWING_PARAMS);
    const c = pivots.filter((p) => p.isConfirmed);
    let grew = false;
    for (let k = 1; k < c.length; k++) {
      if (!c[k].isHigh || c[k - 1].isHigh) continue;
      let pl = -1;
      for (let m = k - 2; m >= 0; m--) if (!c[m].isHigh) { pl = m; break; }
      let ph = -1;
      for (let m = k - 1; m >= 0; m--) if (c[m].isHigh) { ph = m; break; }
      if (pl < 0 || ph < 0 || !(c[k - 1].low > c[pl].low) || !(c[k].high > c[ph].high)) continue;
      const key = `${c[k - 1].barTime}|${c[k].barTime}`;
      if (seen.has(key)) continue;
      seen.set(key, (c[k].high / c[k - 1].low - 1) * 100);
      grew = true;
    }
    if (grew) {
      sorted = [...seen.values()].sort((a, b) => a - b);
      stats = { n: sorted.length, p33: risePercentile(sorted, 0.33), median: risePercentile(sorted, 0.5), p90: risePercentile(sorted, 0.9) };
    }
    return stats;
  });
}

/**
 * Per bar: null, or { hTime, rise: { low, high } } when the trigger fires on that bar. Fire and cancel sets are keyed
 * by H's bar time and only grow, so a repainted pivot cannot fire twice or revive a cancelled high.
 */
export function swingTriggers(bars, readings, kind) {
  const needHigherLow = kind === "swing-hh-hl";
  const fired = new Set();
  const cancelled = new Set();
  return bars.map((bar, i) => {
    const r = readings[i];
    if (!r?.H) return null;
    if (r.lowerLowTime !== null && r.lowerLowTime > r.H.time) cancelled.add(r.H.time);
    if (cancelled.has(r.H.time) || fired.has(r.H.time)) return null;
    if (!r.Hp || !r.L || !(r.H.high > r.Hp.high)) return null;
    if (needHigherLow && !(r.Lp && r.L.low > r.Lp.low)) return null;
    if (!(bar.close < (r.L.low + r.H.high) / 2)) return null;
    fired.add(r.H.time);
    return { hTime: r.H.time, rise: { low: r.L.low, high: r.H.high, lp: r.Lp?.low ?? null, lpp: r.Lpp?.low ?? null } };
  });
}

function entryRule(entry, swingSignals) {
  if (SWING_ENTRY_KINDS.includes(entry.kind)) return (s, i) => swingSignals(s)[i] !== null;
  const bullAt = (s, k) => k >= 0 && s.bullish?.[k] != null && (!entry.pattern || s.bullish[k] === entry.pattern);
  if (entry.kind === "score") return (s, i) => s.entry[i];
  if (entry.kind === "score-min") return (s, i) => (s.score?.[i] ?? 0) >= entry.min;
  if (entry.kind === "candle-score-min") return (s, i) => (s.scoreCandle?.[i] ?? 0) >= entry.min;
  if (entry.kind === "monthly") {
    return (s, i) => {
      const day = dayKey(s.bars[i].time);
      const first = firstMondayOf(day);
      if (day < first) return false;
      return i === 0 ? Date.parse(day) - Date.parse(first) < 7 * 86400000 : dayKey(s.bars[i - 1].time) < first;
    };
  }
  if (entry.kind === "macd" || entry.kind === "macd-limit") return (s, i) => s.entry[i] && s.macd?.[i] === true;
  if (entry.kind === "candle") return (s, i) => bullAt(s, i);
  return (s, i) => {
    if (!s.entry[i]) return false;
    for (let k = i; k > i - CONFIRM_BARS; k--) if (bullAt(s, k)) return true;
    return false;
  };
}

export function parseExit(spec) {
  if (["tp", "tp-macd", "tp-peak", "psar", "resistance", "tp-candle", "tp-be", "hold"].includes(spec)) return { label: spec, kind: spec };
  const m = /^(atr|atr-only):(\d+(?:\.\d+)?)$/.exec(spec ?? "");
  if (m && Number(m[2]) > 0) return { label: spec, kind: m[1], k: Number(m[2]) };
  const N = "(\\d+(?:\\.\\d+)?)";
  const arm = new RegExp(`^atr-arm:${N}:${N}$`).exec(spec ?? "");
  if (arm && Number(arm[2]) > 0) return { label: spec, kind: "atr-arm", armNetPct: Number(arm[1]), k: Number(arm[2]) };
  const band = new RegExp(`^atr-band:${N}:${N}:${N}$`).exec(spec ?? "");
  if (band && Number(band[1]) > 0 && Number(band[2]) < Number(band[3])) return { label: spec, kind: "atr-band", k: Number(band[1]), minPct: Number(band[2]), maxPct: Number(band[3]) };
  const rung = new RegExp(`^atr-rung:${N}:${N}$`).exec(spec ?? "");
  if (rung && Number(rung[1]) > 0 && Number(rung[2]) > 0) return { label: spec, kind: "atr-rung", k1: Number(rung[1]), k2: Number(rung[2]) };
  throw new Error(`Unknown exit mode "${spec}" (use ${EXIT_MODES.join(", ")})`);
}

/**
 * @param series Map<symbol, { bars, entry: boolean[], exit?: boolean[], exitPeak?: number[],
 *   bullish?: (string|null)[], bearish?: (string|null)[] }>
 *   entry[i] / exit[i]: the entry signal / MACD exit event fires on bars[i];
 *   exitPeak[i]: index of the histogram peak bar behind that exit event, or -1.
 */
export function runPortfolio({ series, sizing, capital, start, end, exitMode = "tp", entryMode = "score", trendMode = null, protect = [], reservePct = 0, maxOpen = null, seed = null, escalationStepPct = null, tpCapPts = null, triggersPct = null, rungConfirm = null, fixedTpFromRung = null, minHistory = null, entryFill = null, priority = null, ladder = null, swingExit = null, riseGate = null, onePerDay = null, rankMode = null, rankData = null, collectLegs = false, topups = [], fundingRank = null, taxOnGains = true, topPct = null, bottomPct = null, strategies = null, winnerAt = null, entriesEnd = null, fundingGroups = null, sizingBySymbol = null, fixedBasis = false, feeRate = 0, cashRatePct = 0 }) {
  if (strategies !== null && (!Array.isArray(strategies) || strategies.length === 0 || fundingRank !== null || trendMode !== null || riseGate !== null || rankMode !== null || priority !== null || seed !== null || protect.length > 0 || rungConfirm !== null || onePerDay !== null || topups.length > 0 || typeof winnerAt !== "function")) throw new Error("strategies needs a non-empty list, a winnerAt function and no funding rank, trend, protection, rise gate, rank, priority, seed, rung confirmation, one-per-day or top-ups");
  if (fundingRank !== null && !FUNDING_RANKS.includes(fundingRank)) throw new Error(`fundingRank must be one of ${FUNDING_RANKS.join(", ")}, got ${fundingRank}`);
  if (fundingRank !== null && (seed !== null || priority !== null || rankMode !== null || onePerDay !== null)) throw new Error("fundingRank replaces seed, priority, rank and onePerDay");
  if (topPct !== null && (fundingRank === null || !(topPct > 0 && topPct <= 100))) throw new Error("topPct needs a fundingRank and a value above 0 and up to 100");
  if (bottomPct !== null && (fundingRank === null || !(bottomPct > 0 && bottomPct <= 100))) throw new Error("bottomPct needs a fundingRank and a value above 0 and up to 100");
  if (bottomPct !== null && topPct !== null) throw new Error("topPct and bottomPct cannot be combined");
  if (fundingRank !== null && protect.includes("rank")) throw new Error("fundingRank replaces the rank protection");
  if (trendMode !== null) parseTrend(trendMode);
  if (rungConfirm !== null) parseRungConfirm(rungConfirm);
  for (const p of protect) if (!PROTECTIONS.includes(p)) throw new Error(`Unknown protection "${p}"`);
  if (protect.length && trendMode === null) throw new Error("protect needs a trendMode");
  if (!(reservePct >= 0 && reservePct < 100)) throw new Error(`reservePct must be in [0, 100), got ${reservePct}`);
  if (maxOpen !== null && !(Number.isInteger(maxOpen) && maxOpen > 0)) throw new Error(`maxOpen must be null or a positive integer, got ${JSON.stringify(maxOpen)}`);
  if (seed !== null && !(Number.isInteger(seed) && seed >= 0 && seed < 2 ** 32)) throw new Error(`seed must be null or an integer in [0, 2^32), got ${JSON.stringify(seed)}`);
  if (seed !== null && protect.includes("rank")) throw new Error("seed cannot be combined with the rank protection");
  if (escalationStepPct !== null && !(typeof escalationStepPct === "number" && Number.isFinite(escalationStepPct) && escalationStepPct >= 0)) throw new Error(`escalationStepPct must be null or a finite number >= 0, got ${JSON.stringify(escalationStepPct)}`);
  if (tpCapPts !== null && !(typeof tpCapPts === "number" && Number.isFinite(tpCapPts) && tpCapPts >= 0)) throw new Error(`tpCapPts must be null or a finite number >= 0, got ${JSON.stringify(tpCapPts)}`);
  if (fixedTpFromRung !== null && !(Number.isInteger(fixedTpFromRung) && fixedTpFromRung >= 1)) throw new Error(`fixedTpFromRung must be null or a positive integer, got ${JSON.stringify(fixedTpFromRung)}`);
  if (triggersPct !== null) {
    const rungs = sizing.kind === "static" ? staticSettings().rungAmountsEur.length : sizing.pcts.length;
    const ok = triggersPct.atr
      ? Array.isArray(triggersPct.atr) && triggersPct.atr.length === rungs - 1
      : Array.isArray(triggersPct) &&
      triggersPct.length === rungs - 1 &&
      triggersPct.every((t, k) => typeof t === "number" && t > -100 && t < 0 && (k === 0 || t < triggersPct[k - 1]));
    if (!ok) throw new Error(`triggersPct must list ${rungs - 1} strictly decreasing values in (-100, 0), got ${JSON.stringify(triggersPct)}`);
  }
  if (minHistory !== null && !(Number.isInteger(minHistory) && minHistory >= 1)) throw new Error(`minHistory must be null or an integer >= 1, got ${JSON.stringify(minHistory)}`);
  if (entryFill !== null && entryFill !== "next-open") throw new Error(`entryFill must be null or "next-open", got ${JSON.stringify(entryFill)}`);
  if (entryFill !== null && ["monthly", "macd-limit"].includes(parseEntry(entryMode).kind)) throw new Error(`entryFill "next-open" cannot be combined with the ${entryMode} entry`);
  if (priority !== null && priority !== "classifier") throw new Error(`priority must be null or "classifier", got ${JSON.stringify(priority)}`);
  if (priority !== null && (protect.includes("rank") || seed !== null)) throw new Error("priority cannot be combined with the rank protection or a seed");
  if (swingExit !== null && swingExit !== "lower-low") throw new Error(`swingExit must be null or "lower-low", got ${JSON.stringify(swingExit)}`);
  if (riseGate !== null && !["p33", "median", "p90"].includes(riseGate)) throw new Error(`riseGate must be null, "p33", "median" or "p90", got ${JSON.stringify(riseGate)}`);
  if (onePerDay !== null && onePerDay !== "yes") throw new Error(`onePerDay must be null or "yes", got ${JSON.stringify(onePerDay)}`);
  if (riseGate !== null && (sizing.kind !== "pct" || !sizing.netTps)) throw new Error("riseGate needs a pct sizing with @ net TPs");
  if (riseGate !== null && (protect.includes("rank") || seed !== null || priority !== null)) throw new Error("riseGate ranks by the swing percentile and cannot be combined with rank, seed or priority");
  if (rankMode !== null && rankMode !== "shadow") throw new Error(`rankMode must be null or "shadow", got ${JSON.stringify(rankMode)}`);
  if (rankMode !== null && !(rankData?.shadow instanceof Map && Number.isFinite(rankData.k))) throw new Error("rankMode shadow needs rankData { shadow: Map, k }");
  if (rankMode !== null && (riseGate !== null || priority !== null || seed !== null || protect.includes("rank"))) throw new Error("rankMode cannot be combined with riseGate, priority, seed or the rank protection");
  if (onePerDay !== null && riseGate === null && priority === null && rankMode === null) throw new Error("onePerDay without riseGate needs priority classifier or a rank");
  if (ladder !== null && !LADDER_MODES.includes(ladder)) throw new Error(`ladder must be null or one of ${LADDER_MODES.join(", ")}, got ${JSON.stringify(ladder)}`);
  if (ladder !== null) {
    const swingEntry = SWING_ENTRY_KINDS.includes(parseEntry(entryMode).kind);
    if (!swingEntry || sizing.kind !== "pct" || sizing.pcts.length !== LADDER_RUNGS[ladder] || sizing.netTps || triggersPct !== null || rungConfirm !== null) {
      throw new Error(`ladder "${ladder}" needs a swing entry, a pct sizing with ${LADDER_RUNGS[ladder]} rungs and no @ net TPs, and neither triggersPct nor rungConfirm`);
    }
  }
  const rank = protect.includes("rank");
  const rng = seed === null ? null : mulberry32(seed);
  const noRungs = protect.includes("no-rungs");
  const gatedRungs = protect.includes("gated-rungs");
  const trendCache = new Map();
  const trendOf = (symbol) => {
    const s = series.get(symbol);
    if (s.trend?.[trendMode]) return s.trend[trendMode];
    if (!trendCache.has(symbol)) trendCache.set(symbol, trendSeries(s.bars, trendMode));
    return trendCache.get(symbol);
  };
  const okAt = (symbol, i) => (i < 0 ? null : trendOf(symbol).ok[i] ?? null);
  const exit = parseExit(exitMode);
  const entryKind = parseEntry(entryMode).kind;
  const readingsCache = new Map();
  const readingsOf = (s) => {
    if (s.swing) return s.swing;
    if (!readingsCache.has(s)) readingsCache.set(s, swingReadings(s.bars, s.pointSize ?? 0.01, s.splitScales ?? null));
    return readingsCache.get(s);
  };
  const swingCache = new Map();
  const swingSignals = (s) => {
    if (!swingCache.has(s)) swingCache.set(s, swingTriggers(s.bars, readingsOf(s), entryKind));
    return swingCache.get(s);
  };
  // The reading on bar j holds a lower low newer than the one the ladder's decision bar showed.
  const newerLowerLow = (lad, s, j) => {
    const t = readingsOf(s)[j]?.lowerLowTime ?? null;
    return t !== null && t > (lad.lowerLowAtDecision ?? -Infinity);
  };
  // One context per strategy; a ladder keeps the context it opened under, so its exit and rungs never change.
  const makeCtx = (c) => {
    const entry = parseEntry(c.entryMode ?? "score");
    const cache = new Map();
    const signals = (s) => {
      if (!cache.has(s)) cache.set(s, swingTriggers(s.bars, readingsOf(s), entry.kind));
      return cache.get(s);
    };
    if (c.ladder != null && !LADDER_MODES.includes(c.ladder)) throw new Error(`Unknown ladder "${c.ladder}"`);
    return {
      name: c.name ?? null,
      sizing: c.sizing,
      exit: parseExit(c.exitMode ?? "tp"),
      entryKind: entry.kind,
      ladder: c.ladder ?? null,
      maxOpen: c.maxOpen ?? null,
      minHistory: c.minHistory ?? null,
      escalationStepPct: c.escalationStepPct ?? null,
      triggersPct: c.triggersPct ?? null,
      signals,
      entersOn: entryRule(entry, signals),
      nextOpen: (c.entryFill ?? null) !== null || SWING_ENTRY_KINDS.includes(entry.kind),
      pending: new Map(),
      swingPending: new Map(),
    };
  };
  const ctxs = (strategies ?? [{ sizing, exitMode, entryMode, ladder, maxOpen, minHistory, entryFill, triggersPct, escalationStepPct }]).map(makeCtx);
  const riseStatsOf = (s) => {
    if (!RISE_STATS_CACHE.has(s)) RISE_STATS_CACHE.set(s, riseStatsSeries(s.bars, s.pointSize ?? 0.01, s.splitScales ?? null));
    return RISE_STATS_CACHE.get(s);
  };
  const riseThreshold = riseGate !== null ? sizing.netTps[0] : null;
  let riseGated = 0;
  let postponed = 0;
  const queued = riseGate !== null || onePerDay !== null;
  const taxRate = defaultSettings().taxRate;
  const muCache = new Map();
  const poolMu = (day) => {
    if (!muCache.has(day)) {
      let n = 0;
      let e = 0;
      const add = (ev) => {
        if (ev) {
          n += ev.n;
          e += ev.e;
        }
      };
      for (const ladders of rankData.shadow.values()) for (const L of ladders) add(ladderEvidence(L, day, null, taxRate));
      for (const c of closed) add(ladderEvidence({ openDate: c.openDate, closeDate: c.closeDate, net: c.net, legs: c.legs }, day, null, taxRate));
      muCache.set(day, e > 0 ? n / e : 0);
    }
    return muCache.get(day);
  };
  const rankOf = ({ symbol }, day) => {
    const close = lastClose.get(symbol);
    let n = 0;
    let e = 0;
    const add = (ev) => {
      if (ev) {
        n += ev.n;
        e += ev.e;
      }
    };
    for (const L of rankData.shadow.get(symbol) ?? []) add(ladderEvidence(L, day, close, taxRate));
    for (const c of closed) if (c.symbol === symbol) add(ladderEvidence({ openDate: c.openDate, closeDate: c.closeDate, net: c.net, legs: c.legs }, day, close, taxRate));
    return { raw: (n + rankData.k * poolMu(day)) / (e + rankData.k), e };
  };
  const classifierAt = ({ symbol, decision }) => {
    const s = series.get(symbol);
    return s.classifier ? s.classifier[decision] : classifierRaw(s.bars.slice(0, decision + 1).map((b) => b.close));
  };
  const onBuy = (lad, s, i) => {
    lad.lastBuyIndex = i;
    lad.bestPeakHigh = null;
    lad.trailHigh = null;
    lad.armed = false;
    lad.resistance = lad.exit.kind === "resistance" ? resistanceAt(s, i) : null;
  };
  const byDay = new Map();
  for (const [symbol, s] of series) {
    s.bars.forEach((bar, i) => {
      const k = dayKey(bar.time);
      if (k < start || (end && k > end)) return;
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push({ symbol, i });
    });
  }
  const days = [...byDay.keys()].sort();
  const ytd = fundingRank !== null ? ytdReturnFn(series, fundingRank) : null;
  if (fundingGroups !== null && fundingRank === null) throw new Error("fundingGroups needs a fundingRank");
  const groupSizes = new Map();
  if (fundingGroups !== null) for (const symbol of series.keys()) groupSizes.set(fundingGroups.get(symbol), (groupSizes.get(fundingGroups.get(symbol)) ?? 0) + 1);

  let cash = capital;
  // Deposits after the first bar: each lands at the first bar on or after its date and sizes later ladders like capital.
  const pendingTopups = [...topups].sort((a, b) => a.from.localeCompare(b.from));
  let deposited = capital;
  let topped = 0;
  let realized = 0;
  const open = new Map();
  const lastClose = new Map();
  const firstR1 = new Map();
  const closed = [];
  const blocked = { entries: 0, adds: 0 };
  const exitReasons = {};
  let heldPastTp = 0;
  let peakEquity = capital;
  let maxDrawdownPct = 0;
  let maxDeployedPct = 0;
  let deployedSum = 0;
  let deployedDays = 0;
  let maxLadderPct = 0;
  let minCash = capital;
  const equityCurve = [];

  // computeLadders counts a rung as reached when its shortfall is under one share's price (whole-share buys); the
  // tool buys fractional volumes. Its outputs are invariant under prices / S and volumes * S, and a power of two
  // keeps that bit-exact, so a tiny share price leaves only the exact invested-amount comparison.
  const PRICE_UNIT = 2 ** 64;
  const scaled = (state, legs) => ({
    ...state,
    legs,
    basePrice: state.basePrice * PRICE_UNIT,
    currentPrice: state.currentPrice * PRICE_UNIT,
    blendedAverage: state.blendedAverage * PRICE_UNIT,
    levels: state.levels.map((l) => ({
      ...l,
      blendedAverage: l.blendedAverage * PRICE_UNIT,
      exitPrice: l.exitPrice * PRICE_UNIT,
      distanceToTarget: l.distanceToTarget === null ? null : l.distanceToTarget * PRICE_UNIT,
    })),
  });
  // Invested amounts can land an ulp under the rung amount and computeLadders' epsilon is absolute, so large rung
  // amounts need a relative tolerance: the thresholds sit just under the amounts. Buys read lad.settings, and the
  // active level's exit price comes from the held average, so nothing the tool reads moves.
  const RUNG_TOLERANCE = 1e-12;
  const evaluate = (lad, asOf) => {
    const openLegs = lad.legs.map((l) => ({ ...l, volume: l.volume * PRICE_UNIT, openPrice: l.openPrice / PRICE_UNIT, currentPrice: l.currentPrice / PRICE_UNIT }));
    const input = { metadata: { asOf, equity: null, equityUndeterminable: true }, closedTrades: [], openLegs };
    const settings = { ...lad.settings, rungAmountsEur: lad.settings.rungAmountsEur.map((a) => a * (1 - RUNG_TOLERANCE)) };
    const state = computeLadders(input, EMPTY_RANKINGS, settings)[0];
    if (tpCapPts === null && fixedTpFromRung === null) return scaled(state, lad.legs);
    const base = lad.settings.rungNetTpPct;
    const capOf = (k) => (fixedTpFromRung !== null && k >= fixedTpFromRung - 1 ? base[k] : tpCapPts === null ? Infinity : base[k] + tpCapPts);
    if (!state.levels.some((l, k) => l.effectiveNetPct > capOf(k) + 1e-9)) return scaled(state, lad.legs);
    // Re-evaluating with the capped nets and no escalation keeps every exit price and sellNow inside computeLadders.
    const capped = state.levels.map((l, k) => Math.min(l.effectiveNetPct, capOf(k)));
    return scaled(computeLadders(input, EMPTY_RANKINGS, { ...settings, escalationStepPct: 0, rungNetTpPct: capped })[0], lad.legs);
  };

  let fees = 0;
  let interestNet = 0;
  let prevDay = null;
  for (const day of days) {
    if (cashRatePct > 0 && prevDay !== null) {
      const accrued = Math.max(0, cash) * (cashRatePct / 100) * ((Date.parse(day) - Date.parse(prevDay)) / 86400000 / 365) * (1 - taxRate);
      cash += accrued;
      interestNet += accrued;
    }
    prevDay = day;
    while (pendingTopups.length > 0 && pendingTopups[0].from <= day) {
      const { amount } = pendingTopups.shift();
      cash += amount;
      deposited += amount;
      topped += amount;
    }
    const todays = byDay.get(day).sort((a, b) => a.symbol.localeCompare(b.symbol));
    const asOf = new Date(`${day}T00:00:00Z`);
    const states = [];
    const closedToday = new Set();

    for (const { symbol, i } of todays) {
      const s = series.get(symbol);
      const bar = s.bars[i];
      const price = bar.close;
      lastClose.set(symbol, price);
      const lad = open.get(symbol);
      if (!lad) continue;
      for (const leg of lad.legs) leg.currentPrice = price;
      lad.indexToday = i;
      const state = evaluate(lad, asOf);
      const active = state.levels[state.activeRung - 1];
      const stopSale = lad.stopPx != null && bar.low <= lad.stopPx ? { reason: "sl-be", price: Math.min(bar.open, lad.stopPx) } : null;
      const sale = stopSale ?? (lad.lowerLowPending ? { reason: "lower-low", price: bar.open } : exitFill(lad.exit, lad, s, i, bar, active));
      if (active.reached && !sale) heldPastTp += 1;
      if (sale) {
        exitReasons[sale.reason] = (exitReasons[sale.reason] ?? 0) + 1;
        for (const leg of lad.legs) leg.currentPrice = sale.price;
        const sold = evaluate(lad, asOf);
        // The tax falls on each winning rung's gain; a losing rung's loss does not reduce it.
        const saleFee = feeRate * lad.legs.reduce((a, l) => a + sale.price * l.volume, 0);
        fees += saleFee;
        const net = (taxOnGains ? lad.legs.reduce((a, l) => a + (sale.price - l.openPrice) * l.volume, 0) - taxRate * lad.legs.reduce((a, l) => a + Math.max(0, (sale.price - l.openPrice) * l.volume), 0) : sold.sellNow.net) - saleFee;
        cash += sold.invested + net;
        realized += net;
        closed.push({
          symbol,
          openDate: lad.openDate,
          closeDate: day,
          rung: state.activeRung,
          invested: sold.invested,
          net,
          price: sale.price,
          days: state.ageDays,
          reason: sale.reason,
          ...(collectLegs && { legs: legSpecs(lad) }),
        });
        open.delete(symbol);
        closedToday.add(symbol);
      } else {
        if (swingExit !== null && newerLowerLow(lad, s, i)) lad.lowerLowPending = true;
        if (lad.exit.kind === "tp-be" && !lad.beDone && !lad.beOff) {
          const avg = active.blendedAverage;
          if (price < lad.legs[lad.legs.length - 1].openPrice) lad.beOff = true;
          else if (price > avg + (active.exitPrice - avg) / 2) {
            const k = state.activeRung - 1;
            const nets = lad.settings.rungNetTpPct.slice();
            nets[k] = FIB_NET_TPS.find((f) => f > nets[k]) ?? nets[k];
            lad.settings.rungNetTpPct = nets;
            lad.stopPx = avg;
            lad.beDone = true;
          }
        }
        states.push({ symbol, lad, state, bar, day });
      }
    }

    const buyRung = ({ lad, state, bar, day: d }) => {
      const next = state.activeRung;
      if (next >= lad.settings.rungAmountsEur.length) return;
      let trigPx;
      if (lad.levels) {
        trigPx = lad.levels[next];
        if (!(trigPx > 0)) return;
      } else {
        const trigPct = state.effectiveTriggers[next];
        if (trigPct == null) return;
        trigPx = state.basePrice * (1 + trigPct / 100);
      }
      if (bar.low > trigPx) return;
      if (noRungs && lad.entryTrendOk === false) return;
      if (gatedRungs && okAt(lad.symbol, lad.indexToday - 1) === false) return;
      if (rungConfirm === "score" && (!series.get(lad.symbol).entry[lad.indexToday] || bar.close > trigPx)) return;
      const amount = lad.settings.rungAmountsEur[next];
      if (amount > cash + 1e-9) {
        blocked.adds += 1;
        return;
      }
      cash -= amount;
      cash -= amount * feeRate;
      fees += amount * feeRate;
      lad.legs.push(leg(lad.symbol, lad.legs.length, amount, rungConfirm === "score" ? bar.close : Math.min(bar.open, trigPx), d));
      onBuy(lad, series.get(lad.symbol), lad.indexToday);
    };
    if (ytd === null) for (const r of states) buyRung(r);

    const candidates = [];
    const claimed = new Set();
    const taken = (symbol) => open.has(symbol) || claimed.has(symbol);
    const fund = ({ symbol, i, price, decision, rise, ctx }) => {
      const { ladder, maxOpen, triggersPct, escalationStepPct } = ctx;
      const sizing = sizingBySymbol?.get(symbol) ?? ctx.sizing;
      if (maxOpen !== null && (ctxs.length === 1 ? open.size : [...open.values()].filter((l) => l.ctx === ctx).length) >= maxOpen) {
        blocked.entries += 1;
        return;
      }
      let ladderTriggers = triggersPct;
      if (triggersPct?.atr) {
        const atr = series.get(symbol).atr?.[i];
        ladderTriggers = atr == null || !(atr > 0) ? null : triggersPct.atr.map((m) => Math.max(-m * (atr / price) * 100, -99));
      }
      const settings = ladderSettings(sizing, fixedBasis ? capital : deposited + realized, escalationStepPct, ladderTriggers);
      const amount = settings.rungAmountsEur[0];
      if (amount > cash + 1e-9 || (reservePct > 0 && cash - amount < (reservePct / 100) * (deposited + realized) - 1e-9)) {
        blocked.entries += 1;
        return;
      }
      cash -= amount;
      cash -= amount * feeRate;
      fees += amount * feeRate;
      let levels = null;
      if (ladder !== null && rise) {
        const r = rise.high / rise.low - 1;
        settings.rungNetTpPct = [50 * r, 30 * r, 20 * r].slice(0, LADDER_RUNGS[ladder]);
        levels = ladderLevels(ladder, rise);
      }
      const s = series.get(symbol);
      if (!firstR1.has(symbol)) firstR1.set(symbol, { amount, price, day });
      const lad = { symbol, ctx, exit: ctx.exit, settings, openDate: day, legs: [leg(symbol, 0, amount, price, day)], entryTrendOk: trendMode === null ? null : okAt(symbol, decision), rise: rise ?? null, levels };
      if (swingExit !== null) {
        lad.lowerLowAtDecision = readingsOf(s)[decision]?.lowerLowTime ?? null;
        lad.lowerLowPending = newerLowerLow(lad, s, i);
      }
      onBuy(lad, s, i);
      open.set(symbol, lad);
    };
    // Without rank each candidate is funded as found, so a second bar of the same symbol and day
    // sees the open ladder; with rank or a seed, claimed stands in for that, so the second bar is skipped
    // even when the first one's funding is blocked.
    // New R1s only, and only for instruments at or above the topPct percentile of the funding rank among the day's bars; rungs of open ladders are not gated.
    let topCut = null;
    if (topPct !== null) {
      const vals = todays.map(({ symbol, i }) => ytd(symbol, i)).filter(Number.isFinite).sort((a, b) => a - b);
      topCut = vals.length ? vals[Math.ceil((topPct / 100) * (vals.length - 1))] : Infinity;
    }
    // bottomPct keeps new R1s to the weakest share of the day's finite rank values, ties at the cut included; an instrument without a rank value passes.
    let bottomCut = null;
    if (bottomPct !== null) {
      const vals = todays.map(({ symbol, i }) => ytd(symbol, i)).filter(Number.isFinite).sort((a, b) => a - b);
      if (vals.length) bottomCut = vals[Math.ceil((bottomPct / 100) * vals.length) - 1];
    }
    const winner = winnerAt === null ? null : winnerAt(day);
    const ordered = ctxs.length === 1 ? ctxs : [...ctxs.filter((c) => c.name === winner), ...ctxs.filter((c) => c.name !== winner)];
    for (const ctx of ordered) for (const { symbol, i } of todays) {
      const { ladder, entryKind, entersOn, nextOpen, pending, swingPending, minHistory } = ctx;
      const canPlace = (winnerAt === null || ctx.name === winner) && (entriesEnd === null || day <= entriesEnd);
      const s = series.get(symbol);
      let price;
      let rise;
      let decision = i;
      if (ladder !== null && LIMIT_LADDERS.includes(ladder)) {
        const order = swingPending.get(symbol);
        if (order && i > order.expiresIndex) swingPending.delete(symbol);
        const live = swingPending.get(symbol);
        if (canPlace && !taken(symbol) && entersOn(s, i) && (minHistory === null || i + 1 >= minHistory)) {
          const found = ctx.signals(s)[i].rise;
          swingPending.set(symbol, { limit: ladderEntryLimit(ladder, found), expiresIndex: i + SWING_LIMIT_LIFE_BARS, signalIndex: i, rise: found });
        }
        if (!live || taken(symbol) || closedToday.has(symbol) || s.bars[i].low > live.limit) continue;
        swingPending.delete(symbol);
        price = Math.min(s.bars[i].open, live.limit);
        decision = live.signalIndex;
        rise = live.rise;
      } else if (entryKind === "macd-limit") {
        const order = pending.get(symbol);
        if (order && i > order.expiresIndex) pending.delete(symbol);
        const live = pending.get(symbol);
        if (canPlace && !taken(symbol) && entersOn(s, i) && (minHistory === null || i + 1 >= minHistory)) pending.set(symbol, { limit: s.bars[i].open, expiresIndex: i + LIMIT_LIFE_BARS, signalIndex: i });
        if (!live || taken(symbol) || closedToday.has(symbol) || s.bars[i].low > live.limit) continue;
        pending.delete(symbol);
        price = Math.min(s.bars[i].open, live.limit);
        decision = live.signalIndex;
      } else if (entryKind !== "monthly" && nextOpen) {
        // A ladder still open at the end of decision bar d stays taken on d + 1; one that closes on d + 1 is in closedToday.
        if (!canPlace || i < 1 || taken(symbol) || closedToday.has(symbol)) continue;
        decision = i - 1;
        if (dayKey(s.bars[decision].time) < start || !entersOn(s, decision)) continue;
        price = s.bars[i].open;
        if (SWING_ENTRY_KINDS.includes(entryKind)) rise = ctx.signals(s)[decision].rise;
      } else {
        if (!canPlace || taken(symbol) || !entersOn(s, i)) continue;
        if (closedToday.has(symbol)) continue;
        price = entryKind === "monthly" ? s.bars[i].open : s.bars[i].close;
        if (entryKind === "monthly") decision = i - 1;
      }
      if (minHistory !== null && decision + 1 < minHistory) continue;
      let riseValue = null;
      if (riseGate !== null) {
        const st = riseStatsOf(s)[decision];
        riseValue = st && st.n >= RISE_MIN_SWINGS ? st[riseGate === "median" ? "median" : riseGate] : null;
        if (riseValue === null || riseValue < riseThreshold) {
          riseGated += 1;
          continue;
        }
      }
      if (topCut !== null && !(ytd(symbol, i) >= topCut)) {
        blocked.topRank = (blocked.topRank ?? 0) + 1;
        continue;
      }
      if (bottomCut !== null && !(ytd(symbol, i) <= bottomCut)) {
        blocked.bottomRank = (blocked.bottomRank ?? 0) + 1;
        continue;
      }
      const candidate = { symbol, i, price, decision, rise, riseValue, ctx };
      if (!rank && !rng && priority === null && !queued && rankMode === null && ytd === null) {
        fund(candidate);
        continue;
      }
      claimed.add(symbol);
      candidates.push(candidate);
    }

    if (ytd !== null) {
      // One list for rung buys and new R1s, best year-to-date instrument first; a rung goes before an R1 of the same instrument.
      const items = [
        ...states.map((r) => ({ symbol: r.lad.symbol, kind: 0, rank: ytd(r.lad.symbol, r.lad.indexToday), run: () => buyRung(r) })),
        ...candidates.map((c) => ({ symbol: c.symbol, kind: 1, rank: ytd(c.symbol, c.i), run: () => fund(c) })),
      ];
      items.sort((x, y) => y.rank - x.rank || x.symbol.localeCompare(y.symbol) || x.kind - y.kind);
      if (fundingGroups !== null) {
        // Each group keeps its own YTD order; groups interleave in proportion to their size in the universe.
        const seen = new Map();
        for (const it of items) {
          const g = fundingGroups.get(it.symbol);
          const k = seen.get(g) ?? 0;
          seen.set(g, k + 1);
          it.key = (k + 1) / groupSizes.get(g);
        }
        items.sort((x, y) => x.key - y.key);
      }
      for (const item of items) item.run();
    }
    if (rng) {
      for (let k = candidates.length - 1; k > 0; k--) {
        const j = Math.floor(rng() * (k + 1));
        [candidates[k], candidates[j]] = [candidates[j], candidates[k]];
      }
      for (const c of candidates) fund(c);
    }
    if (ytd === null && (priority !== null || riseGate !== null || rankMode !== null)) {
      const keyed = candidates.map((c) => (rankMode !== null ? { c, ...rankOf(c, day) } : { c, raw: riseGate !== null ? c.riseValue : classifierAt(c), e: 0 }));
      keyed.sort((a, b) => b.raw - a.raw || b.e - a.e || a.c.symbol.localeCompare(b.c.symbol));
      if (queued) {
        const before = open.size;
        let k = 0;
        for (; k < keyed.length && open.size === before; k++) fund(keyed[k].c);
        postponed += keyed.length - k;
      } else {
        for (const { c } of keyed) fund(c);
      }
    }
    if (rank) {
      const key = (c) => {
        const ok = okAt(c.symbol, c.decision);
        return { group: ok === true ? 0 : ok === null ? 1 : 2, strength: trendOf(c.symbol).strength[c.decision] ?? 0 };
      };
      const keyed = candidates.map((c) => ({ c, ...key(c) }));
      keyed.sort((a, b) => a.group - b.group || b.strength - a.strength || a.c.symbol.localeCompare(b.c.symbol));
      for (const { c } of keyed) fund(c);
    }

    let marketValue = 0;
    let largestCost = 0;
    for (const lad of open.values()) {
      const px = lastClose.get(lad.symbol);
      marketValue += lad.legs.reduce((s, l) => s + l.volume * px, 0);
      largestCost = Math.max(largestCost, lad.legs.reduce((s, l) => s + l.volume * l.openPrice, 0));
    }
    const equity = cash + marketValue;
    maxLadderPct = Math.max(maxLadderPct, (largestCost / equity) * 100);
    const netOfDeposits = equity - topped;
    peakEquity = Math.max(peakEquity, netOfDeposits);
    maxDrawdownPct = Math.max(maxDrawdownPct, ((peakEquity - netOfDeposits) / peakEquity) * 100);
    maxDeployedPct = Math.max(maxDeployedPct, (marketValue / equity) * 100);
    deployedSum += (marketValue / equity) * 100;
    deployedDays += 1;
    minCash = Math.min(minCash, cash);
    equityCurve.push([day, equity]);
  }

  const lastDay = days[days.length - 1];
  for (const lad of open.values()) for (const l of lad.legs) l.currentPrice = lastClose.get(lad.symbol);
  const endStates = [...open.values()].map((lad) => ({ lad, state: evaluate(lad, new Date(`${lastDay}T00:00:00Z`)) }));
  const openAtEnd = endStates.map(({ lad, state }) => ({ symbol: lad.symbol, openDate: lad.openDate, rung: state.activeRung, invested: state.invested, unrealized: state.unrealized, ...(collectLegs && { legs: legSpecs(lad) }) }));
  const reported = [minHistory, entryFill, priority, ladder, swingExit, riseGate, onePerDay, rankMode].some((v) => v !== null) || SWING_ENTRY_KINDS.includes(entryKind);
  let rungReach;
  let stuckAtEnd;
  if (reported) {
    rungReach = { STOCK: { ladders: 0, reachedR2: 0 }, ETF: { ladders: 0, reachedR2: 0 }, OTHER: { ladders: 0, reachedR2: 0 } };
    const count = (symbol, rung) => {
      const cls = series.get(symbol).assetClass;
      const slot = rungReach[cls === "STOCK" || cls === "ETF" ? cls : "OTHER"];
      slot.ladders += 1;
      if (rung >= 2) slot.reachedR2 += 1;
    };
    for (const c of closed) count(c.symbol, c.rung);
    for (const l of openAtEnd) count(l.symbol, l.rung);
    const stuck = endStates.filter(({ lad, state }) => state.levels[state.activeRung - 1].exitPrice > 1.5 * lastClose.get(lad.symbol));
    stuckAtEnd = { count: stuck.length, invested: stuck.reduce((sum, { state }) => sum + state.invested, 0) };
  }
  const unrealized = openAtEnd.reduce((s, l) => s + (l.unrealized ?? 0), 0);
  const invested = openAtEnd.reduce((s, l) => s + l.invested, 0);
  const endEquity = cash + invested + unrealized;
  // Selling every open ladder at the last close: the sale fee and the 10% tax on each winning leg's gain.
  let liquidated = 0;
  for (const lad of open.values()) {
    const px = lastClose.get(lad.symbol);
    const proceeds = lad.legs.reduce((a, l) => a + l.volume * px, 0);
    liquidated += proceeds - feeRate * proceeds - taxRate * lad.legs.reduce((a, l) => a + Math.max(0, l.volume * (px - l.openPrice)), 0);
  }
  const endEquityNet = cash + liquidated;
  const years = days.length > 1 ? (Date.parse(lastDay) - Date.parse(days[0])) / (365.25 * 86400000) : 0;
  // Benchmark: each instrument's first R1 buy, never sold, valued at the last close and taxed like a sale.
  let r1HoldNet = 0;
  let r1HoldInvested = 0;
  for (const [symbol, f] of firstR1) {
    const last = lastClose.get(symbol);
    if (last == null) continue;
    r1HoldInvested += f.amount;
    r1HoldNet += netProfitFromGross(f.amount * (last / f.price - 1), defaultSettings().taxRate);
  }
  const rungAtClose = {};
  for (const c of closed) rungAtClose[`R${c.rung}`] = (rungAtClose[`R${c.rung}`] ?? 0) + 1;

  return {
    sizing: sizing?.label ?? "multi",
    exitMode,
    entryMode,
    trendMode,
    protect,
    reservePct,
    maxOpen,
    seed,
    escalationStepPct,
    tpCapPts,
    fixedTpFromRung,
    triggersPct,
    rungConfirm,
    ...(minHistory !== null && { minHistory }),
    ...(entryFill !== null && { entryFill }),
    ...(priority !== null && { priority }),
    ...(ladder !== null && { ladder }),
    ...(swingExit !== null && { swingExit }),
    ...(riseGate !== null && { riseGate, riseGated }),
    ...(queued && { onePerDay: "yes", postponed }),
    ...(rankMode !== null && { rank: rankMode, rankK: rankData.k }),
    ...(reported && { rungReach, stuckAtEnd }),
    from: days[0],
    to: lastDay,
    capital,
    ...(topups.length > 0 && { deposited, topupTotal: topped }),
    closedCount: closed.length,
    rungAtClose,
    blocked,
    exitReasons,
    heldPastTpDays: heldPastTp,
    realizedNet: realized,
    r1HoldNet,
    r1HoldInvested,
    openAtEndCount: openAtEnd.length,
    openInvested: invested,
    openUnrealized: unrealized,
    endEquity,
    returnPct: ((endEquity - capital) / capital) * 100,
    returnNetPct: ((endEquityNet - capital) / capital) * 100,
    fees,
    interestNet,
    realizedCagrPct: years > 0 ? (Math.pow((capital + realized) / capital, 1 / years) - 1) * 100 : null,
    maxDrawdownPct,
    maxDeployedPct,
    avgDeployedPct: deployedDays > 0 ? deployedSum / deployedDays : 0,
    maxLadderCostPct: maxLadderPct,
    minCash,
    closed,
    openAtEnd,
    equityCurve,
  };
}

/** Returns { reason, price } when the ladder sells on bar i, else null. */
function exitFill(exit, lad, s, i, bar, active) {
  const formulaTp = active.exitPrice;
  const close = bar.close;
  const limit = (target, reason) => (bar.high >= target ? { reason, price: Math.max(bar.open, target) } : null);
  const atClose = (reason) => ({ reason, price: close });

  if (exit.kind === "hold") return null;
  if (exit.kind === "tp" || exit.kind === "tp-be") return limit(formulaTp, "tp");
  if (exit.kind === "resistance") return limit(Math.max(formulaTp, lad.resistance ?? -Infinity), "resistance");
  if (exit.kind === "atr") {
    if (lad.trailHigh == null && !active.reached) return null;
    lad.trailHigh = Math.max(lad.trailHigh ?? -Infinity, close);
    const atr = s.atr?.[i];
    const stop = Math.max(formulaTp, atr == null ? -Infinity : lad.trailHigh - exit.k * atr);
    return close < stop ? atClose("atr") : null;
  }
  if (exit.kind === "atr-only") {
    lad.trailHigh = Math.max(lad.trailHigh ?? -Infinity, close);
    const atr = s.atr?.[i];
    return atr != null && close < lad.trailHigh - exit.k * atr ? atClose("atr-only") : null;
  }
  if (exit.kind === "atr-arm") {
    const armPx = active.blendedAverage * (1 + exit.armNetPct / 100 / 0.9);
    if (lad.trailHigh == null && close < armPx) return null;
    lad.trailHigh = Math.max(lad.trailHigh ?? -Infinity, close);
    const atr = s.atr?.[i];
    const stop = Math.max(armPx, atr == null ? -Infinity : lad.trailHigh - exit.k * atr);
    return close < stop ? atClose("atr-arm") : null;
  }
  if (exit.kind === "atr-band" || exit.kind === "atr-rung") {
    if (lad.trailHigh == null && !active.reached) return null;
    lad.trailHigh = Math.max(lad.trailHigh ?? -Infinity, close);
    const atr = s.atr?.[i];
    let dist = null;
    if (atr != null && exit.kind === "atr-band") dist = Math.min(Math.max(exit.k * atr, (exit.minPct / 100) * close), (exit.maxPct / 100) * close);
    if (atr != null && exit.kind === "atr-rung") dist = (active.rung >= 2 ? exit.k2 : exit.k1) * atr;
    const stop = Math.max(formulaTp, dist == null ? -Infinity : lad.trailHigh - dist);
    return close < stop ? atClose(exit.kind) : null;
  }
  if (exit.kind === "psar") {
    if (!lad.armed && !active.reached) return null;
    lad.armed = true;
    return close < formulaTp || s.psarAbove?.[i] === true ? atClose("psar") : null;
  }
  if (exit.kind === "tp-candle") return active.reached && s.bearish?.[i] != null ? atClose("tp-candle") : null;
  const event = s.exit?.[i] === true;
  if (exit.kind === "tp-macd") return active.reached && event ? atClose("tp-macd") : null;

  const peak = s.exitPeak?.[i] ?? -1;
  if (event) {
    if (peak >= lad.lastBuyIndex) lad.bestPeakHigh = Math.max(lad.bestPeakHigh ?? -Infinity, s.bars[peak].high);
    return null;
  }
  return lad.bestPeakHigh != null ? limit(Math.max(formulaTp, lad.bestPeakHigh), "tp-peak") : null;
}

const JUMP = 2.5;
const REVERT = 1.5;
const outside = (r, band) => r > band || r < 1 / band;

/**
 * Drops one-to-three-bar spikes that revert to the prior close and
 * back-adjusts persistent jumps (unadjusted splits) by open / previous close.
 */
export function cleanBars(bars) {
  const kept = [];
  const adjustments = [];
  for (let i = 0; i < bars.length; i++) {
    const prev = kept[kept.length - 1];
    if (prev && outside(bars[i].close / prev.close, JUMP)) {
      const back = [1, 2, 3].map((d) => bars[i + d]).findIndex((b) => b && !outside(b.close / prev.close, REVERT));
      if (back >= 0) {
        adjustments.push({ date: dayKey(bars[i].time), kind: "spike", bars: back + 1 });
        i += back;
        continue;
      }
    }
    kept.push({ ...bars[i] });
  }
  const raw = kept.map((b) => ({ open: b.open, close: b.close }));
  let factor = 1;
  for (let i = kept.length - 1; i > 0; i--) {
    const r = raw[i].close / raw[i - 1].close;
    if (outside(r, JUMP)) {
      const gap = raw[i].open / raw[i - 1].close;
      const f = raw[i].open > 0 && outside(gap, JUMP) ? gap : r;
      factor *= f;
      adjustments.push({ date: dayKey(kept[i].time), kind: "split", factor: f });
    }
    if (factor !== 1) {
      const a = kept[i - 1];
      a.open *= factor;
      a.high *= factor;
      a.low *= factor;
      a.close *= factor;
    }
  }
  return { bars: kept, adjustments: adjustments.sort((x, y) => x.date.localeCompare(y.date)) };
}

function resistanceAt(s, i) {
  if (s.resistance) return s.resistance[i] ?? null;
  const slice = s.bars.slice(Math.max(0, i - SCAN_BAR_CAP + 1), i + 1);
  const { high, windowStart } = computeRange(slice, slice[slice.length - 1].close);
  return selectDistanceTarget(slice, s.pointSize ?? 0.01, high, windowStart).target;
}

export function atrSeries(bars, period = 14) {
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
    } else {
      atr = (atr * (period - 1) + tr) / period;
    }
    out[i] = atr;
  }
  return out;
}

/** psarAbove[i]: Parabolic SAR sits above price (downtrend) after bar i. */
export function psarSeries(bars, step = 0.02, maxAf = 0.2) {
  const above = new Array(bars.length).fill(false);
  if (bars.length < 2) return above;
  let up = bars[1].close >= bars[0].close;
  let sar = up ? bars[0].low : bars[0].high;
  let ep = up ? bars[0].high : bars[0].low;
  let af = step;
  above[0] = !up;
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i];
    sar += af * (ep - sar);
    if (up) {
      sar = Math.min(sar, bars[i - 1].low, bars[Math.max(0, i - 2)].low);
      if (b.low < sar) {
        up = false;
        sar = ep;
        ep = b.low;
        af = step;
      } else if (b.high > ep) {
        ep = b.high;
        af = Math.min(af + step, maxAf);
      }
    } else {
      sar = Math.max(sar, bars[i - 1].high, bars[Math.max(0, i - 2)].high);
      if (b.high > sar) {
        up = true;
        sar = ep;
        ep = b.high;
        af = step;
      } else if (b.low < ep) {
        ep = b.low;
        af = Math.min(af + step, maxAf);
      }
    }
    above[i] = !up;
  }
  return above;
}

function leg(symbol, n, amount, price, day) {
  return {
    ticker: symbol,
    name: symbol,
    category: "ETF",
    direction: "long",
    positionId: String(n + 1),
    volume: amount / price,
    openPrice: price,
    currentPrice: price,
    openAt: new Date(`${day}T00:00:00Z`),
  };
}

export const TRIGGER_NAMES = ["fvg", "ob", "macd"];
const TRIGGER_OVERRIDES = { fvg: "fvgD1", ob: "obD1", macd: "macd" };

export function screenSignals(bars, pointSize, fromIndex = 0, dropTriggers = []) {
  // A dropped trigger never fires, so its score point and the distance points only it unlocked disappear.
  const signalOverrides = Object.fromEntries(dropTriggers.map((t) => [TRIGGER_OVERRIDES[t], { ok: false, insufficient: false }]));
  const entry = new Array(bars.length).fill(false);
  const exit = new Array(bars.length).fill(false);
  const exitPeak = new Array(bars.length).fill(-1);
  const macd = new Array(bars.length).fill(false);
  const score = new Array(bars.length).fill(0);
  const scoreCandle = new Array(bars.length).fill(0);
  for (let i = fromIndex; i < bars.length; i++) {
    const sliceStart = Math.max(0, i - SCAN_BAR_CAP + 1);
    const slice = bars.slice(sliceStart, i + 1);
    const sc = scoreInstrument({ enabled: true, seriesByTimeframe: { h1: [], d1: slice }, pointSize, candleTrigger: true, signalOverrides });
    // Distance points only count when a trigger fired, so the score without the candle trigger
    // is recoverable from this one call.
    const hasCandle = sc.reasons.some((r) => r.source === SOURCE_CANDLE);
    const otherTrigger = sc.reasons.some((r) => r.points && [SOURCE_FVG_D1, SOURCE_OB_D1, SOURCE_MACD].includes(r.source));
    scoreCandle[i] = sc.status === "screened" ? sc.score : 0;
    score[i] = sc.status !== "screened" ? 0 : !hasCandle ? sc.score : otherTrigger ? sc.score - 1 : 0;
    entry[i] = score[i] >= 2;
    macd[i] = sc.reasons.some((r) => r.source === SOURCE_MACD);
    exit[i] = sc.status === "screened" && sc.macdExit === true;
    if (exit[i]) {
      const local = peakBarIndex(macdArrays(slice).histogram, slice.length - 2);
      exitPeak[i] = local < 0 ? -1 : sliceStart + local;
    }
  }
  return { entry, exit, exitPeak, macd, score, scoreCandle };
}

// Mirrors macdPositivePeakInHistogram's two candidate windows around the last
// completed bar k, returning the middle (peak) bar instead of a boolean.
function peakBarIndex(h, k) {
  for (const mid of [k - 1, k]) {
    const v = [h[mid - 1], h[mid], h[mid + 1]];
    if (v.some((x) => x === undefined || Number.isNaN(x))) continue;
    if (isMacdPositivePeak(v[0], v[1], v[2])) return mid;
  }
  return -1;
}

export function readCatalog() {
  const lines = fs.readFileSync(path.join(ROOT, "data", "symbols.csv"), "utf8").trim().split("\n");
  const header = lines[0].split(",");
  const col = (name) => header.indexOf(name);
  const out = new Map();
  for (const line of lines.slice(1)) {
    const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, "").replace(/^"|"$/g, ""));
    out.set(cells[col("ticker")], {
      pointSize: Number(cells[col("point_size")]) || 0.01,
      enabled: cells[col("enabled")] === "true",
      instrumentType: cells[col("instrument_type")],
      name: cells[col("name")],
      assetClass: cells[col("asset_class")],
      currency: cells[col("quote_currency")],
    });
  }
  return out;
}

export function readWatchlist() {
  const dir = path.join(ROOT, "data", "broker-reports");
  return ["ETFs.txt", "STCs.txt"].flatMap((f) =>
    fs.readFileSync(path.join(dir, f), "utf8").split("\n").map((l) => l.split(",")[0].trim()).filter(Boolean),
  );
}

const CELL = /("([^"]|"")*"|[^,]*)(,|$)/g;
const cellsOf = (line) => line.match(CELL).map((c) => c.replace(/,$/, "").replace(/^"|"$/g, ""));

export function readSymbolList(file) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    throw new Error(`--symbols: cannot read ${file}: ${err.message}`);
  }
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  const col = lines.length ? cellsOf(lines[0]).map((c) => c.trim()).indexOf("symbol") : -1;
  if (col < 0) throw new Error(`--symbols: ${file} has no "symbol" header column`);
  const symbols = [...new Set(lines.slice(1).map((l) => (cellsOf(l)[col] ?? "").trim()).filter(Boolean))];
  if (!symbols.length) throw new Error(`--symbols: ${file} lists no symbols`);
  return symbols;
}

const NUMBER = /^\d+(?:\.\d+)?$/;

function parseMaxOpen(spec) {
  if (spec === "none") return null;
  if (/^\d+$/.test(spec) && Number(spec) > 0) return Number(spec);
  throw new Error(`"${spec}" is not a positive integer or none`);
}

function parseSeed(spec) {
  if (/^\d+$/.test(spec) && Number(spec) < 2 ** 32) return Number(spec);
  throw new Error(`"${spec}" is not an integer in [0, 2^32)`);
}

function parseNonNegative(spec) {
  if (NUMBER.test(spec)) return Number(spec);
  throw new Error(`"${spec}" is not a number >= 0`);
}

function parseTpCap(spec) {
  return spec === "none" ? null : parseNonNegative(spec);
}

function parseTriggers(spec) {
  const atrForm = /^atr:(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)*)$/.exec(spec);
  if (atrForm) {
    const mult = atrForm[1].split("/").map(Number);
    if (!mult.every((m, k) => m > 0 && (k === 0 || m > mult[k - 1]))) throw new Error(`"${spec}" is not a strictly increasing list of ATR multiples`);
    return { atr: mult };
  }
  const values = spec.split("/").map((t) => (/^-?\d+(?:\.\d+)?$/.test(t) ? Number(t) : NaN));
  if (!values.every((t, k) => t > -100 && t < 0 && (k === 0 || t < values[k - 1]))) {
    throw new Error(`"${spec}" is not a strictly decreasing list of values in (-100, 0) joined by /`);
  }
  return values;
}

function parseMinHistory(spec) {
  if (spec === "none") return null;
  if (/^\d+$/.test(spec) && Number(spec) >= 1) return Number(spec);
  throw new Error(`"${spec}" is not an integer >= 1 or none`);
}

const parseChoice = (values) => (spec) => {
  if (spec === "none") return null;
  if (values.includes(spec)) return spec;
  throw new Error(`"${spec}" is not none or ${values.join("|")}`);
};

export function parseArgs(argv) {
  const opts = { db: path.join(ROOT, "data", "market.db"), universe: "watchlist", capital: 10000, start: "2023-12-01", end: null, sizing: DEFAULT_SIZINGS, exit: ["tp"], entry: ["score"], trend: [null], protect: [[]], reserve: [0], maxOpen: [null], seed: [null], escStep: [null], tpCap: [null], triggers: [null], rungConfirm: [null], fixedTpFrom: [null], minHistory: [null], entryFill: [null], priority: [null], ladder: [null], swingExit: [null], riseGate: [null], onePerDay: [null], rank: [null], rankFrom: "2015-01-01", dropTriggers: [], symbols: null, symbolsPath: null, json: false };
  let universeGiven = false;
  let trendGiven = false;
  let protectGiven = false;
  const listOf = (option, raw, parse) => {
    try {
      return (raw ?? "").split(",").map(parse);
    } catch (err) {
      throw new Error(`${option}: ${err.message}`);
    }
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === "--db") opts.db = next();
    else if (a === "--universe") {
      opts.universe = next();
      universeGiven = true;
    } else if (a === "--symbols") opts.symbolsPath = next();
    else if (a === "--capital") opts.capital = Number(next());
    else if (a === "--start") opts.start = next();
    else if (a === "--end") opts.end = next();
    else if (a === "--sizing") opts.sizing = next().split(",");
    else if (a === "--exit") opts.exit = next().split(",");
    else if (a === "--entry") opts.entry = next().split(",");
    else if (a === "--trend") {
      opts.trend = listOf("--trend", next(), parseTrend);
      trendGiven = true;
    } else if (a === "--protect") {
      opts.protect = listOf("--protect", next(), parseProtect);
      protectGiven = true;
    } else if (a === "--reserve") opts.reserve = listOf("--reserve", next(), parseReserve);
    else if (a === "--max-open") opts.maxOpen = listOf("--max-open", next(), parseMaxOpen);
    else if (a === "--seed") opts.seed = listOf("--seed", next(), parseSeed);
    else if (a === "--esc-step") opts.escStep = listOf("--esc-step", next(), parseNonNegative);
    else if (a === "--tp-cap") opts.tpCap = listOf("--tp-cap", next(), parseTpCap);
    else if (a === "--triggers") opts.triggers = listOf("--triggers", next(), parseTriggers);
    else if (a === "--rung-confirm") opts.rungConfirm = listOf("--rung-confirm", next(), parseRungConfirm);
    else if (a === "--fixed-tp-from") opts.fixedTpFrom = listOf("--fixed-tp-from", next(), parseFixedTpFrom);
    else if (a === "--min-history") opts.minHistory = listOf("--min-history", next(), parseMinHistory);
    else if (a === "--entry-fill") opts.entryFill = listOf("--entry-fill", next(), parseChoice(["next-open"]));
    else if (a === "--priority") opts.priority = listOf("--priority", next(), parseChoice(["classifier"]));
    else if (a === "--ladder") opts.ladder = listOf("--ladder", next(), parseChoice(LADDER_MODES));
    else if (a === "--swing-exit") opts.swingExit = listOf("--swing-exit", next(), parseChoice(["lower-low"]));
    else if (a === "--rise-gate") opts.riseGate = listOf("--rise-gate", next(), parseChoice(["p33", "median", "p90"]));
    else if (a === "--rank") opts.rank = listOf("--rank", next(), parseChoice(["shadow"]));
    else if (a === "--rank-from") opts.rankFrom = next();
    else if (a === "--one-per-day") opts.onePerDay = listOf("--one-per-day", next(), parseChoice(["yes"]));
    else if (a === "--drop-trigger") {
      opts.dropTriggers = listOf("--drop-trigger", next(), (t) => {
        if (!TRIGGER_NAMES.includes(t)) throw new Error(`unknown trigger "${t}" (use ${TRIGGER_NAMES.join(", ")})`);
        return t;
      });
    } else if (a === "--json") opts.json = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  if (!["watchlist", "catalog"].includes(opts.universe)) throw new Error("--universe must be watchlist or catalog");
  if (!(opts.capital > 0)) throw new Error("--capital must be positive");
  if (trendGiven !== protectGiven) throw new Error("--trend and --protect must be given together");
  opts.exit.forEach(parseExit);
  for (const spec of opts.entry) {
    try {
      parseEntry(spec);
    } catch (err) {
      throw new Error(`--entry: ${err.message}`);
    }
  }
  if (opts.symbolsPath !== null) {
    if (universeGiven) throw new Error("--symbols cannot be combined with --universe");
    opts.symbols = readSymbolList(opts.symbolsPath);
  }
  if (opts.seed.some((x) => x !== null) && opts.protect.some((p) => p.includes("rank"))) {
    throw new Error("--seed cannot be combined with --protect rank");
  }
  if (opts.triggers.some((t) => t !== null)) {
    for (const spec of opts.sizing) {
      const sizing = parseSizing(spec);
      const rungs = sizing.kind === "static" ? staticSettings().rungAmountsEur.length : sizing.pcts.length;
      const bad = opts.triggers.find((t) => t !== null && (t.atr ?? t).length !== rungs - 1);
      if (bad) throw new Error(`--triggers ${(bad.atr ?? bad).join("/")} needs ${rungs - 1} value(s) for sizing "${spec}"`);
    }
  }
  if (opts.entryFill.some((x) => x !== null) && opts.entry.some((e) => ["monthly", "macd-limit"].includes(parseEntry(e).kind))) {
    throw new Error("--entry-fill next-open cannot be combined with the monthly or macd-limit entry");
  }
  if (opts.priority.some((x) => x !== null) && (opts.seed.some((x) => x !== null) || opts.protect.some((p) => p.includes("rank")))) {
    throw new Error("--priority cannot be combined with --seed or --protect rank");
  }
  if (opts.ladder.some((x) => x !== null)) {
    const swingOnly = opts.entry.every((e) => SWING_ENTRY_KINDS.includes(parseEntry(e).kind));
    const threeRungPct = opts.sizing.every((spec) => {
      const sizing = parseSizing(spec);
      return sizing.kind === "pct" && opts.ladder.every((l) => l === null || sizing.pcts.length === LADDER_RUNGS[l]) && !sizing.netTps;
    });
    if (!swingOnly || !threeRungPct || opts.triggers.some((t) => t !== null) || opts.rungConfirm.some((x) => x !== null)) {
      throw new Error("--ladder scaled needs every --entry to be a swing mode, every --sizing a pct list with the mode's rung count (three, two for scaled-low) without @ net TPs, and neither --triggers nor --rung-confirm");
    }
  }
  return opts;
}

function fmt(n, d = 0) {
  return n == null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function loadSeries(db, symbols, start, catalog, { swing = false, dropTriggers = [] } = {}) {
  const query = db.prepare("select ts as time, open, high, low, close from bars where timeframe = 'd1' and symbol = ? order by ts");
  const series = new Map();
  const missing = [];
  const adjusted = {};
  for (const symbol of [...new Set(symbols)]) {
    const cleaned = cleanBars(query.all(symbol).map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close })));
    const bars = cleaned.bars;
    if (cleaned.adjustments.some((a) => a.date >= start)) adjusted[symbol] = cleaned.adjustments.filter((a) => a.date >= start);
    if (!bars.length) {
      missing.push(symbol);
      continue;
    }
    const fromIndex = bars.findIndex((b) => dayKey(b.time) >= start);
    if (fromIndex < 0) {
      missing.push(symbol);
      continue;
    }
    const pointSize = catalog.get(symbol)?.pointSize ?? 0.01;
    const scales = splitScales(bars, cleaned.adjustments);
    series.set(symbol, {
      bars,
      pointSize,
      ...(scales && { splitScales: scales }),
      assetClass: catalog.get(symbol)?.assetClass ?? null,
      ...(swing && { swing: swingReadings(bars, pointSize, scales) }),
      atr: atrSeries(bars),
      psarAbove: psarSeries(bars),
      ...detectCandlePatterns(bars),
      ...screenSignals(bars, pointSize, fromIndex, dropTriggers),
    });
  }
  return { series, missing, adjusted };
}

export function renderTable(results) {
  // The new option keys are absent, not null, on runs that leave them unset.
  const set = (v) => v != null;
  const tuningTokens = (r) =>
    [
      set(r.maxOpen) && `max${r.maxOpen}`,
      set(r.seed) && `seed${r.seed}`,
      set(r.escalationStepPct) && `esc${r.escalationStepPct}`,
      set(r.tpCapPts) && `cap+${r.tpCapPts}`,
      set(r.triggersPct) && `trg${r.triggersPct.atr ? `atr${r.triggersPct.atr.join("/")}` : r.triggersPct.join("/")}`,
      set(r.rungConfirm) && `rc-${r.rungConfirm}`,
      set(r.fixedTpFromRung) && `tpfix-R${r.fixedTpFromRung}`,
      set(r.minHistory) && `min${r.minHistory}`,
      set(r.entryFill) && "fill-next",
      set(r.priority) && "prio-cls",
      set(r.ladder) && "scaled",
      set(r.swingExit) && "ll-exit",
      set(r.riseGate) && `rise-${r.riseGate}`,
      set(r.onePerDay) && "1/day",
      set(r.rank) && `rank-${r.rank}`,
    ].filter(Boolean);
  const showTuning = results.some((r) => tuningTokens(r).length > 0);
  const tuningCell = (r) => (tuningTokens(r).length ? tuningTokens(r).join(" ") : "-");
  const showProtect = results.some((r) => r.trendMode !== null || r.protect.length > 0 || r.reservePct !== 0);
  const rows = [
    ["Entry", "Exit", "Sizing", "Closed", "R1/R2/R3/R4", "Blocked E/A", "Realized net", "CAGR real.", "Open", "Open unreal.", "End equity", "R1 hold net", "Return", "Max DD", "Max deployed", "Max ladder", ...(showProtect ? ["Protect"] : []), ...(showTuning ? ["Tuning"] : [])],
    ...results.map((r) => [
      r.entryMode,
      r.exitMode,
      r.sizing,
      fmt(r.closedCount),
      ["R1", "R2", "R3", "R4"].map((k) => r.rungAtClose[k] ?? 0).join("/"),
      `${r.blocked.entries}/${r.blocked.adds}`,
      fmt(r.realizedNet),
      `${fmt(r.realizedCagrPct, 1)}%`,
      fmt(r.openAtEndCount),
      fmt(r.openUnrealized),
      fmt(r.endEquity),
      fmt(r.r1HoldNet),
      `${fmt(r.returnPct, 1)}%`,
      `${fmt(r.maxDrawdownPct, 1)}%`,
      `${fmt(r.maxDeployedPct, 1)}%`,
      `${fmt(r.maxLadderCostPct, 1)}%`,
      ...(showProtect ? [`${r.trendMode ?? "-"} ${r.protect.length ? r.protect.join("+") : "none"} r${r.reservePct}`] : []),
      ...(showTuning ? [tuningCell(r)] : []),
    ]),
  ];
  const widths = rows[0].map((_, c) => Math.max(...rows.map((row) => row[c].length)));
  const pad = (cell, c) => (c < 3 || c >= 16 ? cell.padEnd(widths[c]) : cell.padStart(widths[c]));
  return rows.map((row) => row.map(pad).join("  ").trimEnd()).join("\n");
}

async function main() {
  let opts;
  let sizings;
  try {
    opts = parseArgs(process.argv.slice(2));
    sizings = opts.sizing.map(parseSizing);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(opts.db, { readOnly: true });
  const catalog = readCatalog();
  const universe = opts.symbols ? `file:${opts.symbolsPath}` : opts.universe;
  const wanted = opts.symbols
    ? opts.symbols
    : opts.universe === "watchlist"
      ? readWatchlist()
      : [...catalog].filter(([, c]) => c.enabled && c.instrumentType === "REAL").map(([t]) => t);
  const needSwing = opts.entry.some((e) => SWING_ENTRY_KINDS.includes(parseEntry(e).kind)) || opts.swingExit.some((x) => x !== null);
  const { series, missing, adjusted } = loadSeries(db, wanted, opts.start, catalog, { swing: needSwing, dropTriggers: opts.dropTriggers });

  let shadowSeries = null;
  const rankCache = new Map();
  const rankDataFor = (sizing, exitMode, entryMode) => {
    const key = `${sizing.label}|${exitMode}|${entryMode}`;
    if (rankCache.has(key)) return rankCache.get(key);
    shadowSeries ??= loadSeries(db, wanted, opts.rankFrom, catalog).series;
    const shadow = new Map();
    const SHADOW_CAPITAL = 1e12;
    for (const [symbol, s] of shadowSeries) {
      const res = runPortfolio({ series: new Map([[symbol, s]]), sizing, capital: SHADOW_CAPITAL, start: opts.rankFrom, exitMode, entryMode, collectLegs: true });
      shadow.set(symbol, shadowLadders(res, opts.capital / SHADOW_CAPITAL));
    }
    const lastBar = [...series.values()].map((x) => dayKey(x.bars[x.bars.length - 1].time)).sort().at(-1);
    const before = new Date(Date.parse(`${lastBar}T00:00:00Z`) - 365 * 864e5).toISOString().slice(0, 10);
    const data = { shadow, k: shadowK(shadow, before) };
    rankCache.set(key, data);
    return data;
  };

  const results = opts.entry.flatMap((entryMode) =>
    opts.exit.flatMap((exitMode) =>
      sizings.flatMap((sizing) =>
        opts.trend.flatMap((trendMode) =>
          opts.protect.flatMap((protect) =>
            opts.reserve.flatMap((reservePct) =>
              opts.maxOpen.flatMap((maxOpen) =>
                opts.seed.flatMap((seed) =>
                  opts.escStep.flatMap((escalationStepPct) =>
                    opts.tpCap.flatMap((tpCapPts) =>
                      opts.triggers.flatMap((triggersPct) =>
                        opts.rungConfirm.flatMap((rungConfirm) =>
                          opts.fixedTpFrom.flatMap((fixedTpFromRung) =>
                            opts.minHistory.flatMap((minHistory) =>
                              opts.entryFill.flatMap((entryFill) =>
                                opts.priority.flatMap((priority) =>
                                  opts.ladder.flatMap((ladder) =>
                                    opts.swingExit.flatMap((swingExit) =>
                                      opts.riseGate.flatMap((riseGate) =>
                                        opts.onePerDay.flatMap((onePerDay) =>
                                          opts.rank.map((rankMode) =>
                                            runPortfolio({ series, sizing, capital: opts.capital, start: opts.start, end: opts.end, exitMode, entryMode, trendMode, protect, reservePct, maxOpen, seed, escalationStepPct, tpCapPts, triggersPct, rungConfirm, fixedTpFromRung, minHistory, entryFill, priority, ladder, swingExit, riseGate, onePerDay, rankMode, rankData: rankMode === null ? null : rankDataFor(sizing, exitMode, entryMode), collectLegs: rankMode !== null }),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );

  if (opts.json) {
    console.log(JSON.stringify({ universe, instruments: series.size, missing, adjusted, results }, null, 2));
    return;
  }
  const r0 = results[0];
  console.log(`Universe ${universe}: ${series.size} instruments${missing.length ? ` (no D1 bars: ${missing.join(", ")})` : ""}`);
  for (const [symbol, list] of Object.entries(adjusted)) {
    console.log(`Cleaned ${symbol}: ${list.map((a) => (a.kind === "split" ? `split ${a.date} ×${a.factor.toFixed(4)}` : `spike ${a.date} (${a.bars} bar)`)).join(", ")}`);
  }
  console.log(`Window ${r0.from} → ${r0.to}, capital ${fmt(opts.capital)}\n`);
  console.log(renderTable(results));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
