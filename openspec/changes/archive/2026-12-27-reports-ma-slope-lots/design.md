## Context

The reports page (`web/reports/`) computes ladders (`ladder.js`), an ATR exit from `data/scan-bars.json` (`exit.js`) and a next-rung confirmation from `data/screener-scores.json` (`screener.js`, `screenerCheck.js`). The MA slope buy signal already exists as one shared, import-free module (`web/indicators/ma-slope-signal.js`) whose result the export publishes per catalog symbol in `data/ma-slope-signals.json`. ADR 0007's chosen setup needs, per instrument, only: the buy-signal history near the newest bar, the sell-condition state, and the newest complete close. Those are cheap to add to the existing artifact and keep the page free of any SMA computation.

## Goals / Non-Goals

**Goals:** advise ADR 0007's D1 setup on the reports page from the shared computation; keep one fetch exception of three existing files; keep the ranking, benchmark, import and cache behaviour.

**Non-Goals:** no sell marker on the chart, no change to the sidebar line, no H1 lot advice, no FX conversion, no CASS estimate, no new export file, no change to the screener page.

## Decisions

1. **Sell condition in the shared module, decided by `c[t] < c[t−70]`.** Same exactness argument as the buy rule's `c[t] > c[t−n]`; mathematically identical to the backtest's `SMA70[t] < SMA70[t−1]`. Minimum 73 bars: falls defined from bar 70, condition from bar 71, plus the forming bar.
2. **Artifact d1 fields `bars`, `close`, `close_time`, `sell`, `recent_buys[{time, bars_ago}]`; top-level `buy_min_bars`, `sell_min_bars`, `recent_buy_bars` (20).** The freshness window counts D1 bars, which the page cannot derive from times alone, so the build supplies `bars_ago`. 20 bars bounds the list and caps `freshnessBars`; the cap is validated, not silently clamped. The thresholds are published so the page shows "n / required" without importing the shared module. Version 2. Alternative: a separate `d1-closes.json` export, rejected by the request.
3. **Ticker resolution keys on the catalog** instead of the screener payload: verbatim catalog ticker, then catalog alias, then suffix alias confirmed by name. An artifact key with no catalog symbol never resolves anything, and a catalog ticker missing from the artifact resolves and reads as having no signal data. Same name check, same suffix table; the code moves from `screener.js` to `resolve.js`.
4. **Data check module `data.js`** keeps the in-flight join of `screenerCheck.js` and the required/optional split of `fetchReportData`, with catalog and signals required and candles optional. The candles' snapshot stamp moves from the scan-bars `generated_utc` to the catalog's, which in dev is the request time and in static the export time. A deploy between the candles and catalog fetches can leave that stamp later than the candles' build; this race is accepted, as it is today with the scan-bars stamp.
5. **Lot P/L uses the report's stated net profit (EUR)**, consistent with the summary's open P/L. The SELL projection uses the artifact's close and is labelled with the catalog's quote currency, because no FX rate exists; the gross test `close > entry` needs none.
6. **Holding period for the 3 % rate** runs from the lot's open date to the date of `close_time`, the close the projection prices at. "More than 365 days" is strict.
7. **Indicative units** are the amount over the close rounded down to two decimals, shown only for EUR-quoted instruments. Whole-unit rounding was the alternative; fractional units are what the broker fills.
8. **Cash short is judged per row**, not cumulatively: the page lists choices, it does not pick an order among them.
9. **Ladder engine relocated, not deleted.** `tools/ladder_backtest.mjs`, `ladder_multi_backtest.mjs`, `ladder_portfolio_backtest.mjs` and seven other tools import `computeLadders` or the ladder `defaultSettings`, and `run_ladder_backtest.mjs` / `run_ladder_portfolio_backtest.mjs` pin their output; the `ladder-portfolio-backtest` spec states "`computeLadders` and `defaultSettings` SHALL NOT change". `git mv web/reports/ladder.js tools/ladder/ladder.js` and a verbatim copy of today's `settings.js` as `tools/ladder/settings.js` keep every golden output byte-identical while `web/` ships no ladder code. `tools/ladder_backtest.mjs` and `tests/js/run_ladder_backtest.mjs` also import `computeRankings` from `web/reports/rank.js`; that import stays live, because 3.5 removes only the watch list. The three ladder golden runners run after section 3 (task 7.2) and confirm the output is unchanged. The `ladder-projection` page requirements are removed; the engine's behaviour is pinned by the golden outputs and the archived spec text.
10. **Module layout:** `lots.js` (lot merging, statuses, parking, buy rows; pure, Node-testable), `resolve.js`, `data.js`; `screener.js`, `screenerCheck.js`, `exit.js` deleted. Keeping the old file names was the alternative; the names would mislead.

## Lens reasoning

**Recovery.** Steps of the data check and what each leaves:

| Step | State left | Recovery |
|---|---|---|
| 1. Fetch catalog, signals, candles concurrently | nothing written | required failure: notice names file, retry re-fetches all three |
| 2. Validate signals (`symbols`, version ≥ 2, `recent_buy_bars`) | nothing written | same notice and retry; cached v2 stays in use |
| 3. Merge with cached candles if their fetch failed | merged bundle in memory | notice names candles file; retry |
| 4. Save to IndexedDB | record replaced, or in-memory fallback | storage notice; page works for the session |
| 5. Render | DOM | re-render on next trigger |

Retry is idempotent: it writes only after a full required success, and a candles failure never overwrites kept candles. The export path is unchanged ("A failed signals build is loud and recoverable" still holds; the export starts by deleting its output directory). Fixture rename: the tests that reference the old path fail loudly until updated in the same commit.

**Trust.** The release job runs `uv run chartwatch export` with `id-token: write` and the repository token reachable; the export spawns `node scripts/build-ma-slope-signals.mjs`, which imports only the shared module. Both come from the checked-out `release` ref, controlled by this repository's maintainers. Node is the runner image's preinstalled binary (GitHub-controlled, moving); that is pre-existing and unchanged here. The existing allowlist check (relative-in-repo or `node:fs|path|url`) still covers the extended module; the new requirement keeps the module import-free so the page settings can never be pulled into the build.

**Checker.** Three hand-written gates: the broker-name runner, the settings validator, and the artifact version check. The broker-name match is a case-insensitive substring match for `xtb`, so camel-case names such as `parseXtbReport`, `xtbTicker` and `XtbRow` are caught. The words `textBaseline` (`web/chart-tools/ruler.js`, `web/indicators/registry.js`, and `docs/backtests/ma-slope-*.html` on the backtests branch) and `textbook` (`web/indicators/candles.js`, `web/indicators/series-math.js`) contain the letters and are exempt. Separators `-` and `_` are not boundaries, so `xtb-reports` and `xtb_trading` match. Paths are checked separately so a binary fixture cannot hide the name, over every path tracked or not ignored by git. A file whose extension is on neither the text nor the binary list fails the runner instead of being skipped. The settings validator rejects near-misses by type (`"3"`, `"2.5"`) and range (0, 21 over a 20-bar artifact), and passes the boundaries 1 and 20 and an empty parking list. The version check rejects 1 and `"2"` and accepts 3 with v2 fields.

**Data invariant.** Invariants: a v2 `d1` has all seven fields; `recent_buys[0].time == time` when non-empty; `close_time` is the bar before the newest stored bar; disabled symbols carry nulls. Old/new pairings: the sidebar (old consumer) reads `status`/`time` only and is unaffected; the new page refuses a v1 artifact and keeps its cache; an IndexedDB record from before the change restores with NO DATA until the check; the previous page version reading a new record finds no `screener`/`scanBars` and renders without them until its own check refetches the files, and the export still publishes `screener-scores.json` and `scan-bars.json` for the screener page, so a rollback or a stale browser-cached page keeps working. No destructive step beyond dropping two cache keys on the next write.

**Time.** Catalog and signals are two names read separately: dev builds them in separate requests (signals cached per completed sync) and a deploy can land between the fetches, so the page tolerates a per-ticker mismatch instead of requiring equal `generated_utc`. Concurrent triggers join the in-flight check. The forming-bar rule makes a D1 buy or sell state appear one session late on both export runs (03:00 and 15:00 UTC), as the buy signal already does. Merge-time: browsers holding old caches or old page code are covered above. Also at merge-time, the `backtests` branch's `docs/backtests/ma-slope-*.html` pages name the broker; when that branch next takes `main`, the naming runner fails on them until that branch applies the same rename. This is expected and is fixed on that branch, not in this change.

## Risks / Trade-offs

- [The artifact can be days old while the page says "today"] → each row shows its signal date and latest close date, and a row whose `close_time` lags the newest series by more than 3 calendar days is marked stale; the data-check chip shows the fetch time.
- [Non-EUR SELL projections are in quote currency] → labelled with the currency code; no FX guess.
- [Relocating the ladder engine keeps dead-for-the-page code in `tools/`] → it serves the research tools and is pinned by golden outputs; removing those tools is a separate decision.
- [Glossary and ADR text exist only uncommitted in the store checkout] → `openspec/CONTEXT.md` already defines MA slope sell condition, Lot, Rung and Available cash; openspec ADR 0003 and the 0001/0002 status lines are uncommitted there. Task 7.4 copies them into the branch before the change's commit.
