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

function catalogMaps(catalog) {
  const byTicker = new Map();
  const byAlias = new Map();
  for (const inst of catalog?.symbols ?? []) {
    if (!inst?.ticker) continue;
    byTicker.set(inst.ticker, inst);
    for (const alias of inst.aliases ?? []) {
      if (typeof alias === "string" && alias.trim()) byAlias.set(alias.trim(), inst);
    }
  }
  return { byTicker, byAlias };
}

function hasSymbol(signals, ticker) {
  const symbols = signals?.symbols;
  return symbols != null && typeof symbols === "object" && Object.hasOwn(symbols, ticker);
}

function suffixCandidate(reportTicker, table) {
  for (const [from, to] of table ?? []) {
    if (!reportTicker.endsWith(from)) continue;
    return `${reportTicker.slice(0, -from.length)}${to}`;
  }
  return null;
}

function catalogName(inst) {
  return inst?.name || inst?.display_name || "";
}

/**
 * Resolve a report ticker to a catalog ticker: verbatim, then catalog alias, then a
 * same-listing suffix alias confirmed by instrument name.
 *
 * A verbatim match also accepts a catalog ticker missing from the artifact, so the
 * lot reads NO DATA as "absent from the strategy data" rather than "no catalog match".
 *
 * @param {Array<[string, string]>} suffixAliasTable - report suffix → catalog suffix
 * @returns {{status: "resolved", ticker: string, via: "verbatim"|"catalog-alias"|"suffix-confirmed", matchedName: string}
 *   | {status: "unresolved", reason: "absent"|"suffix-name-mismatch", rejectedCandidate?: string}}
 */
export function resolveTicker(reportTicker, reportName, catalog, signals, suffixAliasTable) {
  const ticker = (reportTicker ?? "").trim();
  if (!ticker) return { status: "unresolved", reason: "absent" };
  const { byTicker, byAlias } = catalogMaps(catalog);

  if (byTicker.has(ticker)) {
    return { status: "resolved", ticker, via: "verbatim", matchedName: catalogName(byTicker.get(ticker)) || ticker };
  }

  // An artifact key without a catalog symbol is ignored data, so a catalog alias outranks it.
  const aliased = byAlias.get(ticker);
  if (aliased) {
    return {
      status: "resolved",
      ticker: aliased.ticker,
      via: "catalog-alias",
      matchedName: catalogName(aliased) || aliased.ticker,
    };
  }

  if (hasSymbol(signals, ticker)) {
    return { status: "resolved", ticker, via: "verbatim", matchedName: ticker };
  }

  const candidate = suffixCandidate(ticker, suffixAliasTable);
  if (candidate && hasSymbol(signals, candidate)) {
    const inst = byTicker.get(candidate);
    const confirmed =
      inst && (namesMatch(reportName, inst.name ?? "") || namesMatch(reportName, inst.display_name ?? ""));
    if (confirmed) {
      return {
        status: "resolved",
        ticker: candidate,
        via: "suffix-confirmed",
        matchedName: catalogName(inst),
      };
    }
    return { status: "unresolved", reason: "suffix-name-mismatch", rejectedCandidate: candidate };
  }

  return { status: "unresolved", reason: "absent" };
}
