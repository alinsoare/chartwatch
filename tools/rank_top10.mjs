#!/usr/bin/env node
/** Writes one universe CSV per year: the 10 ETFs and 10 stocks with the highest median daily traded value
 *  (close x volume) in the previous calendar year, among wide-eur-usd instruments with bars before 2015-02-01.
 *  Volume is the only size proxy in the data; the previous year keeps the ranking free of look-ahead.
 *  Usage: node tools/rank_top10.mjs --out <dir> [--years 2015..2026] [--n 10] */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const opt = (n, d) => {
  const k = process.argv.indexOf(n);
  return k >= 0 ? process.argv[k + 1] : d;
};
const out = path.resolve(opt("--out"));
const N = Number(opt("--n", 10));
const [y0, y1] = opt("--years", "2015..2026").split("..").map(Number);
const csv = fs.readFileSync("tools/universes/wide-eur-usd.csv", "utf8").trim().split("\n");
const meta = new Map();
for (const line of csv.slice(1)) {
  const c = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((x) => x.replace(/,$/, "").replace(/^"|"$/g, ""));
  meta.set(c[0], { name: c[1], type: c[2], exchange: c[3], currency: c[4], source: c[5], line });
}
const db = new DatabaseSync("data/wide-eur-usd.db", { readOnly: true });
const first = new Map(db.prepare("select symbol, min(ts) f from bars where timeframe='d1' group by symbol").all().map((r) => [r.symbol, r.f]));
const cutoff = Date.parse("2015-02-01") / 1000;
const pool = [...meta.keys()].filter((s) => first.has(s) && first.get(s) < cutoff && ["ETF", "STOCK"].includes(meta.get(s).type));
const norm = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\b(inc|corp|corporation|ltd|plc|sa|se|ag|nv|co|the|class|ucits|etf|acc|dist)\b/g, "").trim();
const med = (a) => (a.length ? a.sort((x, y) => x - y)[a.length >> 1] : 0);
fs.mkdirSync(out, { recursive: true });
const summary = {};
for (let y = y0; y <= y1; y++) {
  const a = Date.parse(`${y - 1}-01-01`) / 1000;
  const b = Date.parse(`${y}-01-01`) / 1000;
  const scored = [];
  for (const s of pool) {
    const rows = db.prepare("select close, volume from bars where symbol=? and timeframe='d1' and ts>=? and ts<?").all(s, a, b);
    if (rows.length < 150) continue;
    scored.push({ s, ...meta.get(s), tv: med(rows.filter((r) => r.volume > 0).map((r) => r.close * r.volume)) });
  }
  const pick = (type) => {
    const seen = new Set();
    const res = [];
    for (const r of scored.filter((x) => x.type === type).sort((p, q) => q.tv - p.tv)) {
      const k = norm(r.name);
      if (seen.has(k) || r.tv <= 0) continue;
      seen.add(k);
      res.push(r);
      if (res.length === N) break;
    }
    return res;
  };
  const chosen = [...pick("ETF"), ...pick("STOCK")];
  fs.writeFileSync(path.join(out, `top-${y}.csv`), `${csv[0]}\n${chosen.map((r) => r.line).join("\n")}\n`);
  summary[y] = chosen.map((r) => r.s);
}
console.log(JSON.stringify({ pool: pool.length, summary }, null, 0));
