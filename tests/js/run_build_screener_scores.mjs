/* build-screener-scores.mjs unit tests. Dev-time only; run: node tests/js/run_build_screener_scores.mjs */

import { buildScreenerScores } from "../../scripts/build-screener-scores.mjs";
import { SCAN_CACHE_VERSION } from "../../web/screener/scan.js";
import { scoreInstrument } from "../../web/screener/score.js";

let failures = 0;

function check(name, actual, expected) {
  if (!Object.is(actual, expected)) {
    failures += 1;
    console.error(`FAIL ${name}: ${JSON.stringify(actual)} != ${JSON.stringify(expected)}`);
  }
}

function checkDeep(name, actual, expected) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) {
    failures += 1;
    console.error(`FAIL ${name}: ${a} != ${b}`);
  }
}

function bar(time, open, high, low, close) {
  return { time, open, high, low, close };
}

const catalog = {
  generated_utc: "2026-09-07T12:00:00+00:00",
  symbols: [
    {
      ticker: "ENABLED.DE",
      enabled: true,
      point_size: 0.01,
    },
    {
      ticker: "DISABLED.US",
      enabled: false,
      point_size: 0.01,
    },
    {
      ticker: "SHORT.DE",
      enabled: true,
      point_size: 0.01,
    },
    {
      ticker: "SCREENED.DE",
      enabled: true,
      point_size: 0.01,
    },
    {
      ticker: "THROWS.DE",
      enabled: true,
      point_size: 0.01,
    },
    {
      ticker: "MISSING.DE",
      enabled: true,
      point_size: 0.01,
    },
  ],
};

function wave(count, start, step) {
  return Array.from({ length: count }, (_, i) => {
    const mid = 100 + 10 * Math.sin(i / 7);
    return bar(start + i * step, mid, mid + 2, mid - 2, mid + 0.5);
  });
}

const scanBars = {
  generated_utc: "2026-09-07T12:00:00+00:00",
  symbols: {
    "ENABLED.DE": {
      d1: Array.from({ length: 5 }, (_, i) => bar(1_700_000_000 + i * 86400, 100, 120, 100, 110)),
      h1: Array.from({ length: 5 }, (_, i) => bar(1_700_000_000 + i * 3600, 100, 120, 100, 110)),
    },
    "SCREENED.DE": {
      d1: wave(400, 1_700_000_000, 86400),
      h1: wave(400, 1_700_000_000, 3600),
    },
    // A getter that throws guarantees the build script's catch fallback runs,
    // rather than relying on scoreInstrument dereferencing a null bar.
    "THROWS.DE": {
      get d1() {
        throw new Error("injected scoring failure");
      },
      h1: [],
    },
    "SHORT.DE": {
      d1: Array.from({ length: 5 }, (_, i) => bar(1_700_000_000 + i * 86400, 100, 120, 100, 110)),
      h1: Array.from({ length: 5 }, (_, i) => bar(1_700_000_000 + i * 3600, 100, 120, 100, 110)),
    },
  },
};

const payload = buildScreenerScores(catalog, scanBars);

check("generated_utc comes from catalog", payload.generated_utc, catalog.generated_utc);
check("scoring_model_version matches SCAN_CACHE_VERSION", payload.scoring_model_version, SCAN_CACHE_VERSION);
check("symbol_count", payload.symbol_count, 6);
check("enabled_count", payload.enabled_count, 5);
check("screened_count", payload.screened_count, 1);
check("scoring_model_version is 10", payload.scoring_model_version, 10);

for (const entry of catalog.symbols) {
  if (entry.ticker === "THROWS.DE") continue;
  const expected = !entry.enabled
    ? scoreInstrument({ enabled: false, seriesByTimeframe: {}, pointSize: entry.point_size })
    : scoreInstrument({
        enabled: true,
        seriesByTimeframe: scanBars.symbols?.[entry.ticker] ?? {},
        pointSize: entry.point_size,
      });
  checkDeep(`${entry.ticker} matches scoreInstrument()`, payload.symbols[entry.ticker], expected);
}

check("disabled symbol is not-screened", payload.symbols["DISABLED.US"].status, "not-screened");
check(
  "insufficient-history symbol is reported",
  payload.symbols["SHORT.DE"].status,
  "insufficient-history",
);

const screened = payload.symbols["SCREENED.DE"];
const screenedExpected = scoreInstrument({
  enabled: true,
  seriesByTimeframe: scanBars.symbols["SCREENED.DE"],
  pointSize: 0.01,
});
check("screened symbol is screened", screened.status, "screened");
check("screened entry carries a boolean macdExit", typeof screened.macdExit, "boolean");
check("screened macdExit equals scoreInstrument()", screened.macdExit, screenedExpected.macdExit);
check("disabled symbol carries macdExit null", payload.symbols["DISABLED.US"].macdExit, null);
check("missing-series symbol is not screened", payload.symbols["MISSING.DE"].status !== "screened", true);
check("missing-series symbol carries macdExit null", payload.symbols["MISSING.DE"].macdExit, null);
check("insufficient-history symbol carries macdExit null", payload.symbols["SHORT.DE"].macdExit, null);

check("throwing symbol falls back to insufficient-history", payload.symbols["THROWS.DE"].status, "insufficient-history");
check("throwing symbol fallback carries macdExit null", payload.symbols["THROWS.DE"].macdExit, null);
check("throwing symbol fallback has macdExit key", "macdExit" in payload.symbols["THROWS.DE"], true);
checkDeep("throwing symbol entry is exactly the catch fallback", payload.symbols["THROWS.DE"], {
  status: "insufficient-history",
  score: 0,
  marks: 0,
  reasons: [],
  rangePct: null,
  positionPct: null,
  headroomPct: null,
  macdExit: null,
});

if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("all build-screener-scores checks pass");
