#!/usr/bin/env node
/**
 * Concurrent-ladder backtest: up to N independent ladders per instrument on a shared cash pool (docs/adr/0005).
 *
 * Usage: node tools/ladder_multi_backtest.mjs --db data/universe-100.db --symbols tools/universes/diversified-91.csv
 *   [--start 2024-12-06] [--end YYYY-MM-DD] [--capital 40000|unlimited] [--rungs 300/500/800/1300]
 *   [--tp 13] [--cap 1,5] [--gate none,r2plus,r3plus] [--json]
 *
 * hold: true with a single rung turns every entry signal into a fixed-amount buy that is never sold (use cap Infinity
 * to buy on every signal while cash lasts).
 *
 * runMulti also takes fundingRank ("ytd" | "prior-year") and, with it, topPct: a new R1 only for instruments at or
 * above that percentile of the day's rank values, or bottomPct: a new R1 only for the weakest share of them.
 *
 * Rules: entry at the close when score >= 2; every ladder is independent (own rung triggers from its own R1,
 * own net TP on its own average, no stop-loss); exits are checked before rungs on a bar, rungs fill at
 * min(open, trigger), a TP sells at max(open, target). A new R1 needs fewer than `cap` open ladders on the
 * instrument, fewer than `totalCap` across all instruments and, with gate r2plus or r3plus, every open ladder already at R2 or R3 or deeper, read at the close after the
 * bar's fills. A signal that finds the gate closed, the cap reached or too little cash is dropped, as is any
 * signal on a bar where one of the instrument's ladders sold.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeLadders } from "../web/reports/ladder.js";
import { defaultSettings, grossMoveFromNetRate, netProfitFromGross } from "../web/reports/settings.js";
import { STATIC_SCHEDULE } from "./ladder_static_schedule.mjs";
import { dayKey, FUNDING_RANKS, loadSeries, readCatalog, readSymbolList, ytdReturnFn } from "./ladder_portfolio_backtest.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const EMPTY_RANKINGS = { ranking: [] };
// computeLadders counts a rung as reached when its shortfall is under one share's price; the tool buys fractional
// volumes, and a power-of-two price unit keeps its outputs bit-exact while leaving only the invested-amount test.
const PRICE_UNIT = 2 ** 64;
const RUNG_TOLERANCE = 1e-12;
const GATE_LEGS = { r2plus: 2, r3plus: 3 };

const leg = (symbol, n, amount, price, day) => ({
  ticker: symbol,
  name: symbol,
  category: "ETF",
  direction: "long",
  positionId: String(n + 1),
  volume: amount / price,
  openPrice: price,
  currentPrice: price,
  openAt: new Date(`${day}T00:00:00Z`),
});

function evaluate(lad, asOf) {
  const openLegs = lad.legs.map((l) => ({ ...l, volume: l.volume * PRICE_UNIT, openPrice: l.openPrice / PRICE_UNIT, currentPrice: l.currentPrice / PRICE_UNIT }));
  const settings = { ...lad.settings, rungAmountsEur: lad.settings.rungAmountsEur.map((a) => a * (1 - RUNG_TOLERANCE)) };
  const state = computeLadders({ metadata: { asOf, equity: null, equityUndeterminable: true }, closedTrades: [], openLegs }, EMPTY_RANKINGS, settings)[0];
  return {
    ...state,
    basePrice: state.basePrice * PRICE_UNIT,
    levels: state.levels.map((l) => ({ ...l, exitPrice: l.exitPrice * PRICE_UNIT })),
  };
}

/** Seeded order of a day's R1 candidates (mulberry32 over the seed and the day), so cash-bound runs can be repeated across funding orders. */
function shuffled(list, seed, day) {
  let a = (seed * 2654435761 + Number(day.replaceAll("-", ""))) >>> 0;
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function runMulti({ series, start, end = null, capital = Infinity, rungs = [300, 500, 800, 1300], tpPct = 13, cap = 1, gate = "none", totalCap = Infinity, topups = [], seed = null, fundingRank = null, perRungTp = false, hold = false, taxOnGains = true, topPct = null, bottomPct = null }) {
  if (!(cap === Infinity || (Number.isInteger(cap) && cap >= 1))) throw new Error(`cap must be a positive integer, got ${cap}`);
  if (fundingRank !== null && !FUNDING_RANKS.includes(fundingRank)) throw new Error(`fundingRank must be one of ${FUNDING_RANKS.join(", ")}, got ${fundingRank}`);
  if (fundingRank !== null && seed !== null) throw new Error("fundingRank and seed both set the funding order");
  if (topPct !== null && (fundingRank === null || !(topPct > 0 && topPct <= 100))) throw new Error("topPct needs a fundingRank and a value above 0 and up to 100");
  if (bottomPct !== null && (fundingRank === null || !(bottomPct > 0 && bottomPct <= 100))) throw new Error("bottomPct needs a fundingRank and a value above 0 and up to 100");
  if (bottomPct !== null && topPct !== null) throw new Error("topPct and bottomPct cannot be combined");
  if (!(totalCap === Infinity || (Number.isInteger(totalCap) && totalCap >= 1))) throw new Error(`totalCap must be a positive integer, got ${totalCap}`);
  if (!["none", "r2plus", "r3plus"].includes(gate)) throw new Error(`gate must be none, r2plus or r3plus, got ${gate}`);
  const base = { ...defaultSettings(), ...STATIC_SCHEDULE };
  if (rungs.length > base.rungTriggersPct.length) throw new Error(`at most ${base.rungTriggersPct.length} rungs`);
  if (hold && (rungs.length !== 1 || perRungTp)) throw new Error("hold needs exactly one rung and no perRungTp");
  const settingsOf = () => ({
    ...base,
    rungAmountsEur: [...rungs],
    rungTriggersPct: base.rungTriggersPct.slice(0, rungs.length),
    rungNetTpPct: rungs.map((_, k) => (Array.isArray(tpPct) ? tpPct[k] : tpPct)),
  });
  if (Array.isArray(tpPct) && (!perRungTp || tpPct.length !== rungs.length)) throw new Error("a tpPct list needs perRungTp and one entry per rung");
  const grossTp = (k) => grossMoveFromNetRate(Array.isArray(tpPct) ? tpPct[k] : tpPct, base.taxRate);
  const reached = (l) => (perRungTp ? l.bought : l.legs.length);
  const unlimited = capital === Infinity;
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
  const ytd = fundingRank !== null ? ytdReturnFn(series, fundingRank) : null;
  const open = new Map();
  const lastClose = new Map();
  const closed = [];
  const blocked = { cap: 0, totalCap: 0, gate: 0, cash: 0, rungCash: 0 };
  let cash = unlimited ? 0 : capital;
  // Deposits land at the first bar on or after their date; drawdown is read net of them.
  const pendingTopups = [...topups].sort((a, b) => a.from.localeCompare(b.from));
  let topped = 0;
  let realized = 0;
  let peakInvested = 0;
  let maxLadders = 0;
  let peakPnl = 0;
  let maxDdEur = 0;
  let peakEquity = capital;
  let maxDdPct = 0;
  let minCash = capital;
  const pnlCurve = [];
  const fundedCurve = [];
  // Capital an account must be funded with when closed-ladder cash is reused: cost basis held less realized profit.
  const funding = { initial: 0, topups: 0, topupCount: 0 };
  let funded = 0;

  for (const day of days) {
    while (pendingTopups.length > 0 && pendingTopups[0].from <= day) {
      const { amount } = pendingTopups.shift();
      cash += amount;
      topped += amount;
    }
    const todays = byDay.get(day).sort((a, b) => a.symbol.localeCompare(b.symbol));
    const asOf = new Date(`${day}T00:00:00Z`);
    const survivors = [];
    const soldToday = new Set();

    for (const { symbol, i } of todays) {
      const bar = series.get(symbol).bars[i];
      lastClose.set(symbol, bar.close);
      for (const lad of open.get(symbol) ?? []) {
        // A held buy never sells and never adds a rung, so it needs no evaluation.
        if (hold) continue;
        if (perRungTp) {
          // Each rung is its own position: it sells alone at its own entry plus the TP, no escalation.
          lad.legs = lad.legs.filter((l) => {
            if (bar.high < l.target) return true;
            const price = Math.max(bar.open, l.target);
            const net = netProfitFromGross((price - l.openPrice) * l.volume, base.taxRate);
            cash += l.volume * l.openPrice + net;
            realized += net;
            closed.push({ symbol, openDate: lad.openDate, closeDate: day, rung: l.rung, invested: l.volume * l.openPrice, net, days: Math.round((asOf - l.openAt) / 864e5) });
            soldToday.add(symbol);
            return false;
          });
          if (lad.legs.length === 0) lad.done = true;
          else survivors.push({ symbol, i, lad, state: null, bar });
          continue;
        }
        for (const l of lad.legs) l.currentPrice = bar.close;
        const state = evaluate(lad, asOf);
        const target = state.levels[state.activeRung - 1].exitPrice;
        if (bar.high >= target) {
          const price = Math.max(bar.open, target);
          for (const l of lad.legs) l.currentPrice = price;
          const sold = evaluate(lad, asOf);
          // The tax falls on each winning rung's gain; a losing rung's loss does not reduce it.
          const net = taxOnGains ? lad.legs.reduce((a, l) => a + (price - l.openPrice) * l.volume, 0) - base.taxRate * lad.legs.reduce((a, l) => a + Math.max(0, (price - l.openPrice) * l.volume), 0) : sold.sellNow.net;
          cash += sold.invested + net;
          realized += net;
          closed.push({ symbol, openDate: lad.openDate, closeDate: day, rung: state.activeRung, invested: sold.invested, net, days: state.ageDays });
          lad.done = true;
          soldToday.add(symbol);
        } else {
          survivors.push({ symbol, i, lad, state, bar });
        }
      }
      if (open.has(symbol)) open.set(symbol, open.get(symbol).filter((l) => !l.done));
      if (open.get(symbol)?.length === 0) open.delete(symbol);
    }

    const buyRung = ({ symbol, lad, state, bar }) => {
      if (perRungTp) {
        const next = lad.bought;
        if (next >= rungs.length) return;
        const trigPx = lad.base * (1 + base.rungTriggersPct[next] / 100);
        if (bar.low > trigPx) return;
        const amount = rungs[next];
        if (!unlimited && amount > cash + 1e-9) {
          blocked.rungCash += 1;
          return;
        }
        cash -= amount;
        const px = Math.min(bar.open, trigPx);
        lad.legs.push({ ...leg(symbol, next, amount, px, day), rung: next + 1, target: px * (1 + grossTp(next)) });
        lad.bought += 1;
        return;
      }
      const next = state.activeRung;
      if (next >= lad.settings.rungAmountsEur.length) return;
      const trigPct = state.effectiveTriggers[next];
      if (trigPct == null) return;
      const trigPx = state.basePrice * (1 + trigPct / 100);
      if (bar.low > trigPx) return;
      const amount = lad.settings.rungAmountsEur[next];
      if (!unlimited && amount > cash + 1e-9) {
        blocked.rungCash += 1;
        return;
      }
      cash -= amount;
      lad.legs.push(leg(symbol, lad.legs.length, amount, Math.min(bar.open, trigPx), day));
    };

    // New R1s only, and only for instruments at or above the topPct percentile of the funding rank among the day's bars; rungs of open ladders are not gated.
    let topCut = null;
    if (topPct !== null) {
      const vals = todays.map(({ symbol, i }) => ytd(symbol, i)).filter(Number.isFinite).sort((a, b) => a - b);
      topCut = vals.length ? vals[Math.ceil((topPct / 100) * (vals.length - 1))] : Infinity;
    }
    // bottomPct keeps new R1s to the weakest share of the day's finite rank values, ties at the cut included; an instrument without a rank value passes.
    let bottomCut = null;
    if (bottomPct !== null) {
      const vals = todays.map(({ symbol, i }) => ytd(symbol, i)).filter(Number.isFinite).sort((a, b) => a - b);
      if (vals.length) bottomCut = vals[Math.ceil((bottomPct / 100) * vals.length) - 1];
    }

    const openR1 = ({ symbol, i }) => {
      const s = series.get(symbol);
      if (!s.entry[i] || soldToday.has(symbol)) return;
      const ladders = open.get(symbol) ?? [];
      const openCount = totalCap === Infinity ? 0 : [...open.values()].reduce((n, l) => n + l.length, 0);
      if (ladders.length >= cap) {
        blocked.cap += 1;
        return;
      }
      if (openCount >= totalCap) {
        blocked.totalCap += 1;
        return;
      }
      if (gate !== "none" && ladders.some((l) => reached(l) < GATE_LEGS[gate])) {
        blocked.gate += 1;
        return;
      }
      if (topCut !== null && !(ytd(symbol, i) >= topCut)) {
        blocked.topRank = (blocked.topRank ?? 0) + 1;
        return;
      }
      if (bottomCut !== null && !(ytd(symbol, i) <= bottomCut)) {
        blocked.bottomRank = (blocked.bottomRank ?? 0) + 1;
        return;
      }
      const amount = rungs[0];
      if (!unlimited && amount > cash + 1e-9) {
        blocked.cash += 1;
        return;
      }
      cash -= amount;
      const px = s.bars[i].close;
      const first = leg(symbol, 0, amount, px, day);
      const lad = { openDate: day, base: px, bought: 1, legs: [perRungTp ? { ...first, rung: 1, target: px * (1 + grossTp(0)) } : first], settings: settingsOf() };
      open.set(symbol, [...ladders, lad]);
    };

    if (ytd === null) {
      for (const r of survivors) buyRung(r);
      for (const c of seed === null ? todays : shuffled(todays, seed, day)) openR1(c);
    } else {
      // One list for rung buys and new R1s, best year-to-date instrument first; a rung goes before an R1 of the same instrument.
      const items = [
        ...survivors.map((r) => ({ symbol: r.symbol, kind: 0, rank: ytd(r.symbol, r.i), run: () => buyRung(r) })),
        ...todays.map((c) => ({ symbol: c.symbol, kind: 1, rank: ytd(c.symbol, c.i), run: () => openR1(c) })),
      ];
      items.sort((a, b) => b.rank - a.rank || a.symbol.localeCompare(b.symbol) || a.kind - b.kind);
      for (const item of items) item.run();
    }

    let invested = 0;
    let market = 0;
    for (const [symbol, ladders] of open) {
      const px = lastClose.get(symbol);
      for (const lad of ladders) {
        for (const l of lad.legs) {
          invested += l.volume * l.openPrice;
          market += l.volume * px;
        }
      }
    }
    const need = invested - realized;
    if (need > funded + 1e-9) {
      if (funded === 0) funding.initial = need;
      else {
        funding.topups += need - funded;
        funding.topupCount += 1;
      }
      funded = need;
    }
    peakInvested = Math.max(peakInvested, invested);
    maxLadders = Math.max(maxLadders, [...open.values()].reduce((m, l) => Math.max(m, l.length), 0));
    const pnl = realized + market - invested;
    peakPnl = Math.max(peakPnl, pnl);
    maxDdEur = Math.max(maxDdEur, peakPnl - pnl);
    if (!unlimited) {
      const equity = cash + market - topped;
      peakEquity = Math.max(peakEquity, equity);
      maxDdPct = Math.max(maxDdPct, ((peakEquity - equity) / peakEquity) * 100);
    }
    if (!unlimited) minCash = Math.min(minCash, cash);
    pnlCurve.push([day, pnl]);
    fundedCurve.push([day, funded]);
  }

  const lastDay = days[days.length - 1];
  const openAtEnd = [];
  for (const [symbol, ladders] of open) {
    for (const lad of ladders) {
      if (perRungTp) {
        const px = lastClose.get(symbol);
        const cost = lad.legs.reduce((a, l) => a + l.volume * l.openPrice, 0);
        openAtEnd.push({ symbol, rung: lad.bought, invested: cost, unrealized: lad.legs.reduce((a, l) => a + (px - l.openPrice) * l.volume, 0), perLeg: true, legs: lad.legs.map((l) => ({ amount: l.volume * l.openPrice, volume: l.volume })) });
        continue;
      }
      for (const l of lad.legs) l.currentPrice = lastClose.get(symbol);
      const state = evaluate(lad, new Date(`${lastDay}T00:00:00Z`));
      openAtEnd.push({ symbol, rung: state.activeRung, invested: state.invested, unrealized: state.unrealized, legs: lad.legs.map((l) => ({ amount: l.volume * l.openPrice, volume: l.volume })) });
    }
  }
  const unrealized = openAtEnd.reduce((a, l) => a + l.unrealized, 0);
  const openInvested = openAtEnd.reduce((a, l) => a + l.invested, 0);
  const net = realized + unrealized;
  const rungAtClose = {};
  for (const c of closed) rungAtClose[`R${c.rung}`] = (rungAtClose[`R${c.rung}`] ?? 0) + 1;
  return {
    cap,
    totalCap,
    gate,
    capital: unlimited ? "unlimited" : capital,
    from: days[0],
    to: lastDay,
    closedCount: closed.length,
    rungAtClose,
    openAtEndCount: openAtEnd.length,
    openInvested,
    realizedNet: realized,
    unrealized,
    net,
    peakInvested,
    funding: { ...funding, total: funded },
    maxLaddersPerInstrument: maxLadders,
    maxDrawdownEur: maxDdEur,
    ...(!unlimited && { deposited: capital + topped, endEquity: cash + openInvested + unrealized, minCash }),
    ...(!unlimited && { returnPct: (net / capital) * 100, maxDrawdownPct: maxDdPct }),
    returnOnPeakPct: peakInvested > 0 ? (net / peakInvested) * 100 : null,
    blocked,
    closed,
    openAtEnd,
    pnlCurve,
    fundedCurve,
  };
}

function parseArgs(argv) {
  const opts = { db: path.join(ROOT, "data", "market.db"), symbolsPath: null, start: "2024-12-06", end: null, capital: [Infinity], rungs: [300, 500, 800, 1300], tp: 13, cap: [1, 5], gate: ["none", "r2plus"], json: false };
  const list = (v) => v.split(",");
  for (let k = 0; k < argv.length; k++) {
    const a = argv[k];
    const next = () => {
      if (k + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++k];
    };
    if (a === "--db") opts.db = path.resolve(next());
    else if (a === "--symbols") opts.symbolsPath = path.resolve(next());
    else if (a === "--start") opts.start = next();
    else if (a === "--end") opts.end = next();
    else if (a === "--capital") opts.capital = list(next()).map((c) => (c === "unlimited" ? Infinity : Number(c)));
    else if (a === "--rungs") opts.rungs = next().split("/").map(Number);
    else if (a === "--tp") opts.tp = Number(next());
    else if (a === "--cap") opts.cap = list(next()).map(Number);
    else if (a === "--gate") opts.gate = list(next());
    else if (a === "--json") opts.json = true;
    else throw new Error(`Unknown option ${a}`);
  }
  if (!opts.symbolsPath) throw new Error("--symbols is required");
  if (opts.capital.some((c) => !(c > 0)) || opts.rungs.some((r) => !(r > 0)) || !(opts.tp > 0)) throw new Error("capital, rungs and tp must be positive");
  return opts;
}

// The universe file's own type column: the catalog's asset class is missing for many of these listings.
export function universeTypes(file) {
  const [header, ...lines] = fs.readFileSync(file, "utf8").split(/\r?\n/).filter((l) => l.trim() !== "");
  const cells = (line) => line.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((c) => c.replace(/,$/, "").replace(/^"|"$/g, "").trim());
  const cols = cells(header);
  const [sym, type] = [cols.indexOf("symbol"), cols.indexOf("type")];
  return new Map(lines.map(cells).map((c) => [c[sym], c[type]]));
}

const fmt = (n, d = 0) => (n == null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));

async function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(opts.db, { readOnly: true });
  const { series, missing } = loadSeries(db, readSymbolList(opts.symbolsPath), opts.start, readCatalog());
  const typeOf = universeTypes(opts.symbolsPath);
  const groups = { all: series, stocks: new Map([...series].filter(([k]) => typeOf.get(k) === "STOCK")), etfs: new Map([...series].filter(([k]) => typeOf.get(k) === "ETF")) };
  const results = [];
  for (const [group, subset] of Object.entries(groups)) {
    for (const capital of opts.capital) {
      for (const cap of opts.cap) {
        for (const gate of cap === 1 ? ["none"] : opts.gate) {
          results.push({ group, ...runMulti({ series: subset, start: opts.start, end: opts.end, capital, rungs: opts.rungs, tpPct: opts.tp, cap, gate }) });
        }
      }
    }
  }
  if (opts.json) {
    console.log(JSON.stringify({ instruments: series.size, missing, results: results.map(({ closed, openAtEnd, pnlCurve, fundedCurve, ...r }) => r) }, null, 2));
    return;
  }
  console.log(`${series.size} instruments${missing.length ? ` (no D1 bars: ${missing.join(", ")})` : ""}, rungs ${opts.rungs.join("/")}, net TP ${opts.tp}%\n`);
  const head = ["group", "capital", "cap", "gate", "from", "to", "net", "ret%", "ret/peak%", "peak inv", "maxDD €", "maxDD%", "closed", "open", "max/inst", "blk cap", "blk gate", "blk cash", "blk rung", "initial", "topups", "n top"];
  const rows = results.map((r) => [r.group, fmt(r.capital === "unlimited" ? NaN : r.capital) === "NaN" ? "unltd" : fmt(r.capital), String(r.cap), r.gate, r.from, r.to, fmt(r.net), fmt(r.returnPct, 1), fmt(r.returnOnPeakPct, 1), fmt(r.peakInvested), fmt(r.maxDrawdownEur), fmt(r.maxDrawdownPct, 1), String(r.closedCount), String(r.openAtEndCount), String(r.maxLaddersPerInstrument), String(r.blocked.cap), String(r.blocked.gate), String(r.blocked.cash), String(r.blocked.rungCash), fmt(r.funding.initial), fmt(r.funding.topups), String(r.funding.topupCount)]);
  const all = [head, ...rows];
  const w = head.map((_, c) => Math.max(...all.map((row) => row[c].length)));
  for (const row of all) console.log(row.map((cell, c) => (c < 4 ? cell.padEnd(w[c]) : cell.padStart(w[c]))).join("  "));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
