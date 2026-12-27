const DB_NAME = "chartwatch-reports";
const DB_VERSION = 1;
const STORE = "reports";

let memoryFallback = null;
let storageDenied = false;

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
  });
}

async function idbGet(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const store = tx.objectStore(STORE);
    const req = store.get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet(key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    const store = tx.objectStore(STORE);
    const req = store.put(value, key);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

const CACHE_KEY = "report-v1";

export function isStorageDenied() {
  return storageDenied;
}

export function serializeReport(parsed, categoryFilter) {
  return {
    version: 1,
    metadata: {
      ...parsed.metadata,
      periodStart: parsed.metadata.periodStart?.toISOString?.() ?? null,
      periodEnd: parsed.metadata.periodEnd?.toISOString?.() ?? null,
      asOf: parsed.metadata.asOf?.toISOString?.() ?? null,
    },
    closedTrades: parsed.closedTrades.map((t) => ({
      ...t,
      openAt: t.openAt?.toISOString?.() ?? null,
      closeAt: t.closeAt?.toISOString?.() ?? null,
    })),
    openLegs: parsed.openLegs.map((l) => ({
      ...l,
      openAt: l.openAt?.toISOString?.() ?? null,
    })),
    cashFlows: parsed.cashFlows.map((c) => ({
      ...c,
      time: c.time?.toISOString?.() ?? null,
    })),
    taxEntries: parsed.taxEntries,
    categoryFilter,
  };
}

function normalizeEquityMetadata(metadata) {
  const md = { ...metadata };
  if (
    md.openPositionValue != null &&
    md.freeCash != null &&
    (md.equity == null || md.equityUndeterminable)
  ) {
    md.equity = md.freeCash + md.openPositionValue;
    md.equityUndeterminable = null;
  }
  return md;
}

export function deserializeReport(stored) {
  if (!stored || stored.version !== 1) return null;
  const iso = (s) => (s ? new Date(s) : null);
  return {
    ok: true,
    metadata: normalizeEquityMetadata({
      ...stored.metadata,
      periodStart: iso(stored.metadata.periodStart),
      periodEnd: iso(stored.metadata.periodEnd),
      asOf: iso(stored.metadata.asOf),
    }),
    closedTrades: stored.closedTrades.map((t) => ({
      ...t,
      openAt: iso(t.openAt),
      closeAt: iso(t.closeAt),
    })),
    openLegs: stored.openLegs.map((l) => ({
      ...l,
      openAt: iso(l.openAt),
    })),
    cashFlows: stored.cashFlows.map((c) => ({
      ...c,
      time: iso(c.time),
    })),
    taxEntries: stored.taxEntries,
  };
}

const DATA_KEYS = ["catalog", "signals", "benchmarkCandles", "benchmarkCandlesStamp", "fetchedAt"];

function pickData(source) {
  const data = {};
  for (const k of DATA_KEYS) data[k] = source?.[k] ?? null;
  return data;
}

// Records written before the data check held a `screener` bundle with screener scores and
// scan bars; only its catalog and candles (with their own stamp) carry over, and no
// signals artifact, so the page reads the strategy data as not checked yet.
function normalizeRecord(raw) {
  if (!raw || raw.version !== 1) return null;
  let data = null;
  if (raw.data) {
    data = pickData(raw.data);
  } else if (raw.screener) {
    data = { ...pickData(raw.screener), signals: null, fetchedAt: null };
  }
  return { report: raw.report ?? null, data };
}

export async function loadCache() {
  try {
    return normalizeRecord(await idbGet(CACHE_KEY));
  } catch {
    storageDenied = true;
    return memoryFallback;
  }
}

async function writeCache({ report, data }) {
  const record = { version: 1, report: report ?? null, data: data ?? null };
  memoryFallback = normalizeRecord(record);
  try {
    await idbSet(CACHE_KEY, record);
    return { ok: true, persisted: true };
  } catch {
    storageDenied = true;
    return { ok: true, persisted: false };
  }
}

// Both writers read the record and rewrite the other half from that read, so they run one
// at a time; otherwise an import and a data check overlapping in one IndexedDB round trip
// would each re-save the stale half and lose the other's write.
let writeChain = Promise.resolve();
function serialized(task) {
  const run = writeChain.then(task);
  writeChain = run.catch(() => {});
  return run;
}

/** Replaces the cached report; the cached data bundle is kept. */
export function saveReport(parsed, categoryFilter) {
  const report = serializeReport(parsed, categoryFilter);
  return serialized(async () => {
    const existing = await loadCache();
    return writeCache({ report, data: existing?.data ?? null });
  });
}

/**
 * Persists a data check's bundle. Candles left undefined (their fetch failed) keep the
 * previous candles and stamp. The returned bundle carries the check's `failures`, which
 * are not persisted.
 */
export function saveDataBundle(bundle) {
  return serialized(async () => {
    const existing = await loadCache();
    const prior = existing?.data ?? {};
    const data = pickData(bundle);
    if (bundle.benchmarkCandles === undefined) {
      data.benchmarkCandles = prior.benchmarkCandles ?? null;
      data.benchmarkCandlesStamp = prior.benchmarkCandlesStamp ?? null;
    }
    const res = await writeCache({ report: existing?.report ?? null, data });
    return { bundle: { ...data, failures: bundle.failures ?? [] }, persisted: res.persisted };
  });
}
