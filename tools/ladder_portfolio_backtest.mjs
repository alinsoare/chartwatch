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
 *   [--json]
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

function ladderSettings(sizing, basis) {
  const base = defaultSettings();
  if (sizing.kind === "static") return base;
  const n = sizing.pcts.length;
  return {
    ...base,
    rungAmountsEur: sizing.pcts.map((p) => (p / 100) * basis),
    rungTriggersPct: base.rungTriggersPct.slice(0, n),
    rungNetTpPct: sizing.netTps ?? base.rungNetTpPct.slice(0, n),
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
export function runPortfolio({ series, sizing, capital, start, end, exitMode = "tp", entryMode = "score" }) {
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

  const evaluate = (lad, asOf) =>
    computeLadders(
      { metadata: { asOf, equity: null, equityUndeterminable: true }, closedTrades: [], openLegs: lad.legs },
      EMPTY_RANKINGS,
      lad.settings,
    )[0];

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
      const amount = lad.settings.rungAmountsEur[next];
      if (amount > cash + 1e-9) {
        blocked.adds += 1;
        continue;
      }
      cash -= amount;
      lad.legs.push(leg(lad.symbol, lad.legs.length, amount, Math.min(bar.open, trigPx), d));
      onBuy(lad, series.get(lad.symbol), lad.indexToday);
    }

    for (const { symbol, i } of todays) {
      const s = series.get(symbol);
      let price;
      if (entryKind === "macd-limit") {
        const order = pending.get(symbol);
        if (order && i > order.expiresIndex) pending.delete(symbol);
        const live = pending.get(symbol);
        if (!open.has(symbol) && entersOn(s, i)) pending.set(symbol, { limit: s.bars[i].open, expiresIndex: i + LIMIT_LIFE_BARS });
        if (!live || open.has(symbol) || closedToday.has(symbol) || s.bars[i].low > live.limit) continue;
        pending.delete(symbol);
        price = Math.min(s.bars[i].open, live.limit);
      } else {
        if (open.has(symbol) || !entersOn(s, i)) continue;
        if (closedToday.has(symbol)) continue;
        price = entryKind === "monthly" ? s.bars[i].open : s.bars[i].close;
      }
      const settings = ladderSettings(sizing, capital + realized);
      const amount = settings.rungAmountsEur[0];
      if (amount > cash + 1e-9) {
        blocked.entries += 1;
        continue;
      }
      cash -= amount;
      const lad = { symbol, settings, openDate: day, legs: [leg(symbol, 0, amount, price, day)] };
      onBuy(lad, series.get(symbol), i);
      open.set(symbol, lad);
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

function parseArgs(argv) {
  const opts = { db: path.join(ROOT, "data", "market.db"), universe: "watchlist", capital: 10000, start: "2023-12-01", end: null, sizing: DEFAULT_SIZINGS, exit: ["tp"], entry: ["score"], json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === "--db") opts.db = next();
    else if (a === "--universe") opts.universe = next();
    else if (a === "--capital") opts.capital = Number(next());
    else if (a === "--start") opts.start = next();
    else if (a === "--end") opts.end = next();
    else if (a === "--sizing") opts.sizing = next().split(",");
    else if (a === "--exit") opts.exit = next().split(",");
    else if (a === "--entry") opts.entry = next().split(",");
    else if (a === "--json") opts.json = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  if (!["watchlist", "catalog"].includes(opts.universe)) throw new Error("--universe must be watchlist or catalog");
  if (!(opts.capital > 0)) throw new Error("--capital must be positive");
  opts.exit.forEach(parseExit);
  opts.entry.forEach(parseEntry);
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
  const wanted =
    opts.universe === "watchlist"
      ? readWatchlist()
      : [...catalog].filter(([, c]) => c.enabled && c.instrumentType === "REAL").map(([t]) => t);
  const { series, missing, adjusted } = loadSeries(db, wanted, opts.start, catalog);

  const results = opts.entry.flatMap((entryMode) =>
    opts.exit.flatMap((exitMode) =>
      sizings.map((sizing) => runPortfolio({ series, sizing, capital: opts.capital, start: opts.start, end: opts.end, exitMode, entryMode })),
    ),
  );

  if (opts.json) {
    console.log(JSON.stringify({ universe: opts.universe, instruments: series.size, missing, adjusted, results }, null, 2));
    return;
  }
  const r0 = results[0];
  console.log(`Universe ${opts.universe}: ${series.size} instruments${missing.length ? ` (no D1 bars: ${missing.join(", ")})` : ""}`);
  for (const [symbol, list] of Object.entries(adjusted)) {
    console.log(`Cleaned ${symbol}: ${list.map((a) => (a.kind === "split" ? `split ${a.date} ×${a.factor.toFixed(4)}` : `spike ${a.date} (${a.bars} bar)`)).join(", ")}`);
  }
  console.log(`Window ${r0.from} → ${r0.to}, capital ${fmt(opts.capital)}\n`);
  const rows = [
    ["Entry", "Exit", "Sizing", "Closed", "R1/R2/R3/R4", "Blocked E/A", "Realized net", "CAGR real.", "Open", "Open unreal.", "End equity", "Return", "Max DD", "Max deployed", "Max ladder"],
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
    ]),
  ];
  const widths = rows[0].map((_, c) => Math.max(...rows.map((row) => row[c].length)));
  for (const row of rows) console.log(row.map((cell, c) => (c < 3 ? cell.padEnd(widths[c]) : cell.padStart(widths[c]))).join("  "));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
