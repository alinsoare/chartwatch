import { saveDataBundle } from "./cache.js";

export const DATA_FILES = Object.freeze({
  catalog: "data/catalog.json",
  signals: "data/ma-slope-signals.json",
  candles: "data/candles/VWCE.DE/d1.json",
});

const URL_PREFIX = "../";

export class DataFileError extends Error {
  constructor(file, cause) {
    super(`${file}: ${cause}`);
    this.name = "DataFileError";
    this.file = file;
    this.reason = cause;
  }
}

function causeOf(err) {
  return err?.message ?? String(err);
}

async function fetchJson(fetchImpl, file) {
  let res;
  try {
    res = await fetchImpl(URL_PREFIX + file);
  } catch (err) {
    throw new DataFileError(file, causeOf(err));
  }
  if (!res.ok) throw new DataFileError(file, `HTTP ${res.status}`);
  try {
    return await res.json();
  } catch (err) {
    throw new DataFileError(file, `unparsable body (${causeOf(err)})`);
  }
}

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function checkCatalog(payload) {
  if (!isPlainObject(payload)) throw new DataFileError(DATA_FILES.catalog, "unexpected catalog shape");
  if (payload.symbols != null && !Array.isArray(payload.symbols)) {
    throw new DataFileError(DATA_FILES.catalog, "symbols is not a list");
  }
  return payload;
}

/** Throws a DataFileError naming the artifact when it cannot be used. */
export function checkSignals(payload) {
  const file = DATA_FILES.signals;
  if (!isPlainObject(payload)) throw new DataFileError(file, "unexpected artifact shape");
  if (!isPlainObject(payload.symbols)) throw new DataFileError(file, "symbols is not an object");
  const version = payload.signal_model_version;
  if (!Number.isInteger(version) || version < 2) {
    throw new DataFileError(file, `unsupported signal_model_version ${JSON.stringify(version) ?? "undefined"}`);
  }
  const bars = payload.recent_buy_bars;
  if (!Number.isInteger(bars) || bars < 1) {
    throw new DataFileError(file, `recent_buy_bars ${JSON.stringify(bars) ?? "undefined"} is not a positive integer`);
  }
  return payload;
}

// A malformed body must reject so the merge keeps the last good cached copy.
function checkCandles(payload) {
  const list = payload?.candles;
  const usable = (c) => Number.isFinite(c?.time) && Number.isFinite(c.close) && c.close > 0;
  if (!Array.isArray(list) || list.length === 0 || !list.every(usable)) {
    throw new DataFileError(DATA_FILES.candles, "unexpected candles shape");
  }
  return payload;
}

/**
 * Fetches the three published files. Catalog and artifact are required and reject the
 * whole fetch; a candles failure is reported in `failures` and leaves the candles undefined.
 */
export async function fetchStrategyData(fetchImpl = globalThis.fetch) {
  const [catalog, signals, candles] = await Promise.allSettled([
    fetchJson(fetchImpl, DATA_FILES.catalog).then(checkCatalog),
    fetchJson(fetchImpl, DATA_FILES.signals).then(checkSignals),
    fetchJson(fetchImpl, DATA_FILES.candles).then(checkCandles),
  ]);
  for (const r of [catalog, signals]) {
    if (r.status === "rejected") throw r.reason;
  }
  const bundle = {
    catalog: catalog.value,
    signals: signals.value,
    fetchedAt: new Date().toISOString(),
    failures: [],
  };
  if (candles.status === "fulfilled") {
    bundle.benchmarkCandles = candles.value;
    bundle.benchmarkCandlesStamp = catalog.value.generated_utc ?? null;
  } else {
    const err = candles.reason;
    bundle.failures.push({
      file: DATA_FILES.candles,
      cause: err instanceof DataFileError ? err.reason : causeOf(err),
    });
  }
  return bundle;
}

/**
 * Returns a trigger for the automatic data check. A trigger arriving while a check is in
 * flight joins it, so load, import and retry never fetch twice at once.
 */
export function createDataCheck(deps = {}) {
  const fetchData = deps.fetchData ?? (() => fetchStrategyData());
  const saveBundle = deps.saveBundle ?? saveDataBundle;
  let inFlight = null;

  return function ensureDataChecked() {
    if (inFlight) return inFlight;
    inFlight = (async () => {
      try {
        const fetched = await fetchData();
        const { bundle } = await saveBundle(fetched);
        deps.onSuccess?.(bundle);
        return bundle;
      } catch (err) {
        deps.onFailure?.(err);
        throw err;
      } finally {
        inFlight = null;
      }
    })();
    return inFlight;
  };
}
