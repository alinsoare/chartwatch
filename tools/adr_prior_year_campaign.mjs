#!/usr/bin/env node
/**
 * Every ADR strategy that runs on an instrument list (default the diversified 91-instrument list), one fresh €40k account per trading year,
 * repeated for each funding order (alphabetical, YTD rank, YTD rank with new R1s kept to the weakest N% by that rank,
 * prior-year rank). Writes one self-contained HTML comparison.
 *
 * --drop-variants dropped.json   with --combine: leave out the listed {adr, group, label} strategies; --keep-orders alpha,ytd keeps only those funding orders
 * --uid ID --ulabel TEXT    name the universe in a --json file; --combine a.json,b.json,... merges files of several universes into one report
 *   (--atr-variants adds the ATR-exit strategies to the variant list; every file being combined needs the same flags)
 *
 * Usage: node tools/adr_prior_year_campaign.mjs [--years 2022,2023,2024,2025,2026] [--orders alpha,ytd,ytd-bottom50,...]
 *   [--json runs.json]          run and write the results as JSON, no HTML
 *   [--from-json a.json,b.json] skip the runs, merge these files and render
 *   [--out docs/backtests/adr-prior-year-ytd-2026.html]
 *   [--db data/universe-100.db] [--list tools/universes/diversified-91.csv]   another database and its instrument list
 *
 * One process per year in parallel, then a render:
 *   for y in 2022 2023 2024 2025 2026; do node tools/adr_prior_year_campaign.mjs --years $y --json /tmp/c-$y.json & done; wait
 *   node tools/adr_prior_year_campaign.mjs --from-json /tmp/c-2022.json,/tmp/c-2023.json,/tmp/c-2024.json,/tmp/c-2025.json,/tmp/c-2026.json
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { dayKey, loadSeries, parseArgs, parseSizing, psarSeries, readCatalog, readSymbolList, runPortfolio } from "./ladder_portfolio_backtest.mjs";
import { gateEntries, symbolTypes } from "./macd_psar_stock_etf_backtest.mjs";
import { runMulti } from "./ladder_multi_backtest.mjs";
import { yearEnd } from "./year_end_rule.mjs";
import { defaultSettings } from "../web/reports/settings.js";
import { STATIC_SCHEDULE } from "./ladder_static_schedule.mjs";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const optArg = (name) => {
  const k = process.argv.indexOf(name);
  return k >= 0 ? process.argv[k + 1] : null;
};
const CAPITAL = Number(optArg("--capital") ?? 40000);
const LIST = optArg("--list") ? path.resolve(optArg("--list")) : path.join(ROOT, "tools", "universes", "diversified-91.csv");
const DB = optArg("--db") ? path.resolve(optArg("--db")) : path.join(ROOT, "data", "universe-100.db");
const YEARS = [2022, 2023, 2024, 2025, 2026];
const BOTTOM_PCTS = [100, 95, 90, 66, 50, 33];
const ORDERS = [
  { id: "alpha", label: "Alphabetical", fundingRank: null, bottomPct: null },
  { id: "ytd", label: "YTD", fundingRank: "ytd", bottomPct: null },
  ...BOTTOM_PCTS.map((p) => ({ id: `ytd-bottom${p}`, label: `YTD bottom ${p}%`, fundingRank: "ytd", bottomPct: p })),
  { id: "prior-year", label: "Prior year", fundingRank: "prior-year", bottomPct: null },
];

const FAV = "pct:8/13/21";
const HALF = "pct:4/6.5/10.5@5/3/2";
const P = (adr, group, label, args) => ({ adr, group, label, kind: "portfolio", args });
const M = (adr, group, label, opts) => ({ adr, group, label, kind: "multi", opts });
const SE = (adr, group, label, opts) => ({ adr, group, label, kind: "stocketf", opts });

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
  // ADR 0003: where the swing ladder rests its buys, L..H being the rise behind the signal and h its height
  P("0003", "Swing entry, buy levels", "swing-hh-hl, scaled: R1 next open, R2 at L, R3 at L − h/2, 8/13/21", ["--sizing", FAV, "--entry", "swing-hh-hl", "--ladder", "scaled"]),
  P("0003", "Swing entry, buy levels", "swing-hh-hl, scaled-mid: R1 limit at mid-rise, R2 at L, R3 at L − h, 8/13/21", ["--sizing", FAV, "--entry", "swing-hh-hl", "--ladder", "scaled-mid"]),
  P("0003", "Swing entry, buy levels", "swing-hh-hl, scaled-low: R1 limit at L, R2 at L − h, 8/13", ["--sizing", "pct:8/13", "--entry", "swing-hh-hl", "--ladder", "scaled-low"]),
  P("0003", "Swing entry, buy levels", "swing-hh-hl, scaled-prev: R1 limit at L, R2 and R3 at the two lows before, 8/13/21", ["--sizing", FAV, "--entry", "swing-hh-hl", "--ladder", "scaled-prev"]),
  // ADR 0004: rise gate (its shadow rank, one-per-day and classifier priority are replaced by the funding orders)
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

// ADR 0001: macd entry with psar exit (SAR 0.02/0.3), fixed rungs on the initial account, stocks sized apart from ETFs.
VARIANTS.push(SE("0001", "Stock and ETF sizing", "macd + psar 0.02/0.3, stocks 2/3/5 and ETFs 8/13/21 of the initial account, new ladders only when SMA75 ≥ SMA200", { stock: "pct:2/3/5", etf: "pct:8/13/21", slow: 200, psar: [0.02, 0.3] }));

// Entry and exit rules that were only ever tested apart. Off by default so the committed reports keep their 87 strategies.
if (process.argv.includes("--mixed")) {
  const M = (label, args) => P("0001", "Mixed entry and exit", label, ["--sizing", FAV, ...args]);
  VARIANTS.push(
    M("macd entry + psar exit", ["--entry", "macd", "--exit", "psar"]),
    M("macd entry + atr:2.5 exit", ["--entry", "macd", "--exit", "atr:2.5"]),
    M("macd entry + tp-candle exit", ["--entry", "macd", "--exit", "tp-candle"]),
    M("macd entry + tp-macd exit", ["--entry", "macd", "--exit", "tp-macd"]),
    M("candle entry + psar exit", ["--entry", "candle", "--exit", "psar"]),
    M("confirm entry + psar exit", ["--entry", "confirm", "--exit", "psar"]),
    M("confirm entry + tp-candle exit", ["--entry", "confirm", "--exit", "tp-candle"]),
    M("score+candle:2 entry + atr:2.5 exit", ["--entry", "score+candle:2", "--exit", "atr:2.5"]),
    M("macd entry + psar exit, sma200 trend gate", ["--entry", "macd", "--exit", "psar", "--trend", "sma200", "--protect", "no-rungs"]),
    M("macd entry + psar exit, max 5 open", ["--entry", "macd", "--exit", "psar", "--max-open", "5"]),
    P("0001", "Mixed entry and exit", "macd entry + psar exit, rungs 4/6/10", ["--sizing", "pct:4/6/10", "--entry", "macd", "--exit", "psar"]),
  );
}

// Fixed-amount buy at every score signal, never sold, until the cash is gone.
if (process.argv.includes("--dca")) {
  for (const pct of [1, 2, 5, 10]) {
    VARIANTS.push(M("0005", "Buy and hold at signals", `hold: ${pct}% of the account at every score signal, never sells`, { rungs: [(CAPITAL * pct) / 100], cap: Infinity, hold: true }));
  }
  for (const [entry, name] of [[undefined, "score"], ["macd", "macd"]]) {
    for (const pct of [1, 2, 5, 10]) {
      VARIANTS.push(M("0005", "Buy and hold at signals, uptrend only", `hold: ${pct}% of the account at every ${name} signal while SMA75 ≥ SMA200, never sells`, { rungs: [(CAPITAL * pct) / 100], cap: Infinity, hold: true, entry, trend: "sma75-200" }));
    }
  }
  for (const pct of [1, 2, 5, 10]) {
    VARIANTS.push(M("0005", "Buy and hold at signals", `hold: ${pct}% of the account at every macd signal, never sells`, { rungs: [(CAPITAL * pct) / 100], cap: Infinity, hold: true, entry: "macd" }));
  }
}

// The four ATR-exit ideas, each on the favorite sizing with R2/R3 gated by the screener at -10/-20 (the ADR 0001 ATR exit is the ungated baseline).
if (process.argv.includes("--atr-variants")) {
  const ENTRY = optArg("--atr-entry");
  const A = (group, label, exit, triggers = "-10/-20") =>
    P("ATR", ENTRY ? `${group} [${ENTRY} entry]` : group, label, ["--sizing", FAV, "--exit", exit, "--triggers", triggers, "--rung-confirm", "score", ...(ENTRY ? ["--entry", ENTRY] : [])]);
  VARIANTS.push(
    A("Gated baseline", "atr:2.5, gated rungs at -10/-20", "atr:2.5"),
    ...[0, 2, 4].map((n) => A("1. Arm trail at net gain", `trail armed at ${n}% net, 2.5 ATR`, `atr-arm:${n}:2.5`)),
    ...[4, 5].map((m) => A("2. Volatility band", `2.5 ATR, stop distance between ${m}% and 12%`, `atr-band:2.5:${m}:12`)),
    ...["2/4", "3/6", "4/8"].map((t) => A("3. ATR-scaled rungs", `atr:2.5, rungs at ${t.replace("/", " and ")} ATR from the first buy`, "atr:2.5", `atr:${t}`)),
    ...[["2.5", "3.5"], ["2.5", "5"], ["2", "3"]].map(([k1, k2]) => A("4. Wider stop after R2", `${k1} ATR on R1, ${k2} ATR from R2`, `atr-rung:${k1}:${k2}`)),
  );
  // --only-atr keeps just these strategies, so a run on another entry rule can be combined with the full run.
  if (process.argv.includes("--only-atr")) VARIANTS.splice(0, VARIANTS.length - 12);
}

// --extra-variants file.json: [{adr, group, label, args}] appended as portfolio strategies; --only-extra keeps just those, to be combined with a full run.
const EXTRA = optArg("--extra-variants");
if (EXTRA) {
  const list = JSON.parse(fs.readFileSync(path.resolve(EXTRA), "utf8"));
  VARIANTS.push(...list.map((v) => (v.opts ? M(v.adr, v.group, v.label, v.opts) : P(v.adr, v.group, v.label, v.args))));
  if (process.argv.includes("--only-extra")) VARIANTS.splice(0, VARIANTS.length - list.length);
}

// --min-score N: only the strategies that enter on the plain score signal, rerun with score >= N. Strategies with another entry
// rule are dropped, as is the one that removes score triggers (its entries come from the pre-computed flag, not the score).
const MIN_SCORE = optArg("--min-score");
if (MIN_SCORE) {
  const n = Number(MIN_SCORE);
  if (!(n >= 2)) throw new Error("--min-score must be a number of at least 2");
  const kept = VARIANTS.filter((v) =>
    v.kind === "portfolio" ? !v.args.includes("--entry") && !v.args.includes("--drop-trigger") : v.kind === "multi" && !v.opts.entry);
  VARIANTS.splice(0, VARIANTS.length, ...kept.map((v) => v.kind === "portfolio"
    ? { ...v, label: `${v.label} [score ≥ ${n}]`, args: [...v.args, "--entry", `score:${n}`] }
    : { ...v, label: `${v.label} [score ≥ ${n}]`, opts: { ...v.opts, minScore: n } }));
}

// --full ladder|allin: size every strategy to deploy the whole account and drop concurrent-ladder, open-ladder and cash-reserve limits.
// "ladder" scales the rung amounts so a complete ladder is 100% of the account; "allin" buys the whole account on the first rung.
const FULL = optArg("--full");
if (FULL) {
  if (!["ladder", "allin"].includes(FULL)) throw new Error("--full must be ladder or allin");
  const scalePct = (spec) => {
    const base = STATIC_SCHEDULE.rungAmountsEur;
    const m = spec === "static" ? { p: base.map((x) => x), t: null } : (() => { const x = /^pct:([\d./]+)(?:@([\d./]+))?$/.exec(spec); return { p: x[1].split("/").map(Number), t: x[2] ? x[2].split("/").map(Number) : null }; })();
    const sum = m.p.reduce((a, b) => a + b, 0);
    const pcts = FULL === "allin" ? [100] : m.p.map((x) => Math.round((x / sum) * 1e5) / 1e3);
    const tps = m.t ? m.t.slice(0, pcts.length) : null;
    return `pct:${pcts.join("/")}${tps ? `@${tps.join("/")}` : ""}`;
  };
  const strip = (args, flag) => { const i = args.indexOf(flag); return i < 0 ? args : [...args.slice(0, i), ...args.slice(i + 2)]; };
  VARIANTS.splice(0, VARIANTS.length, ...VARIANTS.map((v) => {
    if (v.kind === "portfolio") {
      let args = strip(strip([...v.args], "--max-open"), "--reserve");
      const i = args.indexOf("--sizing");
      if (i >= 0) args[i + 1] = scalePct(args[i + 1]);
      return { ...v, args };
    }
    if (v.kind === "multi" && v.opts.hold) return v;
    if (v.kind === "multi") {
      const rungs = v.opts.rungs ?? [300, 500, 800, 1300];
      const sum = rungs.reduce((a, b) => a + b, 0);
      const scaled = FULL === "allin" ? [CAPITAL] : rungs.map((x) => (x / sum) * CAPITAL);
      const tpPct = Array.isArray(v.opts.tpPct) ? v.opts.tpPct.slice(0, scaled.length) : v.opts.tpPct;
      return { ...v, opts: { ...v.opts, rungs: scaled, tpPct, cap: Infinity, totalCap: Infinity } };
    }
    return { ...v, opts: { ...v.opts, stock: scalePct(v.opts.stock), etf: scalePct(v.opts.etf) } };
  }));
}

// --drop-from dropped.json removes the listed strategies; --scale-sizing F then multiplies every pct rung size by F and keeps each strategy's own
// take-profits and limits. The "Half rungs" group is already scaled and static sizing is fixed euro amounts, so both are left out.
const DROP_FROM = optArg("--drop-from");
if (DROP_FROM) {
  const keys = new Set(JSON.parse(fs.readFileSync(path.resolve(DROP_FROM), "utf8")).map((v) => `${v.adr}|${v.group}|${v.label}`));
  VARIANTS.splice(0, VARIANTS.length, ...VARIANTS.filter((v) => !keys.has(`${v.adr}|${v.group}|${v.label}`)));
}
const SCALE = optArg("--scale-sizing");
if (SCALE) {
  const f = Number(SCALE);
  if (!(f > 0 && f < 1)) throw new Error("--scale-sizing must be a number between 0 and 1");
  const scalePct = (spec) => {
    const m = /^pct:([\d./]+)(@[\d./]+)?$/.exec(spec);
    return m ? `pct:${m[1].split("/").map((x) => Number((Number(x) * f).toFixed(4))).join("/")}${m[2] ?? ""}` : null;
  };
  const scaled = [];
  for (const v of VARIANTS) {
    if (v.group === "Half rungs") continue;
    const tag = { group: `${v.group} ×${f}`, label: `${v.label} [×${f} sizing]` };
    if (v.kind === "portfolio") {
      const i = v.args.indexOf("--sizing");
      const sc = i < 0 ? null : scalePct(v.args[i + 1]);
      if (sc) scaled.push({ ...v, ...tag, args: v.args.map((a, k) => (k === i + 1 ? sc : a)) });
    } else if (v.kind === "stocketf") {
      scaled.push({ ...v, ...tag, opts: { ...v.opts, stock: scalePct(v.opts.stock), etf: scalePct(v.opts.etf) } });
    }
  }
  VARIANTS.splice(0, VARIANTS.length, ...scaled);
}

const SKIPPED = [
  ["0002", "Every test", "Nike alone and its variants: one instrument, not a list."],
  ["0003", "Statistics and single-instrument results", "S0LR.DE and the watchlist counts are descriptive statistics, not strategies. The 173-symbol list is another universe."],
  ["0004", "Same-day ranking, shadow-score rank, one R1 a day, classifier priority", "These are funding orders. The orders compared here replace them."],
  ["0004", "Weekly €100 buy-and-hold and semi-blind", "weekly_dca_backtest.mjs funds same-day buys by random seeds and is not a ladder; it takes none of these funding orders."],
  ["0001", "Bollinger entry, bull-to-bear candle entry, envelope, volatility filter, headroom gate, breakeven-only variants, drawdown reports", "The ADR records the rule but the harness has no flag for it."],
  ["0001", "Other universes (Frankfurt ETFs, bluechips, global large caps, 141 accumulating ETFs)", "Not this list."],
];


const argOf = (name) => {
  const k = process.argv.indexOf(name);
  return k >= 0 ? process.argv[k + 1] : null;
};
const round = (x, d) => (Number.isFinite(x) ? Number(x.toFixed(d)) : null);
const first = (x) => x[0];

function runYear(year, orders) {
  const start = `${year}-01-01`;
  const end = `${year}-12-31`;
  const db = new DatabaseSync(DB, { readOnly: true });
  const catalog = readCatalog();
  const symbols = readSymbolList(LIST);
  const seriesCache = new Map();
  const seriesFor = (swing, dropTriggers) => {
    const key = `${swing}|${dropTriggers.join()}`;
    if (!seriesCache.has(key)) seriesCache.set(key, loadSeries(db, symbols, start, catalog, { swing, dropTriggers }).series);
    return seriesCache.get(key);
  };

  const lastDataDay = Math.max(...[...seriesFor(false, []).values()].map((s) => (s.bars.length ? dayKey(s.bars[s.bars.length - 1].time) : "")).map((d) => Date.parse(d)));
  // The rule needs bars after the year end; a year that runs to the last bar has none.
  const yearEndOf = (r, series) => {
    if (!(Date.parse(r.to) < lastDataDay)) return null;
    const y = yearEnd(r.openAtEnd, series, r.to, defaultSettings().taxRate);
    const sorted = [...y.waits].sort((a, b) => a - b);
    const at = (q) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] : null);
    return { a: round(((r.realizedNet + y.sold + y.marked) / CAPITAL) * 100, 3), b: round(((r.realizedNet + y.sold + y.afterWait) / CAPITAL) * 100, 3), losers: y.losers, never: y.neverHit, med: sorted.length ? sorted[Math.floor(0.5 * (sorted.length - 1))] : null, p90: at(0.9), max: sorted.length ? sorted[sorted.length - 1] : null };
  };

  const portfolio = (v, order) => {
    const opts = parseArgs(["--symbols", LIST, "--capital", String(CAPITAL), "--start", start, ...v.args]);
    const entry = first(opts.entry);
    const swingExit = first(opts.swingExit);
    const riseGate = first(opts.riseGate);
    const swing = ["swing-hh", "swing-hh-hl"].includes(entry.split(":")[0]) || swingExit !== null;
    const r = runPortfolio({
      series: seriesFor(swing, opts.dropTriggers ?? []), sizing: parseSizing(first(opts.sizing)), capital: CAPITAL, start, end,
      exitMode: first(opts.exit), entryMode: entry, trendMode: first(opts.trend), protect: first(opts.protect), reservePct: first(opts.reserve),
      maxOpen: first(opts.maxOpen), escalationStepPct: first(opts.escStep), tpCapPts: first(opts.tpCap), triggersPct: first(opts.triggers),
      rungConfirm: first(opts.rungConfirm), fixedTpFromRung: first(opts.fixedTpFrom), minHistory: first(opts.minHistory), entryFill: first(opts.entryFill),
      ladder: first(opts.ladder), swingExit, riseGate, fundingRank: order.fundingRank, bottomPct: order.bottomPct, collectLegs: true,
    });
    return {
      ret: r.returnPct, net: r.endEquity - CAPITAL, real: r.realizedNet, unreal: r.openUnrealized, dd: r.maxDrawdownPct, closed: r.closedCount, open: r.openAtEndCount, from: r.from, to: r.to, ye: yearEndOf(r, seriesFor(swing, opts.dropTriggers ?? [])),
      // Without a funding rank the harness funds a rise-gated day by rise value, not by symbol.
      ...(riseGate !== null && order.fundingRank === null && { note: "Same-day R1s are funded by rise value (the gate's own order), not alphabetically." }),
    };
  };
  const stockEtf = (v, order) => {
    const key = `stocketf|${JSON.stringify(v.opts)}`;
    if (!seriesCache.has(key)) {
      const { series } = loadSeries(db, symbols, start, catalog, { swing: false });
      for (const s of series.values()) {
        s.psarAbove = psarSeries(s.bars, ...v.opts.psar);
        gateEntries(s, v.opts.slow);
      }
      seriesCache.set(key, series);
    }
    const series = seriesCache.get(key);
    const types = symbolTypes(LIST);
    const etf = parseSizing(v.opts.etf);
    const stock = parseSizing(v.opts.stock);
    const r = runPortfolio({
      series, sizing: etf, sizingBySymbol: new Map(symbols.map((s) => [s, types.get(s) === "ETF" ? etf : stock])), fixedBasis: true,
      capital: CAPITAL, start, end, exitMode: "psar", entryMode: "macd", fundingRank: order.fundingRank, bottomPct: order.bottomPct, collectLegs: true,
    });
    return { ret: r.returnPct, net: r.endEquity - CAPITAL, real: r.realizedNet, unreal: r.openUnrealized, dd: r.maxDrawdownPct, closed: r.closedCount, open: r.openAtEndCount, from: r.from, to: r.to, ye: yearEndOf(r, series) };
  };
  const multi = (v, order) => {
    // The macd entry is the score signal with the MACD trough among its reasons, as in the portfolio runner; the trend gate
    // blocks signals while SMA75 is under SMA200 (instruments with under 200 bars never pass).
    const shaped = v.opts.entry === "macd" || v.opts.trend || v.opts.minScore;
    const series = shaped
      ? new Map([...seriesFor(false, [])].map(([k, s]) => {
          const c = { ...s, entry: s.entry.map((e, i) => (v.opts.minScore ? (s.score?.[i] ?? 0) >= v.opts.minScore : e && (v.opts.entry !== "macd" || s.macd?.[i] === true))) };
          if (v.opts.trend) gateEntries(c, 200);
          return [k, c];
        }))
      : seriesFor(false, []);
    // equalSplit: one buy per instrument of the account divided by the instruments that trade that year.
    const split = v.opts.equalSplit ? { rungs: [CAPITAL / series.size] } : {};
    const r = runMulti({ series, start, end, capital: CAPITAL, rungs: [300, 500, 800, 1300], fundingRank: order.fundingRank, bottomPct: order.bottomPct, ...v.opts, ...split });
    return { ret: r.returnPct, net: r.net, real: r.realizedNet, unreal: r.unrealized, dd: r.maxDrawdownPct, closed: r.closedCount, open: r.openAtEndCount, from: r.from, to: r.to, ye: yearEndOf(r, seriesFor(false, [])) };
  };

  const runs = [];
  let from = null;
  let to = null;
  VARIANTS.forEach((v, vi) => {
    for (const order of orders) {
      const key = { v: vi, y: year, o: order.id };
      try {
        const r = v.kind === "portfolio" ? portfolio(v, order) : v.kind === "stocketf" ? stockEtf(v, order) : multi(v, order);
        if (![r.ret, r.net, r.real, r.unreal, r.dd].every(Number.isFinite)) throw new Error("non-finite result");
        from ??= r.from;
        to ??= r.to;
        runs.push({ ...key, ret: round(r.ret, 3), net: round(r.net, 2), real: round(r.real, 2), unreal: round(r.unreal, 2), dd: round(r.dd, 3), closed: r.closed, open: r.open, ...(r.ye && { ye: r.ye }), ...(r.note && { note: r.note }) });
      } catch (err) {
        runs.push({ ...key, error: err.message });
      }
    }
    process.stderr.write(`\r${year}: ${vi + 1}/${VARIANTS.length}`);
  });
  process.stderr.write("\n");

  const rets = [];
  for (const s of seriesFor(false, []).values()) {
    const i = s.bars.findIndex((b) => dayKey(b.time) >= start);
    const j = s.bars.findLastIndex((b) => dayKey(b.time) <= end);
    if (i < 1 || j < i) continue;
    rets.push(s.bars[j].close / s.bars[i - 1].close - 1);
  }
  const bench = rets.length ? (rets.reduce((a, b) => a + b, 0) / rets.length) * 100 : null;
  return { year: { year, start, end, from, to, instruments: seriesFor(false, []).size, bench: round(bench, 3), benchN: rets.length }, runs };
}

function collect(years, orders) {
  const t0 = Date.now();
  const out = { universe: { id: optArg("--uid") ?? path.basename(LIST, ".csv"), label: optArg("--ulabel") ?? path.basename(LIST, ".csv") }, full: FULL, capital: CAPITAL, list: path.basename(LIST), listCount: readSymbolList(LIST).length, variants: VARIANTS.map(({ adr, group, label }) => ({ adr, group, label })), orders: orders.map(({ id, label }) => ({ id, label })), years: [], runs: [], skipped: SKIPPED };
  for (const y of years) {
    const r = runYear(y, orders);
    out.years.push(r.year);
    out.runs.push(...r.runs);
  }
  out.seconds = Math.round((Date.now() - t0) / 1000);
  return out;
}

function merge(files) {
  const parts = files.map((f) => JSON.parse(fs.readFileSync(f, "utf8")));
  const [head] = parts;
  for (const p of parts) {
    if (JSON.stringify(p.variants) !== JSON.stringify(head.variants)) throw new Error("the JSON files were run with different variant lists");
  }
  const orderIds = new Set(parts.flatMap((p) => p.orders.map((o) => o.id)));
  return {
    ...head,
    orders: ORDERS.filter((o) => orderIds.has(o.id)).map(({ id, label }) => ({ id, label })),
    years: parts.flatMap((p) => p.years).sort((a, b) => a.year - b.year),
    runs: parts.flatMap((p) => p.runs),
    seconds: parts.reduce((a, p) => a + (p.seconds ?? 0), 0),
  };
}

function combine(files) {
  const parts = files.map((f) => JSON.parse(fs.readFileSync(f, "utf8")));
  const [head] = parts;
  for (const p of parts) if (!p.universe) throw new Error("a JSON file has no universe; run it with --uid");
  const keyOf = (v) => `${v.adr}|${v.group}|${v.label}`;
  const allVariants = [];
  const indexOfKey = new Map();
  for (const p of parts) for (const v of p.variants) if (!indexOfKey.has(keyOf(v))) indexOfKey.set(keyOf(v), allVariants.push(v) - 1);
  for (const p of parts) p.runs = p.runs.map((r) => ({ ...r, v: indexOfKey.get(keyOf(p.variants[r.v])) }));
  head.variants = allVariants;
  const ids = [...new Set(parts.map((p) => p.universe.id))];
  const universes = ids.map((id) => {
    const mine = parts.filter((p) => p.universe.id === id);
    return { id, label: mine[0].universe.label, list: mine[0].list, listCount: mine[0].listCount, years: mine.flatMap((p) => p.years).sort((a, b) => a.year - b.year) };
  });
  const dropFile = argOf("--drop-variants");
  const dropKeys = new Set(dropFile ? JSON.parse(fs.readFileSync(dropFile, "utf8")).map((v) => `${v.adr}|${v.group}|${v.label}`) : []);
  const remap = new Map();
  const variants = head.variants.filter((v, i) => {
    if (dropKeys.has(`${v.adr}|${v.group}|${v.label}`)) return false;
    remap.set(i, remap.size);
    return true;
  });
  const keep = argOf("--keep-orders")?.split(",") ?? null;
  const orderIds = new Set(parts.flatMap((p) => p.orders.map((o) => o.id)).filter((id) => keep === null || keep.includes(id)));
  return {
    ...head,
    variants,
    orders: ORDERS.filter((o) => orderIds.has(o.id)).map(({ id, label }) => ({ id, label })),
    universes,
    years: universes[0].years,
    runs: parts.flatMap((p) => p.runs.filter((r) => orderIds.has(r.o) && remap.has(r.v)).map((r) => ({ ...r, v: remap.get(r.v), u: p.universe.id }))),
    seconds: parts.reduce((a, p) => a + (p.seconds ?? 0), 0),
  };
}

/** Runs in the page: the function's source is embedded in the HTML, so it can use nothing from this module. */
function client(D) {
  const $ = (sel) => document.querySelector(sel);
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const pct = (x, d = 1) => (x == null ? "–" : `${x < 0 ? "−" : ""}${Math.abs(x).toFixed(d)}%`);
  const eur = (x) => (x == null ? "–" : `${x < 0 ? "−" : ""}€${Math.abs(Math.round(x)).toLocaleString("en-US")}`);
  const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const orderIndex = new Map(D.orders.map((o, i) => [o.id, i]));
  const universes = D.universes ?? [{ id: "all", label: "All", years: D.years }];
  const multi = D.universes != null;
  const universeIndex = new Map(universes.map((u, i) => [u.id, i]));
  const years = [...new Set(universes.flatMap((u) => u.years.map((y) => y.year)))].sort((a, b) => a - b);

  const rows = D.runs.map((r) => ({ ...r, u: r.u ?? "all", universe: universes[universeIndex.get(r.u ?? "all")].label, yeb: r.ye?.b ?? null, yelosers: r.ye?.losers ?? null, yemed: r.ye?.med ?? null, yep90: r.ye?.p90 ?? null, yemax: r.ye?.max ?? null, yenever: r.ye?.never ?? null, ...D.variants[r.v], oi: orderIndex.get(r.o), order: D.orders[orderIndex.get(r.o)].label }));
  const cell = new Map(rows.map((r) => [`${r.u}|${r.v}|${r.y}|${r.o}`, r]));
  for (const u of universes) for (const y of years) {
    for (const o of D.orders) {
      const ranked = rows.filter((r) => r.u === u.id && r.y === y && r.o === o.id && r.error === undefined).sort((a, b) => b.ret - a.ret);
      ranked.forEach((r, i) => (r.rank = i > 0 && ranked[i - 1].ret === r.ret ? ranked[i - 1].rank : i + 1));
    }
  }

  const all = { adr: [...new Set(D.variants.map((v) => v.adr))], group: [...new Set(D.variants.map((v) => v.group))], year: years, order: D.orders.map((o) => o.id), universe: universes.map((u) => u.id) };
  const chipLabel = { universe: (v) => universes[universeIndex.get(v)].label, adr: (v) => (/^\d+$/.test(v) ? `ADR ${v}` : v), group: (v) => v, year: (v) => String(v), order: (v) => D.orders[orderIndex.get(v)].label };
  const F = {};
  const S = { view: "table", pivotYear: "all", sort: { table: [{ k: "ret", d: -1 }], pivot: [{ k: "mean", d: -1 }], "pivot-u": [{ k: "mean", d: -1 }] } };
  const resetFilters = () => {
    for (const k of Object.keys(all)) F[k] = new Set(all[k]);
    F.q = "";
    F.min = null;
    F.notRun = false;
  };
  resetFilters();

  const groupsShown = () => all.group.filter((g) => D.variants.some((v) => v.group === g && F.adr.has(v.adr)));
  function drawChips() {
    for (const k of Object.keys(all)) {
      const values = k === "group" ? groupsShown() : all[k];
      if (!$(`#chips-${k}`)) continue;
      $(`#chips-${k}`).innerHTML =
        values.map((v, i) => `<button type="button" class="chip" data-k="${k}" data-i="${all[k].indexOf(v)}" aria-pressed="${F[k].has(v)}">${esc(chipLabel[k](v))}</button>`).join("") +
        `<button type="button" class="mini" data-k="${k}" data-all="1">all</button><button type="button" class="mini" data-k="${k}" data-all="0">none</button>`;
    }
  }

  const yeCells = (r) => (r.ye ? `<td class="num"><b>${pct(r.ye.b)}</b></td><td>${r.ye.losers}</td><td>${r.ye.med ?? "–"}</td><td>${r.ye.p90 ?? "–"}</td><td>${r.ye.max ?? "–"}</td><td>${r.ye.never}</td>` : `<td colspan="6" class="text" title="The year runs to the last bar, so there is no later bar to wait on">n/a</td>`);
  const COLS = {
    table: [
      { k: "label", t: "Strategy", text: true },
      { k: "adr", t: "ADR", text: true },
      { k: "group", t: "Group", text: true },
      ...(multi ? [{ k: "universe", t: "Universe", text: true }] : []),
      { k: "y", t: "Year" },
      { k: "oi", t: "Order", asc: true },
      { k: "ret", t: "Return on €40k" },
      { k: "net", t: "Net" },
      { k: "real", t: "Realized" },
      { k: "unreal", t: "Unrealized" },
      { k: "dd", t: "Max drawdown", asc: true },
      { k: "closed", t: "Closed" },
      { k: "open", t: "Open at end" },
      { k: "yeb", t: "Year-end return", tip: "Last trading day: ladders in profit are sold at the close, ladders at a loss move their take-profit to the blended entry price and wait for it. A ladder that never reaches it by the last bar is valued at that bar's close. Not available for the year that runs to the last bar." },
      { k: "yelosers", t: "Waiting", tip: "Ladders (or rungs, for per-rung take-profit) at a loss on the last trading day" },
      { k: "yemed", t: "Median wait, days", asc: true, tip: "Calendar days from the year end to the first later bar that touches the break-even price, median over the waiting ladders that reached it" },
      { k: "yep90", t: "90th pct, days", asc: true },
      { k: "yemax", t: "Longest wait, days", asc: true },
      { k: "yenever", t: "Never reached", asc: true, tip: "Waiting ladders that had not touched break-even by the last bar" },
    ],
  };
  const dimsOf = (by) => (by === "universe" ? universes.filter((u) => F.universe.has(u.id)) : D.orders.filter((o) => F.order.has(o.id)));
  const pivotCols = (by = "order") => [
    { k: "label", t: "Strategy", text: true },
    { k: "adr", t: "ADR", text: true },
    { k: "group", t: "Group", text: true },
    ...dimsOf(by).map((o) => ({ k: `o:${o.id}`, t: o.label, heat: true })),
    { k: "spread", t: "Spread", tip: `Best minus worst of the shown ${by === "universe" ? "universes" : "orders"}, in points` },
    { k: "best", t: by === "universe" ? "Best universe" : "Best order", text: true },
    { k: "mean", t: "Mean, all years", heat: true, tip: "Mean return over every year, shown universe and shown order" },
    { k: "yemean", t: "Year-end return, mean", heat: true, tip: "Mean of the year-end-rule return over the runs that have later bars" },
    { k: "yewait", t: "Median wait, days", asc: true, tip: "Median over those runs of each run's median days to reach break-even" },
    { k: "rank", t: "Avg rank", asc: true, tip: `Rank among the ${D.variants.length} strategies within each universe, year and order (1 is best), averaged over the shown ones` },
  ];

  function sorted(list, view, cols) {
    const by = S.sort[view].filter((s) => cols.some((c) => c.k === s.k));
    const text = new Set(cols.filter((c) => c.text).map((c) => c.k));
    return [...list].sort((a, b) => {
      for (const { k, d } of by) {
        const [x, y] = [a[k], b[k]];
        if (x == null || y == null) {
          if (x == null && y == null) continue;
          return x == null ? 1 : -1;
        }
        const c = text.has(k) ? String(x).localeCompare(String(y), "en", { numeric: true }) : x - y;
        if (c !== 0) return c * d;
      }
      return 0;
    });
  }
  const head = (cols, view) =>
    `<thead><tr>${cols
      .map((c) => {
        const at = S.sort[view].findIndex((s) => s.k === c.k);
        const mark = at < 0 ? "" : `<span class="arrow">${S.sort[view][at].d > 0 ? "▲" : "▼"}${S.sort[view].length > 1 ? at + 1 : ""}</span>`;
        return `<th tabindex="0" data-k="${esc(c.k)}" class="${c.text ? "text" : ""}" ${c.tip ? `title="${esc(c.tip)}"` : ""} aria-sort="${at < 0 ? "none" : S.sort[view][at].d > 0 ? "ascending" : "descending"}">${esc(c.t)}${mark}</th>`;
      })
      .join("")}</tr></thead>`;
  const scaleOf = (values) => {
    const abs = values.filter((v) => v != null).map(Math.abs).sort((a, b) => a - b);
    return Math.max(2, abs.length ? abs[Math.floor(0.95 * (abs.length - 1))] : 0);
  };
  const heat = (v, scale) => (v == null ? "" : `background:rgba(${v < 0 ? "190,45,45" : "30,110,190"},${(Math.min(1, Math.abs(v) / scale) * 0.6).toFixed(3)})`);
  const matchText = (v) => {
    const words = F.q.toLowerCase().split(/\s+/).filter(Boolean);
    const hay = `${v.label} ${v.group} adr ${v.adr}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  };

  const uCell = (r) => (multi ? `<td class="text">${esc(r.universe)}</td>` : "");
  function drawTable() {
    const cols = COLS.table;
    const shown = rows.filter((r) => F.universe.has(r.u) && F.adr.has(r.adr) && F.group.has(r.group) && F.year.has(r.y) && F.order.has(r.o) && matchText(r) && (r.error === undefined ? F.min === null || r.ret >= F.min : F.notRun));
    const scale = scaleOf(shown.map((r) => r.ret));
    const body = sorted(shown, "table", cols)
      .map((r) =>
        r.error !== undefined
          ? `<tr class="err"><td class="text">${esc(r.label)}</td><td class="text">${r.adr}</td><td class="text">${esc(r.group)}</td>${uCell(r)}<td>${r.y}</td><td>${esc(r.order)}</td><td colspan="13" class="text">not run: ${esc(r.error)}</td></tr>`
          : `<tr><td class="text">${esc(r.label)}${r.note ? `<sup title="${esc(r.note)}">†</sup>` : ""}</td><td class="text">${r.adr}</td><td class="text">${esc(r.group)}</td>${uCell(r)}<td>${r.y}</td><td>${esc(r.order)}</td><td class="num" style="${heat(r.ret, scale)}"><b>${pct(r.ret)}</b></td><td>${eur(r.net)}</td><td>${eur(r.real)}</td><td>${eur(r.unreal)}</td><td>${pct(r.dd)}</td><td class="${r.closed < 15 ? "thin" : ""}">${r.closed}</td><td>${r.open}</td>${yeCells(r)}</tr>`,
      )
      .join("");
    $("#grid").innerHTML = head(cols, "table") + `<tbody>${body}</tbody>`;
    $("#count").textContent = `${shown.length.toLocaleString("en-US")} of ${rows.length.toLocaleString("en-US")} runs`;
  }

  function drawPivot(by) {
    const cols = pivotCols(by);
    const shownU = universes.filter((u) => F.universe.has(u.id));
    const shownO = D.orders.filter((o) => F.order.has(o.id));
    const dims = dimsOf(by);
    const pick = S.pivotYear === "all" ? years : [Number(S.pivotYear)];
    const lines = [];
    D.variants.forEach((v, vi) => {
      if (!F.adr.has(v.adr) || !F.group.has(v.group) || !matchText(v)) return;
      const line = { ...v, tips: {} };
      const everything = [];
      const ranks = [];
      const yes = [];
      for (const d of dims) {
        const us = by === "universe" ? [d] : shownU;
        const os = by === "universe" ? shownO : [d];
        const got = us.flatMap((u) => os.flatMap((o) => pick.map((y) => cell.get(`${u.id}|${vi}|${y}|${o.id}`)))).filter(Boolean);
        const ok = got.filter((r) => r.error === undefined);
        line[`o:${d.id}`] = ok.length ? mean(ok.map((r) => r.ret)) : null;
        const failed = got.filter((r) => r.error !== undefined);
        line.tips[`o:${d.id}`] = failed.length ? `not run in ${failed.length} of ${got.length} runs: ${failed[0].error}` : `${ok.length} runs, ${ok.reduce((a, r) => a + r.closed, 0)} closed ladders`;
        yes.push(...ok.filter((r) => r.ye));
      }
      for (const u of shownU) for (const o of shownO) for (const y of years) {
        const r = cell.get(`${u.id}|${vi}|${y}|${o.id}`);
        if (r && r.error === undefined) {
          everything.push(r.ret);
          ranks.push(r.rank);
        }
      }
      const vals = dims.map((d) => ({ d, v: line[`o:${d.id}`] })).filter((x) => x.v != null);
      line.yemean = yes.length ? mean(yes.map((r) => r.ye.b)) : null;
      const meds = yes.map((r) => r.ye.med).filter((x) => x != null).sort((a, b) => a - b);
      line.yewait = meds.length ? meds[Math.floor((meds.length - 1) / 2)] : null;
      line.mean = mean(everything);
      line.rank = mean(ranks);
      line.spread = vals.length > 1 ? Math.max(...vals.map((x) => x.v)) - Math.min(...vals.map((x) => x.v)) : null;
      line.best = vals.length ? vals.reduce((a, b) => (b.v > a.v ? b : a)).d.label : null;
      if (F.min !== null && !(line.mean >= F.min)) return;
      lines.push(line);
    });
    const scale = scaleOf(lines.flatMap((l) => cols.filter((c) => c.heat).map((c) => l[c.k])));
    const body = sorted(lines, S.view, cols)
      .map(
        (l) =>
          `<tr>${cols
            .map((c) => {
              if (c.text) return `<td class="text">${l[c.k] == null ? "–" : esc(l[c.k])}</td>`;
              if (c.heat) return `<td class="num" style="${heat(l[c.k], scale)}" title="${esc(l.tips[c.k] ?? "")}">${l[c.k] == null ? "n/a" : pct(l[c.k])}</td>`;
              return `<td>${l[c.k] == null ? "–" : l[c.k].toFixed(1)}</td>`;
            })
            .join("")}</tr>`,
      )
      .join("");
    $("#grid").innerHTML = head(cols, S.view) + `<tbody>${body}</tbody>`;
    $("#count").textContent = `${lines.length} of ${D.variants.length} strategies, ${S.pivotYear === "all" ? "mean of all years" : S.pivotYear} per ${by}`;
  }

  function draw() {
    drawChips();
    document.body.dataset.view = S.view === "table" ? "table" : "pivot";
    for (const b of document.querySelectorAll("#views button")) b.setAttribute("aria-pressed", String(b.dataset.view === S.view));
    $("#min-hint").textContent = S.view === "table" ? "on each run's return" : "on the mean of all years";
    if (S.view === "table") drawTable();
    else drawPivot(S.view === "pivot-u" ? "universe" : "order");
  }

  $("#pivot-year").innerHTML = `<option value="all">All years (mean)</option>${years.map((y) => `<option value="${y}">${y}</option>`).join("")}`;
  $("#filters").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-k]");
    if (!b) return;
    const k = b.dataset.k;
    if (b.dataset.all !== undefined) F[k] = new Set(b.dataset.all === "1" ? all[k] : []);
    else {
      const v = all[k][Number(b.dataset.i)];
      if (e.altKey || e.metaKey) F[k] = new Set([v]);
      else if (F[k].has(v)) F[k].delete(v);
      else F[k].add(v);
    }
    draw();
  });
  $("#q").addEventListener("input", (e) => {
    F.q = e.target.value;
    draw();
  });
  $("#min").addEventListener("input", (e) => {
    F.min = e.target.value.trim() === "" || !Number.isFinite(Number(e.target.value)) ? null : Number(e.target.value);
    draw();
  });
  $("#not-run").addEventListener("change", (e) => {
    F.notRun = e.target.checked;
    draw();
  });
  $("#pivot-year").addEventListener("change", (e) => {
    S.pivotYear = e.target.value;
    draw();
  });
  $("#views").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-view]");
    if (!b) return;
    S.view = b.dataset.view;
    draw();
  });
  $("#reset").addEventListener("click", () => {
    resetFilters();
    $("#q").value = "";
    $("#min").value = "";
    $("#not-run").checked = false;
    draw();
  });
  const sortBy = (th, add) => {
    const k = th.dataset.k;
    const cols = S.view === "table" ? COLS.table : pivotCols(S.view === "pivot-u" ? "universe" : "order");
    const col = cols.find((c) => c.k === k);
    const list = S.sort[S.view];
    const at = list.findIndex((s) => s.k === k);
    const fresh = { k, d: col.text || col.asc ? 1 : -1 };
    if (add) {
      if (at >= 0) list[at].d *= -1;
      else list.push(fresh);
    } else {
      S.sort[S.view] = [at === 0 && list.length === 1 ? { k, d: -list[0].d } : fresh];
    }
    draw();
  };
  $("#grid").addEventListener("click", (e) => {
    const th = e.target.closest("th[data-k]");
    if (th) sortBy(th, e.shiftKey);
  });
  $("#grid").addEventListener("keydown", (e) => {
    const th = e.target.closest("th[data-k]");
    if (th && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      sortBy(th, e.shiftKey);
    }
  });
  draw();
}

function render(D) {
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const pct = (x) => (x == null ? "–" : `${x < 0 ? "−" : ""}${Math.abs(x).toFixed(1)}%`);
  const median = (xs) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : null;
  };
  const ok = D.runs.filter((r) => r.error === undefined);
  const failed = D.runs.filter((r) => r.error !== undefined);
  const multi = D.universes != null;
  const universes = D.universes ?? [{ id: "all", label: "", list: D.list, listCount: D.listCount ?? 91, years: D.years }];
  const uOf = (r) => r.u ?? "all";
  const yearRows = universes
    .flatMap((u) => u.years.map((y) => ({ u, y })))
    .map(({ u, y }) => {
      const mine = ok.filter((r) => uOf(r) === u.id && r.y === y.year);
      const best = mine.reduce((a, b) => (a === null || b.ret > a.ret ? b : a), null);
      const o = best && D.orders.find((x) => x.id === best.o).label;
      return `<tr>${multi ? `<td class="text">${esc(u.label)}</td>` : ""}<td>${y.year}</td><td>${esc(y.from ?? y.start)} → ${esc(y.to ?? y.end)}</td><td>${y.benchN} of ${y.instruments}</td><td><b>${pct(y.bench)}</b></td><td>${pct(median(mine.map((r) => r.ret)))}</td><td class="text">${best ? `${pct(best.ret)}: ${esc(D.variants[best.v].label)} (${esc(o)})` : "–"}</td></tr>`;
    })
    .join("");
  const orderTable = (u) => D.orders
    .map((o) => {
      const cells = u.years
        .map((y) => {
          const rets = ok.filter((r) => uOf(r) === u.id && r.y === y.year && r.o === o.id).map((r) => r.ret);
          return `<td>${pct(median(rets))}</td>`;
        })
        .join("");
      return `<tr><td class="text">${esc(o.label)}</td>${cells}</tr>`;
    })
    .join("");
  const orderSections = universes
    .map((u) => `${multi ? `<h3>${esc(u.label)}</h3>` : ""}<table class="summary"><thead><tr><th class="text">Order</th>${u.years.map((y) => `<th>${y.year}</th>`).join("")}</tr></thead><tbody>${orderTable(u)}</tbody></table>`)
    .join("");
  const reasons = new Map();
  for (const r of failed) {
    if (!reasons.has(r.error)) reasons.set(r.error, []);
    reasons.get(r.error).push(r);
  }
  const failedList = [...reasons]
    .map(([why, rs]) => {
      const names = [...new Set(rs.map((r) => `${multi ? `${universes.find((u) => u.id === uOf(r)).label}, ` : ""}${/^\d+$/.test(D.variants[r.v].adr) ? "ADR " : ""}${D.variants[r.v].adr}, ${D.variants[r.v].group}: ${D.variants[r.v].label}`))];
      const orders = [...new Set(rs.map((r) => D.orders.find((o) => o.id === r.o).label))];
      const yrs = [...new Set(rs.map((r) => r.y))].sort();
      return `<li><b>${rs.length} runs not run:</b> ${esc(why)}. Strategies: ${esc(names.join("; "))}. Orders: ${esc(orders.join(", "))}. Years: ${yrs.join(", ")}.</li>`;
    })
    .join("");
  const span = `${D.years[0].year}–${D.years[D.years.length - 1].year}`;
  const title = multi
    ? `ADR and ATR-exit strategies by trading year, funding order and universe, ${span}, ${universes.length} universes`
    : `ADR strategies by trading year and funding order, ${span}, ${D.listCount ?? 91} instruments`;
  const json = JSON.stringify({ variants: D.variants, orders: D.orders, years: D.years, universes: D.universes, runs: D.runs }).replace(/</g, "\\u003c");

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1c1c1c;--muted:#5c5c5c;--line:#e3e3e3;--head:#f6f6f6;--chip:#f0f0f0;--on:#1f5fa8;--on-fg:#fff}
@media (prefers-color-scheme:dark){:root{--bg:#161618;--fg:#e8e8e8;--muted:#a0a0a0;--line:#333;--head:#222226;--chip:#2a2a2e;--on:#5b9be0;--on-fg:#0d0d0d}}
body{font:14px/1.45 system-ui,sans-serif;max-width:2250px;margin:24px auto;padding:0 16px;color:var(--fg);background:var(--bg)}
h1{font-size:22px}h3{font-size:14px;margin:14px 0 4px}h2{margin-top:32px;border-bottom:1px solid var(--line);padding-bottom:4px;font-size:17px}
.note{color:var(--muted)}ul{margin:6px 0 6px 18px;padding:0}li{margin:3px 0}code{font-size:13px}
table{border-collapse:collapse}th,td{padding:4px 8px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}
th{font-weight:600;background:var(--head)}td.text,th.text{text-align:left}td.sub{color:var(--muted);font-size:12px}
.summary{margin:8px 0 16px}.summary td.text{white-space:normal}
#filters{display:grid;grid-template-columns:max-content 1fr;gap:6px 12px;align-items:start;margin:12px 0}
#filters .name{color:var(--muted);padding-top:3px}
.chips{display:flex;flex-wrap:wrap;gap:4px}
button{font:inherit;color:inherit;cursor:pointer}
.chip{border:1px solid var(--line);background:var(--chip);border-radius:12px;padding:1px 9px;opacity:.6}
.chip[aria-pressed=true]{background:var(--on);color:var(--on-fg);border-color:var(--on);opacity:1}
.mini{border:0;background:none;color:var(--muted);text-decoration:underline;padding:1px 4px;font-size:12px}
input[type=search],input[type=number],select{font:inherit;color:inherit;background:var(--bg);border:1px solid var(--line);border-radius:4px;padding:3px 6px}
input[type=search]{width:260px}input[type=number]{width:80px}
.row{display:flex;flex-wrap:wrap;gap:6px 16px;align-items:center}
#views button,#reset{border:1px solid var(--line);background:var(--chip);padding:3px 12px;border-radius:4px}
#views button[aria-pressed=true]{background:var(--on);color:var(--on-fg);border-color:var(--on)}
body[data-view=table] .pivot-only,body[data-view=pivot] .table-only{display:none}
#wrap{max-height:80vh;overflow:auto;border:1px solid var(--line);margin-top:8px}
#grid{width:100%}#grid th{position:sticky;top:0;z-index:1;cursor:pointer;user-select:none}#grid th:focus-visible{outline:2px solid var(--on);outline-offset:-2px}
#grid td.text{white-space:normal;min-width:70px}#grid td:first-child{min-width:260px}
#grid td.num{font-variant-numeric:tabular-nums}.arrow{font-size:10px;margin-left:3px;color:var(--on)}
.err td{color:var(--muted)}td.thin{color:var(--muted);font-style:italic}sup{cursor:help;color:var(--on)}
#count{color:var(--muted)}
</style></head><body>
<h1>${esc(title)}</h1>
<p class="note">${D.variants.length} strategies × ${D.years.length} trading years × ${D.orders.length} funding orders = ${D.runs.length.toLocaleString("en-US")} runs (${ok.length.toLocaleString("en-US")} completed, ${failed.length} not run) ${multi ? `across ${universes.length} universes: ${universes.map((u) => `${esc(u.label)} (${u.listCount} instruments, <code>${esc(u.list)}</code>)`).join("; ")}` : `on the ${D.listCount ?? 91} instruments of <code>${esc(D.list)}</code>`}. Each year is its own fresh €${D.capital.toLocaleString("en-US")} account that trades only inside the year; positions still open at the year's last bar are valued at that close.</p>
<h2>Benchmark and years</h2>
<table class="summary"><thead><tr>${multi ? '<th class="text">Universe</th>' : ""}<th>Year</th><th>Bars traded</th><th>Instruments with a prior bar</th><th>Equal-weight buy-and-hold</th><th>Median run</th><th class="text">Best run</th></tr></thead><tbody>${yearRows}</tbody></table>
<h2>Funding order at a glance</h2>
<p class="note">Median return of the ${D.variants.length} strategies per order and year.</p>
${orderSections}
<h2>Method</h2>
<ul class="note">
<li><b>Account:</b> fresh €${D.capital.toLocaleString("en-US")} on 1 January of each year, no top-ups, nothing carried between years. Return is net over €${D.capital.toLocaleString("en-US")}: realized after tax plus open ladders at the last close, before tax.</li>
<li><b>Tax:</b> 10%, charged per leg on each winning rung's gain; a losing rung does not reduce it.</li>
<li><b>Alphabetical:</b> no rank. Rungs of open ladders are bought first, then new R1s by symbol. With a rise gate (ADR 0004, marked †) the harness funds same-day R1s by rise value instead.</li>
<li><b>YTD:</b> rung buys and new R1s share one queue, best return so far in the calendar year first. In the first 20 bars of a year the rank is the previous year's full return. The rank reads closes before the bar only.</li>
${D.orders.some((o) => o.id.startsWith("ytd-bottom")) ? `<li><b>YTD bottom N%:</b> a cut keeps new R1s to the weakest N% of the day's instruments by YTD rank value: of the n instruments with a rank value that day, the lowest ceil(N% × n), ties at the cut included. Bottom 100% is every instrument, bottom 33% the weakest third. Among the eligible, funding is still best YTD first, and rungs of open ladders are never filtered.</li>` : ""}
${D.orders.some((o) => o.id === "prior-year") ? `<li><b>Prior year:</b> the queue ordered by the previous calendar year's return, fixed for the whole year.</li>` : ""}
<li><b>Take-profit escalation:</b> 1% per 30 days on every run unless the label says otherwise (escalation off, 0.5%, fixed TP) and except the ADR 0005 per-rung TP runs, which have none. ADR 0005 runs use rungs 300/500/800/1300 and net TP 13% unless the group says otherwise.</li>
<li><b>Noise:</b> a year with fewer than 15 closed ladders (grey italic count) says little; one or two exits decide the return.</li>
<li><b>Pivot:</b> "Mean, all years" averages a strategy's return over every year and the shown orders. "Avg rank" ranks the ${D.variants.length} strategies within each year and order (1 is best) and averages the same way.</li>
${multi ? `<li><b>Universes:</b> Diversified 91 and My lists 36 are the lists of the earlier single-universe reports. The two main-ETF lists were rebuilt, because the original <code>main5.csv</code> and <code>mainall.csv</code> were not kept: "Main ETFs 54" is every ticker of <code>data/broker-reports/ETFs.txt</code> that has bars in <code>wide-eur-usd.db</code>, "Main ETFs 5" its first five with bars in every year 2022–2026. Their benchmarks and results therefore differ from the earlier main-ETF reports. Strategy ranks are computed within each universe.</li>
<li><b>ATR variants (group "ATR"):</b> all use the favorite sizing pct:8/13/21 with R2/R3 bought only on a score ≥ 2 close at or below the trigger, triggers −10/−20 unless stated. The "Gated baseline" is the plain <code>atr:2.5</code> exit under those rules. 1: the trail starts once the close reaches the blended average plus the stated net gain, and the stop never falls below that level. 2: the TP-armed trail's distance is 2.5 ATR clamped between the stated percent and 12% of the close. 3: R2/R3 triggers are the stated multiples of ATR% at the first buy instead of fixed percentages (exit atr:2.5). 4: the TP-armed trail uses the first multiple while only R1 is held and the second from R2 on.</li>` : ""}
${D.variants.some((v) => v.label.includes("sizing]")) ? `<li><b>Scaled sizing (groups ending ×0.5 and ×0.25):</b> the same strategy with every percentage rung size multiplied by the factor; take-profits, entries, exits and limits are unchanged. The "Half rungs" group, static sizing and the fixed-euro strategies have no scaled copy.</li>` : ""}
<li>Every strategy keeps its ADR's own settings except the funding order, the account and the window. Generated by <code>tools/adr_prior_year_campaign.mjs</code>.</li>
</ul>
<h2>Not run</h2>
<ul class="note">${failedList || "<li>Every strategy, year and order combination ran.</li>"}${multi ? "" : D.skipped.map(([adr, what, why]) => `<li><b>ADR ${adr}:</b> ${esc(what)}. ${esc(why)}</li>`).join("")}</ul>
<h2>Comparison</h2>
<div class="row"><span id="views"><button type="button" data-view="table">Runs</button> <button type="button" data-view="pivot">Pivot: strategy × order</button>${multi ? ' <button type="button" data-view="pivot-u">Pivot: strategy × universe</button>' : ""}</span>
<label class="pivot-only">Year <select id="pivot-year"></select></label>
<label>Search <input id="q" type="search" placeholder="strategy or group"></label>
<label>Min return % <input id="min" type="number" step="1"> <span class="note" id="min-hint"></span></label>
<label class="table-only"><input id="not-run" type="checkbox"> show not-run rows</label>
<button type="button" id="reset">Reset</button> <span id="count"></span></div>
<div id="filters">
${multi ? '<span class="name">Universe</span><div class="chips" id="chips-universe"></div>' : ""}
<span class="name">ADR / ATR</span><div class="chips" id="chips-adr"></div>
<span class="name">Group</span><div class="chips" id="chips-group"></div>
<span class="name table-only">Year</span><div class="chips table-only" id="chips-year"></div>
<span class="name">Order</span><div class="chips" id="chips-order"></div>
</div>
<p class="note">Click a chip to toggle it, alt-click to keep only that one. Click a column to sort, shift-click to add a second key. Blue cells are gains, red cells losses.</p>
<div id="wrap"><table id="grid"></table></div>
<script type="application/json" id="data">${json}</script>
<script>(${client.toString()})(JSON.parse(document.getElementById("data").textContent));</script>
</body></html>`;
}

const pickFrom = (arg, known, key) => {
  if (!arg) return known;
  return arg.split(",").map((x) => {
    const hit = known.find((k) => String(key(k)) === x);
    if (hit === undefined) throw new Error(`unknown value ${x}, use ${known.map(key).join(", ")}`);
    return hit;
  });
};

const fromJson = argOf("--from-json");
const combineFiles = argOf("--combine");
const data = combineFiles ? combine(combineFiles.split(",")) : fromJson ? merge(fromJson.split(",")) : collect(pickFrom(argOf("--years"), YEARS, (y) => y), pickFrom(argOf("--orders"), ORDERS, (o) => o.id));
const failures = data.runs.filter((r) => r.error !== undefined).length;
const jsonOut = argOf("--json");
if (jsonOut) {
  fs.writeFileSync(path.resolve(jsonOut), JSON.stringify(data));
  console.log(JSON.stringify({ json: path.resolve(jsonOut), runs: data.runs.length, notRun: failures, seconds: data.seconds }));
} else {
  const out = path.resolve(argOf("--out") ?? path.join(ROOT, "docs", "backtests", "adr-prior-year-ytd-2026.html"));
  fs.writeFileSync(out, render(data));
  console.log(JSON.stringify({ out, runs: data.runs.length, notRun: failures, seconds: data.seconds }));
}
