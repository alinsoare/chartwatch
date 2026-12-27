## MODIFIED Requirements

### Requirement: Backtest the ladder with an optional MACD exit confirmation

The backtest harness `tools/ladder_backtest.mjs` SHALL project its ladders on its own pinned static schedule — rung amounts 300 / 500 / 800 / 1300 EUR, triggers −23.6 % / −38.2 % / −61.8 %, net take-profit rates 8 % / 5 % / 3 % / 2 % — held in a module of the harness, with every other constant taken from the frozen ladder settings module `tools/ladder/settings.js`; its `computeRankings` import from `web/reports/rank.js` stays live (the watch-list removal leaves its output for the golden arguments unchanged, and the golden runners verify it); it reproduces the static-rung reference and SHALL NOT need Account equity. The ladder engine (`computeLadders`) SHALL live in `tools/ladder/ladder.js`, moved unchanged from `web/reports/ladder.js`, and `tools/ladder/settings.js` SHALL hold `defaultSettings`, `grossMoveFromNetRate`, `netProfitFromGross` and the ladder constants exactly as `web/reports/settings.js` held them before this change. Every tool that used the engine or those settings SHALL import them from `tools/ladder/`; no module under `web/` SHALL import from `tools/`. It SHALL accept an optional seventh positional argument `exitMode`, after `startDate`: `tp` (the default when omitted) or `tp-macd`. Under `tp` it SHALL close a ladder on the first day the active rung is TP reached. Under `tp-macd` it SHALL close a ladder only on a day where the active rung is TP reached **and** the MACD exit event fires in the score computed from the bars up to and including that day (the same as-of scoring the entry gate uses); a TP-reached day without the event SHALL keep the ladder open, and rung adds, the forced close at end and every other rule SHALL be unchanged. An as-of score that is not screened SHALL count as no exit event.

The JSON output SHALL carry `exitMode` naming the mode that ran. A run with `exitMode` omitted SHALL produce the same JSON as the committed golden output, for the same arguments and bars. An unrecognized `exitMode` value SHALL be refused with a usage message on stderr and a non-zero exit, rather than silently falling back.

#### Scenario: Default run is unchanged and labelled

- **WHEN** the harness runs on the fixture with `exitMode` omitted and the golden argument tuple (ticker `SYNTH`, maxEntries `10`, signal `monday`, closeAtEnd `0`, startDate `2026-01-01`), after the engine has moved to `tools/ladder/`
- **THEN** the output carries `exitMode: "tp"` and, with that field removed, equals `tests/fixtures/ladder_backtest/default.json`

#### Scenario: MACD exit mode closes only on a confirmed day

- **WHEN** the harness runs the same fixture with `exitMode` `tp-macd`
- **THEN** the output carries `exitMode: "tp-macd"`, and for every entry with status `success` its close date is a day on which the active rung was TP reached and `scoreInstrument()` on the bars up to that day reports `macdExit: true`

#### Scenario: Failure — an unknown exit mode is refused

- **WHEN** the harness is run with `exitMode` `macd-only`
- **THEN** it exits non-zero, writes a usage message naming `tp` and `tp-macd` to stderr, and prints no JSON result

#### Scenario: Failure — no tool depends on the removed page modules

- **WHEN** every file under `tools/` and `tests/js/` is searched for imports of `web/reports/ladder.js`, `web/reports/exit.js`, `web/reports/screener.js` or `web/reports/screenerCheck.js`, and every file under `web/` for imports from `tools/`
- **THEN** none is found, and `tests/js/run_ladder_portfolio_backtest.mjs` still passes against its committed expectations

#### Scenario: Failure — the frozen harness keeps only the rank import from the page

- **WHEN** the `web/reports` imports of every file under `tools/` and of `tests/js/run_ladder_*.mjs` are listed
- **THEN** the only `web/reports` module imported is `web/reports/rank.js`, and only `computeRankings` is taken from it

## REMOVED Requirements

### Requirement: Define the ladder schedule and strategy constants in one settings module

**Reason**: The page's settings module no longer holds ladder constants.

**Migration**: The lot settings are in `report-lots`; the ladder constants survive unchanged in `tools/ladder/settings.js` for the dev-time backtests only.

### Requirement: Anchor every time-dependent figure to the report's as-of date

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Group open legs by ticker and direction

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Compute blended average and infer the active rung per ticker

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Derive each rung's gross price move from its net take-profit rate

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Escalate every rung's net take-profit target with the holding period

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Derive each rung's blended average from the position held and the rung's cumulative amount

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Estimate the net profit of every projected level

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Report each rung's plan state

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Classify the active rung's level as reached or pending

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Project the after-tax result of selling at the current price

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Judge the minimum net profit floor at the active rung's exit target

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Flag a ladder over the maximum ladder budget

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Re-anchor unfunded rung triggers to the active rung's actual crossing leg

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Recommend the next rung only when its own effective trigger is crossed

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Get screener confirmation automatically on load and import

**Reason**: The page no longer fetches screener scores or scan bars; it runs the automatic data check instead.

**Migration**: See "Fetch the strategy data automatically on load and import" in `report-lots`.

### Requirement: Resolve an XTB ticker to a screener symbol, confirming suffix aliases by name

**Reason**: Ticker resolution now targets the catalog symbols of the signals artifact and moves to the lot capability.

**Migration**: See "Resolve a report ticker to a catalog symbol, confirming suffix aliases by name" in `report-lots`; matching order and name check are unchanged.

### Requirement: Resolve a per-ticker screener confirmation status

**Reason**: Screener confirmation is removed from the page.

**Migration**: None; buy advice comes from the MA slope buy signal.

### Requirement: Cap an instrument's current market value at 33 % of account equity

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Aggregate compliance flags per ladder

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Mark short positions as unsupported by the ladder rules

**Reason**: Short positions are now handled by the lot capability.

**Migration**: See "Merge open legs into lots and number their rungs" in `report-lots`; a short position is still one unsupported row.

### Requirement: Size every rung as a percentage of Account equity

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.

### Requirement: Classify an armed ladder's exit status from the ATR trailing level

**Reason**: The ATR trailing exit is removed (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012).

**Migration**: The lot status SELL in `report-lots` replaces it.

### Requirement: Project one take-profit level per configured rung, on an explicit basis

**Reason**: The reports page no longer projects ladders (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012); the engine survives unchanged in `tools/ladder/` only for the dev-time backtests, pinned by their golden outputs.

**Migration**: Open lots and Buy signals today in `report-lots` and `report-dashboard` replace the ladder view.
