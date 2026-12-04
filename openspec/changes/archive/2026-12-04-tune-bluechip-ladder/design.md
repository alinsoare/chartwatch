# Design

## Context

See proposal.md for the motivation. `tools/ladder_portfolio_backtest.mjs` builds each ladder's settings in `ladderSettings(sizing, basis)` at ladder open. It evaluates ladders through `computeLadders` in `evaluate(lad, asOf)` and funds the day's R1 candidates in `fund()`, alphabetically or by the `rank` key. The scratch prototype (`bt.mjs` in the `<scratch>` directory defined in `.orchestration/state/tune-bluechip-ladder.request.md`) adds `maxOpen` and `rng` to `runPortfolio` and reads the escalation step from the `ESC_STEP` / `NO_ESC` environment variables. It has no TP cap, trigger override or symbol-list input. Its sweep driver (`run_esc.mjs`) defines the protocol reused here: 4 three-year starts plus 1 one-year start, seeds 1–50, €40k, `pct:4/6.5/10.5@5/3/2`, `maxOpen` 20, and `mulberry32(seed)`. Because `<scratch>` is another session's temp directory, task 1.2 snapshots `fra100.db`, `megacap.csv`, `res_esc1_LargeCaps.json`, `bt.mjs`, `run_esc.mjs` and `fetch.py` into the gitignored `.orchestration/state/tune-bluechip-ladder.baseline/inputs/` with checksums, and every later task reads that snapshot.

## Goals / Non-Goals

**Goals:**
- Port the prototype's cap and random funding so the earlier max-20 figures reproduce exactly. That is the port-fidelity check.
- Add the three untested axes as run options that use only production ladder code.
- Run a non-catalog universe from a CSV list and any read-only SQLite file.

**Non-Goals:**
- A committed sweep driver. As in every earlier ADR 0001 section, the driver is a scratch script and the ADR section is the record. The section states the protocol precisely enough to rerun it.
- Porting the prototype's Bollinger and bull-to-bear entries, or its `BB_N` / `ESC_STEP` / `NO_ESC` environment switches.
- A size-multiplier option. The size axis is expressed as sizings (`pct:6/9.75/15.75@5/3/2`, `pct:8/13/21@5/3/2`), and net TP sets use the existing `@` syntax.

## Decisions

1. **Seed, not an injected rng.** `runPortfolio` takes an integer `seed` and builds its own `mulberry32` generator, which is exported for the test. The prototype took an `rng` function. A seed can be recorded on the result and given on the CLI, and it fixes the stream to one generator per run, which reproducibility needs. The draw order (alphabetical list, Fisher–Yates from the end, no draw below two candidates) is copied from the prototype so the earlier runs reproduce exactly.
2. **Seed and rank are exclusive.** The prototype silently ignored `rng` under `rank`. Refusing the pair avoids a recorded seed that had no effect. Under a seed, candidates are collected into the day's list with the `claimed` set, exactly as under `rank`, so the duplicate-bar rule is shared.
3. **Cap check first in `fund()`.** It is a blocked entry, like a cash or reserve block, so `blocked.entries` keeps meaning "a signal offered and not funded". Placing it first keeps one increment per candidate.
4. **TP cap through per-evaluation settings, not `computeLadders`.** `evaluate` calls `computeLadders` as today. When `tpCapPts` is set and some level's `effectiveNetPct` exceeds `configuredNetPct + cap`, it calls again with `{ ...lad.settings, escalationStepPct: 0, rungNetTpPct: capped }`. Here `capped[k] = min(levels[k].effectiveNetPct, base[k] + cap)`, and `base` is `lad.settings.rungNetTpPct`. The returned state then carries the capped exit prices for every exit mode and for `sellNow`. The alternative, adding a cap setting to `computeLadders`, would touch production code that the app uses. A first call with no binding cap is returned unchanged, which keeps the non-binding case deep-equal.
5. **Step and triggers through `ladderSettings`.** `ladderSettings` gets the run's `escalationStepPct` and `triggersPct` overrides and applies them to static and pct sizings alike, with triggers `[null, ...triggersPct]`. Nulls leave the current object unchanged, which is the defaults-unchanged invariant.
6. **Symbol list beside `--db`.** `--db` already selects the file, so the missing piece is the symbol list. `readSymbolList(path)` reuses `readCatalog`'s cell regex and throws naming `--symbols`. `parseArgs` reads the file, so an unusable list fails before `DatabaseSync` opens. The CLI test spawns `node tools/ladder_portfolio_backtest.mjs` against a temporary `node:sqlite` file with the `bars` schema of `data/market.db`, in `os.tmpdir()`, and removes it afterwards.
7. **Recorded fields null when unset.** `escalationStepPct: null` records "production setting" rather than the value 1. The `Tuning` column then shows only what a run changed, and removing the five fields restores the pre-change JSON exactly.
8. **Staged search.** Stage 1 runs 14 single-axis variants plus the baseline on the tuning set, the second universe and its non-overlapping subset. That is 15 × 3 × 250 = 11,250 runs, with `loadSeries` cached per start. Stage 2 runs the combination of axis winners only when at least two exist, because a single axis winner is already its own combination. Ties go to fewer changed axes, because that is the smaller departure from a tested strategy.
9. **Metrics fixed in advance.** The definitions in Research protocol are the ones the earlier ADR tables use, so the p10 column and the fidelity check compare directly. Qualification compares unrounded values. The parse check accepts either verdict when the printed figures tie, because the table rounds them.

## Research protocol

The sweep driver, the bars file and the checks live in `.orchestration/state/tune-bluechip-ladder.research/`, which is git-ignored. The ADR section is the committed record.

- **Tuning set.** `tools/universes/dow30-eurostoxx50.csv`, with bars from `.orchestration/state/tune-bluechip-ladder.research/bluechips.db`. The membership source is the constituent lists on the Wikipedia pages for the Dow Jones Industrial Average and the Euro Stoxx 50, read on the fetch date. The ADR section records both page URLs, the fetch date, the instruments with bars and any missing ones, and the survivorship note: current members applied to past windows carry survivorship bias.
- **Second universe (overlapping).** The 92 global large caps of the "Global large caps" section, symbols from `inputs/megacap.csv`, bars from `inputs/fra100.db`. The selection rule differs from the tuning set, but the sets are not disjoint. The ADR section states the overlap as a count and as a symbol list. Both sets cover the same five windows, and the check is cross-sectional, not a later period.
- **Non-overlapping subset.** The 92 minus the overlap, with the same bars and windows. It is run only for the safety report.
- **Currency.** Both universes use home listings in local currency with no FX.
- **Protocol.** Half rungs `pct:4/6.5/10.5@5/3/2`, triggers −23.6/−38.2, `maxOpen` 20, seeded funding, production escalation, €40k, entry `score`, exit `tp`. Seeds 1–50 for each 3y start (2023-12-01, 2023-12-03, 2024-01-02, 2024-03-01) and for the 1y start 2025-12-03, all ending 2026-12-03. The list is chosen by membership only, not by past returns.
- **Stages.** Stage 1 varies one axis at a time from the baseline: TP cap +3, +5, +8; size ×0.75 (`pct:6/9.75/15.75`) and ×1.0 (`pct:8/13/21`); triggers −20/−35 and −30/−50; max open 10, 15, 30, none; net TP 6/4/2, 8/5/3, 4/3/2. Stage 2 combines the axis winners and exists only when two or more axes have a winner.
- **Metrics.** Each per universe, over its 200 3y runs unless noted.
  - Yearly return `y` is `(endEquity / capital)^(1 / years) − 1` with `years = (to − from) / 365.25`, in percent.
  - Worst DD is the maximum `maxDrawdownPct`.
  - Stuck per run is the mean count of ladders open at the end with `unrealized / invested ≤ −0.30`.
  - p10 is `sorted[20]` of the 200 yearly returns, the 21st lowest (`floor(0.1 × 200)`). p90, used only by the fidelity check, is `sorted[180]`.
  - Median 3y is the median over all 200 runs: the mean of the 100th and 101st.
  - Mean, used only by the fidelity check, is the mean of the four per-start medians.
  - 1y median is the median of the 50 1y runs and is reported only.
  - Paired wins are the (start, seed) pairs on the tuning set where the variant's `y` is strictly above the baseline's, out of 200.
- **Qualification.** A variant qualifies only if, on both universes, its worst DD ≤ the baseline's, its stuck per run ≤ the baseline's and its p10 ≥ the baseline's. Compare unrounded values. The printed `Qualifies` cell is `yes`, or the failed criteria.
- **Winner rule.** Applied to the rows of all stages, or to the rows of one axis for an axis winner:
  1. keep the rows that qualify on both universes;
  2. among those, keep the rows whose tuning-set median 3y is strictly above the baseline's and whose paired wins are at least 120 of 200;
  3. the row with the highest tuning-set median 3y wins.

  A tie goes to the row that changes fewer axes. With no winner, the section says "baseline stays".
- **Non-overlapping subset.** The same three comparisons, on the subset, are printed as a last column (`yes`, or the failed criteria). They do not change the winner rule.
- **Port fidelity.** On the snapshot's `fra100.db` and `megacap.csv`, the committed harness at `maxOpen` 20 with seeds 1–50 must reproduce every 3y and 1y yearly return of the snapshot's `res_esc1_LargeCaps.json` `score` variant to 1e-9 absolute, in percentage points. If that file was not snapshotted, the check instead matches the ADR's "Half 5/3/2, max 20" large-caps row (mean 27.5, p10–p90 24.5–30.6, 1y 41.3, worst DD 20.4) to 0.1, using the definitions above.
- **ADR section.** Placed before `## Consequences`. It states the universes, the overlap count and symbols, the protocol, the metric definitions, the port-fidelity result and the survivorship note. The results table has a `Baseline` row, a row per stage-1 value, and a stage-2 row exactly when two or more axis winners exist. Columns: for the tuning set and then the second universe, worst DD, stuck per run, p10 3y, median 3y and 1y median; then paired wins out of 200 on the tuning set, `Qualifies`, and the non-overlapping-subset column.
- **Outcome.** With no winner, the section says "baseline stays" Decision is untouched, and Consequences changes only in the Consequences bullet that says the open-ladder cap and same-day funding rule do not exist in the harness, and the bullet listing the harness CLI options, which are always updated. With a winner, the Decision table keeps its existing watchlist rows and adds the winner's figures as separate rows labelled by universe, tuning set first, for both universes. The text names the winning parameters, and Consequences drops or updates any bullet the result contradicts.
- **Completeness.** Every row rests on exactly 200 3y and 50 1y runs for each run set (tuning set, second universe, non-overlapping subset). A variant with fewer runs is rerun before any row is printed.
- **Checks.** `.orchestration/state/tune-bluechip-ladder.research/check_list.mjs` checks the list shape. `check_adr.mjs` parses the ADR table against the criteria above. Per-run results are saved as `.orchestration/state/tune-bluechip-ladder.research/results/<variant>_<universe>.json`, with `<universe>` one of `bluechip`, `largecaps` or `largecaps-nonoverlap`.
- **Market data.** No database or fetched bars are committed. `git ls-files '*.db' '*.sqlite' '*.sqlite3'` prints nothing.

## Risks / Trade-offs

- [Survivorship bias: today's index members are applied to 2023–2026 windows] → The ADR states it. Membership is the only selection rule, not returns. The second universe overlaps the tuning list, which is a different selection rule and not a disjoint set. The ADR states the overlap and reports the non-overlapping subset.
- [Pairing by seed is not pairing by draw: once a variant changes the candidate count, its stream diverges] → Paired wins are defined per (start, seed) and labelled that way. Variants that never bind the cap (`none`, 30) still consume draws on multi-candidate days.
- [Scratch inputs (`fra100.db`, `megacap.csv`, `res_esc1_LargeCaps.json`) can vanish on reboot] → Task 1.2 snapshots them, with checksums, into `.orchestration/state/tune-bluechip-ladder.baseline/inputs/` before any other work, so later tasks never depend on `<scratch>`. If `fra100.db` or `megacap.csv` is missing at task 1.2, the research stops and reports it rather than substituting another list. If only `res_esc1_LargeCaps.json` is missing, port fidelity falls back to the ADR's printed large-caps row at 0.1, and the research continues.
- [Yahoo history gaps or delisted members] → They are reported as missing in the ADR, never silently dropped.
- [Network fetch in a project that is offline-first] → It is a one-off research step run by hand through `chartwatch.fetch.fetch_bars`, outside the app. No app code path changes.
- [Each run multiplies: CLI lists cross-multiply] → This is the existing behaviour for every axis. The sweep driver calls `runPortfolio` directly.

## Migration Plan

None. These are dev-only options that default off. Rolling back is reverting the two code files. The research files are additive.
