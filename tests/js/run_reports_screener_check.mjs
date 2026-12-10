import { createEnsureScreenerChecked } from "../../web/reports/screenerCheck.js";
import { attachExitToLadders } from "../../web/reports/exit.js";
import { defaultSettings } from "../../web/reports/settings.js";
import { fetchReportData } from "../../web/reports/screener.js";
import { loadCache, saveCache, saveReport, saveScreenerBundle } from "../../web/reports/cache.js";

let failures = 0;

function fail(msg) {
  failures += 1;
  console.error(`FAIL ${msg}`);
}

async function testDedupeSingleFetch() {
  let fetchCount = 0;
  const ensure = createEnsureScreenerChecked({
    fetchReportData: async () => {
      fetchCount += 1;
      await new Promise((r) => setTimeout(r, 15));
      return {
        screener: { symbols: {} },
        catalog: { symbols: [] },
        fetchedAt: "2026-01-01T12:00:00.000Z",
      };
    },
    saveScreenerBundle: async (b) => ({ bundle: b, persisted: true }),
    onSuccess: () => {},
    onFailure: () => {},
  });

  const [a, b] = await Promise.all([ensure(), ensure()]);
  if (fetchCount !== 1) {
    fail(`dedupe expected 1 fetch, got ${fetchCount}`);
  }
  if (!a?.fetchedAt || a !== b) {
    fail("dedupe callers should share the same resolved bundle");
  }
}

async function testFailureKeepsPriorBundle() {
  let saved = null;
  let failureMsg = null;
  const prior = {
    screener: { symbols: { X: { score: 1 } } },
    catalog: { symbols: [] },
    fetchedAt: "2025-06-01T00:00:00.000Z",
  };
  let sessionBundle = { ...prior };

  const ensure = createEnsureScreenerChecked({
    fetchReportData: async () => {
      throw new Error("network down");
    },
    saveScreenerBundle: async (bundle) => {
      saved = bundle;
      sessionBundle = bundle;
      return { bundle, persisted: true };
    },
    onSuccess: (bundle) => {
      sessionBundle = bundle;
    },
    onFailure: (err) => {
      failureMsg = err.message;
    },
  });

  try {
    await ensure();
  } catch {
    /* expected */
  }

  if (failureMsg !== "network down") {
    fail(`onFailure not called: ${failureMsg}`);
  }
  if (saved !== null) {
    fail("saveScreenerBundle should not run on fetch failure");
  }
  if (sessionBundle.fetchedAt !== prior.fetchedAt) {
    fail("cached screener bundle should remain unchanged after failure");
  }
}

async function testRetryJoinsInFlight() {
  let fetchCount = 0;
  const ensure = createEnsureScreenerChecked({
    fetchReportData: async () => {
      fetchCount += 1;
      await new Promise((r) => setTimeout(r, 20));
      return {
        screener: {},
        catalog: {},
        fetchedAt: "2026-02-01T00:00:00.000Z",
      };
    },
    saveScreenerBundle: async (b) => ({ bundle: b, persisted: true }),
    onSuccess: () => {},
    onFailure: () => {},
  });

  const first = ensure();
  const retry = ensure({ force: true });
  await Promise.all([first, retry]);
  if (fetchCount !== 1) {
    fail(`retry while in flight expected 1 fetch, got ${fetchCount}`);
  }
}

const P_SCREENER = "../data/screener-scores.json";
const P_CATALOG = "../data/catalog.json";
const P_SCAN = "../data/scan-bars.json";
const P_CANDLES = "../data/candles/VWCE.DE/d1.json";

const SCREENER = { generated_utc: "2026-12-08T06:00:00Z", symbols: { AAA: { score: 1 } } };
const CATALOG = { symbols: [{ ticker: "AAA", name: "Aaa" }] };
const SCAN = {
  generated_utc: "2026-12-08T06:00:00Z",
  symbols: { AAA: { d1: { t: [1], h: [2], l: [1], c: [2] }, w1: { t: [1] } } },
};
const CANDLES = { candles: [{ time: 1, close: 100 }] };

function stubFetch(routes) {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const r = routes[url];
    if (r === undefined || r === "404") return { ok: false, status: 404, json: async () => ({}) };
    if (r === "throw") throw new Error("network");
    if (r === "bad-json") {
      return {
        ok: true,
        status: 200,
        json: async () => {
          throw new SyntaxError("Unexpected token");
        },
      };
    }
    return { ok: true, status: 200, json: async () => r };
  };
  return calls;
}

const allRoutes = () => ({
  [P_SCREENER]: SCREENER,
  [P_CATALOG]: CATALOG,
  [P_SCAN]: SCAN,
  [P_CANDLES]: CANDLES,
});

function realEnsure(onSuccess = () => {}) {
  return createEnsureScreenerChecked({
    fetchReportData,
    saveScreenerBundle,
    onSuccess,
    onFailure: () => {},
  });
}

const PARSED = {
  metadata: { periodStart: null, periodEnd: null, asOf: null },
  closedTrades: [],
  openLegs: [],
  cashFlows: [],
  taxEntries: [],
};

async function testFetchesFourPathsOnce() {
  const calls = stubFetch(allRoutes());
  const b = await fetchReportData();
  const sorted = [...calls].sort();
  const want = [P_SCREENER, P_CATALOG, P_SCAN, P_CANDLES].sort();
  if (JSON.stringify(sorted) !== JSON.stringify(want)) {
    fail(`fetchReportData paths: ${JSON.stringify(calls)}`);
  }
  if (b.scanBars?.generated_utc !== SCAN.generated_utc || !b.scanBars?.symbols?.AAA?.d1) {
    fail("scanBars must carry generated_utc and d1");
  }
  if (b.scanBars?.symbols?.AAA?.w1 !== undefined) fail("scanBars should keep only d1 per symbol");
  if (b.benchmarkCandles?.candles?.length !== 1) fail("benchmarkCandles missing");
  if (b.benchmarkCandlesStamp !== SCAN.generated_utc) fail("candles stamp must equal scan-bars generated_utc");
  if (b.failures?.length) fail(`unexpected failures ${JSON.stringify(b.failures)}`);
}

async function testLoadImportFetchOnce() {
  const calls = stubFetch(allRoutes());
  const ensure = realEnsure();
  await ensure();
  if (calls.length !== 4) fail(`load expected 4 fetches, got ${calls.length}`);
  calls.length = 0;
  await ensure({ force: true });
  if (calls.length !== 4) fail(`import expected 4 fetches, got ${calls.length}`);
}

async function testOverlapSharesOne() {
  const calls = stubFetch(allRoutes());
  const ensure = realEnsure();
  await Promise.all([ensure(), ensure(), ensure({ force: true })]);
  if (calls.length !== 4) fail(`overlap expected 4 fetches total, got ${calls.length}`);
}

async function testRequiredFailureLeavesCache() {
  stubFetch(allRoutes());
  await realEnsure()();
  const before = JSON.stringify(await loadCache());
  for (const bad of [P_SCREENER, P_CATALOG]) {
    stubFetch({ ...allRoutes(), [bad]: "404" });
    let rejected = false;
    try {
      await realEnsure()();
    } catch {
      rejected = true;
    }
    if (!rejected) fail(`${bad} failure must reject`);
    if (JSON.stringify(await loadCache()) !== before) fail(`${bad} failure changed the cache`);
  }
}

async function testOptionalFailureKeepsPrevious() {
  stubFetch(allRoutes());
  await realEnsure()();
  for (const [mode, route] of [
    ["404", "404"],
    ["bad-json", "bad-json"],
    ["symbols array", { generated_utc: "2026-12-09T06:00:00Z", symbols: [] }],
  ]) {
    const newer = { ...SCREENER, generated_utc: "2026-12-09T06:00:00Z" };
    stubFetch({ ...allRoutes(), [P_SCREENER]: newer, [P_SCAN]: route });
    let got = null;
    const result = await realEnsure((b) => {
      got = b;
    })();
    if (!result.failures?.includes(P_SCAN)) fail(`${mode}: failures must name scan-bars: ${JSON.stringify(result.failures)}`);
    if (got !== result) fail(`${mode}: onSuccess and resolution must share the bundle`);
    if (result.scanBars?.generated_utc !== SCAN.generated_utc) fail(`${mode}: merged bundle lacks previous scan bars`);
    if (result.benchmarkCandlesStamp !== null) fail(`${mode}: stamp must be null when scan bars failed`);
    const cached = await loadCache();
    if (cached.screener.screener.generated_utc !== newer.generated_utc) fail(`${mode}: fresh screener not cached`);
    if (cached.screener.scanBars?.generated_utc !== SCAN.generated_utc) fail(`${mode}: previous scan bars not kept`);
    stubFetch(allRoutes());
    await realEnsure()();
  }
}

async function testCandlesFailureKeepsStamp() {
  stubFetch(allRoutes());
  await realEnsure()();
  const newerScan = { ...SCAN, generated_utc: "2026-12-09T06:00:00Z" };
  for (const [mode, route] of [["bad-json", "bad-json"], ["404", "404"], ["malformed", { error: "not found" }],
    ["row without time or close", { candles: [{ error: "not found" }] }],
    ["non-positive close", { candles: [{ time: 1, close: 0 }] }],
  ]) {
    stubFetch({ ...allRoutes(), [P_SCAN]: newerScan, [P_CANDLES]: route });
    const result = await realEnsure()();
    if (!result.failures?.includes(P_CANDLES)) fail(`${mode}: failures must name candles`);
    if (result.scanBars?.generated_utc !== newerScan.generated_utc) fail(`${mode}: scan bars should refresh`);
    if (result.benchmarkCandles?.candles?.length !== 1) fail(`${mode}: previous candles kept`);
    if (result.benchmarkCandlesStamp !== SCAN.generated_utc) {
      fail(`${mode}: kept candles keep own stamp, got ${result.benchmarkCandlesStamp}`);
    }
  }
}

async function testScanFailureCandlesStampNull() {
  stubFetch({ ...allRoutes(), [P_SCAN]: "throw" });
  const b = await fetchReportData();
  if (b.scanBars !== undefined) fail("failed scan bars must be undefined");
  if (b.benchmarkCandlesStamp !== null) fail("stamp must be null when scan bars failed");
  if (!b.failures.includes(P_SCAN)) fail("failures must name scan-bars on network error");
}

const LADDER = {
  ticker: "AAA",
  name: "Aaa",
  direction: "long",
  activeRung: 1,
  legs: [],
  levels: [{ rung: 1, exitPrice: 10, reached: true }],
};

async function testOldRecordLoads() {
  await saveCache({ report: null, screener: { screener: SCREENER, catalog: CATALOG, fetchedAt: "x" } });
  const rec = await loadCache();
  const [lad] = attachExitToLadders([LADDER], rec.screener.catalog, rec.screener.scanBars ?? null, defaultSettings());
  if (lad.exit?.status !== "not-checked") fail(`old record must read as not checked, got ${JSON.stringify(lad.exit)}`);
  stubFetch({ ...allRoutes(), [P_SCAN]: "404", [P_CANDLES]: "404" });
  const merged = await realEnsure()();
  if (merged.scanBars !== undefined || merged.benchmarkCandles !== undefined) {
    fail("partial failure over an old record must leave optional keys undefined");
  }
  const cached = await loadCache();
  if (cached.screener.scanBars !== undefined || cached.screener.benchmarkCandles !== undefined) {
    fail("cache must not invent optional payloads");
  }
}

async function testD1LessEntrySurvives() {
  const scan = {
    generated_utc: "2026-12-08T06:00:00Z",
    symbols: { AAA: { d1: { t: [1], h: [2], l: [1], c: [2] } }, BBB: { w1: { t: [1] } } },
  };
  stubFetch({ ...allRoutes(), [P_SCAN]: scan });
  const b = await fetchReportData();
  if (!("BBB" in (b.scanBars?.symbols ?? {}))) fail("d1-less symbol key must survive fetchReportData");
  const lad = { ...LADDER, ticker: "BBB", name: "Bbb" };
  const [out] = attachExitToLadders(
    [lad],
    { symbols: [{ ticker: "BBB", name: "Bbb" }] },
    b.scanBars,
    defaultSettings(),
    Date.parse(scan.generated_utc),
  );
  if (out.exit?.status !== "unconfirmed" || out.exit?.reason !== "no-data") {
    fail(`d1-less entry must read no-data, got ${JSON.stringify(out.exit)}`);
  }
}

async function testSaveReportKeepsScanBars() {
  stubFetch(allRoutes());
  const bundle = await realEnsure()();
  stubFetch({ ...allRoutes(), [P_SCAN]: "404", [P_CANDLES]: "404" });
  const merged = await realEnsure()();
  await saveReport(PARSED, [], merged);
  const cached = await loadCache();
  if (cached.screener.scanBars?.generated_utc !== bundle.scanBars.generated_utc) {
    fail("saveReport with merged bundle erased scan bars");
  }
  if (cached.screener.benchmarkCandles?.candles?.length !== 1) fail("saveReport erased candles");
}

await testFetchesFourPathsOnce();
await testLoadImportFetchOnce();
await testOverlapSharesOne();
await testRequiredFailureLeavesCache();
await testOptionalFailureKeepsPrevious();
await testCandlesFailureKeepsStamp();
await testScanFailureCandlesStampNull();
await testOldRecordLoads();
await testD1LessEntrySurvives();
await testSaveReportKeepsScanBars();

await testDedupeSingleFetch();
await testFailureKeepsPriorBundle();
await testRetryJoinsInFlight();

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("all reports screener-check checks pass");
