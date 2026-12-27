// Enforces the generic broker naming over the content and path scopes.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const TEXT_EXT = new Set([".js", ".mjs", ".html", ".css", ".json", ".md", ".yaml"]);
const BINARY_EXT = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".ico", ".webp", ".xlsx", ".zip", ".zst",
  ".db", ".woff", ".woff2", ".ttf", ".pdf",
]);
const PATH_EXEMPT = ["docs/adr/", "openspec/adr/", "openspec/specs/", "openspec/changes/archive/"];
const NAME = "xtb";
const EXEMPT_WORDS = /textBaseline|textbook/gi;

function inContentScope(p) {
  return (
    p.startsWith("web/") ||
    p === "README.md" ||
    /^docs\/backtests\/[^/]+\.html$/.test(p) ||
    p === "openspec/config.yaml"
  );
}

function inPathScope(p) {
  return !PATH_EXEMPT.some((e) => p.startsWith(e));
}

export function findHits(text) {
  const hits = [];
  text.split("\n").forEach((line, i) => {
    if (line.replace(EXEMPT_WORDS, "").toLowerCase().includes(NAME)) hits.push(i + 1);
  });
  return hits;
}

export function classify(p) {
  const ext = path.extname(p).toLowerCase();
  if (BINARY_EXT.has(ext)) return "binary";
  if (TEXT_EXT.has(ext)) return "text";
  return "unknown";
}

export function configProblems(text) {
  const out = [];
  const want = ["data/candles/VWCE.DE/d1.json", "data/catalog.json", "data/ma-slope-signals.json"];
  const m = /Named exception[\s\S]*?automatic data check/.exec(text);
  if (!m) {
    out.push("named exception paragraph not found");
  } else {
    const listed = [...new Set(m[0].match(/data\/[\w./-]*\w/g) ?? [])].sort();
    for (const f of want) if (!listed.includes(f)) out.push(`exception missing ${f}`);
    for (const f of listed) if (!want.includes(f)) out.push(`exception must not name ${f}`);
  }
  for (const f of ["screener-scores.json", "scan-bars.json"]) {
    if (text.includes(f)) out.push(`must not name ${f}`);
  }
  if (findHits(text).length) out.push("names the broker");
  return out;
}

const failures = [];
function check(cond, msg) {
  if (!cond) failures.push(msg);
}

for (const s of ["XTB", "Xtb", "xtb-reports", "xtb_trading", "parseXtbReport", "xtbTicker", "XtbRow"]) {
  check(findHits(`a\n${s} here\n`).join() === "2", `self-test: ${s} must be flagged on line 2`);
}
for (const s of ["textBaseline", "ctx.textBaseline = 'top'", "a textbook case", "TEXTBOOK"]) {
  check(findHits(s).length === 0, `self-test: ${s} must be exempt`);
}
check(findHits("textbook xtb").length === 1, "self-test: exempt word must not mask a real hit");
check(classify("a/b.xlsx") === "binary", "self-test: xlsx is binary");
check(classify("web/a.js") === "text", "self-test: js is text");
check(classify("web/a.xyz") === "unknown", "self-test: unknown extension");
check(inPathScope("tests/fixtures/xtb-report/synthetic.xlsx"), "self-test: path scope covers fixtures");
check(!inPathScope("docs/adr/0001-x.md"), "self-test: ADRs exempt");
check(!inPathScope("openspec/changes/archive/x/y.md"), "self-test: archive exempt");
const EXC = (files) => `Named exception (reports page only): fetches ${files} on every page load, this is the automatic data check.`;
const THREE = "`data/catalog.json`, `data/ma-slope-signals.json` and `data/candles/VWCE.DE/d1.json`";
check(configProblems(EXC(THREE)).length === 0, "self-test: config ok");
check(configProblems(EXC("`data/catalog.json`")).length === 2, "self-test: config missing files");
check(
  configProblems(EXC(`${THREE} and \`data/screener-history.json\``)).join() ===
    "exception must not name data/screener-history.json",
  "self-test: a fourth file in the exception fails",
);
check(configProblems(EXC(THREE) + " data/scan-bars.json").length > 0, "self-test: scan-bars fails");
check(configProblems("no exception here").length > 0, "self-test: missing paragraph fails");

const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
  cwd: ROOT,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
})
  .split("\n")
  .filter(Boolean)
  .filter((p) => fs.existsSync(path.join(ROOT, p)));

for (const p of files) {
  if (inPathScope(p) && p.toLowerCase().replace(EXEMPT_WORDS, "").includes(NAME)) {
    failures.push(`path names the broker: ${p}`);
  }
  if (!inContentScope(p)) continue;
  const kind = classify(p);
  if (kind === "binary") continue;
  if (kind === "unknown") {
    failures.push(`unclassified extension: ${p}`);
    continue;
  }
  const hits = findHits(fs.readFileSync(path.join(ROOT, p), "utf8"));
  for (const n of hits) failures.push(`${p}:${n} names the broker`);
}

const cfg = path.join(ROOT, "openspec/config.yaml");
if (fs.existsSync(cfg)) {
  for (const m of configProblems(fs.readFileSync(cfg, "utf8"))) failures.push(`openspec/config.yaml: ${m}`);
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("broker naming ok");
