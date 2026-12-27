import { computeAccountXirr, externalFlows, xirr } from "../../web/reports/xirr.js";

let failures = 0;

function fail(msg) {
  failures += 1;
  console.error(`FAIL ${msg}`);
}

function expectEq(label, actual, expected) {
  if (actual !== expected) fail(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function expectPct2(label, actual, expected) {
  if (typeof actual !== "number" || !Number.isFinite(actual)) {
    fail(`${label}: expected ${expected}, got ${JSON.stringify(actual)}`);
    return;
  }
  expectEq(label, actual.toFixed(2), expected);
}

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
  const one = computeAccountXirr(parsedWith([dep(1000, "2025-01-02")], "2026-01-02", 1100));
  expectEq("one deposit reason", one.reason, null);
  expectPct2("one deposit XIRR", one.xirr, "10.00");
}

{
  const two = computeAccountXirr(
    parsedWith([dep(1000, "2025-01-02"), dep(1000, "2026-01-02")], "2027-01-02", 2310)
  );
  expectPct2("two deposits XIRR", two.xirr, "10.00");
}

{
  const flat = computeAccountXirr(parsedWith([dep(1000, "2025-01-02")], "2026-01-02", 1000));
  expectEq("flat reason", flat.reason, null);
  expectPct2("flat XIRR", flat.xirr, "0.00");
  expectEq("flat XIRR not negative zero", Object.is(Number(flat.xirr.toFixed(2)), -0), false);
}

{
  const res = computeAccountXirr(
    parsedWith([dep(1000, "2025-01-02")], "2026-01-02", null, "Open Positions value header not found")
  );
  expectEq("equity undeterminable xirr", res.xirr, null);
  expectEq("equity undeterminable reason", res.reason, "Open Positions value header not found");
}

{
  const res = computeAccountXirr(parsedWith([dep(1000, "2026-01-02")], "2026-01-02", 1000));
  expectEq("zero elapsed xirr", res.xirr, null);
  expectEq("zero elapsed reason", res.reason, "less than one day between the first deposit and the as-of date");
}

{
  const res = computeAccountXirr(parsedWith([dep(1000, "2025-01-02")], "2026-01-02", -50));
  expectEq("negative equity xirr", res.xirr, null);
  expectEq("negative equity reason", res.reason, "no rate solves the flows");
}

{
  const res = computeAccountXirr(
    parsedWith([row("Stock purchase", -1, "2025-01-03T09:00:00Z")], "2026-01-02", 1000)
  );
  expectEq("flows reason propagates", res.reason, "no deposits in the report");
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

{
  const res = computeAccountXirr(parsedWith([dep(1000, "2025-01-02")], "2026-01-02", 1050, "Open Positions value header not found"));
  expectEq("flagged equity with a number: xirr", res.xirr, null);
  expectEq("flagged equity with a number: reason", res.reason, "Open Positions value header not found");
}

{
  const res = computeAccountXirr(parsedWith([dep(1000, "2025-01-02")], "2026-01-02", null, true));
  expectEq("non-text equity flag: reason", res.reason, "account equity is undeterminable");
}

{
  const res = computeAccountXirr(parsedWith([dep(1000, "2025-01-02"), wd(-500, "2026-01-02")], "2027-01-02", 660));
  expectEq("withdrawal XIRR reason", res.reason, null);
  expectPct2("withdrawal XIRR", res.xirr, "10.00");
}

{
  const res = externalFlows([wd(-100, "2025-02-10"), dep(1000, "2025-02-12")]);
  expectEq("withdrawal before first deposit reason", res.reason, "report does not start at the account's first deposit");
}

{
  const res = computeAccountXirr(parsedWith([dep(500, "2025-01-02"), dep(500, "2025-01-02")], "2026-01-02", 1100));
  expectPct2("same-date deposits add", res.xirr, "10.00");
}

{
  const parsed = { metadata: { asOf: null, equity: 1050, equityUndeterminable: null }, cashFlows: [dep(1000, "2025-01-02")] };
  const res = computeAccountXirr(parsed);
  expectEq("no as-of: xirr", res.xirr, null);
  expectEq("no as-of: reason", res.reason, "report has no as-of date");
}

for (const [label, extra] of [
  ["open leg before first deposit", { openLegs: [{ ticker: "OLD.DE", openAt: new Date("2024-03-01T09:00:00Z") }] }],
  ["closed trade before first deposit", { closedTrades: [{ ticker: "OLD.DE", openAt: new Date("2024-03-01T09:00:00Z") }] }],
]) {
  const parsed = {
    ...parsedWith([dep(10000, "2025-06-02"), row("Stock purchase", -500, "2025-06-03T09:00:00Z")], "2025-12-01", 16000),
    ...extra,
  };
  const res = computeAccountXirr(parsed);
  expectEq(`${label}: xirr`, res.xirr, null);
  expectEq(`${label}: reason`, res.reason, "report does not start at the account's first deposit");
}

{
  const parsed = {
    ...parsedWith([dep(10000, "2025-06-02")], "2025-12-01", 16000),
    openLegs: [{ ticker: "NEW.DE", openAt: new Date("2025-06-02T12:00:00Z") }],
    closedTrades: [{ ticker: "NEW.DE", openAt: null }],
  };
  expectEq("leg opened on the first deposit date is accepted", computeAccountXirr(parsed).reason, null);
}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("all reports XIRR checks pass");
