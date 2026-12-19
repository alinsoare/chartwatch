#!/usr/bin/env node
/**
 * Picks, for one calendar year, the stock whose daily closes best match each of five shapes: flat, V, inverted V,
 * declining and ascending. Writes one single-instrument list CSV per shape into --out.
 *
 * Usage: node tools/pick_shape_stocks.mjs --year 2025 [--list tools/universes/diversified-91.csv]
 *   [--db data/universe-100.db] [--out dir]
 * A stock is scored on the shape of its close path normalized to the year's first close: the template residual
 * (mean squared distance to the ideal path), with hard conditions so that, for example, a "V" must end near its start.
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const arg = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const year = Number(arg("--year", "2025"));
const list = path.resolve(arg("--list", "tools/universes/diversified-91.csv"));
const db = new DatabaseSync(path.resolve(arg("--db", "data/universe-100.db")), { readOnly: true });
const outDir = path.resolve(arg("--out", "."));

const parseCsv = (text) => {
  const rows = text.trim().split("\n").map((l) => { const out = []; let cur = "", q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === "," && !q) { out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out; });
  const head = rows.shift();
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
};
const stocks = parseCsv(fs.readFileSync(list, "utf8")).filter((r) => r.type === "STOCK");
const t0 = Date.parse(`${year}-01-01T00:00:00Z`) / 1000, t1 = Date.parse(`${year}-12-31T23:59:59Z`) / 1000;
const barsOf = db.prepare("select close from bars where symbol = ? and timeframe = 'd1' and ts between ? and ? order by ts");
const prior = db.prepare("select close from bars where symbol = ? and timeframe = 'd1' and ts < ? order by ts desc limit 1");

const templates = {
  flat: (t) => 1,
  v: (t) => (t < 0.5 ? 1 - 0.3 * (t / 0.5) : 0.7 + 0.3 * ((t - 0.5) / 0.5)),
  inverted: (t) => (t < 0.5 ? 1 + 0.3 * (t / 0.5) : 1.3 - 0.3 * ((t - 0.5) / 0.5)),
  declining: (t) => 1 - 0.3 * t,
  ascending: (t) => 1 + 0.3 * t,
};
const gates = {
  flat: (m) => Math.abs(m.ret) < 0.04 && m.hi - m.lo < 0.14,
  v: (m) => m.tMin > 0.3 && m.tMin < 0.7 && m.lo < 0.88 && m.ret > -0.05,
  inverted: (m) => m.tMax > 0.3 && m.tMax < 0.7 && m.hi > 1.12 && m.ret < 0.05,
  declining: (m) => m.ret < -0.15,
  ascending: (m) => m.ret > 0.2,
};

const scored = [];
for (const s of stocks) {
  const base = prior.get(s.symbol, t0)?.close;
  const closes = barsOf.all(s.symbol, t0, t1).map((r) => r.close);
  if (!base || closes.length < 200) continue;
  const path_ = closes.map((c) => c / base);
  const n = path_.length;
  const m = { ret: path_[n - 1] - 1, lo: Math.min(...path_), hi: Math.max(...path_), tMin: path_.indexOf(Math.min(...path_)) / n, tMax: path_.indexOf(Math.max(...path_)) / n };
  const tpl = (f) => path_.reduce((t, v, i) => t + (v - (f(i / (n - 1)) * (f === templates.flat ? 1 : 1))) ** 2, 0) / n;
  // Declining and ascending are compared with a fitted line so a stock with another slope still matches.
  const xs = path_.map((_, i) => i / (n - 1)), mx = 0.5, my = path_.reduce((a, b) => a + b) / n;
  const slope = xs.reduce((t, x, i) => t + (x - mx) * (path_[i] - my), 0) / xs.reduce((t, x) => t + (x - mx) ** 2, 0);
  const lineRes = path_.reduce((t, v, i) => t + (v - (my + slope * (xs[i] - mx))) ** 2, 0) / n;
  const res = { flat: tpl(templates.flat), v: tpl(templates.v), inverted: tpl(templates.inverted), declining: lineRes, ascending: lineRes };
  scored.push({ s, m, res, slope });
}
const picked = new Set();
const out = {};
for (const shape of ["flat", "v", "inverted", "declining", "ascending"]) {
  const cands = scored.filter((x) => gates[shape](x.m) && !picked.has(x.s.symbol)).sort((a, b) => a.res[shape] - b.res[shape]);
  if (!cands.length) { console.log(shape, "no match"); continue; }
  const c = cands[0];
  picked.add(c.s.symbol);
  out[shape] = c.s.symbol;
  const file = path.join(outDir, `shape-${shape}.csv`);
  fs.writeFileSync(file, `symbol,name,type,exchange,currency,source\n${["symbol", "name", "type", "exchange", "currency", "source"].map((k) => (c.s[k].includes(",") ? `"${c.s[k]}"` : c.s[k])).join(",")}\n`);
  console.log(`${shape.padEnd(10)} ${c.s.symbol.padEnd(9)} ${c.s.name.slice(0, 28).padEnd(28)} year ${(c.m.ret * 100).toFixed(1)}%  low ${((c.m.lo - 1) * 100).toFixed(0)}%  high ${((c.m.hi - 1) * 100).toFixed(0)}%  residual ${c.res[shape].toFixed(4)}`);
}
fs.writeFileSync(path.join(outDir, "shapes.json"), JSON.stringify({ year, picks: out }));
