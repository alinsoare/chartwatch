#!/usr/bin/env node
/**
 * ADR 0006 entries, take-profits and gates on a fixed lump sum split over a few instruments.
 *
 *   node tools/lump_rules_backtest.mjs --db data/wide-eur-usd.db --symbols SXR8.DE,EUNL.DE --each 20000 --tranche 1000
 *     --starts 2015-01-01,2020-01-01 --out file.json
 *
 * Each instrument starts with `each` EUR of cash. At most once per calendar month, on the first close where the
 * entry signal (and gate) holds, it buys min(cash, tranche) as one lot; the "blind" entry buys on the first trading
 * day of the month. A lot sells at its net take-profit (0.1% fee, 10% tax on gains). Sold money leaves the account,
 * or with reinvest returns to that instrument's cash. Open lots are liquidated at the last close; idle cash earns 0.
 * XIRR runs on the day-one deposit, any withdrawals and the final value; xirrEndPct instead keeps withdrawn money as cash to the last day, so it compares like for like with holding. Max DD is the fall of account value
 * (open lots net of fee and tax, cash and withdrawn money) from its running peak.
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { defaultSettings } from "../web/reports/settings.js";
import { dayKey, loadSeries, readCatalog } from "./ladder_portfolio_backtest.mjs";
import { signalFn, gateOk, ENTRY_NAMES } from "./monthly_dca_lots_backtest.mjs";
import { xirr } from "./weekly_dca_backtest.mjs";

const TAX = defaultSettings().taxRate;
export const GATES = [null, "ma50-200", "ma:20:50", "ma:50:100", "ma:100:200", "ma:20:100", "ema:20:50", "ema:50:200", "px:50", "px:100", "px:200"];


/**
 * Exit specs, joined with "+": tp:P (net profit P% of cost), atr:k (close below highest close since buy minus k ATR),
 * atr-arm:P:k (that trail, armed once net profit reaches P%), psar (SAR flips above price), sma:N (close below SMA N),
 * cross:A:B (SMA A below SMA B), trail:P (close P% below highest close), stop:P (close P% below the buy price).
 * Any rule firing sells the lot at that close; never on the buy day.
 */
export function exitRules(spec) {
  return spec.split("+").map((part) => {
    const [kind, ...a] = part.split(":");
    const n = a.map(Number);
    if (kind === "tp") return (c) => c.profit >= (n[0] / 100) * c.eur;
    if (kind === "atr") return (c) => c.close < c.high - n[0] * c.atr;
    if (kind === "atr-arm") return (c) => c.lot.armed && c.close < c.high - n[1] * c.atr;
    if (kind === "psar") return (c) => c.series.psarAbove?.[c.i] === true;
    if (kind === "sma") return (c) => !gateOk(`px:${n[0]}`, c.series)[c.i];
    if (kind === "cross") return (c) => !gateOk(`ma:${n[0]}:${n[1]}`, c.series)[c.i];
    if (kind === "trail") return (c) => c.close < c.high * (1 - n[0] / 100);
    if (kind === "stop") return (c) => c.close < c.lot.px * (1 - n[0] / 100);
    throw new Error(`Unknown exit "${part}"`);
  });
}

export function runLump({ series, symbols, start, end = null, each = 20000, tranche = 1000, entry = "blind", tpPct = null, fee = 0.001, reinvest = false, gate = null, exit = null }) {
  const sig = signalFn(entry, gate);
  const rules = exit === null ? null : exitRules(exit);
  const armAt = exit === null ? null : (exit.match(/atr-arm:(\d+(?:\.\d+)?)/)?.[1] ?? null);
  const lastIdx = new Map();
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
  const total = each * symbols.length;
  const cash = new Map(symbols.map((s) => [s, each]));
  const boughtIn = new Map(symbols.map((s) => [s, null]));
  const lastClose = new Map();
  const net = (l, px) => {
    const proceeds = (l.eur * px) / l.px;
    const gain = Math.max(0, proceeds - l.eur);
    const c = proceeds - fee * proceeds - TAX * gain;
    return { cash: c, profit: c - l.eur };
  };
  let lots = [];
  const flows = [{ day: days[0], amount: -total }];
  let withdrawn = 0;
  let closed = 0;
  let wins = 0;
  let heldDays = 0;
  let idleSum = 0;
  let peak = total;
  let maxDd = 0;
  for (const day of days) {
    const m = day.slice(0, 7);
    for (const [sym, i] of byDay.get(day)) {
      lastClose.set(sym, series.get(sym).bars[i].close);
      lastIdx.set(sym, i);
    }
    const keep = [];
    const soldToday = new Set();
    for (const l of lots) {
      const r = net(l, lastClose.get(l.sym));
      const bar = byDay.get(day).find(([x]) => x === l.sym);
      let fire = false;
      if (bar) {
        const px = lastClose.get(l.sym);
        l.high = Math.max(l.high ?? l.px, px);
        if (armAt !== null && r.profit >= (Number(armAt) / 100) * l.eur) l.armed = true;
        if (day > l.day) {
          if (rules) {
            const ctx = { lot: l, close: px, high: l.high, profit: r.profit, eur: l.eur, series: series.get(l.sym), i: bar[1], atr: series.get(l.sym).atr?.[bar[1]] ?? 0 };
            fire = rules.some((f) => f(ctx));
          } else fire = tpPct !== null && r.profit >= (tpPct / 100) * l.eur;
        }
      }
      if (fire) {
        if (reinvest) cash.set(l.sym, cash.get(l.sym) + r.cash);
        else {
          withdrawn += r.cash;
          flows.push({ day, amount: r.cash });
        }
        soldToday.add(l.sym);
        closed += 1;
        if (r.profit > 0) wins += 1;
        heldDays += (Date.parse(day) - Date.parse(l.day)) / 864e5;
      } else keep.push(l);
    }
    lots = keep;
    for (const [sym, i] of byDay.get(day)) {
      const c = cash.get(sym);
      if (c > 1e-9 && boughtIn.get(sym) !== m && !soldToday.has(sym) && sig(series.get(sym), i)) {
        const amount = Math.min(c, tranche);
        lots.push({ sym, day, eur: amount / (1 + fee), px: series.get(sym).bars[i].close });
        cash.set(sym, c - amount);
        boughtIn.set(sym, m);
      }
    }
    let open = 0;
    for (const l of lots) open += net(l, lastClose.get(l.sym)).cash;
    let idle = 0;
    for (const v of cash.values()) idle += v;
    idleSum += idle / total;
    const value = withdrawn + open + idle;
    peak = Math.max(peak, value);
    maxDd = Math.max(maxDd, ((peak - value) / peak) * 100);
  }
  const lastDay = days[days.length - 1];
  let endValue = 0;
  for (const v of cash.values()) endValue += v;
  for (const l of lots) {
    const r = net(l, lastClose.get(l.sym));
    endValue += r.cash;
    heldDays += (Date.parse(lastDay) - Date.parse(l.day)) / 864e5;
    if (r.profit > 0) wins += 1;
  }
  const rate = xirr([...flows, { day: lastDay, amount: endValue }]);
  const n = closed + lots.length;
  const years = (Date.parse(lastDay) - Date.parse(days[0])) / (365 * 864e5);
  return { xirrPct: rate === null ? null : rate * 100, xirrEndPct: (Math.pow((withdrawn + endValue) / total, 1 / years) - 1) * 100, multiple: (withdrawn + endValue) / total, maxDdPct: maxDd, idlePct: (idleSum / days.length) * 100, closed, open: lots.length, winPct: n ? (wins / n) * 100 : 0, avgHeldDays: n ? heldDays / n : 0 };
}

/** Equal split held from day one, same cost model; the reference for the rules. */
export function runHeld({ series, symbols, start, each = 20000, fee = 0.001 }) {
  const days = [...new Set(symbols.flatMap((s) => series.get(s).bars.map((b) => dayKey(b.time)).filter((d) => d >= start)))].sort();
  const px0 = new Map(symbols.map((s) => [s, series.get(s).bars.find((b) => dayKey(b.time) >= start).close]));
  const idx = new Map(symbols.map((s) => [s, new Map(series.get(s).bars.map((b) => [dayKey(b.time), b.close]))]));
  const total = each * symbols.length;
  const value = (day, last) => symbols.reduce((a, s) => {
    const eur = each / (1 + fee);
    const px = idx.get(s).get(day) ?? last.get(s);
    last.set(s, px);
    const proceeds = (eur * px) / px0.get(s);
    return a + proceeds - fee * proceeds - TAX * Math.max(0, proceeds - eur);
  }, 0);
  const last = new Map();
  let peak = total;
  let dd = 0;
  let v = total;
  for (const d of days) {
    v = value(d, last);
    peak = Math.max(peak, v);
    dd = Math.max(dd, ((peak - v) / peak) * 100);
  }
  return { xirrPct: xirr([{ day: days[0], amount: -total }, { day: days[days.length - 1], amount: v }]) * 100, multiple: v / total, maxDdPct: dd };
}

const opt = (n, d = null) => {
  const k = process.argv.indexOf(n);
  return k >= 0 ? process.argv[k + 1] : d;
};
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const db = new DatabaseSync(path.resolve(opt("--db")), { readOnly: true });
  const symbols = opt("--symbols").split(",");
  const each = Number(opt("--each", 20000));
  const tranche = Number(opt("--tranche", 1000));
  const { series } = loadSeries(db, symbols, "2010-01-01", readCatalog(), { swing: false, dropTriggers: [] });
  const tps = [10, 15, 25, 40, 60, null];
  const out = { each, tranche, symbols, windows: {} };
  for (const start of opt("--starts").split(",")) {
    const rows = [];
    for (const gate of GATES) for (const reinvest of [false, true]) for (const entry of ENTRY_NAMES) for (const tp of tps) rows.push({ gate, reinvest, entry, tp, ...runLump({ series, symbols, start, each, tranche, entry, tpPct: tp, reinvest, gate }) });
    const held = { total: runHeld({ series, symbols, start, each }) };
    for (const s of symbols) held[s] = runHeld({ series, symbols: [s], start, each: each * symbols.length });
    out.windows[start] = { rows, held };
  }
  fs.writeFileSync(path.resolve(opt("--out")), JSON.stringify(out));
  console.log(JSON.stringify(Object.fromEntries(Object.entries(out.windows).map(([k, v]) => [k, { rows: v.rows.length, held: v.held }])), null, 1));
}
