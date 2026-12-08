#!/usr/bin/env node
/**
 * R1-only ladders (one rung, fixed net TP, no stop-loss) under every entry rule, one fresh €40k account per year,
 * for the alphabetical order and the YTD order with new R1s kept to the weakest N% by YTD.
 *
 * Usage: node tools/r1_only_backtest.mjs [--years 2023,2024,2025,2026] [--sizing pct:2@21] [--json out.json]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { loadSeries, parseSizing, readCatalog, readSymbolList, runPortfolio } from "./ladder_portfolio_backtest.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CAPITAL = 40000;
const LIST = path.join(ROOT, "tools", "universes", "diversified-91.csv");
export const ENTRIES = ["score", "candle", "confirm", "macd", "macd-limit", "monthly", "score:3", "score+candle:2", "swing-hh", "swing-hh-hl"];
export const ORDERS = [
  { id: "alpha", fundingRank: null, bottomPct: null },
  { id: "ytd", fundingRank: "ytd", bottomPct: null },
  ...[100, 95, 90, 66, 50, 33].map((p) => ({ id: `bottom${p}`, fundingRank: "ytd", bottomPct: p })),
];

const arg = (n) => {
  const k = process.argv.indexOf(n);
  return k >= 0 ? process.argv[k + 1] : null;
};

function main() {
  const years = (arg("--years") ?? "2023,2024,2025,2026").split(",").map(Number);
  const sizing = parseSizing(arg("--sizing") ?? "pct:2@21");
  const db = new DatabaseSync(path.join(ROOT, "data", "universe-100.db"), { readOnly: true });
  const symbols = readSymbolList(LIST);
  const catalog = readCatalog();
  const rows = [];
  for (const year of years) {
    const start = `${year}-01-01`;
    const { series } = loadSeries(db, symbols, start, catalog, { swing: true });
    for (const entry of ENTRIES) {
      for (const o of ORDERS) {
        const r = runPortfolio({ series, sizing, capital: CAPITAL, start, end: `${year}-12-31`, entryMode: entry, fundingRank: o.fundingRank, bottomPct: o.bottomPct });
        rows.push({ year, entry, order: o.id, ret: r.returnPct, dd: r.maxDrawdownPct, closed: r.closedCount, open: r.openAtEndCount, real: r.realizedNet, unreal: r.openUnrealized });
      }
    }
    process.stderr.write(`${year} done\n`);
  }
  const json = arg("--json");
  if (json) fs.writeFileSync(json, `${JSON.stringify(rows)}\n`);
  else console.log(JSON.stringify(rows));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
