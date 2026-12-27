import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as S from "../../web/reports/settings.js";
import { computeRankings } from "../../web/reports/rank.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..", "..");

let failures = 0;

function check(name, actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    failures += 1;
    console.error(`FAIL ${name}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);
  }
}

function checkTrue(name, cond) {
  if (!cond) {
    failures += 1;
    console.error(`FAIL ${name}`);
  }
}

// ---------- shipped values ----------

const d = S.defaultSettings();
check("lotEquityPct", d.lotEquityPct, 2.5);
check("rungMultipliers", d.rungMultipliers, [1, 1.625, 2.625]);
check("freshnessBars", d.freshnessBars, 3);
check("buyInstrumentTypes", d.buyInstrumentTypes, ["REAL"]);
check("categoryByAssetClass", d.categoryByAssetClass, { ETF: "ETF", STOCK: "STOCK", ETC: "ETC", ETN: "ETN" });
check("cashParkingTickers", d.cashParkingTickers, ["XEON.DE"]);
check("incomeTaxPct", d.incomeTaxPct, 6);
check("longHoldTaxPct", d.longHoldTaxPct, 3);
check("longHoldDays", d.longHoldDays, 365);
check("velocityReferenceByCategory", d.velocityReferenceByCategory, { ETF: 0.002, ETN: 0.002, ETC: 0.002, STOCK: 0.002 });
check("CFD uncalibrated", "CFD" in d.velocityReferenceByCategory, false);
check("velocityWeight", d.velocityWeight, 0.55);
check("winRateWeight", d.winRateWeight, 0.45);
check("fullConfidenceTrades", d.fullConfidenceTrades, 5);
check("semaphoreAmberDrawdownPct", d.semaphoreAmberDrawdownPct, -8);
check("semaphoreRedDrawdownPct", d.semaphoreRedDrawdownPct, -15);
check("semaphoreGreenMinWinRate", d.semaphoreGreenMinWinRate, 0.6);
check("benchmarkTicker", d.benchmarkTicker, "VWCE.DE");
check("benchmarkMaxCloseGapDays", d.benchmarkMaxCloseGapDays, 7);
check("suffixAliasTable", d.suffixAliasTable, [
  [".FR", ".PA"],
  [".NL", ".AS"],
  [".BE", ".BR"],
  [".PT", ".LS"],
  [".UK", ".L"],
  [".US", ""],
  [".IT", ".MI"],
  [".ES", ".MC"],
  [".FI", ".HE"],
  [".SE", ".ST"],
  [".NO", ".OL"],
  [".DK", ".CO"],
  [".CH", ".SW"],
  [".PL", ".WA"],
]);
check("shipped settings validate", S.validateLotSettings(d, 20), {});

// 2.5 % of 20,000.00 EUR at R1 (multiplier 1) is 500.00 EUR.
check("shipped R1 amount", (d.lotEquityPct / 100) * 20000 * d.rungMultipliers[0], 500);

d.rungMultipliers.push(99);
d.cashParkingTickers.push("X");
d.categoryByAssetClass.CFD = "CFD";
d.suffixAliasTable[0][1] = ".XX";
const fresh = S.defaultSettings();
check("defaultSettings returns fresh rungMultipliers", fresh.rungMultipliers, [1, 1.625, 2.625]);
check("defaultSettings returns fresh cashParkingTickers", fresh.cashParkingTickers, ["XEON.DE"]);
check("defaultSettings returns fresh categoryByAssetClass", "CFD" in fresh.categoryByAssetClass, false);
check("defaultSettings returns fresh suffixAliasTable", fresh.suffixAliasTable[0], [".FR", ".PA"]);

// ---------- absent ladder constants and watch list ----------

const forbiddenExports = [
  "RUNG_EQUITY_PCT",
  "RUNG_TRIGGERS_PCT",
  "RUNG_NET_TP_PCT",
  "TAX_RATE",
  "MIN_NET_PROFIT_EUR",
  "ESCALATION_STEP_PCT",
  "ESCALATION_PERIOD_DAYS",
  "EQUITY_CAP_PCT",
  "ATR_PERIOD",
  "ATR_MULTIPLIER",
  "WATCH_LIST_CAP",
  "SCREENER_STALE_HOURS",
  "grossMoveFromNetRate",
  "netProfitFromGross",
];
for (const name of forbiddenExports) check(`no export ${name}`, name in S, false);
const forbiddenKeys = [
  "rungEquityPct",
  "rungAmountsEur",
  "rungTriggersPct",
  "rungNetTpPct",
  "taxRate",
  "minNetProfitEur",
  "escalationStepPct",
  "escalationPeriodDays",
  "equityCapPct",
  "atrPeriod",
  "atrMultiplier",
  "watchListCap",
  "screenerStaleHours",
];
for (const key of forbiddenKeys) check(`no default key ${key}`, key in fresh, false);
const smaLike = /sma|rise|fall|slope/i;
check("no SMA length, rise or fall count exported", Object.keys(S).filter((k) => smaLike.test(k)), []);
check("no SMA length, rise or fall count in defaults", Object.keys(fresh).filter((k) => smaLike.test(k)), []);

const ranked = computeRankings({
  closedTrades: [
    { ticker: "AAA", name: "A", category: "ETF", profit: 10, profitPct: 2, holdSeconds: 86400 * 2, direction: "long" },
  ],
  openLegs: [],
  metadata: {},
});
check("rankings carry no watch list", "watchList" in ranked, false);
check("rankings still rank", ranked.ranking.map((r) => r.ticker), ["AAA"]);

// ---------- validator ----------

function withValue(key, value) {
  return { ...S.defaultSettings(), [key]: value };
}

function errorKeys(settings, recentBuyBars = 20) {
  return Object.keys(S.validateLotSettings(settings, recentBuyBars)).sort();
}

check("freshnessBars 1 passes", errorKeys(withValue("freshnessBars", 1)), []);
check("freshnessBars 20 with recent_buy_bars 20 passes", errorKeys(withValue("freshnessBars", 20), 20), []);
check("empty cashParkingTickers passes", errorKeys(withValue("cashParkingTickers", [])), []);

for (const bad of [0, 2.5, "3", 21, null, undefined, NaN]) {
  check(`freshnessBars ${JSON.stringify(bad)} refused`, errorKeys(withValue("freshnessBars", bad), 20), ["freshnessBars"]);
}
check("freshnessBars over a smaller artifact window refused", errorKeys(withValue("freshnessBars", 6), 5), ["freshnessBars"]);

const freshErr = S.validateLotSettings(withValue("freshnessBars", 21), 20).freshnessBars;
checkTrue("freshnessBars error names the key", freshErr && freshErr.message.includes("freshnessBars"));
checkTrue("freshnessBars error names its rule", freshErr && typeof freshErr.rule === "string" && freshErr.rule.includes("20"));
check("freshnessBars error stops only the buy listing", freshErr?.outputs, ["Buy signals listing"]);

for (const bad of ["2.5", 0, 101, -1, NaN, Infinity, null]) {
  check(`lotEquityPct ${JSON.stringify(bad)} refused`, errorKeys(withValue("lotEquityPct", bad)), ["lotEquityPct"]);
}
check("lotEquityPct 100 passes", errorKeys(withValue("lotEquityPct", 100)), []);
const lotErr = S.validateLotSettings(withValue("lotEquityPct", "2.5"), 20).lotEquityPct;
checkTrue("lotEquityPct error names the key", lotErr && lotErr.message.includes("lotEquityPct"));
check("lotEquityPct error stops the buy amounts", lotErr?.outputs, ["Buy signals amounts"]);

for (const bad of [[1, 1.625], [1, 1.625, 2.625, 4], [1, 0, 2], [1, -1, 2], [1, "1.625", 2.625], [1, NaN, 2], "1,2,3", null]) {
  check(`rungMultipliers ${JSON.stringify(bad)} refused`, errorKeys(withValue("rungMultipliers", bad)), ["rungMultipliers"]);
}
check(
  "rungMultipliers error stops the buy amounts",
  S.validateLotSettings(withValue("rungMultipliers", [1, 2]), 20).rungMultipliers?.outputs,
  ["Buy signals amounts"],
);

for (const bad of [[], [""], ["REAL", 3], "REAL", null]) {
  check(`buyInstrumentTypes ${JSON.stringify(bad)} refused`, errorKeys(withValue("buyInstrumentTypes", bad)), ["buyInstrumentTypes"]);
}
check(
  "buyInstrumentTypes error stops the buy listing",
  S.validateLotSettings(withValue("buyInstrumentTypes", []), 20).buyInstrumentTypes?.outputs,
  ["Buy signals listing"],
);

for (const bad of [null, [], "ETF", { ETF: 1 }, new Map()]) {
  check(`categoryByAssetClass ${String(bad)} refused`, errorKeys(withValue("categoryByAssetClass", bad)), ["categoryByAssetClass"]);
}
check("empty categoryByAssetClass passes", errorKeys(withValue("categoryByAssetClass", {})), []);
check(
  "categoryByAssetClass error stops the buy row category",
  S.validateLotSettings(withValue("categoryByAssetClass", null), 20).categoryByAssetClass?.outputs,
  ["buy row category"],
);

for (const bad of [[5], 5, "XEON.DE", null, ["XEON.DE", null]]) {
  check(`cashParkingTickers ${JSON.stringify(bad)} refused`, errorKeys(withValue("cashParkingTickers", bad)), ["cashParkingTickers"]);
}
const parkErr = S.validateLotSettings(withValue("cashParkingTickers", [5]), 20).cashParkingTickers;
checkTrue("cashParkingTickers error names the key", parkErr && parkErr.message.includes("cashParkingTickers"));
check("cashParkingTickers error stops the parking-dependent outputs", parkErr?.outputs, [
  "available cash",
  "lot listing",
  "Buy signals listing",
]);

for (const key of ["incomeTaxPct", "longHoldTaxPct"]) {
  for (const bad of ["6", 101, -1, NaN, null]) {
    check(`${key} ${JSON.stringify(bad)} refused`, errorKeys(withValue(key, bad)), [key]);
  }
  check(`${key} 0 passes`, errorKeys(withValue(key, 0)), []);
  check(`${key} 100 passes`, errorKeys(withValue(key, 100)), []);
}
const taxErr = S.validateLotSettings(withValue("incomeTaxPct", "6"), 20).incomeTaxPct;
checkTrue("incomeTaxPct error names the key", taxErr && taxErr.message.includes("incomeTaxPct"));
check("incomeTaxPct error stops only the ladder sell statuses", taxErr?.outputs, ["ladder sell statuses"]);
check("sellTargetPctPer30Days", d.sellTargetPctPer30Days, 1);
for (const bad of [-1, 101, "1", null]) {
  check(`sellTargetPctPer30Days ${JSON.stringify(bad)} refused`, errorKeys(withValue("sellTargetPctPer30Days", bad)), ["sellTargetPctPer30Days"]);
}
check("sellTargetPctPer30Days 0 passes", errorKeys(withValue("sellTargetPctPer30Days", 0)), []);

for (const bad of [-1, 1.5, "365", null, NaN]) {
  check(`longHoldDays ${JSON.stringify(bad)} refused`, errorKeys(withValue("longHoldDays", bad)), ["longHoldDays"]);
}
check("longHoldDays 0 passes", errorKeys(withValue("longHoldDays", 0)), []);

check(
  "two malformed keys are reported separately",
  errorKeys({ ...S.defaultSettings(), incomeTaxPct: "6", lotEquityPct: 0 }),
  ["incomeTaxPct", "lotEquityPct"],
);

// ---------- import scan ----------

function listSources(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((ent) => {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) return ent.name === "node_modules" ? [] : listSources(full);
    return /\.m?js$/.test(ent.name) ? [full] : [];
  });
}

const SPEC_RE = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)(["'])([^"'\n]+)\1/g;

function importTargets(file) {
  const src = fs.readFileSync(file, "utf8");
  const out = [];
  for (const m of src.matchAll(SPEC_RE)) {
    const spec = m[2];
    if (/^\.{1,2}\//.test(spec)) out.push(path.resolve(path.dirname(file), spec));
  }
  return out;
}

const lc = (p) => p.toLowerCase();
const removed = ["ladder", "exit", "screener", "screenerCheck"].map((n) => lc(path.join(ROOT, "web", "reports", `${n}.js`)));
for (const file of [...listSources(path.join(ROOT, "tools")), ...listSources(path.join(ROOT, "tests", "js"))]) {
  for (const target of importTargets(file)) {
    checkTrue(`${path.relative(ROOT, file)} does not import ${path.relative(ROOT, target)}`, !removed.includes(lc(target)));
  }
}
const toolsDir = lc(path.join(ROOT, "tools") + path.sep);
for (const file of listSources(path.join(ROOT, "web"))) {
  for (const target of importTargets(file)) {
    checkTrue(`${path.relative(ROOT, file)} does not import from tools/`, !lc(target).startsWith(toolsDir));
  }
}
for (const name of ["exit", "screener", "screenerCheck"]) {
  checkTrue(`web/reports/${name}.js is deleted`, !fs.existsSync(path.join(ROOT, "web", "reports", `${name}.js`)));
}

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("all reports settings checks pass");
