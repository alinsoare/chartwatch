# ladder-projection Specification

## Purpose
The averaging-down ladder engine and its frozen settings, kept under `tools/ladder/` for the ladder backtest tools and their golden runners only; the reports page no longer imports it.

## Requirements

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
