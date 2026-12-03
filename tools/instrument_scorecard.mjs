#!/usr/bin/env node
// Ranks catalog instruments on data before --as-of only, picks a correlation-capped
// top set, then runs the shared-cash ladder backtest after --as-of to check whether
// the pick beats the full catalog, the watchlist and random sets of the same size.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dayKey, loadSeries, parseEntry, parseExit, parseSizing, readCatalog, readWatchlist, runPortfolio } from "./ladder_portfolio_backtest.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DAY_S = 86_400;
const TRADING_DAYS = 252;
const LEVERAGED = /leveraged|inverse|\bshort\b|\b[2-9]x\b|ultra/i;

export const DEFAULTS = {
  asOf: "2025-12-03",
  signalsFrom: "2023-12-03",
  end: null,
  top: 20,
  corr: 0.85,
  volMin: 15,
  volMax: 35,
  atrMin: 1,
  atrMax: 2.5,
  maxDd: -40,
  minYears: 3,
  minSignals: 4,
  horizon: 120,
  tpNetPct: 8,
  r2Pct: -23.6,
  random: 50,
  seed: 1,
  capitals: [10000, 20000],
  sizing: "pct:8/13/21",
  exit: "tp",
  entry: "score",
};

const shiftYears = (day, years) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + years);
  return d.toISOString().slice(0, 10);
};

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function annualVolPct(closes) {
  const r = [];
  for (let i = 1; i < closes.length; i++) if (closes[i] > 0 && closes[i - 1] > 0) r.push(Math.log(closes[i] / closes[i - 1]));
  if (r.length < 2) return null;
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  const variance = r.reduce((a, b) => a + (b - mean) ** 2, 0) / (r.length - 1);
  return Math.sqrt(variance * TRADING_DAYS) * 100;
}

export function maxDrawdownPct(closes) {
  let peak = -Infinity;
  let worst = 0;
  for (const c of closes) {
    peak = Math.max(peak, c);
    worst = Math.min(worst, (c / peak - 1) * 100);
  }
  return worst;
}

// One signal at a time: the next one is only taken after the previous resolves,
// matching a single open ladder per instrument. Only signals with a full horizon
// before the cutoff count, so no outcome leaks past --as-of.
export function signalStats(bars, entry, fromIndex, cutoffIndex, { horizon, tpNetPct, r2Pct, taxRate = 0.1 }) {
  const out = { signals: 0, hits: 0, r2Touches: 0, days: [] };
  const maxDays = Math.round((horizon * 365) / TRADING_DAYS);
  for (let i = fromIndex; i + horizon <= cutoffIndex; i++) {
    if (!entry[i]) continue;
    const c = bars[i].close;
    const tp = c * (1 + tpNetPct / 100 / (1 - taxRate));
    const r2 = c * (1 + r2Pct / 100);
    let touchedR2 = false;
    let hitAt = -1;
    for (let j = i + 1; j <= i + horizon; j++) {
      if (bars[j].low <= r2) touchedR2 = true;
      if (bars[j].high >= tp) {
        hitAt = j;
        break;
      }
    }
    out.signals++;
    if (touchedR2) out.r2Touches++;
    if (hitAt >= 0) {
      out.hits++;
      out.days.push(Math.round((bars[hitAt].time - bars[i].time) / DAY_S));
    } else out.days.push(maxDays);
    i = hitAt >= 0 ? hitAt : i + horizon;
  }
  return {
    signals: out.signals,
    hitRate: out.signals ? out.hits / out.signals : null,
    r2Rate: out.signals ? out.r2Touches / out.signals : null,
    medianDays: median(out.days),
  };
}

export function scoreOf({ hitRate, medianDays, r2Rate }) {
  if (hitRate == null || medianDays == null) return null;
  return (hitRate / Math.max(medianDays, 5)) * 100 * (1 - r2Rate);
}

export function correlation(a, b) {
  const keys = [...a.keys()].filter((k) => b.has(k));
  if (keys.length < 60) return null;
  const x = keys.map((k) => a.get(k));
  const y = keys.map((k) => b.get(k));
  const mx = x.reduce((s, v) => s + v, 0) / x.length;
  const my = y.reduce((s, v) => s + v, 0) / y.length;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < x.length; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
    syy += (y[i] - my) ** 2;
  }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}

// Greedy: best score first, skipping anything too correlated with a pick already made.
export function selectTop(rows, returnsBySymbol, top, cap) {
  const picked = [];
  const skipped = [];
  for (const row of [...rows].sort((a, b) => b.score - a.score)) {
    if (picked.length >= top) break;
    const clash = picked.find((p) => (correlation(returnsBySymbol.get(row.symbol), returnsBySymbol.get(p.symbol)) ?? 0) >= cap);
    if (clash) skipped.push({ symbol: row.symbol, with: clash.symbol });
    else picked.push(row);
  }
  return { picked, skipped };
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sample(list, n, rand) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

export function scorecard(series, catalog, o) {
  const volFrom = shiftYears(o.asOf, -2);
  const ddFrom = shiftYears(o.asOf, -5);
  const rows = [];
  const returnsBySymbol = new Map();
  for (const [symbol, s] of series) {
    const { bars, atr, entry } = s;
    const cutoff = bars.findIndex((b) => dayKey(b.time) >= o.asOf);
    const lastIdx = (cutoff < 0 ? bars.length : cutoff) - 1;
    if (lastIdx < 1) continue;
    const pre = bars.slice(0, lastIdx + 1);
    const days = pre.map((b) => dayKey(b.time));
    const volBars = pre.filter((_, i) => days[i] >= volFrom);
    const returns = new Map();
    for (let i = 1; i < volBars.length; i++) returns.set(dayKey(volBars[i].time), Math.log(volBars[i].close / volBars[i - 1].close));
    returnsBySymbol.set(symbol, returns);
    const atrPct = median(
      pre.map((b, i) => (days[i] >= volFrom && atr[i] != null && b.close > 0 ? (atr[i] / b.close) * 100 : null)).filter((v) => v != null),
    );
    const meta = catalog.get(symbol) ?? {};
    const sigFrom = Math.max(0, bars.findIndex((b) => dayKey(b.time) >= o.signalsFrom));
    const sig = signalStats(bars, entry, sigFrom, lastIdx, o);
    const row = {
      symbol,
      name: meta.name ?? "",
      currency: meta.currency ?? "",
      assetClass: meta.assetClass ?? "",
      years: (pre[lastIdx].time - pre[0].time) / DAY_S / 365.25,
      volPct: annualVolPct(volBars.map((b) => b.close)),
      atrPct,
      maxDdPct: maxDrawdownPct(pre.filter((_, i) => days[i] >= ddFrom).map((b) => b.close)),
      leveraged: LEVERAGED.test(meta.name ?? ""),
      ...sig,
    };
    row.score = scoreOf(row);
    row.fails = failures(row, o);
    rows.push(row);
  }
  return { rows, returnsBySymbol };
}

function failures(r, o) {
  const f = [];
  const volOk = r.volPct != null && r.volPct >= o.volMin && r.volPct <= o.volMax;
  const atrOk = r.atrPct != null && r.atrPct >= o.atrMin && r.atrPct <= o.atrMax;
  if (!volOk && !atrOk) f.push("volatility");
  if (r.maxDdPct < o.maxDd) f.push("drawdown");
  if (r.years < o.minYears) f.push("history");
  if (r.leveraged) f.push("leveraged");
  if (r.signals < o.minSignals) f.push("signals");
  return f;
}

function parseArgs(argv) {
  const o = { ...DEFAULTS, db: path.join(ROOT, "data", "market.db"), csv: null, json: false };
  const num = new Set(["top", "corr", "volMin", "volMax", "atrMin", "atrMax", "maxDd", "minYears", "minSignals", "horizon", "random", "seed"]);
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, "").replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (key === "json") o.json = true;
    else if (key === "capital") o.capitals = argv[++i].split(",").map(Number);
    else if (key in o) o[key] = num.has(key) ? Number(argv[++i]) : argv[++i];
    else throw new Error(`Unknown argument ${argv[i]}`);
  }
  return o;
}

const f = (n, d = 1) => (n == null || Number.isNaN(n) ? "" : n.toFixed(d));

function toCsv(rows, pickedSet) {
  const cols = ["rank", "symbol", "name", "currency", "assetClass", "years", "volPct", "atrPct", "maxDdPct", "signals", "hitRate", "medianDays", "r2Rate", "score", "fails", "picked"];
  const esc = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const lines = rows.map((r, i) =>
    [i + 1, r.symbol, r.name, r.currency, r.assetClass, f(r.years), f(r.volPct), f(r.atrPct, 2), f(r.maxDdPct), r.signals, f(r.hitRate, 2), f(r.medianDays, 0), f(r.r2Rate, 2), f(r.score, 2), r.fails.join(" "), pickedSet.has(r.symbol) ? "yes" : ""]
      .map(esc)
      .join(","),
  );
  return `${cols.join(",")}\n${lines.join("\n")}\n`;
}

function summarize(r) {
  return { returnPct: r.returnPct, maxDrawdownPct: r.maxDrawdownPct, closed: r.closedCount, realizedNet: r.realizedNet, openAtEnd: r.openAtEndCount, openUnrealized: r.openUnrealized, blocked: r.blocked };
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const sizing = parseSizing(o.sizing);
  parseExit(o.exit);
  parseEntry(o.entry);
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(o.db, { readOnly: true });
  const catalog = readCatalog();
  const universe = [...catalog].filter(([, c]) => c.enabled && c.instrumentType === "REAL").map(([t]) => t);
  const watchlist = new Set(readWatchlist());
  const { series } = loadSeries(db, [...new Set([...universe, ...watchlist])], o.signalsFrom, catalog);

  const { rows, returnsBySymbol } = scorecard(series, catalog, o);
  const ranked = [...rows].sort((a, b) => (a.fails.length > 0) - (b.fails.length > 0) || (b.score ?? -1) - (a.score ?? -1));
  const eligible = ranked.filter((r) => !r.fails.length && r.score != null);
  const { picked, skipped } = selectTop(eligible, returnsBySymbol, o.top, o.corr);
  const pickedSet = new Set(picked.map((r) => r.symbol));
  if (o.csv) fs.writeFileSync(o.csv, toCsv(ranked, pickedSet));

  const catalogSyms = universe.filter((s) => series.has(s));
  const sets = {
    picked: [...pickedSet],
    eligible: eligible.map((r) => r.symbol),
    rejected: catalogSyms.filter((s) => !eligible.some((r) => r.symbol === s)),
    catalog: catalogSyms,
    watchlist: [...watchlist].filter((s) => series.has(s)),
  };
  const subset = (syms) => new Map(syms.map((s) => [s, series.get(s)]));
  const run = (syms, capital) => summarize(runPortfolio({ series: subset(syms), sizing, capital, start: o.asOf, end: o.end, exitMode: o.exit, entryMode: o.entry }));

  const out = { options: o, counts: { scored: rows.length, eligible: eligible.length }, skipped, sets: {}, random: {} };
  for (const capital of o.capitals) {
    out.sets[capital] = Object.fromEntries(Object.entries(sets).map(([k, syms]) => [k, { n: syms.length, ...run(syms, capital) }]));
    const rand = mulberry32(o.seed);
    for (const [label, pool] of [["catalog", sets.catalog], ["eligible", sets.eligible]]) {
      const rets = [];
      for (let k = 0; k < o.random; k++) rets.push(run(sample(pool, picked.length, rand), capital).returnPct);
      const sorted = [...rets].sort((a, b) => a - b);
      const mine = out.sets[capital].picked.returnPct;
      out.random[`${capital}:${label}`] = {
        median: median(sorted),
        p10: sorted[Math.floor(0.1 * (sorted.length - 1))],
        p90: sorted[Math.ceil(0.9 * (sorted.length - 1))],
        pickedPercentile: (sorted.filter((v) => v < mine).length / sorted.length) * 100,
      };
    }
  }
  out.picked = picked.map(({ fails, ...r }) => r);

  if (o.json) {
    console.log(JSON.stringify(out, null, 2));
    return;
  }
  console.log(`Scored ${rows.length}, eligible ${eligible.length}, picked ${picked.length} (as of ${o.asOf}, corr cap ${o.corr})`);
  for (const r of picked) console.log(`  ${r.symbol.padEnd(10)} score ${f(r.score, 2).padStart(5)}  vol ${f(r.volPct).padStart(5)}%  dd ${f(r.maxDdPct).padStart(6)}%  hit ${f(r.hitRate, 2)}  med ${f(r.medianDays, 0).padStart(3)}d  ${r.name}`);
  if (skipped.length) console.log(`Skipped for correlation: ${skipped.map((s) => `${s.symbol}~${s.with}`).join(", ")}`);
  for (const capital of o.capitals) {
    console.log(`\nOut of sample ${o.asOf} →, capital ${capital}, ${o.sizing}, exit ${o.exit}, entry ${o.entry}`);
    for (const [k, r] of Object.entries(out.sets[capital])) console.log(`  ${k.padEnd(10)} n=${String(r.n).padStart(3)}  return ${f(r.returnPct).padStart(6)}%  maxDD ${f(r.maxDrawdownPct).padStart(6)}%  closed ${r.closed}  open ${r.openAtEnd}`);
    for (const label of ["catalog", "eligible"]) {
      const q = out.random[`${capital}:${label}`];
      console.log(`  random ${picked.length} of ${label}: median ${f(q.median)}%, p10 ${f(q.p10)}%, p90 ${f(q.p90)}%; picked at percentile ${f(q.pickedPercentile, 0)}`);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
