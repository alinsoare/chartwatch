#!/usr/bin/env node
/**
 * Strategies, the equal-split baseline and the day-one equal-weight benchmark on fresh yearly accounts, gross and net of costs.
 *
 * Usage: node tools/oos_net_comparison.mjs --list tools/universes/my-lists.csv --db data/my-lists.db --uid my-lists
 *   --years 2015,2016 --json out.json [--capital 40000] [--fee 0.1] [--cash 2]
 *
 * Per strategy, universe and year three figures are reported, all as a percent of the starting account:
 *   gross   the campaign's figure: no fee, no interest, open ladders valued at the last close before tax.
 *   net0    fee on every buy and sell, every open ladder sold at the last close with the sale fee and 10% tax on winning legs, no interest.
 *   netC    net0 plus interest on idle cash (taxed at 10%).
 * --fee is a percent per side, --cash an annual percent.
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { dayKey, loadSeries, parseArgs, parseSizing, readCatalog, readSymbolList, runPortfolio } from "./ladder_portfolio_backtest.mjs";

const opt = (n, d = null) => {
  const k = process.argv.indexOf(n);
  return k >= 0 ? process.argv[k + 1] : d;
};
const LIST = path.resolve(opt("--list"));
const DB = path.resolve(opt("--db"));
const UID = opt("--uid");
const YEARS = opt("--years").split(",").map(Number);
const CAPITAL = Number(opt("--capital", 40000));
const FEE = Number(opt("--fee", 0.1)) / 100;
const CASH = Number(opt("--cash", 2));
const TAX = 0.1;
const FAV = "pct:8/13/21";
const HALF = "pct:4/6.5/10.5";
const ATR_GATED = ["--triggers", "-10/-20", "--rung-confirm", "score", "--entry", "score+candle:2"];

// Chosen from the 2022-2026 ranking of the combined report; the 2015-2021 years were not looked at when choosing.
const STRATEGIES = [
  { id: "favorite", label: "favorite pct:8/13/21", args: ["--sizing", FAV] },
  { id: "atr25", label: "exit atr:2.5 (ADR baseline)", args: ["--sizing", FAV, "--exit", "atr:2.5"] },
  { id: "cand888", label: "entry score+candle:2, TP 8/8/8", args: ["--sizing", "pct:8/13/21@8/8/8", "--entry", "score+candle:2"] },
  { id: "cand853", label: "entry score+candle:2, TP 8/5/3", args: ["--sizing", FAV, "--entry", "score+candle:2"] },
  { id: "tpcandle-half", label: "exit tp-candle, half rungs", args: ["--sizing", HALF, "--exit", "tp-candle"] },
  { id: "atr-rung36-half", label: "score+candle:2, rungs at 3/6 ATR, half rungs", args: ["--sizing", HALF, "--exit", "atr:2.5", "--triggers", "atr:3/6", "--rung-confirm", "score", "--entry", "score+candle:2"] },
  { id: "atr-wide5-half", label: "score+candle:2, 2.5 ATR then 5 ATR from R2, half rungs", args: ["--sizing", HALF, "--exit", "atr-rung:2.5:5", ...ATR_GATED] },
  { id: "atr-band-half", label: "score+candle:2, 2.5 ATR band 5-12%, half rungs", args: ["--sizing", HALF, "--exit", "atr-band:2.5:5:12", ...ATR_GATED] },
  { id: "atr-wide3", label: "score+candle:2, 2 ATR then 3 ATR from R2", args: ["--sizing", FAV, "--exit", "atr-rung:2:3", ...ATR_GATED] },
];
const first = (x) => x[0];

function ladderRun(series, v, start, end, fee, cash) {
  const opts = parseArgs(["--symbols", LIST, "--capital", String(CAPITAL), "--start", start, ...v.args]);
  return runPortfolio({
    series, sizing: parseSizing(first(opts.sizing)), capital: CAPITAL, start, end, exitMode: first(opts.exit), entryMode: first(opts.entry),
    triggersPct: first(opts.triggers), rungConfirm: first(opts.rungConfirm), feeRate: fee, cashRatePct: cash,
  });
}

// One buy per instrument at its first score >= 2 close of the year, held to the year's last close.
const tradesIn = (series, start, end) => [...series.values()].filter((s) => s.bars.some((b) => dayKey(b.time) >= start && dayKey(b.time) <= end)).length;
function baseline(series, start, end, fee, cash) {
  const n = tradesIn(series, start, end);
  const slot = CAPITAL / n;
  const yearDays = (Date.parse(end) - Date.parse(start)) / 86400000 + 1;
  let value = 0;
  for (const s of series.values()) {
    const i0 = s.bars.findIndex((b) => dayKey(b.time) >= start);
    const j = s.bars.findLastIndex((b) => dayKey(b.time) <= end);
    if (!(i0 >= 0 && j >= i0)) continue;
    let buy = -1;
    for (let i = i0; i <= j; i++) if (s.entry[i]) { buy = i; break; }
    if (buy < 0) {
      value += slot * (1 + (cash / 100) * (yearDays / 365) * (1 - TAX));
      continue;
    }
    const amount = slot / (1 + fee);
    const waited = (Date.parse(dayKey(s.bars[buy].time)) - Date.parse(start)) / 86400000;
    const px = s.bars[buy].close;
    const last = s.bars[j].close;
    const proceeds = amount * (last / px);
    const gain = Math.max(0, proceeds - amount);
    value += proceeds - fee * proceeds - TAX * gain + slot * (cash / 100) * (waited / 365) * (1 - TAX);
  }
  return ((value - CAPITAL) / CAPITAL) * 100;
}
function baselineGross(series, start, end) {
  const slot = CAPITAL / tradesIn(series, start, end);
  let value = 0;
  for (const s of series.values()) {
    const i0 = s.bars.findIndex((b) => dayKey(b.time) >= start);
    const j = s.bars.findLastIndex((b) => dayKey(b.time) <= end);
    if (!(i0 >= 0 && j >= i0)) continue;
    let buy = -1;
    for (let i = i0; i <= j; i++) if (s.entry[i]) { buy = i; break; }
    value += buy < 0 ? slot : slot * (s.bars[j].close / s.bars[buy].close);
  }
  return ((value - CAPITAL) / CAPITAL) * 100;
}

// Equal-weight buy-and-hold from the last close before the year to the year's last close, among instruments with both.
function benchmark(series, start, end, fee, cash, net) {
  const held = [];
  for (const s of series.values()) {
    const i = s.bars.findIndex((b) => dayKey(b.time) >= start);
    const j = s.bars.findLastIndex((b) => dayKey(b.time) <= end);
    if (i >= 1 && j >= i) held.push(s.bars[j].close / s.bars[i - 1].close);
  }
  if (!held.length) return null;
  const slot = CAPITAL / held.length;
  if (!net) return (held.reduce((a, r) => a + r - 1, 0) / held.length) * 100;
  let value = 0;
  for (const r of held) {
    const amount = slot / (1 + fee);
    const proceeds = amount * r;
    value += proceeds - fee * proceeds - TAX * Math.max(0, proceeds - amount);
  }
  return ((value - CAPITAL) / CAPITAL) * 100;
}

// Max drawdown of a held-position path, peak seeded at the starting capital; no fees or tax.
function heldDrawdown(series, start, end, kind) {
  const paths = [];
  const days = new Set();
  const n = kind === "baseline" ? tradesIn(series, start, end) : null;
  for (const s of series.values()) {
    const i0 = s.bars.findIndex((b) => dayKey(b.time) >= start);
    const j = s.bars.findLastIndex((b) => dayKey(b.time) <= end);
    if (!(i0 >= 0 && j >= i0)) continue;
    let from = i0;
    let base;
    if (kind === "benchmark") {
      if (i0 < 1) continue;
      base = s.bars[i0 - 1].close;
    } else {
      from = s.bars.findIndex((b, i) => i >= i0 && i <= j && s.entry[i]);
      base = from >= 0 ? s.bars[from].close : null;
    }
    const m = new Map();
    if (base != null) for (let i = Math.max(from, i0); i <= j; i++) { const d = dayKey(s.bars[i].time); m.set(d, s.bars[i].close / base); days.add(d); }
    paths.push(m);
  }
  const slot = CAPITAL / (kind === "baseline" ? n : paths.length);
  const last = paths.map(() => 1);
  let peak = CAPITAL;
  let dd = 0;
  for (const d of [...days].sort()) {
    let v = 0;
    paths.forEach((m, k) => { if (m.has(d)) last[k] = m.get(d); v += slot * last[k]; });
    peak = Math.max(peak, v);
    dd = Math.max(dd, ((peak - v) / peak) * 100);
  }
  return dd;
}

const db = new DatabaseSync(DB, { readOnly: true });
const catalog = readCatalog();
const symbols = readSymbolList(LIST);
const out = { uid: UID, fee: FEE * 100, cash: CASH, capital: CAPITAL, rows: [] };
for (const year of YEARS) {
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const { series } = loadSeries(db, symbols, start, catalog, { swing: false, dropTriggers: [] });
  const bars = [...series.values()].filter((s) => s.bars.some((b) => dayKey(b.time) >= start && dayKey(b.time) <= end)).length;
  out.rows.push({ y: year, id: "baseline", gross: baselineGross(series, start, end), net0: baseline(series, start, end, FEE, 0), netC: baseline(series, start, end, FEE, CASH), instruments: series.size, trading: bars, dd: heldDrawdown(series, start, end, "baseline") });
  out.rows.push({ y: year, id: "benchmark", gross: benchmark(series, start, end, 0, 0, false), net0: benchmark(series, start, end, FEE, 0, true), netC: benchmark(series, start, end, FEE, CASH, true), dd: heldDrawdown(series, start, end, "benchmark") });
  for (const v of STRATEGIES) {
    try {
      const g = ladderRun(series, v, start, end, 0, 0);
      const a = ladderRun(series, v, start, end, FEE, 0);
      const b = ladderRun(series, v, start, end, FEE, CASH);
      out.rows.push({ y: year, id: v.id, gross: g.returnPct, net0: a.returnNetPct, netC: b.returnNetPct, closed: g.closedCount, fees: a.fees, dd: g.maxDrawdownPct });
    } catch (err) {
      out.rows.push({ y: year, id: v.id, error: err.message });
    }
  }
  process.stderr.write(`${UID} ${year}\n`);
}
out.strategies = STRATEGIES.map(({ id, label }) => ({ id, label }));
fs.writeFileSync(path.resolve(opt("--json")), JSON.stringify(out));
