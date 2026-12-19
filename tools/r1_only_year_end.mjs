#!/usr/bin/env node
/**
 * R1-only ladders (see r1_only_backtest.mjs) with a year-end rule: on the last trading day of the tested year every open
 * ladder in profit is sold at the close (tax on the gain), every ladder at a loss gets its take-profit moved to its
 * entry price and waits. Reports how long after the year end each waiting ladder takes to touch it, from the later bars.
 * A year whose end is past the last bar cannot be measured.
 *
 * Usage: node tools/r1_only_year_end.mjs [--years 2023,2024,2025] [--sizing pct:2@21] [--json out.json]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { dayKey, loadSeries, parseSizing, readCatalog, readSymbolList, runPortfolio } from "./ladder_portfolio_backtest.mjs";
import { defaultSettings } from "../web/reports/settings.js";
import { ENTRIES } from "./r1_only_backtest.mjs";
import { yearEnd } from "./year_end_rule.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CAPITAL = 40000;
const LIST = path.join(ROOT, "tools", "universes", "diversified-91.csv");
const arg = (n) => {
  const k = process.argv.indexOf(n);
  return k >= 0 ? process.argv[k + 1] : null;
};

function main() {
  const years = (arg("--years") ?? "2023,2024,2025").split(",").map(Number);
  const sizing = parseSizing(arg("--sizing") ?? "pct:2@21");
  const taxRate = defaultSettings().taxRate;
  const db = new DatabaseSync(path.join(ROOT, "data", "universe-100.db"), { readOnly: true });
  const symbols = readSymbolList(LIST);
  const catalog = readCatalog();
  const rows = [];
  for (const year of years) {
    const start = `${year}-01-01`;
    const { series } = loadSeries(db, symbols, start, catalog, { swing: true });
    for (const entry of ENTRIES) {
      const r = runPortfolio({ series, sizing, capital: CAPITAL, start, end: `${year}-12-31`, entryMode: entry, collectLegs: true });
      const y = yearEnd(r.openAtEnd, series, r.to, taxRate);
      rows.push({ year, entry, real: r.realizedNet, unreal: r.openUnrealized, sold: y.sold, marked: y.marked, afterWait: y.afterWait, waits: y.waits, neverHit: y.neverHit, losers: y.losers, winners: y.winners });
    }
    process.stderr.write(`${year} done\n`);
  }
  const json = arg("--json");
  if (json) fs.writeFileSync(json, `${JSON.stringify(rows)}\n`);
  else console.log(JSON.stringify(rows));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
