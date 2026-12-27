Seam order: signal, ladder-tools, lots, page, naming, adr; section 7 runs last. Each seam edits only its own files (recorded in `seams`), so no task edits another seam's file.

## 1. Shared signal module and artifact (seam: signal)

- [x] 1.1 Add `fall: 2` and `sellMinBars: 73`, `recentBuyBars: 20` to `MA_SLOPE` in `web/indicators/ma-slope-signal.js`; add `fallsAt` (`c[t] < c[t−70]`), `sellConditionAt`, and a `d1Facts(series)` helper returning `bars`, `close`, `close_time`, `sell`, `recent_buys`. Keep the module import-free.
- [x] 1.2 Extend `tests/js/run_ma_slope_signal.mjs` with every "MA slope sell condition" scenario (two falling bars, 73/72-bar boundary, one falling bar, flat 0.1 series, forming bar) and an import-free assertion on the module source.
- [x] 1.3 Extend `scripts/build-ma-slope-signals.mjs`: d1 objects carry the seven fields, h1 unchanged, top-level `buy_min_bars`, `sell_min_bars`, `recent_buy_bars`, `SIGNAL_MODEL_VERSION = 2`, the throw path nulls every d1 field including `bars`, and `recent_buys` is empty.
- [x] 1.4 Extend `tests/js/run_build_ma_slope_signals.mjs` with the artifact scenarios (disabled entry, 9,000-bar history, `recent_buys` with `bars_ago: 8`, no stored bars, 500-bar series, throwing computation, exact field sets) and a sidebar-parity case calling `buySignalLine` on a v2 and a two-field object; confirm the existing import-allowlist check still passes.
- [x] 1.5 Update `tests/test_ma_slope_signals.py` for `signal_model_version == 2` and the extended d1 fields from export and dev; update the artifact description in `src/chartwatch/contract.py`'s docstring.

## 2. Ladder engine relocation (seam: ladder-tools)

- [x] 2.1 `git mv web/reports/ladder.js tools/ladder/ladder.js`; delete `tests/js/run_reports_ladder.mjs` (it tests the page ladder); copy the current `web/reports/settings.js` verbatim to `tools/ladder/settings.js`. This copy must happen before 3.1 rewrites `web/reports/settings.js`.
- [x] 2.2 Point `tools/ladder/ladder.js`'s consumers (`tools/ladder_backtest.mjs`, `ladder_multi_backtest.mjs`, `ladder_portfolio_backtest.mjs`, `monthly_dca_lots_backtest.mjs`, `etf_baseline.mjs`, `weekly_dca_backtest.mjs`, `macd_psar_stock_etf_backtest.mjs`, `adr_prior_year_campaign.mjs`, `r1_only_year_end.mjs`, `lump_rules_backtest.mjs` and `tests/js/run_ladder_backtest.mjs`) at `tools/ladder/` for `computeLadders` and the settings. `tools/ladder_backtest.mjs` and `tests/js/run_ladder_backtest.mjs` keep their `computeRankings` import from `web/reports/rank.js`; 3.5 removes only the watch list from that module.
- [x] 2.3 Golden outputs and golden runners are not edited here. The three runners are run after section 3 in 7.2.

## 3. Lot model, resolution, data check, settings (seam: lots)

- [x] 3.1 Rewrite `web/reports/settings.js`: lot settings with shipped values, `incomeTaxPct`/`longHoldTaxPct`/`longHoldDays`, ranking knobs, benchmark knobs, suffix table; drop every ladder constant and `watchListCap`; add `validateLotSettings(settings, recentBuyBars)` returning per-key errors that name each key's dependent outputs.
- [x] 3.2 Create `web/reports/resolve.js` from `resolveTicker`, `namesMatch`, `normalizeInstrumentName`, keyed on the artifact's `symbols`.
- [x] 3.3 Create `web/reports/data.js`: fetch the three files, validate the artifact (`symbols` object, integer version ≥ 2, positive integer `recent_buy_bars`), stamp candles with the catalog's `generated_utc`, join in-flight checks. Update `web/reports/cache.js`: the bundle holds catalog, signals, candles, stamp; drops `screener`/`scanBars` on write; restores old records.
- [x] 3.4 Create `web/reports/lots.js`: merge legs into lots (ties by report row order), rungs, statuses with the 6 %/3 % projection, NO DATA for incomplete `d1` and missing volume, cash parking and available cash, buy rows with bought mark, close date and stale mark, next rung, amount, units and cash-short flag, the assumed-direction note on lots. Settings are passed in, so the module works before 3.1 lands.
- [x] 3.5 Confirm `web/reports/benchmark.js` takes the candles' stamp as given: `data.js` sets it from the catalog fetched in the same check, so `benchmark.js` needs no change.
- [x] 3.6 Remove the watch list from `web/reports/rank.js`; delete `web/reports/screener.js`, `screenerCheck.js`, `exit.js`, `tests/js/run_reports_atr_exit.mjs` and `run_reports_screener_check.mjs`. (`tests/js/run_reports_ladder.mjs` is deleted with the engine move in 2.1.)
- [x] 3.7 Add `tests/js/run_reports_lots.mjs` covering every `report-lots` scenario for lots, statuses, parking and buy rows (split fills, R1/R2/R3+/R3+, ×2.625 for the 4th lot, same time different price in row order, missing price, missing volume, short row, 94.00/97.00/365-day tax, close = entry, KEEP at profit, NO DATA reasons including signal data incomplete, incomplete d1 not listed, stale boundary 3 vs 4 days, parking, empty list, unvalued parking leg, 500.00/812.50/1,312.50, window edge 2 vs 3, bought mark dates, USD cash short, CFD and parking excluded, insufficient 900/1505, undeterminable equity) and resolution (alias, suffix by name, name mismatch, cross-listing).
- [x] 3.8 Add `tests/js/run_reports_data.mjs` covering the data-check scenarios with a stubbed `fetch` (three files only, overlapping triggers, v1 and `"2"` refused, v3 accepted, candles HTTP 500, snapshot mismatch, no fetch on filter or tab, no buy row before import) and the cache scenarios (old record restore and key drop, re-import keeps the bundle).
- [x] 3.9 Update `tests/js/run_reports_settings.mjs` for the settings and validator scenarios (shipped values, boundaries 1/20/empty list, refused near-misses, malformed tax rate stops only SELL net results, malformed `cashParkingTickers` stops parking-dependent outputs, absent ladder constants) and an import scan: no `tools/` or `tests/js/` file imports `web/reports/{ladder,exit,screener,screenerCheck}.js`, no `web/` file imports from `tools/`.
- [x] 3.10 Update `tests/js/run_reports_benchmark.mjs` for the catalog stamp, kept-candles stamp and pre-change stamp scenarios.

## 4. Page (seam: page)

- [x] 4.1 `web/reports/app.js`: wire `data.js`, `lots.js`, the validator; rename the freshness chip to the data check.
- [x] 4.2 `web/reports/render.js`, `summary.js`, `index.html`, `reports.css`: tabs Open lots | Instrument ranking | Buy signals today | No closed trade history; lot rows and badges, the assumed-direction note in the lot row; buy rows with close date and stale mark, and basis note; failure notice with retry; category filter with `categoryByAssetClass` and always-shown unmapped rows; empty-last sorting; summary open P/L and open-leg count from every open leg, cash-parking and short legs included. Replace the broker name with "broker report" in these files' visible text, error strings and comments.
- [x] 4.3 Update `tests/js/run_reports_render.mjs` for every `report-dashboard` scenario added or modified here (tab order, counts, lot badges and escaping, NO DATA reason, buy row sizing, stale row, undeterminable equity, no artifact, no buy row before import, failure notice, filter, chips, summary styles, sort, parking and short legs in the summary).

## 5. Broker naming (seam: naming)

- [x] 5.1 `git mv tests/fixtures/xtb-report tests/fixtures/broker-report` and `git mv tools/generate_xtb_report_fixture.py tools/generate_broker_report_fixture.py`; update their references in the generator, `tests/test_report_import.py` and `tests/js/run_reports_xlsx.mjs`.
- [x] 5.2 Replace the broker name with "broker report" in `web/index.html`, `web/reports/parse.js` (rejection message), and the `tests/js/run_reports_xlsx.mjs` and `tests/test_report_import.py` expectations.
- [x] 5.3 Replace the broker name with "broker report" in both `docs/backtests/ladder-portfolio-*.html`.
- [x] 5.4 Rewrite README's reports section (data files, lots, buy signals, settings, a reference to `docs/adr/0012-ma-slope-lots-on-reports-page.md`), its runner list (removed and added runners) and its fixture and generator paths, in terse prose, with no broker name.
- [x] 5.5 Add `tests/js/run_broker_naming.mjs` (node:fs, node:path, node:child_process for `git ls-files --cached --others --exclude-standard`): the case-insensitive `xtb` substring check over the content scope and the path scope, exempting `textBaseline` and `textbook`, failing on an extension on neither the text nor the binary list; the config exception check on `openspec/config.yaml` (exactly the three files, no broker, no `screener-scores.json` or `scan-bars.json`); and self-tests over in-memory samples for `XTB`, `Xtb`, `xtb-reports`, `xtb_trading`, `parseXtbReport`, `textBaseline`, `textbook`.

## 6. Docs and ADR (seam: adr)

- [x] 6.1 Write `docs/adr/0012-ma-slope-lots-on-reports-page.md`: adopts ADR 0007's chosen setup for the reports page; records that openspec ADR 0003 supersedes openspec ADR 0001 (ladder sizing, ATR exit) and openspec ADR 0002 (screener and scan-bars reads, with the VWCE.DE candles kept); states the one-session lag and the per-row cash flag.

## 7. Verification and hand-off

- [x] 7.1 Run `gate_full` (`uv run python -m pytest`, every `tests/js/run_*.mjs`, `uvx vulture src --min-confidence 80`); all pass.
- [x] 7.2 After sections 3 and 5 are done, run `node tests/js/run_ladder_backtest.mjs`, `node tests/js/run_ladder_multi_backtest.mjs` and `node tests/js/run_ladder_portfolio_backtest.mjs`; all three pass against the unchanged golden outputs.
- [x] 7.3 Break checks once each and confirm a runner goes red, then revert: `c[t] <= c[t−70]` in `fallsAt`; `> 365` changed to `>= 365`; `bars_ago < freshnessBars` changed to `<=`; the broker-name check without the `textBaseline`/`textbook` exemption (must flag `textBaseline`); a camel-case `parseXtbReport` sample added to a checked file (must fail).
- [x] 7.4 Orchestrator, before units start (units may not touch `openspec/`): rewrite `openspec/config.yaml`'s named exception so it names exactly `data/catalog.json`, `data/ma-slope-signals.json` and `data/candles/VWCE.DE/d1.json` and no broker, and copy the store-root edits from `/Users/827006/personal/gh/chartwatch/openspec/` into this branch's `openspec/`: `CONTEXT.md`, `adr/0001-ladder-pct-sizing-atr-exit.md` and `adr/0002-reports-benchmark-from-published-candles.md` (status frontmatter), and `adr/0003-reports-page-advises-ma-slope-lots.md`. Commit them with the change.
- [x] 7.5 At archive sync, rewrite the Purpose line of the living specs `report-parser`, `report-dashboard`, `report-ranking` and `ladder-projection`, which name the broker or describe removed behaviour. Check: `grep -n -i "xtb"` and `grep -n -i "ladder"` on those Purpose lines return nothing that describes current behaviour.
