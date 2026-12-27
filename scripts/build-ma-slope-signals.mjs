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
 * Each d1 object also carries the newest complete close, the sell state and
 * recent buy signals for the reports page.
 *
 * closes.json: {"symbols": {"<ticker>": {"d1": [{"t", "c"}], "h1": [{"t", "c"}]}}}
 * Without --output, writes JSON to stdout. Exits non-zero on unreadable input.
 */

import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { MA_SLOPE, d1Facts, latestSignal } from "../web/indicators/ma-slope-signal.js";

const SIGNAL_MODEL_VERSION = 2;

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

const NULL_FACTS = { bars: null, close: null, close_time: null, sell: null };

function signalFor(series) {
  try {
    const { status, time } = latestSignal(series);
    return { status, time };
  } catch {
    return { status: "insufficient-history", time: null };
  }
}

function d1For(entry, series) {
  if (!entry.enabled) {
    return { status: "not-screened", time: null, ...NULL_FACTS, recent_buys: [] };
  }
  try {
    const { status, time } = latestSignal(series);
    const { bars, close, close_time, sell, recent_buys } = d1Facts(series);
    return { status, time, bars, close, close_time, sell, recent_buys };
  } catch {
    return { status: "insufficient-history", time: null, ...NULL_FACTS, recent_buys: [] };
  }
}

export function buildMaSlopeSignals(catalog, closes) {
  const symbols = {};
  for (const entry of catalog.symbols || []) {
    const stored = closes?.symbols?.[entry.ticker];
    symbols[entry.ticker] = {
      d1: d1For(entry, stored?.d1),
      h1: entry.enabled ? signalFor(stored?.h1) : { status: "not-screened", time: null },
    };
  }
  return {
    generated_utc: catalog.generated_utc,
    signal_model_version: SIGNAL_MODEL_VERSION,
    buy_min_bars: MA_SLOPE.minBars,
    sell_min_bars: MA_SLOPE.sellMinBars,
    recent_buy_bars: MA_SLOPE.recentBuyBars,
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
