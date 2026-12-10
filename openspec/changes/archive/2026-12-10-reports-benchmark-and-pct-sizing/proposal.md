## Why

The reports page projects ladders on fixed €300/500/800/1300 rungs, which leave most of the account in cash, and closes a TP-reached ladder only on a MACD exit event. On the 2023+ size lists the strategy with three rungs of 8/13/21% of equity and an ATR trailing exit measured 30.6% XIRR, against 26.1% for a fixed TP and 6.7% for the static rungs (ADR 0001). The page also cannot say whether the account beats a plain all-world ETF: it has the deposits and the equity but no money-weighted return and no benchmark (ADR 0002).

## What Changes

- **Benchmark panel** — the summary header shows the account's XIRR (Cash Operations deposits and withdrawals, valued at the report's Account equity on the as-of date), the **Benchmark XIRR** of the same dated flows invested in VWCE.DE at each day's close, and the euro gap between the two terminal values. Closes come from the already-published `data/candles/VWCE.DE/d1.json`. Anything that cannot be computed is stated as undeterminable with a reason, never shown as zero.
- **Ladder sizing** — three rungs at 8 / 13 / 21% of **Account equity** (cumulative 8 / 21 / 42%), triggers −23.6 / −38.2%, net TP 8 / 5 / 3%; the maximum ladder budget becomes the last rung's cumulative amount (42% of equity) instead of a configured €2900. Equity undeterminable or not positive → the ladder states that its rung sizing is undeterminable and projects nothing, rather than inventing amounts.
- **Exit** — the MACD-gated Sell signal (archived change add-macd-exit-signal) is replaced by the ATR trailing exit as the glossary defines it (`openspec/CONTEXT.md`): a ladder is **armed** from its first completed daily close at or above the active exit price after its newest buy and stays armed, even below the exit price, until the next buy; **Trailing level** = max(exit price, highest completed close since armed − 2.5 × ATR14, Wilder); **Sell signal** when the last completed daily close is below it, **Holding for exit** otherwise. Daily bars come from the already-published `data/scan-bars.json`; the bar dated on the snapshot's own UTC date is a forming session and is ignored. The reports ladder no longer reads `macdExit`.
- **Fetch** — the automatic screener check (same triggers: page load and completed import; same in-flight guard; same retry) fetches those two existing files alongside `data/screener-scores.json` and `data/catalog.json`, caches them with the screener payload, and keeps the last good copy of either when its fetch fails; the page applies, and later cache writes preserve, that merged set. The named offline-first exception in `openspec/config.yaml` context names all four files.
- **Backtest harness** — `tools/ladder_backtest.mjs` keeps reproducing the static-rung reference: it pins the previous €300/500/800/1300 schedule in its own module instead of reading the page's settings, so its default output is unchanged.

## Pillars

- scope: seams (ladder sizing, benchmark math, ATR exit, automatic screener check and cache, dashboard rendering)
- blast: project (the page's projections, flags and exit semantics change; no export, payload or Python change)
- novelty: new (no XIRR, no ATR and no equity-relative sizing exist on the page today)
- deps: none

## Guardrails

Must not add an export, a fetch trigger, a periodic or view-triggered fetch, a settings UI, a dependency or a bundler; must not change any Python module, any published payload's shape, the screener's `score`/`marks`/`macdExit` fields or the chart page; must not show a rung amount, an XIRR, a benchmark value or a gap computed from an undeterminable or missing input (no zero, no default equity); must not raise a Sell signal from stale, undated, unresolved or too-short daily bars; must not treat a forming daily bar (dated on the UTC date of the scan-bars `generated_utc`) as a completed close, for the exit or the benchmark; must not change `tools/ladder_backtest.mjs`'s default JSON output.

## Capabilities

### New Capabilities

- `account-benchmark`: external cash flows from the report, the account's XIRR, the VWCE.DE Benchmark XIRR and the euro gap, with every undeterminable case named.

### Modified Capabilities

- `ladder-projection`: settings module values; new equity-relative rung sizing requirement; scenario figures of active-rung inference, escalation, net profit, floor, budget, re-anchoring, plan state, recommendation and flags restated for the three-rung schedule; "Project one take-profit level per rung" removed and re-added as "…per configured rung" because its scenario name fixes six levels; the automatic check fetches four files; the MACD exit status requirement is removed and replaced by the ATR trailing exit status; the backtest harness pins its own static schedule.
- `report-dashboard`: new benchmark stats in the summary header; new rendering of a ladder whose sizing is undeterminable; cache and retry requirements cover the two added files; ladder-view and escalation scenarios restated for three rungs; the exit callout shows the trailing level instead of the MACD note.

## Impact

- `web/reports/settings.js`, `ladder.js`, `benchmark.js` (new), `exit.js` (new), `screener.js`, `screenerCheck.js`, `cache.js`, `app.js`, `render.js`, `summary.js`, `reports.css`
- `tools/ladder_backtest.mjs`, `tools/ladder_static_schedule.mjs` (new)
- Tests: `tests/js/run_reports_settings.mjs`, `run_reports_ladder.mjs`, `run_ladder_backtest.mjs`, `run_reports_benchmark.mjs` (new), `run_reports_atr_exit.mjs` (new), `run_reports_screener_check.mjs`, `run_reports_render.mjs`; `run_reports_screener_exit.mjs` is deleted with the MACD exit status it tests.
- `docs/adr/0001-ladder-reinvestment-sizing.md` is deliberately left untouched: it records the earlier decision to keep static EUR rungs, which the store's ADR 0001 now supersedes; this change does not rewrite history docs.
- `README.md` (reports page "Data on disk" and strategy notes); `openspec/config.yaml` context (spec zone, committed by the orchestrator, not a unit).
- `src/chartwatch/*` unchanged: `contract.build_candles` already writes `data/candles/<ticker>/d1.json` (`{symbol, timeframe, candles: [{time, open, high, low, close, volume}]}`, `time` in UTC epoch seconds pinned to the session date's UTC midnight) for every catalog instrument including `VWCE.DE`, and `contract.build_scan_bars` writes `data/scan-bars.json` (`{generated_utc, symbols: {<ticker>: {d1: {t, o, h, l, c}}}}`, at most 420 bars, enabled instruments only); the dev API serves both at the same paths.

## Verification plan

- `gate_quick` / `gate_full` as configured in `openspec/config.yaml`; every new behaviour is covered by the `tests/js/run_reports_*.mjs` checks listed in tasks.md, which `gate_quick` runs.
- Format: no formatter found (no format script, no Prettier/Biome/dprint config, no ruff/black settings in `pyproject.toml`, no Go or Rust); no format step proposed.
