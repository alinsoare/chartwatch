/* build-ma-slope-signals.mjs unit tests and the import gate. Dev-time only:
 *   node tests/js/run_build_ma_slope_signals.mjs
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { buildMaSlopeSignals } from "../../scripts/build-ma-slope-signals.mjs";
import { signalIndices } from "../../web/indicators/ma-slope-signal.js";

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

function throwingSeries() {
  const s = flatSeries(1600);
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

// Shape.
{
  assertEqual(
    Object.keys(artifact).sort(),
    ["generated_utc", "signal_model_version", "symbols"],
    "top-level keys",
  );
  assertEqual(artifact.generated_utc, catalog.generated_utc, "generated_utc from catalog");
  assertEqual(artifact.signal_model_version, 1, "signal_model_version");
  assertEqual(
    Object.keys(artifact.symbols),
    catalog.symbols.map((s) => s.ticker),
    "every catalog symbol present",
  );
  for (const [ticker, entry] of Object.entries(artifact.symbols)) {
    assertEqual(Object.keys(entry).sort(), ["d1", "h1"], `${ticker} entry keys`);
    for (const tf of ["d1", "h1"]) {
      assertEqual(Object.keys(entry[tf]).sort(), ["status", "time"], `${ticker} ${tf} keys`);
    }
  }
}

// Statuses.
{
  const s = artifact.symbols;
  assertEqual(s["BUY.DE"].d1, { status: "buy", time: buy[1600].t }, "buy d1");
  assertEqual(s["BUY.DE"].h1, { status: "no-signal", time: null }, "no-signal h1");
  assertEqual(s["FLAT.DE"].d1, { status: "no-signal", time: null }, "1600 flat bars");
  assertEqual(s["FLAT.DE"].h1, { status: "no-signal", time: null }, "exactly 1505 bars");
  assertEqual(s["SHORT.DE"].d1, { status: "insufficient-history", time: null }, "1504 bars");
  assertEqual(s["SHORT.DE"].h1, { status: "insufficient-history", time: null }, "empty series");
  assertEqual(s["OFF.US"].d1, { status: "not-screened", time: null }, "disabled d1");
  assertEqual(s["OFF.US"].h1, { status: "not-screened", time: null }, "disabled h1");
  assertEqual(s["NONE.DE"].d1, { status: "insufficient-history", time: null }, "missing symbol d1");
  assertEqual(s["NONE.DE"].h1, { status: "insufficient-history", time: null }, "missing symbol h1");
  assertEqual(s["THROWS.DE"].d1, { status: "insufficient-history", time: null }, "throwing d1");
  assertEqual(s["THROWS.DE"].h1, { status: "buy", time: buy[1600].t }, "other timeframe survives");
}

// No sell, price or size facts anywhere.
{
  const text = JSON.stringify(artifact);
  if (/sell|exit|price|sma|size/i.test(text.replace(/signal_model_version/, ""))) {
    fail("artifact leaks sell, exit, price, SMA or size fields");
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
      E: { d1: { status: "insufficient-history", time: null }, h1: { status: "insufficient-history", time: null } },
      F: { d1: { status: "not-screened", time: null }, h1: { status: "not-screened", time: null } },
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

/* Returns { violations: [{file, specifier, reason}], relative: [absolute paths] }. */
function checkImportSource(file, source, root) {
  const violations = [];
  const relative = [];
  const code = stripComments(source);
  const handled = new Set();

  const judge = (specifier, index) => {
    handled.add(index);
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
    judge(m[2], m.index);
  }
  const judgedRanges = [];
  for (const m of code.matchAll(/\bexport\s*(?:\*(?:\s*as\s+(?:"[^"]*"|'[^']*'|[^\s"'`;]+))?|\{[^}]*\})\s*from\s*(["'])([^"'\n]*)\1/g)) {
    judge(m[2], m.index);
    judgedRanges.push([m.index, m.index + m[0].length]);
  }
  for (const m of code.matchAll(/\bimport\b(?!\s*[.(])\s*(?:[^"'`;]*?\bfrom\s*)?(["'])([^"'\n]*)\1/g)) {
    judgedRanges.push([m.index, m.index + m[0].length]);
  }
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
  return { violations, relative };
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
  ok('import { readFileSync } from "node:fs";\nimport path from "node:path";\nimport { fileURLToPath } from "node:url";', "allowed built-ins");
  ok('// import x from "lodash"\n/* require("x") */\nconst a = 1;', "imports inside comments");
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

if (failures > 0) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log("build-ma-slope-signals tests passed");
