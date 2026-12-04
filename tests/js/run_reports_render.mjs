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

if (typeof render.renderExitCallout !== "function") {
  fail("renderExitCallout is not exported as a function");
} else {
  const { renderExitCallout } = render;
  const lvl = (reached) => ({ rung: 1, reached });
  const mkLad = (exit, reached = true) => {
    const lad = { ticker: "ABC.DE", activeRung: 1, levels: [lvl(reached)] };
    if (exit !== undefined) lad.exit = exit;
    return lad;
  };
  const note = (label, html, want) => {
    if (!html.includes(want)) fail(`${label}: missing ${JSON.stringify(want)} in ${html}`);
    else ok(label);
  };
  const withheld = (label, html) => {
    if (html.includes("SELL SIGNAL") || html.includes("HOLDING FOR EXIT")) {
      fail(`${label}: withheld note carries a status word: ${html}`);
    } else ok(label);
  };

  const sell = renderExitCallout(
    mkLad({
      status: "sell",
      screenerKey: "ABC",
      matchedName: "ABC AG",
      generatedUtc: "2026-12-01T03:00:00Z",
    }),
  );
  note("sell -> SELL SIGNAL badge", sell, "SELL SIGNAL");
  note("sell -> badge-sell class", sell, "badge-sell");
  if (sell.includes("Exit unconfirmed")) fail(`sell has unconfirmed note: ${sell}`);
  else ok("sell has no Exit unconfirmed note");
  if (sell.includes("HOLDING FOR EXIT")) fail(`sell has holding badge: ${sell}`);
  note("sell -> tooltip names matched symbol and snapshot time", sell, 'title="screener as ABC 2026-12-01T03:00:00Z"');

  const holding = renderExitCallout(
    mkLad({ status: "holding", screenerKey: "ABC.DE", generatedUtc: "2026-12-01T03:00:00Z" }),
  );
  note("holding -> HOLDING FOR EXIT badge", holding, "HOLDING FOR EXIT");
  note("holding -> badge-holding class", holding, "badge-holding");
  note("holding -> exact note", holding, "No MACD exit event yet.");
  if (holding.includes("SELL SIGNAL")) fail(`holding has sell badge: ${holding}`);
  else ok("holding has no SELL SIGNAL");

  const notReached = renderExitCallout(
    mkLad({ status: "sell", screenerKey: "ABC", generatedUtc: "2026-12-01T03:00:00Z", macdExit: true }, false),
  );
  if (notReached !== "") fail(`not reached must be empty: ${JSON.stringify(notReached)}`);
  else ok("not TP reached -> empty string");
  if (renderExitCallout(mkLad(undefined, false)) !== "") fail("not reached, no exit must be empty");
  if (renderExitCallout({ ticker: "X", activeRung: 1, levels: [] }) !== "") fail("no levels must be empty");
  if (renderExitCallout({ ticker: "X", activeRung: 2, levels: [lvl(true)] }) !== "") {
    fail("active rung beyond levels must be empty");
  }

  const stale = renderExitCallout(mkLad({ status: "stale", generatedUtc: "2026-12-01T03:00:00Z" }));
  const unconf = renderExitCallout(mkLad({ status: "unconfirmed", reason: "absent" }));
  const none = renderExitCallout(mkLad(undefined));
  note(
    "stale -> exact note",
    stale,
    "Exit unconfirmed: screener snapshot stale (2026-12-01T03:00:00Z)",
  );
  note("unconfirmed absent -> exact note", unconf, "Exit unconfirmed: absent");
  note("exit undefined -> screener not checked", none, "Exit unconfirmed: screener not checked");
  withheld("stale carries no status word", stale);
  withheld("unconfirmed carries no status word", unconf);
  withheld("not checked carries no status word", none);
  if (stale === unconf || stale === none || unconf === none) {
    fail("withheld outputs must differ from each other");
  } else ok("withheld outputs differ");
  for (const [label, html] of [
    ["stale", stale],
    ["unconfirmed", unconf],
    ["not checked", none],
  ]) {
    if (/badge-sell|badge-holding/.test(html)) fail(`${label} carries a badge class: ${html}`);
  }

  const evil = '"><b>X</b>';
  const escaped = renderExitCallout(mkLad({ status: "stale", generatedUtc: evil }));
  if (escaped.includes("<b>") || escaped.includes("</b>")) {
    fail(`unescaped <b> in stale callout: ${escaped}`);
  } else ok("stale generated_utc -> no unescaped <b>");
  note(
    "stale generated_utc -> escaped timestamp text",
    escaped,
    "(&quot;&gt;&lt;b&gt;X&lt;/b&gt;)",
  );

  const evilReason = renderExitCallout(mkLad({ status: "unconfirmed", reason: evil }));
  if (evilReason.includes("<b>")) fail(`unescaped <b> in reason: ${evilReason}`);
  else ok("unconfirmed reason is escaped");

  const evilSell = renderExitCallout(
    mkLad({ status: "sell", screenerKey: evil, generatedUtc: evil }),
  );
  if (evilSell.includes("<b>") || /title="[^"]*"[^>]*"><b>/.test(evilSell)) {
    fail(`sell tooltip breakout: ${evilSell}`);
  } else ok("sell tooltip is escaped");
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
