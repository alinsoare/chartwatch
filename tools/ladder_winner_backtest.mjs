#!/usr/bin/env node
/**
 * One €40k account per year in which every day only the strategy with the best trailing return may open new ladders.
 * Each strategy also runs a standalone €40k shadow account from the start of the previous year; its score is the
 * shadow equity change over the last SCORE_DAYS trading days, read before the day's bars. A ladder follows the rules
 * of the strategy that opened it until it closes.
 *
 * Usage: node tools/ladder_winner_backtest.mjs [--years 2023,2024,2025,2026] [--score-days 126] [--json out.json]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { loadSeries, parseSizing, readCatalog, readSymbolList, runPortfolio } from "./ladder_portfolio_backtest.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const CAPITAL = 40000;
const LIST = path.join(ROOT, "tools", "universes", "diversified-91.csv");
const FAV = "pct:8/13/21";

export const STRATEGIES = [
  { name: "macd-limit", sizing: parseSizing("pct:8/13/21@8/8/8"), entryMode: "macd-limit" },
  { name: "scaled-prev", sizing: parseSizing(FAV), entryMode: "swing-hh-hl", ladder: "scaled-prev" },
  { name: "psar", sizing: parseSizing(FAV), exitMode: "psar" },
  { name: "half", sizing: parseSizing("pct:4/6.5/10.5"), maxOpen: 20 },
];

/** Score of a shadow equity curve on `day`: change over the scoreDays bars ending the last day before it, or null. */
export function trailingReturn(curve, day, scoreDays) {
  let lo = 0;
  let hi = curve.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (curve[mid][0] < day) lo = mid + 1;
    else hi = mid;
  }
  const k = lo - 1;
  if (k < scoreDays) return null;
  return curve[k][1] / curve[k - scoreDays][1] - 1;
}

export function runYear({ year, series, strategies = STRATEGIES, scoreDays = 126, capital = CAPITAL }) {
  const shadowStart = `${year - 1}-01-01`;
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const shadows = new Map(strategies.map((st) => [st.name, runPortfolio({ series, ...st, capital, start: shadowStart, end })]));
  const wins = Object.fromEntries(strategies.map((st) => [st.name, 0]));
  let idle = 0;
  const winnerAt = (day) => {
    let best = null;
    let bestScore = -Infinity;
    for (const st of strategies) {
      const score = trailingReturn(shadows.get(st.name).equityCurve, day, scoreDays);
      if (score !== null && score > bestScore) {
        best = st.name;
        bestScore = score;
      }
    }
    if (best === null) idle += 1;
    else wins[best] += 1;
    return best;
  };
  const r = runPortfolio({ series, strategies, winnerAt, capital, start, end });
  const standalone = Object.fromEntries(
    strategies.map((st) => {
      const s = runPortfolio({ series, ...st, capital, start, end });
      return [st.name, { ret: s.returnPct, dd: s.maxDrawdownPct }];
    }),
  );
  const opened = {};
  for (const c of r.closed) opened[c.symbol] = (opened[c.symbol] ?? 0) + 1;
  return { year, from: r.from, to: r.to, ret: r.returnPct, dd: r.maxDrawdownPct, closed: r.closedCount, open: r.openAtEndCount, blocked: r.blocked, wins, idle, standalone };
}

function main() {
  const arg = (n) => {
    const k = process.argv.indexOf(n);
    return k >= 0 ? process.argv[k + 1] : null;
  };
  const years = (arg("--years") ?? "2023,2024,2025,2026").split(",").map(Number);
  const scoreDays = Number(arg("--score-days") ?? 126);
  const db = new DatabaseSync(path.join(ROOT, "data", "universe-100.db"), { readOnly: true });
  const symbols = readSymbolList(LIST);
  const catalog = readCatalog();
  const out = [];
  for (const year of years) {
    const { series } = loadSeries(db, symbols, `${year - 1}-01-01`, catalog, { swing: true });
    const r = runYear({ year, series, scoreDays });
    out.push(r);
    const sa = Object.entries(r.standalone).map(([k, v]) => `${k} ${v.ret.toFixed(1)}%`).join(", ");
    const w = Object.entries(r.wins).map(([k, v]) => `${k} ${v}`).join(", ");
    console.log(`${year}: ${r.ret.toFixed(1)}% DD ${r.dd.toFixed(1)}% closed ${r.closed} open ${r.open} | standalone ${sa} | winner days ${w}${r.idle ? `, none ${r.idle}` : ""}`);
  }
  const json = arg("--json");
  if (json) fs.writeFileSync(json, `${JSON.stringify(out, null, 1)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
