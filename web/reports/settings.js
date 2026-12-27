/** Lot strategy, ranking and benchmark constants (shipped values; no settings UI). */

export const LOT_EQUITY_PCT = 2.5;

export const RUNG_MULTIPLIERS = [1, 1.625, 2.625];

export const FRESHNESS_BARS = 3;

export const BUY_INSTRUMENT_TYPES = ["REAL"];

export const CATEGORY_BY_ASSET_CLASS = { ETF: "ETF", STOCK: "STOCK", ETC: "ETC", ETN: "ETN" };

export const CASH_PARKING_TICKERS = ["XEON.DE"];

export const INCOME_TAX_PCT = 6;

export const LONG_HOLD_TAX_PCT = 3;

export const LONG_HOLD_DAYS = 365;

/** A ladder sells only above this net return on its cost per full 30 days since its R1 opened. */
export const SELL_TARGET_PCT_PER_30_DAYS = 1;

/** Per-day profit velocity reference by category (CFD omitted = uncalibrated). */
export const VELOCITY_REFERENCE_BY_CATEGORY = {
  ETF: 0.002,
  ETN: 0.002,
  ETC: 0.002,
  STOCK: 0.002,
};

export const VELOCITY_WEIGHT = 0.55;

export const WIN_RATE_WEIGHT = 0.45;

export const FULL_CONFIDENCE_TRADES = 5;

export const SEMAPHORE_AMBER_DRAWDOWN_PCT = -8;

export const SEMAPHORE_RED_DRAWDOWN_PCT = -15;

export const SEMAPHORE_GREEN_MIN_WIN_RATE = 0.6;

export const BENCHMARK_TICKER = "VWCE.DE";

export const BENCHMARK_MAX_CLOSE_GAP_DAYS = 7;

/** Same-listing suffix aliases (broker suffix → Yahoo/catalog suffix). */
export const SUFFIX_ALIAS_TABLE = [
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

export function defaultSettings() {
  return {
    lotEquityPct: LOT_EQUITY_PCT,
    rungMultipliers: [...RUNG_MULTIPLIERS],
    freshnessBars: FRESHNESS_BARS,
    buyInstrumentTypes: [...BUY_INSTRUMENT_TYPES],
    categoryByAssetClass: { ...CATEGORY_BY_ASSET_CLASS },
    cashParkingTickers: [...CASH_PARKING_TICKERS],
    incomeTaxPct: INCOME_TAX_PCT,
    longHoldTaxPct: LONG_HOLD_TAX_PCT,
    longHoldDays: LONG_HOLD_DAYS,
    sellTargetPctPer30Days: SELL_TARGET_PCT_PER_30_DAYS,
    velocityReferenceByCategory: { ...VELOCITY_REFERENCE_BY_CATEGORY },
    velocityWeight: VELOCITY_WEIGHT,
    winRateWeight: WIN_RATE_WEIGHT,
    fullConfidenceTrades: FULL_CONFIDENCE_TRADES,
    semaphoreAmberDrawdownPct: SEMAPHORE_AMBER_DRAWDOWN_PCT,
    semaphoreRedDrawdownPct: SEMAPHORE_RED_DRAWDOWN_PCT,
    semaphoreGreenMinWinRate: SEMAPHORE_GREEN_MIN_WIN_RATE,
    benchmarkTicker: BENCHMARK_TICKER,
    benchmarkMaxCloseGapDays: BENCHMARK_MAX_CLOSE_GAP_DAYS,
    suffixAliasTable: SUFFIX_ALIAS_TABLE.map(([a, b]) => [a, b]),
  };
}

const isNum = (x) => typeof x === "number" && Number.isFinite(x);
const isPositiveInt = (x) => Number.isInteger(x) && x >= 1;
const isPlainObject = (x) => {
  if (x === null || typeof x !== "object") return false;
  const proto = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
};
const isPct = (x) => isNum(x) && x >= 0 && x <= 100;

const BUY_AMOUNTS = ["Buy signals amounts"];
const BUY_LISTING = ["Buy signals listing"];
const SELL_NET = ["ladder sell statuses"];

/**
 * Validates each lot setting independently, so a bad value stops only its own outputs
 * and never falls back to a default.
 *
 * @param {object} settings
 * @param {number} recentBuyBars - the loaded artifact's `recent_buy_bars`; when it is not a
 *   positive integer (no artifact yet) `freshnessBars` is held only to its lower bound
 * @returns {Record<string, { rule: string, outputs: string[], message: string }>} empty when valid
 */
export function validateLotSettings(settings, recentBuyBars) {
  const s = settings ?? {};
  const cap = isPositiveInt(recentBuyBars) ? recentBuyBars : null;
  const rules = [
    ["lotEquityPct", "must be a number above 0 and at most 100", BUY_AMOUNTS, (x) => isNum(x) && x > 0 && x <= 100],
    [
      "rungMultipliers",
      "must be an array of exactly three finite numbers above 0",
      BUY_AMOUNTS,
      (x) => Array.isArray(x) && x.length === 3 && x.every((m) => isNum(m) && m > 0),
    ],
    [
      "freshnessBars",
      cap === null ? "must be an integer of at least 1" : `must be an integer from 1 to ${cap}`,
      BUY_LISTING,
      (x) => isPositiveInt(x) && (cap === null || x <= cap),
    ],
    [
      "buyInstrumentTypes",
      "must be a non-empty array of non-empty strings",
      BUY_LISTING,
      (x) => Array.isArray(x) && x.length > 0 && x.every((t) => typeof t === "string" && t.length > 0),
    ],
    [
      "categoryByAssetClass",
      "must be a plain object whose values are strings",
      ["buy row category"],
      (x) => isPlainObject(x) && Object.values(x).every((v) => typeof v === "string"),
    ],
    [
      "cashParkingTickers",
      "must be an array of strings, possibly empty",
      ["available cash", "lot listing", "Buy signals listing"],
      (x) => Array.isArray(x) && x.every((t) => typeof t === "string"),
    ],
    ["incomeTaxPct", "must be a number from 0 to 100", SELL_NET, isPct],
    ["longHoldTaxPct", "must be a number from 0 to 100", SELL_NET, isPct],
    ["longHoldDays", "must be a non-negative integer", SELL_NET, (x) => Number.isInteger(x) && x >= 0],
    ["sellTargetPctPer30Days", "must be a number from 0 to 100", SELL_NET, isPct],
  ];
  const errors = {};
  for (const [key, rule, outputs, ok] of rules) {
    if (ok(s[key])) continue;
    errors[key] = { rule, outputs: [...outputs], message: `${key} ${rule}; stops ${outputs.join(", ")}` };
  }
  return errors;
}
