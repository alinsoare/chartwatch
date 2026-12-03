## Why

The ladder strategy closes a position on TP reached alone, cutting winners while momentum is still rising. The human wants an exit confirmation that mirrors the entry: hold a TP-reached ladder until the D1 MACD histogram shows a **MACD exit event**, and only then raise a **Sell signal**.

## What Changes

- Screener: a new MACD exit event detector (three consecutive D1 histogram bars all above zero, middle one highest; same 13/34/9 params, same two windows and `MACD_MIN_BARS` rule as the MACD entry event). `scoreInstrument()` reports it as a separate `macdExit` field; it never adds to `score`, `marks` or `reasons`.
- Export: `data/screener-scores.json` carries `macdExit` per entry; `SCAN_CACHE_VERSION` / `scoring_model_version` bumps 9 → 10. Python export passes the payload through unchanged.
- Reports: a ladder whose active rung is TP reached gets an exit status from the already-fetched screener snapshot — **Sell signal** (fresh, resolved, `macdExit` true), **Holding for exit** (fresh, resolved, `macdExit` false), or a visibly distinct "exit unconfirmed" note when the snapshot is stale, the ticker is unresolved or the entry carries no exit data. Not TP reached → nothing new.
- Backtest harness: optional 7th CLI arg `exitMode` (`tp` default, `tp-macd`); `tp-macd` closes a ladder only on a day that is TP reached and whose as-of score shows `macdExit` true. JSON output names the `exitMode` that ran.

## Pillars

- scope: seams (screener signal/score, export version, reports screener + render, backtest tool)
- blast: project (payload shape and cache version change; consumers ignore unknown fields)
- novelty: new (no MACD exit event exists today)
- deps: none

No reclassification: the code reads at the pre-classified level.

## Guardrails

Must not change any entry `score`, `marks`, `reasons` or `status` value, `markCount`, or the MACD entry event; must not change `computeLadders`' `reached`, `recommendation`, plan states or flags, nor the existing recommendation callout and its confirmed / not-confirmed / stale / unknown semantics; no new fetch, no scheduling, no new dependency, no bundler; the backtest's default run (`exitMode` omitted) must produce the same JSON as before apart from the added `exitMode: "tp"` field; never raise a Sell signal from a stale, unresolved or exit-less snapshot.

## Capabilities

### New Capabilities

_None._

### Modified Capabilities

- `accumulation-screener`: new MACD exit event requirement; MODIFIED "Scores are cached against sync freshness" (exit field counts as a change to what a result reports).
- `screener-export`: MODIFIED "Screener scores are exported as a standalone artifact" (entry field list gains `macdExit`).
- `ladder-projection`: new ladder exit status requirement; new backtest exit mode requirement.
- `report-dashboard`: new requirement rendering the Sell signal / Holding for exit / exit-unconfirmed callout.

## Impact

- `web/screener/signals.js`, `web/screener/score.js`, `web/screener/scan.js`, `scripts/build-screener-scores.mjs`
- `web/reports/screener.js`, `web/reports/render.js`, `web/reports/reports.css`
- `tools/ladder_backtest.mjs`
- Tests: `tests/js/run_screener.mjs`, `run_scan_cache.mjs`, `run_build_screener_scores.mjs`, `run_reports_screener_exit.mjs` (new), `run_reports_render.mjs`, `run_ladder_backtest.mjs` (new), golden fixture `tests/fixtures/ladder_backtest/default.json` (new). `src/chartwatch/*` unchanged (pass-through; `tests/test_export.py` reads the version dynamically).

## Verification plan

- `gate_quick` / `gate_full` as configured in `openspec/config.yaml`.
- Format: no formatter config found (no Prettier/Biome/dprint config, no ruff/black settings, no format script); no format step proposed.
