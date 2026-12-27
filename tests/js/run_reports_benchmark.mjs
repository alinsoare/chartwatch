import { computeBenchmark, externalFlows, xirr } from "../../web/reports/benchmark.js";

let failures = 0;

function fail(msg) {
  failures += 1;
  console.error(`FAIL ${msg}`);
}

function expectEq(label, actual, expected) {
  if (actual !== expected) fail(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function expectClose(label, actual, expected, tol = 1e-6) {
  if (typeof actual !== "number" || !Number.isFinite(actual) || Math.abs(actual - expected) > tol) {
    fail(`${label}: expected ${expected}, got ${JSON.stringify(actual)}`);
  }
}

function expectPct2(label, actual, expected) {
  if (typeof actual !== "number" || !Number.isFinite(actual)) {
    fail(`${label}: expected ${expected}, got ${JSON.stringify(actual)}`);
    return;
  }
  expectEq(label, actual.toFixed(2), expected);
}

const settings = { benchmarkTicker: "VWCE.DE", benchmarkMaxCloseGapDays: 7 };

const row = (type, amount, iso) => ({
  type,
  ticker: "",
  amount,
  comment: "",
  time: iso == null ? null : new Date(iso),
});
const dep = (amount, day) => row("Deposit", amount, `${day}T10:00:00Z`);
const wd = (amount, day) => row("Withdrawal", amount, `${day}T10:00:00Z`);

function parsedWith(cashFlows, asOfDay, equity, equityUndeterminable = null) {
  return {
    metadata: { asOf: new Date(`${asOfDay}T00:00:00Z`), equity, equityUndeterminable },
    cashFlows,
  };
}

const candle = (day, close) => ({
  time: Date.UTC(...day.split("-").map((v, i) => (i === 1 ? Number(v) - 1 : Number(v)))) / 1000,
  open: close,
  high: close,
  low: close,
  close,
  volume: 1,
});
const payload = (...pairs) => ({ symbol: "VWCE.DE", timeframe: "d1", candles: pairs.map(([d, c]) => candle(d, c)) });

// Flow classification
{
  const res = externalFlows([
    row("Deposit", 2000, "2025-03-03T09:00:00Z"),
    row("Stock purchase", -500, "2025-03-04T09:00:00Z"),
    row("RO tax", -0.25, "2025-03-05T09:00:00Z"),
    row("Free funds interest", 1.2, "2025-03-31T09:00:00Z"),
    row("Withdrawal", -300, "2025-04-01T09:00:00Z"),
  ]);
  expectEq("classification reason", res.reason, null);
  expectEq("classification count", res.flows?.length, 2);
  expectEq("classification flow 1 date", res.flows?.[0]?.date, "2025-03-03");
  expectEq("classification flow 1 amount", res.flows?.[0]?.amount, 2000);
  expectEq("classification flow 2 date", res.flows?.[1]?.date, "2025-04-01");
  expectEq("classification flow 2 amount", res.flows?.[1]?.amount, -300);
}

{
  const res = externalFlows([wd(-500, "2025-01-02"), row("Stock purchase", -100, "2025-01-03T09:00:00Z")]);
  expectEq("withdrawals without a deposit: flows", res.flows, null);
  expectEq("withdrawals without a deposit: reason", res.reason, "no deposits in the report");
}

{
  const res = externalFlows([row("IKE DEPOSIT", 500, "2025-03-03T09:00:00Z")]);
  expectEq("case-insensitive reason", res.reason, null);
  expectEq("case-insensitive count", res.flows?.length, 1);
}

{
  const res = externalFlows([row("Deposit", 100, "2025-03-03T23:30:00Z")]);
  expectEq("flow dated by UTC calendar date", res.flows?.[0]?.date, "2025-03-03");
}

{
  const res = externalFlows([row("Stock purchase", -500, "2025-03-04T09:00:00Z"), row("RO tax", -1, "2025-03-05T09:00:00Z")]);
  expectEq("no deposits reason", res.reason, "no deposits in the report");
}

{
  const res = externalFlows([dep(1000, "2025-01-02"), row("Deposit", 500, null)]);
  expectEq("dateless deposit reason", res.reason, "deposit or withdrawal row without a date or amount");
}

{
  const res = externalFlows([dep(1000, "2025-01-02"), row("Deposit", null, "2025-02-02T10:00:00Z")]);
  expectEq("amountless deposit reason", res.reason, "deposit or withdrawal row without a date or amount");
}

{
  const res = externalFlows([row("Stock purchase", -100, "2025-02-10T09:00:00Z"), dep(1000, "2025-02-12")]);
  expectEq("report after first deposit reason", res.reason, "report does not start at the account's first deposit");
}

// XIRR
{
  const one = computeBenchmark(parsedWith([dep(1000, "2025-01-02")], "2026-01-02", 1100), null, null, settings);
  expectEq("one deposit reason", one.account.reason, null);
  expectPct2("one deposit XIRR", one.account.xirr, "10.00");
}

{
  const two = computeBenchmark(
    parsedWith([dep(1000, "2025-01-02"), dep(1000, "2026-01-02")], "2027-01-02", 2310),
    null,
    null,
    settings,
  );
  expectPct2("two deposits XIRR", two.account.xirr, "10.00");
}

{
  const flat = computeBenchmark(parsedWith([dep(1000, "2025-01-02")], "2026-01-02", 1000), null, null, settings);
  expectEq("flat reason", flat.account.reason, null);
  expectPct2("flat XIRR", flat.account.xirr, "0.00");
  expectEq("flat XIRR not negative zero", Object.is(Number(flat.account.xirr.toFixed(2)), -0), false);
}

{
  const res = computeBenchmark(
    parsedWith([dep(1000, "2025-01-02")], "2026-01-02", null, "Open Positions value header not found"),
    null,
    null,
    settings,
  );
  expectEq("equity undeterminable xirr", res.account.xirr, null);
  expectEq("equity undeterminable reason", res.account.reason, "Open Positions value header not found");
}

{
  const res = computeBenchmark(parsedWith([dep(1000, "2026-01-02")], "2026-01-02", 1000), null, null, settings);
  expectEq("zero elapsed xirr", res.account.xirr, null);
  expectEq("zero elapsed reason", res.account.reason, "less than one day between the first deposit and the as-of date");
}

{
  const res = computeBenchmark(parsedWith([dep(1000, "2025-01-02")], "2026-01-02", -50), null, null, settings);
  expectEq("negative equity xirr", res.account.xirr, null);
  expectEq("negative equity reason", res.account.reason, "no rate solves the flows");
}

{
  const res = computeBenchmark(
    parsedWith([row("Stock purchase", -1, "2025-01-03T09:00:00Z")], "2026-01-02", 1000),
    null,
    null,
    settings,
  );
  expectEq("flows reason propagates", res.account.reason, "no deposits in the report");
}

{
  const direct = xirr([
    { date: "2025-01-02", amount: -1000 },
    { date: "2026-01-02", amount: 1100 },
  ]);
  expectPct2("xirr direct", direct.xirr, "10.00");
  const none = xirr([
    { date: "2025-01-02", amount: -1000 },
    { date: "2026-01-02", amount: -50 },
  ]);
  expectEq("xirr direct no solution", none.xirr, null);
  expectEq("xirr direct no solution reason", none.reason, "no rate solves the flows");
}

// Benchmark
const yearCandles = payload(["2025-01-02", 100], ["2026-01-02", 110]);
const yearStamp = "2026-01-03T15:00:00Z";

{
  const res = computeBenchmark(parsedWith([dep(1000, "2025-01-02")], "2026-01-02", 1050), yearCandles, yearStamp, settings);
  expectPct2("behind: account XIRR", res.account.xirr, "5.00");
  expectPct2("behind: benchmark XIRR", res.benchmark.xirr, "10.00");
  expectEq("behind: benchmark reason", res.benchmark.reason, null);
  expectClose("behind: benchmark value", res.benchmark.value, 1100);
  expectClose("behind: gap", res.gapEur, -50);
  expectEq("behind: gap reason", res.gapReason, null);
}

{
  const res = computeBenchmark(
    parsedWith([dep(1000, "2025-01-04")], "2025-01-06", 990),
    payload(["2025-01-03", 101], ["2025-01-06", 99]),
    "2025-01-07T15:00:00Z",
    settings,
  );
  expectClose("weekend deposit priced at previous close", res.benchmark.value, (1000 / 101) * 99);
}

{
  const res = computeBenchmark(
    parsedWith([dep(1000, "2025-01-02")], "2026-01-02", null, "Open Positions value header not found"),
    yearCandles,
    yearStamp,
    settings,
  );
  expectPct2("equity undeterminable keeps benchmark XIRR", res.benchmark.xirr, "10.00");
  expectClose("equity undeterminable keeps benchmark value", res.benchmark.value, 1100);
  expectEq("equity undeterminable account xirr", res.account.xirr, null);
  expectEq("equity undeterminable gap", res.gapEur, null);
  expectEq("equity undeterminable gap reason", res.gapReason, "Open Positions value header not found");
}

{
  const res = computeBenchmark(
    parsedWith([dep(1000, "2025-01-02")], "2026-01-02", 1050, "Open Positions value header not found"),
    yearCandles,
    yearStamp,
    settings,
  );
  expectEq("flagged equity with a number: account xirr", res.account.xirr, null);
  expectEq("flagged equity with a number: account reason", res.account.reason, "Open Positions value header not found");
  expectEq("flagged equity with a number: gap", res.gapEur, null);
  expectEq("flagged equity with a number: gap reason", res.gapReason, "Open Positions value header not found");
}

{
  const res = computeBenchmark(parsedWith([dep(1000, "2025-01-02")], "2026-01-02", null, true), yearCandles, yearStamp, settings);
  expectEq("non-text equity flag: account reason", res.account.reason, "account equity is undeterminable");
  expectEq("non-text equity flag: gap reason", res.gapReason, "account equity is undeterminable");
}

for (const [label, candles] of [
  ["no candles", undefined],
  ["null candles", null],
  ["no candles array", { symbol: "VWCE.DE", timeframe: "d1" }],
  ["non-positive close", payload(["2025-01-02", 100], ["2026-01-02", 0])],
  ["candle time beyond the Date range", { candles: [...yearCandles.candles, { time: 1e20, close: 120 }] }],
]) {
  const res = computeBenchmark(parsedWith([dep(1000, "2025-01-02")], "2026-01-02", 1050), candles, yearStamp, settings);
  expectEq(`${label}: benchmark xirr`, res.benchmark.xirr, null);
  expectEq(`${label}: benchmark value`, res.benchmark.value, null);
  expectEq(`${label}: benchmark reason`, res.benchmark.reason, "benchmark closes unavailable");
  expectEq(`${label}: gap`, res.gapEur, null);
  expectEq(`${label}: gap reason`, res.gapReason, "benchmark closes unavailable");
  expectPct2(`${label}: account xirr still computed`, res.account.xirr, "5.00");
}

{
  const res = computeBenchmark(
    parsedWith([dep(1000, "2025-01-02")], "2026-12-08", 1050),
    payload(["2025-01-02", 100], ["2026-12-07", 110], ["2026-12-08", 100]),
    "2026-12-08T15:00:00Z",
    settings,
  );
  expectEq("forming candle: reason", res.benchmark.reason, null);
  expectClose("forming as-of candle ignored", res.benchmark.value, 1100);
}

for (const stamp of [null, undefined, "not a time"]) {
  const res = computeBenchmark(parsedWith([dep(1000, "2025-01-02")], "2026-01-02", 1050), yearCandles, stamp, settings);
  expectEq(`stamp ${stamp}: benchmark xirr`, res.benchmark.xirr, null);
  expectEq(`stamp ${stamp}: benchmark reason`, res.benchmark.reason, "benchmark snapshot time unknown");
  expectEq(`stamp ${stamp}: gap`, res.gapEur, null);
  expectEq(`stamp ${stamp}: gap reason`, res.gapReason, "benchmark snapshot time unknown");
  expectPct2(`stamp ${stamp}: account xirr still computed`, res.account.xirr, "5.00");
}

{
  // Kept candles carry their own 2026-12-08 stamp; a newer catalog stamp is not passed in.
  const kept = payload(["2025-01-02", 100], ["2026-12-07", 110], ["2026-12-08", 100]);
  const res = computeBenchmark(parsedWith([dep(1000, "2025-01-02")], "2026-12-09", 1050), kept, "2026-12-08T15:00:00Z", settings);
  expectClose("kept candles judged against their own stamp", res.benchmark.value, 1100);
  const newer = computeBenchmark(parsedWith([dep(1000, "2025-01-02")], "2026-12-09", 1050), kept, "2026-12-09T15:00:00Z", settings);
  expectClose("a newer stamp would admit the 2026-12-08 candle", newer.benchmark.value, 1000);
}

{
  // Candles cached with a scan-bars stamp and no signals artifact are judged against that stamp as-is.
  const legacy = payload(["2025-01-02", 100], ["2026-12-07", 110], ["2026-12-08", 100]);
  const res = computeBenchmark(parsedWith([dep(1000, "2025-01-02")], "2026-12-08", 1050), legacy, "2026-12-08T06:30:00Z", settings);
  expectEq("pre-change stamp: reason", res.benchmark.reason, null);
  expectClose("pre-change stamp: forming candle ignored", res.benchmark.value, 1100);
}

{
  const res = computeBenchmark(
    parsedWith([dep(1000, "2019-01-10")], "2020-01-10", 1050),
    payload(["2019-07-25", 100], ["2020-01-10", 110]),
    "2020-01-11T15:00:00Z",
    settings,
  );
  expectEq("deposit before first candle: xirr", res.benchmark.xirr, null);
  expectEq("deposit before first candle: reason", res.benchmark.reason, "VWCE.DE closes start 2019-07-25");
  expectEq("deposit before first candle: gap", res.gapEur, null);
}

{
  const res = computeBenchmark(
    parsedWith([dep(1000, "2025-01-20")], "2026-01-02", 1050),
    payload(["2025-01-09", 100], ["2026-01-02", 110]),
    yearStamp,
    settings,
  );
  expectEq("close gap: xirr", res.benchmark.xirr, null);
  expectEq("close gap: reason", res.benchmark.reason, "no VWCE.DE close within 7 days before 2025-01-20");
}

{
  const res = computeBenchmark(
    parsedWith([dep(1000, "2025-01-16")], "2026-01-02", 1050),
    payload(["2025-01-09", 100], ["2026-01-02", 110]),
    yearStamp,
    settings,
  );
  expectEq("close exactly 7 days before is accepted", res.benchmark.reason, null);
}

{
  const res = computeBenchmark(
    parsedWith([dep(1000, "2025-01-02"), wd(-600, "2025-02-03")], "2026-01-02", 500),
    payload(["2025-01-02", 100], ["2025-02-03", 50], ["2026-01-02", 110]),
    yearStamp,
    settings,
  );
  expectEq("withdrawal over holding: xirr", res.benchmark.xirr, null);
  expectEq("withdrawal over holding: value", res.benchmark.value, null);
  expectEq(
    "withdrawal over holding: reason",
    res.benchmark.reason,
    "benchmark holding cannot cover the withdrawal on 2025-02-03",
  );
}

{
  const res = computeBenchmark(
    parsedWith([dep(1000, "2025-01-02"), wd(-400, "2025-02-03")], "2026-01-02", 700),
    payload(["2025-01-02", 100], ["2025-02-03", 50], ["2026-01-02", 110]),
    yearStamp,
    settings,
  );
  expectClose("withdrawal sells units at that close", res.benchmark.value, 2 * 110);
}

{
  const res = computeBenchmark(
    parsedWith([dep(1000, "2025-01-02"), wd(-500, "2026-01-02")], "2027-01-02", 660),
    null,
    null,
    settings,
  );
  expectEq("withdrawal account XIRR reason", res.account.reason, null);
  expectPct2("withdrawal account XIRR", res.account.xirr, "10.00");
}

{
  const res = externalFlows([wd(-100, "2025-02-10"), dep(1000, "2025-02-12")]);
  expectEq("withdrawal before first deposit reason", res.reason, "report does not start at the account's first deposit");
}

{
  const res = computeBenchmark(parsedWith([dep(1000, "2026-01-02")], "2026-01-02", 1000), yearCandles, yearStamp, settings);
  expectEq("benchmark zero elapsed xirr", res.benchmark.xirr, null);
  expectEq("benchmark zero elapsed reason", res.benchmark.reason, "less than one day between the first deposit and the as-of date");
}

{
  const res = computeBenchmark(
    parsedWith([dep(500, "2025-01-02"), dep(500, "2025-01-02")], "2026-01-02", 1100),
    yearCandles,
    yearStamp,
    settings,
  );
  expectPct2("same-date deposits add: account XIRR", res.account.xirr, "10.00");
  expectPct2("same-date deposits add: benchmark XIRR", res.benchmark.xirr, "10.00");
  expectClose("same-date deposits add: benchmark value", res.benchmark.value, 1100);
}

{
  const parsed = { metadata: { asOf: null, equity: 1050, equityUndeterminable: null }, cashFlows: [dep(1000, "2025-01-02")] };
  const res = computeBenchmark(parsed, yearCandles, yearStamp, settings);
  expectEq("no as-of: account xirr", res.account.xirr, null);
  expectEq("no as-of: account reason", res.account.reason, "report has no as-of date");
  expectEq("no as-of: benchmark value", res.benchmark.value, null);
  expectEq("no as-of: benchmark reason", res.benchmark.reason, "report has no as-of date");
  expectEq("no as-of: gap", res.gapEur, null);
  expectEq("no as-of: gap reason", res.gapReason, "report has no as-of date");
}

for (const [label, bad] of [
  ["non-finite close gap", { benchmarkTicker: "VWCE.DE", benchmarkMaxCloseGapDays: undefined }],
  ["NaN close gap", { benchmarkTicker: "VWCE.DE", benchmarkMaxCloseGapDays: NaN }],
  ["negative close gap", { benchmarkTicker: "VWCE.DE", benchmarkMaxCloseGapDays: -1 }],
  ["empty ticker", { benchmarkTicker: "", benchmarkMaxCloseGapDays: 7 }],
]) {
  const res = computeBenchmark(parsedWith([dep(1000, "2025-01-02")], "2026-01-02", 1050), yearCandles, yearStamp, bad);
  expectEq(`${label}: benchmark xirr`, res.benchmark.xirr, null);
  expectEq(`${label}: benchmark value`, res.benchmark.value, null);
  expectEq(`${label}: benchmark reason`, res.benchmark.reason, "benchmark settings missing");
  const noData = computeBenchmark(parsedWith([dep(1000, "2025-01-02")], "2026-01-02", 1050), null, null, bad);
  expectEq(`${label}: settings reason wins over missing closes and stamp`, noData.benchmark.reason, "benchmark settings missing");
  expectEq(`${label}: gap`, res.gapEur, null);
  expectPct2(`${label}: account xirr still computed`, res.account.xirr, "5.00");
}

for (const [label, extra] of [
  ["open leg before first deposit", { openLegs: [{ ticker: "OLD.DE", openAt: new Date("2024-03-01T09:00:00Z") }] }],
  ["closed trade before first deposit", { closedTrades: [{ ticker: "OLD.DE", openAt: new Date("2024-03-01T09:00:00Z") }] }],
]) {
  const parsed = {
    ...parsedWith([dep(10000, "2025-06-02"), row("Stock purchase", -500, "2025-06-03T09:00:00Z")], "2025-12-01", 16000),
    ...extra,
  };
  const res = computeBenchmark(
    parsed,
    payload(["2025-06-02", 100], ["2025-11-28", 105]),
    "2025-12-01T15:00:00Z",
    settings,
  );
  const reason = "report does not start at the account's first deposit";
  expectEq(`${label}: account xirr`, res.account.xirr, null);
  expectEq(`${label}: account reason`, res.account.reason, reason);
  expectEq(`${label}: benchmark xirr`, res.benchmark.xirr, null);
  expectEq(`${label}: benchmark value`, res.benchmark.value, null);
  expectEq(`${label}: benchmark reason`, res.benchmark.reason, reason);
  expectEq(`${label}: gap`, res.gapEur, null);
  expectEq(`${label}: gap reason`, res.gapReason, reason);
}

{
  const parsed = {
    ...parsedWith([dep(10000, "2025-06-02")], "2025-12-01", 16000),
    openLegs: [{ ticker: "NEW.DE", openAt: new Date("2025-06-02T12:00:00Z") }],
    closedTrades: [{ ticker: "NEW.DE", openAt: null }],
  };
  const res = computeBenchmark(parsed, null, null, settings);
  expectEq("leg opened on the first deposit date is accepted", res.account.reason, null);
}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("all reports benchmark checks pass");
