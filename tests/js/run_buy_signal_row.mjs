/* Sidebar buy-signal line tests. Dev-time only; run:
 *   node tests/js/run_buy_signal_row.mjs */

import { buySignalLine } from "../../web/buy-signal-row.js";

let failures = 0;

function check(name, actual, expected) {
  if (!Object.is(actual, expected)) {
    failures += 1;
    console.error(`FAIL ${name}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);
  }
}

const sec = (iso) => Date.parse(iso) / 1000;
const ms = (iso) => Date.parse(iso);

function entry(d1, h1) {
  return { d1, h1 };
}

check(
  "D1 two days ago",
  buySignalLine(
    entry({ status: "buy", time: sec("2026-12-23T00:00:00Z") }, { status: "no-signal", time: null }),
    "d1",
    ms("2026-12-25T09:00:00Z"),
  ),
  "▲ buy · 2 d ago",
);

check(
  "H1 five hours ago",
  buySignalLine(
    entry({ status: "no-signal", time: null }, { status: "buy", time: sec("2026-12-24T10:00:00Z") }),
    "h1",
    ms("2026-12-24T15:59:00Z"),
  ),
  "▲ buy · 5 h ago",
);

check(
  "D1 counts calendar days across a weekend",
  buySignalLine(
    entry({ status: "buy", time: sec("2026-12-18T00:00:00Z") }, { status: "no-signal", time: null }),
    "d1",
    ms("2026-12-21T08:00:00Z"),
  ),
  "▲ buy · 3 d ago",
);

check(
  "D1 same day reads 0",
  buySignalLine(
    entry({ status: "buy", time: sec("2026-12-21T00:00:00Z") }, null),
    "d1",
    ms("2026-12-21T23:59:59Z"),
  ),
  "▲ buy · 0 d ago",
);

check(
  "D1 just after midnight is a new day",
  buySignalLine(
    entry({ status: "buy", time: sec("2026-12-20T00:00:00Z") }, null),
    "d1",
    ms("2026-12-21T00:00:01Z"),
  ),
  "▲ buy · 1 d ago",
);

check(
  "H1 under an hour reads 0",
  buySignalLine(
    entry(null, { status: "buy", time: sec("2026-12-24T10:00:00Z") }),
    "h1",
    ms("2026-12-24T10:59:59Z"),
  ),
  "▲ buy · 0 h ago",
);

check(
  "D1 clock behind clamps at 0",
  buySignalLine(
    entry({ status: "buy", time: sec("2026-12-23T00:00:00Z") }, null),
    "d1",
    ms("2026-12-20T09:00:00Z"),
  ),
  "▲ buy · 0 d ago",
);

check(
  "H1 clock behind clamps at 0",
  buySignalLine(
    entry(null, { status: "buy", time: sec("2026-12-24T10:00:00Z") }),
    "h1",
    ms("2026-12-24T07:30:00Z"),
  ),
  "▲ buy · 0 h ago",
);

const statuses = entry(
  { status: "no-signal", time: null },
  { status: "insufficient-history", time: null },
);
check("no-signal", buySignalLine(statuses, "d1", ms("2026-12-25T00:00:00Z")), "no buy signal");
check(
  "insufficient-history",
  buySignalLine(statuses, "h1", ms("2026-12-25T00:00:00Z")),
  "buy signal: insufficient history",
);
check(
  "not-screened",
  buySignalLine(
    entry({ status: "not-screened", time: null }, { status: "not-screened", time: null }),
    "d1",
    ms("2026-12-25T00:00:00Z"),
  ),
  "buy signal: not screened",
);

const now = ms("2026-12-25T00:00:00Z");
const unavailable = "buy signal: unavailable";
check("missing entry", buySignalLine(undefined, "d1", now), unavailable);
check("null entry", buySignalLine(null, "d1", now), unavailable);
check("non-object entry", buySignalLine("buy", "d1", now), unavailable);
check(
  "missing timeframe object",
  buySignalLine({ h1: { status: "no-signal", time: null } }, "d1", now),
  unavailable,
);
check("null timeframe object", buySignalLine(entry(null, null), "h1", now), unavailable);
check("sell status", buySignalLine(entry({ status: "sell", time: 1766448000 }, null), "d1", now), unavailable);
for (const status of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
  check(
    `prototype-key status ${status}`,
    buySignalLine(entry({ status, time: null }, null), "d1", now),
    unavailable,
  );
}
check("missing status", buySignalLine(entry({ time: 1766448000 }, null), "d1", now), unavailable);
check("buy with null time", buySignalLine(entry({ status: "buy", time: null }, null), "d1", now), unavailable);
check(
  "buy with string time",
  buySignalLine(entry({ status: "buy", time: "yesterday" }, null), "d1", now),
  unavailable,
);
check(
  "buy with numeric string time",
  buySignalLine(entry({ status: "buy", time: "1766448000" }, null), "d1", now),
  unavailable,
);
check(
  "buy with fractional time",
  buySignalLine(entry({ status: "buy", time: 1766448000.5 }, null), "d1", now),
  unavailable,
);
check("buy with NaN time", buySignalLine(entry({ status: "buy", time: NaN }, null), "d1", now), unavailable);
check(
  "buy with infinite time",
  buySignalLine(entry({ status: "buy", time: Infinity }, null), "d1", now),
  unavailable,
);
check(
  "unknown timeframe",
  buySignalLine(entry({ status: "no-signal", time: null }, null), "w1", now),
  unavailable,
);

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("all buy signal row checks pass");
