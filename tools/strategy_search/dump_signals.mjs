#!/usr/bin/env node
// Per-bar ADR indicator readings from the ladder tool's own loadSeries, so adr_exits.py uses the same signals.
// node tools/strategy_search/dump_signals.mjs <out.json> SXRV.DE,QDVE.DE,...
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { loadSeries, readCatalog, dayKey } from "../ladder_portfolio_backtest.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const db = new DatabaseSync(path.join(root, "data", "market.db"), { readOnly: true });
const syms = process.argv[3].split(",");
const { series } = loadSeries(db, syms, "2011-01-01", readCatalog(), { swing: true, dropTriggers: [] });
const out = {};
for (const sym of syms) {
  const s = series.get(sym);
  out[sym] = s.bars.map((b, i) => ({
    d: dayKey(b.time), h: b.high, c: b.close,
    atr: s.atr[i] ?? null, psar: s.psarAbove[i] === true, bear: s.bearish[i] != null,
    mx: s.exit[i] === true, pk: s.exitPeak[i] >= 0 ? s.bars[s.exitPeak[i]].high : null,
    sc: s.score[i], ll: s.swing[i]?.lowerLowTime ?? null, bull: s.bullish[i] != null, mt: s.macd[i] === true,
  }));
}
fs.writeFileSync(process.argv[2], JSON.stringify(out));
