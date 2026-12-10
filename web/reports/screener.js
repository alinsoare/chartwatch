import { defaultSettings, SUFFIX_ALIAS_TABLE } from "./settings.js";

const STRIP_SUFFIXES =
  /\b(inc|plc|sa|ag|nv|etf|ucits|acc|dist|limited|ltd|corp|corporation|co)\b/gi;

export function normalizeInstrumentName(name) {
  return (name ?? "")
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(STRIP_SUFFIXES, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function namesMatch(reportName, catalogName) {
  const a = normalizeInstrumentName(reportName);
  const b = normalizeInstrumentName(catalogName);
  if (!a || !b) return false;
  if (a === b) return true;
  return a.includes(b) || b.includes(a);
}

function catalogByTicker(catalog) {
  const map = new Map();
  for (const inst of catalog.symbols ?? catalog.instruments ?? []) {
    map.set(inst.ticker, inst);
    for (const alias of inst.aliases ?? []) {
      if (alias) map.set(alias.trim(), inst);
    }
  }
  return map;
}

function suffixCandidate(brokerTicker, table) {
  for (const [from, to] of table) {
    if (!brokerTicker.endsWith(from)) continue;
    const root = brokerTicker.slice(0, -from.length);
    if (to === "") return root;
    return `${root}${to}`;
  }
  return null;
}

/**
 * Resolve broker ticker → screener key with audit trail.
 */
export function resolveTicker(brokerTicker, reportName, catalog, screenerPayload, settings = defaultSettings()) {
  const symbols = screenerPayload?.symbols ?? {};
  const catMap = catalogByTicker(catalog);

  if (brokerTicker in symbols) {
    return {
      status: "resolved",
      screenerKey: brokerTicker,
      matchedName: catMap.get(brokerTicker)?.name ?? brokerTicker,
      via: "verbatim",
    };
  }

  const catEntry = catMap.get(brokerTicker);
  if (catEntry && catEntry.ticker in symbols) {
    return {
      status: "resolved",
      screenerKey: catEntry.ticker,
      matchedName: catEntry.name ?? catEntry.display_name,
      via: "catalog-alias",
    };
  }

  const table = settings.suffixAliasTable ?? SUFFIX_ALIAS_TABLE;
  const candidate = suffixCandidate(brokerTicker, table);
  if (candidate && candidate in symbols) {
    const inst = catMap.get(candidate);
    if (inst && namesMatch(reportName, inst.name ?? inst.display_name ?? "")) {
      return {
        status: "resolved",
        screenerKey: candidate,
        matchedName: inst.name ?? inst.display_name,
        via: "suffix-confirmed",
      };
    }
    return {
      status: "rejected",
      reason: "suffix-name-mismatch",
      rejectedCandidate: candidate,
    };
  }

  return { status: "unknown", reason: "absent" };
}

export function screenerStatusForTicker(resolution, screenerPayload, settings = defaultSettings()) {
  const generated = screenerPayload?.generated_utc;
  if (generated) {
    const ageMs = Date.now() - Date.parse(generated);
    const staleMs = settings.screenerStaleHours * 3600 * 1000;
    if (ageMs > staleMs) {
      return {
        status: "stale",
        score: null,
        marks: null,
        generatedUtc: generated,
      };
    }
  }

  if (resolution.status !== "resolved") {
    return {
      status: "unknown",
      reason: resolution.reason ?? resolution.status,
      rejectedCandidate: resolution.rejectedCandidate,
      score: null,
      marks: null,
      generatedUtc: generated,
    };
  }

  const entry = screenerPayload?.symbols?.[resolution.screenerKey];
  if (!entry) {
    return {
      status: "unknown",
      reason: "no-data",
      score: null,
      marks: null,
      generatedUtc: generated,
    };
  }

  const score = entry.score ?? 0;
  const marks = entry.marks ?? null;
  if (entry.reason === "insufficient-history" || entry.reason === "not-screened") {
    return {
      status: "unknown",
      reason: entry.reason,
      score,
      marks,
      generatedUtc: generated,
      screenerKey: resolution.screenerKey,
      matchedName: resolution.matchedName,
    };
  }

  if (score >= 1) {
    return {
      status: "confirmed",
      score,
      marks,
      generatedUtc: generated,
      screenerKey: resolution.screenerKey,
      matchedName: resolution.matchedName,
    };
  }
  return {
    status: "not-confirmed",
    score,
    marks,
    generatedUtc: generated,
    screenerKey: resolution.screenerKey,
    matchedName: resolution.matchedName,
  };
}

export function attachScreenerToLadders(ladders, catalog, screenerPayload, settings) {
  return ladders.map((lad) => {
    if (!lad.recommendation) return { ...lad, screener: null };
    const resolution = resolveTicker(
      lad.ticker,
      lad.name,
      catalog,
      screenerPayload,
      settings,
    );
    const screener = screenerStatusForTicker(resolution, screenerPayload, settings);
    let recommendedBadge = null;
    if (screener.status === "confirmed" && screener.score >= 1) {
      recommendedBadge = screener.marks ?? 1;
    }
    return { ...lad, screener, recommendedBadge };
  });
}

const PATH_SCREENER = "../data/screener-scores.json";
const PATH_CATALOG = "../data/catalog.json";
const PATH_SCAN_BARS = "../data/scan-bars.json";
const PATH_CANDLES = "../data/candles/VWCE.DE/d1.json";

async function fetchJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path} (${res.status})`);
  return res.json();
}

// Only generated_utc and each symbol's d1 are read downstream; the rest is not cached.
function trimScanBars(payload) {
  const symbolMap = payload?.symbols;
  if (!symbolMap || typeof symbolMap !== "object" || Array.isArray(symbolMap)) {
    throw new Error("unexpected scan-bars shape");
  }
  const symbols = {};
  for (const [key, entry] of Object.entries(symbolMap)) {
    symbols[key] = entry?.d1 ? { d1: entry.d1 } : {};
  }
  return { generated_utc: payload.generated_utc, symbols };
}

// A malformed body must reject so the merge keeps the last good cached copy.
function checkCandles(payload) {
  const list = payload?.candles;
  const usable = (c) => Number.isFinite(c?.time) && Number.isFinite(c.close) && c.close > 0;
  if (!Array.isArray(list) || list.length === 0 || !list.every(usable)) {
    throw new Error("unexpected candles shape");
  }
  return payload;
}

export async function fetchReportData() {
  const [screener, catalog, scan, candles] = await Promise.allSettled([
    fetchJson(PATH_SCREENER),
    fetchJson(PATH_CATALOG),
    fetchJson(PATH_SCAN_BARS).then(trimScanBars),
    fetchJson(PATH_CANDLES).then(checkCandles),
  ]);
  if (screener.status === "rejected" || catalog.status === "rejected") {
    const reason = (screener.status === "rejected" ? screener : catalog).reason;
    throw new Error(`Screener fetch failed: ${reason?.message ?? reason}`);
  }
  const failures = [];
  if (scan.status === "rejected") failures.push(PATH_SCAN_BARS);
  if (candles.status === "rejected") failures.push(PATH_CANDLES);
  const scanBars = scan.status === "fulfilled" ? scan.value : undefined;
  const bundle = {
    screener: screener.value,
    catalog: catalog.value,
    scanBars,
    benchmarkCandles: candles.status === "fulfilled" ? candles.value : undefined,
    failures,
    fetchedAt: new Date().toISOString(),
  };
  if (bundle.benchmarkCandles !== undefined) {
    bundle.benchmarkCandlesStamp = scanBars?.generated_utc ?? null;
  }
  return bundle;
}
