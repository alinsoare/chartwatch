#!/usr/bin/env node
/**
 * Each year, rank the instruments by a blend of prior-period return and TER, buy the top 10 equal-weight on the
 * first trading day and hold to the last bar. Score = (1 - w) * Z(prior return) - w * Z(TER), Z across the
 * instruments eligible that year. w = 0 is a pure return ranking.
 *
 * Usage: node tools/top10_blend_backtest.mjs --db data/my-lists.db --ter ter.json [--skip P500.DE,X.DE]
 *   [--years 2022,2023,2024,2025,2026] [--top 10] [--weights 0,0.25,0.5,0.75]
 * ter.json maps symbol -> { ter } in percent. Symbols without a TER are left out of the universe.
 *
 * Prices are raw closes, not the campaign's cleaned bars: an unadjusted split shows up as a one-day crash and
 * distorts the ranking and the returns (P500.DE reads -99% in 2025), so use --skip for such symbols.
 * An instrument is eligible in a year only if it has a bar on or before the start of the ranking window.
 * The last year runs to the newest bar in the database, not to 31 December.
 */
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";

const argOf = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const dbPath = argOf("--db");
const terPath = argOf("--ter");
if (!dbPath || !terPath) {
  console.error("usage: node tools/top10_blend_backtest.mjs --db <bars.db> --ter <ter.json> [--skip a,b]");
  process.exit(2);
}
const years = argOf("--years", "2022,2023,2024,2025,2026").split(",").map(Number);
const top = Number(argOf("--top", "10"));
const weights = argOf("--weights", "0,0.25,0.5,0.75").split(",").map(Number);
const skip = new Set(argOf("--skip", "").split(",").filter(Boolean));

const ters = JSON.parse(fs.readFileSync(terPath, "utf8"));
const universe = Object.entries(ters)
  .filter(([symbol, v]) => v.ter != null && !skip.has(symbol))
  .map(([symbol, v]) => ({ symbol, ter: v.ter }));

const con = new DatabaseSync(dbPath, { readOnly: true });
const epoch = (day) => Date.parse(`${day}T23:59:59Z`) / 1000;
const closeAt = con.prepare("select close from bars where symbol = ? and timeframe = 'd1' and ts <= ? order by ts desc limit 1");
const firstTs = con.prepare("select min(ts) as t from bars where symbol = ? and timeframe = 'd1'");
const lastTs = con.prepare("select max(ts) as t from bars where timeframe = 'd1'").get().t;
const lastDay = new Date(lastTs * 1000).toISOString().slice(0, 10);

const ret = (symbol, from, to) => {
  const a = closeAt.get(symbol, epoch(from))?.close;
  const b = closeAt.get(symbol, epoch(to))?.close;
  return a && b && firstTs.get(symbol).t <= epoch(from) ? b / a - 1 : null;
};
const zscores = (xs) => {
  const mean = xs.reduce((t, x) => t + x, 0) / xs.length;
  const sd = Math.sqrt(xs.reduce((t, x) => t + (x - mean) ** 2, 0) / xs.length) || 1;
  return xs.map((x) => (x - mean) / sd);
};
const mean = (rows) => (rows.reduce((t, r) => t + r.next, 0) / rows.length) * 100;

console.log(`${universe.length} instruments with a TER${skip.size ? `, skipping ${[...skip].join(",")}` : ""}`);
for (const [label, months] of [["12-month", 12], ["6-month", 6]]) {
  for (const w of weights) {
    const totals = { blend: 0, all: 0 };
    const lines = [];
    for (const year of years) {
      const end = year === years[years.length - 1] && lastDay < `${year}-12-31` ? lastDay : `${year}-12-31`;
      const rankFrom = months === 12 ? `${year - 2}-12-31` : `${year - 1}-06-30`;
      const rows = universe
        .map((u) => ({ ...u, next: ret(u.symbol, `${year - 1}-12-31`, end), prior: ret(u.symbol, rankFrom, `${year - 1}-12-31`) }))
        .filter((r) => r.next != null && r.prior != null);
      const zPrior = zscores(rows.map((r) => r.prior));
      const zTer = zscores(rows.map((r) => r.ter));
      rows.forEach((r, i) => (r.score = (1 - w) * zPrior[i] - w * zTer[i]));
      const picked = rows.slice().sort((a, b) => b.score - a.score).slice(0, top);
      const byReturn = rows.slice().sort((a, b) => b.prior - a.prior).slice(0, top);
      const out = byReturn.filter((r) => !picked.includes(r)).map((r) => r.symbol);
      const inn = picked.filter((r) => !byReturn.includes(r)).map((r) => r.symbol);
      lines.push(`  ${year} ${mean(picked).toFixed(1)}% (all ${mean(rows).toFixed(1)}%, ${rows.length} eligible)  out: ${out.join(",") || "-"}  in: ${inn.join(",") || "-"}`);
      totals.blend += mean(picked);
      totals.all += mean(rows);
    }
    console.log(`${label} return, TER weight ${w}: mean ${(totals.blend / years.length).toFixed(1)}% vs all held ${(totals.all / years.length).toFixed(1)}%`);
    console.log(lines.join("\n"));
  }
}
