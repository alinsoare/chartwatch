#!/usr/bin/env node
/**
 * Exit rules on the lump-sum setup of lump_rules_backtest.mjs (EUR 20k of cash per ETF, whole amount per entry).
 *
 *   node tools/lump_exits_backtest.mjs --db data/wide-eur-usd.db --symbols SXR8.DE,EUNL.DE --start 2020-01-01 --out file.json
 */
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { loadSeries, readCatalog } from "./ladder_portfolio_backtest.mjs";
import { ENTRY_NAMES } from "./monthly_dca_lots_backtest.mjs";
import { runLump, runHeld } from "./lump_rules_backtest.mjs";

export const EXITS = [
  ["hold", null],
  ["tp:25", "TP 25% net"],
  ["tp:40", "TP 40% net"],
  ["atr:2", "ATR trail 2"],
  ["atr:3", "ATR trail 3"],
  ["atr:4", "ATR trail 4"],
  ["atr-arm:25:2.5", "TP 25% armed, then ATR trail 2.5"],
  ["psar", "Parabolic SAR flip"],
  ["sma:50", "Close below SMA 50"],
  ["sma:100", "Close below SMA 100"],
  ["sma:200", "Close below SMA 200"],
  ["cross:20:50", "SMA 20 below SMA 50"],
  ["cross:50:200", "SMA 50 below SMA 200 (death cross)"],
  ["trail:10", "Trailing stop 10%"],
  ["trail:15", "Trailing stop 15%"],
  ["trail:20", "Trailing stop 20%"],
  ["trail:30", "Trailing stop 30%"],
  ["stop:10", "Stop-loss 10%"],
  ["stop:20", "Stop-loss 20%"],
  ["tp:25+stop:10", "TP 25% or stop-loss 10%"],
  ["tp:25+stop:20", "TP 25% or stop-loss 20%"],
  ["tp:25+trail:15", "TP 25% or trailing stop 15%"],
];

const opt = (n, d = null) => {
  const k = process.argv.indexOf(n);
  return k >= 0 ? process.argv[k + 1] : d;
};
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const db = new DatabaseSync(path.resolve(opt("--db")), { readOnly: true });
  const symbols = opt("--symbols").split(",");
  const start = opt("--start");
  const each = Number(opt("--each", 20000));
  const { series } = loadSeries(db, symbols, "2010-01-01", readCatalog(), { swing: false, dropTriggers: [] });
  const rows = [];
  for (const gate of [null, "ma50-200"]) for (const reinvest of [false, true]) for (const entry of ENTRY_NAMES) for (const [exit] of EXITS) {
    rows.push({ gate, reinvest, entry, exit, ...runLump({ series, symbols, start, each, tranche: each, entry, exit: exit === "hold" ? null : exit, tpPct: null, reinvest, gate }) });
  }
  const held = { total: runHeld({ series, symbols, start, each }) };
  for (const s of symbols) held[s] = runHeld({ series, symbols: [s], start, each: each * symbols.length });
  fs.writeFileSync(path.resolve(opt("--out")), JSON.stringify({ start, each, symbols, exits: EXITS, entries: ENTRY_NAMES, rows, held }));
  console.log(rows.length, JSON.stringify(held.total));
}
