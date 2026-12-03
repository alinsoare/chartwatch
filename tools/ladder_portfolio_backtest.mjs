#!/usr/bin/env node
/**
 * Portfolio ladder backtest: many instruments sharing one cash pool, comparing
 * static EUR rung sizing against %-of-basis sizing (docs/adr/0001).
 *
 * Usage: node tools/ladder_portfolio_backtest.mjs [--db data/market.db]
 *   [--universe watchlist|catalog] [--capital 10000] [--start 2023-12-01]
 *   [--end YYYY-MM-DD] [--sizing static,pct:3/5/8/13,...] [--json]
 *
 * Rules, per instrument (one ladder at a time):
 * - Entry: score >= 2 on the bar's close, scored on the most recent
 *   SCAN_BAR_CAP D1 bars like the live screener; filled at that close.
 * - Adds and take-profit come from computeLadders, exactly as in
 *   tools/ladder_backtest.mjs (add the rung's amount on its recommendation,
 *   close on TP reached, no stop-loss).
 * - A buy the cash pool cannot cover is skipped and counted as blocked.
 * - %-of-basis rung amounts are frozen at ladder open from
 *   basis = capital + cumulative realized net profit.
 * Within a day: closes first (freeing cash), then adds, then new entries.
 * Prices are taken in each instrument's quote currency with no FX conversion.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeLadders } from "../web/reports/ladder.js";
import { defaultSettings } from "../web/reports/settings.js";
import { scoreInstrument } from "../web/screener/score.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCAN_BAR_CAP = 420;
const EMPTY_RANKINGS = { ranking: [] };

export const DEFAULT_SIZINGS = [
  "static",
  "pct:3/5/8/13",
  "pct:5/8/13/21",
  "pct:8/12/18/27",
  "pct:8/13/21",
];

export function parseSizing(spec) {
  if (spec === "static") return { label: "static", kind: "static" };
  const m = /^pct:(\d+(?:\.\d+)?(?:\/\d+(?:\.\d+)?)*)$/.exec(spec);
  if (!m) throw new Error(`Unknown sizing "${spec}" (use static or pct:a/b/c...)`);
  const pcts = m[1].split("/").map(Number);
  const base = defaultSettings();
  if (pcts.length > base.rungAmountsEur.length) {
    throw new Error(`Sizing "${spec}" has more rungs than the ${base.rungAmountsEur.length} configured`);
  }
  return { label: spec, kind: "pct", pcts };
}

function ladderSettings(sizing, basis) {
  const base = defaultSettings();
  if (sizing.kind === "static") return base;
  const n = sizing.pcts.length;
  return {
    ...base,
    rungAmountsEur: sizing.pcts.map((p) => (p / 100) * basis),
    rungTriggersPct: base.rungTriggersPct.slice(0, n),
    rungNetTpPct: base.rungNetTpPct.slice(0, n),
  };
}

export function dayKey(time) {
  return new Date(time * 1000).toISOString().slice(0, 10);
}

/**
 * @param series Map<symbol, { bars: {time,open,high,low,close}[], entry: boolean[] }>
 *   entry[i] says whether the entry signal fires on bars[i].
 */
export function runPortfolio({ series, sizing, capital, start, end }) {
  const byDay = new Map();
  for (const [symbol, s] of series) {
    s.bars.forEach((bar, i) => {
      const k = dayKey(bar.time);
      if (k < start || (end && k > end)) return;
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push({ symbol, i });
    });
  }
  const days = [...byDay.keys()].sort();
  const symbols = [...series.keys()].sort();

  let cash = capital;
  let realized = 0;
  const open = new Map();
  const lastClose = new Map();
  const closed = [];
  const blocked = { entries: 0, adds: 0 };
  let peakEquity = capital;
  let maxDrawdownPct = 0;
  let maxDeployedPct = 0;
  let maxLadderPct = 0;
  let minCash = capital;

  const evaluate = (lad, asOf) =>
    computeLadders(
      { metadata: { asOf, equity: null, equityUndeterminable: true }, closedTrades: [], openLegs: lad.legs },
      EMPTY_RANKINGS,
      lad.settings,
    )[0];

  for (const day of days) {
    const todays = byDay.get(day).sort((a, b) => a.symbol.localeCompare(b.symbol));
    const asOf = new Date(`${day}T00:00:00Z`);
    const states = [];
    const closedToday = new Set();

    for (const { symbol, i } of todays) {
      const price = series.get(symbol).bars[i].close;
      lastClose.set(symbol, price);
      const lad = open.get(symbol);
      if (!lad) continue;
      for (const leg of lad.legs) leg.currentPrice = price;
      const state = evaluate(lad, asOf);
      const active = state.levels[state.activeRung - 1];
      if (active.reached) {
        const proceeds = state.invested + state.sellNow.net;
        cash += proceeds;
        realized += state.sellNow.net;
        closed.push({
          symbol,
          openDate: lad.openDate,
          closeDate: day,
          rung: state.activeRung,
          invested: state.invested,
          net: state.sellNow.net,
          days: state.ageDays,
        });
        open.delete(symbol);
        closedToday.add(symbol);
      } else {
        states.push({ symbol, lad, state, price, day });
      }
    }

    for (const { lad, state, price, day: d } of states) {
      const rec = state.recommendation;
      if (!rec || rec.tier !== state.activeRung + 1) continue;
      const amount = lad.settings.rungAmountsEur[rec.tier - 1];
      if (amount > cash + 1e-9) {
        blocked.adds += 1;
        continue;
      }
      cash -= amount;
      lad.legs.push(leg(lad.symbol, lad.legs.length, amount, price, d));
    }

    for (const { symbol, i } of todays) {
      if (open.has(symbol) || !series.get(symbol).entry[i]) continue;
      if (closedToday.has(symbol)) continue;
      const settings = ladderSettings(sizing, capital + realized);
      const amount = settings.rungAmountsEur[0];
      if (amount > cash + 1e-9) {
        blocked.entries += 1;
        continue;
      }
      const price = series.get(symbol).bars[i].close;
      cash -= amount;
      open.set(symbol, { symbol, settings, openDate: day, legs: [leg(symbol, 0, amount, price, day)] });
    }

    let marketValue = 0;
    let largestCost = 0;
    for (const lad of open.values()) {
      const px = lastClose.get(lad.symbol);
      marketValue += lad.legs.reduce((s, l) => s + l.volume * px, 0);
      largestCost = Math.max(largestCost, lad.legs.reduce((s, l) => s + l.volume * l.openPrice, 0));
    }
    const equity = cash + marketValue;
    maxLadderPct = Math.max(maxLadderPct, (largestCost / equity) * 100);
    peakEquity = Math.max(peakEquity, equity);
    maxDrawdownPct = Math.max(maxDrawdownPct, ((peakEquity - equity) / peakEquity) * 100);
    maxDeployedPct = Math.max(maxDeployedPct, (marketValue / equity) * 100);
    minCash = Math.min(minCash, cash);
  }

  const lastDay = days[days.length - 1];
  const openAtEnd = [...open.values()].map((lad) => {
    const state = evaluate(lad, new Date(`${lastDay}T00:00:00Z`));
    return { symbol: lad.symbol, openDate: lad.openDate, rung: state.activeRung, invested: state.invested, unrealized: state.unrealized };
  });
  const unrealized = openAtEnd.reduce((s, l) => s + (l.unrealized ?? 0), 0);
  const invested = openAtEnd.reduce((s, l) => s + l.invested, 0);
  const endEquity = cash + invested + unrealized;
  const years = days.length > 1 ? (Date.parse(lastDay) - Date.parse(days[0])) / (365.25 * 86400000) : 0;
  const rungAtClose = {};
  for (const c of closed) rungAtClose[`R${c.rung}`] = (rungAtClose[`R${c.rung}`] ?? 0) + 1;

  return {
    sizing: sizing.label,
    from: days[0],
    to: lastDay,
    capital,
    closedCount: closed.length,
    rungAtClose,
    blocked,
    realizedNet: realized,
    openAtEndCount: openAtEnd.length,
    openInvested: invested,
    openUnrealized: unrealized,
    endEquity,
    returnPct: ((endEquity - capital) / capital) * 100,
    realizedCagrPct: years > 0 ? (Math.pow((capital + realized) / capital, 1 / years) - 1) * 100 : null,
    maxDrawdownPct,
    maxDeployedPct,
    maxLadderCostPct: maxLadderPct,
    minCash,
    closed,
    openAtEnd,
  };
}

function leg(symbol, n, amount, price, day) {
  return {
    ticker: symbol,
    name: symbol,
    category: "ETF",
    direction: "long",
    positionId: String(n + 1),
    volume: amount / price,
    openPrice: price,
    currentPrice: price,
    openAt: new Date(`${day}T00:00:00Z`),
  };
}

export function entrySignals(bars, pointSize, fromIndex = 0) {
  return bars.map((_, i) => {
    if (i < fromIndex) return false;
    const sc = scoreInstrument({
      enabled: true,
      seriesByTimeframe: { h1: [], d1: bars.slice(Math.max(0, i - SCAN_BAR_CAP + 1), i + 1) },
      pointSize,
    });
    return sc.status === "screened" && sc.score >= 2;
  });
}

function readCatalog() {
  const lines = fs.readFileSync(path.join(ROOT, "data", "symbols.csv"), "utf8").trim().split("\n");
  const header = lines[0].split(",");
  const col = (name) => header.indexOf(name);
  const out = new Map();
  for (const line of lines.slice(1)) {
    const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, "").replace(/^"|"$/g, ""));
    out.set(cells[col("ticker")], {
      pointSize: Number(cells[col("point_size")]) || 0.01,
      enabled: cells[col("enabled")] === "true",
      instrumentType: cells[col("instrument_type")],
    });
  }
  return out;
}

function readWatchlist() {
  const dir = path.join(ROOT, "data", "broker-reports");
  return ["ETFs.txt", "STCs.txt"].flatMap((f) =>
    fs.readFileSync(path.join(dir, f), "utf8").split("\n").map((l) => l.split(",")[0].trim()).filter(Boolean),
  );
}

function parseArgs(argv) {
  const opts = { db: path.join(ROOT, "data", "market.db"), universe: "watchlist", capital: 10000, start: "2023-12-01", end: null, sizing: DEFAULT_SIZINGS, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === "--db") opts.db = next();
    else if (a === "--universe") opts.universe = next();
    else if (a === "--capital") opts.capital = Number(next());
    else if (a === "--start") opts.start = next();
    else if (a === "--end") opts.end = next();
    else if (a === "--sizing") opts.sizing = next().split(",");
    else if (a === "--json") opts.json = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  if (!["watchlist", "catalog"].includes(opts.universe)) throw new Error("--universe must be watchlist or catalog");
  if (!(opts.capital > 0)) throw new Error("--capital must be positive");
  return opts;
}

function fmt(n, d = 0) {
  return n == null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
}

async function main() {
  let opts;
  let sizings;
  try {
    opts = parseArgs(process.argv.slice(2));
    sizings = opts.sizing.map(parseSizing);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(opts.db, { readOnly: true });
  const catalog = readCatalog();
  const wanted =
    opts.universe === "watchlist"
      ? readWatchlist()
      : [...catalog].filter(([, c]) => c.enabled && c.instrumentType === "REAL").map(([t]) => t);
  const query = db.prepare("select ts as time, open, high, low, close from bars where timeframe = 'd1' and symbol = ? order by ts");

  const series = new Map();
  const missing = [];
  for (const symbol of [...new Set(wanted)]) {
    const bars = query.all(symbol).map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close }));
    if (!bars.length) {
      missing.push(symbol);
      continue;
    }
    const fromIndex = bars.findIndex((b) => dayKey(b.time) >= opts.start);
    if (fromIndex < 0) {
      missing.push(symbol);
      continue;
    }
    series.set(symbol, { bars, entry: entrySignals(bars, catalog.get(symbol)?.pointSize ?? 0.01, fromIndex) });
  }

  const results = sizings.map((sizing) => runPortfolio({ series, sizing, capital: opts.capital, start: opts.start, end: opts.end }));

  if (opts.json) {
    console.log(JSON.stringify({ universe: opts.universe, instruments: series.size, missing, results }, null, 2));
    return;
  }
  const r0 = results[0];
  console.log(`Universe ${opts.universe}: ${series.size} instruments${missing.length ? ` (no D1 bars: ${missing.join(", ")})` : ""}`);
  console.log(`Window ${r0.from} → ${r0.to}, capital ${fmt(opts.capital)}\n`);
  const rows = [
    ["Sizing", "Closed", "R1/R2/R3/R4", "Blocked E/A", "Realized net", "CAGR real.", "Open", "Open unreal.", "End equity", "Return", "Max DD", "Max deployed", "Max ladder"],
    ...results.map((r) => [
      r.sizing,
      fmt(r.closedCount),
      ["R1", "R2", "R3", "R4"].map((k) => r.rungAtClose[k] ?? 0).join("/"),
      `${r.blocked.entries}/${r.blocked.adds}`,
      fmt(r.realizedNet),
      `${fmt(r.realizedCagrPct, 1)}%`,
      fmt(r.openAtEndCount),
      fmt(r.openUnrealized),
      fmt(r.endEquity),
      `${fmt(r.returnPct, 1)}%`,
      `${fmt(r.maxDrawdownPct, 1)}%`,
      `${fmt(r.maxDeployedPct, 1)}%`,
      `${fmt(r.maxLadderCostPct, 1)}%`,
    ]),
  ];
  const widths = rows[0].map((_, c) => Math.max(...rows.map((row) => row[c].length)));
  for (const row of rows) console.log(row.map((cell, c) => (c === 0 ? cell.padEnd(widths[c]) : cell.padStart(widths[c]))).join("  "));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
