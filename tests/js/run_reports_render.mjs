import * as render from "../../web/reports/render.js";

let failures = 0;

function fail(msg) {
  failures += 1;
  console.error(`FAIL ${msg}`);
}

function ok(msg) {
  console.log(`ok ${msg}`);
}

const {
  ladderVolume,
  fmtVolume,
  volumeCellHtml,
  ladderSortMeta,
  sortRows,
  LADDER_COLUMNS,
  entryPct,
  entryPctCellHtml,
} = render;

for (const [name, fn] of Object.entries({
  ladderVolume,
  fmtVolume,
  volumeCellHtml,
  ladderSortMeta,
  sortRows,
  entryPct,
  entryPctCellHtml,
})) {
  if (typeof fn !== "function") fail(`${name} is not exported as a function`);
}

if (typeof ladderVolume === "function" && typeof volumeCellHtml === "function") {
  const legs = (...vols) => vols.map((volume) => ({ volume }));

  const fractional = volumeCellHtml(legs(0.4, 0.21));
  if (!fractional.includes("0.61") || fractional.includes("0.6100000")) {
    fail(`fractional legs: ${fractional}`);
  } else ok("0.4 + 0.21 -> 0.61");

  const whole = volumeCellHtml(legs(500, 200, 200, 80));
  if (!whole.includes("980")) fail(`whole legs: ${whole}`);
  else ok("500+200+200+80 -> 980");

  const grouped = volumeCellHtml(legs(1000));
  if (!grouped.includes("1,000")) fail(`grouped thousands: ${grouped}`);
  else ok("1000 -> 1,000");

  const shortRow = ladderSortMeta({
    ticker: "SHRT.DE",
    direction: "short",
    unsupported: true,
    legs: legs(3, 2),
  });
  if (volumeCellHtml(shortRow.legs) !== "5") {
    fail(`short row cell: ${volumeCellHtml(shortRow.legs)}`);
  } else ok("short unsupported row -> 5");
  if (shortRow._sort?.volume !== 5 || shortRow.volume !== 5) {
    fail(`short row sort volume: ${shortRow._sort?.volume} / ${shortRow.volume}`);
  } else ok("short row numeric _sort.volume");

  const missing = legs(10, null);
  if (ladderVolume(missing) !== null) fail(`missing leg volume: ${ladderVolume(missing)}`);
  const missingCell = volumeCellHtml(missing);
  if (
    !missingCell.includes("n/a") ||
    !missingCell.includes('title="Volume missing for one or more legs"') ||
    /\b10\b/.test(missingCell)
  ) {
    fail(`missing leg cell: ${missingCell}`);
  } else ok("missing leg volume -> n/a with reason");

  if (ladderVolume([{ volume: Number.NaN }]) !== null) fail("NaN volume must be null");
  if (ladderVolume([]) !== null) fail("empty legs must be null");
  else ok("empty legs -> null");
  if (ladderVolume(undefined) !== null) fail("missing legs must be null");
  if (!volumeCellHtml([]).includes("n/a")) fail("empty legs cell must be n/a");
  if (ladderVolume(legs(0.4, 0.21)) === null) fail("fractional sum must be numeric");
}

if (typeof ladderSortMeta === "function" && typeof sortRows === "function") {
  const mk = (ticker, vols) =>
    ladderSortMeta({
      ticker,
      direction: "long",
      legs: vols.map((volume) => ({ volume })),
    });
  const rows = [
    mk("A", [2, 3]),
    mk("B", [980]),
    mk("C", [10, null]),
  ];
  const order = (dir) =>
    sortRows(rows, "volume", dir, { ladderSort: true })
      .map((r) => r.ticker)
      .join(",");
  if (order("desc") !== "B,A,C") fail(`desc order: ${order("desc")}`);
  else ok("volume desc -> 980, 5, n/a");
  if (order("asc") !== "A,B,C") fail(`asc order: ${order("asc")}`);
  else ok("volume asc -> n/a last");
}

if (typeof ladderSortMeta === "function" && typeof sortRows === "function") {
  const tickers = (rows, column, dir, opts) =>
    sortRows(rows, column, dir, opts)
      .map((r) => r.ticker)
      .join(",");
  const check = (label, got, want) => {
    if (got !== want) fail(`${label}: got ${got}, want ${want}`);
    else ok(label);
  };

  const rated = [
    { ticker: "R3", rating: 3 },
    { ticker: "RN", rating: null },
    { ticker: "R5", rating: 5 },
  ];
  check("rating desc -> 5, 3, null", tickers(rated, "rating", "desc"), "R5,R3,RN");
  check("rating asc -> 3, 5, null", tickers(rated, "rating", "asc"), "R3,R5,RN");

  const signals = [
    { ticker: "G", signal: "green" },
    { ticker: "N", signal: null },
    { ticker: "R", signal: "red" },
    { ticker: "A", signal: "amber" },
  ];
  check("signal desc -> green, amber, red, null", tickers(signals, "signal", "desc"), "G,A,R,N");
  check("signal asc -> red, amber, green, null", tickers(signals, "signal", "asc"), "R,A,G,N");

  const invested = [
    ladderSortMeta({ ticker: "U", unsupported: true, legs: [] }),
    ladderSortMeta({ ticker: "L", invested: 100, legs: [] }),
    ladderSortMeta({ ticker: "H", invested: 900, legs: [] }),
  ];
  check(
    "invested desc -> unsupported ladder last",
    tickers(invested, "invested", "desc", { ladderSort: true }),
    "H,L,U",
  );
  check(
    "invested asc -> unsupported ladder last",
    tickers(invested, "invested", "asc", { ladderSort: true }),
    "L,H,U",
  );

  const drawdown = [
    { ticker: "X", openDrawdownPct: "n/a" },
    { ticker: "Y", openDrawdownPct: null },
    { ticker: "V", openDrawdownPct: -4.2 },
    { ticker: "Z", openDrawdownPct: "" },
  ];
  check("mixed empties desc keep input order", tickers(drawdown, "openDrawdownPct", "desc"), "V,X,Y,Z");
  check("mixed empties asc keep input order", tickers(drawdown, "openDrawdownPct", "asc"), "V,X,Y,Z");

  const compliance = [
    ladderSortMeta({ ticker: "OB", flags: ["over-budget"], legs: [] }),
    ladderSortMeta({ ticker: "OK", flags: [], legs: [] }),
  ];
  if (compliance[1]._sort?.flags !== "Compliant") {
    fail(`compliant ladder _sort.flags: ${JSON.stringify(compliance[1]._sort?.flags)}`);
  } else ok("compliant ladder sorts as Compliant");
  check(
    "compliance asc -> compliant first",
    tickers(compliance, "flags", "asc", { ladderSort: true }),
    "OK,OB",
  );
  check(
    "compliance desc -> compliant second",
    tickers(compliance, "flags", "desc", { ladderSort: true }),
    "OB,OK",
  );
}

if (!Array.isArray(LADDER_COLUMNS)) {
  fail("LADDER_COLUMNS is not exported");
} else {
  const keys = LADDER_COLUMNS.map((c) => c[0]);
  const legIdx = keys.indexOf("legCount");
  if (legIdx < 0 || keys[legIdx + 1] !== "volume") {
    fail(`volume must follow legCount: ${keys.join(",")}`);
  } else if (LADDER_COLUMNS[legIdx + 1][1] !== "Volume") {
    fail(`volume header label: ${LADDER_COLUMNS[legIdx + 1][1]}`);
  } else ok("Volume column follows Legs");

  const investedIdx = keys.indexOf("invested");
  if (investedIdx < 0 || keys[investedIdx + 1] !== "entryPct") {
    fail(`entryPct must follow invested: ${keys.join(",")}`);
  } else if (LADDER_COLUMNS[investedIdx + 1][1] !== "Entry %") {
    fail(`entryPct header label: ${LADDER_COLUMNS[investedIdx + 1][1]}`);
  } else ok("Entry % column follows Invested");
}

if (typeof entryPct === "function") {
  if (entryPct(2000, 40000) !== 5) {
    fail(`entryPct(2000, 40000): ${entryPct(2000, 40000)}`);
  } else ok("entryPct(2000, 40000) -> 5%");

  if (entryPct(null, 40000) !== null) fail(`entryPct(null, 40000): ${entryPct(null, 40000)}`);
  else ok("entryPct(null, 40000) -> null");

  if (entryPct(2000, null) !== null) fail(`entryPct(2000, null): ${entryPct(2000, null)}`);
  else ok("entryPct(2000, null) -> null (equity undeterminable)");

  if (entryPct(2000, 0) !== null) fail(`entryPct(2000, 0): ${entryPct(2000, 0)}`);
  else ok("entryPct(2000, 0) -> null (no divide by zero)");
}

if (typeof entryPctCellHtml === "function") {
  const cell = entryPctCellHtml(2000, 40000);
  if (cell !== "5.00%") fail(`entryPctCellHtml(2000, 40000): ${cell}`);
  else ok("entryPctCellHtml(2000, 40000) -> 5.00%");

  if (!entryPctCellHtml(2000, null).includes("n/a")) {
    fail("entryPctCellHtml(2000, null) should render n/a");
  } else ok("entryPctCellHtml(2000, null) -> n/a");
}

if (typeof ladderSortMeta === "function") {
  const withEquity = ladderSortMeta({ ticker: "E", invested: 4000, legs: [] }, 40000);
  if (withEquity.entryPct !== 10 || withEquity._sort?.entryPct !== 10) {
    fail(`ladderSortMeta entryPct with equity: ${withEquity.entryPct} / ${withEquity._sort?.entryPct}`);
  } else ok("ladderSortMeta attaches entryPct from equity");

  const withoutEquity = ladderSortMeta({ ticker: "N", invested: 4000, legs: [] });
  if (withoutEquity.entryPct !== null) {
    fail(`ladderSortMeta entryPct without equity: ${withoutEquity.entryPct}`);
  } else ok("ladderSortMeta.entryPct is null when equity omitted");
}

const check = (label, cond, detail = "") => {
  if (!cond) fail(`${label}${detail ? `: ${detail}` : ""}`);
  else ok(label);
};

for (const name of [
  "renderBenchmarkStats",
  "renderSizingUndeterminableRow",
  "flagChips",
  "formatTpLine",
  "renderExitCallout",
  "visibleTpLevels",
]) {
  if (typeof render[name] !== "function") fail(`${name} is not exported as a function`);
}

if (typeof render.renderBenchmarkStats === "function") {
  const { renderBenchmarkStats } = render;
  const good = {
    account: { xirr: 5, reason: null },
    benchmark: { xirr: 10, value: 11000, reason: null },
    gapEur: -50,
    gapReason: null,
  };
  const html = renderBenchmarkStats(good, { subset: false });
  check("benchmark: XIRR +5.00% positive", /XIRR<\/span><span class="v pos">\+5\.00%/.test(html), html);
  check("benchmark: VWCE.DE XIRR +10.00% positive", /VWCE\.DE XIRR<\/span><span class="v pos">\+10\.00%/.test(html), html);
  check("benchmark: gap -50.00 EUR negative", /vs VWCE\.DE<\/span><span class="v neg">-50\.00 EUR/.test(html), html);
  check("benchmark: no account-wide label when unfiltered", !html.includes("(account)"), html);

  const zero = renderBenchmarkStats(
    { account: { xirr: 0, reason: null }, benchmark: { xirr: 0, value: 1, reason: null }, gapEur: 0, gapReason: null },
    {},
  );
  check("benchmark: zero rate has no sign and no style", zero.includes(">0.00%<") && !zero.includes("pos") && !zero.includes("neg"), zero);

  const tiny = renderBenchmarkStats(
    { account: { xirr: -0.004, reason: null }, benchmark: { xirr: 0.004, value: 1, reason: null }, gapEur: -0.004, gapReason: null },
    {},
  );
  check(
    "benchmark: rate or gap rounding to zero has no sign and no style",
    tiny.split(">0.00%<").length - 1 === 2 && tiny.includes(">0.00 EUR<") && !tiny.includes("-0.00") && !tiny.includes("+0.00") && !tiny.includes("pos") && !tiny.includes("neg"),
    tiny,
  );

  const filtered = renderBenchmarkStats(good, { subset: true });
  for (const label of ["XIRR (account)", "VWCE.DE XIRR (account)", "vs VWCE.DE (account)"]) {
    check(`benchmark: filtered label ${label}`, filtered.includes(`>${label}<`), filtered);
  }

  const und = renderBenchmarkStats({
    account: { xirr: 5, reason: null },
    benchmark: { xirr: null, value: null, reason: "benchmark closes unavailable" },
    gapEur: null,
    gapReason: "benchmark closes unavailable",
  });
  check("benchmark: account XIRR still +5.00%", und.includes("+5.00%"), und);
  check("benchmark: undeterminable shown twice", und.split("undeterminable<").length - 1 === 2, und);
  check("benchmark: reason on hover", und.includes('title="benchmark closes unavailable"'), und);
  check("benchmark: no zero when undeterminable", !und.includes("0.00%") && !und.includes("0.00 EUR"), und);

  const evil = '"><b>X</b>';
  const esc = renderBenchmarkStats({
    account: { xirr: null, reason: evil },
    benchmark: { xirr: null, value: null, reason: evil },
    gapEur: null,
    gapReason: evil,
  });
  check("benchmark: reason escaped", !esc.includes("<b>") && esc.includes("&quot;&gt;&lt;b&gt;X&lt;/b&gt;"), esc);
  check("benchmark: missing benchmark reads undeterminable", renderBenchmarkStats(null).includes("undeterminable"));
}

const r2Levels = [
  { rung: 1, basis: "staged-plan", cumulativeEur: 800, exitPrice: 10, netProfitEur: 20, planState: "filled", reached: null, configuredNetPct: 8, effectiveNetPct: 8, escalated: false },
  { rung: 2, basis: "current-position", cumulativeEur: 2100, exitPrice: 9, netProfitEur: 30, planState: null, reached: false, configuredNetPct: 5, effectiveNetPct: 5, escalated: false },
  { rung: 3, basis: "staged-plan", cumulativeEur: 4200, exitPrice: 8, netProfitEur: 90, planState: "awaiting trigger", reached: null, configuredNetPct: 3, effectiveNetPct: 4, escalated: true },
];
const r2Ladder = { ticker: "AAA.DE", activeRung: 2, invested: 2100, levels: r2Levels };

if (typeof render.visibleTpLevels === "function" && typeof render.formatTpLine === "function") {
  const { visibleTpLevels, formatTpLine } = render;
  const vis = visibleTpLevels(r2Levels, 2);
  check("R2 ladder shows two lines", vis.length === 2 && vis[0].rung === 2 && vis[1].rung === 3);
  const lines = vis.map((l) => formatTpLine(l, r2Ladder));
  check("R2 line is current position", lines[0].includes("current position (2100.00 EUR)"), lines[0]);
  check("R3 line is staged plan on 4200", lines[1].includes("staged plan (4200.00 EUR)"), lines[1]);
  check("R3 carries escalated from 3 %", lines[1].includes("escalated from 3 %"), lines[1]);
  check("R2 carries no escalation marker", !lines[0].includes("escalated"), lines[0]);
  const r3 = { ...r2Ladder, activeRung: 3 };
  check("R3 terminal shows one line", visibleTpLevels(r2Levels, 3).length === 1);
  check("R1 shows R1 and R2", visibleTpLevels(r2Levels, 1).map((l) => l.rung).join() === "1,2");
  const eq = formatTpLine({ ...r2Levels[1], effectiveNetPct: 5 }, r3);
  check("equal targets carry no marker", !eq.includes("escalated from"), eq);
}

const undetLadder = {
  ticker: "UND.DE",
  name: "Undeterminable AG",
  direction: "long",
  unsupported: true,
  sizingReason: "Open Positions sheet has no open-position-value header",
  activeRung: null,
  recommendation: null,
  levels: [],
  legs: [{ volume: 10, openPrice: 18 }, { volume: 5, openPrice: 20 }],
  legCount: 2,
  invested: 280,
  blendedAverage: 18.6667,
  currentPrice: 19,
  unrealized: 5,
  flags: ["rung-sizing-undeterminable", "assumed-direction", "equity-cap-unenforceable"],
};

if (typeof render.flagChips === "function") {
  const chips = render.flagChips(undetLadder);
  check(
    "rung-sizing-undeterminable is a chip-warn",
    chips.includes('<span class="chip chip-warn">rung-sizing-undeterminable</span>'),
    chips,
  );
  check("assumed-direction chip", chips.includes(">assumed-direction<"), chips);
  check("equity-cap-unenforceable chip", chips.includes(">equity-cap-unenforceable<"), chips);
}

if (typeof render.renderSizingUndeterminableRow === "function") {
  const row = render.renderSizingUndeterminableRow(undetLadder);
  check("undeterminable row shows reason", row.includes("Open Positions sheet has no open-position-value header"), row);
  check("undeterminable row shows invested and price", row.includes("280.00 EUR") && row.includes("19.0000"), row);
  check("undeterminable row has its flag chips", row.includes("rung-sizing-undeterminable") && row.includes("assumed-direction") && row.includes("equity-cap-unenforceable"), row);
  check("undeterminable row has no rung line", !/\bR[1-3]\b/.test(row), row);
  check("undeterminable row has no exit badge", !/SELL SIGNAL|HOLDING FOR EXIT|badge-sell|badge-holding|RECOMMENDED/.test(row), row);
  check("undeterminable row has no tp card", !row.includes("tp-card") && !row.includes("exit "), row);
  const evil = renderSizingUndeterminableRow2();
  function renderSizingUndeterminableRow2() {
    return render.renderSizingUndeterminableRow({ ...undetLadder, sizingReason: '"><b>X</b>' });
  }
  check("undeterminable reason escaped", !evil.includes("<b>"), evil);
}

{
  const { computeScopedSummary } = await import("../../web/reports/summary.js");
  const parsed = {
    metadata: { equity: null, equityUndeterminable: "x", statedRealizedTotal: 0, taxesPaid: 0 },
    closedTrades: [],
    openLegs: [{ ticker: "UND.DE", volume: 15, openPrice: 18 }],
    taxEntries: [],
  };
  const s = computeScopedSummary(parsed, { ranking: [] }, [undetLadder], new Set(), []);
  check("undeterminable ladder open P/L counted +5.00", s.openPnl === 5, String(s.openPnl));

  const flagged = { ...parsed, metadata: { ...parsed.metadata, equity: 5000 } };
  for (const [label, filter, cats] of [["unfiltered", new Set(), []], ["filtered", new Set(), ["ETF"]]]) {
    const scoped = computeScopedSummary(flagged, { ranking: [] }, [undetLadder], filter, cats);
    check(`flagged equity reads undeterminable (${label})`, scoped.equity === null && scoped.equityUndeterminable === "x", JSON.stringify(scoped));
  }
}

if (typeof render.renderExitCallout === "function") {
  const { renderExitCallout } = render;
  const mkLad = (exit, reached = true) => {
    const lad = { ticker: "ABC.DE", activeRung: 1, levels: [{ rung: 1, reached }] };
    if (exit !== undefined) lad.exit = exit;
    return lad;
  };
  const note = (label, html, want) => check(label, html.includes(want), `missing ${JSON.stringify(want)} in ${html}`);
  const withheld = (label, html) =>
    check(label, !/SELL SIGNAL|HOLDING FOR EXIT|MACD|badge-sell|badge-holding/.test(html), html);

  const sell = renderExitCallout(
    mkLad({
      status: "sell",
      trailingLevel: 109.5,
      lastClose: 109,
      lastCloseDate: "2026-12-08",
      screenerKey: "ABC",
      generatedUtc: "2026-12-09T03:00:00Z",
    }),
  );
  note("sell -> SELL SIGNAL badge", sell, "SELL SIGNAL");
  note("sell -> badge-sell class", sell, "badge-sell");
  note("sell -> exact note", sell, "Last close 109.0000 (2026-12-08) below trailing level 109.5000.");
  check("sell has no Exit unconfirmed note", !sell.includes("Exit unconfirmed"), sell);
  check("sell has no holding badge", !sell.includes("HOLDING FOR EXIT"), sell);
  note("sell -> tooltip names matched symbol and snapshot time", sell, 'title="daily bars as ABC 2026-12-09T03:00:00Z" tabindex="0"');

  const holding = renderExitCallout(
    mkLad({ status: "holding", trailingLevel: 109.5, lastClose: 110, lastCloseDate: "2026-12-08", screenerKey: "ABC.DE", generatedUtc: "2026-12-09T03:00:00Z" }),
  );
  note("holding -> HOLDING FOR EXIT badge", holding, "HOLDING FOR EXIT");
  note("holding -> badge-holding class", holding, "badge-holding");
  note("holding -> exact note", holding, "Trailing level 109.5000; last close 110.0000 (2026-12-08).");
  check("holding has no SELL SIGNAL", !holding.includes("SELL SIGNAL"), holding);
  check("holding has no MACD", !holding.includes("MACD"), holding);

  const armedBelow = renderExitCallout(
    mkLad({ status: "sell", trailingLevel: 105, lastClose: 104, lastCloseDate: "2026-12-08" }, false),
  );
  note("armed below exit price -> SELL SIGNAL", armedBelow, "SELL SIGNAL");
  note("armed below exit price -> exact note", armedBelow, "Last close 104.0000 (2026-12-08) below trailing level 105.0000.");

  check("not reached with exit null -> empty", renderExitCallout(mkLad(null, false)) === "");
  check("not reached, no exit -> empty", renderExitCallout(mkLad(undefined, false)) === "");
  check("no levels -> empty", renderExitCallout({ ticker: "X", activeRung: 1, levels: [] }) === "");
  check("undeterminable ladder -> empty", renderExitCallout(undetLadder) === "");

  const stale = renderExitCallout(mkLad({ status: "stale", generatedUtc: "2026-12-01T03:00:00Z" }));
  const noClose = renderExitCallout(mkLad({ status: "unconfirmed", reason: "no-close-at-tp" }));
  const noSnap = renderExitCallout(mkLad({ status: "unconfirmed", reason: "no-snapshot-time" }));
  const none = renderExitCallout(mkLad(undefined));
  const nc = renderExitCallout(mkLad({ status: "not-checked" }));
  note("stale -> exact note", stale, "Exit unconfirmed: daily bars stale (2026-12-01T03:00:00Z)");
  note("no-close-at-tp -> exact note", noClose, "Exit unconfirmed: no-close-at-tp");
  note("no-snapshot-time -> exact note", noSnap, "Exit unconfirmed: no-snapshot-time");
  note("exit undefined -> not checked", none, "Exit unconfirmed: daily bars not checked");
  note("reached with exit null -> not checked", renderExitCallout(mkLad(null)), "Exit unconfirmed: daily bars not checked");
  const staleAlias = renderExitCallout(
    mkLad({ status: "stale", screenerKey: "ABC.XETRA", generatedUtc: "2026-12-01T03:00:00Z" }),
  );
  check("stale exposes matched symbol on hover", staleAlias.includes('title="daily bars as ABC.XETRA 2026-12-01T03:00:00Z" tabindex="0"'), staleAlias);
  note("status not-checked -> not checked", nc, "Exit unconfirmed: daily bars not checked");
  for (const [l, h] of [["stale", stale], ["no-close-at-tp", noClose], ["no-snapshot-time", noSnap], ["not checked", none]]) {
    withheld(`${l} carries no status word`, h);
  }
  check("withheld outputs differ", new Set([stale, noClose, none]).size === 3);

  const evil = '"><b>X</b>';
  const escaped = renderExitCallout(mkLad({ status: "stale", generatedUtc: evil }));
  check("stale generated_utc -> no unescaped <b>", !escaped.includes("<b>") && !escaped.includes("</b>"), escaped);
  note("stale generated_utc -> escaped text", escaped, "(&quot;&gt;&lt;b&gt;X&lt;/b&gt;)");
  check("unconfirmed reason escaped", !renderExitCallout(mkLad({ status: "unconfirmed", reason: evil })).includes("<b>"));
  const evilSell = renderExitCallout(mkLad({ status: "sell", trailingLevel: 1, lastClose: 0, lastCloseDate: evil, screenerKey: evil, generatedUtc: evil }));
  check("sell fields escaped", !evilSell.includes("<b>"), evilSell);
}

if (typeof render.renderRecommendationCallout !== "function") {
  fail("renderRecommendationCallout is not exported as a function");
} else {
  const { renderRecommendationCallout } = render;
  const expected = { 1: "RECOMMENDED<", 2: "RECOMMENDED+<", 3: "RECOMMENDED++<", 4: "RECOMMENDED+++<" };
  for (const [marks, label] of Object.entries(expected)) {
    const html = renderRecommendationCallout({
      ticker: "X",
      recommendation: { tier: 2, shortfallEur: 500 },
      screener: { status: "confirmed", score: 6, marks: Number(marks) },
      recommendedBadge: Number(marks),
    });
    if (html.includes(label)) ok(`marks ${marks} -> ${label.slice(0, -1)}`);
    else fail(`marks ${marks} badge: ${html}`);
  }
}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("reports render checks passed");
