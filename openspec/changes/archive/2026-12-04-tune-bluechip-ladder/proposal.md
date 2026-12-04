## Why

ADR 0001 settled on half rungs (`pct:4/6.5/10.5@5/3/2`, triggers −23.6/−38.2, at most 20 open ladders, 1% escalation). Some of its parameters were never varied on blue chips, and one fix it names, an upper bound on the escalated TP, was never tested. The options needed to test them exist only in an uncommitted scratch copy of the harness. This change lands those options in `tools/ladder_portfolio_backtest.mjs` with checks. It then runs a staged sweep on a blue-chip list built from index membership (Dow 30 + Euro Stoxx 50), with the 92 global large caps as a second, overlapping universe, and records the result in ADR 0001. Stability and safety come first: a variant may not raise the worst drawdown, raise the number of stuck ladders, or lower the p10 return on either universe.

## What Changes

- Open-ladder cap `maxOpen` / `--max-open`: an R1 entry is not funded while that many ladders are open, and it counts as a blocked entry.
- Seeded random same-day funding `seed` / `--seed`: the day's R1 candidates are shuffled with mulberry32 before funding, the same as the scratch prototype, so the ADR's earlier max-20 figures can be reproduced. Not combinable with `rank`.
- Escalation step override `escalationStepPct` / `--esc-step`.
- Escalated net TP cap `tpCapPts` / `--tp-cap`: a rung's escalated net TP never exceeds its base net TP plus the cap.
- Rung trigger override `triggersPct` / `--triggers` for R2..Rn.
- Symbol-list universe `--symbols <csv>`, read with any `--db`, so a universe outside the catalog can be run.
- A `Tuning` table column and recorded result fields for the new options. All options are off by default, and a run without them gives the same results and text output as today.
- Research deliverables: `tools/universes/dow30-eurostoxx50.csv` (80 constituents) and a new ADR 0001 section with the protocol, every swept variant on both universes, the safety filter on the non-overlapping subset of the second universe, the qualifying verdicts, and a winner or "baseline stays". Market data stays in an uncommitted SQLite file.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `ladder-portfolio-backtest`: adds the five run options, the symbol-list universe, their CLI/recording rules, and the blue-chip list. Modifies "Same-day entry ranking" (with a seed, unranked order is no longer alphabetical) and "Protection options are selectable and off by default" (cross product and table-column wording).

## Impact

- Code: `tools/ladder_portfolio_backtest.mjs` (options, fund loop, ladder settings, evaluation, CLI, header comment), `tests/js/run_ladder_portfolio_backtest.mjs` (new checks only).
- Research files: `tools/universes/dow30-eurostoxx50.csv` (new) and `docs/adr/0001-ladder-reinvestment-sizing.md` (new section; Decision and Consequences change only if a variant wins, except that the Consequences bullet that says the open-ladder cap and same-day funding rule do not exist in the harness, and the bullet listing the harness CLI options are always updated to match the committed harness).
- `web/reports/ladder.js` and `web/reports/settings.js` are still imported read-only, and nothing under `web/` changes. The escalation cap is applied by passing per-evaluation settings to `computeLadders`, not by editing it.
- `tools/instrument_scorecard.mjs` calls `runPortfolio` with no new options. It stays unchanged and is checked by `tests/js/run_instrument_scorecard.mjs`.
- One-off research step outside the app: Yahoo D1 bars for the 80 symbols are fetched with `chartwatch.fetch.fetch_bars` into a git-ignored SQLite file, `.orchestration/state/tune-bluechip-ladder.research/bluechips.db`.

## Classification

- Scope: seams (one dev tool and its test file, plus a research list and an ADR section).
- Blast radius: none. Dev-only tooling with no app caller, and every option defaults off.
- Novelty: new (cap, seeded funding, TP cap, trigger and symbol-list options are new to the committed harness).
- Dependencies: none (`node:sqlite`, `node:fs` and the existing Python fetcher only).
- No reclassification: the code reads the same as the classification.
- Glossary terms used: Ladder, Active rung, TP reached. No ADR exists under `openspec/adr/`. `docs/adr/0001` is a project document, and this change adds a section to it as the human asked. It does not supersede it.

**Guardrails:** with none of the new options set, a run must not change any result field or the text output. It must not edit `computeLadders`, `defaultSettings`, any file under `web/`, or `tools/instrument_scorecard.mjs`. It must not read environment variables for options, add a dependency, add a loss-taking exit, or drop an entry signal before funding. It must not let funding order or the cap use anything not known by that day's close. It must not commit any market-data file (`*.db`, fetched bars). It must not edit ADR 0001's Decision or Consequences unless a variant qualifies and wins, except for the Consequences bullet that says the open-ladder cap and same-day funding rule do not exist in the harness, and the bullet listing the harness CLI options, which are always brought up to date. It must not port the scratch-only Bollinger or bull-to-bear entries.

## Verification plan

- `gate_quick` (every `tests/js/run_*.mjs`) runs the new checks: cap, seeded order (including the exact mulberry32(1) shuffle), escalation step, TP cap, triggers, symbol list (a spawned CLI against a temporary SQLite file), parser refusals, recorded fields, the `Tuning` column, and the defaults-equal invariants.
- Default behaviour unchanged: before any edit, copy `data/market.db` to `.orchestration/state/tune-bluechip-ladder.baseline/market.db`, then capture the text and `--json` output of `node tools/ladder_portfolio_backtest.mjs --db .orchestration/state/tune-bluechip-ladder.baseline/market.db --sizing pct:4/6.5/10.5@5/3/2,pct:8/13/21@8/5/3 --start 2025-12-03 --end 2026-12-03 --entry score,macd-limit --exit tp` to `.orchestration/state/tune-bluechip-ladder.baseline/`. After the change, the text must be byte-identical. The JSON must be equal once `maxOpen`, `seed`, `escalationStepPct`, `tpCapPts` and `triggersPct` are removed from each result.
- Scratch inputs: `<scratch>` is the directory defined in `.orchestration/state/tune-bluechip-ladder.request.md`. Before any edit, `fra100.db` and `megacap.csv` are required and are copied with checksums into the gitignored `.orchestration/state/tune-bluechip-ladder.baseline/inputs/`; `res_esc1_LargeCaps.json`, `bt.mjs`, `run_esc.mjs` and `fetch.py` are copied when present, and task 1.2 records which case applied. Every later check reads that snapshot.
- Port fidelity: on the snapshot's `fra100.db` with its `megacap.csv` list, the committed harness at `--max-open 20` with seeds 1–50 must reproduce every 3y and 1y run of the snapshot's `res_esc1_LargeCaps.json` `score` variant to 1e-9 absolute, in yearly-return percentage points. If that file could not be snapshotted, the fidelity check instead matches the ADR's "Half 5/3/2, max 20" large-caps row to 0.1, using the same metric definitions.
- Research record: a node check (`.orchestration/state/tune-bluechip-ladder.research/check_adr.mjs`) parses the new ADR table. It confirms that every swept value and the baseline have a row, that each `Qualifies` cell matches the criteria against the baseline row, and that the stated winner (or "baseline stays") follows the winner rule. `git diff ladder-portfolio-backtest -- docs/adr/` must leave Decision untouched and change Consequences only in those two harness-inventory bullets unless there is a winner.
- Scope: `git diff --stat ladder-portfolio-backtest` lists only the four seam files outside `openspec/`, `git diff ladder-portfolio-backtest -- web/ tools/instrument_scorecard.mjs` is empty, and `git ls-files '*.db'` prints nothing.
- No format check found (no format script, Prettier, Biome or dprint config, black/ruff, gofmt or cargo fmt config), so none is proposed.
