import assert from "node:assert/strict";
import { defaultSettings } from "../../web/reports/settings.js";

let failures = 0;

function check(name, fn) {
  try {
    fn();
    console.log(`ok ${name}`);
  } catch (err) {
    failures += 1;
    console.error(`FAIL ${name}: ${err.message}`);
  }
}

let mod;
try {
  mod = await import("../../web/reports/exit.js");
} catch (err) {
  console.error(`FAIL web/reports/exit.js cannot be imported: ${err.message}`);
  process.exit(1);
}
const { atrSeries, exitStatusForLadder, attachExitToLadders } = mod;
for (const [n, f] of Object.entries({ atrSeries, exitStatusForLadder, attachExitToLadders })) {
  if (typeof f !== "function") {
    console.error(`FAIL ${n} is not exported as a function`);
    process.exit(1);
  }
}

const settings = {
  ...defaultSettings(),
  atrPeriod: 14,
  atrMultiplier: 2.5,
  screenerStaleHours: 18,
};
const catalog = {
  symbols: [
    { ticker: "AAA", name: "Alpha Corp" },
    { ticker: "BBB.PA", name: "Beta Holdings" },
  ],
};

const DAY = 86400;
const utcDate = (sec) => new Date(sec * 1000).toISOString().slice(0, 10);
const toSec = (isoDate) => Date.parse(`${isoDate}T00:00:00Z`) / 1000;

// Bars with high − low = 1 (close ± 0.5); with close steps ≤ 0.5 every TR is 1, so ATR14 is 1.
function bars(closes, lastDate = "2026-11-30") {
  const end = toSec(lastDate);
  const n = closes.length;
  const t = closes.map((_, i) => end - (n - 1 - i) * DAY);
  return {
    t,
    o: closes.slice(),
    h: closes.map((c) => c + 0.5),
    l: closes.map((c) => c - 0.5),
    c: closes.slice(),
  };
}

function ramp(from, to, step = 0.5) {
  const out = [];
  const dir = to >= from ? 1 : -1;
  for (let x = from; dir > 0 ? x <= to + 1e-9 : x >= to - 1e-9; x += dir * step) {
    out.push(Math.round(x * 100) / 100);
  }
  return out;
}

const flat = (v, n) => Array(n).fill(v);

function payload(d1, generatedUtc, key = "AAA") {
  const p = { symbols: { [key]: { d1 } } };
  if (generatedUtc !== undefined) p.generated_utc = generatedUtc;
  return p;
}

// Default snapshot: published the day after the last bar, 15:00 UTC.
function snap(d1, lastDate = "2026-11-30") {
  const gen = new Date((toSec(lastDate) + DAY + 15 * 3600) * 1000).toISOString();
  return { p: payload(d1, gen), now: Date.parse(gen) + 3600 * 1000, gen };
}

function ladder({ exitPrice = 105, reached = true, openAt = "2026-01-01T09:00:00Z", extra = {} } = {}) {
  return {
    ticker: "AAA",
    name: "Alpha Corp",
    direction: "long",
    activeRung: 2,
    legs: [
      { openAt: new Date("2025-12-01T09:00:00Z") },
      { openAt: openAt == null ? null : new Date(openAt) },
    ],
    levels: [
      { rung: 1, exitPrice: 90, reached: null },
      { rung: 2, exitPrice, reached },
      { rung: 3, exitPrice: 80, reached: null },
    ],
    flags: [],
    ...extra,
  };
}

const exit = (lad, p, now) => exitStatusForLadder(lad, catalog, p, settings, now);

// 10 flat bars at 100, ramp to 112 (first reaches 105), down to `last`.
const sellCloses = (last) => [...flat(100, 10), ...ramp(100.5, 112), ...ramp(111.5, last)];

check("atrSeries matches a hand-computed 16-bar Wilder series", () => {
  const a = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7];
  const high = [...a.map((x) => 10 + x), 40];
  const low = [...a.map((x) => 10 - x), 38];
  const close = [...flat(10, 15), 39];
  const s = atrSeries(high, low, close, 14);
  assert.equal(s.length, 16);
  for (let i = 0; i < 14; i++) assert.equal(s[i], null, `index ${i}`);
  // TRs 1..14 = 1..14, seed 7.5; bar 15 TR = max(2, |40−10|, |38−10|) = 30.
  assert.ok(Math.abs(s[14] - 7.5) < 1e-12);
  assert.ok(Math.abs(s[15] - 127.5 / 14) < 1e-12);
});

check("close below the trailing level is sell (109 vs 109.5)", () => {
  const { p, now, gen } = snap(bars(sellCloses(109)));
  const r = exit(ladder(), p, now);
  assert.equal(r.status, "sell");
  assert.ok(Math.abs(r.trailingLevel - 109.5) < 1e-9);
  assert.equal(r.highestClose, 112);
  assert.ok(Math.abs(r.atr - 1) < 1e-9);
  assert.equal(r.lastClose, 109);
  assert.equal(r.lastCloseDate, "2026-11-30");
  assert.equal(r.screenerKey, "AAA");
  assert.equal(r.generatedUtc, gen);
  const firstAt105 = sellCloses(109).indexOf(105);
  assert.equal(r.armedDate, utcDate(p.symbols.AAA.d1.t[firstAt105]));
});

check("close at 110 and exactly at 109.5 is holding", () => {
  for (const last of [110, 109.5]) {
    const { p, now } = snap(bars(sellCloses(last)));
    const r = exit(ladder(), p, now);
    assert.equal(r.status, "holding", `last ${last}`);
    assert.ok(Math.abs(r.trailingLevel - 109.5) < 1e-9);
  }
});

check("exit price floors the trailing level (peak 106, last 105)", () => {
  const closes = [...flat(100, 10), ...ramp(100.5, 106), 105.5, 105];
  const { p, now } = snap(bars(closes));
  const r = exit(ladder(), p, now);
  assert.equal(r.trailingLevel, 105);
  assert.equal(r.highestClose, 106);
  assert.equal(r.status, "holding");
});

// Armed at 105.5 (buy dated on that bar), peak 106, last close 104.
const armedBelowCloses = [...flat(100, 10), ...ramp(100.5, 106), ...ramp(105.5, 104)];
function armedBelow() {
  const d1 = bars(armedBelowCloses);
  const idx = armedBelowCloses.indexOf(105.5);
  const buy = new Date(d1.t[idx] * 1000 + 9 * 3600 * 1000).toISOString();
  return { d1, buy, armedDate: utcDate(d1.t[idx]) };
}

check("armed ladder closing below the exit price with reached false is sell", () => {
  const { d1, buy, armedDate } = armedBelow();
  const { p, now } = snap(d1);
  const r = exit(ladder({ reached: false, openAt: buy }), p, now);
  assert.equal(r.status, "sell");
  assert.equal(r.trailingLevel, 105);
  assert.equal(r.lastClose, 104);
  assert.equal(r.armedDate, armedDate);
});

check("a newer buy at 80 re-arms from scratch: exit 95 never closed at → null", () => {
  const closes = [...flat(100, 10), ...ramp(100.5, 106), ...ramp(105.5, 80), ...ramp(80.5, 85)];
  const d1 = bars(closes);
  const idx = closes.indexOf(80);
  const buy = new Date(d1.t[idx] * 1000 + 9 * 3600 * 1000).toISOString();
  const { p, now } = snap(d1);
  assert.equal(exit(ladder({ exitPrice: 95, reached: false, openAt: buy }), p, now), null);
  // Same bars judged from the older buy would be armed.
  const older = exit(ladder({ exitPrice: 95, reached: false }), p, now);
  assert.ok(older && older.status === "sell");
});

check("macdExit true on the screener entry still holding", () => {
  const { p, now } = snap(bars(sellCloses(110)));
  const lad = ladder({
    extra: { screener: { status: "confirmed", score: 0, marks: 0, macdExit: true } },
  });
  assert.equal(exit(lad, p, now).status, "holding");
  const [out] = attachExitToLadders([lad], catalog, p, settings, now);
  assert.equal(out.exit.status, "holding");
});

check("neither armed nor reached → null, other fields unchanged", () => {
  const closes = [...flat(100, 10), ...ramp(100.5, 104)];
  const { p, now } = snap(bars(closes));
  const lad = ladder({
    reached: false,
    extra: {
      screener: { status: "confirmed", score: 2, marks: 2 },
      recommendation: { tier: 3, drawdownPct: -40, shortfallEur: 100 },
      recommendedBadge: 2,
      flags: ["recommend-R3"],
    },
  });
  const before = structuredClone(lad);
  assert.equal(exit(lad, p, now), null);
  const [out] = attachExitToLadders([lad], catalog, p, settings, now);
  assert.equal(out.exit, null);
  assert.deepEqual(out.screener, before.screener);
  assert.deepEqual(out.recommendation, before.recommendation);
  assert.equal(out.recommendedBadge, before.recommendedBadge);
  assert.deepEqual(out.flags, before.flags);
  assert.deepEqual(out.levels, before.levels);
  assert.deepEqual(lad, before);
});

check("forming bar on the generated_utc date is excluded (close 100 and 120)", () => {
  const completed = sellCloses(110);
  for (const forming of [100, 120]) {
    const d1 = bars([...completed, forming], "2026-12-08");
    const gen = "2026-12-08T15:00:00Z";
    const r = exit(ladder(), payload(d1, gen), Date.parse(gen) + 3600 * 1000);
    assert.equal(r.status, "holding", `forming ${forming}`);
    assert.equal(r.lastClose, 110);
    assert.equal(r.lastCloseDate, "2026-12-07");
    assert.equal(r.highestClose, 112);
    assert.ok(Math.abs(r.atr - 1) < 1e-9);
    assert.ok(Math.abs(r.trailingLevel - 109.5) < 1e-9);
  }
});

check("03:00 Z snapshot counts the previous day's bar as completed", () => {
  const d1 = bars(sellCloses(109), "2026-12-08");
  const gen = "2026-12-09T03:00:00Z";
  const r = exit(ladder(), payload(d1, gen), Date.parse(gen) + 3600 * 1000);
  assert.equal(r.lastCloseDate, "2026-12-08");
  assert.equal(r.lastClose, 109);
  assert.equal(r.status, "sell");
});

check("19 h stale payload → stale, not sell", () => {
  const { p, gen } = snap(bars(sellCloses(109)));
  const r = exit(ladder(), p, Date.parse(gen) + 19 * 3600 * 1000);
  assert.equal(r.status, "stale");
  assert.equal(r.generatedUtc, gen);
  assert.ok(r.screenerKey, "stale keeps the matched key");
});

check("armed below the exit price under a 60 h stale payload → stale", () => {
  const { d1, buy } = armedBelow();
  const { p, gen } = snap(d1);
  const r = exit(ladder({ reached: false, openAt: buy }), p, Date.parse(gen) + 60 * 3600 * 1000);
  assert.ok(r, "not null");
  assert.equal(r.status, "stale");
});

check("missing or unparsable generated_utc → unconfirmed no-snapshot-time", () => {
  const d1 = bars(sellCloses(109));
  for (const gen of [undefined, "not a date"]) {
    const r = exit(ladder(), payload(d1, gen), Date.parse("2026-12-01T16:00:00Z"));
    assert.equal(r.status, "unconfirmed", String(gen));
    assert.equal(r.reason, "no-snapshot-time");
  }
});

check("14 completed bars → insufficient-history", () => {
  const closes = [...ramp(100, 106), 105.5];
  assert.equal(closes.length, 14);
  const { p, now } = snap(bars(closes));
  const r = exit(ladder(), p, now);
  assert.equal(r.status, "unconfirmed");
  assert.equal(r.reason, "insufficient-history");
});

check("no leg open time → insufficient-history when reached", () => {
  const { p, now } = snap(bars(sellCloses(109)));
  const lad = ladder();
  lad.legs = lad.legs.map(() => ({ openAt: null }));
  const r = exit(lad, p, now);
  assert.equal(r.status, "unconfirmed");
  assert.equal(r.reason, "insufficient-history");
  lad.levels[1].reached = false;
  assert.equal(exit(lad, p, now), null);
});

check("newest buy before the first bar judges arming over the window", () => {
  for (const [last, status] of [
    [109, "sell"],
    [110, "holding"],
  ]) {
    const { p, now } = snap(bars(sellCloses(last)));
    const lad = ladder({ reached: false, openAt: "2020-01-01T09:00:00Z" });
    lad.legs = [{ openAt: new Date("2019-06-01T09:00:00Z") }, { openAt: new Date("2020-01-01T09:00:00Z") }];
    assert.equal(exit(lad, p, now).status, status);
  }
});

check("reached but no completed close at the exit price → no-close-at-tp", () => {
  const closes = [...flat(100, 10), ...ramp(100.5, 104.5)];
  const { p, now } = snap(bars(closes));
  const r = exit(ladder(), p, now);
  assert.equal(r.status, "unconfirmed");
  assert.equal(r.reason, "no-close-at-tp");
});

check("unresolved ticker → absent (reached), null (not reached)", () => {
  const { p, now } = snap(bars(sellCloses(109)));
  const lad = { ...ladder(), ticker: "ZZZ", name: "Zeta" };
  const r = exit(lad, p, now);
  assert.equal(r.status, "unconfirmed");
  assert.equal(r.reason, "absent");
  const notReached = ladder({ reached: false });
  assert.equal(exit({ ...notReached, ticker: "ZZZ", name: "Zeta" }, p, now), null);
});

check("rejected suffix candidate carries its reason", () => {
  const { now, gen } = snap(bars(sellCloses(109)));
  const p = payload(bars(sellCloses(109)), gen, "BBB.PA");
  const r = exit({ ...ladder(), ticker: "BBB.FR", name: "Gamma Unrelated" }, p, now);
  assert.equal(r.status, "unconfirmed");
  assert.equal(r.reason, "suffix-name-mismatch");
});

check("key without a well-formed d1 → no-data", () => {
  const { now, gen } = snap(bars(sellCloses(109)));
  for (const entry of [{}, { d1: null }, { d1: { t: [1, 2], c: [1] } }]) {
    const p = { generated_utc: gen, symbols: { AAA: entry } };
    const r = exit(ladder(), p, now);
    assert.equal(r.status, "unconfirmed");
    assert.equal(r.reason, "no-data");
  }
});

check("no scan-bars payload → not-checked (reached), null (not reached)", () => {
  for (const p of [undefined, null]) {
    assert.equal(exit(ladder(), p, Date.now()).status, "not-checked");
    assert.equal(exit(ladder({ reached: false }), p, Date.now()), null);
  }
});

check("short, unsupported and level-less ladders → null", () => {
  const { p, now } = snap(bars(sellCloses(109)));
  assert.equal(exit({ ...ladder(), direction: "short" }, p, now), null);
  assert.equal(exit({ ...ladder(), unsupported: true }, p, now), null);
  assert.equal(exit({ ...ladder(), levels: undefined }, p, now), null);
});

check("attachExitToLadders adds exit to each ladder", () => {
  const { p, now } = snap(bars(sellCloses(109)));
  const out = attachExitToLadders([ladder(), ladder({ reached: false, openAt: "2026-12-01T00:00:00Z" })], catalog, p, settings, now);
  assert.equal(out[0].exit.status, "sell");
  assert.equal(out[1].exit, null);
});

check("re-armed after a newer buy trails from the post-arming peak, not the pre-buy one", () => {
  for (const [last, status] of [
    [96, "holding"],
    [95, "sell"],
  ]) {
    const closes = [...flat(100, 10), ...ramp(100.5, 106), ...ramp(105.5, 80), ...ramp(80.5, 98), ...ramp(97.5, last)];
    const d1 = bars(closes);
    const buy = new Date(d1.t[closes.indexOf(80)] * 1000 + 9 * 3600 * 1000).toISOString();
    const { p, now } = snap(d1);
    const r = exit(ladder({ exitPrice: 95, reached: true, openAt: buy }), p, now);
    assert.equal(r.highestClose, 98, `last ${last}`);
    assert.ok(Math.abs(r.trailingLevel - 95.5) < 1e-9);
    assert.equal(r.status, status, `last ${last}`);
    assert.equal(r.armedDate, utcDate(d1.t[closes.indexOf(95, closes.indexOf(80))]));
  }
});

check("non-default atrMultiplier moves the trailing level", () => {
  const { p, now } = snap(bars(sellCloses(110)));
  const r = exitStatusForLadder(ladder(), catalog, p, { ...settings, atrMultiplier: 1 }, now);
  assert.ok(Math.abs(r.trailingLevel - 111) < 1e-9);
  assert.equal(r.status, "sell");
});

check("non-default atrPeriod moves the insufficient-history boundary", () => {
  const s20 = { ...settings, atrPeriod: 20 };
  const twenty = [...flat(100, 7), ...ramp(100, 106)];
  assert.equal(twenty.length, 20);
  let { p, now } = snap(bars(twenty));
  const r20 = exitStatusForLadder(ladder(), catalog, p, s20, now);
  assert.equal(r20.status, "unconfirmed");
  assert.equal(r20.reason, "insufficient-history");
  ({ p, now } = snap(bars([...twenty, 105.5])));
  const r21 = exitStatusForLadder(ladder(), catalog, p, s20, now);
  assert.equal(r21.status, "holding");
  assert.ok(Math.abs(r21.atr - 1) < 1e-9);
});

check("the active rung's own exit price is used (activeRung 1 and 3)", () => {
  const { p, now } = snap(bars(sellCloses(110)));
  const r1 = exit(
    {
      ...ladder(),
      activeRung: 1,
      levels: [
        { rung: 1, exitPrice: 110.5, reached: true },
        { rung: 2, exitPrice: 105, reached: null },
      ],
    },
    p,
    now,
  );
  assert.equal(r1.trailingLevel, 110.5);
  assert.equal(r1.status, "sell");
  const base = ladder();
  const r3 = exit(
    {
      ...base,
      activeRung: 3,
      levels: [base.levels[0], { ...base.levels[1], reached: null }, { rung: 3, exitPrice: 111.5, reached: true }],
    },
    p,
    now,
  );
  assert.equal(r3.trailingLevel, 111.5);
  assert.equal(r3.status, "sell");
});

check("undated payload: only the newest (forming) bar at the exit price does not arm", () => {
  const closes = [...flat(100, 10), ...ramp(100.5, 104.5), 105];
  const r = exit(ladder({ reached: false }), payload(bars(closes), undefined), Date.parse("2026-12-01T16:00:00Z"));
  assert.equal(r, null);
});

check("stale takes precedence over an unresolved ticker", () => {
  const { p, gen } = snap(bars(sellCloses(109)));
  const r = exit({ ...ladder(), ticker: "ZZZ", name: "Zeta" }, p, Date.parse(gen) + 19 * 3600 * 1000);
  assert.equal(r.status, "stale");
});

check("exactly 18 h old is not stale", () => {
  const { p, gen } = snap(bars(sellCloses(109)));
  assert.equal(exit(ladder(), p, Date.parse(gen) + 18 * 3600 * 1000).status, "sell");
});

check("non-finite atrPeriod or non-positive atrMultiplier → unconfirmed invalid-settings, never sell/holding", () => {
  const { p, now } = snap(bars(sellCloses(110)));
  for (const bad of [{ atrPeriod: NaN }, { atrPeriod: undefined }, { atrMultiplier: NaN }, { atrMultiplier: undefined }, { atrMultiplier: -1 }, { atrMultiplier: 0 }]) {
    const r = exitStatusForLadder(ladder(), catalog, p, { ...settings, ...bad }, now);
    assert.equal(r.status, "unconfirmed", JSON.stringify(bad));
    assert.equal(r.reason, "invalid-settings");
  }
});

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("all atr exit checks passed");
