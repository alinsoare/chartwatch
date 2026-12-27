#!/usr/bin/env node
/**
 * Build data/ma-slope-signals.json from catalog + full-history closes.
 *
 * Imports only the shared signal module and node: built-ins; the release job
 * runs this with a repository token reachable.
 *
 * Usage:
 *   node scripts/build-ma-slope-signals.mjs <catalog.json> <closes.json> [--output <path>]
 *
 * closes.json: {"symbols": {"<ticker>": {"d1": [{"t", "c"}], "h1": [{"t", "c"}]}}}
 * Without --output, writes JSON to stdout. Exits non-zero on unreadable input.
 */

import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { latestSignal } from "../web/indicators/ma-slope-signal.js";

const SIGNAL_MODEL_VERSION = 1;
const TIMEFRAMES = ["d1", "h1"];

function usage() {
  console.error(
    "Usage: node scripts/build-ma-slope-signals.mjs <catalog.json> <closes.json> [--output <path>]",
  );
  process.exit(1);
}

function parseArgs(argv) {
  if (argv.length < 2) usage();
  const [catalogPath, closesPath] = argv;
  let outputPath = null;
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === "--output") {
      outputPath = argv[++i];
      if (!outputPath) usage();
    } else {
      usage();
    }
  }
  return { catalogPath, closesPath, outputPath };
}

function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (err) {
    console.error(`Failed to read ${label} at ${path}: ${err.message}`);
    process.exit(1);
  }
}

function signalFor(series) {
  try {
    const { status, time } = latestSignal(series);
    return { status, time };
  } catch {
    return { status: "insufficient-history", time: null };
  }
}

export function buildMaSlopeSignals(catalog, closes) {
  const symbols = {};
  for (const entry of catalog.symbols || []) {
    const out = {};
    for (const tf of TIMEFRAMES) {
      out[tf] = entry.enabled
        ? signalFor(closes?.symbols?.[entry.ticker]?.[tf])
        : { status: "not-screened", time: null };
    }
    symbols[entry.ticker] = out;
  }
  return {
    generated_utc: catalog.generated_utc,
    signal_model_version: SIGNAL_MODEL_VERSION,
    symbols,
  };
}

function main() {
  const { catalogPath, closesPath, outputPath } = parseArgs(process.argv.slice(2));
  const catalog = readJson(catalogPath, "catalog.json");
  const closes = readJson(closesPath, "closes.json");
  const json = JSON.stringify(buildMaSlopeSignals(catalog, closes));
  if (outputPath) {
    writeFileSync(outputPath, json, "utf8");
  } else {
    process.stdout.write(json);
  }
}

function isEntryPoint() {
  if (typeof import.meta.main === "boolean") return import.meta.main;
  try {
    return fileURLToPath(import.meta.url) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  main();
}
