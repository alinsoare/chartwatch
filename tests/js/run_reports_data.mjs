import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPORTS_DIR = path.join(HERE, "..", "..", "web", "reports");

// A minimal IndexedDB double: requests settle on a later tick, values are cloned like IDB does.
const idbStore = new Map();
function settle(req, fn) {
  setTimeout(() => {
    try {
      req.result = fn();
      req.onsuccess?.();
    } catch (err) {
      req.error = err;
      req.onerror?.();
    }
  }, 0);
  return req;
}
const fakeDb = {
  objectStoreNames: { contains: () => true },
  createObjectStore() {},
  transaction() {
    return {
      objectStore() {
        return {
          get: (key) => settle({}, () => (idbStore.has(key) ? structuredClone(idbStore.get(key)) : undefined)),
          put: (value, key) =>
            settle({}, () => {
              idbStore.set(key, structuredClone(value));
              return key;
            }),
        };
      },
    };
  },
};
globalThis.indexedDB = {
  open() {
    return settle({}, () => fakeDb);
  },
};

const CACHE_KEY = "report-v1";
const PATHS = {
  catalog: "../data/catalog.json",
  signals: "../data/ma-slope-signals.json",
  candles: "../data/candles/VWCE.DE/d1.json",
};

const { createDataCheck, fetchStrategyData, DATA_FILES } = await import("../../web/reports/data.js");
const { loadCache, saveReport, saveDataBundle } = await import("../../web/reports/cache.js");
const { buildLots, buildBuyRows, availableCash, STATUS } = await import("../../web/reports/lots.js");

let failures = 0;
let passed = 0;

async function test(name, fn) {
  idbStore.clear();
  try {
    await fn();
    passed += 1;
  } catch (err) {
    failures += 1;
    console.error(`FAIL ${name}\n  ${err.message}`);
  }
}

const tick = () => new Promise((r) => setTimeout(r, 5));

function catalog(tickers, generatedUtc = "2026-12-09T15:00:00Z") {
  return {
    generated_utc: generatedUtc,
    symbols: tickers.map((ticker) => ({
      ticker,
      name: ticker,
      display_name: ticker,
      aliases: [],
      asset_class: "ETF",
      instrument_type: "REAL",
      quote_currency: "EUR",
      enabled: true,
    })),
  };
}

function d1(extra = {}) {
  return {
    status: "buy",
    time: Date.UTC(2026, 11, 8) / 1000,
    bars: 2000,
    close: 110,
    close_time: Date.UTC(2026, 11, 8) / 1000,
    sell: false,
    recent_buys: [{ time: Date.UTC(2026, 11, 8) / 1000, bars_ago: 0 }],
    ...extra,
  };
}

function signals(tickers, extra = {}) {
  const symbols = {};
  for (const t of tickers) symbols[t] = { h1: { status: "no-signal", time: null }, d1: d1() };
  return {
    generated_utc: "2026-12-09T15:00:00Z",
    signal_model_version: 2,
    buy_min_bars: 1001,
    sell_min_bars: 73,
    recent_buy_bars: 20,
    symbols,
    ...extra,
  };
}

function candles(day = Date.UTC(2026, 11, 8) / 1000) {
  return { candles: [{ time: day, open: 100, high: 101, low: 99, close: 100, volume: 1 }] };
}

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => structuredClone(body) };
}

// Responses keyed by fetched URL; a function value is called per request.
function stubFetch(responses) {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    const r = responses[String(url)];
    if (r === undefined) return jsonResponse({}, 404);
    return typeof r === "function" ? r() : r;
  };
  return calls;
}

function okResponses(overrides = {}) {
  return {
    [PATHS.catalog]: jsonResponse(catalog(["AAA.DE"])),
    [PATHS.signals]: jsonResponse(signals(["AAA.DE"])),
    [PATHS.candles]: jsonResponse(candles()),
    ...overrides,
  };
}

function parsedReport(openLegs = []) {
  return {
    metadata: { asOf: new Date("2026-12-09T00:00:00Z"), equity: 20000, freeCash: 5000 },
    closedTrades: [],
    openLegs,
    cashFlows: [],
    taxEntries: [],
  };
}

function lotSettings() {
  return {
    lotEquityPct: 2.5,
    rungMultipliers: [1, 1.625, 2.625],
    freshnessBars: 3,
    buyInstrumentTypes: ["REAL"],
    categoryByAssetClass: { ETF: "ETF" },
    cashParkingTickers: [],
    incomeTaxPct: 6,
    longHoldTaxPct: 3,
    longHoldDays: 365,
    suffixAliasTable: [],
  };
}

async function seedValidBundle() {
  stubFetch(okResponses());
  await createDataCheck()();
  return (await loadCache()).data;
}

await test("data files: the three paths are named as published", async () => {
  assert.deepEqual(
    [DATA_FILES.catalog, DATA_FILES.signals, DATA_FILES.candles],
    ["data/catalog.json", "data/ma-slope-signals.json", "data/candles/VWCE.DE/d1.json"],
  );
});

await test("check on load: exactly the three files are fetched and cached", async () => {
  const calls = stubFetch(okResponses());
  const result = await createDataCheck()();
  assert.deepEqual([...calls].sort(), Object.values(PATHS).sort());
  assert.ok(!calls.some((u) => /screener-scores|scan-bars/.test(u)));
  assert.deepEqual(result.failures, []);
  const { data } = await loadCache();
  assert.deepEqual(data.catalog, catalog(["AAA.DE"]));
  assert.deepEqual(data.signals, signals(["AAA.DE"]));
  assert.deepEqual(data.benchmarkCandles, candles());
  assert.equal(data.benchmarkCandlesStamp, "2026-12-09T15:00:00Z");
  assert.equal(typeof data.fetchedAt, "string");
});

await test("check on load: no report is created before an import, so no buy row can render", async () => {
  stubFetch(okResponses());
  await createDataCheck()();
  const cached = await loadCache();
  assert.equal(cached.report, null);
  const raw = idbStore.get(CACHE_KEY);
  assert.equal(raw.report, null);
});

await test("candles stamp: comes from the catalog of the same check", async () => {
  stubFetch(okResponses({ [PATHS.catalog]: jsonResponse(catalog(["AAA.DE"], "2026-12-10T06:00:00Z")) }));
  const result = await createDataCheck()();
  assert.equal(result.benchmarkCandlesStamp, "2026-12-10T06:00:00Z");
  assert.equal((await loadCache()).data.benchmarkCandlesStamp, "2026-12-10T06:00:00Z");
});

await test("candles stamp: a catalog without generated_utc leaves the stamp null", async () => {
  const cat = catalog(["AAA.DE"]);
  delete cat.generated_utc;
  stubFetch(okResponses({ [PATHS.catalog]: jsonResponse(cat) }));
  await createDataCheck()();
  assert.equal((await loadCache()).data.benchmarkCandlesStamp, null);
});

await test("overlapping triggers: one fetch per file, both triggers see the same outcome", async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  const responses = okResponses();
  const calls = stubFetch({
    ...responses,
    [PATHS.catalog]: () => gate.then(() => responses[PATHS.catalog]),
  });
  const check = createDataCheck();
  const onLoad = check();
  const onImport = check();
  const onRetry = check();
  release();
  const [a, b, c] = await Promise.all([onLoad, onImport, onRetry]);
  assert.equal(calls.filter((u) => u === PATHS.catalog).length, 1);
  assert.equal(calls.filter((u) => u === PATHS.signals).length, 1);
  assert.equal(calls.filter((u) => u === PATHS.candles).length, 1);
  assert.equal(calls.length, 3);
  assert.equal(a, b);
  assert.equal(b, c);
});

await test("overlapping triggers: a failed in-flight check fails every joined trigger once", async () => {
  let release;
  const gate = new Promise((r) => (release = r));
  const calls = stubFetch(okResponses({ [PATHS.signals]: () => gate.then(() => jsonResponse({}, 404)) }));
  const seen = [];
  const check = createDataCheck({ onFailure: (err) => seen.push(err) });
  const p1 = check();
  const p2 = check();
  release();
  const [r1, r2] = await Promise.allSettled([p1, p2]);
  assert.equal(r1.status, "rejected");
  assert.equal(r2.status, "rejected");
  assert.equal(r1.reason, r2.reason);
  assert.equal(seen.length, 1);
  assert.equal(calls.length, 3);
});

await test("a finished check allows the next trigger to fetch again", async () => {
  const calls = stubFetch(okResponses());
  const check = createDataCheck();
  await check();
  await check();
  assert.equal(calls.length, 6);
});

await test("no implicit fetch: nothing is fetched after a check completes without a trigger", async () => {
  const calls = stubFetch(okResponses());
  await createDataCheck()();
  await tick();
  await loadCache();
  assert.equal(calls.length, 3);
});

await test("no implicit fetch: only data.js calls fetch among the page modules", async () => {
  const offenders = fs
    .readdirSync(REPORTS_DIR)
    .filter((f) => f.endsWith(".js") && f !== "data.js")
    .filter((f) => /\bfetch\s*\(/.test(fs.readFileSync(path.join(REPORTS_DIR, f), "utf8")));
  assert.deepEqual(offenders, []);
});

for (const [label, bad] of [
  ["version 1", { signal_model_version: 1 }],
  ['version "2" as a string', { signal_model_version: "2" }],
  ["version 2.5", { signal_model_version: 2.5 }],
  ["no version", { signal_model_version: undefined }],
  ["symbols not an object", { symbols: [] }],
  ["symbols null", { symbols: null }],
  ["recent_buy_bars 0", { recent_buy_bars: 0 }],
  ['recent_buy_bars "20"', { recent_buy_bars: "20" }],
  ["recent_buy_bars 2.5", { recent_buy_bars: 2.5 }],
]) {
  await test(`artifact refused (${label}): the check fails naming the artifact, cache stays`, async () => {
    const before = await seedValidBundle();
    const fresh = signals(["BBB.DE"], bad);
    const calls = stubFetch(
      okResponses({
        [PATHS.catalog]: jsonResponse(catalog(["BBB.DE"], "2026-12-10T15:00:00Z")),
        [PATHS.signals]: jsonResponse(fresh),
      }),
    );
    const seen = [];
    const check = createDataCheck({ onFailure: (err) => seen.push(err) });
    await assert.rejects(check(), (err) => {
      assert.equal(err.file, "data/ma-slope-signals.json");
      assert.match(err.message, /data\/ma-slope-signals\.json/);
      return true;
    });
    assert.equal(seen.length, 1);
    assert.equal(calls.length, 3);
    assert.deepEqual((await loadCache()).data, before);
  });
}

await test("artifact: version 3 with every version-2 field is accepted and applied", async () => {
  await seedValidBundle();
  const v3 = signals(["CCC.DE"], { signal_model_version: 3 });
  stubFetch(okResponses({ [PATHS.signals]: jsonResponse(v3) }));
  const result = await createDataCheck()();
  assert.deepEqual(result.signals, v3);
  assert.deepEqual((await loadCache()).data.signals, v3);
});

await test("artifact: recent_buy_bars 1 is accepted", async () => {
  stubFetch(okResponses({ [PATHS.signals]: jsonResponse(signals(["AAA.DE"], { recent_buy_bars: 1 })) }));
  const result = await createDataCheck()();
  assert.equal(result.signals.recent_buy_bars, 1);
});

for (const [label, resp, cause] of [
  ["HTTP 404", () => jsonResponse({}, 404), /404/],
  [
    "unparsable body",
    () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError("Unexpected token");
      },
    }),
    /./,
  ],
  ["network error", () => Promise.reject(new TypeError("Failed to fetch")), /Failed to fetch/],
  ["symbols not an array", () => jsonResponse({ generated_utc: "2026-12-10T15:00:00Z", symbols: {} }), /symbols/],
]) {
  await test(`catalog ${label}: the check fails naming the catalog, cache stays`, async () => {
    const before = await seedValidBundle();
    stubFetch(okResponses({ [PATHS.catalog]: resp }));
    await assert.rejects(createDataCheck()(), (err) => {
      assert.equal(err.file, "data/catalog.json");
      assert.match(err.message, /data\/catalog\.json/);
      assert.match(err.message, cause);
      return true;
    });
    assert.deepEqual((await loadCache()).data, before);
  });
}

await test("signals HTTP 404: the failure names the artifact and the status", async () => {
  await seedValidBundle();
  stubFetch(okResponses({ [PATHS.signals]: jsonResponse({}, 404) }));
  await assert.rejects(createDataCheck()(), (err) => {
    assert.equal(err.file, "data/ma-slope-signals.json");
    assert.match(err.message, /data\/ma-slope-signals\.json/);
    assert.match(err.message, /404/);
    return true;
  });
});

await test("candles HTTP 500: fresh catalog and signals apply, old candles and stamp stay", async () => {
  const before = await seedValidBundle();
  const freshCat = catalog(["DDD.DE"], "2026-12-10T15:00:00Z");
  const freshSig = signals(["DDD.DE"]);
  stubFetch({
    [PATHS.catalog]: jsonResponse(freshCat),
    [PATHS.signals]: jsonResponse(freshSig),
    [PATHS.candles]: jsonResponse({}, 500),
  });
  const result = await createDataCheck()();
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].file, "data/candles/VWCE.DE/d1.json");
  assert.match(result.failures[0].cause, /500/);
  const { data } = await loadCache();
  assert.deepEqual(data.catalog, freshCat);
  assert.deepEqual(data.signals, freshSig);
  assert.deepEqual(data.benchmarkCandles, before.benchmarkCandles);
  assert.equal(data.benchmarkCandlesStamp, "2026-12-09T15:00:00Z");
  assert.notEqual(data.fetchedAt, null);
});

await test("candles malformed body: counts as a failed candles fetch", async () => {
  const before = await seedValidBundle();
  stubFetch(okResponses({ [PATHS.candles]: jsonResponse({ candles: [{ time: 1, close: -1 }] }) }));
  const result = await createDataCheck()();
  assert.equal(result.failures[0].file, "data/candles/VWCE.DE/d1.json");
  assert.deepEqual((await loadCache()).data.benchmarkCandles, before.benchmarkCandles);
});

await test("snapshot mismatch: the check succeeds, NEW.DE reads NO DATA, OLD.DE appears nowhere", async () => {
  stubFetch(
    okResponses({
      [PATHS.catalog]: jsonResponse(catalog(["NEW.DE"], "2026-12-09T16:00:00Z")),
      [PATHS.signals]: jsonResponse(signals(["OLD.DE"], { generated_utc: "2026-12-09T15:00:00Z" })),
    }),
  );
  const result = await createDataCheck()();
  const report = parsedReport([
    {
      ticker: "NEW.DE",
      name: "NEW.DE",
      direction: "long",
      openAt: new Date("2026-11-02T09:00:00Z"),
      openPrice: 100,
      volume: 1,
      currentPrice: 110,
      netProfit: 10,
      category: "ETF",
    },
  ]);
  const settings = lotSettings();
  const lotModel = buildLots(report, result.signals, result.catalog, settings);
  assert.equal(lotModel.lots.length, 1);
  assert.equal(lotModel.lots[0].status, STATUS.NO_DATA);
  const cash = availableCash(report, lotModel.parkingLegs);
  const { rows } = buildBuyRows(report, result.signals, result.catalog, settings, lotModel, cash);
  assert.ok(!rows.some((r) => r.ticker === "OLD.DE"));
  assert.ok(!lotModel.lots.some((l) => l.instrument === "OLD.DE"));
});

const LEGACY_STAMP = "2026-12-08T15:00:00Z";
function legacyRecord() {
  return {
    version: 1,
    report: {
      version: 1,
      metadata: { asOf: "2026-12-05T00:00:00.000Z", periodStart: null, periodEnd: null },
      closedTrades: [],
      openLegs: [],
      cashFlows: [],
      taxEntries: [],
      categoryFilter: ["ETF"],
    },
    screener: {
      screener: { generated_utc: LEGACY_STAMP, symbols: {} },
      catalog: catalog(["AAA.DE"], LEGACY_STAMP),
      scanBars: { generated_utc: LEGACY_STAMP, symbols: { "AAA.DE": { d1: [] } } },
      benchmarkCandles: candles(),
      benchmarkCandlesStamp: LEGACY_STAMP,
      failures: [],
      fetchedAt: LEGACY_STAMP,
    },
  };
}

await test("cache: an old record restores with no signals and the candles keep their stamp", async () => {
  idbStore.set(CACHE_KEY, legacyRecord());
  const cached = await loadCache();
  assert.equal(cached.report.categoryFilter[0], "ETF");
  assert.equal(cached.data.signals, null);
  assert.deepEqual(cached.data.benchmarkCandles, candles());
  assert.equal(cached.data.benchmarkCandlesStamp, LEGACY_STAMP);
  assert.ok(!("screener" in cached.data));
  assert.ok(!("scanBars" in cached.data));
});

await test("cache: the next write after an old record drops the screener and scan-bars payloads", async () => {
  idbStore.set(CACHE_KEY, legacyRecord());
  stubFetch(okResponses({ [PATHS.candles]: jsonResponse({}, 500) }));
  await createDataCheck()();
  const raw = idbStore.get(CACHE_KEY);
  assert.deepEqual(Object.keys(raw).sort(), ["data", "report", "version"]);
  assert.ok(!JSON.stringify(raw).includes("scanBars"));
  assert.ok(!("screener" in raw));
  assert.equal(raw.report.categoryFilter[0], "ETF");
  assert.deepEqual(raw.data.benchmarkCandles, candles());
  assert.equal(raw.data.benchmarkCandlesStamp, LEGACY_STAMP);
  assert.equal(raw.data.signals.signal_model_version, 2);
});

await test("cache: a re-import over an old record also drops the old payloads", async () => {
  idbStore.set(CACHE_KEY, legacyRecord());
  await saveReport(parsedReport(), ["ETF"]);
  const raw = idbStore.get(CACHE_KEY);
  assert.ok(!("screener" in raw));
  assert.ok(!JSON.stringify(raw).includes("scanBars"));
  assert.equal(raw.data.benchmarkCandlesStamp, LEGACY_STAMP);
});

await test("cache: a written record holds report, catalog, signals, candles, stamp and fetch time only", async () => {
  await saveReport(parsedReport(), ["ETF"]);
  stubFetch(okResponses());
  await createDataCheck()();
  const raw = idbStore.get(CACHE_KEY);
  assert.deepEqual(Object.keys(raw).sort(), ["data", "report", "version"]);
  assert.deepEqual(Object.keys(raw.data).sort(), [
    "benchmarkCandles",
    "benchmarkCandlesStamp",
    "catalog",
    "fetchedAt",
    "signals",
  ]);
  assert.notEqual(raw.report, null);
});

await test("cache: saveDataBundle without candles keeps the previous candles and stamp", async () => {
  await saveDataBundle({
    catalog: catalog(["AAA.DE"]),
    signals: signals(["AAA.DE"]),
    benchmarkCandles: candles(),
    benchmarkCandlesStamp: "2026-12-09T15:00:00Z",
    fetchedAt: "2026-12-09T15:01:00Z",
  });
  const { bundle } = await saveDataBundle({
    catalog: catalog(["BBB.DE"]),
    signals: signals(["BBB.DE"]),
    fetchedAt: "2026-12-10T15:01:00Z",
  });
  assert.equal(bundle.benchmarkCandlesStamp, "2026-12-09T15:00:00Z");
  assert.deepEqual(bundle.benchmarkCandles, candles());
  assert.equal((await loadCache()).data.fetchedAt, "2026-12-10T15:01:00Z");
});

await test("cache: a re-import replaces the report and keeps the data bundle unchanged", async () => {
  await saveReport(parsedReport(), ["ETF"]);
  stubFetch(okResponses());
  await createDataCheck()();
  const before = (await loadCache()).data;
  const second = parsedReport([
    { ticker: "ZZZ.DE", name: "ZZZ", direction: "long", openAt: new Date("2026-11-01T00:00:00Z"), openPrice: 1, volume: 1 },
  ]);
  await saveReport(second, ["STOCK"]);
  const after = await loadCache();
  assert.deepEqual(after.data, before);
  assert.deepEqual(after.report.categoryFilter, ["STOCK"]);
  assert.equal(after.report.openLegs.length, 1);
  assert.equal(after.report.openLegs[0].ticker, "ZZZ.DE");
});

for (const order of ["report first", "bundle first"]) {
  await test(`cache: concurrent import and check writes both survive (${order})`, async () => {
    const bundle = {
      catalog: catalog(["AAA.DE"]),
      signals: signals(["AAA.DE"]),
      benchmarkCandles: candles(),
      benchmarkCandlesStamp: "2026-12-09T15:00:00Z",
      fetchedAt: "2026-12-09T15:01:00Z",
    };
    const writes = [() => saveReport(parsedReport(), ["ETF"]), () => saveDataBundle(bundle)];
    if (order === "bundle first") writes.reverse();
    await Promise.all(writes.map((w) => w()));
    const cached = await loadCache();
    assert.notEqual(cached.report, null);
    assert.deepEqual(cached.report.categoryFilter, ["ETF"]);
    assert.notEqual(cached.data, null);
    assert.deepEqual(cached.data.signals, bundle.signals);
    assert.equal(cached.data.benchmarkCandlesStamp, "2026-12-09T15:00:00Z");
  });
}

await test("cache: an empty store restores nothing", async () => {
  assert.equal(await loadCache(), null);
});

await test("fetchStrategyData: takes an injected fetch", async () => {
  const seen = [];
  const bundle = await fetchStrategyData(async (url) => {
    seen.push(url);
    return okResponses()[url];
  });
  assert.equal(seen.length, 3);
  assert.equal(bundle.benchmarkCandlesStamp, "2026-12-09T15:00:00Z");
});

if (failures) {
  console.error(`${failures} failed, ${passed} passed`);
  process.exit(1);
}
console.log(`run_reports_data: ${passed} passed`);
