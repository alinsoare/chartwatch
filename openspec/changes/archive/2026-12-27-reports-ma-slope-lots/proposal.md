## Why

The reports page still projects the averaging-down ladder (8/13/21 % rungs, ATR trailing exit), but the strategy chosen in ADR 0007 is the MA slope portfolio on D1: buy at every signal, lots of 2.5 % of equity with ×1 / 1.625 / 2.625 rungs, sell a lot when SMA 70 has fallen two bars running and the lot is in profit, idle cash parked in XEON. The page should advise that strategy from the same signal computation the chart and sidebar already use.

openspec ADR 0003 supersedes openspec ADR 0001 and openspec ADR 0002; the project record of this change is `docs/adr/0012-ma-slope-lots-on-reports-page.md`. From openspec ADR 0002 the benchmark keeps reading `data/candles/VWCE.DE/d1.json`; `data/scan-bars.json` and `data/screener-scores.json` are no longer fetched, and the candles' snapshot stamp moves to the catalog's `generated_utc`.

Supersedes: ADR 0001
Supersedes: ADR 0002

## What Changes

- Shared module `web/indicators/ma-slope-signal.js` gains the D1 **MA slope sell condition** (SMA 70 strictly falling two bars running, judged on the newest complete bar). Parameters stay fixed there.
- `data/ma-slope-signals.json` d1 objects gain `bars`, `close`, `close_time`, `sell` and `recent_buys`; top level gains `buy_min_bars`, `sell_min_bars`, `recent_buy_bars`; `signal_model_version` becomes 2. h1 objects are unchanged.
- Reports page: tabs Open lots | Instrument ranking | Buy signals today | No closed trade history. Lots are merged opening orders with R1/R2/R3+ rungs and a SELL / HOLD (at loss) / KEEP / NO DATA status; buy rows show signal date, bought mark, next rung, EUR amount, indicative units and a cash-short flag.
- The automatic check fetches `data/catalog.json`, `data/ma-slope-signals.json` and `data/candles/VWCE.DE/d1.json` only.
- `web/reports/settings.js` holds lot %, rung multipliers, freshness window, buy instrument types, asset-class map, `cashParkingTickers`, the 6 %/3 % income tax, plus the ranking knobs; ladder constants leave it.
- **BREAKING (page):** ladder projection, ATR exit, screener confirmation and the watch list are removed (`ladder.js`, `exit.js`, `screenerCheck.js`, `screener.js` and their runners). The ladder engine moves verbatim to `tools/ladder/` because the dev-time ladder backtests and their golden-output runners import it.
- "XTB" becomes "broker report" in `web/`, README, `docs/backtests/*.html`, `openspec/config.yaml`; the fixture folder and generator are renamed; a runner keeps the word out.
- New project ADR `docs/adr/0012-ma-slope-lots-on-reports-page.md`.

Guardrails: must not change the buy signal's definition, warm-up or forming-bar rule, the h1 object, the sidebar line, the screener page's own fetches, or any ladder backtest's golden output; must add no fetch beyond the three files and no new export file.

## Capabilities

### New Capabilities

- `report-lots`: lot merging and rungs, lot sell status, buy signals and lot sizing with cash parking, ticker resolution, the automatic data check, and the page's strategy settings.

### Modified Capabilities

- `ma-slope-signal`: adds the sell condition; extends the d1 artifact object; bumps the model version.
- `report-dashboard`: replaces the ladder, exit and watch-list views with Open lots and Buy signals today; data-check notices, cache and filter rules follow the new files; broker named generically.
- `report-parser`: import requirement renamed; its error names a broker report.
- `report-ranking`: watch list and its cap removed.
- `account-benchmark`: snapshot stamp from the catalog fetched in the same check.
- `ladder-projection`: page requirements removed; the backtest harness keeps a frozen engine copy in `tools/ladder/`.

## Impact

`web/reports/*`, `web/indicators/ma-slope-signal.js`, `scripts/build-ma-slope-signals.mjs`, `src/chartwatch/contract.py` (docstring), `tools/ladder/` and the ten tools importing the ladder engine or its settings, tests under `tests/js/` and `tests/`, README, `openspec/config.yaml`, two `docs/backtests` pages, `docs/adr/0012-…`. No new dependency.

Unit size: the ladder-engine move is one wiring unit over 15 files (the engine, its frozen settings, ten importing tools and two runners): every importer must be repointed in the same commit or the backtests break.
The settings swap is one unit over 9 files, five of them deletions: removing the screener and ATR-exit modules leaves the page importing missing files until the page is rewritten, so the backtest import-boundary runner must widen its tolerated misses in the same commit.

## Verification plan

- Gates: `gate_quick` (every `tests/js/run_*.mjs`) and `gate_full` (pytest, every runner, vulture) as configured. The three ladder golden runners (`run_ladder_backtest.mjs`, `run_ladder_multi_backtest.mjs`, `run_ladder_portfolio_backtest.mjs`) are part of both.
- No format check found (no format script, Prettier, Biome, dprint, black or ruff configuration); none proposed.
