#!/usr/bin/env node
/**
 * Single-ETF buy-and-hold baselines (docs/adr/0006): monthly DCA, lump sum and yearly fresh account, with the
 * cost model of the other tools (0.1% fee per side, 10% tax on the gain at the final sale).
 *
 *   node tools/etf_baseline.mjs --db data/wide-eur-usd.db --symbols SXR8.DE,EUNL.DE --out file.json
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { defaultSettings } from "../web/reports/settings.js";
import { dayKey, loadSeries, readCatalog } from "./ladder_portfolio_backtest.mjs";
import { runMonthlyDca } from "./monthly_dca_lots_backtest.mjs";
import { xirr } from "./weekly_dca_backtest.mjs";

const TAX = defaultSettings().taxRate;
const opt = (n, d = null) => {
  const k = process.argv.indexOf(n);
  return k >= 0 ? process.argv[k + 1] : d;
};
const FEE = Number(opt("--fee", 0.1)) / 100;
const CASH = Number(opt("--cash", 2));
const CAPITAL = Number(opt("--capital", 40000));
const MONTHLY = 2000;

const db = new DatabaseSync(path.resolve(opt("--db")), { readOnly: true });
const symbols = opt("--symbols").split(",");
const { series } = loadSeries(db, symbols, "2010-01-01", readCatalog(), { swing: false, dropTriggers: [] });

const sellNet = (eur, ratio) => {
  const proceeds = eur * ratio;
  return proceeds - FEE * proceeds - TAX * Math.max(0, proceeds - eur);
};

function lump(bars, start, total) {
  const days = bars.filter((b) => dayKey(b.time) >= start);
  const eur = total / (1 + FEE);
  const px = days[0].close;
  let peak = total;
  let dd = 0;
  for (const b of days) {
    const v = sellNet(eur, b.close / px);
    peak = Math.max(peak, v);
    dd = Math.max(dd, ((peak - v) / peak) * 100);
  }
  const end = sellNet(eur, days[days.length - 1].close / px);
  const months = new Set(days.map((b) => dayKey(b.time).slice(0, 7))).size;
  return { end, dd, xirr: xirr([{ day: dayKey(days[0].time), amount: -total }, { day: dayKey(days[days.length - 1].time), amount: end }]) * 100, multiple: end / total, months };
}

const out = { fee: FEE * 100, cash: CASH, capital: CAPITAL, symbols: {} };
for (const sym of symbols) {
  const bars = series.get(sym).bars;
  const first = dayKey(bars[0].time);
  const info = { first, last: dayKey(bars[bars.length - 1].time), bars: bars.length, barsBefore2015_02: bars.filter((b) => dayKey(b.time) < "2015-02-01").length };
  const windows = {};
  for (const start of ["2015-01-01", "2020-01-01"]) {
    const dca = runMonthlyDca({ series, symbols: [sym], start, monthly: MONTHLY, entry: "blind", tpPct: null, fee: FEE });
    const total = dca.deposits;
    const l = lump(bars, start, total);
    windows[start] = { dca: { xirrPct: dca.xirrPct, multiple: dca.multiple, maxDdPct: dca.maxDdPct, deposits: dca.deposits }, lump: { xirrPct: l.xirr, multiple: l.multiple, maxDdPct: l.dd } };
  }
  const years = [];
  for (let y = 2015; y <= 2026; y++) {
    const yb = bars.filter((b) => dayKey(b.time).startsWith(`${y}`));
    if (!yb.length) continue;
    const px = yb[0].close;
    const eur = CAPITAL / (1 + FEE);
    const ratio = yb[yb.length - 1].close / px;
    let peak = CAPITAL;
    let dd = 0;
    for (const b of yb) {
      const v = sellNet(eur, b.close / px);
      peak = Math.max(peak, v);
      dd = Math.max(dd, ((peak - v) / peak) * 100);
    }
    years.push({ y, gross: (ratio - 1) * 100, net: ((sellNet(eur, ratio) - CAPITAL) / CAPITAL) * 100, ddPct: dd });
  }
  out.symbols[sym] = { info, windows, years };
}
fs.writeFileSync(path.resolve(opt("--out")), JSON.stringify(out, null, 1));
console.log(JSON.stringify(Object.fromEntries(Object.entries(out.symbols).map(([k, v]) => [k, { info: v.info, windows: v.windows }])), null, 1));
