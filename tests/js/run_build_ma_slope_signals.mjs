/* build-ma-slope-signals.mjs unit tests and the import gate. Dev-time only:
 *   node tests/js/run_build_ma_slope_signals.mjs
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildMaSlopeSignals } from "../../scripts/build-ma-slope-signals.mjs";
import { buySignalLine } from "../../web/buy-signal-row.js";
import { MA_SLOPE, signalIndices } from "../../web/indicators/ma-slope-signal.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const scriptPath = path.join(repoRoot, "scripts", "build-ma-slope-signals.mjs");

let failures = 0;

function fail(message) {
  failures += 1;
  console.error(`FAIL: ${message}`);
}

function assertEqual(actual, expected, label) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) fail(`${label}: got ${a}, expected ${e}`);
}

function asSeries(cs, t0 = 1_000_000, step = 86_400) {
  return cs.map((c, i) => ({ t: t0 + i * step, c }));
}

// Closes 100 for bars 0-1597, then 101, 102, 103: first buy signal at 1600.
function buySeries(extra = [103, 103]) {
  const cs = Array.from({ length: 1598 }, () => 100);
  cs.push(101, 102, 103, ...extra);
  return asSeries(cs);
}

function flatSeries(length) {
  return asSeries(Array.from({ length }, () => 100));
}

function throwingSeries(length = 1600) {
  const s = flatSeries(length);
  Object.defineProperty(s[10], "c", {
    get() {
      throw new Error("boom");
    },
  });
  return s;
}

const catalog = {
  generated_utc: "2026-09-07T12:00:00+00:00",
  symbols: [
    { ticker: "BUY.DE", enabled: true },
    { ticker: "FLAT.DE", enabled: true },
    { ticker: "SHORT.DE", enabled: true },
    { ticker: "OFF.US", enabled: false },
    { ticker: "NONE.DE", enabled: true },
    { ticker: "THROWS.DE", enabled: true },
  ],
};

const buy = buySeries();
const closesPayload = {
  symbols: {
    "BUY.DE": { d1: buy, h1: flatSeries(1600) },
    "FLAT.DE": { d1: flatSeries(1600), h1: flatSeries(1505) },
    "SHORT.DE": { d1: flatSeries(1504), h1: [] },
    "OFF.US": { d1: buy, h1: buy },
    "THROWS.DE": { d1: throwingSeries(), h1: buy },
  },
};

const artifact = buildMaSlopeSignals(catalog, closesPayload);

const D1_FIELDS = ["bars", "close", "close_time", "recent_buys", "sell", "status", "time"];
const core = (o) => ({ status: o.status, time: o.time });

// Shape.
{
  assertEqual(
    Object.keys(artifact).sort(),
    ["buy_min_bars", "generated_utc", "recent_buy_bars", "sell_min_bars", "signal_model_version", "symbols"],
    "top-level keys",
  );
  assertEqual(artifact.buy_min_bars, 1505, "buy_min_bars");
  assertEqual(artifact.sell_min_bars, 73, "sell_min_bars");
  assertEqual(artifact.recent_buy_bars, 20, "recent_buy_bars");
  assertEqual(artifact.buy_min_bars, MA_SLOPE.minBars, "buy_min_bars from the shared module");
  assertEqual(artifact.sell_min_bars, MA_SLOPE.sellMinBars, "sell_min_bars from the shared module");
  assertEqual(artifact.recent_buy_bars, MA_SLOPE.recentBuyBars, "recent_buy_bars from the shared module");
  assertEqual(artifact.generated_utc, catalog.generated_utc, "generated_utc from catalog");
  assertEqual(artifact.signal_model_version, 2, "signal_model_version");
  assertEqual(
    Object.keys(artifact.symbols),
    catalog.symbols.map((s) => s.ticker),
    "every catalog symbol present",
  );
  for (const [ticker, entry] of Object.entries(artifact.symbols)) {
    assertEqual(Object.keys(entry).sort(), ["d1", "h1"], `${ticker} entry keys`);
    assertEqual(Object.keys(entry.d1).sort(), D1_FIELDS, `${ticker} d1 keys`);
    assertEqual(Object.keys(entry.h1).sort(), ["status", "time"], `${ticker} h1 keys`);
  }
}

// Statuses.
{
  const s = artifact.symbols;
  assertEqual(core(s["BUY.DE"].d1), { status: "buy", time: buy[1600].t }, "buy d1");
  assertEqual(s["BUY.DE"].h1, { status: "no-signal", time: null }, "no-signal h1");
  assertEqual(core(s["FLAT.DE"].d1), { status: "no-signal", time: null }, "1600 flat bars");
  assertEqual(s["FLAT.DE"].h1, { status: "no-signal", time: null }, "exactly 1505 bars");
  assertEqual(core(s["SHORT.DE"].d1), { status: "insufficient-history", time: null }, "1504 bars");
  assertEqual(s["SHORT.DE"].h1, { status: "insufficient-history", time: null }, "empty series");
  assertEqual(core(s["OFF.US"].d1), { status: "not-screened", time: null }, "disabled d1");
  assertEqual(s["OFF.US"].h1, { status: "not-screened", time: null }, "disabled h1");
  assertEqual(core(s["NONE.DE"].d1), { status: "insufficient-history", time: null }, "missing symbol d1");
  assertEqual(s["NONE.DE"].h1, { status: "insufficient-history", time: null }, "missing symbol h1");
  assertEqual(core(s["THROWS.DE"].d1), { status: "insufficient-history", time: null }, "throwing d1");
  assertEqual(s["THROWS.DE"].h1, { status: "buy", time: buy[1600].t }, "other timeframe survives");
}

// No bar lists, SMA values or sizes anywhere.
{
  for (const [ticker, entry] of Object.entries(artifact.symbols)) {
    for (const tf of ["d1", "h1"]) {
      for (const [k, v] of Object.entries(entry[tf])) {
        if (k === "recent_buys") continue;
        if (v !== null && typeof v === "object") fail(`${ticker} ${tf}.${k} holds a nested value`);
      }
    }
  }
  if (/sma|size|lot/i.test(JSON.stringify(artifact).replace(/signal_model_version|close/g, ""))) {
    fail("artifact leaks SMA or size fields");
  }
}

// D1 lot facts.
{
  const s = artifact.symbols;
  // 1603 bars: newest complete bar is index 1601.
  assertEqual(
    s["BUY.DE"].d1,
    {
      status: "buy",
      time: buy[1600].t,
      bars: 1603,
      close: 103,
      close_time: buy[1601].t,
      sell: false,
      recent_buys: [{ time: buy[1600].t, bars_ago: 1 }],
    },
    "buy d1 facts",
  );
  assertEqual(
    s["OFF.US"].d1,
    {
      status: "not-screened",
      time: null,
      bars: null,
      close: null,
      close_time: null,
      sell: null,
      recent_buys: [],
    },
    "disabled d1 facts",
  );
  assertEqual(s["OFF.US"].h1, { status: "not-screened", time: null }, "disabled h1");
  assertEqual(
    s["NONE.DE"].d1,
    {
      status: "insufficient-history",
      time: null,
      bars: 0,
      close: null,
      close_time: null,
      sell: null,
      recent_buys: [],
    },
    "no stored bars d1",
  );
  assertEqual(s["THROWS.DE"].d1.bars, null, "throwing d1 nulls bars");
  assertEqual(s["THROWS.DE"].d1.recent_buys, [], "throwing d1 empties recent_buys");
  assertEqual(s["FLAT.DE"].d1.sell, false, "flat series does not sell");
  assertEqual(s["FLAT.DE"].d1.close_time, closesPayload.symbols["FLAT.DE"].d1[1598].t, "flat close_time");
}

// Throwing computation on a short series nulls every d1 field.
{
  const a = buildMaSlopeSignals(
    { generated_utc: "g", symbols: [{ ticker: "T", enabled: true }, { ticker: "U", enabled: true }] },
    { symbols: { T: { d1: throwingSeries(500), h1: [] }, U: { d1: flatSeries(500), h1: [] } } },
  );
  assertEqual(
    a.symbols.T.d1,
    { status: "insufficient-history", time: null, bars: null, close: null, close_time: null, sell: null, recent_buys: [] },
    "throwing 500-bar d1",
  );
  assertEqual(
    a.symbols.U.d1,
    {
      status: "insufficient-history",
      time: null,
      bars: 500,
      close: 100,
      close_time: flatSeries(500)[498].t,
      sell: false,
      recent_buys: [],
    },
    "short series still reports sell state and close",
  );
}

// Long history: the newest signal is far outside the recent window.
{
  const cs = Array.from({ length: 9000 }, () => 100);
  cs[8397] = 101;
  cs[8398] = 102;
  for (let i = 8399; i < 9000; i++) cs[i] = 103;
  const series = asSeries(cs);
  const a = buildMaSlopeSignals(
    { generated_utc: "g", symbols: [{ ticker: "L", enabled: true }] },
    { symbols: { L: { d1: series, h1: [] } } },
  );
  const d1 = a.symbols.L.d1;
  assertEqual(d1.status, "buy", "9000-bar status");
  assertEqual(d1.time, series[8399].t, "9000-bar time is 600 bars before the newest");
  assertEqual(d1.bars, 9000, "9000-bar bars");
  assertEqual(d1.recent_buys, [], "9000-bar recent_buys");
}

// Recent signals carry their distance, newest first.
{
  const cs = Array.from({ length: 1598 }, () => 100);
  cs.push(101, 102, 103);
  while (cs.length < 1688) cs.push(103);
  cs.push(104, 105, 106);
  while (cs.length < 1700) cs.push(106);
  const series = asSeries(cs);
  assertEqual(signalIndices(cs), [1600, 1690], "fixture signals");
  const a = buildMaSlopeSignals(
    { generated_utc: "g", symbols: [{ ticker: "R", enabled: true }] },
    { symbols: { R: { d1: series, h1: [] } } },
  );
  const d1 = a.symbols.R.d1;
  assertEqual(d1.recent_buys, [{ time: series[1690].t, bars_ago: 8 }], "recent_buys");
  assertEqual(d1.time, series[1690].t, "time is the newest signal");
  assertEqual(d1.recent_buys[0].time, d1.time, "first recent buy equals time");
  assertEqual(d1.close, 106, "close of bar N-2");
  assertEqual(d1.close_time, series[1698].t, "close_time of bar N-2");
}

// Two recent signals are listed newest first.
{
  const cs = Array.from({ length: 1598 }, () => 100);
  cs.push(101, 102, 103, 103, 103, 99, 99, 99, 101, 102, 103);
  while (cs.length < 1620) cs.push(103);
  const series = asSeries(cs);
  assertEqual(signalIndices(cs), [1600, 1608], "two-signal fixture");
  const a = buildMaSlopeSignals(
    { generated_utc: "g", symbols: [{ ticker: "R2", enabled: true }] },
    { symbols: { R2: { d1: series, h1: [] } } },
  );
  const d1 = a.symbols.R2.d1;
  assertEqual(
    d1.recent_buys,
    [
      { time: series[1608].t, bars_ago: 10 },
      { time: series[1600].t, bars_ago: 18 },
    ],
    "recent_buys newest first",
  );
  assertEqual(d1.recent_buys[0].time, d1.time, "first recent buy equals time");
}

// The sell condition holds on the newest complete bar.
{
  const cs = Array.from({ length: 100 }, () => 100);
  cs[97] = 99;
  cs[98] = 98;
  const a = buildMaSlopeSignals(
    { generated_utc: "g", symbols: [{ ticker: "S", enabled: true }] },
    { symbols: { S: { d1: asSeries(cs), h1: [] } } },
  );
  assertEqual(a.symbols.S.d1.sell, true, "sell holds at N-2");
  assertEqual(a.symbols.S.d1.close, 98, "close of the sell bar");
}

// The sidebar reads a version-2 d1 object like a two-field one.
{
  const now = Date.UTC(2026, 8, 7, 12);
  for (const key of ["BUY.DE", "FLAT.DE", "SHORT.DE", "OFF.US"]) {
    const full = artifact.symbols[key];
    const slim = { d1: core(full.d1), h1: full.h1 };
    for (const tf of ["d1", "h1"]) {
      assertEqual(buySignalLine(full, tf, now), buySignalLine(slim, tf, now), `${key} ${tf} sidebar line`);
    }
  }
}

// Artifact time equals the newest triangle the shared computation reports.
{
  const cs = buySeries([104, 105]);
  while (cs.length < 1700) cs.push({ t: cs[cs.length - 1].t + 86_400, c: 100 });
  const more = [110, 111, 112, 112];
  for (const c of more) cs.push({ t: cs[cs.length - 1].t + 86_400, c });
  const idx = signalIndices(cs.map((b) => b.c));
  const a = buildMaSlopeSignals(
    { generated_utc: "x", symbols: [{ ticker: "A", enabled: true }] },
    { symbols: { A: { d1: cs, h1: [] } } },
  );
  assertEqual(idx.length, 2, "fixture has two signals");
  assertEqual(a.symbols.A.d1.time, cs[idx[idx.length - 1]].t, "time equals newest signal bar");
}

// Rebuild stability and input immutability.
{
  const again = buildMaSlopeSignals(catalog, closesPayload);
  assertEqual(again.signal_model_version, artifact.signal_model_version, "version stable");
  assertEqual(again.symbols, artifact.symbols, "symbols stable");
  const empty = buildMaSlopeSignals(
    { generated_utc: "g", symbols: [{ ticker: "E", enabled: true }, { ticker: "F", enabled: false }] },
    { symbols: {} },
  );
  assertEqual(
    empty.symbols,
    {
      E: {
        d1: { status: "insufficient-history", time: null, bars: 0, close: null, close_time: null, sell: null, recent_buys: [] },
        h1: { status: "insufficient-history", time: null },
      },
      F: {
        d1: { status: "not-screened", time: null, bars: null, close: null, close_time: null, sell: null, recent_buys: [] },
        h1: { status: "not-screened", time: null },
      },
    },
    "empty store",
  );
}

// CLI.
{
  const dir = mkdtempSync(path.join(tmpdir(), "ma-slope-"));
  try {
    const catPath = path.join(dir, "catalog.json");
    const closesPath = path.join(dir, "closes.json");
    const plain = {
      symbols: {
        "BUY.DE": closesPayload.symbols["BUY.DE"],
        "FLAT.DE": closesPayload.symbols["FLAT.DE"],
      },
    };
    const cat = { generated_utc: "2026-09-07T12:00:00+00:00", symbols: catalog.symbols.slice(0, 2) };
    writeFileSync(catPath, JSON.stringify(cat));
    writeFileSync(closesPath, JSON.stringify(plain));
    const expected = buildMaSlopeSignals(cat, plain);
    const out = execFileSync("node", [scriptPath, catPath, closesPath], { encoding: "utf8" });
    assertEqual(JSON.parse(out), expected, "CLI stdout");
    const outPath = path.join(dir, "out.json");
    execFileSync("node", [scriptPath, catPath, closesPath, "--output", outPath], { encoding: "utf8" });
    assertEqual(JSON.parse(readFileSync(outPath, "utf8")), expected, "CLI --output");
    let status = 0;
    try {
      execFileSync("node", [scriptPath, catPath, path.join(dir, "missing.json")], { stdio: "pipe" });
    } catch (err) {
      status = err.status;
    }
    if (status === 0) fail("CLI must exit non-zero for an unreadable input");

    // A symlinked path must still run main().
    const real = path.join(dir, "real");
    mkdirSync(path.join(real, "scripts"), { recursive: true });
    mkdirSync(path.join(real, "web", "indicators"), { recursive: true });
    writeFileSync(path.join(real, "scripts", "build-ma-slope-signals.mjs"), readFileSync(scriptPath));
    writeFileSync(
      path.join(real, "web", "indicators", "ma-slope-signal.js"),
      readFileSync(path.join(repoRoot, "web", "indicators", "ma-slope-signal.js")),
    );
    symlinkSync(real, path.join(dir, "link"));
    const linked = path.join(dir, "link", "scripts", "build-ma-slope-signals.mjs");
    const viaLink = execFileSync("node", [linked, catPath, closesPath], { encoding: "utf8" });
    assertEqual(viaLink.length > 0 ? JSON.parse(viaLink) : null, expected, "CLI through a symlink stdout");
    const linkOut = path.join(dir, "link-out.json");
    execFileSync("node", [linked, catPath, closesPath, "--output", linkOut], { encoding: "utf8" });
    assertEqual(JSON.parse(readFileSync(linkOut, "utf8")), expected, "CLI through a symlink --output");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Import gate.
const ALLOWED_BUILTINS = new Set(["node:fs", "node:path", "node:url"]);

/* Removes comments only; string and template contents are kept because they
 * hold the specifiers. */
function stripComments(source) {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i++;
    } else if (ch === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? source.length : end + 2;
      out += " ";
    } else if (ch === '"' || ch === "'" || ch === "`") {
      let j = i + 1;
      while (j < source.length && source[j] !== ch) j += source[j] === "\\" ? 2 : 1;
      out += source.slice(i, j + 1);
      i = j + 1;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

function scanCode(file, code, root, fallback) {
  const violations = [];
  const relative = [];
  const handled = new Set();
  const judgedRanges = [];

  const judge = (specifier, m) => {
    handled.add(m.index);
    judgedRanges.push([m.index, m.index + m[0].length]);
    if (ALLOWED_BUILTINS.has(specifier)) return;
    if (specifier.startsWith("./") || specifier.startsWith("../")) {
      const resolved = path.resolve(path.dirname(file), specifier);
      const rel = path.relative(root, resolved);
      if (rel.startsWith("..") || path.isAbsolute(rel)) {
        violations.push({ file, specifier, reason: "escapes the repository" });
      } else {
        relative.push(resolved);
      }
      return;
    }
    violations.push({ file, specifier, reason: "not allowed" });
  };

  for (const m of code.matchAll(/\bimport\s*\(/g)) {
    handled.add(m.index);
    violations.push({ file, specifier: "import(", reason: "dynamic import" });
  }
  for (const m of code.matchAll(/\brequire\s*\(/g)) {
    violations.push({ file, specifier: "require(", reason: "require" });
  }
  for (const m of code.matchAll(/\bimport\b(?!\s*[.(])\s*(?:[^"'`;]*?\bfrom\s*)?(["'])([^"'\n]*)\1/g)) {
    judge(m[2], m);
  }
  for (const m of code.matchAll(/\bexport\s*(?:\*(?:\s*as\s+(?:"[^"]*"|'[^']*'|[^\s"'`;]+))?|\{[^}]*\})\s*from\s*(["'])([^"'\n]*)\1/g)) {
    judge(m[2], m);
  }
  if (!fallback) {
    for (const m of code.matchAll(/\b(?:from|import)(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)*(["'`])([^"'`\n]*)\1/g)) {
      if (m[1] === "`") {
        violations.push({ file, specifier: m[2], reason: "template specifier" });
      } else {
        judge(m[2], m);
      }
    }
    const staticStarts = new Set(judgedRanges.map(([lo]) => lo));
    for (const m of code.matchAll(/\bimport\b(?![\w$-])/g)) {
      const meta = /^\s*\.\s*meta\b/.test(code.slice(m.index + m[0].length));
      const prose = /^\s+[A-Za-z_$]/.test(code.slice(m.index + m[0].length));
      if (!meta && !prose && !staticStarts.has(m.index)) {
        violations.push({ file, specifier: "import", reason: "import not judged as a static statement" });
      }
    }
    for (const m of code.matchAll(/\brequire\b(?![\w$-])/g)) {
      violations.push({ file, specifier: "require", reason: "require identifier" });
    }
  }
  if (fallback) {
    for (const m of code.matchAll(/\bfrom\s*["'`]/g)) {
      if (!judgedRanges.some(([lo, hi]) => m.index >= lo && m.index < hi)) {
        violations.push({ file, specifier: "(unreadable)", reason: "unreadable from clause" });
      }
    }
    for (const m of code.matchAll(/\bimport\b(?!\s*[.(])/g)) {
      if (!handled.has(m.index)) {
        violations.push({ file, specifier: "(unreadable)", reason: "unreadable import" });
      }
    }
  }
  return { violations, relative };
}

/* The comment-stripped scan reads statements and fails on anything it cannot
 * read. The unstripped scan is a conservative backstop that does not depend on
 * the stripper: it judges every quoted specifier following \`from\` or a bare
 * \`import\`, with whitespace and comments in between, fails any other
 * \`import\` (except \`import.meta\` and \`import\` before a word) and any
 * \`require\`, so prose and commented-out mentions fail closed too. The loader
 * gate below is the authoritative check for what actually loads. */
function checkImportSource(file, source, root) {
  const stripped = scanCode(file, stripComments(source), root, true);
  const raw = scanCode(file, source, root, false);
  const seen = new Set();
  const violations = [];
  for (const v of [...stripped.violations, ...raw.violations]) {
    const key = `${v.specifier}|${v.reason}`;
    if (!seen.has(key)) {
      seen.add(key);
      violations.push(v);
    }
  }
  return { violations, relative: [...new Set([...stripped.relative, ...raw.relative])] };
}

function checkGraph(entry, root, read) {
  const seen = new Set();
  const violations = [];
  const queue = [entry];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    const result = checkImportSource(file, read(file), root);
    violations.push(...result.violations);
    queue.push(...result.relative);
  }
  return { violations, files: [...seen] };
}

{
  const root = "/repo";
  const file = "/repo/scripts/x.mjs";
  const ok = (source, label) => {
    const r = checkImportSource(file, source, root);
    if (r.violations.length) fail(`gate should pass ${label}: ${JSON.stringify(r.violations)}`);
  };
  const bad = (source, label, specifier) => {
    const r = checkImportSource(file, source, root);
    if (!r.violations.length) fail(`gate should fail ${label}`);
    else if (specifier && !r.violations.some((v) => v.specifier === specifier && v.file === file)) {
      fail(`gate should name ${file} and ${specifier} for ${label}: ${JSON.stringify(r.violations)}`);
    }
  };

  ok('import { a } from "../web/indicators/ma-slope-signal.js";', "in-repo relative import");
  ok('import { a } from "./sibling.js";', "sibling import");
  ok('import { readFileSync } from "node:fs";\nimport path from "node:path";\nimport { fileURLToPath, pathToFileURL } from "node:url";', "allowed built-ins");
  ok("// prose about imports and import-free modules\nconst a = 1;", "comment prose");
  ok('import "./side-effect.js";', "side-effect relative import");
  ok('export { a } from "./a.js";\nexport * from "./b.js";', "relative re-exports");

  bad('import _ from "lodash";', "bare package", "lodash");
  bad('import fs from "fs";', "unprefixed builtin", "fs");
  bad('import x from "https://example.invalid/x.js";', "URL", "https://example.invalid/x.js");
  bad('import https from "node:https";', "node:https", "node:https");
  bad('import net from "node:net";', "node:net", "node:net");
  bad('import cp from "node:child_process";', "node:child_process", "node:child_process");
  bad('import {\n  x\n} from\n  "lodash"', "multi-line import", "lodash");
  bad('const m = await import("lodash");', "dynamic import");
  bad('const m = require("lodash");', "require");
  bad('import x from "../../outside/x.js";', "escaping relative path", "../../outside/x.js");
  bad('import "lodash";', "side-effect bare import", "lodash");
  bad('export { a } from "lodash";', "re-export from package", "lodash");
  bad('export * from "node:net";', "star re-export of net", "node:net");
  bad("import x from `lodash`;", "template literal specifier");
  bad("import x from lodash;", "unreadable specifier");
  bad('const g = "data/*.json";\nimport _ from "lodash";\n/** doc */\n', "import after a glob string", "lodash");
  bad('const u = "a//b"; import _ from "lodash";', "import after a // string", "lodash");
  bad('export * as "ns" from "lodash";', "string export namespace", "lodash");
  bad('export * as ñ from "node:net";', "non-ASCII export namespace", "node:net");
  bad("export { a } from `lodash`;", "template export specifier");
  bad('const SEP = /\\//; import net from "node:net";', "import after a regex literal with //", "node:net");
  bad('const STARS = /\\/*/g;\nimport net from "node:net";\n/** probe */', "import after a regex literal with /*", "node:net");
  bad('const T = `${`//`}`; import net from "node:net";', "import after a nested template //", "node:net");
  bad('const T = `${`/*`}`;\nimport net from "node:net";\nconst U = `*/`;', "import after a nested template /*", "node:net");
  bad('const SEP = /\\//; import net from /*x*/ "node:net";', "comment before the specifier", "node:net");
  bad('const T = `${`//`}`; import net from /*x*/ "node:net";', "comment before the specifier after a nested template", "node:net");
  bad('const SEP = /\\//; import n, * as m from /*x*/"node:net";', "default and namespace import with a comment", "node:net");
  bad('const SEP = /\\//; export * from /*x*/ "node:net";', "export * with a comment", "node:net");
  bad('const S=/\\//; import /*x*/ "node:net";', "side-effect import with a comment", "node:net");
  bad('const S = /\\//; function f(){ return import/**/("node:net"); }', "dynamic import with a comment after a regex literal");
  bad('const T = `${`//`}`; function f(){ return import/**/("node:net"); }', "dynamic import with a comment after a nested template");
  bad('const S = /\\//; function f(){ return import //x\n("node:net"); }', "dynamic import with a line comment");
  bad('const S = /\\//; function f(){ return require/**/("node:net"); }', "require with a comment");
  ok("const u = import.meta.url; const m = import . meta.main;", "import.meta");
  bad('// import x from "lodash"\nconst a = 1;', "commented-out forbidden import fails closed", "lodash");
}

// Real build graph.
{
  const result = checkGraph(scriptPath, repoRoot, (f) => readFileSync(f, "utf8"));
  if (result.violations.length) fail(`real build graph violates the gate: ${JSON.stringify(result.violations)}`);
  const names = result.files.map((f) => path.relative(repoRoot, f)).sort();
  assertEqual(
    names,
    ["scripts/build-ma-slope-signals.mjs", "web/indicators/ma-slope-signal.js"],
    "real build graph files",
  );
}

// Loader gate: run the build under Node's resolve hook and check every
// specifier it actually resolves.
const HOOK_SOURCE = `
import { registerHooks } from "node:module";
import { appendFileSync } from "node:fs";
registerHooks({
  resolve(specifier, context, nextResolve) {
    const result = nextResolve(specifier, context);
    appendFileSync(process.env.LOADER_GATE_LOG, JSON.stringify({ specifier, url: result.url, parent: context.parentURL ?? null }) + "\\n");
    return result;
  },
});
`;

function runLoaderGate(script, root, workDir) {
  const hook = path.join(workDir, "loader-gate-hook.mjs");
  const log = path.join(workDir, "loader-gate.log");
  const cat = path.join(workDir, "gate-catalog.json");
  const closes = path.join(workDir, "gate-closes.json");
  writeFileSync(hook, HOOK_SOURCE);
  writeFileSync(log, "");
  writeFileSync(cat, JSON.stringify({ generated_utc: "g", symbols: [{ ticker: "A", enabled: true }] }));
  writeFileSync(closes, JSON.stringify({ symbols: {} }));
  execFileSync(
    "node",
    ["--import", hook, script, cat, closes, "--output", path.join(workDir, "gate-out.json")],
    { env: { ...process.env, LOADER_GATE_LOG: log }, stdio: "pipe" },
  );
  const realRoot = realpathSync(root);
  const resolved = readFileSync(log, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const violations = [];
  for (const { specifier, url, parent } of resolved) {
    const file = parent && parent.startsWith("file:") ? fileURLToPath(parent) : null;
    if (url.startsWith("node:")) {
      if (!ALLOWED_BUILTINS.has(url)) violations.push({ file, specifier, url });
    } else if (url.startsWith("file:")) {
      const rel = path.relative(realRoot, fileURLToPath(url));
      if (rel.startsWith("..") || path.isAbsolute(rel)) violations.push({ file, specifier, url });
    } else {
      violations.push({ file, specifier, url });
    }
  }
  return { violations, resolved };
}

{
  const dir = mkdtempSync(path.join(tmpdir(), "ma-slope-gate-"));
  try {
    const real = runLoaderGate(scriptPath, repoRoot, dir);
    if (real.violations.length) fail(`loader gate: real graph violates: ${JSON.stringify(real.violations)}`);
    const urls = real.resolved.map((r) => r.url);
    if (!urls.some((u) => u.endsWith("/web/indicators/ma-slope-signal.js"))) {
      fail("loader gate did not observe the shared module being resolved");
    }

    const copyRoot = path.join(dir, "copy");
    mkdirSync(path.join(copyRoot, "scripts"), { recursive: true });
    mkdirSync(path.join(copyRoot, "web", "indicators"), { recursive: true });
    const copiedScript = path.join(copyRoot, "scripts", "build-ma-slope-signals.mjs");
    const copiedModule = path.join(copyRoot, "web", "indicators", "ma-slope-signal.js");
    writeFileSync(copiedScript, readFileSync(scriptPath));
    const moduleSource = readFileSync(path.join(repoRoot, "web", "indicators", "ma-slope-signal.js"), "utf8");
    writeFileSync(copiedModule, moduleSource);
    const clean = runLoaderGate(copiedScript, copyRoot, dir);
    if (clean.violations.length) fail(`loader gate: clean copy violates: ${JSON.stringify(clean.violations)}`);

    for (const [label, line] of [
      ["regex literal with //", 'const SEP = /\\//; import net from "node:net";'],
      ["regex literal with /*", 'const STARS = /\\/*/g;\nimport net from "node:net";\n/** probe */'],
      ["nested template", 'const T = `${`//`}`; import net from "node:net";'],
      ["comment before the specifier", 'const SEP = /\\//; import net from /*x*/ "node:net";'],
      ["export * with a comment", 'const SEP = /\\//; export * from /*x*/ "node:net";'],
    ]) {
      writeFileSync(copiedModule, `${moduleSource}\n${line}\n`);
      const r = runLoaderGate(copiedScript, copyRoot, dir);
      if (!r.violations.some((v) => v.url === "node:net" && v.specifier === "node:net" && v.file && realpathSync(v.file) === realpathSync(copiedModule))) {
        fail(`loader gate should reject node:net from the shared module after ${label}: ${JSON.stringify(r.violations)}`);
      }
      const staticResult = checkGraph(copiedScript, copyRoot, (f) => readFileSync(f, "utf8"));
      if (!staticResult.violations.some((v) => v.specifier === "node:net")) {
        fail(`static gate should reject node:net after ${label}`);
      }
    }

    writeFileSync(copiedModule, `${moduleSource}\nimport "../../escape.js";\n`);
    writeFileSync(path.join(dir, "escape.js"), "export {};\n");
    writeFileSync(path.join(copyRoot, "escape.js"), "export {};\n");
    const ok = runLoaderGate(copiedScript, copyRoot, dir);
    if (ok.violations.length) fail(`loader gate: in-repo extra module should pass: ${JSON.stringify(ok.violations)}`);
    writeFileSync(copiedModule, `${moduleSource}\nimport "../../../escape.js";\n`);
    const escaped = runLoaderGate(copiedScript, copyRoot, dir);
    if (!escaped.violations.length) fail("loader gate should reject a module outside the repository root");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Importing the module must not run main() or throw under a non-file argv[1].
{
  const url = pathToFileURL(scriptPath).href;
  const out = execFileSync(
    "node",
    [
      "--input-type=module",
      "-e",
      `const m = await import(${JSON.stringify(url)}); console.log(typeof m.buildMaSlopeSignals);`,
      "somearg",
    ],
    { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
  );
  assertEqual(out.trim(), "function", "import with a non-file argv[1]");
}

if (failures > 0) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("build-ma-slope-signals tests passed");
