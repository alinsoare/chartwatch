/* Golden-fixture tests for the JS classifier port. Dev-time only:
 *   node tests/js/run_classifier_fixtures.mjs
 *
 * Regenerate fixtures: uv run python tools/generate_classifier_fixtures.py
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { classifierMeasures, classifierRaw } from "../../tools/classifier.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const FIXTURE = join(HERE, "..", "fixtures", "classifier", "measures.json");
const REL_TOL = 1e-12;

const BANDS = {
  ret_6m: [3, [-0.2, -0.05, 0.05, 0.2]],
  ret_1y: [2, [-0.25, -0.08, 0.08, 0.25]],
  ret_3y_per_year: [1, [-0.15, -0.05, 0.05, 0.15]],
  from_1y_high: [1, [-0.35, -0.2, -0.1, -0.04]],
};

let failures = 0;
function fail(name, message) {
  failures += 1;
  console.error(`FAIL ${name}: ${message}`);
}

function near(a, b) {
  if (a === b) return true;
  return Math.abs(a - b) <= REL_TOL * Math.max(Math.abs(a), Math.abs(b));
}

const bandPoints = (value, edges) => edges.filter((e) => value > e).length - 2;

function pointsOf(m) {
  let points = 0;
  const per = {};
  for (const [key, [weight, edges]] of Object.entries(BANDS)) {
    if (key in m) {
      per[key] = bandPoints(m[key], edges);
      points += weight * per[key];
    }
  }
  if ("trend" in m) points += m.trend;
  return { points, per };
}

const fixtures = JSON.parse(readFileSync(FIXTURE, "utf8"));

for (const fx of fixtures) {
  const name = `length ${fx.length}`;
  const m = classifierMeasures(fx.closes);
  const expectedKeys = Object.keys(fx.measures).sort();
  const gotKeys = Object.keys(m).sort();
  if (JSON.stringify(gotKeys) !== JSON.stringify(expectedKeys)) {
    fail(name, `measure keys ${gotKeys} != ${expectedKeys}`);
    continue;
  }
  for (const key of expectedKeys) {
    if (!near(m[key], fx.measures[key])) fail(name, `${key} ${m[key]} != ${fx.measures[key]}`);
  }
  const { points, per } = pointsOf(m);
  if (JSON.stringify(per) !== JSON.stringify(fx.bandPoints)) {
    fail(name, `band points ${JSON.stringify(per)} != ${JSON.stringify(fx.bandPoints)}`);
  }
  if (points !== fx.points) fail(name, `points ${points} != ${fx.points}`);
  const raw = classifierRaw(fx.closes);
  if (!near(raw, fx.points / 16)) fail(name, `raw ${raw} != points/16 ${fx.points / 16}`);
  if (!near(raw, fx.raw)) fail(name, `raw ${raw} != fixture raw ${fx.raw}`);
  if (fx.length >= 757 && !near(raw, fx.classifyRaw)) {
    fail(name, `raw ${raw} != classify().raw ${fx.classifyRaw}`);
  }
}

const full = fixtures.find((f) => f.length === 900).closes;

{
  if (classifierRaw([]) !== 0) fail("empty", "raw not 0");
  if (Object.keys(classifierMeasures([])).length !== 0) fail("empty", "measures present");
  const c126 = fixtures.find((f) => f.length === 126).closes;
  if (classifierRaw(c126) !== 0) fail("126", "raw not 0");
  if (Object.keys(classifierMeasures(c126)).length !== 0) fail("126", "measures present");
}

// A measure's lookback is what its Python formula reads: the anchor closes of a
// return, the 252-bar window of the high, the two 200-bar windows of the trend.
for (const bad of [0, -5, NaN]) {
  const n = full.length;
  const cases = [
    // last close: every measure
    [n - 1, ["ret_6m", "ret_1y", "ret_3y_per_year", "from_1y_high", "trend"]],
    // 127 bars back: ret_6m anchor, inside the 1y high and 200-bar average windows
    [n - 127, ["ret_6m", "from_1y_high", "trend"]],
    // 253 bars back: ret_1y anchor and the 1y high window
    [n - 253, ["ret_1y", "from_1y_high"]],
    // 757 bars back: the 3y anchor only
    [n - 757, ["ret_3y_per_year"]],
    // 220 bars back: the shifted moving-average window, inside the 1y high window
    [n - 220, ["trend", "from_1y_high"]],
    // 221 bars back: first close of the shifted window, python closes[-221:-21]
    [n - 221, ["trend", "from_1y_high"]],
    // 2 bars back: inside the 200-bar window only, not the shifted one
    [n - 2, ["trend", "from_1y_high"]],
  ];
  for (const [index, missing] of cases) {
    const closes = full.slice();
    closes[index] = bad;
    const m = classifierMeasures(closes);
    const base = classifierMeasures(full);
    for (const key of Object.keys(base)) {
      const shouldMiss = missing.includes(key);
      if (shouldMiss && key in m) fail(`bad ${bad} at ${index}`, `${key} should be missing`);
      if (!shouldMiss && !(key in m)) fail(`bad ${bad} at ${index}`, `${key} should survive`);
    }
    const r = classifierRaw(closes);
    if (!Number.isFinite(r)) fail(`bad ${bad} at ${index}`, `raw ${r} not finite`);
    const { points } = pointsOf(m);
    if (!near(r, points / 16)) fail(`bad ${bad} at ${index}`, `raw ${r} != ${points / 16}`);
  }
}

if (failures > 0) {
  console.error(`${failures} classifier fixture check(s) failed`);
  process.exit(1);
}
console.log(`classifier fixtures ok (${fixtures.length} series)`);
