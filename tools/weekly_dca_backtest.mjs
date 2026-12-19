#!/usr/bin/env node
/**
 * Weekly fixed-amount buy-and-hold backtest on the ladder harness's entry signal (docs/adr/0004).
 *
 *   node tools/weekly_dca_backtest.mjs --db data/universe-100.db --symbols tools/universes/eu-etf-25.csv
 *     [--start 2024-12-06] [--end ...] [--weekly 100] [--seeds 30] [--semi [--tp 20] [--restart now|wait] [--entry-eur 200]] [--json]
 *
 * New money, no cash pool, no sells. "signal": the first day of each week on which any instrument has a score
 * entry at the close buys `weekly` EUR of one of them, picked by a seeded shuffle (median over --seeds). "blind":
 * the first trading day of each week buys one instrument chosen the same way, signal or not.
 * Value at the end is taxed like a sale, lot by lot, on profit only.
 */
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defaultSettings, netProfitFromGross } from "../web/reports/settings.js";
import { dayKey, loadSeries, mulberry32, readCatalog, readSymbolList } from "./ladder_portfolio_backtest.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const mondayOf = (day) => {
  const t = Date.parse(`${day}T00:00:00Z`);
  const dow = (new Date(t).getUTCDay() + 6) % 7;
  return new Date(t - dow * 864e5).toISOString().slice(0, 10);
};

export function xirr(flows) {
  const t0 = Date.parse(flows[0].day);
  const npv = (r) => flows.reduce((s, f) => s + f.amount / Math.pow(1 + r, (Date.parse(f.day) - t0) / (365 * 864e5)), 0);
  let lo = -0.99;
  let hi = 10;
  if (npv(lo) * npv(hi) > 0) return null;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    if (npv(lo) * npv(mid) <= 0) hi = mid;
    else lo = mid;
  }
  return (lo + hi) / 2;
}

export function runWeeklyDca({ series, start, end = null, weekly = 100, mode = "signal", seed = 1 }) {
  if (!["signal", "blind"].includes(mode)) throw new Error(`mode must be signal or blind, got ${mode}`);
  const rng = mulberry32(seed);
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
  const lots = [];
  const flows = [];
  const lastClose = new Map();
  const tax = defaultSettings().taxRate;
  const curve = [];
  const markNet = (day) => {
    let net = 0;
    for (const l of lots) net += netProfitFromGross(l.eur * (lastClose.get(l.symbol) / l.price - 1), tax);
    return [day, lots.length * weekly, net];
  };
  let week = null;
  let bought = false;
  let weeks = 0;
  for (const day of days) {
    const monday = mondayOf(day);
    if (monday !== week) {
      week = monday;
      bought = false;
      weeks += 1;
    }
    const todays = byDay.get(day).sort((a, b) => a.symbol.localeCompare(b.symbol));
    for (const { symbol, i } of todays) lastClose.set(symbol, series.get(symbol).bars[i].close);
    if (bought) {
      curve.push(markNet(day));
      continue;
    }
    const pool = mode === "blind" ? todays : todays.filter(({ symbol, i }) => series.get(symbol).entry[i]);
    if (pool.length) {
      const pick = pool[Math.floor(rng() * pool.length)];
      lots.push({ symbol: pick.symbol, eur: weekly, price: series.get(pick.symbol).bars[pick.i].close });
      flows.push({ day, amount: -weekly });
      bought = true;
    }
    curve.push(markNet(day));
  }
  const invested = lots.reduce((s, l) => s + l.eur, 0);
  let value = 0;
  for (const l of lots) {
    const gain = l.eur * (lastClose.get(l.symbol) / l.price - 1);
    value += l.eur + netProfitFromGross(gain, tax);
  }
  const lastDay = days[days.length - 1];
  const rate = lots.length ? xirr([...flows, { day: lastDay, amount: value }]) : null;
  const bySymbol = new Map();
  for (const l of lots) bySymbol.set(l.symbol, (bySymbol.get(l.symbol) ?? 0) + 1);
  return {
    mode,
    seed,
    from: days[0],
    to: lastDay,
    weeks,
    buys: lots.length,
    invested,
    value,
    net: value - invested,
    returnPct: invested ? ((value - invested) / invested) * 100 : 0,
    xirrPct: rate === null ? null : rate * 100,
    symbols: bySymbol.size,
    curve,
  };
}

/**
 * Semi-blind: `weekly` EUR is deposited on the first trading day of each week and waits as cash. On any day
 * where instruments show the MACD red morning-star trough (the screener trigger on its own, no score), all free
 * cash is split equally across them and bought at the close. Deposits never stop. Without `tpPct` nothing is sold.
 * With it, when the held lots' net profit after tax reaches tpPct of their cost at a close, everything is sold and
 * the account restarts at once with restartMult times the money invested in the cycle just closed, capped at the
 * cash in the account; nothing beyond the weekly deposit comes from outside. restart "wait" keeps the proceeds as
 * cash until the next trigger. entryEur caps what one trigger day spends (all free cash when null).
 */
export function runSemiBlindDca({ series, start, end = null, weekly = 100, tpPct = null, restartMult = 2, restart = "now", entryEur = null }) {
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
  const tax = defaultSettings().taxRate;
  const lots = [];
  const flows = [];
  const lastClose = new Map();
  const curve = [];
  let cash = 0;
  let deposited = 0;
  let realizedNet = 0;
  const tpEvents = [];
  const entries = [];
  let week = null;
  let cashDaySum = 0;
  for (const day of days) {
    const monday = mondayOf(day);
    if (monday !== week) {
      week = monday;
      cash += weekly;
      deposited += weekly;
      flows.push({ day, amount: -weekly });
    }
    const todays = byDay.get(day);
    for (const { symbol, i } of todays) lastClose.set(symbol, series.get(symbol).bars[i].close);
    if (tpPct !== null && lots.length) {
      let cost = 0;
      let net = 0;
      for (const l of lots) {
        cost += l.eur;
        net += netProfitFromGross(l.eur * (lastClose.get(l.symbol) / l.price - 1), tax);
      }
      if (net >= (tpPct / 100) * cost) {
        cash += cost + net;
        realizedNet += net;
        const symbols = [...new Set(lots.map((l) => l.symbol))];
        if (restart === "now") {
          const need = Math.min(restartMult * cost, cash);
          cash -= need;
          tpEvents.push({ day, cost, net, restart: need });
          lots.length = 0;
          const each = need / symbols.length;
          for (const symbol of symbols) lots.push({ symbol, eur: each, price: lastClose.get(symbol), day });
          entries.push({ day, eur: need, restart: true });
        } else {
          tpEvents.push({ day, cost, net, restart: 0 });
          lots.length = 0;
        }
      }
    }
    const signalled = todays.filter(({ symbol, i }) => series.get(symbol).macd[i]);
    if (signalled.length && cash > 0) {
      const spend = entryEur === null ? cash : Math.min(entryEur, cash);
      const each = spend / signalled.length;
      for (const { symbol, i } of signalled) lots.push({ symbol, eur: each, price: series.get(symbol).bars[i].close, day });
      entries.push({ day, eur: spend });
      cash -= spend;
    }
    let net = 0;
    for (const l of lots) net += netProfitFromGross(l.eur * (lastClose.get(l.symbol) / l.price - 1), tax);
    cashDaySum += cash;
    curve.push([day, deposited, net + realizedNet]);
  }
  const lastDay = days[days.length - 1];
  const [, , netEnd] = curve[curve.length - 1];
  const value = cash + lots.reduce((s, l) => s + l.eur, 0) + netEnd - realizedNet;
  const rate = xirr([...flows, { day: lastDay, amount: value }]);
  return {
    mode: "semi",
    from: days[0],
    to: lastDay,
    deposited,
    buyDays: new Set(lots.map((l) => l.day)).size,
    lots: lots.length,
    tpEvents,
    entries,
    cashEnd: cash,
    avgCash: cashDaySum / days.length,
    value,
    net: value - deposited,
    returnPct: ((value - deposited) / deposited) * 100,
    xirrPct: rate === null ? null : rate * 100,
    curve,
  };
}

const median = (xs) => {
  const v = xs.filter((x) => x !== null).sort((a, b) => a - b);
  return v.length ? (v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2) : null;
};

export function summarise(runs) {
  const pick = (f) => runs.map(f);
  const r = (x) => (x === null ? null : Math.round(x * 10) / 10);
  const returns = pick((x) => x.returnPct).sort((a, b) => a - b);
  return {
    mode: runs[0].mode,
    seeds: runs.length,
    from: runs[0].from,
    to: runs[0].to,
    weeks: runs[0].weeks,
    buys: median(pick((x) => x.buys)),
    invested: median(pick((x) => x.invested)),
    value: r(median(pick((x) => x.value))),
    net: r(median(pick((x) => x.net))),
    returnPct: r(median(returns)),
    returnMin: r(returns[0]),
    returnMax: r(returns[returns.length - 1]),
    xirrPct: r(median(pick((x) => x.xirrPct))),
    symbols: median(pick((x) => x.symbols)),
  };
}

async function main() {
  const argv = process.argv.slice(2);
  const o = { restart: "now", entryEur: null, tp: null, semi: false, db: path.join(ROOT, "data", "market.db"), symbols: null, start: "2024-12-06", end: null, weekly: 100, seeds: 30, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--db") o.db = argv[++i];
    else if (a === "--symbols") o.symbols = argv[++i];
    else if (a === "--start") o.start = argv[++i];
    else if (a === "--end") o.end = argv[++i];
    else if (a === "--weekly") o.weekly = Number(argv[++i]);
    else if (a === "--seeds") o.seeds = Number(argv[++i]);
    else if (a === "--semi") o.semi = true;
    else if (a === "--tp") o.tp = Number(argv[++i]);
    else if (a === "--restart") o.restart = argv[++i];
    else if (a === "--entry-eur") o.entryEur = Number(argv[++i]);
    else if (a === "--json") o.json = true;
    else throw new Error(`Unknown argument ${a}`);
  }
  if (!o.symbols) throw new Error("--symbols is required");
  const db = new DatabaseSync(o.db, { readOnly: true });
  const { series, missing } = loadSeries(db, readSymbolList(o.symbols), o.start, readCatalog());
  if (o.semi) {
    const semi = runSemiBlindDca({ series, start: o.start, end: o.end, weekly: o.weekly, tpPct: o.tp, restart: o.restart, entryEur: o.entryEur });
    const blind = summarise(Array.from({ length: o.seeds }, (_, k) => runWeeklyDca({ series, start: o.start, end: o.end, weekly: o.weekly, mode: "blind", seed: k + 1 })));
    console.log(JSON.stringify({ instruments: series.size, missing, weekly: o.weekly, semi, blind }));
    return;
  }
  const out = ["signal", "blind"].map((mode) => {
    const runs = [];
    for (let seed = 1; seed <= o.seeds; seed++) runs.push(runWeeklyDca({ series, start: o.start, end: o.end, weekly: o.weekly, mode, seed }));
    return summarise(runs);
  });
  const result = { instruments: series.size, missing, weekly: o.weekly, results: out };
  console.log(JSON.stringify(result, null, o.json ? 2 : 0));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
