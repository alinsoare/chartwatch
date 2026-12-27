import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import * as render from "../../web/reports/render.js";
import { computeRankings } from "../../web/reports/rank.js";
import { defaultSettings, validateLotSettings } from "../../web/reports/settings.js";
import { buildLotView, computeScopedSummary } from "../../web/reports/summary.js";

let failures = 0;

function fail(msg) {
  failures += 1;
  console.error(`FAIL ${msg}`);
}

function ok(msg) {
  console.log(`ok ${msg}`);
}

const check = (label, cond, detail = "") => {
  if (!cond) fail(`${label}${detail ? `: ${detail}` : ""}`);
  else ok(label);
};

// --- minimal DOM -------------------------------------------------------------------

const escText = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

class TextNode {
  constructor(text) {
    this.text = String(text);
  }
  get outerHTML() {
    return escText(this.text);
  }
  get textContent() {
    return this.text;
  }
}

class RawNode {
  constructor(html) {
    this.html = html;
  }
  get outerHTML() {
    return this.html;
  }
  get textContent() {
    return this.html.replace(/<[^>]*>/g, "");
  }
}

class El {
  constructor(tag) {
    this.tag = tag;
    this.attrs = {};
    this.children = [];
    this.listeners = {};
    this.classes = new Set();
    this.dataset = {};
    this.id = "";
    this.checked = false;
    this.parent = null;
    this.classList = {
      add: (...c) => c.forEach((x) => this.classes.add(x)),
      remove: (...c) => c.forEach((x) => this.classes.delete(x)),
      contains: (c) => this.classes.has(c),
    };
  }
  set className(v) {
    this.classes = new Set(String(v).split(/\s+/).filter(Boolean));
  }
  get className() {
    return [...this.classes].join(" ");
  }
  set innerHTML(html) {
    this.children = html === "" ? [] : [new RawNode(html)];
  }
  get innerHTML() {
    return this.children.map((c) => c.outerHTML).join("");
  }
  set textContent(t) {
    this.children = t === "" ? [] : [new TextNode(t)];
  }
  get textContent() {
    return this.children.map((c) => c.textContent).join("");
  }
  setAttribute(k, v) {
    this.attrs[k] = String(v);
  }
  append(...nodes) {
    for (const n of nodes) {
      const node = typeof n === "string" ? new TextNode(n) : n;
      if (node instanceof El) node.parent = this;
      this.children.push(node);
    }
  }
  replaceChildren() {
    this.children = [];
  }
  addEventListener(type, fn) {
    (this.listeners[type] ??= []).push(fn);
  }
  fire(type, ev = {}) {
    for (const fn of this.listeners[type] ?? []) fn({ target: this, preventDefault() {}, ...ev });
  }
  closest(sel) {
    for (let n = this; n; n = n.parent) if (sel === `#${n.id}`) return n;
    return null;
  }
  find(pred, out = []) {
    if (pred(this)) out.push(this);
    for (const c of this.children) if (c instanceof El) c.find(pred, out);
    return out;
  }
  get outerHTML() {
    const attrs = { ...this.attrs };
    if (this.id) attrs.id = this.id;
    if (this.classes.size) attrs.class = this.className;
    const a = Object.entries(attrs)
      .map(([k, v]) => ` ${k}="${String(v).replace(/"/g, "&quot;")}"`)
      .join("");
    return `<${this.tag}${a}>${this.innerHTML}</${this.tag}>`;
  }
}

globalThis.document = {
  createElement: (tag) => new El(tag),
  createTextNode: (t) => new TextNode(t),
};

const IDS = [
  "report-summary",
  "recon-notice",
  "empty-state",
  "dashboard",
  "tab-bar",
  "tab-panels",
  "category-filters",
  "fresh-report",
  "fresh-data",
  "fresh-import",
  "storage-notice",
  "data-notice",
  "import-error",
];

function makeRoot() {
  const els = {};
  for (const id of IDS) {
    const e = new El("div");
    e.id = id;
    els[id] = e;
  }
  const root = new El("body");
  root.querySelector = (sel) => els[sel.slice(1)] ?? null;
  els.root = root;
  return els;
}

// --- fixtures ----------------------------------------------------------------------

const epoch = (iso) => Date.parse(`${iso}T00:00:00Z`) / 1000;

const inst = (ticker, over = {}) => ({
  ticker,
  name: `${ticker} Corp`,
  display_name: `${ticker} Corp`,
  enabled: true,
  instrument_type: "REAL",
  asset_class: "ETF",
  quote_currency: "EUR",
  aliases: [],
  ...over,
});

const d1 = (over = {}) => ({
  status: "ok",
  time: epoch("2026-12-24"),
  bars: 900,
  close: 25,
  close_time: epoch("2026-12-24"),
  sell: false,
  recent_buys: [],
  ...over,
});

const artifact = (symbols) => ({
  signal_model_version: 2,
  recent_buy_bars: 20,
  sell_min_bars: 73,
  buy_min_bars: 1505,
  symbols,
});

const leg = (ticker, over = {}) => ({
  ticker,
  name: `${ticker} Corp`,
  category: "ETF",
  direction: "long",
  volume: 10,
  openPrice: 20,
  currentPrice: 20,
  netProfit: 0,
  openAt: new Date("2026-11-01T10:00:00Z"),
  ...over,
});

const report = (openLegs, meta = {}) => ({
  metadata: {
    equity: 20000,
    equityUndeterminable: null,
    freeCash: 250,
    statedRealizedTotal: 0,
    taxesPaid: 0,
    asOf: new Date("2026-12-24T00:00:00Z"),
    ...meta,
  },
  closedTrades: [],
  openLegs,
  cashFlows: [],
  taxEntries: [],
});

const closedTrade = (ticker, category, profit) => ({
  ticker,
  name: `${ticker} Corp`,
  category,
  direction: "long",
  profit,
  profitPct: 1,
  holdSeconds: 86400 * 5,
  openAt: new Date("2026-10-01T00:00:00Z"),
  closeAt: new Date("2026-10-06T00:00:00Z"),
  basisSource: "purchase",
});

function stateFor(parsed, data, { settings = defaultSettings(), filter, onFilterChange = () => {} } = {}) {
  const errors = validateLotSettings(settings, data?.signals?.recent_buy_bars);
  const cats = [...new Set([...parsed.closedTrades, ...parsed.openLegs].map((x) => x.category).filter(Boolean))].sort();
  return {
    parsed,
    rankings: computeRankings(parsed, settings),
    view: buildLotView(parsed, data, settings, errors),
    settings,
    accountXirr: null,
    filterSet: filter ?? new Set(cats),
    categories: cats,
    onFilterChange,
  };
}

function mount(state, { tab } = {}) {
  const els = makeRoot();
  const ui = render.createRenderer(els.root);
  ui.render(state);
  const press = (id) => els["tab-bar"].find((e) => e.id === id)[0].fire("click");
  if (tab) press(`tab-${tab}`);
  return {
    els,
    ui,
    press,
    panel: () => els["tab-panels"].innerHTML,
    summary: () => els["report-summary"].innerHTML,
    tabs: () => els["tab-bar"].children.map((b) => b.children.map((c) => c.textContent)),
  };
}

const rowsOf = (html) => html.split("<tr>").length - 1 - (html.includes("<thead>") ? 1 : 0);

// --- exports -------------------------------------------------------------------------

for (const name of ["sortRows", "createRenderer", "deriveCategories", "renderXirrStat", "lotRowHtml", "buyRowHtml"]) {
  if (typeof render[name] !== "function") fail(`${name} is not exported as a function`);
}
for (const gone of ["flagChips", "formatTpLine", "renderExitCallout", "ladderSortMeta", "renderRecommendationCallout"]) {
  check(`ladder export ${gone} is gone`, !(gone in render));
}

// --- account XIRR and cash parking stats ----------------------------------------------

{
  const { renderXirrStat, renderParkingStats } = render;
  const html = renderXirrStat({ xirr: 5, reason: null }, { subset: false });
  check("XIRR +5.00% positive", /XIRR<\/span><span class="v pos">\+5\.00%/.test(html), html);
  const zero = renderXirrStat({ xirr: 0, reason: null }, {});
  check("XIRR zero takes no sign or style", zero.includes(">0.00%<") && !zero.includes("pos") && !zero.includes("neg"), zero);
  check("XIRR filtered label", renderXirrStat({ xirr: 5, reason: null }, { subset: true }).includes(">XIRR (account)<"));
  const und = renderXirrStat({ xirr: null, reason: "no deposits in the report" });
  check("XIRR undeterminable with reason on hover", und.includes('title="no deposits in the report"') && und.includes("undeterminable<"), und);

  const park = renderParkingStats({ tickers: ["XEON.DE"], value: 1500.5, pnl: 12, reason: null });
  check("parking: value and P/L labelled with the ticker", park.includes(">XEON.DE value<") && park.includes("1,500.50 EUR") && /XEON\.DE P\/L<\/span><span class="v pos">\+12\.00 EUR/.test(park), park);
  check("parking: nothing without parking legs", renderParkingStats({ tickers: [], value: 0, pnl: 0, reason: null }) === "");
  const noValue = renderParkingStats({ tickers: ["XEON.DE"], value: null, pnl: null, reason: "XEON.DE has no value or price" });
  check("parking: undeterminable with reason", noValue.includes('title="XEON.DE has no value or price"'), noValue);
}

// --- sorting: empty values last ------------------------------------------------------

{
  const { sortRows } = render;
  const order = (rows, col, dir, opts) => sortRows(rows, col, dir, opts).map((r) => r.ticker).join(",");
  const rated = [
    { ticker: "R3", rating: 3 },
    { ticker: "RN", rating: null },
    { ticker: "R5", rating: 5 },
  ];
  check("rating desc -> empty last", order(rated, "rating", "desc") === "R5,R3,RN");
  check("rating asc -> empty last", order(rated, "rating", "asc") === "R3,R5,RN");

  const drawdown = [
    { ticker: "X", openDrawdownPct: "n/a" },
    { ticker: "Y" },
    { ticker: "V", openDrawdownPct: -4.2 },
    { ticker: "Z", openDrawdownPct: "" },
  ];
  check("mixed empties desc keep input order", order(drawdown, "openDrawdownPct", "desc") === "V,X,Y,Z");
  check("mixed empties asc keep input order", order(drawdown, "openDrawdownPct", "asc") === "V,X,Y,Z");

  const signals = [
    { ticker: "G", signal: "green" },
    { ticker: "N", signal: null },
    { ticker: "R", signal: "red" },
  ];
  check("signal desc -> empty last", order(signals, "signal", "desc") === "G,R,N");
  check("signal asc -> empty last", order(signals, "signal", "asc") === "R,G,N");

  const buyRows = [
    render.buyRowModel({ ticker: "A", name: "A", amount: 500, insufficient: false, rungIndex: 0 }),
    render.buyRowModel({ ticker: "H", name: "H", insufficient: true, amount: null }),
    render.buyRowModel({ ticker: "B", name: "B", amount: 812.5, insufficient: false, rungIndex: 1 }),
  ];
  check("buy amount desc -> insufficient row last", order(buyRows, "amount", "desc", { keyed: true }) === "B,A,H");
  check("buy amount asc -> insufficient row last", order(buyRows, "amount", "asc", { keyed: true }) === "A,B,H");

  const lotRows = [
    render.ladderRowModel({ ticker: "K", name: "K", status: "KEEP", lotCount: 1, avgEntry: 1 }),
    render.ladderRowModel({ ticker: "S", name: "S", status: "SELL", lotCount: 2, avgEntry: 2 }),
    render.ladderRowModel({ ticker: "N", name: "N", status: "NO DATA", lotCount: 3, avgEntry: 3 }),
  ];
  check("status sorts by its text asc", order(lotRows, "status", "asc", { keyed: true }) === "K,N,S");
  check("status sorts by its text desc", order(lotRows, "status", "desc", { keyed: true }) === "S,N,K");
  const withShort = [...lotRows, render.shortRowModel({ ticker: "SH", name: "SH", avgOpenPrice: null, unrealizedPnl: 1 })];
  check("short row without entry sorts last both ways", order(withShort, "entry", "desc", { keyed: true }).endsWith("SH") && order(withShort, "entry", "asc", { keyed: true }).endsWith("SH"));
}

// --- tabs, counts, default -----------------------------------------------------------

const baseCatalog = { symbols: [inst("AAA.DE"), inst("BBB.DE")] };
const baseData = (symbols, extra = {}) => ({
  catalog: baseCatalog,
  signals: artifact(symbols),
  fetchedAt: "2026-12-24T08:00:00Z",
  ...extra,
});

{
  const parsed = report([leg("AAA.DE"), leg("BBB.DE", { category: "STOCK" })]);
  const data = baseData({ "AAA.DE": { d1: d1() }, "BBB.DE": { d1: d1() } });
  const m = mount(stateFor(parsed, data), { tab: "ranking" });
  const m2 = mount(stateFor(parsed, data));
  const labels = m2.tabs().map((t) => t[0]);
  check(
    "tab order and default",
    labels.join("|") === "Open lots|Instrument ranking|Buy signals today|No closed trade history",
    labels.join("|"),
  );
  const selected = m2.els["tab-bar"].children.filter((b) => b.attrs["aria-selected"] === "true");
  check("exactly one tab selected: Open lots", selected.length === 1 && selected[0].id === "tab-lots");
  check("section is the selected tab's panel", m2.els["tab-panels"].children[0].attrs["aria-labelledby"] === "tab-lots" && m2.els["tab-panels"].children[0].id === "panel-lots");
  check("tab count is its own element", m2.els["tab-bar"].children[0].children[1].className === "tab-count");
  check("lots tab counts both lots", m2.tabs()[0][1] === "2", JSON.stringify(m2.tabs()));
  void m;

  const fresh = mount(stateFor(parsed, data));
  check("a fresh load selects Open lots", fresh.els["tab-bar"].children[0].attrs["aria-selected"] === "true");

  m2.press("tab-buy");
  const sel2 = m2.els["tab-bar"].children.filter((b) => b.attrs["aria-selected"] === "true");
  check("switching tabs keeps exactly one selected", sel2.length === 1 && sel2[0].id === "tab-buy" && m2.els["tab-panels"].children[0].id === "panel-buy");

  const tabEv = { key: "ArrowRight", target: m2.els["tab-bar"] };
  m2.els.root.fire("keydown", tabEv);
  check("ArrowRight moves to the next tab", m2.els["tab-panels"].children[0].id === "panel-nohist");
  m2.els.root.fire("keydown", { key: "ArrowLeft", target: m2.els["tab-bar"] });
  check("ArrowLeft moves back", m2.els["tab-panels"].children[0].id === "panel-buy");
}

// --- ladders --------------------------------------------------------------------------

{
  const catalog = { symbols: [inst("LAD.DE")] };
  const data = { catalog, signals: artifact({ "LAD.DE": { d1: d1({ sell: true, close: 110 }) } }), fetchedAt: "x" };
  const parsed = report([
    leg("LAD.DE", { volume: 10, openPrice: 100, netProfit: 100, openAt: "2026-10-01T09:00:00Z" }),
    leg("LAD.DE", { volume: 2, openPrice: 120, netProfit: -20, openAt: "2026-11-01T09:00:00Z" }),
  ]);
  const m = mount(stateFor(parsed, data));
  const collapsed = m.panel();
  check("two lots on one instrument render as one ladder row", rowsOf(collapsed) === 1, collapsed);
  check("ladder row shows lot count, date span and avg entry", collapsed.includes("2 lots") && collapsed.includes("2026-10-01 – 2026-11-01") && collapsed.includes("103.3333"), collapsed);
  check("ladder in profit overall is SELL with the summed net", collapsed.includes(">SELL<") && collapsed.includes("74.00 EUR") && !collapsed.includes("HOLD"), collapsed);
  check("ladder row shows the invested amount", collapsed.includes("1,240.00 EUR"), collapsed);
  const tbody = m.els["tab-panels"].find((e) => e.tag === "tbody")[0];
  tbody.fire("click", { target: { closest: () => ({ dataset: { instrument: "LAD.DE" } }) } });
  const expanded = m.panel();
  check("expanding lists each rung beneath the ladder", (expanded.match(/class="rung-row"/g) ?? []).length === 2 && />R1</.test(expanded) && />R2</.test(expanded), expanded);
  check("rung rows show each lot's invested amount", expanded.includes("1,000.00 EUR") && expanded.includes("240.00 EUR"), expanded);
  check("rung rows carry no status badge", (expanded.match(/badge-sell/g) ?? []).length === 1, expanded);
}

{
  const catalog = { symbols: [inst("TGT.DE")] };
  const data = { catalog, signals: artifact({ "TGT.DE": { d1: d1({ sell: true, close: 103 }) } }), fetchedAt: "x" };
  const parsed = report([leg("TGT.DE", { volume: 10, openPrice: 100, openAt: "2026-09-15T09:00:00Z" })]);
  const html = mount(stateFor(parsed, data)).panel();
  check("net profit under the time target renders HOLD (below target) with net and target", html.includes("HOLD (below target)") && html.includes("28.20 EUR / 30.00 EUR") && !html.includes(">SELL<"), html);
}

// --- lot rows ------------------------------------------------------------------------

{
  const catalog = { symbols: [inst("SEL.DE"), inst("KEP.DE"), inst("NOD.DE"), inst("ASM.DE")] };
  const symbols = {
    "SEL.DE": { d1: d1({ sell: true, close: 30 }) },
    "KEP.DE": { d1: d1({ sell: false }) },
    "NOD.DE": { d1: d1({ bars: 40, sell: null, close: null }) },
    "ASM.DE": { d1: d1({ sell: false }) },
  };
  const parsed = report([
    leg("SEL.DE", { netProfit: 100, openPrice: 20, currentPrice: 30 }),
    leg("KEP.DE", { netProfit: 5 }),
    leg("NOD.DE", { netProfit: -2 }),
    leg("ASM.DE", { direction: undefined, name: "<b>X</b> & Y" }),
  ]);
  const data = { catalog, signals: artifact(symbols), fetchedAt: "x" };
  const html = mount(stateFor(parsed, data)).panel();
  const rowFor = (needle) => html.split("<tr>").find((r) => r.includes(needle)) ?? "";

  const sell = rowFor("SEL.DE");
  check("SELL lot shows a SELL badge and its projected net", sell.includes(">SELL<") && sell.includes("94.00 EUR"), sell);
  check("SELL lot shows no other status badge", !/KEEP|NO DATA|HOLD/.test(sell), sell);
  const nodata = rowFor("NOD.DE");
  check("NO DATA lot shows its reason", nodata.includes(">NO DATA<") && nodata.includes("insufficient history (40 / 73)"), nodata);
  check("NO DATA lot shows no SELL badge", !nodata.includes("badge-sell"), nodata);
  check("NO DATA reason is on hover", nodata.includes('title="insufficient history (40 / 73)"'), nodata);
  check("KEEP lot shows a KEEP badge", rowFor("KEP.DE").includes(">KEEP<"));
  check("markup-like name stays literal", html.includes("&lt;b&gt;X&lt;/b&gt; &amp; Y") && !html.includes("<b>"), html);
  check("assumed direction is noted in the lot row", rowFor("ASM.DE").includes("direction not reported, assumed long"));
  check("other lots carry no assumed-direction note", !rowFor("KEP.DE").includes("assumed long"));
  check("lot row shows rung, entry and close with its date", /R1/.test(sell) && sell.includes("20.0000") && sell.includes("30.0000") && sell.includes("2026-12-24"), sell);
  check("lot P/L is signed", sell.includes("+100.00 EUR"), sell);

  const holdData = { catalog, signals: artifact({ ...symbols, "SEL.DE": { d1: d1({ sell: true, close: 15 }) } }), fetchedAt: "x" };
  const hold = mount(stateFor(parsed, holdData)).panel().split("<tr>").find((r) => r.includes("SEL.DE"));
  check("HOLD (at loss) renders its own badge, with no net result", hold.includes("HOLD (at loss)") && !hold.includes(">SELL<") && !hold.includes("EUR</span>"), hold);
}

{
  const catalog = { symbols: [inst("KEP.DE"), inst("NOD.DE")] };
  const data = {
    catalog,
    signals: artifact({ "KEP.DE": { d1: d1() }, "NOD.DE": { d1: d1({ bars: 40, sell: null, close: null }) } }),
    fetchedAt: "x",
  };
  const parsed = report([leg("KEP.DE", { netProfit: 5 }), leg("NOD.DE", { netProfit: -2 })]);
  const m = mount(stateFor(parsed, data));
  check("open P/L counts every lot: +3.00 EUR", m.summary().includes("+3.00 EUR"), m.summary());
}

{
  const catalog = { symbols: [inst("KEP.DE"), inst("XEON.DE", { instrument_type: "REAL" })] };
  const data = {
    catalog,
    signals: artifact({ "KEP.DE": { d1: d1() }, "XEON.DE": { d1: d1() } }),
    fetchedAt: "x",
  };
  const parsed = report([
    leg("KEP.DE", { netProfit: 2 }),
    leg("KEP.DE", { netProfit: 3 }),
    leg("XEON.DE", { netProfit: 12 }),
    leg("SHR.DE", { direction: "short", netProfit: -3, name: "Short Co" }),
  ]);
  const m = mount(stateFor(parsed, data));
  check("summary open P/L includes parking and short legs: +14.00 EUR", m.summary().includes("+14.00 EUR"), m.summary());
  check("summary open-leg count is 4", />Legs<\/span><span class="v">4</.test(m.summary()), m.summary());
  const html = m.panel();
  check("lots tab lists the KEEP lot and the short row", html.includes("KEP.DE") && html.includes("SHR.DE") && html.includes("Short — unsupported"));
  check("lots tab lists no XEON.DE row", !html.includes("XEON.DE"), html);
  check("summary shows XEON.DE value and P/L", m.summary().includes(">XEON.DE value<") && /XEON\.DE P\/L<\/span><span class="v pos">\+12\.00 EUR/.test(m.summary()), m.summary());
  check("merged legs form one lot row", rowsOf(html) === 2, String(rowsOf(html)));
  check("lots tab counts the lot and the short row", m.tabs()[0][1] === "2");
}

{
  const catalog = { symbols: [inst("OLD.DE")] };
  const parsed = report([leg("OLD.DE")]);
  const restored = { catalog, signals: null, fetchedAt: null };
  const m = mount(stateFor(parsed, restored));
  check("signals === null reads strategy data not checked yet despite a cached catalog", m.panel().includes("strategy data not checked yet") && m.panel().includes(">NO DATA<"), m.panel());
  const buy = mount(stateFor(parsed, restored), { tab: "buy" }).panel();
  check("buy tab says the data has not been checked and lists no row", buy.includes("has not been checked yet") && rowsOf(buy) === 0, buy);
  const none = mount(stateFor(parsed, null), { tab: "buy" }).panel();
  check("no artifact ever cached: same message, no row", none.includes("has not been checked yet") && rowsOf(none) === 0, none);
}

// --- buy rows ------------------------------------------------------------------------

{
  const catalog = {
    symbols: [
      inst("AAA.DE"),
      inst("USD.DE", { quote_currency: "USD", name: "Dollar Co", display_name: "Dollar Co" }),
      inst("OLD.DE"),
      inst("HIST.DE"),
    ],
  };
  const buys = (date, ago = 0) => [{ time: epoch(date), bars_ago: ago }];
  const symbols = {
    "AAA.DE": { d1: d1({ close: 25, recent_buys: buys("2026-12-02", 1) }) },
    "USD.DE": { d1: d1({ close: 10, recent_buys: buys("2026-12-02", 1) }) },
    "OLD.DE": { d1: d1({ close: 10, close_time: epoch("2026-12-20"), recent_buys: buys("2026-12-02", 1) }) },
    "HIST.DE": { d1: d1({ status: "insufficient-history", bars: 900, close: null, sell: null, recent_buys: [] }) },
  };
  const data = { catalog, signals: artifact(symbols), fetchedAt: "x" };
  const parsed = report([], { freeCash: 400 });
  const m = mount(stateFor(parsed, data), { tab: "buy" });
  const html = m.panel();
  const rowFor = (needle) => html.split("<tr>").find((r) => r.includes(needle)) ?? "";

  const a = rowFor("AAA.DE");
  check("a signal row renders its sizing", a.includes(">R1<") && a.includes("500.00 EUR") && a.includes(">20.00<") && a.includes("2026-12-02"), a);
  check("no bought mark without a lot", !a.includes("bought"), a);
  check("fresh row carries no stale mark", !a.includes("stale"), a);
  const u = rowFor("USD.DE");
  check("non-EUR row names its quote currency and shows no units", u.includes("quoted in USD") && !u.includes(">20.00<"), u);
  check("cash short flag when the amount exceeds available cash", u.includes("cash short") && a.includes("cash short"), u);
  const o = rowFor("OLD.DE");
  check("a stale row shows its close date and mark", o.includes("2026-12-20") && o.includes("stale"), o);
  const h = rowFor("HIST.DE");
  check("insufficient-history row reads its bars and minimum", h.includes("insufficient history (900 / 1505)") && !h.includes("EUR"), h);
  const note = html.slice(html.indexOf("buy-basis"));
  check("basis note states lot percentage, equity and available cash", /2\.5%/.test(note) && note.includes("20,000.00 EUR") && note.includes("Available cash 400.00 EUR"), note.slice(0, 400));
  check("buy tab count follows its rows", m.tabs()[2][1] === "4", JSON.stringify(m.tabs()));

  const parked = report([leg("XEON.DE", { value: 4750, netProfit: 0 })], { freeCash: 250 });
  const pdata = { ...data, catalog: { symbols: [...catalog.symbols, inst("XEON.DE")] }, signals: artifact({ ...symbols, "XEON.DE": { d1: d1() } }) };
  const pnote = mount(stateFor(parked, pdata), { tab: "buy" }).panel();
  check("basis note names the parking ticker and available cash", pnote.includes("Available cash 5,000.00 EUR") && pnote.includes("XEON.DE 4,750.00 EUR"), pnote.slice(pnote.indexOf("buy-basis"), pnote.indexOf("buy-basis") + 400));

  const boughtParsed = report([leg("AAA.DE", { openAt: new Date("2026-12-02T10:00:00Z") })]);
  const b = mount(stateFor(boughtParsed, data), { tab: "buy" }).panel().split("<tr>").find((r) => r.includes("AAA.DE"));
  check("bought mark from the lot's open date", b.includes("bought") && b.includes(">R2 "), b);
}

{
  const catalog = { symbols: [inst("AAA.DE")] };
  const data = {
    catalog,
    signals: artifact({ "AAA.DE": { d1: d1({ recent_buys: [{ time: epoch("2026-12-02"), bars_ago: 1 }] }) } }),
    fetchedAt: "x",
  };
  const reason = "Open Positions sheet has no open-position-value header";
  const parsed = report([], { equity: null, equityUndeterminable: reason });
  const html = mount(stateFor(parsed, data), { tab: "buy" }).panel();
  const row = html.split("<tr>").find((r) => r.includes("AAA.DE")) ?? "";
  check("undeterminable equity: the note shows the reason", html.includes(reason), html);
  check("undeterminable equity: row keeps date and rung, with no EUR amount", row.includes("2026-12-02") && row.includes(">R1<") && !/EUR|\d\.\d\d/.test(row.replace("2026-12-02", "").replace(/25\.0000/g, "")), row);
  check("undeterminable equity: no amount reads as zero", !/0\.00/.test(row), row);

  const flagged = report([], { equity: 5000, equityUndeterminable: reason });
  const frow = mount(stateFor(flagged, data), { tab: "buy" }).panel().split("<tr>").find((r) => r.includes("AAA.DE")) ?? "";
  check("flagged equity is not used for sizing", !frow.includes("EUR"), frow);
}

// --- settings failures -----------------------------------------------------------------

{
  const catalog = { symbols: [inst("AAA.DE"), inst("KEP.DE")] };
  const data = {
    catalog,
    signals: artifact({
      "AAA.DE": { d1: d1({ recent_buys: [{ time: epoch("2026-12-02"), bars_ago: 1 }] }) },
      "KEP.DE": { d1: d1({ sell: true, close: 30 }) },
    }),
    fetchedAt: "x",
  };
  const parsed = report([leg("KEP.DE", { openPrice: 20 })]);
  const withSettings = (over, tab) => mount(stateFor(parsed, data, { settings: { ...defaultSettings(), ...over } }), { tab });

  for (const bad of [0, 2.5, "3", 21]) {
    const buy = withSettings({ freshnessBars: bad }, "buy").panel();
    check(`freshnessBars ${JSON.stringify(bad)}: no signal rows, key named`, rowsOf(buy) === 0 && buy.includes("freshnessBars"), buy);
  }
  check("freshnessBars refusal leaves Open lots rendering", rowsOf(withSettings({ freshnessBars: 0 }).panel()) === 1);
  check("freshnessBars at the artifact's bound lists rows", rowsOf(withSettings({ freshnessBars: 20 }, "buy").panel()) === 1);

  for (const over of [{ lotEquityPct: "2.5" }, { lotEquityPct: 0 }, { lotEquityPct: 101 }, { rungMultipliers: [1, 2] }]) {
    const buy = withSettings(over, "buy").panel();
    const key = Object.keys(over)[0];
    check(`${key} ${JSON.stringify(over[key])}: no EUR amount, key named`, !/\d EUR/.test(buy.split("<tbody>")[1] ?? "") && buy.includes(key), buy);
  }

  const tax = withSettings({ incomeTaxPct: "6" });
  const taxRow = tax.panel().split("<tr>").find((r) => r.includes("KEP.DE"));
  check("a malformed tax rate turns a sell-condition ladder to NO DATA and names the key", taxRow.includes(">NO DATA<") && taxRow.includes("tax or sell target setting invalid") && !taxRow.includes(">SELL<") && tax.panel().includes("incomeTaxPct"), taxRow);
  check("a malformed tax rate leaves buy amounts", withSettings({ incomeTaxPct: 101 }, "buy").panel().includes("500.00 EUR"));

  const park = withSettings({ cashParkingTickers: [5] });
  check("a malformed parking list: Open lots names it and shows no lot", park.panel().includes("cashParkingTickers") && rowsOf(park.panel()) === 0, park.panel());
  park.press("tab-buy");
  check("a malformed parking list: Buy tab names it and shows no row", park.panel().includes("cashParkingTickers") && rowsOf(park.panel()) === 0, park.panel());
  park.press("tab-ranking");
  check("a malformed parking list: ranking still renders", park.panel().includes("<table") || park.panel().includes("data-table"));
}

// --- no buy row before import ------------------------------------------------------------

{
  const els = makeRoot();
  const ui = render.createRenderer(els.root);
  ui.render({ parsed: null });
  const before = els.root.outerHTML;
  ui.render({
    parsed: null,
    view: { buy: { rows: [{ ticker: "AAA.DE", amount: 500 }] }, lots: [], ladders: [], shorts: [], dataChecked: true },
  });
  check("no report: dashboard hidden, empty state shown", els.dashboard.classes.has("hidden") && !els["empty-state"].classes.has("hidden"));
  check("no report: no buy row and no amount renders", els["tab-panels"].innerHTML === "" && els["tab-bar"].innerHTML === "" && !els.root.outerHTML.includes("500.00"));
  check("no report: repeated render changes nothing", els.root.outerHTML === before);

  const html = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "web", "reports", "index.html"), "utf8");
  check("empty state tells the user to import a report", /Import a broker report/.test(html));
}

// --- no fetch on filter or tab change ------------------------------------------------------

{
  const realFetch = globalThis.fetch;
  let fetches = 0;
  globalThis.fetch = () => {
    fetches += 1;
    return Promise.reject(new Error("unexpected fetch"));
  };
  try {
    const parsed = report([leg("AAA.DE"), leg("BBB.DE", { category: "STOCK" })]);
    const data = baseData({ "AAA.DE": { d1: d1() }, "BBB.DE": { d1: d1() } });
    let changes = 0;
    const state = stateFor(parsed, data, {
      onFilterChange: () => {
        changes += 1;
        m.ui.render(state);
      },
    });
    const m = mount(state);
    for (const id of ["tab-ranking", "tab-buy", "tab-nohist", "tab-lots"]) m.press(id);
    m.els.root.fire("keydown", { key: "ArrowRight", target: m.els["tab-bar"] });
    const box = m.els["category-filters"].find((e) => e.tag === "input")[0];
    box.checked = false;
    box.fire("change");
    const showAll = m.els["category-filters"].find((e) => e.tag === "button")[0];
    showAll.fire("click");
    check("filter and tab changes made no fetch", fetches === 0 && changes === 2, `fetches ${fetches}, changes ${changes}`);
  } finally {
    globalThis.fetch = realFetch;
  }
}

// --- category filter ------------------------------------------------------------------------

{
  const catalog = {
    symbols: [
      inst("ETF.DE"),
      inst("COM.DE", { asset_class: "COMMODITY" }),
      inst("ETC.DE", { asset_class: "ETC" }),
    ],
  };
  const sig = { d1: d1({ recent_buys: [{ time: epoch("2026-12-02"), bars_ago: 1 }] }) };
  const data = { catalog, signals: artifact({ "ETF.DE": sig, "COM.DE": sig, "ETC.DE": sig }), fetchedAt: "x" };
  const parsed = report([leg("ETF.DE"), leg("STK.DE", { category: "STOCK" })]);
  parsed.closedTrades = [closedTrade("ETF.DE", "ETF", 10), closedTrade("STK.DE", "STOCK", 4)];
  const all = mount(stateFor(parsed, data));
  check("all categories ticked: counts include everything", all.tabs().map((t) => t[1]).join() === "2,2,3,0", JSON.stringify(all.tabs()));

  const state = stateFor(parsed, data, { filter: new Set(["STOCK"]) });
  const m = mount(state, { tab: "buy" });
  const buyHtml = m.panel();
  check("unticking ETF hides ETF buy rows but keeps unmapped and absent-category rows", !buyHtml.includes("ETF.DE") && buyHtml.includes("COM.DE") && buyHtml.includes("ETC.DE"), buyHtml);
  check("tab counts follow the filter", m.tabs().map((t) => t[1]).join() === "1,1,2,0", JSON.stringify(m.tabs()));
  m.press("tab-lots");
  check("unticking ETF hides its lots", !m.panel().includes("ETF.DE") && m.panel().includes("STK.DE"));
  m.press("tab-ranking");
  check("unticking ETF hides its ranking rows", !m.panel().includes("ETF.DE") && m.panel().includes("STK.DE"));
  check("the summary excludes the unticked category", m.summary().includes("Equity (account)") && />Closed<\/span><span class="v">1</.test(m.summary()), m.summary());

  const labels = m.els["category-filters"].find((e) => e.tag === "label").map((l) => l.textContent.trim());
  check("a checkbox per category present in the report", labels.join() === "ETF,STOCK", labels.join());
}

// --- summary styles ---------------------------------------------------------------------------

{
  const mk = (realized, open, taxes) => {
    const p = report([leg("AAA.DE", { netProfit: open })], { statedRealizedTotal: realized, taxesPaid: taxes });
    return mount(stateFor(p, baseData({ "AAA.DE": { d1: d1() } }))).summary();
  };
  const gain = mk(100, -50, 7);
  check("gain leads with a plus in the positive style", /Realized<\/span><span class="v pos">\+100\.00 EUR/.test(gain), gain);
  check("loss leads with a minus in the negative style", /Open<\/span><span class="v neg">-50\.00 EUR/.test(gain), gain);
  check("non-zero taxes read as a cost", /Taxes<\/span><span class="v neg">7\.00 EUR/.test(gain), gain);
  const zero = mk(0, 0, 0);
  check("zero takes neither style", /Open<\/span><span class="v">0\.00 EUR/.test(zero) && /Realized<\/span><span class="v">0\.00 EUR/.test(zero) && /Taxes<\/span><span class="v">0\.00 EUR/.test(zero), zero);
  check("thousands separators", mk(12345.5, 0, 0).includes("+12,345.50 EUR"));
}

{
  const parsed = report([leg("AAA.DE", { netProfit: 5 })]);
  const s = computeScopedSummary(parsed, { ranking: [] }, new Set(), []);
  check("scoped summary counts open legs and P/L", s.openLegCount === 1 && s.openPnl === 5);
  const shortLeg = report([leg("S.DE", { direction: "short", netProfit: null, volume: 2, openPrice: 10, currentPrice: 8 })]);
  check("a short leg without a stated P/L gains when the price falls", computeScopedSummary(shortLeg, { ranking: [] }, new Set(), []).openPnl === 4);
}

// --- chips ---------------------------------------------------------------------------------------

{
  const parsed = report([leg("AAA.DE")]);
  const m = mount(stateFor(parsed, baseData({ "AAA.DE": { d1: d1() } })));
  m.ui.setFreshness("Report: as of 2026-10-02", "Data check: checked 2026-12-24T07:00", "Import: report.xlsx yesterday");
  check(
    "three independent indicators",
    m.els["fresh-report"].textContent === "as of 2026-10-02" &&
      m.els["fresh-data"].textContent === "checked 2026-12-24T07:00" &&
      m.els["fresh-import"].textContent === "report.xlsx yesterday",
  );
  m.ui.setFreshness("Report: x", "Data check: not checked", "Import: —");
  check("never checked reads not checked", m.els["fresh-data"].textContent === "not checked");
}

// --- failure notice ----------------------------------------------------------------------------------

{
  const parsed = report([leg("AAA.DE")]);
  const m = mount(stateFor(parsed, baseData({ "AAA.DE": { d1: d1() } })), { tab: "buy" });
  const lotsBefore = m.panel();
  let retries = 0;
  m.ui.showDataFailure("Data check failed: data/ma-slope-signals.json: HTTP 404", { onRetry: () => (retries += 1) });
  const notice = m.els["data-notice"];
  check("notice names the file and status", notice.textContent.includes("data/ma-slope-signals.json") && notice.textContent.includes("HTTP 404"), notice.textContent);
  check("notice is shown with a retry", !notice.classes.has("hidden") && notice.find((e) => e.textContent === "Retry").length === 1);
  check("cached rows stay displayed under the notice", m.panel() === lotsBefore);
  notice.find((e) => e.textContent === "Retry")[0].fire("click");
  check("retry calls the handler", retries === 1);
  notice.find((e) => e.textContent === "Dismiss")[0].fire("click");
  check("dismiss hides the notice and keeps the cached rows", notice.classes.has("hidden") && notice.children.length === 0 && m.panel() === lotsBefore);
  m.ui.showDataFailure("again", {});
  m.ui.clearDataFailure();
  check("a later check clears the notice", notice.classes.has("hidden"));
  m.ui.showError("rejected");
  check("import errors use their own element", m.els["import-error"].textContent === "rejected" && notice.classes.has("hidden"));
}

// --- header has no manual check control -----------------------------------------------------------------

{
  const html = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "web", "reports", "index.html"), "utf8");
  const buttons = [...html.matchAll(/<button[^>]*>([^<]*)</g)].map((m) => m[1]);
  check("the header's only control is the import button", buttons.length === 1 && /Import/.test(buttons[0]), buttons.join("|"));
  check("the chip reads Data check", html.includes('id="fresh-data"') && !/screener/i.test(html));
}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("reports render checks passed");
