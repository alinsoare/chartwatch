import { defaultSettings } from "./settings.js";
import { resolveTicker } from "./screener.js";

const DAY_MS = 86400 * 1000;

/** Wilder's ATR: TR from the second bar, seeded by the mean of the first `period` TRs. */
export function atrSeries(high, low, close, period = 14) {
  const n = close.length;
  const out = new Array(n).fill(null);
  let sum = 0;
  let atr = null;
  for (let i = 1; i < n; i++) {
    const prev = close[i - 1];
    const tr = Math.max(high[i] - low[i], Math.abs(high[i] - prev), Math.abs(low[i] - prev));
    if (i < period) {
      sum += tr;
    } else if (i === period) {
      sum += tr;
      atr = sum / period;
      out[i] = atr;
    } else {
      atr = (atr * (period - 1) + tr) / period;
      out[i] = atr;
    }
  }
  return out;
}

function utcDay(ms) {
  return Math.floor(ms / DAY_MS);
}

function isoDay(day) {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

function wellFormedD1(d1) {
  if (!d1 || typeof d1 !== "object") return null;
  const { t, h, l, c } = d1;
  if (![t, h, l, c].every(Array.isArray)) return null;
  const n = t.length;
  if (n === 0 || h.length !== n || l.length !== n || c.length !== n) return null;
  for (let i = 0; i < n; i++) {
    if (![t[i], h[i], l[i], c[i]].every(Number.isFinite)) return null;
  }
  return { t, h, l, c };
}

function newestBuyDay(legs) {
  let newest = null;
  for (const leg of legs ?? []) {
    const at = leg?.openAt;
    if (at == null) continue;
    const ms = at instanceof Date ? at.getTime() : Date.parse(at);
    if (!Number.isFinite(ms)) continue;
    if (newest == null || ms > newest) newest = ms;
  }
  return newest == null ? null : utcDay(newest);
}

/**
 * Exit status of a projecting long ladder from the ATR trailing level over the
 * completed d1 bars of the scan-bars payload. `reached` only gates the withheld
 * statuses: an armed ladder can be `sell` below its exit price.
 */
export function exitStatusForLadder(lad, catalog, scanBars, settings = defaultSettings(), now = Date.now()) {
  if (!lad || lad.direction !== "long" || lad.unsupported) return null;
  const level = lad.levels?.[lad.activeRung - 1];
  if (!level || !Number.isFinite(level.exitPrice)) return null;
  const reached = level.reached === true;

  if (scanBars == null) return reached ? { status: "not-checked" } : null;

  const generatedUtc = scanBars.generated_utc;
  const generatedMs = typeof generatedUtc === "string" ? Date.parse(generatedUtc) : NaN;
  const hasSnapshotTime = Number.isFinite(generatedMs);

  const resolution = resolveTicker(lad.ticker, lad.name, catalog ?? {}, { symbols: scanBars.symbols ?? {} }, settings);
  const resolved = resolution.status === "resolved";
  const series = resolved ? wellFormedD1(scanBars.symbols?.[resolution.screenerKey]?.d1) : null;
  const buyDay = newestBuyDay(lad.legs);

  let completed = 0;
  let armedAt = -1;
  if (series) {
    const n = series.t.length;
    if (hasSnapshotTime) {
      const snapDay = utcDay(generatedMs);
      while (completed < n && utcDay(series.t[completed] * 1000) < snapDay) completed++;
    } else {
      completed = n - 1;
    }
    if (buyDay != null) {
      for (let i = 0; i < completed; i++) {
        if (utcDay(series.t[i] * 1000) >= buyDay && series.c[i] >= level.exitPrice) {
          armedAt = i;
          break;
        }
      }
    }
  }
  const armed = armedAt >= 0;
  if (!armed && !reached) return null;

  if (!hasSnapshotTime) return { status: "unconfirmed", reason: "no-snapshot-time", generatedUtc };
  if (now - generatedMs > settings.screenerStaleHours * 3600 * 1000) {
    return resolved
      ? { status: "stale", screenerKey: resolution.screenerKey, matchedName: resolution.matchedName, generatedUtc }
      : { status: "stale", generatedUtc };
  }
  if (!resolved) {
    return {
      status: "unconfirmed",
      reason: resolution.reason ?? resolution.status,
      rejectedCandidate: resolution.rejectedCandidate,
      generatedUtc,
    };
  }
  const matched = { screenerKey: resolution.screenerKey, matchedName: resolution.matchedName, generatedUtc };
  if (!series) return { status: "unconfirmed", reason: "no-data", ...matched };
  const period = settings.atrPeriod;
  if (!Number.isInteger(period) || period < 1 || !Number.isFinite(settings.atrMultiplier) || settings.atrMultiplier <= 0) {
    return { status: "unconfirmed", reason: "invalid-settings", ...matched };
  }
  if (completed < period + 1 || buyDay == null) {
    return { status: "unconfirmed", reason: "insufficient-history", ...matched };
  }
  if (!armed) return { status: "unconfirmed", reason: "no-close-at-tp", ...matched };

  const last = completed - 1;
  let highestClose = -Infinity;
  for (let i = armedAt; i <= last; i++) highestClose = Math.max(highestClose, series.c[i]);
  const atr = atrSeries(series.h.slice(0, completed), series.l.slice(0, completed), series.c.slice(0, completed), period)[last];
  const trailingLevel = Math.max(level.exitPrice, highestClose - settings.atrMultiplier * atr);
  const lastClose = series.c[last];
  return {
    status: lastClose < trailingLevel ? "sell" : "holding",
    trailingLevel,
    highestClose,
    atr,
    lastClose,
    lastCloseDate: isoDay(utcDay(series.t[last] * 1000)),
    armedDate: isoDay(utcDay(series.t[armedAt] * 1000)),
    ...matched,
  };
}

export function attachExitToLadders(ladders, catalog, scanBars, settings = defaultSettings(), now = Date.now()) {
  return ladders.map((lad) => ({ ...lad, exit: exitStatusForLadder(lad, catalog, scanBars, settings, now) }));
}
