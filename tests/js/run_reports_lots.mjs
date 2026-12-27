import assert from "node:assert/strict";
import { namesMatch, normalizeInstrumentName, resolveTicker } from "../../web/reports/resolve.js";
import { availableCash, buildBuyRows, buildLots, parkingSummary } from "../../web/reports/lots.js";

let failures = 0;
let passed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
  } catch (err) {
    failures += 1;
    console.error(`FAIL ${name}\n  ${err.message}`);
  }
}

const SUFFIX_TABLE = [
  [".FR", ".PA"],
  [".NL", ".AS"],
  [".BE", ".BR"],
  [".PT", ".LS"],
  [".UK", ".L"],
  [".US", ""],
  [".IT", ".MI"],
  [".ES", ".MC"],
  [".FI", ".HE"],
  [".SE", ".ST"],
  [".NO", ".OL"],
  [".DK", ".CO"],
  [".CH", ".SW"],
  [".PL", ".WA"],
];

function shippedSettings(overrides = {}) {
  return {
    lotEquityPct: 2.5,
    rungMultipliers: [1, 1.625, 2.625],
    freshnessBars: 3,
    buyInstrumentTypes: ["REAL"],
    categoryByAssetClass: { ETF: "ETF", STOCK: "STOCK", ETC: "ETC", ETN: "ETN" },
    cashParkingTickers: ["XEON.DE"],
    incomeTaxPct: 6,
    longHoldTaxPct: 3,
    longHoldDays: 365,
    sellTargetPctPer30Days: 1,
    suffixAliasTable: SUFFIX_TABLE,
    ...overrides,
  };
}

const DAY = 86400;
const CLOSE_TIME = Date.UTC(2026, 11, 24) / 1000;

function utcDateStr(epochSec) {
  return new Date(epochSec * 1000).toISOString().slice(0, 10);
}

function cat(ticker, extra = {}) {
  return {
    ticker,
    name: ticker,
    display_name: ticker,
    aliases: [],
    asset_class: "ETF",
    instrument_type: "REAL",
    quote_currency: "EUR",
    enabled: true,
    ...extra,
  };
}

function d1(extra = {}) {
  return {
    status: "no-signal",
    time: null,
    bars: 2000,
    close: 110,
    close_time: CLOSE_TIME,
    sell: false,
    recent_buys: [],
    ...extra,
  };
}

function freshD1(barsAgo, extra = {}) {
  const t = CLOSE_TIME - barsAgo * DAY;
  return d1({ status: "buy", time: t, recent_buys: [{ time: t, bars_ago: barsAgo }], close: 25, ...extra });
}

function artifact(symbols) {
  const out = {};
  for (const [k, v] of Object.entries(symbols)) out[k] = { d1: v, h1: { status: "no-signal", time: null } };
  return {
    generated_utc: "2026-12-25T00:00:00Z",
    signal_model_version: 2,
    buy_min_bars: 1505,
    sell_min_bars: 73,
    recent_buy_bars: 20,
    symbols: out,
  };
}

function catalog(entries) {
  return { generated_utc: "2026-12-25T00:00:00Z", symbols: entries };
}

let legSeq = 0;
function leg(ticker, extra = {}) {
  legSeq += 1;
  return {
    ticker,
    name: ticker,
    category: "ETF",
    direction: "long",
    positionId: String(1000 + legSeq),
    volume: 1,
    openPrice: 100,
    currentPrice: 100,
    openAt: new Date(Date.UTC(2026, 10, 3, 9, 15, 2)),
    value: 100,
    netProfit: 0,
    ...extra,
  };
}

function report(openLegs, meta = {}) {
  return {
    ok: true,
    metadata: { freeCash: 250, equity: 20000, equityUndeterminable: null, ...meta },
    openLegs,
  };
}

function lotsFor(legs, { cat: catEntries, art, settings, meta } = {}) {
  const tickers = [...new Set(legs.map((l) => l.ticker))];
  const c = catalog(catEntries ?? tickers.map((t) => cat(t)));
  const a = art === undefined ? artifact(Object.fromEntries(tickers.map((t) => [t, d1()]))) : art;
  return buildLots(report(legs, meta), a, c, settings ?? shippedSettings());
}

function daysBefore(n) {
  return new Date((CLOSE_TIME - n * DAY) * 1000 + 9 * 3600 * 1000);
}

// ---- resolution ----

test("resolve: verbatim artifact key", () => {
  const r = resolveTicker("ABC.DE", "Abc", catalog([cat("ABC.DE")]), artifact({ "ABC.DE": d1() }), SUFFIX_TABLE);
  assert.equal(r.status, "resolved");
  assert.equal(r.ticker, "ABC.DE");
  assert.equal(r.via, "verbatim");
});

test("resolve: catalog alias wins over the suffix table, no name check", () => {
  const c = catalog([cat("C7A0.DE", { aliases: ["C7A0.DU"], name: "Something Else" })]);
  const r = resolveTicker("C7A0.DU", "Unrelated Name", c, artifact({ "C7A0.DE": d1() }), SUFFIX_TABLE);
  assert.equal(r.status, "resolved");
  assert.equal(r.ticker, "C7A0.DE");
  assert.equal(r.via, "catalog-alias");
});

test("resolve: same-listing suffix alias confirmed by name", () => {
  const c = catalog([cat("BLC.PA", { name: "Believe", display_name: "Believe" })]);
  const r = resolveTicker("BLC.FR", "Believe SA", c, artifact({ "BLC.PA": d1() }), SUFFIX_TABLE);
  assert.equal(r.status, "resolved");
  assert.equal(r.ticker, "BLC.PA");
  assert.equal(r.via, "suffix-confirmed");
});

test("resolve: .US maps to the bare ticker", () => {
  const c = catalog([cat("AAPL", { name: "Apple Inc" })]);
  const r = resolveTicker("AAPL.US", "Apple", c, artifact({ AAPL: d1() }), SUFFIX_TABLE);
  assert.equal(r.status, "resolved");
  assert.equal(r.ticker, "AAPL");
});

test("resolve: suffix alias rejected on name mismatch", () => {
  const c = catalog([cat("BLC.PA", { name: "Blackrock Capital", display_name: "Blackrock Capital" })]);
  const r = resolveTicker("BLC.FR", "Believe SA", c, artifact({ "BLC.PA": d1() }), SUFFIX_TABLE);
  assert.notEqual(r.status, "resolved");
  assert.equal(r.ticker, undefined);
  assert.equal(r.rejectedCandidate, "BLC.PA");
});

test("resolve: no cross-listing alias", () => {
  const c = catalog([cat("ABC.DE", { name: "ABC" })]);
  const r = resolveTicker("ABC.F", "ABC", c, artifact({ "ABC.DE": d1() }), SUFFIX_TABLE);
  assert.notEqual(r.status, "resolved");
});

test("resolve: prototype keys are not symbols", () => {
  const r = resolveTicker("constructor", "x", catalog([]), artifact({}), SUFFIX_TABLE);
  assert.notEqual(r.status, "resolved");
});

test("names: normalization strips punctuation and legal suffixes", () => {
  assert.equal(normalizeInstrumentName("Believe S.A."), "believe s a");
  assert.equal(normalizeInstrumentName("iShares Core MSCI World UCITS ETF (Acc)"), "ishares core msci world");
  assert.ok(namesMatch("Believe SA", "Believe"));
  assert.ok(namesMatch("Vanguard FTSE All-World", "Vanguard FTSE All World UCITS ETF"));
  assert.ok(!namesMatch("Believe SA", "Blackrock"));
  assert.ok(!namesMatch("", "Believe"));
});

// ---- lot merging and rungs ----

test("lots: split fills merge into one lot", () => {
  const at = new Date(Date.UTC(2026, 10, 3, 9, 15, 2));
  const { lots } = lotsFor([
    leg("ABC.DE", { openAt: at, openPrice: 41.2, volume: 3, netProfit: 1.5 }),
    leg("ABC.DE", { openAt: new Date(at.getTime() + 400), openPrice: 41.2, volume: 2, netProfit: 1 }),
  ]);
  assert.equal(lots.length, 1);
  const lot = lots[0];
  assert.equal(lot.volume, 5);
  assert.equal(lot.entry, 41.2);
  assert.equal(lot.openDate, "2026-11-03");
  assert.equal(lot.rung, "R1");
  assert.equal(lot.unrealizedPnl, 2.5);
  assert.equal(lot.legs.length, 2);
});

test("lots: four lots number R1, R2, R3+, R3+ and count 4", () => {
  const legs = [3, 1, 4, 2].map((d) =>
    leg("ABC.DE", { openAt: new Date(Date.UTC(2026, 9, d, 10)) }),
  );
  const { lots, openLotCount } = lotsFor(legs);
  const sorted = [...lots].sort((a, b) => a.openDate.localeCompare(b.openDate));
  assert.deepEqual(
    sorted.map((l) => l.rung),
    ["R1", "R2", "R3+", "R3+"],
  );
  assert.equal(openLotCount.get("ABC.DE"), 4);
});

test("lots: same time, different price stays two lots in report row order", () => {
  const at = new Date(Date.UTC(2026, 10, 3, 9, 15, 2));
  const { lots } = lotsFor([
    leg("ABC.DE", { openAt: at, openPrice: 41.25 }),
    leg("ABC.DE", { openAt: at, openPrice: 41.2 }),
  ]);
  assert.equal(lots.length, 2);
  const r1 = lots.find((l) => l.rung === "R1");
  const r2 = lots.find((l) => l.rung === "R2");
  assert.equal(r1.entry, 41.25);
  assert.equal(r2.entry, 41.2);
});

test("lots: a leg without an open price is its own NO DATA lot numbered last", () => {
  const { lots, openLotCount } = lotsFor([
    leg("ABC.DE", { openPrice: null, openAt: new Date(Date.UTC(2026, 0, 1)) }),
    leg("ABC.DE", { openAt: new Date(Date.UTC(2026, 5, 1)) }),
  ]);
  assert.equal(lots.length, 2);
  const bad = lots.find((l) => l.status === "NO DATA");
  assert.equal(bad.reason, "open time or price missing");
  assert.equal(bad.rung, "R2");
  assert.equal(lots.find((l) => l !== bad).rung, "R1");
  assert.equal(openLotCount.get("ABC.DE"), 2);
});

test("lots: a leg without an open time is its own NO DATA lot", () => {
  const { lots } = lotsFor([leg("ABC.DE", { openAt: null })]);
  assert.equal(lots[0].status, "NO DATA");
  assert.equal(lots[0].reason, "open time or price missing");
});

test("lots: a leg without a parsable volume is NO DATA with undeterminable P/L", () => {
  const at = new Date(Date.UTC(2026, 10, 3, 9, 15, 2));
  const { lots } = lotsFor([
    leg("ABC.DE", { openAt: at, volume: null, netProfit: null }),
    leg("ABC.DE", { openAt: at }),
    leg("ABC.DE", { openAt: new Date(Date.UTC(2026, 10, 5)) }),
  ]);
  assert.equal(lots.length, 3);
  const bad = lots.find((l) => l.status === "NO DATA");
  assert.equal(bad.reason, "volume missing");
  assert.equal(bad.rung, "R3+");
  assert.equal(bad.unrealizedPnl, null);
});

test("lots: unrealized P/L falls back to volume x (current - open)", () => {
  const { lots } = lotsFor([leg("ABC.DE", { volume: 4, openPrice: 10, currentPrice: 12.5, netProfit: null })]);
  assert.equal(lots[0].unrealizedPnl, 10);
});

test("lots: unknown direction counts as long with a note", () => {
  const { lots } = lotsFor([leg("ABC.DE", { direction: "unknown" })]);
  assert.equal(lots.length, 1);
  assert.equal(lots[0].assumedDirection, true);
  assert.equal(lots[0].note, "direction not reported, assumed long");
});

test("lots: a short position is one unsupported row with factual figures", () => {
  const { lots, shorts } = lotsFor([
    leg("SHT.DE", { direction: "short", volume: 2, openPrice: 10, currentPrice: 9, netProfit: 2 }),
    leg("SHT.DE", { direction: "short", volume: 2, openPrice: 12, currentPrice: 9, netProfit: 6 }),
  ]);
  assert.equal(lots.length, 0);
  assert.equal(shorts.length, 1);
  const s = shorts[0];
  assert.equal(s.ticker, "SHT.DE");
  assert.equal(s.volume, 4);
  assert.equal(s.avgOpenPrice, 11);
  assert.equal(s.currentPrice, 9);
  assert.equal(s.unrealizedPnl, 8);
  assert.equal(s.rung, undefined);
  assert.equal(s.status, undefined);
});

test("lots: lots are grouped per resolved instrument", () => {
  const c = [cat("BLC.PA", { name: "Believe" })];
  const { lots, openLotCount } = lotsFor(
    [
      leg("BLC.FR", { name: "Believe SA", openAt: new Date(Date.UTC(2026, 1, 1)) }),
      leg("BLC.PA", { name: "Believe", openAt: new Date(Date.UTC(2026, 2, 1)) }),
    ],
    { cat: c, art: artifact({ "BLC.PA": d1() }) },
  );
  assert.deepEqual(lots.map((l) => l.instrument), ["BLC.PA", "BLC.PA"]);
  assert.deepEqual(lots.map((l) => l.rung).sort(), ["R1", "R2"]);
  assert.equal(openLotCount.get("BLC.PA"), 2);
});

// ---- statuses ----

function oneLot(d1obj, legExtra = {}, opts = {}) {
  const art = artifact({ "ABC.DE": d1obj });
  return lotsFor([leg("ABC.DE", legExtra)], { art, ...opts }).lots[0];
}

test("status: profitable SELL projects 94.00 EUR after 100 days", () => {
  const lot = oneLot(d1({ sell: true, close: 110 }), { volume: 10, openPrice: 100, openAt: daysBefore(100) });
  assert.equal(lot.status, "SELL");
  assert.equal(lot.projectedNet.amount, 94);
  assert.equal(lot.projectedNet.currency, "EUR");
  assert.equal(lot.close, 110);
  assert.equal(lot.closeDate, "2026-12-24");
});

test("status: long hold pays 3% (97.00) after 400 days", () => {
  const lot = oneLot(d1({ sell: true, close: 110 }), { volume: 10, openPrice: 100, openAt: daysBefore(400) });
  assert.equal(lot.projectedNet.amount, 97);
});

test("status: exactly 365 days pays the full rate (94.00)", () => {
  const lot = oneLot(d1({ sell: true, close: 110 }), { volume: 10, openPrice: 100, openAt: daysBefore(365) });
  assert.equal(lot.projectedNet.amount, 94);
});

test("status: 366 days pays the long-hold rate", () => {
  const lot = oneLot(d1({ sell: true, close: 110 }), { volume: 10, openPrice: 100, openAt: daysBefore(366) });
  assert.equal(lot.projectedNet.amount, 97);
});

test("status: projection labelled with quote currency, not converted", () => {
  const art = artifact({ "ABC.US": d1({ sell: true, close: 110 }) });
  const { lots } = lotsFor([leg("ABC.US", { volume: 10, openPrice: 100, openAt: daysBefore(10) })], {
    cat: [cat("ABC.US", { quote_currency: "USD" })],
    art,
  });
  assert.equal(lots[0].projectedNet.currency, "USD");
  assert.equal(lots[0].projectedNet.amount, 94);
});

test("status: close equal to entry is HOLD (at loss) with no projection", () => {
  const lot = oneLot(d1({ sell: true, close: 100 }), { openPrice: 100 });
  assert.equal(lot.status, "HOLD (at loss)");
  assert.equal(lot.projectedNet, null);
});

test("status: no sell condition keeps a winning lot", () => {
  const lot = oneLot(d1({ sell: false, close: 150 }), { openPrice: 100 });
  assert.equal(lot.status, "KEEP");
  assert.equal(lot.projectedNet, null);
});

test("status: insufficient history and unmatched ticker", () => {
  const art = artifact({ "ABC.DE": d1({ bars: 40, sell: null }) });
  const { lots } = lotsFor([leg("ABC.DE"), leg("ZZZ.XX")], { cat: [cat("ABC.DE")], art });
  const a = lots.find((l) => l.ticker === "ABC.DE");
  const z = lots.find((l) => l.ticker === "ZZZ.XX");
  assert.equal(a.status, "NO DATA");
  assert.equal(a.reason, "insufficient history (40 / 73)");
  assert.equal(z.status, "NO DATA");
  assert.equal(z.reason, "no catalog match");
});

test("status: null close reads insufficient history", () => {
  const lot = oneLot(d1({ bars: 1, close: null, close_time: null, sell: null }));
  assert.equal(lot.status, "NO DATA");
  assert.equal(lot.reason, "insufficient history (1 / 73)");
});

test("status: incomplete d1 reads signal data incomplete", () => {
  const partial = d1({ sell: true });
  delete partial.recent_buys;
  const lot = oneLot(partial);
  assert.equal(lot.status, "NO DATA");
  assert.equal(lot.reason, "signal data incomplete");
});

test("status: enabled symbol with null bars reads signal data incomplete", () => {
  const lot = oneLot(d1({ status: "insufficient-history", bars: null, close: null, close_time: null, sell: null }));
  assert.equal(lot.reason, "signal data incomplete");
});

test("status: disabled catalog symbol reads NO DATA", () => {
  const art = artifact({ "ABC.DE": d1({ status: "not-screened", bars: null, close: null, close_time: null, sell: null }) });
  const { lots } = lotsFor([leg("ABC.DE")], { cat: [cat("ABC.DE", { enabled: false })], art });
  assert.equal(lots[0].status, "NO DATA");
  assert.ok(lots[0].reason.length > 0);
});

test("status: catalog symbol absent from the artifact reads NO DATA", () => {
  const { lots } = lotsFor([leg("NEW.DE")], { cat: [cat("NEW.DE")], art: artifact({ "OLD.DE": d1() }) });
  assert.equal(lots[0].status, "NO DATA");
});

test("status: artifact entry with no catalog symbol is ignored", () => {
  const { lots } = lotsFor([leg("OLD.DE")], { cat: [cat("NEW.DE")], art: artifact({ "OLD.DE": d1({ sell: true }) }) });
  assert.equal(lots[0].status, "NO DATA");
});

test("status: no artifact loaded reads strategy data not checked yet", () => {
  const { lots } = lotsFor([leg("ABC.DE")], { art: null });
  assert.equal(lots[0].status, "NO DATA");
  assert.equal(lots[0].reason, "strategy data not checked yet");
});

test("status: no projection when tax settings are withheld", () => {
  const s = shippedSettings({ incomeTaxPct: undefined, longHoldTaxPct: undefined, longHoldDays: undefined });
  const lot = oneLot(d1({ sell: true, close: 110 }), { volume: 10, openPrice: 100 }, { settings: s });
  assert.equal(lot.status, "SELL");
  assert.equal(lot.projectedNet, null);
});

// ---- ladders ----

function ladderFor(legs, d1obj) {
  return lotsFor(legs, { art: artifact({ "ABC.DE": d1obj }) }).ladders;
}

test("ladder: profitable overall is SELL even with a rung at a loss", () => {
  const [ladder] = ladderFor(
    [
      leg("ABC.DE", { volume: 10, openPrice: 100, openAt: daysBefore(100), netProfit: 100 }),
      leg("ABC.DE", { volume: 2, openPrice: 120, openAt: daysBefore(50), netProfit: -20 }),
    ],
    d1({ sell: true, close: 110 }),
  );
  assert.equal(ladder.status, "SELL");
  assert.equal(ladder.lotCount, 2);
  assert.equal(ladder.unrealizedPnl, 80);
  assert.equal(ladder.projectedNet.amount, 74);
  assert.equal(ladder.projectedNet.gross, 80);
  assert.equal(ladder.invested, 1240);
  assert.deepEqual(ladder.lots.map((l) => l.invested), [1000, 240]);
  assert.deepEqual(ladder.target, { amount: 37.2, pct: 3, days: 100, periods: 3 });
  assert.deepEqual(ladder.lots.map((l) => l.rung), ["R1", "R2"]);
});

test("ladder: tax falls on the winning lot only (R1 -10, R2 +20 nets 8.80)", () => {
  const [ladder] = ladderFor(
    [
      leg("ABC.DE", { volume: 1, openPrice: 120, openAt: daysBefore(20) }),
      leg("ABC.DE", { volume: 2, openPrice: 100, openAt: daysBefore(10) }),
    ],
    d1({ sell: true, close: 110 }),
  );
  assert.equal(ladder.projectedNet.gross, 10);
  assert.equal(ladder.projectedNet.amount, 8.8);
  assert.equal(ladder.target.amount, 0);
  assert.equal(ladder.status, "SELL");
});

test("ladder: net profit at or under the time target is HOLD (below target)", () => {
  const legs = [leg("ABC.DE", { volume: 10, openPrice: 100, openAt: daysBefore(100) })];
  const [below] = ladderFor(legs, d1({ sell: true, close: 103 }));
  assert.equal(below.projectedNet.amount, 28.2);
  assert.equal(below.target.amount, 30);
  assert.equal(below.status, "HOLD (below target)");
  const [above] = ladderFor(legs, d1({ sell: true, close: 103.3 }));
  assert.equal(above.status, "SELL");
});

test("ladder: the target counts full 30-day periods from R1", () => {
  const legs = (days) => [leg("ABC.DE", { volume: 10, openPrice: 100, openAt: daysBefore(days) })];
  assert.equal(ladderFor(legs(29), d1({ sell: true, close: 101 }))[0].target.periods, 0);
  assert.equal(ladderFor(legs(29), d1({ sell: true, close: 101 }))[0].status, "SELL");
  assert.equal(ladderFor(legs(30), d1({ sell: true, close: 101 }))[0].target.periods, 1);
  assert.equal(ladderFor(legs(30), d1({ sell: true, close: 101 }))[0].status, "HOLD (below target)");
});

test("ladder: at a loss after tax is HOLD (at loss)", () => {
  const [ladder] = ladderFor(
    [
      leg("ABC.DE", { volume: 1, openPrice: 100, openAt: daysBefore(100) }),
      leg("ABC.DE", { volume: 5, openPrice: 120, openAt: daysBefore(50) }),
    ],
    d1({ sell: true, close: 110 }),
  );
  assert.equal(ladder.status, "HOLD (at loss)");
  assert.equal(ladder.projectedNet.amount, -40.6);
  assert.ok(Math.abs(ladder.avgEntry - 116.6667) < 1e-4);
});

test("ladder: gross break-even is a net loss and HOLD (at loss)", () => {
  const [ladder] = ladderFor(
    [
      leg("ABC.DE", { volume: 1, openPrice: 100, openAt: daysBefore(100) }),
      leg("ABC.DE", { volume: 1, openPrice: 120, openAt: daysBefore(50) }),
    ],
    d1({ sell: true, close: 110 }),
  );
  assert.equal(ladder.projectedNet.amount, -0.6);
  assert.equal(ladder.status, "HOLD (at loss)");
});

test("ladder: an invalid sell target reads NO DATA", () => {
  const legs = [leg("ABC.DE", { volume: 10, openPrice: 100, openAt: daysBefore(100) })];
  const { ladders } = lotsFor(legs, {
    art: artifact({ "ABC.DE": d1({ sell: true, close: 120 }) }),
    settings: shippedSettings({ sellTargetPctPer30Days: undefined }),
  });
  assert.equal(ladders[0].status, "NO DATA");
  assert.equal(ladders[0].reason, "tax or sell target setting invalid");
});

test("ladder: no sell condition keeps the ladder", () => {
  const [ladder] = ladderFor([leg("ABC.DE"), leg("ABC.DE", { openAt: daysBefore(10) })], d1({ sell: false }));
  assert.equal(ladder.status, "KEEP");
});

test("ladder: one NO DATA rung makes the ladder NO DATA naming the rung", () => {
  const [ladder] = ladderFor(
    [leg("ABC.DE", { volume: 1, openPrice: 100 }), leg("ABC.DE", { volume: "x", openAt: daysBefore(10) })],
    d1({ sell: true, close: 110 }),
  );
  assert.equal(ladder.status, "NO DATA");
  assert.equal(ladder.reason, "R2 lot: volume missing");
});

test("ladder: one ladder per instrument", () => {
  const legs = [leg("ABC.DE"), leg("XYZ.DE"), leg("ABC.DE", { openAt: daysBefore(5) })];
  const { ladders } = lotsFor(legs);
  assert.deepEqual(ladders.map((l) => [l.instrument, l.lotCount]), [["ABC.DE", 2], ["XYZ.DE", 1]]);
});

// ---- cash parking ----

test("parking: summary sums value and P/L with fallbacks", () => {
  const p = parkingSummary([
    leg("XEON.DE", { value: 1000, netProfit: 4 }),
    leg("XEON.DE", { value: null, volume: 2, currentPrice: 150, openPrice: 148, netProfit: null }),
  ]);
  assert.deepEqual(p, { tickers: ["XEON.DE"], value: 1300, pnl: 8, reason: null });
  assert.equal(parkingSummary([leg("XEON.DE", { value: null, currentPrice: null })]).value, null);
});

test("parking: adds to available cash only", () => {
  const legs = [
    leg("XEON.DE", { value: 4750, volume: 30, currentPrice: 158.33 }),
    leg("ABC.DE"),
  ];
  const r = report(legs, { freeCash: 250, equity: 20000 });
  const c = catalog([cat("XEON.DE"), cat("ABC.DE")]);
  const a = artifact({ "XEON.DE": d1(), "ABC.DE": d1() });
  const model = buildLots(r, a, c, shippedSettings());
  assert.ok(!model.lots.some((l) => l.ticker === "XEON.DE"));
  assert.equal(model.lots.length, 1);
  const cash = availableCash(r, model.parkingLegs);
  assert.equal(cash.value, 5000);
  assert.equal(r.metadata.equity, 20000);
});

test("parking: a report ticker resolving to a parking ticker parks", () => {
  const c = catalog([cat("XEON.DE", { aliases: ["XEON.DU"] })]);
  const model = buildLots(report([leg("XEON.DU", { value: 100 })]), artifact({ "XEON.DE": d1() }), c, shippedSettings());
  assert.equal(model.lots.length, 0);
  assert.equal(model.parkingLegs.length, 1);
});

test("parking: value falls back to volume x current price", () => {
  const legs = [leg("XEON.DE", { value: null, volume: 10, currentPrice: 140 })];
  const r = report(legs, { freeCash: 250 });
  const model = buildLots(r, artifact({}), catalog([cat("XEON.DE")]), shippedSettings());
  assert.equal(availableCash(r, model.parkingLegs).value, 1650);
});

test("parking: an empty list parks nothing", () => {
  const legs = [leg("XEON.DE", { value: 4750 })];
  const r = report(legs, { freeCash: 250 });
  const model = buildLots(r, artifact({ "XEON.DE": d1() }), catalog([cat("XEON.DE")]), shippedSettings({ cashParkingTickers: [] }));
  assert.equal(model.lots.length, 1);
  assert.equal(model.lots[0].ticker, "XEON.DE");
  assert.equal(availableCash(r, model.parkingLegs).value, 250);
});

test("parking: a parking leg with no value makes cash undeterminable naming the ticker", () => {
  const legs = [leg("XEON.DE", { value: null, currentPrice: null })];
  const r = report(legs, { freeCash: 250 });
  const model = buildLots(r, artifact({}), catalog([cat("XEON.DE")]), shippedSettings());
  const cash = availableCash(r, model.parkingLegs);
  assert.equal(cash.value, null);
  assert.match(cash.reason, /XEON\.DE/);
});

// ---- buy rows ----

function buyModel({ catEntries, symbols, legs = [], meta = {}, settings = shippedSettings() }) {
  const r = report(legs, meta);
  const c = catalog(catEntries);
  const a = artifact(symbols);
  const lotModel = buildLots(r, a, c, settings);
  const cash = availableCash(r, lotModel.parkingLegs);
  return buildBuyRows(r, a, c, settings, lotModel, cash);
}

function openLegsOn(ticker, n) {
  return Array.from({ length: n }, (_, i) =>
    leg(ticker, { openAt: new Date(Date.UTC(2025, 0, 1 + i)), value: 1 }),
  );
}

test("buy: rung multipliers size R1 500.00, R2 812.50, R3+ 1312.50", () => {
  const amounts = [0, 1, 3].map((k) => {
    const { rows } = buyModel({
      catEntries: [cat("ABC.DE")],
      symbols: { "ABC.DE": freshD1(0) },
      legs: openLegsOn("ABC.DE", k),
      meta: { freeCash: 100000 },
    });
    assert.equal(rows.length, 1);
    return [rows[0].nextRung, rows[0].amount];
  });
  assert.deepEqual(amounts, [
    ["R1", 500],
    ["R2", 812.5],
    ["R3+", 1312.5],
  ]);
});

test("buy: window edge lists bars_ago 2 but not 3", () => {
  const { rows } = buyModel({
    catEntries: [cat("AAA.DE"), cat("BBB.DE")],
    symbols: { "AAA.DE": freshD1(2), "BBB.DE": freshD1(3) },
  });
  assert.deepEqual(rows.map((r) => r.ticker), ["AAA.DE"]);
});

test("buy: stale when close_time is more than 3 days behind the newest", () => {
  const newest = Date.UTC(2026, 11, 24) / 1000;
  const { rows } = buyModel({
    catEntries: [cat("NEW.DE"), cat("OLD.DE"), cat("MID.DE"), cat("EDGE.DE")],
    symbols: {
      "NEW.DE": freshD1(0, { close_time: newest }),
      "OLD.DE": freshD1(0, { close_time: Date.UTC(2026, 10, 20) / 1000 }),
      "MID.DE": freshD1(0, { close_time: Date.UTC(2026, 11, 21) / 1000 }),
      "EDGE.DE": freshD1(0, { close_time: Date.UTC(2026, 11, 20) / 1000 }),
    },
  });
  const by = Object.fromEntries(rows.map((r) => [r.ticker, r]));
  assert.equal(by["OLD.DE"].stale, true);
  assert.equal(by["MID.DE"].stale, false);
  assert.equal(by["EDGE.DE"].stale, true);
  assert.equal(by["NEW.DE"].stale, false);
  assert.equal(by["OLD.DE"].closeDate, "2026-11-20");
});

test("buy: a d1 without recent_buys is not listed and nothing throws", () => {
  const partial = freshD1(0);
  delete partial.recent_buys;
  const { rows } = buyModel({
    catEntries: [cat("BAD.DE"), cat("OK.DE")],
    symbols: { "BAD.DE": partial, "OK.DE": freshD1(1) },
  });
  assert.deepEqual(rows.map((r) => r.ticker), ["OK.DE"]);
});

test("buy: bought mark from the lot's open date", () => {
  const sig = Date.UTC(2026, 11, 2, 0) / 1000;
  const sym = { "ABC.DE": freshD1(1, { time: sig, recent_buys: [{ time: sig, bars_ago: 1 }] }) };
  const sameDay = buyModel({
    catEntries: [cat("ABC.DE")],
    symbols: sym,
    legs: [
      leg("ABC.DE", { openAt: new Date(Date.UTC(2026, 11, 2, 14)) }),
      leg("ABC.DE", { openAt: new Date(Date.UTC(2026, 11, 1, 14)) }),
    ],
  });
  assert.equal(sameDay.rows[0].signalDate, "2026-12-02");
  assert.equal(sameDay.rows[0].bought, true);
  const dayBefore = buyModel({
    catEntries: [cat("ABC.DE")],
    symbols: sym,
    legs: [leg("ABC.DE", { openAt: new Date(Date.UTC(2026, 11, 1, 14)) })],
  });
  assert.equal(dayBefore.rows[0].bought, false);
});

test("buy: cash short and non-EUR units", () => {
  const { rows } = buyModel({
    catEntries: [cat("USD.US", { quote_currency: "USD" })],
    symbols: { "USD.US": freshD1(0) },
    meta: { freeCash: 400, equity: 20000 },
  });
  assert.equal(rows[0].amount, 500);
  assert.equal(rows[0].cashShort, true);
  assert.equal(rows[0].units, null);
  assert.equal(rows[0].quoteCurrency, "USD");
});

test("buy: EUR units rounded down to two decimals, not cash short", () => {
  const { rows } = buyModel({
    catEntries: [cat("EUR.DE")],
    symbols: { "EUR.DE": freshD1(0, { close: 30 }) },
    meta: { freeCash: 600 },
  });
  assert.equal(rows[0].units, 16.66);
  assert.equal(rows[0].cashShort, false);
});

test("buy: amount equal to available cash is not short", () => {
  const { rows } = buyModel({
    catEntries: [cat("EUR.DE")],
    symbols: { "EUR.DE": freshD1(0) },
    meta: { freeCash: 500 },
  });
  assert.equal(rows[0].cashShort, false);
});

test("buy: CFD and parking tickers are excluded", () => {
  const { rows } = buyModel({
    catEntries: [cat("CFD.X", { instrument_type: "CFD" }), cat("XEON.DE"), cat("OK.DE")],
    symbols: { "CFD.X": freshD1(0), "XEON.DE": freshD1(0), "OK.DE": freshD1(0) },
  });
  assert.deepEqual(rows.map((r) => r.ticker), ["OK.DE"]);
});

test("buy: disabled and artifact-less catalog symbols are excluded", () => {
  const { rows } = buyModel({
    catEntries: [cat("OFF.DE", { enabled: false }), cat("NEW.DE"), cat("OK.DE")],
    symbols: { "OFF.DE": freshD1(0), "OK.DE": freshD1(0), "ORPHAN.DE": freshD1(0) },
  });
  assert.deepEqual(rows.map((r) => r.ticker), ["OK.DE"]);
});

test("buy: insufficient history row reads 900 / 1505", () => {
  const { rows } = buyModel({
    catEntries: [cat("YNG.DE")],
    symbols: { "YNG.DE": d1({ status: "insufficient-history", bars: 900 }) },
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].insufficient, true);
  assert.equal(rows[0].text, "insufficient history (900 / 1505)");
  assert.equal(rows[0].amount, null);
});

test("buy: undeterminable equity keeps date, bought mark and rung, no EUR figure", () => {
  const result = buyModel({
    catEntries: [cat("ABC.DE")],
    symbols: { "ABC.DE": freshD1(0) },
    legs: openLegsOn("ABC.DE", 1),
    meta: { equity: null, equityUndeterminable: "Open Positions sheet has no open-position-value header" },
  });
  const row = result.rows[0];
  assert.equal(row.signalDate, utcDateStr(CLOSE_TIME));
  assert.equal(row.bought, false);
  assert.equal(row.nextRung, "R2");
  assert.equal(row.amount, null);
  assert.equal(row.units, null);
  assert.equal(row.cashShort, null);
  assert.match(result.amountReason, /open-position-value/);
});

test("buy: undeterminable cash flags no row as cash short", () => {
  const result = buyModel({
    catEntries: [cat("ABC.DE"), cat("XEON.DE")],
    symbols: { "ABC.DE": freshD1(0), "XEON.DE": d1() },
    legs: [leg("XEON.DE", { value: null, currentPrice: null })],
    meta: { freeCash: 1 },
  });
  assert.equal(result.rows[0].amount, 500);
  assert.equal(result.rows[0].cashShort, null);
  assert.match(result.cashReason, /XEON\.DE/);
});

test("buy: category from categoryByAssetClass, unmapped is empty", () => {
  const { rows } = buyModel({
    catEntries: [cat("A.DE", { asset_class: "STOCK" }), cat("B.DE", { asset_class: "COMMODITY" })],
    symbols: { "A.DE": freshD1(0), "B.DE": freshD1(0) },
  });
  const by = Object.fromEntries(rows.map((r) => [r.ticker, r]));
  assert.equal(by["A.DE"].category, "STOCK");
  assert.equal(by["B.DE"].category, "");
});

test("buy: no artifact lists no rows", () => {
  const r = report([]);
  const c = catalog([cat("A.DE")]);
  const lotModel = buildLots(r, null, c, shippedSettings());
  const result = buildBuyRows(r, null, c, shippedSettings(), lotModel, availableCash(r, lotModel.parkingLegs));
  assert.deepEqual(result.rows, []);
});

// ---- withheld amount settings ----

function withheldRow(overrides, legs = []) {
  return buyModel({
    catEntries: [cat("ABC.DE")],
    symbols: { "ABC.DE": freshD1(0) },
    legs,
    settings: shippedSettings(overrides),
  }).rows;
}

function assertNoAmount(rows) {
  assert.equal(rows.length, 1);
  assert.equal(rows[0].amount, null);
  assert.equal(rows[0].units, null);
  assert.equal(rows[0].cashShort, null);
  assert.equal(rows[0].signalDate, utcDateStr(CLOSE_TIME));
}

test("buy: missing rungMultipliers withholds only the amount", () => {
  assertNoAmount(withheldRow({ rungMultipliers: undefined }));
});

test("buy: a two-entry rungMultipliers withholds the R3+ amount", () => {
  const rows = withheldRow({ rungMultipliers: [1, 1.625] }, openLegsOn("ABC.DE", 2));
  assertNoAmount(rows);
  assert.equal(rows[0].nextRung, "R3+");
});

test("buy: missing lotEquityPct withholds only the amount", () => {
  assertNoAmount(withheldRow({ lotEquityPct: undefined }));
});

test("buy: a string lotEquityPct withholds only the amount", () => {
  assertNoAmount(withheldRow({ lotEquityPct: "2.5" }));
});

test("buy: null settings do not throw", () => {
  const r = report([]);
  const c = catalog([cat("ABC.DE")]);
  const a = artifact({ "ABC.DE": freshD1(0) });
  const lotModel = buildLots(r, a, c, null);
  const result = buildBuyRows(r, a, c, null, lotModel, availableCash(r, lotModel.parkingLegs));
  assert.ok(Array.isArray(result.rows));
});

// ---- dates, names and rounding ----

test("lots: a missing-price lot keeps its open date and counts as bought", () => {
  const sig = Date.UTC(2026, 11, 23) / 1000;
  const { rows } = buyModel({
    catEntries: [cat("A.DE")],
    symbols: { "A.DE": freshD1(1, { time: sig, recent_buys: [{ time: sig, bars_ago: 1 }] }) },
    legs: [leg("A.DE", { openPrice: null, openAt: new Date(Date.UTC(2026, 11, 23, 1)) })],
  });
  assert.equal(rows[0].bought, true);
  assert.equal(rows[0].nextRung, "R2");
});

test("lots: open date is the UTC date of a late-evening open", () => {
  const { lots } = lotsFor([leg("ABC.DE", { openAt: new Date(Date.UTC(2026, 10, 3, 23, 30)) })]);
  assert.equal(lots[0].openDate, "2026-11-03");
});

test("lots: open date is the UTC date of an early-morning open", () => {
  const { lots } = lotsFor([leg("ABC.DE", { openAt: new Date(Date.UTC(2026, 10, 3, 0, 30)) })]);
  assert.equal(lots[0].openDate, "2026-11-03");
});

test("resolve: suffix alias confirmed by display_name alone", () => {
  const c = catalog([cat("BLC.PA", { name: "Zzzz Holdings", display_name: "Believe" })]);
  const r = resolveTicker("BLC.FR", "Believe SA", c, artifact({ "BLC.PA": d1() }), SUFFIX_TABLE);
  assert.equal(r.status, "resolved");
  assert.equal(r.via, "suffix-confirmed");
});

test("resolve: catalog alias outranks an orphan artifact key", () => {
  const c = catalog([cat("C7A0.DE", { aliases: ["C7A0.DU"] })]);
  const r = resolveTicker("C7A0.DU", "x", c, artifact({ "C7A0.DU": d1(), "C7A0.DE": d1() }), SUFFIX_TABLE);
  assert.equal(r.ticker, "C7A0.DE");
});

test("buy: amount is rounded to the cent", () => {
  const { rows } = buyModel({
    catEntries: [cat("ABC.DE")],
    symbols: { "ABC.DE": freshD1(0) },
    meta: { equity: 20001, freeCash: 100000 },
  });
  assert.equal(rows[0].amount, 500.03);
});

test("status: disabled symbol with a complete d1 reads catalog symbol disabled", () => {
  const { lots } = lotsFor([leg("ABC.DE")], {
    cat: [cat("ABC.DE", { enabled: false })],
    art: artifact({ "ABC.DE": d1({ sell: true }) }),
  });
  assert.equal(lots[0].reason, "catalog symbol disabled");
});

test("status: catalog symbol absent from the artifact names that reason", () => {
  const { lots } = lotsFor([leg("NEW.DE")], { cat: [cat("NEW.DE")], art: artifact({ "OLD.DE": d1() }) });
  assert.equal(lots[0].reason, "no strategy data for this symbol");
});

test("lots: short P/L without stated net profit is volume x (open - current)", () => {
  const { shorts } = lotsFor([
    leg("SHT.DE", { direction: "short", volume: 3, openPrice: 10, currentPrice: 8, netProfit: null }),
  ]);
  assert.equal(shorts[0].unrealizedPnl, 6);
});

if (failures) {
  console.error(`${failures} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`run_reports_lots: ${passed} passed`);
