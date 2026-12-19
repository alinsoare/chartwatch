#!/usr/bin/env node
/**
 * Monthly per-instrument DCA with one take-profit per entry (docs/adr/0006).
 *
 *   node tools/monthly_dca_lots_backtest.mjs --db data/universe-100.db --symbols tools/universes/diversified-91.csv
 *     --start 2015-01-01 [--end ...] [--monthly 100] [--etfs 10] [--stocks 10] [--seeds 30]
 *     [--entries score,score:2,...] [--tps 10,15,25,40,60,hold] [--fee 0.1] [--reinvest] [--pooled [--no-reinvest]] [--gate ma50-200|ma:A:B|ema:A:B|px:N] [--out file.json]
 *
 * Every instrument accrues `monthly` EUR on the first trading day of each month. On the first close at or after
 * that where its entry signal holds, the whole accrued amount is bought as one lot; a month without a signal
 * carries the money into the next. A lot sells when its net profit (after sale fee and 10% tax on gains) reaches
 * the TP of its cost; proceeds leave the account, or with --reinvest join that instrument's accrued amount and buy at its next signal. Open lots are liquidated at the last close. XIRR runs on the
 * monthly deposits of all instruments, so money waiting for a signal counts as invested but earns nothing.
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { defaultSettings } from "../web/reports/settings.js";
import { dayKey, loadSeries, mulberry32, readCatalog, readSymbolList } from "./ladder_portfolio_backtest.mjs";
import { xirr } from "./weekly_dca_backtest.mjs";

const TAX = defaultSettings().taxRate;
export const ENTRY_NAMES = ["blind", "score:2", "score+candle:2", "macd", "candle", "confirm", "psar-flip"];

const gateCache = new Map();
const sma = (c, n) => {
  const out = new Array(c.length).fill(null);
  let sum = 0;
  for (let i = 0; i < c.length; i++) {
    sum += c[i];
    if (i >= n) sum -= c[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
};
const ema = (c, n) => {
  const out = new Array(c.length).fill(null);
  const k = 2 / (n + 1);
  let e = null;
  for (let i = 0; i < c.length; i++) {
    e = e === null ? c[i] : c[i] * k + e * (1 - k);
    if (i >= n - 1) out[i] = e;
  }
  return out;
};

/** Gate specs: "ma50-200" or "ma:A:B" (SMA A above SMA B), "ema:A:B", "px:N" (close above SMA N). Null until the longer window is full. */
export function gateOk(spec, s) {
  const key = `${spec}`;
  let cache = gateCache.get(s);
  if (!cache) gateCache.set(s, (cache = new Map()));
  if (!cache.has(key)) {
    const c = s.bars.map((b) => b.close);
    const m = /^(?:ma(\d+)-(\d+)|(ma|ema):(\d+):(\d+)|(px):(\d+))$/.exec(spec);
    if (!m) throw new Error(`Unknown gate "${spec}" (use ma50-200, ma:A:B, ema:A:B or px:N)`);
    let ok;
    if (m[6]) {
      const ma = sma(c, Number(m[7]));
      ok = c.map((v, i) => ma[i] !== null && v > ma[i]);
    } else {
      const kind = m[3] ?? "ma";
      const [A, B] = m[1] ? [Number(m[1]), Number(m[2])] : [Number(m[4]), Number(m[5])];
      const f = kind === "ema" ? ema : sma;
      const fa = f(c, A);
      const fb = f(c, B);
      ok = c.map((_, i) => fa[i] !== null && fb[i] !== null && fa[i] > fb[i]);
    }
    cache.set(key, ok);
  }
  return cache.get(key);
}

export function signalFn(name, gate = null) {
  const base = rawSignalFn(name);
  if (gate === null) return base;
  gateOk(gate, { bars: [{ close: 1 }] });
  return (s, i) => gateOk(gate, s)[i] && base(s, i);
}

function rawSignalFn(name) {
  const bull = (s, k) => k >= 0 && s.bullish?.[k] != null;
  if (name === "blind") return () => true;
  if (name === "score") return (s, i) => !!s.entry[i];
  if (name === "score:2") return (s, i) => (s.score?.[i] ?? 0) >= 2;
  if (name === "score+candle:2") return (s, i) => (s.scoreCandle?.[i] ?? 0) >= 2;
  if (name === "macd") return (s, i) => !!s.entry[i] && s.macd?.[i] === true;
  if (name === "candle") return (s, i) => bull(s, i);
  if (name === "confirm") return (s, i) => !!s.entry[i] && [0, 1, 2].some((d) => bull(s, i - d));
  if (name === "psar-flip") return (s, i) => i > 0 && s.psarAbove?.[i - 1] === true && s.psarAbove?.[i] === false;
  throw new Error(`Unknown entry "${name}"`);
}

export function runMonthlyDca({ series, symbols, start, end = null, monthly = 100, entry = "blind", tpPct = null, fee = 0.001, reinvest = false, gate = null }) {
  const sig = signalFn(entry, gate);
  const byDay = new Map();
  for (const sym of symbols) {
    series.get(sym).bars.forEach((bar, i) => {
      const d = dayKey(bar.time);
      if (d < start || (end && d > end)) return;
      if (!byDay.has(d)) byDay.set(d, []);
      byDay.get(d).push([sym, i]);
    });
  }
  const days = [...byDay.keys()].sort();
  const budget = new Map(symbols.map((s) => [s, 0]));
  const lastClose = new Map();
  let lots = [];
  const flows = [];
  let month = null;
  let deposits = 0;
  let proceedsNet = 0;
  let closed = 0;
  let heldDays = 0;
  let wins = 0;
  let idleSum = 0;
  let idleDays = 0;
  let peak = 0;
  let maxDd = 0;
  const net = (l, px) => {
    const proceeds = (l.eur * px) / l.px;
    const gain = Math.max(0, proceeds - l.eur);
    return { cash: proceeds - fee * proceeds - TAX * gain, profit: proceeds - fee * proceeds - TAX * gain - l.eur };
  };
  for (const day of days) {
    const m = day.slice(0, 7);
    if (m !== month) {
      month = m;
      for (const s of symbols) budget.set(s, budget.get(s) + monthly);
      deposits += monthly * symbols.length;
      flows.push({ day, amount: -monthly * symbols.length });
    }
    for (const [sym, i] of byDay.get(day)) lastClose.set(sym, series.get(sym).bars[i].close);
    const keep = [];
    const soldToday = new Set();
    for (const l of lots) {
      const px = lastClose.get(l.sym);
      const r = net(l, px);
      if (tpPct !== null && day > l.day && r.profit >= (tpPct / 100) * l.eur) {
        if (reinvest) budget.set(l.sym, budget.get(l.sym) + r.cash);
        else {
          proceedsNet += r.cash;
          flows.push({ day, amount: r.cash });
        }
        soldToday.add(l.sym);
        closed += 1;
        wins += 1;
        heldDays += (Date.parse(day) - Date.parse(l.day)) / 864e5;
      } else keep.push(l);
    }
    lots = keep;
    for (const [sym, i] of byDay.get(day).slice().sort((a, b) => a[0].localeCompare(b[0]))) {
      const b = budget.get(sym);
      if (b > 0 && !soldToday.has(sym) && sig(series.get(sym), i)) {
        lots.push({ sym, day, eur: b / (1 + fee), px: series.get(sym).bars[i].close });
        budget.set(sym, 0);
      }
    }
    let open = 0;
    let idle = 0;
    for (const l of lots) open += net(l, lastClose.get(l.sym)).cash;
    for (const v of budget.values()) idle += v;
    idleSum += idle / (deposits || 1);
    idleDays += 1;
    const pnl = proceedsNet + open + idle - deposits;
    peak = Math.max(peak, pnl);
    maxDd = Math.max(maxDd, ((peak - pnl) / deposits) * 100);
  }
  const lastDay = days[days.length - 1];
  let endValue = 0;
  for (const l of lots) {
    const r = net(l, lastClose.get(l.sym));
    endValue += r.cash;
    heldDays += (Date.parse(lastDay) - Date.parse(l.day)) / 864e5;
    if (r.profit > 0) wins += 1;
  }
  for (const v of budget.values()) endValue += v;
  const rate = xirr([...flows, { day: lastDay, amount: endValue }]);
  const total = proceedsNet + endValue;
  const lotsTotal = closed + lots.length;
  return {
    xirrPct: rate === null ? null : rate * 100,
    multiple: total / deposits,
    deposits,
    closed,
    open: lots.length,
    winPct: lotsTotal ? (wins / lotsTotal) * 100 : 0,
    avgHeldDays: lotsTotal ? heldDays / lotsTotal : 0,
    idlePct: (idleSum / idleDays) * 100,
    maxDdPct: maxDd,
  };
}

/**
 * One cash pool instead of per-instrument budgets. `active` is the random 10+10; `extension` is every other
 * instrument. Each month adds `monthly` x |active| to the pool. On any day with entry signals on active
 * instruments the whole pool is split equally into one lot per signalling instrument, so one instrument can
 * hold several lots, each bought on a signal. If a month ends without a single active entry, the pool is split
 * across extension instruments that signal on that last day. Sold money rejoins the pool when `reinvest`.
 */
export function runPooledDca({ series, active, extension, start, end = null, monthly = 100, entry = "score:2", tpPct = null, fee = 0.001, reinvest = true, gate = null }) {
  const sig = signalFn(entry, gate);
  const all = [...active, ...extension];
  const isActive = new Set(active);
  const byDay = new Map();
  for (const sym of all) {
    series.get(sym).bars.forEach((bar, i) => {
      const d = dayKey(bar.time);
      if (d < start || (end && d > end)) return;
      if (!byDay.has(d)) byDay.set(d, []);
      byDay.get(d).push([sym, i]);
    });
  }
  const days = [...byDay.keys()].sort();
  const lastOfMonth = new Set(days.filter((d, k) => k === days.length - 1 || days[k + 1].slice(0, 7) !== d.slice(0, 7)));
  const lastClose = new Map();
  let lots = [];
  const flows = [];
  let pool = 0;
  let month = null;
  let deposits = 0;
  let withdrawn = 0;
  let closed = 0;
  let wins = 0;
  let heldDays = 0;
  let idleSum = 0;
  let peak = 0;
  let maxDd = 0;
  let activeEntries = 0;
  let extLots = 0;
  let monthActiveEntries = 0;
  const used = new Set();
  const net = (l, px) => {
    const proceeds = (l.eur * px) / l.px;
    const gain = Math.max(0, proceeds - l.eur);
    const cash = proceeds - fee * proceeds - TAX * gain;
    return { cash, profit: cash - l.eur };
  };
  for (const day of days) {
    const m = day.slice(0, 7);
    if (m !== month) {
      month = m;
      monthActiveEntries = 0;
      pool += monthly * active.length;
      deposits += monthly * active.length;
      flows.push({ day, amount: -monthly * active.length });
    }
    for (const [sym, i] of byDay.get(day)) lastClose.set(sym, series.get(sym).bars[i].close);
    const keep = [];
    const soldToday = new Set();
    for (const l of lots) {
      const r = net(l, lastClose.get(l.sym));
      if (tpPct !== null && day > l.day && r.profit >= (tpPct / 100) * l.eur) {
        if (reinvest) pool += r.cash;
        else {
          withdrawn += r.cash;
          flows.push({ day, amount: r.cash });
        }
        soldToday.add(l.sym);
        closed += 1;
        wins += 1;
        heldDays += (Date.parse(day) - Date.parse(l.day)) / 864e5;
      } else keep.push(l);
    }
    lots = keep;
    const today = byDay.get(day).slice().sort((a, b) => a[0].localeCompare(b[0]));
    const buy = (picks, ext) => {
      const each = pool / picks.length / (1 + fee);
      for (const [sym, i] of picks) {
        lots.push({ sym, day, eur: each, px: series.get(sym).bars[i].close });
        used.add(sym);
        if (ext) extLots += 1;
        else activeEntries += 1;
      }
      pool = 0;
    };
    const act = today.filter(([sym, i]) => isActive.has(sym) && !soldToday.has(sym) && sig(series.get(sym), i));
    if (pool > 1e-9 && act.length) {
      monthActiveEntries += act.length;
      buy(act, false);
    }
    if (pool > 1e-9 && lastOfMonth.has(day) && monthActiveEntries === 0) {
      const ext = today.filter(([sym, i]) => !isActive.has(sym) && !soldToday.has(sym) && sig(series.get(sym), i));
      if (ext.length) buy(ext, true);
    }
    let open = 0;
    for (const l of lots) open += net(l, lastClose.get(l.sym)).cash;
    idleSum += pool / (deposits || 1);
    const pnl = withdrawn + open + pool - deposits;
    peak = Math.max(peak, pnl);
    maxDd = Math.max(maxDd, ((peak - pnl) / deposits) * 100);
  }
  const lastDay = days[days.length - 1];
  let endValue = pool;
  for (const l of lots) {
    const r = net(l, lastClose.get(l.sym));
    endValue += r.cash;
    heldDays += (Date.parse(lastDay) - Date.parse(l.day)) / 864e5;
    if (r.profit > 0) wins += 1;
  }
  const rate = xirr([...flows, { day: lastDay, amount: endValue }]);
  const lotsTotal = closed + lots.length;
  return {
    xirrPct: rate === null ? null : rate * 100,
    multiple: (withdrawn + endValue) / deposits,
    deposits,
    closed,
    open: lots.length,
    winPct: lotsTotal ? (wins / lotsTotal) * 100 : 0,
    avgHeldDays: lotsTotal ? heldDays / lotsTotal : 0,
    idlePct: (idleSum / days.length) * 100,
    maxDdPct: maxDd,
    extLots,
    activeLots: activeEntries,
    instruments: used.size,
  };
}

const opt = (n, d = null) => {
  const k = process.argv.indexOf(n);
  return k >= 0 ? process.argv[k + 1] : d;
};
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const db = new DatabaseSync(path.resolve(opt("--db")), { readOnly: true });
  const start = opt("--start");
  const end = opt("--end");
  const csvPath = path.resolve(opt("--symbols"));
  const types = new Map(fs.readFileSync(csvPath, "utf8").trim().split("\n").slice(1).map((l) => { const c = l.split(","); return [c[0], c[2]]; }));
  const catalog = readCatalog();
  const { series } = loadSeries(db, readSymbolList(csvPath), start, catalog, { swing: false, dropTriggers: [] });
  const bar0 = (s) => dayKey(series.get(s).bars.find((b) => dayKey(b.time) >= start)?.time ?? "9999");
  const pool = [...series.keys()].filter((s) => series.get(s).bars.some((b) => dayKey(b.time) >= start) && bar0(s) <= `${start.slice(0, 4)}-01-31`);
  const etfs = pool.filter((s) => types.get(s) === "ETF").sort();
  const stocks = pool.filter((s) => types.get(s) === "STOCK").sort();
  const nE = Number(opt("--etfs", 10));
  const nS = Number(opt("--stocks", 10));
  if (etfs.length < nE || stocks.length < nS) throw new Error(`pool too small: ${etfs.length} ETFs, ${stocks.length} stocks`);
  const entries = (opt("--entries") ?? ENTRY_NAMES.join(",")).split(",");
  const tps = (opt("--tps", "10,15,25,40,60,hold")).split(",").map((t) => (t === "hold" ? null : Number(t)));
  const seeds = Number(opt("--seeds", 30));
  const pick = (a, n, rng) => { const c = a.slice(); for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return c.slice(0, n); };
  const pooled = process.argv.includes("--pooled");
  const gate = opt("--gate");
  const rows = [];
  for (let seed = 1; seed <= seeds; seed++) {
    const rng = mulberry32(seed);
    const symbols = [...pick(etfs, nE, rng), ...pick(stocks, nS, rng)];
    const extension = pooled ? [...series.keys()].filter((x) => !symbols.includes(x)) : null;
    for (const entry of entries) for (const tp of tps) rows.push(pooled ? { seed, entry, tp, ...runPooledDca({ series, active: symbols, extension, start, end, monthly: Number(opt("--monthly", 100)), entry, tpPct: tp, fee: Number(opt("--fee", 0.1)) / 100, reinvest: !process.argv.includes("--no-reinvest"), gate }) } : { seed, entry, tp, ...runMonthlyDca({ series, symbols, start, end, monthly: Number(opt("--monthly", 100)), entry, tpPct: tp, fee: Number(opt("--fee", 0.1)) / 100, reinvest: process.argv.includes("--reinvest"), gate }) });
  }
  fs.writeFileSync(path.resolve(opt("--out")), JSON.stringify({ gate, pooled, reinvest: pooled ? !process.argv.includes("--no-reinvest") : process.argv.includes("--reinvest"), start, end, pool: { etfs: etfs.length, stocks: stocks.length }, seeds, rows }));
  console.log(JSON.stringify({ rows: rows.length, pool: { etfs: etfs.length, stocks: stocks.length } }));
}
