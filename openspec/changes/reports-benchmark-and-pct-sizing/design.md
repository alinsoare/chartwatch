## Context

ADR 0001 (rungs as % of equity, ATR trailing exit) and ADR 0002 (benchmark from published candles) settle what to build; this design settles how on the existing reports modules. Terms follow the glossary (`openspec/CONTEXT.md`): Account equity, TP reached, armed, Trailing level, Sell signal, Holding for exit, Benchmark XIRR. The glossary's armed definition — from the first completed daily close at or above the active exit price after the newest buy, staying armed below the exit price until the next buy — is what decision 5 implements.

The main `ladder-projection` spec still describes six rungs; the shipped `settings.js` has had four (300/500/800/1300, −23.6/−38.2/−61.8, 8/5/3/2, budget 2900) since the MACD exit change. This change restates every figure-bearing scenario for the new three-rung schedule, which also clears that drift.

## Decisions

### 1. Settings shape

`settings.js` replaces `RUNG_AMOUNTS_EUR`, `RUNG_CUMULATIVE_EUR` and `MAX_LADDER_BUDGET_EUR` with `RUNG_EQUITY_PCT = [8, 13, 21]`, sets `RUNG_TRIGGERS_PCT = [null, -23.6, -38.2]` and `RUNG_NET_TP_PCT = [8, 5, 3]`, and adds `ATR_PERIOD = 14`, `ATR_MULTIPLIER = 2.5`, `BENCHMARK_TICKER = "VWCE.DE"`, `BENCHMARK_MAX_CLOSE_GAP_DAYS = 7`. `defaultSettings()` exposes them as `rungEquityPct`, `atrPeriod`, `atrMultiplier`, `benchmarkTicker`, `benchmarkMaxCloseGapDays`, and `rungAmountsEur: null`. Tax, floor, escalation, equity cap and ranking constants are unchanged.

### 2. Rung amounts resolved per report

`computeLadders` resolves `rungAmountsEur` once per call: an explicit `settings.rungAmountsEur` array wins (used only by the backtest harness); otherwise `rungEquityPct[k] / 100 × parsed.metadata.equity`, unrounded. When equity is null, undeterminable or ≤ 0, every long ladder is emitted with `unsupported: true`, `sizingReason` (the parser's equity reason, "account equity is undeterminable" when the parser states none, or "account equity is not positive"), flags `rung-sizing-undeterminable` plus `assumed-direction` when its direction was assumed and `equity-cap-unenforceable` when equity is undeterminable, its factual figures (legs, invested, blended average, market value, current price, `unrealized`) and no levels, active rung, recommendation or exit status. The maximum ladder budget is the last cumulative rung amount; `maxLadderBudgetEur` is dropped from settings.

Alternative rejected: freezing amounts at ladder open (as the portfolio backtest does) needs the equity on each leg's date, which a single report does not carry.

### 3. Backtest harness pins its own schedule

`tools/ladder_static_schedule.mjs` exports `STATIC_SCHEDULE = { rungAmountsEur: [300, 500, 800, 1300], rungTriggersPct: [null, -23.6, -38.2, -61.8], rungNetTpPct: [8, 5, 3, 2] }`. `tools/ladder_backtest.mjs` and `tests/js/run_ladder_backtest.mjs` build settings as `{ ...defaultSettings(), ...STATIC_SCHEDULE }` and read rung amounts from it, so the golden `tests/fixtures/ladder_backtest/default.json` keeps matching. With explicit amounts, decision 2's budget is 2900, as before.

### 4. Benchmark module (`web/reports/benchmark.js`)

Pure functions, no DOM, no fetch:

- `externalFlows(cashFlows)` → `{ flows: [{ date, amount }], reason }`: rows whose type contains `deposit` or `withdraw` (case-insensitive), signed amount as stated, `date` = UTC calendar date of `time`. XTB's other types (Stock purchase, Stock sell, RO tax, Tax IFTT, Free funds interest, dividends) are returns inside the account, not external flows, which is the money-weighted-return convention.
- `xirr(cashflows)` with investor signs (deposit negative, withdrawal positive, terminal value positive), Actual/365 from the first flow's date; bisection on [−0.9999, 100] until the bracket is under 1e-9; no sign change at the bracket ends → undeterminable.
- `computeBenchmark(parsed, candlesPayload, snapshotUtc, settings)` → `{ account: { xirr, reason }, benchmark: { xirr, value, reason }, gapEur, gapReason }`. Closes: last candle on or before a date (session dates are UTC midnight per `fetch.py`), rejected when that candle is more than `benchmarkMaxCloseGapDays` before the date or the date precedes the first candle. Only completed candles count: dated strictly before the UTC date of the candles' snapshot stamp — the `generated_utc` of the scan bars fetched in the same check, stored with the candles (both files come from one `export_site` run); with no parsable stamp the benchmark is undeterminable. Units bought or sold per flow at that close; terminal value = units × close on or before as-of. `computeBenchmark` therefore also takes that stamp (`snapshotUtc`).

Full-history check: if any Cash Operations row is dated strictly before the earliest deposit, the report does not start at the account's first deposit and both XIRRs are undeterminable — an opening balance the report does not state would otherwise be counted as profit.

### 5. ATR exit module (`web/reports/exit.js`)

`exitStatusForLadder(lad, catalog, scanBars, settings, now = Date.now())`, for projecting long ladders only (else `null`):

1. No scan-bars payload → `not-checked` when `reached === true`, else `null`. Resolve the ticker with `resolveTicker` (from `screener.js`) against `{ symbols: scanBars.symbols }`; unresolved → `absent` (or the suffix reason), no well-formed `d1` → `no-data`, no leg `openAt` → `insufficient-history` — each only when `reached === true`, else `null`.
2. Completed bars: `d1` bars whose UTC date is before the UTC date of `generated_utc`; with no parsable `generated_utc`, all but the newest bar. The newest bar at the 15:00 UTC publish is today's forming session; at 03:00 UTC it is yesterday's completed one.
3. Arming, judged whatever the payload's age: first completed bar dated on or after the UTC date of the newest leg `openAt` (or the series' first bar, when the buy is older than the window) with close ≥ the active level's `exitPrice`.
4. Gates for a ladder that is armed or `reached === true`: missing or unparsable `generated_utc` → `unconfirmed`/`no-snapshot-time`; older than `screenerStaleHours` → `stale`; fewer than 15 completed bars → `insufficient-history`; not armed → `no-close-at-tp`. Neither armed nor reached → `null`.
5. Armed: highest completed close from the arming bar through the last completed bar; `atrSeries` over the completed bars is Wilder's ATR — TR from the second bar, seed = mean of the first 14 TRs, then `(prev × 13 + tr) / 14`, the same formula as the ADR 0001 portfolio backtest (`atrSeries` in `tools/ladder_portfolio_backtest.mjs` on branch ladder-portfolio-backtest, not in this tree); level = `max(exitPrice, highest − 2.5 × atr)`; last completed close < level → `sell`, else `holding`.

Output exposes `trailingLevel`, `highestClose`, `atr`, `lastClose`, `lastCloseDate`, `armedDate`, `screenerKey`, `generatedUtc`. The report's `reached` gates only the withheld statuses, never `sell`/`holding`: an armed ladder whose current price fell below its exit price is exactly the case the exit-price floor exists for, and the backtest sells it (`close < stop` once armed).

The ATR is seeded at the start of the 420-bar window rather than full history; Wilder smoothing forgets the seed within a few dozen bars, well inside the window.

### 6. Automatic screener check and cache

`fetchScreenerData` becomes `fetchReportData` fetching four same-origin relative paths in parallel (`../data/screener-scores.json`, `../data/catalog.json`, `../data/scan-bars.json`, `../data/candles/VWCE.DE/d1.json`). Screener and catalog stay required: either failing rejects the check as today. Scan bars and benchmark candles are optional: a non-OK status, network error or unparsable body leaves that key `undefined` in the bundle and adds the path to `bundle.failures`.

When the candles fetch succeeds, the bundle stores `benchmarkCandlesStamp` = that check's scan-bars `generated_utc` (`null` when the scan-bars fetch failed). `saveScreenerBundle` merges — an `undefined` optional key keeps the previously cached value, and kept candles keep their stamp — and returns `{ bundle: merged, persisted }`. `createEnsureScreenerChecked` changes in one place: it passes the merged bundle, not the fetched one, to `onSuccess` and resolves with it. `app.js` holds that merged bundle as `screenerBundle`, so every later `saveReport(parsed, filter, screenerBundle)` (import, filter change) writes the kept copies back instead of erasing them. When `failures` is non-empty, `app.js` shows the failure notice naming them, with the same retry. The cache record keeps `version: 1`: the bundle gains keys; old records lack them and read as not checked.

### 7. Rendering

- `renderBenchmarkStats(benchmark)` (exported, string) appends three `summaryStat`s: "XIRR", "VWCE.DE XIRR" (signed, two decimals, `%`) and "vs VWCE.DE" (signed `fmtEurAmount`); an undeterminable value reads `undeterminable` with the reason in a `title`, escaped. Labels gain " (account)" in a filtered view, like Equity.
- A `rung-sizing-undeterminable` ladder renders as an unsupported long row with the reason and its other flag chips; it shows no take-profit lines. `rung-sizing-undeterminable` joins `FLAG_CHIP_WARN`. The ladder keeps `unrealized`, so `computeScopedSummary`'s open P/L still counts it.
- For node tests, `render.js` exports `formatTpLine(lvl, lad)`, `flagChips(lad)`, `renderBenchmarkStats(benchmark, { subset })`, `renderSizingUndeterminableRow(lad)` (string) and the existing `renderExitCallout(lad)`. The escalation marker becomes " · escalated from <configured> %" in `formatTpLine`, matching the living spec's wording.
- `renderExitCallout(lad)` renders when `lad.exit` is non-null, or when `lad.exit` is absent and the active level is reached (not-checked note); notes become the trailing-level texts in the spec. `badge-sell` / `badge-holding` styles are reused.

## Risks / Trade-offs

- With rungs of 8/13/21%, a ladder funded to R3 is about 36% of equity at R3's trigger, above the 33% instrument cap; the R3 recommendation will usually carry the existing equity-cap-breach note (annotated, not suppressed). The cap is unchanged by this change.
- `scan-bars.json` is larger than the screener payload; it is cached once in IndexedDB like the screener bundle. Storage denial degrades to memory as today.
- Rungs re-size from each report's equity, so tiers move and the same legs can read as a different active rung (spec scenarios: 2100 EUR invested is R2 at equity 10,000, R1 with a 21.00 EUR R2 shortfall at 10,100, R3 at 5,000). On the first import after this change, ladders built on the old 300/500/800/1300 rungs re-read against the new tiers once: a ladder holding the old R4's 2900 EUR at equity 20,000 (tiers 1600/4200/8400) reads R1, with R2 recommended for the remaining 1300 EUR once its trigger is crossed.
- `scan-bars.json` holds at most 420 daily bars. A ladder whose newest buy is older than that window is judged over the window: an arming close before the window is not seen, so the arming date can be later and the highest close lower than the full history would give, which can only lower the trailing level.
- The trailing level uses today's escalated exit price for the whole run since arming; the backtest used each day's. The difference is at most one escalation step and only matters when the floor is the binding term.
