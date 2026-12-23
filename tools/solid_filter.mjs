#!/usr/bin/env node
// Picks "solid" ETFs and stocks per pool from tools/universes/solid-pool.csv, using only D1 closes before each selection date.
// Writes tools/universes/solid-selections.csv per date and pool: the scored pick, a volatility-only pick for comparison, and every eligible candidate.
//   node tools/solid_filter.mjs [2017-01-01 2020-01-01 ...]
import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import { cleanBars } from "./ladder_portfolio_backtest.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DBS = ["market.db", "wide-eur-usd.db", "universe-100.db", "my-lists.db"].map(f => new DatabaseSync(path.join(ROOT, "data", f), { readOnly: true }));
const POOL = path.join(ROOT, "tools/universes/solid-pool.csv"), OUT = path.join(ROOT, "tools/universes/solid-selections.csv");
const DATES = process.argv.slice(2).length ? process.argv.slice(2) : ["2017-01-01", "2020-01-01", "2022-01-01", "2025-01-01"];
const SIZE = 10, MAX_YEARS = 10, MIN_YEARS = 3, MA_BARS = 1502, MAX_GAP_DAYS = 30, MAX_STALE = 0.1, GATE = 0.25, SAME = 0.97;
const CAPS = { sector: 2, thematic: 2, "single-country": 3 }, STOCK_SECTOR_CAP = 3;
const DAY = 864e5;

const cells = l => [...l.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,]*)/g)].map(m => m[1].startsWith('"') ? m[1].slice(1, -1).replace(/""/g, '"') : m[1]);
const csv = t => { const [h, ...r] = t.trim().split("\n"); const k = cells(h); return r.map(l => Object.fromEntries(cells(l).map((v, i) => [k[i], v]))); };
const pool = csv(fs.readFileSync(POOL, "utf8"));

// Several databases can hold the same symbol; the longest series wins.
const closes = s => {
  let best = [];
  for (const db of DBS) {
    const r = db.prepare("select ts as time, open, high, low, close from bars where timeframe='d1' and symbol=? order by ts").all(s);
    if (r.length > best.length) best = r;
  }
  // A listing's first days are often misprinted (one S&P 500 ETF opens with a -14% week its twins don't show).
  return cleanBars(best.map(x => ({ ...x }))).bars.slice(20).map(b => [b.time * 1000, b.close]);
};
const series = Object.fromEntries(pool.map(p => [p.symbol, closes(p.symbol)]));
// The mixed pool ranks ETFs and stocks of both regions together; it keeps only names with an H1 series so the page's H1 and D1 runs hold the same members.
const H1 = new Set(DBS[0].prepare("select distinct symbol from bars where timeframe='h1'").all().map(r => r.symbol));
const POOLS = [["USETF", p => p.region === "US" && p.type === "ETF"], ["EUETF", p => p.region === "EU" && p.type === "ETF"],
  ["USSTOCK", p => p.region === "US" && p.type === "STOCK"], ["EUSTOCK", p => p.region === "EU" && p.type === "STOCK"], ["MIX", p => H1.has(p.symbol), 20]];

const rank = (vals, asc) => { const o = vals.map((v, i) => [v, i]).sort((a, b) => asc ? a[0] - b[0] : b[0] - a[0]); const r = []; o.forEach(([, i], k) => r[i] = k); return r; };
const std = a => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };

// Length-neutral measures, so a 3-year and a 10-year history compete on equal terms.
function metrics(sym, asof) {
  const t1 = Date.parse(asof), t0 = t1 - MAX_YEARS * 365.25 * DAY;
  // The D1 strategy (70/1500) trades an instrument only once its slow MA has data; a pick that cannot trade at the start holds its share as idle cash.
  if (series[sym].filter(([t]) => t < t1).length < MA_BARS) return null;
  const b = series[sym].filter(([t]) => t >= t0 && t < t1);
  if (b.length < 2) return null;
  const span = (b.at(-1)[0] - b[0][0]) / DAY;
  if (span < MIN_YEARS * 365.25 - 60) return null;
  if ((t1 - b.at(-1)[0]) / DAY > MAX_GAP_DAYS) return null;
  for (let i = 1; i < b.length; i++) if ((b[i][0] - b[i - 1][0]) / DAY > MAX_GAP_DAYS) return null;
  // Repeated closes mean an illiquid or badly fed listing whose volatility and drawdowns read too low.
  let stale = 0; for (let i = 1; i < b.length; i++) if (b[i][1] === b[i - 1][1]) stale++;
  if (stale / b.length > MAX_STALE) return null;
  const r = b.slice(1).map(([, c], i) => Math.log(c / b[i][1]));
  let pk = b[0][1], dd2 = 0, mdd = 0, uwStart = b[0][0], uwMax = 0;
  for (const [t, c] of b) {
    if (c >= pk) { pk = c; uwStart = t; }
    const d = c / pk - 1; dd2 += d * d; mdd = Math.min(mdd, d); uwMax = Math.max(uwMax, t - uwStart);
  }
  let pos = 0, n = 0;
  for (let i = 252; i < b.length; i++) { n++; if (b[i][1] > b[i - 252][1]) pos++; }
  return {
    ulcer: 100 * Math.sqrt(dd2 / b.length), pos12: n ? pos / n : 0, down: 100 * Math.sqrt(r.reduce((a, x) => a + Math.min(x, 0) ** 2, 0) / r.length * 252),
    uw: uwMax / DAY / span, vol: 100 * std(r) * Math.sqrt(252), mdd: 100 * mdd, years: span / 365.25, wk: weekly(b),
  };
}

// Weekly returns keyed by week number: the databases stamp a day at different hours, and venues close at different times.
function weekly(b) {
  const last = new Map(); for (const [t, c] of b) last.set(Math.floor((t / DAY + 3) / 7), c);
  const k = [...last.keys()], m = new Map(); for (let i = 1; i < k.length; i++) if (k[i] === k[i - 1] + 1) m.set(k[i], Math.log(last.get(k[i]) / last.get(k[i - 1])));
  return m;
}

const corr = (a, b) => {
  const x = [], y = []; for (const [t, v] of a.wk) if (b.wk.has(t)) { x.push(v); y.push(b.wk.get(t)); }
  if (x.length < 52) return 0;
  const mx = x.reduce((s, v) => s + v, 0) / x.length, my = y.reduce((s, v) => s + v, 0) / y.length;
  let sxy = 0, sxx = 0, syy = 0; for (let i = 0; i < x.length; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
};

// One ETF per index family (an index with its screened and ESG variants); correlation catches the same stock on two venues. Caps keep sector and country bets small.
function pick(cands, size) {
  const out = [], used = {};
  for (const c of cands) {
    if (out.length >= size) break;
    const cap = c.type === "ETF" ? CAPS[c.kind] : STOCK_SECTOR_CAP;
    const key = c.type === "ETF" ? (c.kind === "thematic" ? "sector" : c.kind) : c.kind;
    if (cap !== undefined && (used[key] || 0) >= cap) continue;
    if (c.family && out.some(o => o.family === c.family)) continue;
    if (out.some(o => corr(o.m, c.m) > SAME)) continue;
    out.push(c); used[key] = (used[key] || 0) + 1;
  }
  return out;
}

const rows = [];
for (const asof of DATES) for (const [name, inPool, size = SIZE] of POOLS) {
  const cands = pool.filter(inPool).map(p => ({ ...p, m: metrics(p.symbol, asof) })).filter(c => c.m);
  const ru = rank(cands.map(c => c.m.ulcer), true), rw = rank(cands.map(c => c.m.uw), true);
  const cut = Math.ceil(cands.length * (1 - GATE));
  const gated = cands.filter((c, i) => ru[i] < cut && rw[i] < cut);
  const a = rank(gated.map(c => c.m.ulcer), true), b = rank(gated.map(c => c.m.pos12), false), d = rank(gated.map(c => c.m.down), true), u = rank(gated.map(c => c.m.uw), true);
  gated.forEach((c, i) => c.score = (a[i] + b[i] + d[i] + u[i]) / 4);
  const scored = pick([...gated].sort((x, y) => x.score - y.score || x.m.vol - y.m.vol), size);
  const volOnly = pick([...cands].sort((x, y) => x.m.vol - y.m.vol), size);
  for (const [method, list] of [["score", scored], ["vol", volOnly], ["pool", cands]]) list.forEach((c, k) => rows.push([asof, name, method, k + 1, c.symbol, c.name, c.kind,
    c.m.years.toFixed(1), c.m.ulcer.toFixed(2), (100 * c.m.pos12).toFixed(0), c.m.down.toFixed(1), (100 * c.m.uw).toFixed(0), c.m.vol.toFixed(1), c.m.mdd.toFixed(1)]));
  console.log(asof, name, `pool ${cands.length}, gated ${gated.length}, picked ${scored.length}/${volOnly.length}`);
}
const q = v => /[",]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
fs.writeFileSync(OUT, ["asof,pool,method,rank,symbol,name,kind,years,ulcer,pos12_pct,downvol,underwater_pct,vol,maxdd", ...rows.map(r => r.map(q).join(","))].join("\n") + "\n");
