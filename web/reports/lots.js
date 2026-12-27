import { resolveTicker } from "./resolve.js";

export const STATUS = Object.freeze({
  SELL: "SELL",
  HOLD: "HOLD (at loss)",
  BELOW_TARGET: "HOLD (below target)",
  KEEP: "KEEP",
  NO_DATA: "NO DATA",
});

export const ASSUMED_DIRECTION_NOTE = "direction not reported, assumed long";

const D1_FIELDS = ["status", "time", "bars", "close", "close_time", "sell", "recent_buys"];
const RUNG_LABELS = ["R1", "R2", "R3+"];
const DAY_MS = 86400000;
const STALE_DAYS = 3;

const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const cents = (x) => Math.round(x * 100) / 100;

function toDate(value) {
  if (value == null || value === "") return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function utcDate(epochSec) {
  return isNum(epochSec) ? new Date(epochSec * 1000).toISOString().slice(0, 10) : null;
}

function daysBetween(fromDateStr, toDateStr) {
  return Math.round((Date.parse(`${toDateStr}T00:00:00Z`) - Date.parse(`${fromDateStr}T00:00:00Z`)) / DAY_MS);
}

function rungLabel(index) {
  return RUNG_LABELS[Math.min(index, 2)];
}

function catalogByTicker(catalog) {
  const map = new Map();
  for (const inst of catalog?.symbols ?? []) {
    if (inst?.ticker) map.set(inst.ticker, inst);
  }
  return map;
}

function signalEntry(signals, ticker) {
  const symbols = signals?.symbols;
  if (!symbols || typeof symbols !== "object" || !Object.hasOwn(symbols, ticker)) return null;
  return symbols[ticker];
}

function d1Complete(d1) {
  return d1 != null && typeof d1 === "object" && D1_FIELDS.every((k) => Object.hasOwn(d1, k));
}

function legPnl(leg) {
  if (isNum(leg.netProfit)) return leg.netProfit;
  if (isNum(leg.volume) && isNum(leg.currentPrice) && isNum(leg.openPrice)) {
    return leg.volume * (leg.currentPrice - leg.openPrice);
  }
  return null;
}

function sumOrNull(values) {
  let total = 0;
  for (const v of values) {
    if (v == null) return null;
    total += v;
  }
  return total;
}

function parkingSet(settings) {
  return new Set(Array.isArray(settings?.cashParkingTickers) ? settings.cashParkingTickers : []);
}

function judgeLot(lot, inst, signals) {
  if (!signals) return { status: STATUS.NO_DATA, reason: "strategy data not checked yet" };
  if (lot.resolution.status !== "resolved" || !inst) {
    return { status: STATUS.NO_DATA, reason: "no catalog match" };
  }
  if (inst.enabled !== true) return { status: STATUS.NO_DATA, reason: "catalog symbol disabled" };
  const entry = signalEntry(signals, inst.ticker);
  if (!entry) return { status: STATUS.NO_DATA, reason: "no strategy data for this symbol" };
  const d1 = entry.d1;
  if (!d1Complete(d1) || d1.bars === null) {
    return { status: STATUS.NO_DATA, reason: "signal data incomplete" };
  }
  const facts = { close: isNum(d1.close) ? d1.close : null, closeDate: utcDate(d1.close_time) };
  if (d1.sell === null || d1.close === null) {
    const reason =
      isNum(d1.bars) && isNum(signals.sell_min_bars)
        ? `insufficient history (${d1.bars} / ${signals.sell_min_bars})`
        : "insufficient history";
    return { status: STATUS.NO_DATA, reason, ...facts };
  }
  if (typeof d1.sell !== "boolean" || facts.close === null || facts.closeDate === null) {
    return { status: STATUS.NO_DATA, reason: "signal data incomplete" };
  }
  if (!d1.sell) return { status: STATUS.KEEP, reason: null, ...facts };
  return { status: facts.close > lot.entry ? STATUS.SELL : STATUS.HOLD, reason: null, ...facts };
}

/**
 * Projected net result of selling a lot at the artifact's close, in the instrument's
 * quote currency. Tax applies to a lot's gain only: a losing lot is not a tax credit.
 * Null when any tax setting is not a number.
 */
export function projectedNetResult(lot, settings) {
  const { incomeTaxPct, longHoldTaxPct, longHoldDays } = settings ?? {};
  if (!isNum(incomeTaxPct) || !isNum(longHoldTaxPct) || !isNum(longHoldDays)) return null;
  if (!isNum(lot.close) || !lot.closeDate || !lot.openDate || !isNum(lot.volume)) return null;
  const gross = (lot.close - lot.entry) * lot.volume;
  const holdDays = daysBetween(lot.openDate, lot.closeDate);
  const ratePct = holdDays > longHoldDays ? longHoldTaxPct : incomeTaxPct;
  return {
    amount: cents(gross > 0 ? gross * (1 - ratePct / 100) : gross),
    gross: cents(gross),
    ratePct,
    holdDays,
    currency: lot.quoteCurrency ?? "",
  };
}

function shortRows(legs) {
  const byTicker = new Map();
  for (const leg of legs) {
    if (!byTicker.has(leg.ticker)) byTicker.set(leg.ticker, []);
    byTicker.get(leg.ticker).push(leg);
  }
  return [...byTicker].map(([ticker, group]) => {
    const volume = sumOrNull(group.map((l) => (isNum(l.volume) ? l.volume : null)));
    const weighted = sumOrNull(group.map((l) => (isNum(l.volume) && isNum(l.openPrice) ? l.volume * l.openPrice : null)));
    const current = group.map((l) => l.currentPrice).find(isNum);
    const pnl = sumOrNull(
      group.map((l) => {
        if (isNum(l.netProfit)) return l.netProfit;
        if (isNum(l.volume) && isNum(l.currentPrice) && isNum(l.openPrice)) {
          return l.volume * (l.openPrice - l.currentPrice);
        }
        return null;
      }),
    );
    return {
      ticker,
      name: group[0].name ?? "",
      category: group[0].category ?? "",
      unsupported: true,
      legs: group,
      volume,
      avgOpenPrice: volume && weighted != null ? weighted / volume : null,
      currentPrice: current ?? null,
      unrealizedPnl: pnl,
    };
  });
}

/**
 * Build lots from the report's open legs.
 *
 * @param {object} report - parsed report (`openLegs`)
 * @param {object|null} signals - MA slope signals artifact, null when not checked yet
 * @param {object} catalog - `data/catalog.json`
 * @param {object} settings - uses `cashParkingTickers`, `suffixAliasTable`, and the tax keys
 *   (`incomeTaxPct`, `longHoldTaxPct`, `longHoldDays`); a tax key that is not a number
 *   leaves every `projectedNet` null
 * @returns {{lots: object[], ladders: object[], shorts: object[], parkingLegs: object[], openLotCount: Map<string, number>}}
 */
export function buildLots(report, signals, catalog, settings) {
  const catMap = catalogByTicker(catalog);
  const parking = parkingSet(settings);
  const table = settings?.suffixAliasTable ?? [];
  const resolutions = new Map();
  const resolve = (leg) => {
    const key = `${leg.ticker}\u0000${leg.name ?? ""}`;
    if (!resolutions.has(key)) resolutions.set(key, resolveTicker(leg.ticker, leg.name, catalog, signals, table));
    return resolutions.get(key);
  };

  const parkingLegs = [];
  const shortLegs = [];
  const drafts = [];
  const merged = new Map();

  (report?.openLegs ?? []).forEach((leg, row) => {
    if (leg.direction === "short") {
      shortLegs.push(leg);
      return;
    }
    const resolution = resolve(leg);
    if (parking.has(leg.ticker) || (resolution.status === "resolved" && parking.has(resolution.ticker))) {
      parkingLegs.push(leg);
      return;
    }
    const openAt = toDate(leg.openAt);
    const base = {
      ticker: leg.ticker,
      instrument: resolution.status === "resolved" ? resolution.ticker : leg.ticker,
      name: leg.name ?? "",
      category: leg.category ?? "",
      resolution,
      row,
      legs: [leg],
    };
    if (!openAt || !isNum(leg.openPrice)) {
      drafts.push({ ...base, defect: "open time or price missing", openAt, entry: isNum(leg.openPrice) ? leg.openPrice : null });
      return;
    }
    if (!isNum(leg.volume)) {
      drafts.push({ ...base, defect: "volume missing", openAt, entry: leg.openPrice });
      return;
    }
    const key = `${leg.ticker}\u0000${Math.floor(openAt.getTime() / 1000)}\u0000${leg.openPrice}`;
    const existing = merged.get(key);
    if (existing) {
      existing.legs.push(leg);
      return;
    }
    const draft = { ...base, defect: null, openAt, entry: leg.openPrice };
    merged.set(key, draft);
    drafts.push(draft);
  });

  const groups = new Map();
  for (const d of drafts) {
    if (!groups.has(d.instrument)) groups.set(d.instrument, []);
    groups.get(d.instrument).push(d);
  }
  const openLotCount = new Map();
  const rungs = new Map();
  for (const [instrument, group] of groups) {
    openLotCount.set(instrument, group.length);
    const dated = group.filter((d) => !d.defect).sort((a, b) => a.openAt - b.openAt || a.row - b.row);
    const undated = group.filter((d) => d.defect).sort((a, b) => a.row - b.row);
    [...dated, ...undated].forEach((d, i) => rungs.set(d, i));
  }

  const lots = drafts.map((d) => {
    const inst = d.resolution.status === "resolved" ? catMap.get(d.resolution.ticker) : undefined;
    const rungIndex = rungs.get(d);
    const assumedDirection = d.legs.some((l) => l.direction !== "long");
    const volume = d.defect === "volume missing" ? null : sumOrNull(d.legs.map((l) => (isNum(l.volume) ? l.volume : null)));
    const lot = {
      ticker: d.ticker,
      instrument: d.instrument,
      name: d.name,
      category: d.category,
      resolution: d.resolution,
      legs: d.legs,
      entry: d.entry,
      openAt: d.openAt,
      openDate: d.openAt ? d.openAt.toISOString().slice(0, 10) : null,
      volume,
      invested: isNum(volume) && isNum(d.entry) ? cents(volume * d.entry) : null,
      unrealizedPnl: d.defect === "volume missing" ? null : sumOrNull(d.legs.map(legPnl)),
      rungIndex: Math.min(rungIndex, 2),
      rung: rungLabel(rungIndex),
      row: d.row,
      quoteCurrency: inst?.quote_currency ?? null,
      assumedDirection,
      note: assumedDirection ? ASSUMED_DIRECTION_NOTE : null,
      close: null,
      closeDate: null,
      projectedNet: null,
    };
    const verdict = d.defect ? { status: STATUS.NO_DATA, reason: d.defect } : judgeLot(lot, inst, signals);
    Object.assign(lot, verdict);
    if (lot.status === STATUS.SELL) lot.projectedNet = projectedNetResult(lot, settings);
    return lot;
  });

  return { lots, ladders: buildLadders(lots, settings), shorts: shortRows(shortLegs), parkingLegs, openLotCount };
}

function ladderVerdict(lots, settings) {
  const noData = lots.find((l) => l.status === STATUS.NO_DATA);
  if (noData) {
    const reason = lots.length > 1 ? `${noData.rung} lot: ${noData.reason}` : noData.reason;
    return { status: STATUS.NO_DATA, reason, projectedNet: null, target: null };
  }
  // Every lot on one instrument reads the same signal entry, so the sell condition is shared.
  if (lots[0].status === STATUS.KEEP) return { status: STATUS.KEEP, reason: null, projectedNet: null, target: null };

  const parts = lots.map((l) => projectedNetResult(l, settings));
  const pct = settings?.sellTargetPctPer30Days;
  if (!parts.every(Boolean) || !isNum(pct)) {
    return { status: STATUS.NO_DATA, reason: "tax or sell target setting invalid", projectedNet: null, target: null };
  }
  const projectedNet = {
    amount: cents(parts.reduce((s, p) => s + p.amount, 0)),
    gross: cents(parts.reduce((s, p) => s + p.gross, 0)),
    currency: lots[0].quoteCurrency ?? "",
  };
  const cost = lots.reduce((s, l) => s + l.entry * l.volume, 0);
  const days = daysBetween(lots[0].openDate, lots[0].closeDate);
  const periods = Math.max(0, Math.floor(days / 30));
  const target = { amount: cents((cost * periods * pct) / 100), pct: periods * pct, days, periods };
  let status = STATUS.SELL;
  if (projectedNet.amount <= 0) status = STATUS.HOLD;
  else if (projectedNet.amount <= target.amount) status = STATUS.BELOW_TARGET;
  return { status, reason: null, projectedNet, target };
}

/**
 * One ladder per instrument: its open lots judged together. Under the sell condition the
 * ladder's net result (each lot's after-tax result, summed) must beat a target that grows
 * by `sellTargetPctPer30Days` of the ladder's cost per full 30 days since R1 opened.
 */
export function buildLadders(lots, settings) {
  const byInstrument = new Map();
  for (const lot of lots) {
    if (!byInstrument.has(lot.instrument)) byInstrument.set(lot.instrument, []);
    byInstrument.get(lot.instrument).push(lot);
  }
  return [...byInstrument].map(([instrument, group]) => {
    const rungLots = [...group].sort(
      (a, b) => (a.openAt && b.openAt ? a.openAt - b.openAt : a.openAt ? -1 : b.openAt ? 1 : 0) || a.row - b.row,
    );
    const first = rungLots[0];
    const dates = rungLots.map((l) => l.openDate).filter(Boolean);
    const volume = sumOrNull(rungLots.map((l) => (isNum(l.volume) ? l.volume : null)));
    const cost = sumOrNull(rungLots.map((l) => (isNum(l.volume) && isNum(l.entry) ? l.volume * l.entry : null)));
    const verdict = ladderVerdict(rungLots, settings);
    return {
      instrument,
      ticker: first.ticker,
      name: first.name,
      category: first.category,
      lots: rungLots,
      lotCount: rungLots.length,
      firstOpenDate: dates.length ? dates.reduce((a, b) => (a < b ? a : b)) : null,
      lastOpenDate: dates.length ? dates.reduce((a, b) => (a > b ? a : b)) : null,
      volume,
      avgEntry: volume && cost != null ? cost / volume : null,
      invested: cost != null ? cents(cost) : null,
      quoteCurrency: first.quoteCurrency ?? null,
      close: rungLots.map((l) => l.close).find(isNum) ?? null,
      closeDate: rungLots.map((l) => l.closeDate).find(Boolean) ?? null,
      unrealizedPnl: sumOrNull(rungLots.map((l) => l.unrealizedPnl)),
      note: rungLots.find((l) => l.note)?.note ?? null,
      ...verdict,
    };
  });
}

/**
 * Free cash plus the stated value of cash-parking legs (`volume × current price`
 * when a leg states none). Equity is left as the parser derived it.
 *
 * @returns {{value: number|null, reason: string|null, freeCash: number|null, parked: number}}
 */
export function availableCash(report, parkingLegs) {
  const freeCash = report?.metadata?.freeCash;
  if (!isNum(freeCash)) return { value: null, reason: "free cash not reported", freeCash: null, parked: 0 };
  let parked = 0;
  for (const leg of parkingLegs ?? []) {
    let value = isNum(leg.value) ? leg.value : null;
    if (value === null && isNum(leg.volume) && isNum(leg.currentPrice)) value = leg.volume * leg.currentPrice;
    if (value === null) {
      return {
        value: null,
        reason: `cash-parking position ${leg.ticker} has no value or current price`,
        freeCash,
        parked,
      };
    }
    parked += value;
  }
  return { value: cents(freeCash + parked), reason: null, freeCash, parked: cents(parked) };
}

/**
 * Value and unrealized P/L of the cash-parking legs, each falling back to
 * `volume × current price` and `volume × (current − open)` when the report states none.
 */
export function parkingSummary(parkingLegs) {
  const legs = parkingLegs ?? [];
  const tickers = [...new Set(legs.map((l) => l.ticker))];
  let value = 0;
  let pnl = 0;
  for (const leg of legs) {
    let v = isNum(leg.value) ? leg.value : null;
    if (v === null && isNum(leg.volume) && isNum(leg.currentPrice)) v = leg.volume * leg.currentPrice;
    const p = legPnl(leg);
    if (v === null || p === null) {
      return { tickers, value: null, pnl: null, reason: `${leg.ticker} has no value or price` };
    }
    value += v;
    pnl += p;
  }
  return { tickers, value: cents(value), pnl: cents(pnl), reason: null };
}

function newestCloseTime(signals, catMap) {
  let newest = null;
  for (const [ticker, entry] of Object.entries(signals?.symbols ?? {})) {
    if (!catMap.has(ticker)) continue;
    const t = entry?.d1?.close_time;
    if (isNum(t) && (newest === null || t > newest)) newest = t;
  }
  return newest;
}

function isParkingInstrument(inst, parking) {
  return parking.has(inst.ticker) || (inst.aliases ?? []).some((a) => parking.has(a));
}

/**
 * Buy signals today, one row per listed catalog symbol in catalog order.
 *
 * @param {object} report - parsed report (`metadata.equity`, `metadata.equityUndeterminable`)
 * @param {object|null} signals - MA slope signals artifact
 * @param {object} catalog - `data/catalog.json`
 * @param {object} settings - uses `lotEquityPct`, `rungMultipliers`, `freshnessBars`,
 *   `buyInstrumentTypes`, `categoryByAssetClass`, `cashParkingTickers`; when `lotEquityPct` or
 *   the applicable `rungMultipliers` entry is not a finite number, rows still list with
 *   `amount`, `units` and `cashShort` null
 * @param {{lots: object[], openLotCount: Map<string, number>}} lotModel - from `buildLots`
 * @param {{value: number|null, reason: string|null}} cash - from `availableCash`
 * @returns {{rows: object[], amountReason: string|null, cashReason: string|null}}
 */
export function buildBuyRows(report, signals, catalog, settings, lotModel, cash) {
  const equity = report?.metadata?.equity;
  const amountReason = isNum(equity)
    ? null
    : report?.metadata?.equityUndeterminable || "Account equity is undeterminable";
  const cashReason = isNum(cash?.value) ? null : cash?.reason || "available cash is undeterminable";
  if (!signals) return { rows: [], amountReason, cashReason };

  const catMap = catalogByTicker(catalog);
  const parking = parkingSet(settings);
  const types = new Set(settings?.buyInstrumentTypes ?? []);
  const newest = newestCloseTime(signals, catMap);
  const rows = [];

  for (const inst of catalog?.symbols ?? []) {
    if (!inst?.ticker || inst.enabled !== true || !types.has(inst.instrument_type)) continue;
    if (isParkingInstrument(inst, parking)) continue;
    const d1 = signalEntry(signals, inst.ticker)?.d1;
    if (!d1Complete(d1)) continue;

    const base = {
      ticker: inst.ticker,
      name: inst.display_name || inst.name || inst.ticker,
      assetClass: inst.asset_class ?? "",
      category: Object.hasOwn(settings?.categoryByAssetClass ?? {}, inst.asset_class ?? "")
        ? settings.categoryByAssetClass[inst.asset_class]
        : "",
      quoteCurrency: inst.quote_currency ?? "",
    };

    if (d1.status === "insufficient-history") {
      const text =
        isNum(d1.bars) && isNum(signals.buy_min_bars)
          ? `insufficient history (${d1.bars} / ${signals.buy_min_bars})`
          : "insufficient history";
      rows.push({ ...base, insufficient: true, text, amount: null, units: null, cashShort: null });
      continue;
    }

    if (!Array.isArray(d1.recent_buys)) continue;
    const latest = d1.recent_buys[0];
    if (!latest || !isNum(latest.time) || !Number.isInteger(latest.bars_ago)) continue;
    if (!(latest.bars_ago < settings?.freshnessBars)) continue;

    const signalDate = utcDate(latest.time);
    const closeDate = utcDate(d1.close_time);
    const stale =
      isNum(d1.close_time) && newest !== null ? daysBetween(closeDate, utcDate(newest)) > STALE_DAYS : false;
    const instLots = lotModel.lots.filter((l) => l.instrument === inst.ticker);
    const bought = instLots.some((l) => l.openDate && l.openDate >= signalDate);
    const k = lotModel.openLotCount.get(inst.ticker) ?? 0;
    const rungIndex = Math.min(k, 2);

    let amount = null;
    let units = null;
    let cashShort = null;
    const multiplier = Array.isArray(settings?.rungMultipliers) ? settings.rungMultipliers[rungIndex] : undefined;
    if (isNum(equity) && isNum(settings?.lotEquityPct) && isNum(multiplier)) {
      amount = cents((settings.lotEquityPct / 100) * equity * multiplier);
      if (base.quoteCurrency === "EUR" && isNum(d1.close) && d1.close > 0) {
        // The epsilon keeps an exact quotient such as 16.66 from flooring to 16.65.
        units = Math.floor((amount / d1.close) * 100 + 1e-9) / 100;
      }
      if (isNum(cash?.value)) cashShort = amount > cash.value;
    }

    rows.push({
      ...base,
      insufficient: false,
      signalDate,
      barsAgo: latest.bars_ago,
      close: isNum(d1.close) ? d1.close : null,
      closeDate,
      stale,
      bought,
      openLotCount: k,
      rungIndex,
      nextRung: rungLabel(rungIndex),
      amount,
      units,
      cashShort,
    });
  }

  return { rows, amountReason, cashReason };
}
