# ma-slope-signal Specification

## Purpose
Defines the MA slope buy signal adopted in ADR 0007 (SMA 70 and SMA 1500, three rising bars, fast above slow) as one shared computation. Publishes each catalog instrument's most recent D1 and H1 buy signal in `data/ma-slope-signals.json`, built from full stored history, so the sidebar can show it without computing anything in the browser.

## Requirements

### Requirement: MA slope buy signal

The system SHALL compute the MA slope buy signal from one series of bars, oldest first, using each bar's stored close `c[t]`. The parameters SHALL be a fast period of 70, a slow period of 1500 and a rise count of 3. They SHALL be defined in one place and SHALL NOT be user-editable.

- `SMA_n[t]` is the arithmetic mean of `c[t−n+1] … c[t]`. It is defined for `t ≥ n−1`.
- `SMA_n` **rises at** `t` when `SMA_n[t] > SMA_n[t−1]`. It is defined for `t ≥ n`. This SHALL be decided by the exactly equivalent comparison `c[t] > c[t−n]`, never by comparing two floating-point averages, so that a window whose closes did not change never reads as rising.
- The **condition** holds at `t` when SMA 70 and SMA 1500 each rise at `t`, `t−1` and `t−2`, and `SMA_70[t] > SMA_1500[t]` strictly. It is defined for `t ≥ 1502`.
- Each SMA in that strict comparison SHALL be computed from its own window's closes `c[t−n+1] … c[t]`, as a fresh sum over exactly that window or by an equivalent method whose value at `t` depends only on that window. A running sum carried over from earlier bars SHALL NOT be used there, so the verdict at `t` is the same whatever bars precede the window.
- A **buy signal** fires at `t` when the condition holds at `t`, and at `t−1` it is defined and does not hold. A signal therefore fires on the first bar of each run of bars where the condition holds. A later run fires again.
- The signal at `t` reads only the bars `t−1503 … t`, 1,504 bars ending at `t`.

The signal SHALL NOT test the close against either SMA or apply any other filter.

#### Scenario: Signal on the third rising bar

- **WHEN** a series has closes of 100 for bars 0–1597, then 101, 102 and 103 at bars 1598, 1599 and 1600, and further bars follow
- **THEN** a buy signal fires at bar 1600, and none fires at bars 1598 or 1599

#### Scenario: A continuing run does not fire again

- **WHEN** the series above continues with closes 104 and 105 at bars 1601 and 1602
- **THEN** the condition still holds at those bars and no further buy signal fires there

#### Scenario: A new run fires again

- **WHEN** the condition holds over one run of bars, fails on at least one bar, and then holds again
- **THEN** a buy signal fires on the first bar of each of the two runs, and on no other bar

#### Scenario: Failure — only two rising bars

- **WHEN** a series has closes of 100 for bars 0–1597, then 101 and 102 at bars 1598 and 1599, then 99 for every later bar
- **THEN** no buy signal fires anywhere in the series

#### Scenario: Failure — both SMAs rise but the fast SMA is not above the slow one

- **WHEN** a series makes both SMAs rise at three consecutive bars while `SMA_70` stays at or below `SMA_1500` on each of them
- **THEN** no buy signal fires on those bars

#### Scenario: Failure — a flat series never rises

- **WHEN** a series has 10,000 bars whose closes all equal 0.1
- **THEN** neither SMA rises at any bar and no buy signal fires, even though a running floating-point sum of 0.1 drifts

#### Scenario: A near tie is judged the same in a slice and in the full history

- **WHEN** at a bar `t` where both SMAs rise three bars running, `SMA_70[t]` and `SMA_1500[t]` differ by less than 1e-9 relative, and the bar is evaluated once in the full series and once in a slice that holds every bar `t−1503 … t` the signal reads
- **THEN** both evaluations give the same verdict and, if it fires, the same bar time

### Requirement: Signal warm-up and the forming bar

The newest stored bar of a series SHALL be treated as still forming, as the accumulation screener already treats it. No buy signal SHALL be reported on it, although the SMA values for that bar are still computed for display. A signal at `t` is therefore reported only when `t ≤ N−2`, where `N` is the number of bars in the series.

This is a sanctioned departure from ADR 0007, which buys on the signal day's close. A D1 signal is reported one trading session later than the ADR's backtest marks it: it appears once the next session's bar is stored, not at the next sync that follows the signal bar.

The minimum bar count SHALL be 1,505: 1500 for the slow SMA, plus 3 rising bars, plus 1 because the previous bar's condition must be defined, plus 1 for the forming bar. A series with fewer bars has insufficient history for the signal.

Requiring a defined previous condition departs deliberately from the backtest page. That page reports a signal at bar 1502 when the condition already holds there. Here, such a series reports no signal until the condition breaks and holds again. The reason is that the chart computes over the displayed slice and the sidebar over the full history, and without this rule the first evaluable bar of the slice could carry a signal the full history does not have.

#### Scenario: Boundary — 1,505 bars report a signal on bar 1503

- **WHEN** a series has exactly 1,505 bars with closes of 100 for bars 0–1500, then 101, 102 and 103 at bars 1501, 1502 and 1503, and any close at bar 1504
- **THEN** a buy signal is reported at bar 1503

#### Scenario: Failure — 1,504 bars are insufficient history

- **WHEN** a series has 1,504 bars, whatever their closes
- **THEN** it is reported as insufficient history and no buy signal is computed

#### Scenario: Failure — a signal on the forming bar is withheld

- **WHEN** the condition first holds on the newest stored bar of a series
- **THEN** no buy signal is reported for the series on that bar, and once one more bar is stored, the signal is reported at the bar where it fired

#### Scenario: A D1 signal appears one session late

- **WHEN** the condition first holds on a D1 bar for Friday's close, that bar is the newest stored bar on a Saturday export, and a later export runs after Monday's bar is stored
- **THEN** the Saturday artifact's `d1` entry does not carry Friday's timestamp, and the later artifact carries it as the `d1` time

#### Scenario: Failure — a run already under way at the warm-up does not fire

- **WHEN** a series of 1,600 bars has strictly increasing closes `c[t] = 100 + t`
- **THEN** the condition holds at every bar from 1502 on and no buy signal is reported anywhere

### Requirement: Buy signals only

This change SHALL emit buy signals only. No sell or exit advice of any kind SHALL be computed, drawn or exported: no marker other than ▲ on the chart, and no artifact status or field naming a sell or an exit.

#### Scenario: Failure — a falling fast SMA produces no sell output

- **WHEN** a series has a buy signal and later `SMA_70` falls for two or more bars running
- **THEN** the chart draws only the ▲ for the buy signal, and the artifact entry for the series carries only the status and time defined for buy signals

### Requirement: MA slope signals are exported as a standalone artifact

The system SHALL produce `data/ma-slope-signals.json`. The dev backend SHALL serve it and the static exporter SHALL write it, with identical content apart from `generated_utc`. It SHALL have one entry per **catalog** symbol, enabled and disabled alike, keyed by `ticker`. Each entry SHALL carry a `d1` and an `h1` object. Each object SHALL carry exactly:

- `status`, one of the following:
  - `buy`: the series has a reported buy signal.
  - `no-signal`: the series has at least 1,505 stored bars and no reported buy signal anywhere.
  - `insufficient-history`: fewer than 1,505 stored bars, including none.
  - `not-screened`: the catalog symbol is disabled.
- `time`: the stored UTC epoch-second timestamp of the bar on which the most recent reported buy signal fired when `status` is `buy`, and `null` for every other status.

The artifact SHALL be computed from the instrument's **full** stored D1 and H1 series. It SHALL NOT be computed from the screener's scan payload, which is capped at 420 bars and too short for SMA 1500. It SHALL NOT carry bars, prices, SMA values, sell or exit facts, position sizes or lot sizes.

If the computation throws for one entry, that entry SHALL carry `insufficient-history` with `time: null` for the timeframe concerned, and the build SHALL still finish with an entry for every other symbol.

#### Scenario: Every catalog symbol is present

- **WHEN** the artifact is built from a catalog holding enabled and disabled symbols
- **THEN** every catalog symbol has an entry keyed by its `ticker`, each with a `d1` and an `h1` object

#### Scenario: A disabled symbol is not screened

- **WHEN** a catalog symbol is disabled
- **THEN** its `d1` and `h1` objects carry `status: "not-screened"` and `time: null`

#### Scenario: The most recent signal comes from the full history

- **WHEN** an enabled symbol has 9,000 stored D1 bars and its most recent buy signal fired 600 bars before the newest bar
- **THEN** its `d1` object carries `status: "buy"` and that bar's stored timestamp, even though the scan payload holds only the last 420 bars

#### Scenario: Failure — an enabled symbol with no stored bars

- **WHEN** an enabled catalog symbol has no stored H1 bars
- **THEN** its `h1` object carries `status: "insufficient-history"` and `time: null`, and the build exits zero with an entry for every other symbol

#### Scenario: Failure — no prices or sell facts leak into the artifact

- **WHEN** any entry of the artifact is inspected
- **THEN** it holds only `d1` and `h1`, each with only `status` and `time`, and no bar, price, SMA value, sell, exit or size

#### Scenario: The dev backend and the exporter agree

- **WHEN** the exporter runs against a store and the dev backend is queried against the same store
- **THEN** both produce `data/ma-slope-signals.json` whose content is identical apart from `generated_utc`

### Requirement: Signals are computed at build time from stored bars by the chart's computation

The artifact SHALL be computed only from bars already stored locally when it is built. Building it SHALL NOT make any request to Yahoo Finance or any other market-data source. It SHALL NOT change any stored bar, sync state or last-sync timestamp.

The artifact SHALL use the same computation the `MA slope` chart indicator uses. The definition, parameters, warm-up and forming-bar rule SHALL come from a single source shared with the browser. There SHALL be no second, independently maintained implementation.

Each instrument's series for a timeframe SHALL be read in one read. A sync writing during the build can then leave that instrument's series either as it was before the sync or as it is after it, but never a mix of the two.

#### Scenario: Building makes no network call and changes no data

- **WHEN** the artifact is built for a store
- **THEN** no request reaches any market-data source, and every instrument's stored bars and sync state are unchanged

#### Scenario: The artifact agrees with the chart

- **WHEN** a fixture series is given both to the artifact build and to the `MA slope` indicator over a slice that holds the whole series
- **THEN** the artifact's `time` equals the time of the newest ▲ the indicator draws, and the indicator draws no ▲ the shared computation does not report

#### Scenario: Failure — a sync lands between two dev requests

- **WHEN** a sync appends new D1 bars to an instrument after one dev request for the artifact and before the next
- **THEN** the second response is computed from the series including the new bars, and neither response mixes bars from before and after the sync within one series

#### Scenario: The dev backend computes the artifact once per completed sync

- **WHEN** the dev backend answers two requests for the artifact with no sync run completing between them
- **THEN** the second is served from memory: it reads no closes and starts no `node` process
- **WHEN** a sync run completes between two requests
- **THEN** the next request recomputes the artifact from the stored bars
- **WHEN** a build fails during a request
- **THEN** the failure is not cached, and the next request runs the build again

### Requirement: The signals artifact declares its snapshot time and model version

The artifact SHALL carry `generated_utc`, equal to the `generated_utc` of the `catalog.json` built by the same export or the same dev request.

It SHALL carry `signal_model_version`, an integer that starts at 1. The integer SHALL increase whenever a change to the signal definition, its parameters, its warm-up or forming-bar rule, or the fields an entry carries would make a previously built artifact inconsistent with the current computation.

A consumer SHALL be able to ignore fields it does not recognize. Adding a field SHALL NOT be a breaking change. Removing or renaming a field, or changing the meaning of `signal_model_version`, SHALL be.

#### Scenario: Snapshot time matches the catalog

- **WHEN** an export writes `catalog.json` and `ma-slope-signals.json`
- **THEN** both carry the same `generated_utc`

#### Scenario: Failure — a rebuild with no rule change keeps the version

- **WHEN** the artifact is built twice from the same store with no change to the signal computation in between
- **THEN** both carry `signal_model_version: 1`, and their `symbols` content is identical

### Requirement: A failed signals build is loud and recoverable

The build can fail in three ways: `node` is not on `PATH`, the build script exits non-zero, or the script's output is not valid JSON. In each case the export SHALL fail with a non-zero exit, and its error message SHALL name `build-ma-slope-signals.mjs` and the cause: the missing `node`, or the exit status with the script's error output, or the parse error. It SHALL NOT write a `data/ma-slope-signals.json` or any later data file. The release workflow therefore stops before deploying, and the previously published site stays in place.

Rerunning the export after the cause is fixed SHALL produce a complete output directory without any manual cleanup, because the export starts by replacing its output directory.

In the dev backend, a failed build SHALL answer the artifact's request with an error status whose detail names `build-ma-slope-signals.mjs`. Every other data endpoint SHALL be unaffected.

#### Scenario: Failure — `node` is missing

- **WHEN** the export runs on a machine with no `node` on `PATH`
- **THEN** it exits non-zero with a message saying that `node` is required to build the signals artifact and was not found, and no `data/ma-slope-signals.json` is written

#### Scenario: Failure — the build script exits non-zero

- **WHEN** the build script exits with status 1 and writes an error to stderr
- **THEN** the export exits non-zero with a message naming `build-ma-slope-signals.mjs`, exit status 1 and that error text

#### Scenario: Rerun after a failed export

- **WHEN** an export failed at the signals step, leaving a partial output directory, and the export is run again after the cause is fixed
- **THEN** the second run completes and its output directory holds every data file, including `data/ma-slope-signals.json`, with no leftovers from the failed run

#### Scenario: Failure — the dev build fails while other files still load

- **WHEN** the signals build fails during a dev request
- **THEN** `data/ma-slope-signals.json` answers with an error status naming the script, while `data/catalog.json` and the candle files still load

### Requirement: The signals build runs only this repository's code

The release job runs the export while a repository token is reachable. The signals build SHALL therefore execute only code from the checked-out revision of this repository plus Node's own built-in modules. It SHALL install no package and load nothing from a URL. An automated check SHALL enforce this over the build script and every module it imports, directly or transitively. Each import specifier SHALL be either a relative path that resolves inside the repository, or one of `node:fs`, `node:path` or `node:url`. That allowlist is the whole check.

The check SHALL read every static `import … from`, side-effect `import` and `export … from` statement, including statements split across lines. It SHALL fail on any dynamic `import(…)` and any `require(…)`. A specifier it cannot read SHALL fail the check rather than pass it.

#### Scenario: The build as shipped passes

- **WHEN** the check runs over `scripts/build-ma-slope-signals.mjs` and the shared signal module it imports
- **THEN** it passes, both files importing only relative repository modules and `node:fs`, `node:path` or `node:url`

#### Scenario: Failure — a bare package specifier

- **WHEN** a checked file imports `"lodash"`, or the unprefixed built-in `"fs"`
- **THEN** the check fails, naming the file and the specifier

#### Scenario: Failure — a URL or network-capable built-in

- **WHEN** a checked file imports `"https://example.invalid/x.js"`, `"node:https"`, `"node:net"` or `"node:child_process"`
- **THEN** the check fails, naming the file and the specifier

#### Scenario: Failure — an import split across lines or loaded dynamically

- **WHEN** a checked file has `import {\n  x\n} from\n  "lodash"`, a dynamic `import("lodash")`, or `require("lodash")`
- **THEN** the check fails for each of them

#### Scenario: Failure — a relative path escaping the repository

- **WHEN** a checked file imports a relative path that resolves outside the repository root
- **THEN** the check fails, naming the file and the specifier
