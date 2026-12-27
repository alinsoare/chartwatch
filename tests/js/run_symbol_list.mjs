/* Filter predicate and sort comparator tests. Dev-time only; run:
 *   node tests/js/run_symbol_list.mjs */

import { filterSymbols, sortSymbols, visibleSymbolList } from "../../web/symbol-list.js";

let failures = 0;

function check(name, actual, expected) {
  if (!Object.is(actual, expected)) {
    failures += 1;
    console.error(`FAIL ${name}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);
  }
}

function checkDeep(name, actual, expected) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) {
    failures += 1;
    console.error(`FAIL ${name}: ${a} != ${b}`);
  }
}

function checkSymbols(name, actual, expectedSymbols) {
  checkDeep(name, actual.map((s) => s.ticker), expectedSymbols);
}

const symbols = [
  {
    ticker: "AAA.US",
    name: "Alpha Corp",
    asset_class: "STOCK",
    quote_currency: "USD",
    catalog_currency: "USD",
    exchange: "NASDAQ",
    compatible: true,
    enabled: true,
    total_bars: 100,
    last_sync_utc: "2026-01-10T12:00:00Z",
  },
  {
    ticker: "BBB.DE",
    name: "Beta GmbH",
    asset_class: "STOCK",
    quote_currency: "EUR",
    catalog_currency: "EUR",
    exchange: "XETRA",
    compatible: false,
    enabled: true,
    total_bars: 500,
    last_sync_utc: "2026-02-01T08:00:00Z",
  },
  {
    ticker: "CCC.US",
    name: "Charlie Inc",
    asset_class: "ETF",
    quote_currency: "USD",
    catalog_currency: "USD",
    exchange: "NASDAQ",
    compatible: true,
    enabled: false,
    total_bars: 50,
    last_sync_utc: null,
  },
  {
    ticker: "DDD.EU",
    name: "Delta Fund",
    asset_class: "ETF",
    quote_currency: "EUR",
    catalog_currency: "USD",
    exchange: "XETRA",
    compatible: true,
    enabled: true,
    total_bars: 200,
    last_sync_utc: "2026-01-20T00:00:00Z",
  },
];

const emptyFilters = {
  search: "",
  assetClass: "",
  quoteCurrency: "",
  exchange: "",
  compatibleOnly: false,
  enabledOnly: false,
};

/* ---------- filterSymbols: each filter in isolation ---------- */

checkSymbols(
  "quote currency EUR",
  filterSymbols(symbols, { ...emptyFilters, quoteCurrency: "EUR" }),
  ["BBB.DE", "DDD.EU"],
);

checkSymbols(
  "exchange XETRA",
  filterSymbols(symbols, { ...emptyFilters, exchange: "XETRA" }),
  ["BBB.DE", "DDD.EU"],
);

checkSymbols(
  "enabled only",
  filterSymbols(symbols, { ...emptyFilters, enabledOnly: true }),
  ["AAA.US", "BBB.DE", "DDD.EU"],
);

checkSymbols(
  "empty currency admits all",
  filterSymbols(symbols, { ...emptyFilters, quoteCurrency: "" }),
  ["AAA.US", "BBB.DE", "CCC.US", "DDD.EU"],
);

/* ---------- currency filter uses quote_currency, not catalog_currency ---------- */

checkSymbols(
  "EUR filter excludes catalog-USD instrument with effective EUR",
  filterSymbols(symbols, { ...emptyFilters, quoteCurrency: "EUR" }),
  ["BBB.DE", "DDD.EU"],
);

check(
  "USD filter excludes DDD.EU despite catalog_currency USD",
  filterSymbols(symbols, { ...emptyFilters, quoteCurrency: "USD" }).some((s) => s.ticker === "DDD.EU"),
  false,
);

/* ---------- combined filters ---------- */

checkSymbols(
  "EUR and XETRA together",
  filterSymbols(symbols, { ...emptyFilters, quoteCurrency: "EUR", exchange: "XETRA" }),
  ["BBB.DE", "DDD.EU"],
);

checkSymbols(
  "asset class ETF and enabled only",
  filterSymbols(symbols, { ...emptyFilters, assetClass: "ETF", enabledOnly: true }),
  ["DDD.EU"],
);

/* ---------- sortSymbols: each order ---------- */

const scores = {
  "AAA.US": { score: 2, headroomPct: 0.02 },
  "BBB.DE": { score: 5, headroomPct: 0.08 },
  "CCC.US": { score: 5, headroomPct: null },
  "DDD.EU": { score: 1, headroomPct: 0.05 },
};

checkSymbols(
  "sort by score descending",
  sortSymbols(symbols, "score", scores),
  ["BBB.DE", "CCC.US", "AAA.US", "DDD.EU"],
);

checkSymbols(
  "sort by symbol ascending",
  sortSymbols(symbols, "symbol"),
  ["AAA.US", "BBB.DE", "CCC.US", "DDD.EU"],
);

checkSymbols(
  "sort by name ascending",
  sortSymbols(symbols, "name"),
  ["AAA.US", "BBB.DE", "CCC.US", "DDD.EU"],
);

checkSymbols(
  "sort by headroom descending",
  sortSymbols(symbols, "headroom", scores),
  ["BBB.DE", "DDD.EU", "AAA.US", "CCC.US"],
);

checkSymbols(
  "default order preserves input",
  sortSymbols(symbols, "default"),
  ["AAA.US", "BBB.DE", "CCC.US", "DDD.EU"],
);

checkSymbols(
  "unknown order preserves input",
  sortSymbols(symbols, "unknown"),
  ["AAA.US", "BBB.DE", "CCC.US", "DDD.EU"],
);

/* ---------- equal-key ties keep catalog order ---------- */

const tiedHeadroom = [
  { ticker: "ONE", name: "One" },
  { ticker: "TWO", name: "Two" },
];
const tiedHeadroomScores = {
  ONE: { headroomPct: 0.05 },
  TWO: { headroomPct: 0.05 },
};

checkSymbols(
  "equal headroom keeps catalog order",
  sortSymbols(tiedHeadroom, "headroom", tiedHeadroomScores),
  ["ONE", "TWO"],
);

const tiedScores = {
  ONE: { score: 3 },
  TWO: { score: 3 },
};

checkSymbols(
  "equal scores keep catalog order",
  sortSymbols(tiedHeadroom, "score", tiedScores),
  ["ONE", "TWO"],
);

const mixedHeadroom = [
  { ticker: "HIGH", name: "High" },
  { ticker: "LOW", name: "Low" },
  { ticker: "NEG", name: "Negative" },
  { ticker: "NONE", name: "None" },
];
const mixedHeadroomScores = {
  HIGH: { headroomPct: 0.1 },
  LOW: { headroomPct: 0.02 },
  NEG: { headroomPct: -0.01 },
  NONE: { headroomPct: null },
};

checkSymbols(
  "negative headroom sorts below positive and above missing",
  sortSymbols(mixedHeadroom, "headroom", mixedHeadroomScores),
  ["HIGH", "LOW", "NEG", "NONE"],
);

checkSymbols(
  "instruments without headroom sort last in default relative order",
  sortSymbols(mixedHeadroom, "headroom", mixedHeadroomScores),
  ["HIGH", "LOW", "NEG", "NONE"],
);

/* ---------- visibleSymbolList combines filter and sort ---------- */

checkSymbols(
  "filter and sort together",
  visibleSymbolList(
    symbols,
    { ...emptyFilters, quoteCurrency: "EUR" },
    "symbol",
    scores,
  ),
  ["BBB.DE", "DDD.EU"],
);

/* ---------- buy-signal order ---------- */

const bs = (time) => ({ status: "buy", time });
const none = { status: "no-signal", time: null };
const sigSyms = ["P", "Q", "R", "S", "T", "U"].map((ticker) => ({ ticker, name: ticker }));
const sigMap = {
  P: { d1: bs(100), h1: none },
  Q: { d1: none, h1: bs(900) },
  R: { d1: bs(300), h1: bs(500) },
  S: { d1: { status: "insufficient-history", time: null }, h1: bs(900) },
  T: { d1: bs(100), h1: { status: "not-screened", time: null } },
  U: { d1: { status: "buy", time: "x" }, h1: none },
};

checkSymbols(
  "buy-signal d1: newest first, ties in catalog order, non-buy last in catalog order",
  sortSymbols(sigSyms, "buy-signal", {}, { signals: sigMap, signalTimeframe: "d1" }),
  ["R", "P", "T", "Q", "S", "U"],
);
checkSymbols(
  "buy-signal h1 re-sorts from the h1 entries",
  sortSymbols(sigSyms, "buy-signal", {}, { signals: sigMap, signalTimeframe: "h1" }),
  ["Q", "S", "R", "P", "T", "U"],
);
checkSymbols(
  "buy-signal with the signals file unloaded keeps catalog order",
  sortSymbols(sigSyms, "buy-signal", {}, { signals: null, signalTimeframe: "d1" }),
  ["P", "Q", "R", "S", "T", "U"],
);
checkSymbols(
  "buy-signal with no context keeps catalog order",
  sortSymbols(sigSyms, "buy-signal", {}),
  ["P", "Q", "R", "S", "T", "U"],
);
checkSymbols(
  "buy-signal with a missing ticker entry sorts it last",
  sortSymbols(sigSyms, "buy-signal", {}, { signals: { R: sigMap.R }, signalTimeframe: "d1" }),
  ["R", "P", "Q", "S", "T", "U"],
);
checkSymbols(
  "buy-signal composes with filters",
  visibleSymbolList(sigSyms, { ...emptyFilters, search: "r" }, "buy-signal", {}, {
    signals: sigMap,
    signalTimeframe: "d1",
  }),
  ["R"],
);
checkSymbols(
  "score order ignores the signal context",
  sortSymbols(symbols, "score", scores, { signals: {}, signalTimeframe: "h1" }),
  sortSymbols(symbols, "score", scores).map((s) => s.ticker),
);

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("all symbol list checks pass");
