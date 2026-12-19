#!/usr/bin/env node
/**
 * macd entry with psar exit on the 91 list, YTD funding, stocks and ETFs sized apart on fixed percentages of the
 * initial €40k. Optional gate: a new ladder opens only when SMA75 >= SMA<slow> on the signal bar. Per year and
 * MACD setting it reports the return at year end, the return with the year-end rule (yearEnd), and the account
 * followed to the last bar with no new entries after the year ("hold").
 *
 * Usage: node tools/macd_psar_stock_etf_backtest.mjs [--years 2023,2024,2025,2026] [--stock-sizing pct:4/6/10]
 *   [--etf-sizing pct:8/13/21] [--ma-slow 200|none] [--json out.json]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { loadSeries, parseSizing, psarSeries, readCatalog, readSymbolList, runPortfolio } from "./ladder_portfolio_backtest.mjs";
import { yearEnd } from "./year_end_rule.mjs";
import { MACD_PARAMS } from "../web/indicators/macd.js";
import { defaultSettings } from "../web/reports/settings.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CAPITAL = 40000;
const LIST = path.join(ROOT, "tools", "universes", "diversified-91.csv");
export const MACD_SETTINGS = [[13, 34, 9], [12, 26, 9]];
const MA_FAST = 75;

const arg = (n) => {
  const k = process.argv.indexOf(n);
  return k >= 0 ? process.argv[k + 1] : null;
};

const dayOf = (t) => new Date(t * (t < 1e11 ? 1000 : 1)).toISOString().slice(0, 10);

export function symbolTypes(list = LIST) {
  const rows = fs.readFileSync(list, "utf8").trim().split("\n").slice(1);
  return new Map(rows.map((l) => { const m = l.match(/^([^,]+),("[^"]*"|[^,]*),([^,]*)/); return [m[1], m[3]]; }));
}

/** Clears entry signals on bars where SMA(fast) is below SMA(slow); bars without `slow` closes of history never pass. */
export function gateEntries(s, slow) {
  const c = s.bars.map((b) => b.close);
  const sma = (n, i) => (i + 1 < n ? NaN : c.slice(i + 1 - n, i + 1).reduce((a, v) => a + v, 0) / n);
  for (let i = 0; i < c.length; i++) if (s.entry[i] && !(sma(MA_FAST, i) >= sma(slow, i))) s.entry[i] = false;
}

function main() {
  const years = (arg("--years") ?? "2023,2024,2025,2026").split(",").map(Number);
  const stockSizing = parseSizing(arg("--stock-sizing") ?? "pct:4/6/10");
  const etfSizing = parseSizing(arg("--etf-sizing") ?? "pct:8/13/21");
  const slowArg = arg("--ma-slow") ?? "200";
  const slow = slowArg === "none" ? null : Number(slowArg);
  const db = new DatabaseSync(path.join(ROOT, "data", "universe-100.db"), { readOnly: true });
  const symbols = readSymbolList(LIST);
  const types = symbolTypes();
  const sizingBySymbol = new Map(symbols.map((s) => [s, types.get(s) === "ETF" ? etfSizing : stockSizing]));
  const catalog = readCatalog();
  const rows = [];
  for (const year of years) {
    for (const [fast, slowPeriod, signal] of MACD_SETTINGS) {
      Object.assign(MACD_PARAMS, { fast, slow: slowPeriod, signal });
      const { series } = loadSeries(db, symbols, `${year}-01-01`, catalog, { swing: false });
      let last = "";
      for (const s of series.values()) {
        s.psarAbove = psarSeries(s.bars, 0.02, 0.3);
        if (slow !== null) gateEntries(s, slow);
        if (s.bars.length) last = [last, dayOf(s.bars.at(-1).time)].sort().at(-1);
      }
      const base = { series, sizing: etfSizing, sizingBySymbol, fixedBasis: true, capital: CAPITAL, start: `${year}-01-01`, entryMode: "macd", exitMode: "psar", fundingRank: "ytd" };
      const r = runPortfolio({ ...base, end: `${year}-12-31`, collectLegs: true });
      const y = yearEnd(r.openAtEnd, series, r.to, defaultSettings().taxRate);
      const h = runPortfolio({ ...base, end: last, entriesEnd: `${year}-12-31` });
      rows.push({
        year,
        macd: `${fast}/${slowPeriod}/${signal}`,
        ret: r.returnPct,
        yearEndRule: year < Number(last.slice(0, 4)) ? ((r.realizedNet + y.sold + y.afterWait) / CAPITAL) * 100 : null,
        dd: r.maxDrawdownPct,
        closed: r.closedCount,
        open: r.openAtEndCount,
        holdRet: h.returnPct,
        holdUnrealized: h.openUnrealized,
        holdOpen: h.openAtEnd.map((o) => ({ symbol: o.symbol, unrealized: o.unrealized })),
      });
    }
    process.stderr.write(`${year} done\n`);
  }
  const json = arg("--json");
  if (json) fs.writeFileSync(json, `${JSON.stringify(rows)}\n`);
  else console.log(JSON.stringify(rows));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
