import { grossMoveFromNetRate, netProfitFromGross } from "../../web/reports/settings.js";
import { computeLadders } from "../../web/reports/ladder.js";
import { computeRankings } from "../../web/reports/rank.js";
import { visibleTpLevels } from "../../web/reports/render.js";

let failures = 0;

function fail(msg) {
  failures += 1;
  console.error(`FAIL ${msg}`);
}

function near(a, b, eps = 1e-6) {
  return a != null && Math.abs(a - b) < eps;
}

function show(x) {
  return JSON.stringify(x);
}

const gross5 = grossMoveFromNetRate(5);
if (Math.abs(gross5 - 0.05555555555555556) > 1e-12) {
  fail(`gross move from 5% net: ${gross5}`);
}

const mockLevels = [1, 2, 3].map((rung) => ({ rung }));
function visibleRungs(active) {
  return visibleTpLevels(mockLevels, active).map((l) => l.rung);
}
if (show(visibleRungs(2)) !== "[2,3]") fail(`R2 visible rungs: ${visibleRungs(2)}`);
if (show(visibleRungs(1)) !== "[1,2]") fail(`R1 visible rungs: ${visibleRungs(1)}`);
if (show(visibleRungs(3)) !== "[3]") fail(`R3 visible rungs: ${visibleRungs(3)}`);

const asOf = new Date("2026-08-14T00:00:00Z");
const BASE_DATE = "2026-08-01T00:00:00Z";
const R2_DATE = "2026-08-05T00:00:00Z";
const R3_DATE = "2026-08-10T00:00:00Z";

function metaFor(equity) {
  return { asOf, equity, equityUndeterminable: null, freeCash: 0, openPositionValue: equity };
}

function project(legSpecs, price, metadata, extraLegs = []) {
  const openLegs = legSpecs.map(([volume, openPrice, openAt, direction = "long"], i) => ({
    ticker: "FTGA.DE",
    name: "Ftga",
    category: "ETF",
    direction,
    positionId: String(i + 1),
    volume,
    openPrice,
    currentPrice: price,
    openAt: openAt == null ? null : new Date(openAt),
    netProfit: price == null ? null : volume * (price - openPrice),
  }));
  const parsed = { metadata, closedTrades: [], openLegs: [...openLegs, ...extraLegs] };
  return computeLadders(parsed, computeRankings(parsed));
}

function ladderFor(legSpecs, price, equity = 10000) {
  return project(legSpecs, price, metaFor(equity)).find((l) => l.ticker === "FTGA.DE");
}

function sameTriggers(actual, expected) {
  return (
    Array.isArray(actual) &&
    actual.length === expected.length &&
    expected.every((e, i) => (e == null ? actual[i] == null : near(actual[i], e)))
  );
}

function cumulatives(lad) {
  return (lad?.levels ?? []).map((l) => l.cumulativeEur);
}

function amounts(lad) {
  const cum = cumulatives(lad);
  return cum.map((c, i) => c - (cum[i - 1] ?? 0));
}

function sameNumbers(actual, expected) {
  return actual.length === expected.length && expected.every((e, i) => near(actual[i], e));
}

const baseLeg = [80, 10, BASE_DATE];
const r2Leg = [200, 6.5, R2_DATE];

// Amounts follow equity.
const r1 = ladderFor([baseLeg], 10);
if (!sameNumbers(amounts(r1), [800, 1300, 2100])) fail(`amounts at 10,000: ${show(amounts(r1))}`);
if (!sameNumbers(cumulatives(r1), [800, 2100, 4200])) fail(`cumulative at 10,000: ${show(cumulatives(r1))}`);
if (!near(r1.maxLadderBudgetEur, 4200)) fail(`budget at 10,000: ${r1.maxLadderBudgetEur}`);

// A new report resizes the rungs.
const r1Double = ladderFor([baseLeg], 10, 20000);
if (!sameNumbers(amounts(r1Double), [1600, 2600, 4200])) fail(`amounts at 20,000: ${show(amounts(r1Double))}`);
if (!sameNumbers(cumulatives(r1Double), [1600, 4200, 8400])) fail(`cumulative at 20,000: ${show(cumulatives(r1Double))}`);

// Three levels, one basis each; plan nets 64/105/126.
const r2 = ladderFor([baseLeg, r2Leg], 6.5);
if (r2.activeRung !== 2) fail(`2100 invested at 10,000 is R2: ${r2.activeRung}`);
if (r2.levels?.length !== 3) fail(`three levels: ${r2.levels?.length}`);
if (show((r2.levels ?? []).map((l) => l.basis)) !== show(["staged-plan", "current-position", "staged-plan"])) {
  fail(`bases: ${show((r2.levels ?? []).map((l) => l.basis))}`);
}
if (!near(r2.levels?.[0]?.netProfitEur, 64)) fail(`R1 plan net: ${r2.levels?.[0]?.netProfitEur}`);
if (!near(r2.levels?.[2]?.netProfitEur, 126)) fail(`R3 plan net: ${r2.levels?.[2]?.netProfitEur}`);
if (!near(r1.levels?.[1]?.netProfitEur, 105)) fail(`R2 plan net: ${r1.levels?.[1]?.netProfitEur}`);
if (r2.levels?.[1]?.distanceToTarget == null || r2.levels?.[0]?.distanceToTarget != null || r2.levels?.[2]?.distanceToTarget != null) {
  fail("only the active rung reports a distance to target");
}

// Higher equity demotes, lower equity promotes.
const demoted = ladderFor([baseLeg, r2Leg], 6.5, 10100);
if (demoted.activeRung !== 1) fail(`2100 invested at 10,100 is R1: ${demoted.activeRung}`);
if (demoted.recommendation?.tier !== 2 || !near(demoted.recommendation?.shortfallEur, 21)) {
  fail(`at 10,100 recommends R2 short 21: ${show(demoted.recommendation)}`);
}
const promoted = ladderFor([baseLeg, r2Leg], 6.5, 5000);
if (promoted.activeRung !== 3) fail(`2100 invested at 5,000 is R3: ${promoted.activeRung}`);
if (promoted.recommendation != null) fail(`R3 at 5,000 recommends nothing: ${show(promoted.recommendation)}`);

// Undeterminable equity projects nothing.
function assertUndeterminable(lad, reason, label) {
  if (!lad) return fail(`${label}: no ladder`);
  if (!lad.flags.includes("rung-sizing-undeterminable")) fail(`${label}: flag missing ${show(lad.flags)}`);
  if (lad.sizingReason !== reason) fail(`${label}: reason ${show(lad.sizingReason)}`);
  if (lad.unsupported !== true) fail(`${label}: not unsupported`);
  if (lad.levels != null && lad.levels.length !== 0) fail(`${label}: has levels`);
  if (lad.activeRung != null) fail(`${label}: has active rung ${lad.activeRung}`);
  if (lad.recommendation != null) fail(`${label}: has recommendation`);
  if (lad.exit != null) fail(`${label}: has exit status`);
  for (const f of lad.flags) {
    if (/^(trigger-hit-|recommend-R|min-net-profit-floor|over-budget)/.test(f)) {
      fail(`${label}: projection flag ${f}`);
    }
  }
}

const undetMeta = { asOf, equity: null, equityUndeterminable: "open position value missing" };
const undet = project([baseLeg, r2Leg], 5.0, undetMeta).find((l) => l.ticker === "FTGA.DE");
assertUndeterminable(undet, "open position value missing", "undeterminable equity");
if (!near(undet?.invested, 2100)) fail(`undeterminable keeps invested: ${undet?.invested}`);
if (!near(undet?.currentPrice, 5)) fail(`undeterminable keeps current price: ${undet?.currentPrice}`);
if (!undet?.flags.includes("equity-cap-unenforceable")) fail(`undeterminable keeps equity-cap-unenforceable: ${show(undet?.flags)}`);
if (!near(undet?.ageDays, 13)) fail(`undeterminable keeps age: ${undet?.ageDays}`);

const nullEquity = project([baseLeg], 10, { asOf, equity: null, equityUndeterminable: null }).find(
  (l) => l.ticker === "FTGA.DE",
);
if (!nullEquity?.flags.includes("rung-sizing-undeterminable") || !nullEquity?.sizingReason) {
  fail(`absent equity is undeterminable with a reason: ${show(nullEquity?.flags)} ${show(nullEquity?.sizingReason)}`);
}
if (nullEquity?.levels?.length) fail("absent equity projects no levels");
if (!nullEquity?.flags.includes("equity-cap-unenforceable")) fail(`absent equity flags equity-cap-unenforceable: ${show(nullEquity?.flags)}`);

const zero = ladderFor([baseLeg], 10, 0);
assertUndeterminable(zero, "account equity is not positive", "zero equity");
if (zero?.flags.includes("equity-cap-unenforceable")) fail("non-positive equity is determinable, no equity-cap-unenforceable");
const negative = ladderFor([baseLeg], 10, -50);
assertUndeterminable(negative, "account equity is not positive", "negative equity");

const assumed = project(
  [
    [10, 18, BASE_DATE, "unknown"],
    [5, 20, R2_DATE, "unknown"],
  ],
  19,
  undetMeta,
).find((l) => l.ticker === "FTGA.DE");
assertUndeterminable(assumed, "open position value missing", "assumed-direction undeterminable");
if (show([...(assumed?.flags ?? [])].sort()) !== show(["assumed-direction", "equity-cap-unenforceable", "rung-sizing-undeterminable"])) {
  fail(`assumed undeterminable flags: ${show(assumed?.flags)}`);
}
if (!near(assumed?.invested, 280)) fail(`assumed invested: ${assumed?.invested}`);
if (!near(assumed?.unrealized, 5)) fail(`assumed unrealized: ${assumed?.unrealized}`);
if (!near(assumed?.blendedAverage, 280 / 15)) fail(`assumed blended: ${assumed?.blendedAverage}`);
if (!near(assumed?.marketValue, 285)) fail(`assumed market value: ${assumed?.marketValue}`);
if (assumed?.legs?.length !== 2) fail("assumed keeps legs");

const shortLeg = {
  ticker: "SHRT.DE",
  name: "Short",
  category: "ETF",
  direction: "short",
  positionId: "9",
  volume: 5,
  openPrice: 10,
  currentPrice: 9,
  openAt: new Date(BASE_DATE),
  netProfit: 5,
};
const withShort = project([baseLeg], 10, undetMeta, [shortLeg]);
const shortLad = withShort.find((l) => l.ticker === "SHRT.DE");
if (show(shortLad?.flags) !== show(["short-unsupported"])) fail(`short unaffected: ${show(shortLad?.flags)}`);

// Whole-share tolerance.
const tol = ladderFor([baseLeg, [171, 7.6, R2_DATE]], 7.6);
if (tol.activeRung !== 2 || !near(tol.anchorDrawdown, -24)) {
  fail(`171 @ 7.6 reaches R2 anchored at -24: ${tol.activeRung} ${tol.anchorDrawdown}`);
}
if (tol.recommendation != null) fail(`171 @ 7.6 recommends nothing: ${show(tol.recommendation)}`);

const shortOne = ladderFor([baseLeg, [170, 7.6, R2_DATE]], 7.6);
if (shortOne.activeRung !== 1) fail(`170 @ 7.6 stays R1: ${shortOne.activeRung}`);
if (shortOne.levels?.[1]?.planState !== "due") fail(`170 @ 7.6 R2 due: ${shortOne.levels?.[1]?.planState}`);
if (shortOne.recommendation?.tier !== 2 || !near(shortOne.recommendation?.shortfallEur, 8)) {
  fail(`170 @ 7.6 recommends R2 short 8: ${show(shortOne.recommendation)}`);
}

const unpriced = ladderFor([baseLeg, [171, 7.6, R2_DATE]], null);
if (unpriced.activeRung !== 1) fail(`unknown price uses the exact tier: ${unpriced.activeRung}`);
if (unpriced.levels?.[1]?.planState === "due" || unpriced.levels?.[1]?.planState === "filled") {
  fail(`unknown price R2 plan state: ${unpriced.levels?.[1]?.planState}`);
}
const unpricedR1 = ladderFor([baseLeg], null);
for (const k of [1, 2]) {
  if (unpricedR1.levels?.[k]?.planState !== "awaiting trigger") {
    fail(`unknown price never due R${k + 1}: ${unpricedR1.levels?.[k]?.planState}`);
  }
}

// Anchor leg found with the one-share tolerance.
const anchored = ladderFor([baseLeg, [171, 7.6, R2_DATE], [10, 7.0, R3_DATE]], 7.0);
if (anchored.activeRung !== 2 || !near(anchored.anchorDrawdown, -24)) {
  fail(`third leg keeps anchor -24: ${anchored.activeRung} ${anchored.anchorDrawdown}`);
}
if (!near(anchored.effectiveTriggers?.[2], -38.6)) fail(`R3 effective -38.6: ${show(anchored.effectiveTriggers)}`);

// Escalation.
const oldBase = [80, 10, new Date(asOf.getTime() - 100 * 86400000).toISOString()];
const escalated = ladderFor([oldBase], 10);
if (escalated.periodsHeld !== 4) fail(`100 days is 4 periods: ${escalated.periodsHeld}`);
if (!near(escalated.levels?.[2]?.effectiveNetPct, 4) || escalated.levels?.[2]?.escalated !== true) {
  fail(`R3 escalated to 4: ${show(escalated.levels?.[2])}`);
}
for (const [k, pct] of [[0, 8], [1, 5]]) {
  const lvl = escalated.levels?.[k];
  if (!near(lvl?.effectiveNetPct, pct) || lvl?.escalated !== false) fail(`R${k + 1} unchanged: ${show(lvl)}`);
}
const future = ladderFor([[80, 10, "2026-09-01T00:00:00Z"]], 10);
if (future.periodsHeld !== 1) fail(`oldest leg after as-of is 1 period: ${future.periodsHeld}`);
if ((future.levels ?? []).some((l) => l.escalated)) fail("future leg escalates nothing");

// Floor.
const small = ladderFor([[12, 10, BASE_DATE]], 10);
if (!near(small.levels?.[0]?.netProfitEur, 9.6)) fail(`120 EUR R1 net: ${small.levels?.[0]?.netProfitEur}`);
if (!small.flags.includes("min-net-profit-floor")) fail(`120 EUR R1 floor flag: ${show(small.flags)}`);
const smallUp = ladderFor([[12, 10, BASE_DATE]], 12);
if (!(smallUp.sellNow?.net > 15)) fail(`sell-now above 15: ${show(smallUp.sellNow)}`);
if (!smallUp.flags.includes("min-net-profit-floor")) fail(`sell-now does not clear the floor: ${show(smallUp.flags)}`);
if (!near(r1.levels?.[0]?.netProfitEur, 64) || r1.flags.includes("min-net-profit-floor")) {
  fail(`full R1 nets 64 without floor flag: ${r1.levels?.[0]?.netProfitEur} ${show(r1.flags)}`);
}

// Budget.
const over = ladderFor([baseLeg, r2Leg, [400, 5.5, R3_DATE]], 5.5);
if (!near(over.invested, 4300) || !over.flags.includes("over-budget")) fail(`4300 over budget: ${over.invested} ${show(over.flags)}`);
if (!near(over.maxLadderBudgetEur, 4200)) fail(`over-budget names 4200: ${over.maxLadderBudgetEur}`);
const atBudget = ladderFor([baseLeg, r2Leg, [420, 5, R3_DATE]], 5);
if (!near(atBudget.invested, 4200) || atBudget.flags.includes("over-budget")) {
  fail(`4200 not over budget: ${atBudget.invested} ${show(atBudget.flags)}`);
}

// Re-anchoring at 200 @ 6.5.
if (!near(r2.anchorDrawdown, -35) || !sameTriggers(r2.effectiveTriggers, [null, -23.6, -49.6])) {
  fail(`re-anchored triggers: ${r2.anchorDrawdown} ${show(r2.effectiveTriggers)}`);
}
if (r2.recommendation != null) fail(`at 6.5 no recommendation: ${show(r2.recommendation)}`);
const at60 = ladderFor([baseLeg, r2Leg], 6.0);
if (at60.levels?.[2]?.planState !== "awaiting trigger" || at60.recommendation != null) {
  fail(`at 6.0 R3 awaiting, no rec: ${at60.levels?.[2]?.planState} ${show(at60.recommendation)}`);
}
const at51 = ladderFor([baseLeg, r2Leg], 5.1);
if (at51.recommendation != null) fail(`at 5.1 no rec: ${show(at51.recommendation)}`);
const at50 = ladderFor([baseLeg, r2Leg], 5.0);
if (at50.levels?.[2]?.planState !== "due") fail(`at 5.0 R3 due: ${at50.levels?.[2]?.planState}`);
if (at50.recommendation?.tier !== 3 || !near(at50.recommendation?.shortfallEur, 2100)) {
  fail(`at 5.0 recommends R3 2100: ${show(at50.recommendation)}`);
}

// Deep drawdown on R1 recommends R2 only; R3 terminal recommends nothing.
const deep = ladderFor([baseLeg], 5.0);
if (deep.recommendation?.tier !== 2) fail(`R1 past R3 recommends R2: ${show(deep.recommendation)}`);
if (!deep.flags.includes("trigger-hit-R3") || !deep.flags.includes("recommend-R2")) {
  fail(`R1 past R3 flags: ${show(deep.flags)}`);
}
const terminal = ladderFor([baseLeg, r2Leg, [420, 5, R3_DATE]], 3);
if (terminal.activeRung !== 3 || terminal.recommendation != null) {
  fail(`R3 terminal: ${terminal.activeRung} ${show(terminal.recommendation)}`);
}

// R2 funded near the base keeps ideal triggers (re-anchoring never accelerates).
const nearBase = ladderFor([[210, 10, BASE_DATE]], 8.0);
if (nearBase.activeRung !== 2 || !near(nearBase.anchorDrawdown, 0)) {
  fail(`210 @ 10 is R2 anchored at 0: ${nearBase.activeRung} ${nearBase.anchorDrawdown}`);
}
if (!sameTriggers(nearBase.effectiveTriggers, [null, -23.6, -38.2])) {
  fail(`210 @ 10 keeps ideal triggers: ${show(nearBase.effectiveTriggers)}`);
}
if (nearBase.recommendation != null || nearBase.levels?.[2]?.planState === "due") {
  fail(`210 @ 10 at 8.0 recommends nothing: ${show(nearBase.recommendation)} ${nearBase.levels?.[2]?.planState}`);
}

// Escalation disabled by a zero step.
{
  const legs = [{ ticker: "FTGA.DE", name: "Ftga", category: "ETF", direction: "long", positionId: "1", volume: 80, openPrice: 10, currentPrice: 10, openAt: new Date(oldBase[2]) }];
  const p = { metadata: metaFor(10000), closedTrades: [], openLegs: legs };
  const noEsc = computeLadders(p, computeRankings(p), { escalationStepPct: 0 })[0];
  const eff = (noEsc.levels ?? []).map((l) => l.effectiveNetPct);
  if (show(eff) !== show([8, 5, 3]) || noEsc.levels.some((l) => l.escalated)) {
    fail(`zero step disables escalation: ${show(eff)}`);
  }
}

// Any part of a period counts.
const day31 = ladderFor([[80, 10, new Date(asOf.getTime() - 31 * 86400000).toISOString()]], 10);
if (day31.periodsHeld !== 2) fail(`31 days is 2 periods: ${day31.periodsHeld}`);

// Loss is not taxed.
if (netProfitFromGross(-10) !== -10) fail(`loss not taxed: ${netProfitFromGross(-10)}`);
const losing = ladderFor([baseLeg], 9);
if (!(losing.sellNow?.gross < 0) || losing.sellNow.net !== losing.sellNow.gross) {
  fail(`sell-now loss not taxed: ${show(losing.sellNow)}`);
}

// No averaging into red.
{
  const legs = [{ ticker: "FTGA.DE", name: "Ftga", category: "ETF", direction: "long", positionId: "1", volume: 80, openPrice: 10, currentPrice: 5, openAt: new Date(BASE_DATE) }];
  const p = { metadata: metaFor(10000), closedTrades: [], openLegs: legs };
  const red = computeLadders(p, { ranking: [{ ticker: "FTGA.DE", signal: "red" }] })[0];
  if (red.recommendation != null || !red.flags.includes("no-averaging-into-red") || red.flags.some((f) => f.startsWith("recommend-R"))) {
    fail(`red semaphore recommends nothing: ${show(red.recommendation)} ${show(red.flags)}`);
  }
}

// Explicit amounts (backtest harness) need no equity.
const explicit = computeLadders(
  {
    metadata: { asOf, equity: null, equityUndeterminable: true },
    closedTrades: [],
    openLegs: [
      { ticker: "X", name: "X", category: "ETF", direction: "long", positionId: "1", volume: 30, openPrice: 10, currentPrice: 10, openAt: new Date(BASE_DATE) },
    ],
  },
  { ranking: [] },
  { rungAmountsEur: [300, 500, 800, 1300], rungTriggersPct: [null, -23.6, -38.2, -61.8], rungNetTpPct: [8, 5, 3, 2] },
)[0];
if (explicit.flags.includes("rung-sizing-undeterminable") || explicit.levels?.length !== 4) {
  fail(`explicit amounts project without equity: ${show(explicit.flags)} ${explicit.levels?.length}`);
}
if (!near(explicit.maxLadderBudgetEur, 2900)) fail(`explicit budget 2900: ${explicit.maxLadderBudgetEur}`);

// A number left beside an undeterminable flag is not a cap basis.
const flagged = computeLadders(
  {
    metadata: { asOf, equity: 100, equityUndeterminable: "open position value missing" },
    closedTrades: [],
    openLegs: [
      { ticker: "X", name: "X", category: "ETF", direction: "long", positionId: "1", volume: 30, openPrice: 10, currentPrice: 10, openAt: new Date(BASE_DATE) },
    ],
  },
  { ranking: [] },
  { rungAmountsEur: [300, 500, 800, 1300], rungTriggersPct: [null, -23.6, -38.2, -61.8], rungNetTpPct: [8, 5, 3, 2] },
)[0];
if (flagged.flags.includes("equity-cap-breach") || !flagged.flags.includes("equity-cap-unenforceable")) {
  fail(`flagged equity enforces no cap: ${show(flagged.flags)}`);
}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("all reports ladder checks pass");
