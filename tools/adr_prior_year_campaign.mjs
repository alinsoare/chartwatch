#!/usr/bin/env node
/**
 * Every ADR strategy that runs on the diversified 91-instrument list, one fresh €40k account from 2026-01-01 to
 * the last bar, with funds going to the instrument that returned most in the previous calendar year (fixed for the
 * year, so no random order and no mid-year rank change). Writes an HTML table per ADR.
 *
 * Usage: node tools/adr_prior_year_campaign.mjs [--out docs/backtests/adr-prior-year-ytd-2026.html]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { dayKey, loadSeries, parseArgs, parseSizing, readCatalog, readSymbolList, runPortfolio } from "./ladder_portfolio_backtest.mjs";
import { runMulti } from "./ladder_multi_backtest.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const START = "2026-01-01";
const CAPITAL = 40000;
const RANK = "prior-year";
const LIST = path.join(ROOT, "tools", "universes", "diversified-91.csv");

const FAV = "pct:8/13/21";
const HALF = "pct:4/6.5/10.5@5/3/2";
const P = (adr, group, label, args) => ({ adr, group, label, kind: "portfolio", args });
const M = (adr, group, label, opts) => ({ adr, group, label, kind: "multi", opts });

const VARIANTS = [
  // ADR 0001: sizing
  ...["static", "pct:3/5/8/13", "pct:5/8/13/21", "pct:8/12/18/27", FAV].map((s) => P("0001", "Rung sizing", s === FAV ? `${s} (favorite)` : s, ["--sizing", s])),
  // ADR 0001: net TP
  ...[
    ["8/13/21, TP 9/7/5", "pct:8/13/21@9/7/5"],
    ["5/8/13, TP 8/5/3", "pct:5/8/13"],
    ["5/8/13, TP 13/8/5", "pct:5/8/13@13/8/5"],
    ["8/13/21, TP 8/8/8", "pct:8/13/21@8/8/8"],
    ["5/8/13, TP 8/8/8", "pct:5/8/13@8/8/8"],
    ["8/13/21, TP 5/3/2", "pct:8/13/21@5/3/2"],
  ].map(([l, s]) => P("0001", "Net TP per rung", l, ["--sizing", s])),
  // ADR 0001: exits on the favorite
  ...["tp-macd", "tp-peak", "atr:2.5", "psar", "resistance", "tp-candle", "tp-be"].map((e) => P("0001", "Exit rule", `exit ${e}`, ["--sizing", FAV, "--exit", e])),
  P("0001", "Exit rule", "buy and hold, R1 only (pct:8, never sells)", ["--sizing", "pct:8", "--exit", "hold"]),
  // ADR 0001: entries on 8/13/21, TP 8/8/8
  ...["candle", "confirm", "macd", "macd-limit", "monthly", "score:3", "score+candle:2"].map((e) => P("0001", "Entry rule", `entry ${e}`, ["--sizing", "pct:8/13/21@8/8/8", "--entry", e])),
  P("0001", "Entry rule", "score without the FVG trigger", ["--sizing", FAV, "--drop-trigger", "fvg"]),
  P("0001", "Entry rule", "entry next-open fill", ["--sizing", FAV, "--entry-fill", "next-open"]),
  P("0001", "Entry rule", "min history 420 bars", ["--sizing", FAV, "--min-history", "420"]),
  // ADR 0001: trend protection
  ...[["sma200", "no-rungs"], ["sma200", "gated-rungs"], ["sma200-slope", "no-rungs"], ["ema50-200", "no-rungs"], ["mom126", "no-rungs"]].map(([t, p]) => P("0001", "Trend protection", `${t} + ${p}`, ["--sizing", FAV, "--trend", t, "--protect", p])),
  // ADR 0001: cash and limits
  ...[10, 20].map((r) => P("0001", "Cash reserve", `reserve ${r}%`, ["--sizing", FAV, "--reserve", String(r)])),
  ...[10, 20, 25].map((n) => P("0001", "Open-ladder limit", `favorite, max ${n} open`, ["--sizing", FAV, "--max-open", String(n)])),
  // ADR 0001: half rungs and tuning
  P("0001", "Half rungs", "half 4/6.5/10.5, TP 5/3/2, max 20", ["--sizing", HALF, "--max-open", "20"]),
  P("0001", "Half rungs", "half 4/6.5/10.5, TP 8/5/3, max 20", ["--sizing", "pct:4/6.5/10.5", "--max-open", "20"]),
  P("0001", "Half rungs", "half 4/6.5/10.5, TP 5/3/2, max 25", ["--sizing", HALF, "--max-open", "25"]),
  P("0001", "Half rungs", "half 4/6.5/10.5, TP 5/3/2, no limit", ["--sizing", HALF]),
  P("0001", "Half rungs", "quarter 2/3.25/5.25, TP 5/3/2, max 40", ["--sizing", "pct:2/3.25/5.25@5/3/2", "--max-open", "40"]),
  P("0001", "Half rungs", "half, escalation off", ["--sizing", HALF, "--max-open", "20", "--esc-step", "0"]),
  P("0001", "Half rungs", "half, escalation 0.5%", ["--sizing", HALF, "--max-open", "20", "--esc-step", "0.5"]),
  P("0001", "Half rungs", "half, R2/R3 confirmed by score", ["--sizing", HALF, "--max-open", "20", "--rung-confirm", "score"]),
  P("0001", "Half rungs", "half, R3 trigger at -50%", ["--sizing", HALF, "--max-open", "20", "--triggers", "-23.6/-50"]),
  P("0001", "Half rungs", "half + R4 safety net, fixed 2% TP", ["--sizing", "pct:4/6.5/10.5/10.5@5/3/2/2", "--max-open", "20", "--fixed-tp-from", "4"]),
  P("0001", "Half rungs", "favorite, TP cap 5", ["--sizing", FAV, "--tp-cap", "5"]),
  // ADR 0003: swing entries, rise gate
  ...["swing-hh", "swing-hh-hl"].flatMap((e) => ["none", "lower-low"].map((x) => P("0003", "Swing entry", `${e}, swing exit ${x}, favorite 8/13/21@8/5/3`, ["--sizing", "pct:8/13/21@8/5/3", "--entry", e, "--swing-exit", x]))),
  ...["swing-hh", "swing-hh-hl"].map((e) => P("0003", "Swing entry", `${e}, scaled ladder, 8/13/21`, ["--sizing", "pct:8/13/21", "--entry", e, "--ladder", "scaled"])),
  P("0003", "Swing entry", "score, next-open fill, 8/13/21@8/5/3", ["--sizing", "pct:8/13/21@8/5/3", "--entry-fill", "next-open"]),
  // ADR 0004: rise gate (its rank, shadow rank, one-per-day and classifier priority are replaced by the prior-year rank)
  ...["p33", "median", "p90"].map((g) => P("0004", "Swing rise gate", `rise gate ${g}, 8/13/21@8/5/3`, ["--sizing", "pct:8/13/21@8/5/3", "--rise-gate", g])),
  // ADR 0005: concurrent ladders per instrument
  ...[[300, [300, 500, 800, 1300]], [200, [200, 300, 500, 800]]].flatMap(([n, rungs]) => [
    M("0005", `Concurrent ladders, rungs ${n}`, "cap 1", { rungs, cap: 1 }),
    M("0005", `Concurrent ladders, rungs ${n}`, "cap 5", { rungs, cap: 5 }),
    M("0005", `Concurrent ladders, rungs ${n}`, "cap 5 R2-gated", { rungs, cap: 5, gate: "r2plus" }),
    M("0005", `Concurrent ladders, rungs ${n}`, "cap 10 R3-gated", { rungs, cap: 10, gate: "r3plus" }),
    M("0005", `Concurrent ladders, rungs ${n}`, "cap 10, no gate", { rungs, cap: 10 }),
    M("0005", `Concurrent ladders, rungs ${n}`, "cap 20, no gate", { rungs, cap: 20 }),
  ]),
  ...[10, 20, 50].map((t) => M("0005", "Total cap, rungs 300", `cap 5 R2-gated, total cap ${t}`, { cap: 5, gate: "r2plus", totalCap: t })),
  ...[8, 13, 21].map((tp) => M("0005", "Take-profit level, rungs 300", `cap 5 R2-gated, whole-ladder TP ${tp}%`, { cap: 5, gate: "r2plus", tpPct: tp })),
  ...[8, 13, 21].map((tp) => M("0005", "Take-profit level, rungs 300", `cap 5 R2-gated, per-rung TP ${tp}%`, { cap: 5, gate: "r2plus", tpPct: tp, perRungTp: true })),
  M("0005", "Take-profit level, rungs 300", "cap 5 R2-gated, per-rung TP 8/13/21/21", { cap: 5, gate: "r2plus", tpPct: [8, 13, 21, 21], perRungTp: true }),
];

const SKIPPED = [
  ["0002", "Every test", "Nike alone and its variants: one instrument, not the 91 list."],
  ["0003", "Statistics and single-instrument results", "S0LR.DE and the watchlist counts are descriptive statistics, not strategies. The 173-symbol list is another universe."],
  ["0004", "Same-day ranking, shadow-score rank, one R1 a day, classifier priority", "These are funding orders. The prior-year rank replaces them for every run."],
  ["0004", "Weekly €100 buy-and-hold and semi-blind", "weekly_dca_backtest.mjs funds same-day buys by random seeds and is not a ladder; it does not take the prior-year rank."],
  ["0001", "Bollinger entry, bull-to-bear candle entry, envelope, volatility filter, headroom gate, breakeven-only variants, drawdown reports", "The ADR records the rule but the harness has no flag for it."],
  ["0001", "Other universes (Frankfurt ETFs, bluechips, global large caps, 141 accumulating ETFs)", "Not the 91 list."],
];

const db = new DatabaseSync(path.join(ROOT, "data", "universe-100.db"), { readOnly: true });
const catalog = readCatalog();
const symbols = readSymbolList(LIST);
const seriesCache = new Map();
const seriesFor = (swing, dropTriggers) => {
  const key = `${swing}|${dropTriggers.join()}`;
  if (!seriesCache.has(key)) seriesCache.set(key, loadSeries(db, symbols, START, catalog, { swing, dropTriggers }).series);
  return seriesCache.get(key);
};

function runPortfolioVariant(v) {
  const opts = parseArgs(["--symbols", LIST, "--capital", String(CAPITAL), "--start", START, ...v.args]);
  const first = (x) => x[0];
  const sizing = parseSizing(first(opts.sizing));
  const entry = first(opts.entry);
  const swingExit = first(opts.swingExit);
  const swing = ["swing-hh", "swing-hh-hl"].includes(entry.split(":")[0]) || swingExit !== null;
  const r = runPortfolio({
    series: seriesFor(swing, opts.dropTriggers ?? []), sizing, capital: CAPITAL, start: START, end: null,
    exitMode: first(opts.exit), entryMode: entry, trendMode: first(opts.trend), protect: first(opts.protect), reservePct: first(opts.reserve),
    maxOpen: first(opts.maxOpen), escalationStepPct: first(opts.escStep), tpCapPts: first(opts.tpCap), triggersPct: first(opts.triggers),
    rungConfirm: first(opts.rungConfirm), fixedTpFromRung: first(opts.fixedTpFrom), minHistory: first(opts.minHistory), entryFill: first(opts.entryFill),
    ladder: first(opts.ladder), swingExit, riseGate: first(opts.riseGate), fundingRank: RANK,
  });
  return {
    returnPct: r.returnPct, net: r.endEquity - CAPITAL, realized: r.realizedNet, unrealized: r.openUnrealized, maxDrawdownPct: r.maxDrawdownPct,
    closed: r.closedCount, open: r.openAtEndCount, blocked: r.blocked.entries + r.blocked.adds, from: r.from, to: r.to,
  };
}

function runMultiVariant(v) {
  const r = runMulti({ series: seriesFor(false, []), start: START, capital: CAPITAL, rungs: [300, 500, 800, 1300], fundingRank: RANK, ...v.opts });
  return {
    returnPct: r.returnPct, net: r.net, realized: r.realizedNet, unrealized: r.unrealized, maxDrawdownPct: r.maxDrawdownPct,
    closed: r.closedCount, open: r.openAtEndCount, blocked: r.blocked.cash + r.blocked.rungCash + r.blocked.cap + r.blocked.gate + r.blocked.totalCap, from: r.from, to: r.to,
  };
}

function benchmark() {
  const rets = [];
  for (const s of seriesFor(false, []).values()) {
    const i = s.bars.findIndex((b) => dayKey(b.time) >= START);
    if (i < 1) continue;
    rets.push(s.bars[s.bars.length - 1].close / s.bars[i - 1].close - 1);
  }
  return { mean: (rets.reduce((a, b) => a + b, 0) / rets.length) * 100, n: rets.length };
}

const results = [];
for (const v of VARIANTS) {
  try {
    results.push({ ...v, ...(v.kind === "portfolio" ? runPortfolioVariant(v) : runMultiVariant(v)) });
  } catch (err) {
    results.push({ ...v, error: err.message });
  }
  process.stderr.write(".");
}
process.stderr.write("\n");

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const eur = (x) => `${x < 0 ? "−" : ""}€${Math.abs(Math.round(x)).toLocaleString("en-US")}`;
const pct = (x) => `${x < 0 ? "−" : ""}${Math.abs(x).toFixed(1)}%`;
const bench = benchmark();
const ok = results.filter((r) => !r.error);
const span = ok[0] ? `${ok[0].from} → ${ok[0].to}` : "";
const maxAbs = Math.max(1, ...ok.map((r) => Math.abs(r.returnPct)));

const row = (r) =>
  r.error
    ? `<tr class="err"><td>${esc(r.label)}</td><td colspan="7">not run: ${esc(r.error)}</td></tr>`
    : `<tr><td>${esc(r.label)}</td><td class="bar"><span class="${r.returnPct < 0 ? "neg" : "pos"}" style="width:${((Math.abs(r.returnPct) / maxAbs) * 100).toFixed(1)}%"></span><b>${pct(r.returnPct)}</b></td><td>${eur(r.net)}</td><td>${eur(r.realized)}</td><td>${eur(r.unrealized)}</td><td>${pct(r.maxDrawdownPct)}</td><td>${r.closed}</td><td>${r.open}</td></tr>`;

const adrs = [...new Set(VARIANTS.map((v) => v.adr))];
const sections = adrs
  .map((adr) => {
    const groups = [...new Set(VARIANTS.filter((v) => v.adr === adr).map((v) => v.group))];
    return `<h2>ADR ${adr}</h2>${groups
      .map((g) => {
        const rows = results.filter((r) => r.adr === adr && r.group === g);
        return `<h3>${esc(g)}</h3><table><thead><tr><th>Strategy</th><th>Return on €40k</th><th>Net</th><th>Realized</th><th>Unrealized</th><th>Max drawdown</th><th>Closed</th><th>Open at end</th></tr></thead><tbody>${rows.map(row).join("")}</tbody></table>`;
      })
      .join("")}`;
  })
  .join("");

const top = [...ok].sort((a, b) => b.returnPct - a.returnPct).slice(0, 10);
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>ADR strategies, 2026 YTD, 91 instruments, prior-year rank</title>
<style>
body{font:14px/1.45 system-ui,sans-serif;max-width:1100px;margin:24px auto;padding:0 16px;color:#1c1c1c}
h1{font-size:22px}h2{margin-top:36px;border-bottom:1px solid #ccc;padding-bottom:4px}h3{margin:20px 0 6px;font-size:15px}
table{border-collapse:collapse;width:100%;margin-bottom:8px}th,td{padding:4px 8px;border-bottom:1px solid #eee;text-align:right;white-space:nowrap}
th:first-child,td:first-child{text-align:left;white-space:normal}th{font-weight:600;background:#fafafa}
td.bar{position:relative;min-width:150px}td.bar span{position:absolute;left:0;top:3px;bottom:3px;opacity:.22}td.bar b{position:relative;font-weight:600}
.pos{background:#1a7f37}.neg{background:#c62828}.err td{color:#888}.note{color:#555}ul{margin:6px 0 6px 18px}
</style></head><body>
<h1>ADR strategies, 2026 year to date, 91 instruments</h1>
<p class="note">One fresh €40,000 account, ${esc(span)}, no top-ups, 91 instruments of <code>diversified-91.csv</code>. When several instruments compete for a rung or an R1 on the same day, the one with the best return in the previous calendar year gets the cash first; the order is fixed for the whole year, so there is no random seed. Return is net (realized after the 10% tax plus open ladders at the last close, before tax) over €40,000. Equal-weight buy-and-hold of the same ${bench.n} instruments over the same period: <b>${pct(bench.mean)}</b>.</p>
<h2>Top 10</h2>
<table><thead><tr><th>Strategy</th><th>ADR</th><th>Return</th><th>Max drawdown</th></tr></thead><tbody>${top.map((r) => `<tr><td>${esc(r.label)}</td><td>${r.adr}</td><td><b>${pct(r.returnPct)}</b></td><td>${pct(r.maxDrawdownPct)}</td></tr>`).join("")}</tbody></table>
${sections}
<h2>Not run</h2><ul>${SKIPPED.map(([adr, what, why]) => `<li><b>ADR ${adr}:</b> ${esc(what)}. ${esc(why)}</li>`).join("")}</ul>
<p class="note">Every strategy keeps the ADR's own settings except the funding order and the account. ADR 0005 runs use the 300 rungs and net TP 13% unless the group says otherwise, and 1%-per-30-days escalation applies except in per-rung runs. Generated by <code>tools/adr_prior_year_campaign.mjs</code>.</p>
</body></html>`;

const outArg = process.argv.indexOf("--out");
const out = path.resolve(outArg >= 0 ? process.argv[outArg + 1] : path.join(ROOT, "docs", "backtests", "adr-prior-year-ytd-2026.html"));
fs.writeFileSync(out, html);
console.log(JSON.stringify({ out, variants: results.length, failed: results.filter((r) => r.error).map((r) => `${r.label}: ${r.error}`) }, null, 1));
