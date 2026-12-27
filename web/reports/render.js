import { signalSeverity } from "./rank.js";
import { accountEquity, categoryAllowed, computeScopedSummary } from "./summary.js";
import { STATUS, parkingSummary } from "./lots.js";

const TABS = [
  { id: "lots", label: "Open lots" },
  { id: "ranking", label: "Instrument ranking" },
  { id: "buy", label: "Buy signals today" },
  { id: "nohist", label: "No closed trade history" },
];

const DEFAULT_TAB_SORT = {
  lots: { column: "name", dir: "asc" },
  ranking: { column: "score", dir: "desc" },
  buy: { column: "name", dir: "asc" },
  nohist: { column: "ticker", dir: "asc" },
};

const SHORT_STATUS = "Short — unsupported";
const LOT_OUTPUTS = ["ladder sell statuses", "available cash", "lot listing"];
const BUY_OUTPUTS = ["Buy signals amounts", "Buy signals listing", "buy row category", "available cash"];

function esc(text) {
  if (text == null) return "";
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtEur(n) {
  if (n == null || Number.isNaN(n)) return "—";
  return `${n.toFixed(2)} EUR`;
}

function fmtEurAmount(n, { signed = false } = {}) {
  if (n == null || Number.isNaN(n)) return "—";
  const abs = Math.abs(n);
  const body = abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (!signed) return `${body} EUR`;
  if (n > 0) return `+${body} EUR`;
  if (n < 0) return `-${body} EUR`;
  return `${body} EUR`;
}

function signClass(n) {
  if (n == null || Number.isNaN(n)) return "";
  if (n > 0) return "pos";
  if (n < 0) return "neg";
  return "";
}

function fmtPct(n) {
  if (n == null || Number.isNaN(n)) return "—";
  return `${n.toFixed(2)}%`;
}


function fmtVelocity(n) {
  if (n == null || Number.isNaN(n)) return "n/a";
  const abs = Math.abs(n);
  if (abs >= 0.01) return n.toFixed(4);
  if (abs >= 0.0001) return n.toFixed(5);
  return n.toFixed(6);
}

function summaryStat(label, displayValue, signCls = "") {
  const cls = signCls ? ` ${signCls}` : "";
  return `<span class="stat"><span class="k">${esc(label)}</span><span class="v${cls}">${displayValue}</span></span>`;
}

function starsCell(rating, reason) {
  if (rating == null) {
    return naCell(reason ?? "not rated");
  }
  const n = Math.max(0, Math.min(5, Math.round(Number(rating))));
  const glyphs = `${"★".repeat(n)}${"☆".repeat(5 - n)}`;
  return `<span class="stars" title="${esc(`${n}/5`)}" aria-label="${esc(`${n} out of 5 stars`)}"><span class="stars-glyphs" aria-hidden="true">${glyphs}</span><span class="sr-only">${esc(String(n))}</span></span>`;
}

function signalBadgeClass(signal) {
  if (signal === "green") return "badge-signal-green";
  if (signal === "amber") return "badge-signal-amber";
  if (signal === "red") return "badge-signal-red";
  return "badge-signal-neutral";
}

function signalCell(signal, reason) {
  if (signal == null) {
    return naCell(reason ?? "no signal");
  }
  const label =
    signal === "green"
      ? "green"
      : signal === "amber"
        ? "amber"
        : signal === "red"
          ? "red"
          : String(signal);
  return `<span class="badge ${signalBadgeClass(signal)}">${esc(label)}</span>`;
}

function naCell(reason) {
  const tip = reason ? ` title="${esc(reason)}"` : "";
  return `<span class="na"${tip}>n/a</span>`;
}

function basisPill(label) {
  if (!label) return "—";
  return `<span class="pill basis-pill">${esc(label)}</span>`;
}

function stripFreshPrefix(label, prefix) {
  if (!label) return label;
  return label.startsWith(prefix) ? label.slice(prefix.length).trim() : label;
}


function isEmptySortValue(v) {
  return v == null || v === "n/a" || v === "" || (typeof v === "number" && Number.isNaN(v));
}

function emptyLastCompare(va, vb) {
  const aEmpty = isEmptySortValue(va);
  const bEmpty = isEmptySortValue(vb);
  if (aEmpty === bEmpty) return 0;
  return aEmpty ? 1 : -1;
}

function sortValue(row, column, keyed) {
  if (keyed && row._sort) return row._sort[column];
  if (column === "name") return row.name ?? "";
  return row[column];
}

/** Rows with no value in the sort column follow every row that has one, in both directions. */
export function sortRows(rows, column, dir, { keyed = false } = {}) {
  const mul = dir === "asc" ? 1 : -1;
  const copy = [...rows];
  copy.sort((a, b) => {
    if (column === "signal") {
      if (isEmptySortValue(a.signal) && isEmptySortValue(b.signal)) return 0;
      const el = emptyLastCompare(a.signal, b.signal);
      if (el) return el;
      return (signalSeverity(a.signal) - signalSeverity(b.signal)) * mul;
    }
    const av = sortValue(a, column, keyed);
    const bv = sortValue(b, column, keyed);
    if (isEmptySortValue(av) && isEmptySortValue(bv)) return 0;
    const el = emptyLastCompare(av, bv);
    if (el) return el;
    if (typeof av === "string" || typeof bv === "string") {
      return String(av).localeCompare(String(bv)) * mul;
    }
    return (av - bv) * mul;
  });
  return copy;
}

export function deriveCategories(parsed) {
  const cats = new Set();
  for (const t of parsed.closedTrades) if (t.category) cats.add(t.category);
  for (const l of parsed.openLegs) if (l.category) cats.add(l.category);
  return [...cats].sort();
}

function fmtMoney(n, currency) {
  const abs = Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${n < 0 ? "-" : ""}${abs} ${currency}`;
}

function fmtPrice(n) {
  return Number.isFinite(n) ? n.toFixed(4) : "—";
}

export const LOT_COLUMNS = [
  ["name", "Instrument"],
  ["openDate", "Opened"],
  ["entry", "Avg entry"],
  ["invested", "Invested"],
  ["close", "Latest D1 close"],
  ["unrealizedPnl", "P/L"],
  ["rung", "Rungs"],
  ["status", "Status"],
];

export const BUY_COLUMNS = [
  ["name", "Instrument"],
  ["signalDate", "Signal"],
  ["closeDate", "Latest close"],
  ["nextRung", "Next rung"],
  ["amount", "Amount"],
  ["units", "Units"],
  ["cashShort", "Cash"],
];

function instrumentCell(name, ticker) {
  return `<td class="instrument-cell"><span class="instrument-name">${esc(name || "—")}</span> <span class="ticker-code">${esc(ticker)}</span></td>`;
}

function targetText(lot) {
  const t = lot.target;
  const net = lot.projectedNet;
  if (!t || !net) return "";
  return `net ${fmtMoney(net.amount, net.currency)} vs target ${fmtMoney(t.amount, net.currency)} (${t.pct}% after ${t.days} days)`;
}

function statusCell(lot) {
  const note = lot.note ? ` <span class="callout-note assumed-direction">${esc(lot.note)}</span>` : "";
  const title = esc(targetText(lot));
  if (lot.status === STATUS.SELL) {
    const net = lot.projectedNet;
    const amount = net ? ` <span class="projected-net">${esc(fmtMoney(net.amount, net.currency))}</span>` : "";
    return `<span class="badge badge-sell" title="${title}">SELL</span>${amount}${note}`;
  }
  if (lot.status === STATUS.BELOW_TARGET) {
    const net = lot.projectedNet;
    return `<span class="badge badge-hold" title="${title}">${esc(STATUS.BELOW_TARGET)}</span> <span class="nodata-reason">${esc(fmtMoney(net.amount, net.currency))} / ${esc(fmtMoney(lot.target.amount, net.currency))}</span>${note}`;
  }
  if (lot.status === STATUS.HOLD) {
    return `<span class="badge badge-hold" title="${title}">${esc(STATUS.HOLD)}</span>${note}`;
  }
  if (lot.status === STATUS.KEEP) {
    return `<span class="badge badge-keep">KEEP</span>${note}`;
  }
  const reason = lot.reason ?? "";
  return `<span class="badge badge-nodata" title="${esc(reason)}" tabindex="0">NO DATA</span> <span class="nodata-reason">${esc(reason)}</span>${note}`;
}

/** One row per instrument ladder; its rungs render beneath it when expanded. */
export function ladderRowModel(ladder) {
  return {
    ...ladder,
    _sort: {
      name: ladder.name || ladder.ticker,
      openDate: ladder.firstOpenDate,
      entry: ladder.avgEntry,
      invested: ladder.invested,
      close: ladder.close,
      unrealizedPnl: ladder.unrealizedPnl,
      rung: ladder.lotCount,
      status: ladder.status,
    },
  };
}

export function shortRowModel(row) {
  return {
    ...row,
    _short: true,
    _sort: {
      name: row.name || row.ticker,
      openDate: null,
      entry: row.avgOpenPrice,
      invested: null,
      close: row.currentPrice,
      unrealizedPnl: row.unrealizedPnl,
      rung: null,
      status: SHORT_STATUS,
    },
  };
}

function investedCell(amount, currency) {
  return `<td class="num">${amount != null ? esc(fmtMoney(amount, currency ?? "").trim()) : "—"}</td>`;
}

function closeCell(close, closeDate) {
  return close != null ? `${fmtPrice(close)} <span class="muted">(${esc(closeDate ?? "—")})</span>` : "—";
}

function openedText(row) {
  if (!row.firstOpenDate) return "—";
  return row.lastOpenDate && row.lastOpenDate !== row.firstOpenDate
    ? `${row.firstOpenDate} – ${row.lastOpenDate}`
    : row.firstOpenDate;
}

function rungsCell(row, expanded) {
  if (row.lotCount === 1) return esc(row.lots[0].rung);
  const label = `${row.lotCount} lots`;
  return `<button type="button" class="ladder-toggle" data-instrument="${esc(row.instrument)}" aria-expanded="${expanded ? "true" : "false"}">${expanded ? "▾" : "▸"} ${esc(label)}</button>`;
}

function rungRowHtml(lot) {
  const status =
    lot.status === STATUS.NO_DATA
      ? `<span class="nodata-reason">${esc(lot.reason ?? "")}</span>`
      : "";
  const note = lot.note ? ` <span class="callout-note assumed-direction">${esc(lot.note)}</span>` : "";
  return `<td class="rung-label">${esc(lot.rung)}</td>
        <td>${esc(lot.openDate ?? "—")}</td>
        <td class="num">${fmtPrice(lot.entry)}</td>
        ${investedCell(lot.invested, lot.quoteCurrency)}
        <td></td>
        <td class="num ${signClass(lot.unrealizedPnl)}">${fmtEurAmount(lot.unrealizedPnl, { signed: true })}</td>
        <td></td>
        <td class="status-cell">${status}${note}</td>`;
}

export function lotRowHtml(row, { expanded = false } = {}) {
  if (row._short) {
    return `${instrumentCell(row.name, row.ticker)}
        <td>—</td>
        <td class="num">${fmtPrice(row.avgOpenPrice)}</td>
        <td class="num">—</td>
        <td class="num">${row.currentPrice != null ? fmtPrice(row.currentPrice) : "—"}</td>
        <td class="num ${signClass(row.unrealizedPnl)}">${fmtEurAmount(row.unrealizedPnl, { signed: true })}</td>
        <td>—</td>
        <td><span class="badge badge-muted">${esc(SHORT_STATUS)}</span></td>`;
  }
  if (row._rung) return rungRowHtml(row);
  return `${instrumentCell(row.name, row.ticker)}
        <td>${esc(openedText(row))}</td>
        <td class="num">${fmtPrice(row.avgEntry)}</td>
        ${investedCell(row.invested, row.quoteCurrency)}
        <td class="num">${closeCell(row.close, row.closeDate)}</td>
        <td class="num ${signClass(row.unrealizedPnl)}">${fmtEurAmount(row.unrealizedPnl, { signed: true })}</td>
        <td>${rungsCell(row, expanded)}</td>
        <td class="status-cell">${statusCell(row)}</td>`;
}

export function buyRowModel(row) {
  return {
    ...row,
    _sort: {
      name: row.name || row.ticker,
      signalDate: row.insufficient ? null : row.signalDate,
      closeDate: row.insufficient ? null : row.closeDate,
      nextRung: row.insufficient ? null : row.rungIndex,
      amount: row.amount,
      units: row.units,
      cashShort: row.insufficient || row.cashShort == null ? null : row.cashShort ? "cash short" : "ok",
    },
  };
}

export function buyRowHtml(row) {
  if (row.insufficient) {
    return `${instrumentCell(row.name, row.ticker)}
        <td colspan="${BUY_COLUMNS.length - 1}"><span class="callout-note">${esc(row.text)}</span></td>`;
  }
  const stale = row.stale ? ' <span class="badge badge-stale">stale</span>' : "";
  const bought = row.bought ? ' <span class="badge badge-bought">bought</span>' : "";
  let units = "—";
  if (row.amount != null) {
    if (row.units != null) units = row.units.toFixed(2);
    else if (row.quoteCurrency && row.quoteCurrency !== "EUR") units = `quoted in ${esc(row.quoteCurrency)}`;
  }
  const cash = row.cashShort ? '<span class="badge badge-warn">cash short</span>' : "";
  return `${instrumentCell(row.name, row.ticker)}
        <td>${esc(row.signalDate)}</td>
        <td>${esc(row.closeDate ?? "—")}${stale}</td>
        <td>${esc(row.nextRung)}${bought}</td>
        <td class="num">${row.amount != null ? fmtEurAmount(row.amount) : "—"}</td>
        <td class="num">${units}</td>
        <td>${cash}</td>`;
}

function parkedTickers(parkingLegs) {
  return [...new Set((parkingLegs ?? []).map((l) => l.ticker))];
}

/** States the sizing basis; amounts appear only when equity is determinable. */
export function buyBasisNote(view, settings, equity) {
  const parts = [];
  if (view.buy.amountReason) {
    parts.push(`Amounts unavailable: ${view.buy.amountReason}.`);
  } else {
    parts.push(
      `Lot size ${settings.lotEquityPct}% of Account equity ${fmtEurAmount(equity)}, scaled by the next rung's multiplier.`,
    );
  }
  const cash = view.cash;
  if (view.buy.cashReason) {
    parts.push(`Available cash undeterminable: ${view.buy.cashReason}.`);
  } else {
    const tickers = parkedTickers(view.parkingLegs);
    const parked = tickers.length ? ` plus ${tickers.join(", ")} ${fmtEurAmount(cash.parked)}` : "";
    parts.push(`Available cash ${fmtEurAmount(cash.value)} (free cash ${fmtEurAmount(cash.freeCash)}${parked}).`);
  }
  return parts.join(" ");
}

function settingsNoticeHtml(errors, outputs) {
  const hits = Object.values(errors ?? {}).filter((e) => e.outputs.some((o) => outputs.includes(o)));
  if (!hits.length) return "";
  return `<div class="banner banner-warn settings-notice">${hits.map((e) => `<p>${esc(e.message)}</p>`).join("")}</div>`;
}
function reasonedStat(label, text, signCls, reason) {
  if (text != null) return summaryStat(label, esc(text), signCls);
  const tip = ` title="${esc(reason ?? "undeterminable")}" tabindex="0"`;
  return `<span class="stat"><span class="k">${esc(label)}</span><span class="v na"${tip}>undeterminable</span></span>`;
}

function fmtSignedPct(n) {
  const body = n.toFixed(2);
  return n > 0 ? `+${body}%` : `${body}%`;
}

export function renderXirrStat(accountXirr, { subset = false } = {}) {
  const suffix = subset ? " (account)" : "";
  const acct = accountXirr;
  // Rounded before signing so a value inside ±0.005 reads as an unsigned, unstyled zero.
  const rate = Number.isFinite(acct?.xirr) ? Number(acct.xirr.toFixed(2)) + 0 : null;
  return reasonedStat(
    `XIRR${suffix}`,
    rate != null ? fmtSignedPct(rate) : null,
    signClass(rate),
    acct?.reason ?? "XIRR not computed",
  );
}

/** Cash-parking value and P/L; whole-account, since parked cash belongs to no category. */
export function renderParkingStats(parking) {
  if (!parking || !parking.tickers.length) return "";
  const label = parking.tickers.join(", ");
  const value = parking.value != null ? fmtEurAmount(parking.value) : null;
  const pnl = parking.pnl != null ? fmtEurAmount(parking.pnl, { signed: true }) : null;
  return [
    value != null ? summaryStat(`${label} value`, value) : reasonedStat(`${label} value`, null, "", parking.reason),
    pnl != null ? summaryStat(`${label} P/L`, pnl, signClass(parking.pnl)) : reasonedStat(`${label} P/L`, null, "", parking.reason),
  ].join("\n        ");
}

export function createRenderer(root) {
  const tabSort = structuredClone(DEFAULT_TAB_SORT);
  let activeTab = "lots";
  const expandedLadders = new Set();
  let lastState = null;

  const els = {
    summary: root.querySelector("#report-summary"),
    recon: root.querySelector("#recon-notice"),
    empty: root.querySelector("#empty-state"),
    dashboard: root.querySelector("#dashboard"),
    tabs: root.querySelector("#tab-bar"),
    panels: root.querySelector("#tab-panels"),
    categoryFilters: root.querySelector("#category-filters"),
    reportFresh: root.querySelector("#fresh-report"),
    dataFresh: root.querySelector("#fresh-data"),
    importFresh: root.querySelector("#fresh-import"),
    storageNotice: root.querySelector("#storage-notice"),
    dataNotice: root.querySelector("#data-notice"),
  };

  function setFreshness(reportLabel, dataLabel, importLabel) {
    if (els.reportFresh) {
      els.reportFresh.textContent = stripFreshPrefix(reportLabel, "Report:");
    }
    if (els.dataFresh) {
      els.dataFresh.textContent = stripFreshPrefix(dataLabel, "Data check:");
    }
    if (els.importFresh) {
      els.importFresh.textContent = stripFreshPrefix(importLabel, "Import:");
    }
  }

  function renderCategoryFilters(categories, filterSet, onChange) {
    if (!els.categoryFilters) return;
    els.categoryFilters.innerHTML = "";
    const title = document.createElement("span");
    title.className = "filter-title";
    title.textContent = "Categories";
    els.categoryFilters.append(title);
    for (const cat of categories) {
      const label = document.createElement("label");
      label.className = "filter-pill check";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = filterSet.has(cat);
      cb.addEventListener("change", () => {
        if (cb.checked) filterSet.add(cat);
        else filterSet.delete(cat);
        onChange();
      });
      label.append(cb, document.createTextNode(` ${cat}`));
      els.categoryFilters.append(label);
    }
    const hidden = categories.filter((c) => !filterSet.has(c));
    if (hidden.length) {
      const status = document.createElement("div");
      status.className = "filter-status";
      const text = document.createElement("span");
      text.textContent = `Hidden: ${hidden.join(", ")}`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = "Show all";
      btn.addEventListener("click", () => {
        for (const c of categories) filterSet.add(c);
        onChange();
      });
      status.append(text, " ", btn);
      els.categoryFilters.append(status);
    }
  }

  const TEXT_ASC = new Set([
    "ticker",
    "name",
    "category",
    "basisLabel",
    "status",
    "openDate",
    "signalDate",
    "closeDate",
    "nextRung",
    "cashShort",
  ]);

  function onHeaderSort(tabId, column, refresh) {
    const s = tabSort[tabId];
    if (s.column === column) s.dir = s.dir === "asc" ? "desc" : "asc";
    else {
      s.column = column;
      s.dir = TEXT_ASC.has(column) ? "asc" : "desc";
    }
    refresh();
  }

  const NUM_COLS = new Set([
    "tradeCount",
    "winRate",
    "velocityMedian",
    "score",
    "rating",
    "totalProfit",
    "openLegCount",
    "openDrawdownPct",
    "entry",
    "close",
    "unrealizedPnl",
    "amount",
    "units",
  ]);

  function appendSortableHead(table, headers, tabId, refresh) {
    const thead = document.createElement("thead");
    const tr = document.createElement("tr");
    const s = tabSort[tabId];
    for (const [key, label] of headers) {
      const th = document.createElement("th");
      th.className = "sortable";
      if (NUM_COLS.has(key)) th.classList.add("num");
      if (s.column === key) th.classList.add("sorted", s.dir);
      const labelSpan = document.createElement("span");
      labelSpan.className = "th-label";
      labelSpan.textContent = label;
      th.append(labelSpan);
      if (s.column === key) {
        const ind = document.createElement("span");
        ind.className = "sort-ind";
        ind.setAttribute("aria-hidden", "true");
        ind.textContent = s.dir === "asc" ? "↑" : "↓";
        th.append(ind);
      }
      th.addEventListener("click", () => onHeaderSort(tabId, key, refresh));
      tr.append(th);
    }
    thead.append(tr);
    table.append(thead);
  }

  function wrapTable(table) {
    const wrap = document.createElement("div");
    wrap.className = "table-scroll";
    wrap.append(table);
    return wrap;
  }

  function renderSummary(parsed, rankings, filterSet, categories, accountXirr, parking) {
    const m = parsed.metadata;
    const scoped = computeScopedSummary(parsed, rankings, filterSet, categories);
    const equityLabel = scoped.subset ? "Equity (account)" : "Equity";
    const equityValue =
      scoped.equity != null
        ? fmtEurAmount(scoped.equity)
        : scoped.equityUndeterminable
          ? "undeterminable"
          : "—";
    const taxesCls = scoped.taxes != null && scoped.taxes !== 0 ? "neg" : "";
    els.summary.innerHTML = `
      <div class="stat-strip">
        ${summaryStat("Realized", fmtEurAmount(scoped.realized, { signed: true }), signClass(scoped.realized))}
        ${summaryStat("Open", fmtEurAmount(scoped.openPnl, { signed: true }), signClass(scoped.openPnl))}
        ${summaryStat("Taxes", fmtEurAmount(scoped.taxes), taxesCls)}
        ${summaryStat("Closed", String(scoped.closedCount), "")}
        ${summaryStat("Legs", String(scoped.openLegCount), "")}
        ${summaryStat(equityLabel, equityValue, signClass(scoped.equity))}
        ${renderXirrStat(accountXirr, { subset: scoped.subset })}
        ${renderParkingStats(parking)}
      </div>
      ${
        scoped.subset
          ? '<div class="banner banner-info summary-subset-note">Totals reflect selected categories only. Equity is the whole-account figure from the report.</div>'
          : ""
      }`;
    if (!scoped.subset && m.reconciliation && els.recon) {
      els.recon.classList.remove("hidden");
      els.recon.classList.add("banner", "banner-warn");
      els.recon.textContent = `Reconciliation: parsed ${fmtEur(m.reconciliation.parsed)} vs stated ${fmtEur(m.reconciliation.stated)} (Δ ${fmtEur(m.reconciliation.diff)}, ${m.reconciliation.tradeCount} trades).`;
    } else if (els.recon) {
      els.recon.classList.add("hidden");
      els.recon.classList.remove("banner", "banner-warn");
    }
  }

  function renderRankingTable(rows, refresh) {
    const table = document.createElement("table");
    table.className = "data-table";
    const headers = [
      ["ticker", "Ticker"],
      ["category", "Category"],
      ["tradeCount", "Trades"],
      ["winRate", "Win rate"],
      ["velocityMedian", "Velocity"],
      ["score", "Score"],
      ["rating", "Stars"],
      ["signal", "Signal"],
      ["totalProfit", "Total P/L"],
      ["basisLabel", "Basis"],
    ];
    appendSortableHead(table, headers, "ranking", refresh);
    const tbody = document.createElement("tbody");
    for (const row of rows) {
      const trb = document.createElement("tr");
      const plCls = signClass(row.totalProfit);
      trb.innerHTML = `
        <td><span class="ticker-code">${esc(row.ticker)}</span></td>
        <td>${esc(row.category)}</td>
        <td class="num">${row.tradeCount}</td>
        <td class="num">${fmtPct(row.winRate * 100)}</td>
        <td class="num">${fmtVelocity(row.velocityMedian)}</td>
        <td class="num">${row.score != null ? row.score.toFixed(3) : "n/a"}</td>
        <td class="num">${starsCell(row.rating, row.ratingReason)}</td>
        <td>${signalCell(row.signal, row.signalReason)}</td>
        <td class="num ${plCls}">${fmtEurAmount(row.totalProfit, { signed: true })}</td>
        <td>${basisPill(row.basisLabel)}</td>`;
      tbody.append(trb);
    }
    table.append(tbody);
    return wrapTable(table);
  }

  function noticeEl(html) {
    const holder = document.createElement("div");
    holder.innerHTML = html;
    return holder;
  }

  function sectionPanel() {
    const wrap = document.createElement("div");
    wrap.className = "section-panel";
    return wrap;
  }

  function emptyMessage(text) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = text;
    return empty;
  }

  function renderNoHistoryPanel(rows, refresh) {
    const wrap = sectionPanel();
    const note = document.createElement("p");
    note.className = "section-note callout-muted";
    note.textContent =
      "Instruments with open positions but no closed trades in this report. Ranking statistics need at least one closed trade; their lots are on the Open lots tab.";
    wrap.append(note);
    if (!rows.length) {
      wrap.append(emptyMessage("None."));
      return wrap;
    }
    const table = document.createElement("table");
    table.className = "data-table";
    const headers = [
      ["name", "Instrument"],
      ["ticker", "Ticker"],
      ["category", "Category"],
      ["openLegCount", "Open legs"],
      ["openDrawdownPct", "Open DD"],
    ];
    appendSortableHead(table, headers, "nohist", refresh);
    const tbody = document.createElement("tbody");
    for (const row of rows) {
      const dd = row.openDrawdownPct;
      const ddCls = dd != null ? signClass(dd) : "";
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${esc(row.name || "—")}</td>
        <td><span class="ticker-code">${esc(row.ticker)}</span></td>
        <td>${esc(row.category || "—")}</td>
        <td class="num">${row.openLegCount}</td>
        <td class="num ${ddCls}">${dd != null ? fmtPct(dd) : "—"}</td>`;
      tbody.append(tr);
    }
    table.append(tbody);
    wrap.append(wrapTable(table));
    return wrap;
  }

  function renderRowsTable(rows, headers, tabId, rowHtml, refresh, className) {
    const table = document.createElement("table");
    table.className = `data-table ${className}`;
    appendSortableHead(table, headers, tabId, refresh);
    const tbody = document.createElement("tbody");
    for (const row of rows) {
      const tr = document.createElement("tr");
      tr.innerHTML = rowHtml(row);
      tbody.append(tr);
    }
    table.append(tbody);
    return wrapTable(table);
  }

  function renderLotsPanel(rows, errors, refresh) {
    const wrap = sectionPanel();
    const notice = settingsNoticeHtml(errors, LOT_OUTPUTS);
    if (notice) wrap.append(noticeEl(notice));
    if (!rows.length) {
      wrap.append(emptyMessage("No open positions."));
      return wrap;
    }
    const s = tabSort.lots;
    const sorted = sortRows(rows, s.column, s.dir, { keyed: true });
    const table = document.createElement("table");
    table.className = "data-table lot-table";
    appendSortableHead(table, LOT_COLUMNS, "lots", refresh);
    const tbody = document.createElement("tbody");
    for (const row of sorted) {
      const expanded = !row._short && row.lotCount > 1 && expandedLadders.has(row.instrument);
      const tr = document.createElement("tr");
      tr.innerHTML = lotRowHtml(row, { expanded });
      tbody.append(tr);
      if (!expanded) continue;
      for (const lot of row.lots) {
        const child = document.createElement("tr");
        child.className = "rung-row";
        child.innerHTML = lotRowHtml({ ...lot, _rung: true });
        tbody.append(child);
      }
    }
    tbody.addEventListener("click", (ev) => {
      const btn = ev.target.closest?.(".ladder-toggle");
      if (!btn) return;
      const key = btn.dataset.instrument;
      if (expandedLadders.has(key)) expandedLadders.delete(key);
      else expandedLadders.add(key);
      refresh();
      for (const b of els.panels.querySelectorAll?.(".ladder-toggle") ?? []) if (b.dataset.instrument === key) b.focus();
    });
    table.append(tbody);
    wrap.append(wrapTable(table));
    return wrap;
  }

  function renderBuyPanel(rows, state, refresh) {
    const wrap = sectionPanel();
    if (!state.view.dataChecked) {
      wrap.append(emptyMessage("The strategy data has not been checked yet."));
      return wrap;
    }
    const note = document.createElement("p");
    note.className = "section-note callout-muted buy-basis";
    note.textContent = buyBasisNote(state.view, state.settings, accountEquity(state.parsed.metadata));
    wrap.append(note);
    const notice = settingsNoticeHtml(state.view.errors, BUY_OUTPUTS);
    if (notice) wrap.append(noticeEl(notice));
    if (!rows.length) {
      wrap.append(emptyMessage("No buy signals in the freshness window."));
      return wrap;
    }
    const s = tabSort.buy;
    const sorted = sortRows(rows, s.column, s.dir, { keyed: true });
    wrap.append(renderRowsTable(sorted, BUY_COLUMNS, "buy", buyRowHtml, refresh, "buy-table"));
    return wrap;
  }

  function render(state) {
    lastState = state;
    const { parsed, rankings, view, filterSet, categories } = state;
    const refresh = () => render(state);

    // Strategy data fetched before any import must not produce a buy row.
    if (!parsed) {
      els.empty?.classList.remove("hidden");
      els.dashboard?.classList.add("hidden");
      return;
    }
    els.empty?.classList.add("hidden");
    els.dashboard?.classList.remove("hidden");

    renderCategoryFilters(categories, filterSet, state.onFilterChange);
    renderSummary(parsed, rankings, filterSet, categories, state.accountXirr, parkingSummary(view.parkingLegs));

    const allowed = (cat) => categoryAllowed(cat, filterSet, categories);
    const rankRows = rankings.ranking.filter((r) => allowed(r.category));
    const lotRows = [
      ...view.ladders.filter((l) => allowed(l.category)).map(ladderRowModel),
      ...view.shorts.filter((r) => allowed(r.category)).map(shortRowModel),
    ];
    const buyRows = view.buy.rows.filter((r) => allowed(r.category)).map(buyRowModel);
    const noHist = rankings.noHistory.filter((r) => allowed(r.category));

    const counts = {
      lots: lotRows.length,
      ranking: rankRows.length,
      buy: buyRows.length,
      nohist: noHist.length,
    };

    els.tabs.innerHTML = "";
    for (const tab of TABS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.role = "tab";
      btn.id = `tab-${tab.id}`;
      btn.setAttribute("aria-controls", `panel-${tab.id}`);
      const selected = tab.id === activeTab;
      btn.setAttribute("aria-selected", selected ? "true" : "false");
      btn.tabIndex = selected ? 0 : -1;
      btn.className = selected ? "tab active" : "tab";
      btn.dataset.tab = tab.id;
      const labelSpan = document.createElement("span");
      labelSpan.className = "tab-label";
      labelSpan.textContent = tab.label;
      const countSpan = document.createElement("span");
      countSpan.className = "tab-count";
      countSpan.textContent = String(counts[tab.id]);
      btn.append(labelSpan, countSpan);
      btn.addEventListener("click", () => {
        activeTab = tab.id;
        render(state);
      });
      els.tabs.append(btn);
    }

    els.panels.innerHTML = "";
    const panel = document.createElement("div");
    panel.className = "tab-panel";
    panel.role = "tabpanel";
    panel.id = `panel-${activeTab}`;
    panel.setAttribute("aria-labelledby", `tab-${activeTab}`);

    if (activeTab === "ranking") {
      const s = tabSort.ranking;
      panel.append(renderRankingTable(sortRows(rankRows, s.column, s.dir), refresh));
    } else if (activeTab === "lots") {
      panel.append(renderLotsPanel(lotRows, view.errors, refresh));
    } else if (activeTab === "buy") {
      panel.append(renderBuyPanel(buyRows, state, refresh));
    } else {
      const s = tabSort.nohist;
      panel.append(renderNoHistoryPanel(sortRows(noHist, s.column, s.dir), refresh));
    }
    els.panels.append(panel);
  }

  root.addEventListener("keydown", (ev) => {
    if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
    const target = ev.target;
    if (
      target?.closest?.("#tab-bar") == null &&
      target?.closest?.("#tab-panels") == null
    ) {
      return;
    }
    const idx = TABS.findIndex((t) => t.id === activeTab);
    if (idx < 0) return;
    const next =
      ev.key === "ArrowRight"
        ? (idx + 1) % TABS.length
        : (idx - 1 + TABS.length) % TABS.length;
    activeTab = TABS[next].id;
    ev.preventDefault();
    if (lastState) render(lastState);
  });

  function hideNotice(el) {
    el.classList.add("hidden");
    el.replaceChildren();
    el.classList.remove("notice-with-actions");
  }

  return {
    render,
    setFreshness,
    showStorageNotice(msg) {
      if (!els.storageNotice) return;
      els.storageNotice.textContent = msg;
      els.storageNotice.classList.remove("hidden");
    },
    showError(msg) {
      const el = root.querySelector("#import-error");
      if (el) {
        el.textContent = msg;
        el.classList.remove("hidden");
      }
    },
    showDataFailure(message, { onRetry } = {}) {
      const el = els.dataNotice;
      if (!el) return;
      el.replaceChildren();
      el.classList.remove("hidden");
      el.classList.add("notice-with-actions");
      const text = document.createElement("span");
      text.textContent = message;
      el.append(text);
      const actions = document.createElement("span");
      actions.className = "notice-actions";
      if (onRetry) {
        const retry = document.createElement("button");
        retry.type = "button";
        retry.textContent = "Retry";
        retry.addEventListener("click", onRetry);
        actions.append(retry);
      }
      const dismiss = document.createElement("button");
      dismiss.type = "button";
      dismiss.textContent = "Dismiss";
      dismiss.addEventListener("click", () => hideNotice(el));
      actions.append(dismiss);
      el.append(actions);
    },
    clearDataFailure() {
      if (els.dataNotice) hideNotice(els.dataNotice);
    },
    clearError() {
      const el = root.querySelector("#import-error");
      if (!el) return;
      el.classList.add("hidden");
      el.replaceChildren();
    },
  };
}
