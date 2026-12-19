## Why

In the shared-cash ladder backtest the losses that hurt are bad entries: ladders that keep falling and fill R2/R3 (NOV.DE is the example). Every entry signal stays, and no loss-taking exit is added. We want to test whether a trend reading taken when cash is committed (funding order, rung adds, a cash reserve) reduces that damage.

## What Changes

- Four trend measures per instrument and bar, from bars up to and including that bar only: `sma200` (close > SMA200), `sma200-slope` (SMA200 > SMA200 20 bars earlier), `ema50-200` (EMA50 > EMA200, the chart's SMA-seeded EMA), `mom126` (close > close 126 bars earlier). Each gives trend OK / not OK / unknown plus a strength value. Unknown counts as OK.
- Protection `rank`: same-day R1 entries are funded in order: known OK by strength descending, then unknown, then known not OK by strength descending, then alphabetically.
- Protection `no-rungs`: a ladder whose entry trend is not OK never adds a rung after R1.
- Protection `gated-rungs`: an R2+ buy limit is live on a bar only when the previous bar's close reads trend OK.
- Cash reserve: a new R1 may not leave cash below X% of the sizing basis (capital + realized net). Rung adds may use the reserve.
- CLI `--trend <m>[,<m>...]`, `--protect <p>[+<p>...][,none]`, `--reserve <pct>[,<pct>...]`, and matching `runPortfolio` parameters. Each comma item is one run, so a baseline (`none`) and protected runs share one table. All are off by default, and results record which options ran.

## Capabilities

### New Capabilities
- `ladder-portfolio-backtest`: `tools/ladder_portfolio_backtest.mjs`, the dev-time shared-cash portfolio backtest, not `tools/ladder_backtest.mjs`. This change specifies only its trend-protection options. The existing behaviour stays unspecified.

### Modified Capabilities
None.

## Impact

- `tools/ladder_portfolio_backtest.mjs` (options, measures, entry/add loops, CLI, header comment), `tests/js/run_ladder_portfolio_backtest.mjs` (new checks only).
- `web/indicators/series-math.js` is imported read-only (`smaSeededEma`). Nothing under `web/` changes.
- `tools/instrument_scorecard.mjs` imports and calls `runPortfolio`. It is unchanged and is checked by `tests/js/run_instrument_scorecard.mjs` (in `gate_quick`).

## Classification

- Scope: seam (one dev tool and its test file).
- Blast radius: dev-only. The app has no caller; the one dependent is `tools/instrument_scorecard.mjs`, unchanged, and the defaults leave results unchanged.
- Novelty: new (trend measures and protection rules are new logic in this harness).
- Dependencies: none.
- Shape: ordinary `full` change, one unit over the task cap: all 12 tasks edit the same two seam files, so smaller units would overlap file for file and only serialize the same work. Glossary terms used: Ladder, Active rung, TP reached. ADR 0001 (`docs/adr/`) defines the sizing basis and the baseline strategy. This change adds default-off experiment options and contradicts none of it.

**Guardrails:** must not change any result, or the default text output, of a run without the new options. It must not edit anything under `web/`, add a dependency, add a loss-taking exit, or filter entry signals (every signal is still offered for funding: rank only reorders it, and the reserve blocks it the way a cash shortfall does today). It must not read a bar's close before that close is known.

## Verification plan

- `gate_quick` (all `tests/js/run_*.mjs`) runs the new unit checks for each measure, the entry trend reading, rank, no-rungs, gated-rungs, reserve, option parsing, CLI refusals and the `--trend`/`--protect` pairing rule, and defaults.
- The default run must be unchanged. Before any edit, capture the text and `--json` output of `node tools/ladder_portfolio_backtest.mjs --db ../../../data/market.db --sizing pct:8/13/21@8/5/3 --start 2025-12-03 --end 2026-12-03 --entry score,macd-limit,monthly --exit tp` to `/Users/827006/personal/gh/chartwatch/.orchestration/state/ladder-trend-protection.baseline/` (`before.txt`, `before.json`). After the change, the text output must be byte-identical. The JSON must also be identical once `trendMode`, `protect` and `reservePct` are removed from each result.
- Outside this change's `openspec/` artifacts, `git diff --stat ladder-portfolio-backtest` must list only the two seam files. `git diff ladder-portfolio-backtest -- web/` must be empty.
- No format check found (no format script, Prettier, Biome, dprint, black/ruff, gofmt or cargo fmt config); none is proposed.
- Out of scope, run after implementation: the staged experiment (rank × 4 measures; no-rungs and gated-rungs × 4 measures; reserve 10/20/30; combine the winners). The baseline is pct:8/13/21@8/5/3, entry score, exit tp, €10k. To pass, an option must beat the baseline at ≥3 of the 4 watchlist start dates (2023-12-01, 2023-12-03, 2024-01-02, 2024-03-01, each to 2026-12-03), do no worse from 2025-12-03 to 2026-12-03, and have no higher worst max DD and no longer median hold.
