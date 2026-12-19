#!/usr/bin/env node
// Share of each price shape per instrument type, 1-year and 6-month windows. Run from the repo root: node tools/shape_census.mjs
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync("data/universe-100.db", { readOnly: true });
const rows = fs.readFileSync("tools/universes/diversified-91.csv", "utf8").trim().split("\n").slice(1).map((l) => l.split(","));
const syms = rows.map((r) => ({ s: r[0], type: r[2] }));
const barsOf = db.prepare("select close from bars where symbol=? and timeframe='d1' and ts between ? and ? order by ts");
const prior = db.prepare("select close from bars where symbol=? and timeframe='d1' and ts < ? order by ts desc limit 1");
const T = (d) => Date.parse(d + "T00:00:00Z") / 1000;
const tri = (t) => 1 - Math.abs(2 * t - 1);
const bases = { ascending: (t) => t, declining: (t) => -t, v: (t) => -tri(t), inverted: (t) => tri(t) };
function classify(p) {
  const n = p.length, y = p.map((v) => v - 1);
  let best = null;
  for (const [k, f] of Object.entries(bases)) {
    const b = y.map((_, i) => f(i / (n - 1)));
    const a = y.reduce((t, v, i) => t + v * b[i], 0) / b.reduce((t, v) => t + v * v, 0);
    if (a <= 0) continue;
    const res = y.reduce((t, v, i) => t + (v - a * b[i]) ** 2, 0);
    if (!best || res < best.res) best = { k, a, res };
  }
  return !best || best.a < 0.05 ? "flat" : best.k;
}
const windows = [];
for (const y of [2022, 2023, 2024, 2025, 2026]) {
  windows.push({ g: "1y", l: `${y}`, a: `${y}-01-01`, b: `${y}-12-31`, min: 150 });
  windows.push({ g: "6m", l: `${y}H1`, a: `${y}-01-01`, b: `${y}-06-30`, min: 70 });
  windows.push({ g: "6m", l: `${y}H2`, a: `${y}-07-01`, b: `${y}-12-31`, min: 70 });
}
const cnt = {};
for (const w of windows) for (const { s, type } of syms) {
  const base = prior.get(s, T(w.a))?.close;
  const c = barsOf.all(s, T(w.a), T(w.b) + 86399).map((r) => r.close);
  if (!base || c.length < w.min) continue;
  const k = `${type}|${w.g}`;
  const shape = classify(c.map((v) => v / base));
  cnt[k] ??= {}; cnt[k][shape] = (cnt[k][shape] ?? 0) + 1;
  const kw = `${type}|${w.l}`; cnt[kw] ??= {}; cnt[kw][shape] = (cnt[kw][shape] ?? 0) + 1;
}
for (const [k, v] of Object.entries(cnt)) {
  const n = Object.values(v).reduce((a, b) => a + b, 0);
  console.log(k.padEnd(14), String(n).padStart(4), ["flat", "v", "inverted", "declining", "ascending"].map((s) => `${s} ${(((v[s] ?? 0) / n) * 100).toFixed(0)}%`).join("  "));
}
