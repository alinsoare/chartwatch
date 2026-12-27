import { availableCash, buildBuyRows, buildLots } from "./lots.js";

/**
 * A row whose category is empty, or is not one of the filter checkboxes, is always shown.
 */
export function categoryAllowed(rowCategory, filterSet, categories) {
  const cat = rowCategory || "";
  if (!cat) return true;
  if (Array.isArray(categories) && !categories.includes(cat)) return true;
  return filterSet.has(cat);
}

function legOpenPl(leg) {
  if (leg.netProfit != null) return leg.netProfit;
  const volume = leg.volume ?? 0;
  const move = (leg.currentPrice ?? 0) - (leg.openPrice ?? 0);
  return leg.direction === "short" ? -volume * move : volume * move;
}

function tickerCategoryMap(parsed) {
  const map = new Map();
  for (const t of parsed.closedTrades) {
    if (t.ticker && t.category) map.set(t.ticker, t.category);
  }
  for (const leg of parsed.openLegs) {
    if (leg.ticker && leg.category) map.set(leg.ticker, leg.category);
  }
  return map;
}

export function accountEquity(metadata) {
  return metadata?.equityUndeterminable ? null : metadata?.equity ?? null;
}

/**
 * Portfolio summary for the current category filter. Open P/L and the open-leg count come
 * from every open leg in the report, so cash-parking and short legs count too.
 */
export function computeScopedSummary(parsed, rankings, filterSet, categories) {
  const m = parsed.metadata;
  const allSelected =
    !categories.length || categories.every((c) => filterSet.has(c));

  if (allSelected) {
    return {
      subset: false,
      realized:
        m.statedRealizedTotal ??
        rankings.ranking.reduce((s, r) => s + r.totalProfit, 0),
      openPnl: parsed.openLegs.reduce((s, l) => s + legOpenPl(l), 0),
      taxes: m.taxesPaid ?? 0,
      closedCount: parsed.closedTrades.length,
      openLegCount: parsed.openLegs.length,
      equity: accountEquity(m),
      equityUndeterminable: m.equityUndeterminable,
    };
  }

  let realized = 0;
  let closedCount = 0;
  for (const t of parsed.closedTrades) {
    if (!categoryAllowed(t.category, filterSet, categories)) continue;
    realized += t.profit ?? 0;
    closedCount += 1;
  }

  let openPnl = 0;
  let openLegCount = 0;
  for (const leg of parsed.openLegs) {
    if (!categoryAllowed(leg.category, filterSet, categories)) continue;
    openPnl += legOpenPl(leg);
    openLegCount += 1;
  }

  const tickerCat = tickerCategoryMap(parsed);
  let taxes = 0;
  for (const entry of parsed.taxEntries ?? []) {
    const cat = tickerCat.get(entry.ticker) ?? "";
    if (!categoryAllowed(cat, filterSet, categories)) continue;
    taxes += Math.abs(Math.min(0, entry.amount ?? 0));
  }

  return {
    subset: true,
    realized,
    openPnl,
    taxes,
    closedCount,
    openLegCount,
    equity: accountEquity(m),
    equityUndeterminable: m.equityUndeterminable,
  };
}

/**
 * Lots, short rows and buy rows for the page, with each failed lot setting stopping only
 * the outputs that depend on it (`errors` comes from `validateLotSettings`). `lots.js` is
 * handed the raw settings, so values it would coerce or accept (`"3"`, 101) are gated here.
 */
export function buildLotView(parsed, data, settings, errors = {}) {
  const signals = data?.signals ?? null;
  const catalog = data?.catalog ?? null;
  const bad = (key) => Object.hasOwn(errors, key);
  const parkingBad = bad("cashParkingTickers");
  const effective = {
    ...settings,
    cashParkingTickers: parkingBad ? [] : settings.cashParkingTickers,
    categoryByAssetClass: bad("categoryByAssetClass") ? {} : settings.categoryByAssetClass,
  };

  const model = buildLots(parsed, signals, catalog, effective);
  if (bad("incomeTaxPct") || bad("longHoldTaxPct") || bad("longHoldDays")) {
    for (const lot of model.lots) lot.projectedNet = null;
    for (const ladder of model.ladders) ladder.projectedNet = null;
  }
  const cash = availableCash(parsed, model.parkingLegs);
  // The parser can flag equity undeterminable while still carrying a number; sizing must not use it.
  const sizingReport = parsed.metadata?.equityUndeterminable
    ? { ...parsed, metadata: { ...parsed.metadata, equity: null } }
    : parsed;
  const buy = buildBuyRows(sizingReport, signals, catalog, effective, model, cash);

  if (parkingBad) {
    return {
      lots: [],
      ladders: [],
      shorts: [],
      parkingLegs: [],
      cash: { value: null, reason: errors.cashParkingTickers.message, freeCash: null, parked: 0 },
      buy: { rows: [], amountReason: buy.amountReason, cashReason: errors.cashParkingTickers.message },
      dataChecked: signals !== null,
      errors,
    };
  }
  if (bad("freshnessBars") || bad("buyInstrumentTypes")) buy.rows = [];
  const sizingKey = ["lotEquityPct", "rungMultipliers"].find(bad);
  if (sizingKey) {
    buy.amountReason = errors[sizingKey].message;
    for (const row of buy.rows) {
      row.amount = null;
      row.units = null;
      row.cashShort = null;
    }
  }

  return {
    lots: model.lots,
    ladders: model.ladders,
    shorts: model.shorts,
    parkingLegs: model.parkingLegs,
    cash,
    buy,
    dataChecked: signals !== null,
    errors,
  };
}
