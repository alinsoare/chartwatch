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
 *   [--symbols list.csv] [--json]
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
 * - --rung-confirm score (off by default): an R2+ rung buys only at the close
 *   of a bar with score >= 2 that closes at or below its trigger, instead of
 *   resting as a limit. Unconfirmed bars are not counted as blocked adds.
 * - --fixed-tp-from N (off by default): rungs N and deeper keep their configured
 *   net TP with no escalation, so a deep safety-net rung exits at a fixed net
 *   gain on the whole ladder no matter how long it has been held.
 * - --symbols <csv>: a header with a "symbol" column replaces --universe
 *   (not both); bars still come from --db.
 * Within a day: closes first (freeing cash), then adds, then new entries.
 * Prices are taken in each instrument's quote currency with no FX conversion.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeLadders } from "../web/reports/ladder.js";
import { defaultSettings } from "../web/reports/settings.js";
import { macdArrays } from "../web/indicators/macd.js";
import { scoreInstrument, SOURCE_CANDLE, SOURCE_FVG_D1, SOURCE_MACD, SOURCE_OB_D1 } from "../web/screener/score.js";
import { computeRange } from "../web/screener/range.js";
import { isMacdPositivePeak, selectDistanceTarget } from "../web/screener/signals.js";
import { detectCandlePatterns } from "../web/indicators/candles.js";
import { smaSeededEma } from "../web/indicators/series-math.js";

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

export function parseSizing(spec) {
  if (spec === "static") return { label: "static", kind: "static" };
  const list = "(\\d+(?:\\.\\d+)?(?:\\/\\d+(?:\\.\\d+)?)*)";
  const m = new RegExp(`^pct:${list}(?:@${list})?$`).exec(spec);
  if (!m) throw new Error(`Unknown sizing "${spec}" (use static or pct:a/b/c..., optionally @tp1/tp2/... net TP %)`);
  const pcts = m[1].split("/").map(Number);
  const netTps = m[2] ? m[2].split("/").map(Number) : null;
  const base = defaultSettings();
  if (pcts.length > base.rungAmountsEur.length) {
    throw new Error(`Sizing "${spec}" has more rungs than the ${base.rungAmountsEur.length} configured`);
  }
  if (netTps && netTps.length !== pcts.length) throw new Error(`Sizing "${spec}" needs one net TP per rung`);
  return { label: spec, kind: "pct", pcts, netTps };
}

function ladderSettings(sizing, basis, escalationStepPct = null, triggersPct = null) {
  const base = defaultSettings();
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

export const EXIT_MODES = ["tp", "tp-macd", "tp-peak", "atr:k", "psar", "resistance", "tp-candle"];
const BULLISH_PATTERNS = ["star", "engulfing", "hammer"];
const CONFIRM_BARS = 3;

export function parseEntry(spec) {
  if (["score", "macd", "macd-limit", "monthly"].includes(spec)) return { label: spec, kind: spec };
  const t = /^(score|score\+candle):(\d+)$/.exec(spec ?? "");
  if (t) return { label: spec, kind: t[1] === "score" ? "score-min" : "candle-score-min", min: Number(t[2]) };
  const m = /^(candle|confirm)(?::([a-z-]+))?$/.exec(spec ?? "");
  if (m && (!m[2] || BULLISH_PATTERNS.includes(m[2]))) return { label: spec, kind: m[1], pattern: m[2] ?? null };
  throw new Error(`Unknown entry mode "${spec}" (use score, score:N, score+candle:N, monthly, macd, macd-limit, candle, confirm, optionally :${BULLISH_PATTERNS.join("|")})`);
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

function entryRule(entry) {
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
  if (["tp", "tp-macd", "tp-peak", "psar", "resistance", "tp-candle"].includes(spec)) return { label: spec, kind: spec };
  const m = /^atr:(\d+(?:\.\d+)?)$/.exec(spec ?? "");
  if (m && Number(m[1]) > 0) return { label: spec, kind: "atr", k: Number(m[1]) };
  throw new Error(`Unknown exit mode "${spec}" (use ${EXIT_MODES.join(", ")})`);
}

/**
 * @param series Map<symbol, { bars, entry: boolean[], exit?: boolean[], exitPeak?: number[],
 *   bullish?: (string|null)[], bearish?: (string|null)[] }>
 *   entry[i] / exit[i]: the entry signal / MACD exit event fires on bars[i];
 *   exitPeak[i]: index of the histogram peak bar behind that exit event, or -1.
 */
export function runPortfolio({ series, sizing, capital, start, end, exitMode = "tp", entryMode = "score", trendMode = null, protect = [], reservePct = 0, maxOpen = null, seed = null, escalationStepPct = null, tpCapPts = null, triggersPct = null, rungConfirm = null, fixedTpFromRung = null }) {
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
    const rungs = sizing.kind === "static" ? defaultSettings().rungAmountsEur.length : sizing.pcts.length;
    const ok =
      Array.isArray(triggersPct) &&
      triggersPct.length === rungs - 1 &&
      triggersPct.every((t, k) => typeof t === "number" && t > -100 && t < 0 && (k === 0 || t < triggersPct[k - 1]));
    if (!ok) throw new Error(`triggersPct must list ${rungs - 1} strictly decreasing values in (-100, 0), got ${JSON.stringify(triggersPct)}`);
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
  const entersOn = entryRule(parseEntry(entryMode));
  const pending = new Map();
  const onBuy = (lad, s, i) => {
    lad.lastBuyIndex = i;
    lad.bestPeakHigh = null;
    lad.trailHigh = null;
    lad.armed = false;
    lad.resistance = exit.kind === "resistance" ? resistanceAt(s, i) : null;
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

  let cash = capital;
  let realized = 0;
  const open = new Map();
  const lastClose = new Map();
  const closed = [];
  const blocked = { entries: 0, adds: 0 };
  const exitReasons = {};
  let heldPastTp = 0;
  let peakEquity = capital;
  let maxDrawdownPct = 0;
  let maxDeployedPct = 0;
  let maxLadderPct = 0;
  let minCash = capital;
  const equityCurve = [];

  const evaluate = (lad, asOf) => {
    const input = { metadata: { asOf, equity: null, equityUndeterminable: true }, closedTrades: [], openLegs: lad.legs };
    const state = computeLadders(input, EMPTY_RANKINGS, lad.settings)[0];
    if (tpCapPts === null && fixedTpFromRung === null) return state;
    const base = lad.settings.rungNetTpPct;
    const capOf = (k) => (fixedTpFromRung !== null && k >= fixedTpFromRung - 1 ? base[k] : tpCapPts === null ? Infinity : base[k] + tpCapPts);
    if (!state.levels.some((l, k) => l.effectiveNetPct > capOf(k) + 1e-9)) return state;
    // Re-evaluating with the capped nets and no escalation keeps every exit price and sellNow inside computeLadders.
    const capped = state.levels.map((l, k) => Math.min(l.effectiveNetPct, capOf(k)));
    return computeLadders(input, EMPTY_RANKINGS, { ...lad.settings, escalationStepPct: 0, rungNetTpPct: capped })[0];
  };

  for (const day of days) {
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
      const sale = exitFill(exit, lad, s, i, bar, active);
      if (active.reached && !sale) heldPastTp += 1;
      if (sale) {
        exitReasons[sale.reason] = (exitReasons[sale.reason] ?? 0) + 1;
        for (const leg of lad.legs) leg.currentPrice = sale.price;
        const sold = evaluate(lad, asOf);
        cash += sold.invested + sold.sellNow.net;
        realized += sold.sellNow.net;
        closed.push({
          symbol,
          openDate: lad.openDate,
          closeDate: day,
          rung: state.activeRung,
          invested: sold.invested,
          net: sold.sellNow.net,
          price: sale.price,
          days: state.ageDays,
          reason: sale.reason,
        });
        open.delete(symbol);
        closedToday.add(symbol);
      } else {
        states.push({ symbol, lad, state, bar, day });
      }
    }

    for (const { lad, state, bar, day: d } of states) {
      const next = state.activeRung;
      if (next >= lad.settings.rungAmountsEur.length) continue;
      const trigPct = state.effectiveTriggers[next];
      if (trigPct == null) continue;
      const trigPx = state.basePrice * (1 + trigPct / 100);
      if (bar.low > trigPx) continue;
      if (noRungs && lad.entryTrendOk === false) continue;
      if (gatedRungs && okAt(lad.symbol, lad.indexToday - 1) === false) continue;
      if (rungConfirm === "score" && (!series.get(lad.symbol).entry[lad.indexToday] || bar.close > trigPx)) continue;
      const amount = lad.settings.rungAmountsEur[next];
      if (amount > cash + 1e-9) {
        blocked.adds += 1;
        continue;
      }
      cash -= amount;
      lad.legs.push(leg(lad.symbol, lad.legs.length, amount, rungConfirm === "score" ? bar.close : Math.min(bar.open, trigPx), d));
      onBuy(lad, series.get(lad.symbol), lad.indexToday);
    }

    const candidates = [];
    const claimed = new Set();
    const taken = (symbol) => open.has(symbol) || claimed.has(symbol);
    const fund = ({ symbol, i, price, decision }) => {
      if (maxOpen !== null && open.size >= maxOpen) {
        blocked.entries += 1;
        return;
      }
      const settings = ladderSettings(sizing, capital + realized, escalationStepPct, triggersPct);
      const amount = settings.rungAmountsEur[0];
      if (amount > cash + 1e-9 || (reservePct > 0 && cash - amount < (reservePct / 100) * (capital + realized) - 1e-9)) {
        blocked.entries += 1;
        return;
      }
      cash -= amount;
      const lad = { symbol, settings, openDate: day, legs: [leg(symbol, 0, amount, price, day)], entryTrendOk: trendMode === null ? null : okAt(symbol, decision) };
      onBuy(lad, series.get(symbol), i);
      open.set(symbol, lad);
    };
    // Without rank each candidate is funded as found, so a second bar of the same symbol and day
    // sees the open ladder; with rank or a seed, claimed stands in for that, so the second bar is skipped
    // even when the first one's funding is blocked.
    for (const { symbol, i } of todays) {
      const s = series.get(symbol);
      let price;
      let decision = i;
      if (entryKind === "macd-limit") {
        const order = pending.get(symbol);
        if (order && i > order.expiresIndex) pending.delete(symbol);
        const live = pending.get(symbol);
        if (!taken(symbol) && entersOn(s, i)) pending.set(symbol, { limit: s.bars[i].open, expiresIndex: i + LIMIT_LIFE_BARS, signalIndex: i });
        if (!live || taken(symbol) || closedToday.has(symbol) || s.bars[i].low > live.limit) continue;
        pending.delete(symbol);
        price = Math.min(s.bars[i].open, live.limit);
        decision = live.signalIndex;
      } else {
        if (taken(symbol) || !entersOn(s, i)) continue;
        if (closedToday.has(symbol)) continue;
        price = entryKind === "monthly" ? s.bars[i].open : s.bars[i].close;
        if (entryKind === "monthly") decision = i - 1;
      }
      const candidate = { symbol, i, price, decision };
      if (!rank && !rng) {
        fund(candidate);
        continue;
      }
      claimed.add(symbol);
      candidates.push(candidate);
    }

    if (rng) {
      for (let k = candidates.length - 1; k > 0; k--) {
        const j = Math.floor(rng() * (k + 1));
        [candidates[k], candidates[j]] = [candidates[j], candidates[k]];
      }
      for (const c of candidates) fund(c);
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
    peakEquity = Math.max(peakEquity, equity);
    maxDrawdownPct = Math.max(maxDrawdownPct, ((peakEquity - equity) / peakEquity) * 100);
    maxDeployedPct = Math.max(maxDeployedPct, (marketValue / equity) * 100);
    minCash = Math.min(minCash, cash);
    equityCurve.push([day, equity]);
  }

  const lastDay = days[days.length - 1];
  const openAtEnd = [...open.values()].map((lad) => {
    const state = evaluate(lad, new Date(`${lastDay}T00:00:00Z`));
    return { symbol: lad.symbol, openDate: lad.openDate, rung: state.activeRung, invested: state.invested, unrealized: state.unrealized };
  });
  const unrealized = openAtEnd.reduce((s, l) => s + (l.unrealized ?? 0), 0);
  const invested = openAtEnd.reduce((s, l) => s + l.invested, 0);
  const endEquity = cash + invested + unrealized;
  const years = days.length > 1 ? (Date.parse(lastDay) - Date.parse(days[0])) / (365.25 * 86400000) : 0;
  const rungAtClose = {};
  for (const c of closed) rungAtClose[`R${c.rung}`] = (rungAtClose[`R${c.rung}`] ?? 0) + 1;

  return {
    sizing: sizing.label,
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
    from: days[0],
    to: lastDay,
    capital,
    closedCount: closed.length,
    rungAtClose,
    blocked,
    exitReasons,
    heldPastTpDays: heldPastTp,
    realizedNet: realized,
    openAtEndCount: openAtEnd.length,
    openInvested: invested,
    openUnrealized: unrealized,
    endEquity,
    returnPct: ((endEquity - capital) / capital) * 100,
    realizedCagrPct: years > 0 ? (Math.pow((capital + realized) / capital, 1 / years) - 1) * 100 : null,
    maxDrawdownPct,
    maxDeployedPct,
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

  if (exit.kind === "tp") return limit(formulaTp, "tp");
  if (exit.kind === "resistance") return limit(Math.max(formulaTp, lad.resistance ?? -Infinity), "resistance");
  if (exit.kind === "atr") {
    if (lad.trailHigh == null && !active.reached) return null;
    lad.trailHigh = Math.max(lad.trailHigh ?? -Infinity, close);
    const atr = s.atr?.[i];
    const stop = Math.max(formulaTp, atr == null ? -Infinity : lad.trailHigh - exit.k * atr);
    return close < stop ? atClose("atr") : null;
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

export function screenSignals(bars, pointSize, fromIndex = 0) {
  const entry = new Array(bars.length).fill(false);
  const exit = new Array(bars.length).fill(false);
  const exitPeak = new Array(bars.length).fill(-1);
  const macd = new Array(bars.length).fill(false);
  const score = new Array(bars.length).fill(0);
  const scoreCandle = new Array(bars.length).fill(0);
  for (let i = fromIndex; i < bars.length; i++) {
    const sliceStart = Math.max(0, i - SCAN_BAR_CAP + 1);
    const slice = bars.slice(sliceStart, i + 1);
    const sc = scoreInstrument({ enabled: true, seriesByTimeframe: { h1: [], d1: slice }, pointSize, candleTrigger: true });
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
  const values = spec.split("/").map((t) => (/^-?\d+(?:\.\d+)?$/.test(t) ? Number(t) : NaN));
  if (!values.every((t, k) => t > -100 && t < 0 && (k === 0 || t < values[k - 1]))) {
    throw new Error(`"${spec}" is not a strictly decreasing list of values in (-100, 0) joined by /`);
  }
  return values;
}

export function parseArgs(argv) {
  const opts = { db: path.join(ROOT, "data", "market.db"), universe: "watchlist", capital: 10000, start: "2023-12-01", end: null, sizing: DEFAULT_SIZINGS, exit: ["tp"], entry: ["score"], trend: [null], protect: [[]], reserve: [0], maxOpen: [null], seed: [null], escStep: [null], tpCap: [null], triggers: [null], rungConfirm: [null], fixedTpFrom: [null], symbols: null, symbolsPath: null, json: false };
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
    else if (a === "--json") opts.json = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  if (!["watchlist", "catalog"].includes(opts.universe)) throw new Error("--universe must be watchlist or catalog");
  if (!(opts.capital > 0)) throw new Error("--capital must be positive");
  if (trendGiven !== protectGiven) throw new Error("--trend and --protect must be given together");
  opts.exit.forEach(parseExit);
  opts.entry.forEach(parseEntry);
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
      const rungs = sizing.kind === "static" ? defaultSettings().rungAmountsEur.length : sizing.pcts.length;
      const bad = opts.triggers.find((t) => t !== null && t.length !== rungs - 1);
      if (bad) throw new Error(`--triggers ${bad.join("/")} needs ${rungs - 1} value(s) for sizing "${spec}"`);
    }
  }
  return opts;
}

function fmt(n, d = 0) {
  return n == null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function loadSeries(db, symbols, start, catalog) {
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
    series.set(symbol, {
      bars,
      pointSize,
      atr: atrSeries(bars),
      psarAbove: psarSeries(bars),
      ...detectCandlePatterns(bars),
      ...screenSignals(bars, pointSize, fromIndex),
    });
  }
  return { series, missing, adjusted };
}

export function renderTable(results) {
  const showTuning = results.some((r) => r.maxOpen !== null || r.seed !== null || r.escalationStepPct !== null || r.tpCapPts !== null || r.triggersPct !== null || r.rungConfirm !== null || r.fixedTpFromRung !== null);
  const tuningCell = (r) => {
    const tokens = [
      r.maxOpen !== null && `max${r.maxOpen}`,
      r.seed !== null && `seed${r.seed}`,
      r.escalationStepPct !== null && `esc${r.escalationStepPct}`,
      r.tpCapPts !== null && `cap+${r.tpCapPts}`,
      r.triggersPct !== null && `trg${r.triggersPct.join("/")}`,
      r.rungConfirm !== null && `rc-${r.rungConfirm}`,
      r.fixedTpFromRung !== null && `tpfix-R${r.fixedTpFromRung}`,
    ].filter(Boolean);
    return tokens.length ? tokens.join(" ") : "-";
  };
  const showProtect = results.some((r) => r.trendMode !== null || r.protect.length > 0 || r.reservePct !== 0);
  const rows = [
    ["Entry", "Exit", "Sizing", "Closed", "R1/R2/R3/R4", "Blocked E/A", "Realized net", "CAGR real.", "Open", "Open unreal.", "End equity", "Return", "Max DD", "Max deployed", "Max ladder", ...(showProtect ? ["Protect"] : []), ...(showTuning ? ["Tuning"] : [])],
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
      `${fmt(r.returnPct, 1)}%`,
      `${fmt(r.maxDrawdownPct, 1)}%`,
      `${fmt(r.maxDeployedPct, 1)}%`,
      `${fmt(r.maxLadderCostPct, 1)}%`,
      ...(showProtect ? [`${r.trendMode ?? "-"} ${r.protect.length ? r.protect.join("+") : "none"} r${r.reservePct}`] : []),
      ...(showTuning ? [tuningCell(r)] : []),
    ]),
  ];
  const widths = rows[0].map((_, c) => Math.max(...rows.map((row) => row[c].length)));
  const pad = (cell, c) => (c < 3 || c >= 15 ? cell.padEnd(widths[c]) : cell.padStart(widths[c]));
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
  const { series, missing, adjusted } = loadSeries(db, wanted, opts.start, catalog);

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
                          opts.fixedTpFrom.map((fixedTpFromRung) =>
                            runPortfolio({ series, sizing, capital: opts.capital, start: opts.start, end: opts.end, exitMode, entryMode, trendMode, protect, reservePct, maxOpen, seed, escalationStepPct, tpCapPts, triggersPct, rungConfirm, fixedTpFromRung }),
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
