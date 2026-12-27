## ADDED Requirements

### Requirement: MA slope sell condition

The shared module `web/indicators/ma-slope-signal.js` SHALL compute the D1 **MA slope sell condition** from the same series of closes, oldest first, with a fall count of 2 defined beside the buy parameters in the same frozen object. Neither the fall count nor the fast period SHALL be read from the reports page's settings module or be user-editable.

- `SMA_70` **falls at** `t` when `SMA_70[t] < SMA_70[t−1]`, defined for `t ≥ 70`. It SHALL be decided by the exactly equivalent comparison `c[t] < c[t−70]`, never by comparing two floating-point averages, so an unchanged window never reads as falling.
- The sell condition **holds at** `t` when `SMA_70` falls at `t` and at `t−1`. It is defined for `t ≥ 71`. This is the backtest's "fast SMA strictly falling two bars running".
- The sell condition is a **state**, not an event: it is judged only on the newest complete bar, index `N−2` where `N` is the number of stored bars, the newest stored bar being treated as forming exactly as for the buy signal. A series with fewer than 73 bars has insufficient history for it.

The chart indicator SHALL draw no marker for the sell condition. The module SHALL stay free of imports, so the signals build's import allowlist check keeps passing over it.

#### Scenario: Two falling bars hold the condition

- **WHEN** a series of 100 bars has closes of 100 for bars 0–96, 99 at bar 97, 98 at bar 98 and any close at bar 99
- **THEN** the sell condition holds on the newest complete bar, 98

#### Scenario: Boundary — 73 bars are enough

- **WHEN** a series of 73 bars has closes of 100 for bars 0–69, 99 at bar 70, 98 at bar 71 and any close at bar 72
- **THEN** the sell condition holds at bar 71

#### Scenario: Failure — 72 bars are insufficient history

- **WHEN** a series has 72 bars, whatever their closes
- **THEN** the sell condition is reported as insufficient history, neither held nor not held

#### Scenario: Failure — one falling bar does not hold

- **WHEN** a series of 100 bars has closes of 100 for bars 0–97, 99 at bar 98 and any close at bar 99
- **THEN** the sell condition does not hold

#### Scenario: Failure — a flat window never falls

- **WHEN** a series of 10,000 bars has every close equal to 0.1
- **THEN** the sell condition does not hold on the newest complete bar

#### Scenario: Failure — the forming bar is not judged

- **WHEN** a series of 100 bars has closes of 100 for bars 0–97, 99 at bar 98 and 98 at the newest bar, 99
- **THEN** the sell condition does not hold, because bar 99 is forming and bar 98 has only one falling bar

#### Scenario: Failure — an import in the shared module fails the allowlist check

- **WHEN** the shared module gains any import, including a relative one such as `../reports/settings.js` or a built-in such as `node:https`
- **THEN** the signals build's import check or the shared-module runner fails, naming the file and the specifier

### Requirement: MA slope signals artifact carries the D1 lot facts

The system SHALL produce `data/ma-slope-signals.json`. The dev backend SHALL serve it and the static exporter SHALL write it, with identical content apart from `generated_utc`. It SHALL have one entry per **catalog** symbol, enabled and disabled alike, keyed by `ticker`. Each entry SHALL carry a `d1` and an `h1` object.

The top level SHALL carry `generated_utc`, `signal_model_version`, `symbols`, and the integers `buy_min_bars` (1505), `sell_min_bars` (73) and `recent_buy_bars` (20), each taken from the shared module.

Each `h1` object SHALL carry exactly `status` and `time`. Each `d1` object SHALL carry exactly `status`, `time`, `bars`, `close`, `close_time`, `sell` and `recent_buys`:

- `status`, one of the following:
  - `buy`: the series has a reported buy signal.
  - `no-signal`: the series has at least 1,505 stored bars and no reported buy signal anywhere.
  - `insufficient-history`: fewer than 1,505 stored bars, including none.
  - `not-screened`: the catalog symbol is disabled.
- `time`: the stored UTC epoch-second timestamp of the bar on which the most recent reported buy signal fired when `status` is `buy`, and `null` for every other status.
- `bars`: the number `N` of stored D1 bars of an enabled symbol, including 0.
- `close` and `close_time`: the close and stored timestamp of the newest complete bar, index `N−2`, when `N ≥ 2`; otherwise `null`.
- `sell`: `true` or `false` for the sell condition on the newest complete bar when `N ≥ 73`; otherwise `null`.
- `recent_buys`: one `{time, bars_ago}` per reported buy signal at bar `t` with `bars_ago = (N−2) − t` below `recent_buy_bars`, newest first; empty when there is none.

A disabled symbol's `d1` SHALL carry `bars`, `close`, `close_time` and `sell` as `null` and `recent_buys` empty. When `recent_buys` is non-empty its first `time` SHALL equal `time`.

The artifact SHALL be computed from the instrument's **full** stored D1 and H1 series. It SHALL NOT be computed from the screener's scan payload, which is capped at 420 bars and too short for SMA 1500. It SHALL NOT carry bar lists, SMA values, position sizes or lot sizes, and no price other than `close`.

If the computation throws for one entry, that timeframe's object SHALL carry `insufficient-history` with `time: null` and, for `d1`, every other field `null` and `recent_buys` empty, and the build SHALL still finish with an entry for every other symbol.

Adding the d1 fields SHALL NOT change what a consumer of `status` and `time` reads: the sidebar's buy-signal line SHALL read the same text from this artifact as from one carrying only those two fields.

#### Scenario: Every catalog symbol is present

- **WHEN** the artifact is built from a catalog holding enabled and disabled symbols
- **THEN** every catalog symbol has an entry keyed by its `ticker`, each with a `d1` and an `h1` object

#### Scenario: A disabled symbol is not screened

- **WHEN** a catalog symbol is disabled
- **THEN** its `h1` carries `status: "not-screened"` and `time: null`, and its `d1` carries the same with `bars`, `close`, `close_time` and `sell` `null` and `recent_buys` empty

#### Scenario: The most recent signal comes from the full history

- **WHEN** an enabled symbol has 9,000 stored D1 bars and its most recent buy signal fired 600 bars before the newest bar
- **THEN** its `d1` object carries `status: "buy"` and that bar's stored timestamp, `bars: 9000`, and an empty `recent_buys`, even though the scan payload holds only the last 420 bars

#### Scenario: A recent signal is listed with its distance

- **WHEN** an enabled symbol of 1,700 D1 bars has reported buy signals at bars 1,690 and 1,600
- **THEN** its `recent_buys` is `[{time: <bar 1690 time>, bars_ago: 8}]`, its `time` is bar 1,690's, and `close` and `close_time` are bar 1,698's

#### Scenario: Failure — an enabled symbol with no stored bars

- **WHEN** an enabled catalog symbol has no stored D1 or H1 bars
- **THEN** its `d1` carries `insufficient-history`, `time: null`, `bars: 0`, `close`, `close_time` and `sell` `null` and an empty `recent_buys`, its `h1` carries `insufficient-history` and `time: null`, and the build exits zero with an entry for every other symbol

#### Scenario: Failure — a throwing d1 computation nulls every d1 field

- **WHEN** the d1 computation throws for an enabled symbol with 500 stored bars
- **THEN** its `d1` carries `insufficient-history`, `time: null`, and `bars`, `close`, `close_time` and `sell` null with `recent_buys` empty, and the build exits zero

#### Scenario: Failure — a short series still reports its sell state and close

- **WHEN** an enabled symbol has 500 stored D1 bars
- **THEN** its `d1` carries `insufficient-history`, `bars: 500`, a non-null `close`, and `sell` `true` or `false`

#### Scenario: Failure — no extra fields leak into the artifact

- **WHEN** any entry of the artifact is inspected
- **THEN** its `h1` holds only `status` and `time`, its `d1` holds only the seven fields above, and no entry holds a bar list, SMA value or size

#### Scenario: Failure — the sidebar reads the new artifact unchanged

- **WHEN** the sidebar's buy-signal line is computed for the same `status` and `time` once from a version-2 `d1` object and once from an object with only those two fields
- **THEN** both give the same text

#### Scenario: The dev backend and the exporter agree

- **WHEN** the exporter runs against a store and the dev backend is queried against the same store
- **THEN** both produce `data/ma-slope-signals.json` whose content is identical apart from `generated_utc`

## MODIFIED Requirements

### Requirement: The signals artifact declares its snapshot time and model version

The artifact SHALL carry `generated_utc`, equal to the `generated_utc` of the `catalog.json` built by the same export or the same dev request.

It SHALL carry `signal_model_version`, an integer. It SHALL increase whenever a change to the signal or sell-condition definition, their parameters, the warm-up or forming-bar rule, or the fields an entry carries would make a previously built artifact inconsistent with the current computation. Its value with the sell condition and the extended d1 object SHALL be 2.

A consumer SHALL be able to ignore fields it does not recognize. Adding a field SHALL NOT be a breaking change for a consumer that does not need it. Removing or renaming a field, or changing the meaning of `signal_model_version`, SHALL be.

#### Scenario: Snapshot time matches the catalog

- **WHEN** an export writes `catalog.json` and `ma-slope-signals.json`
- **THEN** both carry the same `generated_utc`

#### Scenario: Failure — a rebuild with no rule change keeps the version

- **WHEN** the artifact is built twice from the same store with no change to the computation in between
- **THEN** both carry `signal_model_version: 2`, and their `symbols` content is identical

## REMOVED Requirements

### Requirement: Buy signals only

**Reason**: project record docs/adr/0012 adopts the ADR 0007 sell rule for the reports page, so the shared module now computes the MA slope sell condition and the artifact carries its state.

**Migration**: The sell condition is specified in "MA slope sell condition"; the chart still draws only ▲, and the sidebar still reads only `status` and `time`.

### Requirement: MA slope signals are exported as a standalone artifact

**Reason**: The artifact's d1 object now carries the newest complete close, the sell-condition state and recent buy signals for the reports page, which the old requirement forbade.

**Migration**: See "MA slope signals artifact carries the D1 lot facts"; `status`, `time`, the h1 object, the dev/export parity and the per-entry failure rule are unchanged.
