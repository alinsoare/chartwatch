import assert from "node:assert/strict";
import * as screener from "../../web/reports/screener.js";
import { defaultSettings } from "../../web/reports/settings.js";

let failures = 0;

function fail(msg) {
  failures += 1;
  console.error(`FAIL ${msg}`);
}

function ok(msg) {
  console.log(`ok ${msg}`);
}

function check(name, fn) {
  try {
    fn();
    ok(name);
  } catch (err) {
    fail(`${name}: ${err.message}`);
  }
}

const { exitStatusForLadder, attachScreenerToLadders } = screener;

if (typeof exitStatusForLadder !== "function") {
  fail("exitStatusForLadder is not exported as a function");
  console.error(`${failures} failure(s)`);
  process.exit(1);
}

const settings = defaultSettings();
const catalog = {
  symbols: [{ ticker: "AAA", name: "Alpha Corp" }],
};
const hoursAgo = (h) => new Date(Date.now() - h * 3600 * 1000).toISOString();

function payload(entry, ageHours = 1) {
  return {
    generated_utc: hoursAgo(ageHours),
    symbols: entry === undefined ? {} : { AAA: entry },
  };
}

function ladder(reached, extra = {}) {
  return {
    ticker: "AAA",
    name: "Alpha Corp",
    activeRung: 2,
    levels: [{ reached: false }, { reached }],
    ...extra,
  };
}

const exit = (lad, p) => exitStatusForLadder(lad, catalog, p, settings);

check("TP reached + macdExit true (score 0) is sell", () => {
  const p = payload({ status: "screened", score: 0, marks: 0, macdExit: true });
  const r = exit(ladder(true), p);
  assert.equal(r.status, "sell");
  assert.equal(r.screenerKey, "AAA");
  assert.equal(r.generatedUtc, p.generated_utc);
  assert.ok(r.matchedName);
});

check("TP reached + macdExit false is holding", () => {
  const p = payload({ status: "screened", score: 3, marks: 3, macdExit: false });
  const r = exit(ladder(true), p);
  assert.equal(r.status, "holding");
  assert.equal(r.screenerKey, "AAA");
  assert.equal(r.generatedUtc, p.generated_utc);
});

check("entry score does not influence exit status", () => {
  const hi = exit(ladder(true), payload({ status: "screened", score: 5, marks: 5, macdExit: true }));
  const lo = exit(ladder(true), payload({ status: "screened", score: 0, marks: 0, macdExit: true }));
  assert.equal(hi.status, "sell");
  assert.equal(lo.status, "sell");
});

check("not reached (false) yields null even with macdExit true", () => {
  const p = payload({ status: "screened", score: 0, macdExit: true });
  assert.equal(exit(ladder(false), p), null);
});

check("reached null / missing / no levels / bad rung yield null", () => {
  const p = payload({ status: "screened", score: 0, macdExit: true });
  assert.equal(exit(ladder(null), p), null);
  assert.equal(exit(ladder(undefined), p), null);
  assert.equal(exit({ ticker: "AAA", name: "Alpha Corp", activeRung: 1, levels: [] }, p), null);
  assert.equal(exit({ ticker: "AAA", name: "Alpha Corp", activeRung: 1 }, p), null);
  assert.equal(exit({ ticker: "AAA", name: "Alpha Corp" }, p), null);
});

check("stale snapshot (19 h) is stale, never sell", () => {
  const p = payload({ status: "screened", score: 1, macdExit: true }, 19);
  const r = exit(ladder(true), p);
  assert.equal(r.status, "stale");
  assert.equal(r.generatedUtc, p.generated_utc);
});

check("stale takes precedence over unresolved ticker", () => {
  const p = payload(undefined, 19);
  assert.equal(exit(ladder(true), p).status, "stale");
});

check("stale snapshot does not affect a non-reached ladder", () => {
  const p = payload({ status: "screened", score: 1, macdExit: true }, 19);
  assert.equal(exit(ladder(false), p), null);
});

check("ticker absent from snapshot is unconfirmed/absent", () => {
  const lad = { ...ladder(true), ticker: "ZZZ", name: "Zeta" };
  const r = exit(lad, payload({ status: "screened", score: 1, macdExit: true }));
  assert.equal(r.status, "unconfirmed");
  assert.equal(r.reason, "absent");
  assert.ok(r.generatedUtc);
});

check("insufficient-history entry is unconfirmed/insufficient-history", () => {
  const r = exit(ladder(true), payload({ status: "insufficient-history", score: 0, macdExit: null }));
  assert.equal(r.status, "unconfirmed");
  assert.equal(r.reason, "insufficient-history");
});

check("not-screened entry is unconfirmed/not-screened", () => {
  const r = exit(ladder(true), payload({ status: "not-screened", macdExit: true }));
  assert.equal(r.status, "unconfirmed");
  assert.equal(r.reason, "not-screened");
});

check("screened entry without macdExit is unconfirmed/no-exit-data", () => {
  const r = exit(ladder(true), payload({ status: "screened", score: 4, marks: 4 }));
  assert.equal(r.status, "unconfirmed");
  assert.equal(r.reason, "no-exit-data");
  assert.equal(r.screenerKey, "AAA");
});

check("non-boolean macdExit (null) is unconfirmed/no-exit-data, never sell", () => {
  const r = exit(ladder(true), payload({ status: "screened", score: 4, macdExit: null }));
  assert.equal(r.status, "unconfirmed");
  assert.equal(r.reason, "no-exit-data");
});

check("resolved key with missing entry is unconfirmed/no-data", () => {
  const p = { generated_utc: hoursAgo(1), symbols: { AAA: undefined } };
  const r = exit(ladder(true), p);
  assert.equal(r.status, "unconfirmed");
  assert.equal(r.reason, "no-data");
});

check("rejected suffix candidate is unconfirmed with suffix-name-mismatch", () => {
  // Real suffix pair: AIR.FR -> candidate AIR.PA, which is in the snapshot,
  // but the ladder's name does not match the catalog name, so it is rejected.
  const cat = { symbols: [{ ticker: "AIR.PA", name: "Airbus" }] };
  const lad = { ...ladder(true), ticker: "AIR.FR", name: "Totally Different" };
  const p = { generated_utc: hoursAgo(1), symbols: { "AIR.PA": { status: "screened", macdExit: true } } };
  const st = { ...settings, suffixAliasTable: [[".FR", ".PA"]] };
  const r = exitStatusForLadder(lad, cat, p, st);
  assert.equal(r.status, "unconfirmed");
  assert.equal(r.reason, "suffix-name-mismatch");
  assert.notEqual(r.status, "sell");
});

check("attachScreenerToLadders adds exit; recommended ladder keeps other fields", () => {
  const p = payload({ status: "screened", score: 2, marks: 2, macdExit: true });
  const lad = ladder(true, { recommendation: { rung: 2 } });
  const [out] = attachScreenerToLadders([lad], catalog, p, settings);
  assert.equal(out.exit.status, "sell");
  assert.deepEqual(out.screener, {
    status: "confirmed",
    score: 2,
    marks: 2,
    generatedUtc: p.generated_utc,
    screenerKey: "AAA",
    matchedName: "Alpha Corp",
  });
  assert.equal(out.recommendedBadge, 2);
  assert.deepEqual(out.recommendation, { rung: 2 });
  const { exit: _e, ...rest } = out;
  assert.deepEqual(rest, {
    ...lad,
    screener: out.screener,
    recommendedBadge: 2,
  });
});

check("attachScreenerToLadders: recommended ladder not reached has exit null", () => {
  const p = payload({ status: "screened", score: 0, marks: 0, macdExit: true });
  const lad = ladder(false, { recommendation: { rung: 1 } });
  const [out] = attachScreenerToLadders([lad], catalog, p, settings);
  assert.equal(out.exit, null);
  assert.equal(out.recommendedBadge, null);
  assert.equal(out.screener.status, "not-confirmed");
  assert.deepEqual(out.recommendation, { rung: 1 });
});

check("attachScreenerToLadders: non-recommended ladder keeps screener null, gets exit", () => {
  const p = payload({ status: "screened", score: 0, marks: 0, macdExit: false });
  const lad = ladder(true);
  const [out] = attachScreenerToLadders([lad], catalog, p, settings);
  assert.equal(out.exit.status, "holding");
  assert.equal(out.screener, null);
  assert.equal("recommendedBadge" in out, false);
  assert.equal(out.recommendation, undefined);
  const { exit: _e, ...rest } = out;
  assert.deepEqual(rest, { ...lad, screener: null });
});

check("attachScreenerToLadders: non-recommended, not reached has exit null", () => {
  const p = payload({ status: "screened", score: 0, marks: 0, macdExit: true });
  const [out] = attachScreenerToLadders([ladder(false)], catalog, p, settings);
  assert.equal(out.exit, null);
  assert.equal(out.screener, null);
});

check("attachScreenerToLadders does not mutate input ladders", () => {
  const p = payload({ status: "screened", macdExit: true });
  const lad = ladder(true);
  attachScreenerToLadders([lad], catalog, p, settings);
  assert.equal("exit" in lad, false);
});

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("all reports screener-exit checks pass");
