# ladder-portfolio-backtest Specification

## Purpose
The dev-time shared-cash portfolio backtest, `tools/ladder_portfolio_backtest.mjs`, replays the ladder strategy over stored D1 bars with one cash pool, so that sizing, entry, exit and protection rules can be compared before any of them reach the application. It is distinct from `tools/ladder_backtest.mjs` (single-instrument, covered by `ladder-projection`).

## Requirements

### Requirement: Trend measures

`tools/ladder_portfolio_backtest.mjs` SHALL compute a trend reading for each instrument and bar `i` under each of four measures. It SHALL use only that instrument's cleaned D1 bars `0..i`. A reading is OK, not OK, or unknown, and a known reading carries a strength value used for ranking:

- `sma200`: OK when `close(i) > SMA200(i)`; strength `close(i) / SMA200(i) − 1`; known from index 199.
- `sma200-slope`: OK when `SMA200(i) > SMA200(i − 20)`; strength `SMA200(i) / SMA200(i − 20) − 1`; known from index 219.
- `ema50-200`: OK when `EMA50(i) > EMA200(i)`; strength `EMA50(i) / EMA200(i) − 1`; known from index 199. Both EMAs SHALL be the SMA-seeded EMA the chart's indicators use, computed over the instrument's closes from index 0.
- `mom126`: OK when `close(i) > close(i − 126)`; strength `close(i) / close(i − 126) − 1`; known from index 126.

Comparisons SHALL be strict, except that the two SMA-based measures (`sma200`, `sma200-slope`) SHALL treat values within a relative difference of 1e-12 as equal (not OK, strength 0), so float drift in the rolling SMA of constant closes does not read as above. A reading SHALL be unknown, with no strength, when its history is insufficient or when the value it divides by is not a positive finite number. Every protection SHALL treat an unknown reading as trend OK.

#### Scenario: Rising series reads OK under every measure

- **WHEN** an instrument has 250 bars with close `100 + i`
- **THEN** at index 249 every measure is OK, and each strength equals its formula above (for `sma200`, `349 / 249.5 − 1`)

#### Scenario: EMA reading matches the chart's EMA

- **WHEN** the `ema50-200` reading is computed for any series of at least 200 closes
- **THEN** at every index from 199 its strength equals `smaSeededEma(closes, 50)[i] / smaSeededEma(closes, 200)[i] − 1` exactly

#### Scenario: A reading never uses later bars

- **WHEN** the bars after index `i` are removed or changed
- **THEN** the reading and strength at index `i` are unchanged under every measure

#### Scenario: Computed reading drives runPortfolio

- **WHEN** a 221-bar series with no injected `trend` falls, an entry is placed at bar 219, and bar 220's low reaches the R2 trigger
- **THEN** with `trendMode` `sma200` and `no-rungs`, R2 is never bought; with `trendMode` `sma200` and no protection, R2 is bought

#### Scenario: Failure — insufficient history is unknown and treated as OK

- **WHEN** readings are taken one index before each measure becomes known (198 for `sma200` and `ema50-200`, 218 for `sma200-slope`, 125 for `mom126`)
- **THEN** each reading is unknown with no strength, and a protection consulting it behaves as for an OK reading

#### Scenario: Failure — equality and zero references are not OK

- **WHEN** 250 closes are all equal
- **THEN** `sma200` and `mom126` read not OK, because equality is not above
- **WHEN** the close 126 bars before `i` is 0
- **THEN** `mom126` at `i` is unknown

### Requirement: Entry trend is read at the decision bar

`rank` and `no-rungs` SHALL read a ladder's entry trend at its decision bar. For an entry filled at the signal bar's close, the decision bar is that signal bar. For `macd-limit`, it is the signal bar that placed the limit order, whichever later bar the order fills on. For `monthly` (filled at the open), it is the instrument's previous bar.

#### Scenario: Close-filled entry reads its own bar

- **WHEN** a `score` entry fills at bar 3's close, the selected measure reads not OK at bar 3 and OK at bar 2, and `no-rungs` is on
- **THEN** R2 is never bought
- **WHEN** the readings are the other way round (OK at bar 3, not OK at bar 2)
- **THEN** R2 is bought when its trigger is reached

#### Scenario: Open-filled and limit entries read the earlier bar

- **WHEN** a `monthly` entry fills at bar `k`'s open, the reading at `k − 1` is not OK, the reading at `k` is OK, and `no-rungs` is on
- **THEN** R2 is never bought
- **WHEN** the reading at `k − 1` is OK and at `k` is not OK
- **THEN** R2 is bought when its trigger is reached
- **WHEN** a `macd-limit` order placed on signal bar `s` fills on bar `s + 1`, the reading at `s` is not OK, the reading at `s + 1` is OK, and `no-rungs` is on
- **THEN** R2 is never bought

#### Scenario: Limit order filling on the second bar reads the signal bar

- **WHEN** a `macd-limit` order placed on signal bar `s` fills on bar `s + 2` with `no-rungs` on, the reading at `s` is not OK, the readings at `s + 1` and `s + 2` are OK, and a later bar's low reaches the R2 trigger
- **THEN** R2 is never bought
- **WHEN** the same fill has the reading at `s` OK and at `s + 1` not OK
- **THEN** R2 is bought when its trigger is reached

#### Scenario: Failure — open-filled entry on the first bar

- **WHEN** a `monthly` entry fills at the open of the instrument's first bar and `no-rungs` is on
- **THEN** R2 is bought when its trigger is reached

### Requirement: Same-day entry ranking (`rank`)

With `rank` on, the R1 entries of one day SHALL be funded in this order: known trend OK by strength descending, then unknown, then known not OK by strength descending. Ties SHALL go alphabetically by symbol. With `rank` off, the order SHALL be alphabetical. Ranking SHALL only reorder funding and never drop a signal. Inputs are assumed to hold at most one D1 bar per instrument per day; under `rank`, an instrument is offered at most once per day, so a second same-day bar is skipped even when the first one's funding is blocked.

#### Scenario: Trend-OK and stronger signals are funded first

- **WHEN** capital 1000 with `pct:40/40` sees A (not OK, strength −0.05), B (OK, 0.02) and C (OK, 0.10) all enter on the same day
- **THEN** with `rank` on, C and B open and A is counted as one blocked entry
- **THEN** with `rank` off, A and B open and C is blocked

#### Scenario: Unknown ranks after known OK and before not OK

- **WHEN** capital 1000 with `pct:60/40` sees D (unknown), E (not OK, strength 0.50) and F (OK, 0.01) enter on the same day
- **THEN** F opens. Without F, D opens rather than E

#### Scenario: Failure — equal strength and no cash

- **WHEN** G and H both read OK with strength 0.05 and cash covers one entry
- **THEN** G opens
- **WHEN** cash covers no entry
- **THEN** every candidate is counted in blocked entries and none opens

### Requirement: No rungs after a bad-trend entry (`no-rungs`)

With `no-rungs` on, a ladder whose entry trend is known not OK SHALL never buy a rung after R1 for its whole life. A rung it does not buy SHALL NOT count as a blocked add. The ladder SHALL still exit under the selected exit mode.

#### Scenario: Bad entry trend suppresses R2

- **WHEN** capital 1000 with `pct:50/50` opens A at 100 on bar 0 with the reading not OK, and bar 1 (open 90, low 70) reaches the 76.4 R2 trigger
- **THEN** no R2 is bought, blocked adds stay 0, and the ladder stays at R1. If the reading turns OK later, R2 is still never bought

#### Scenario: OK entry trend keeps rungs

- **WHEN** the same series reads OK at bar 0
- **THEN** R2 is bought on bar 1 at 76.4

#### Scenario: Failure — unknown entry trend keeps rungs

- **WHEN** the reading at bar 0 is unknown
- **THEN** R2 is bought on bar 1

### Requirement: Rung limits gated on the previous close (`gated-rungs`)

With `gated-rungs` on, an R2+ buy limit SHALL be live on bar `i` only when the reading at the same instrument's bar `i − 1` is OK or unknown. The reading at bar `i` itself SHALL NOT be used. A live limit SHALL keep the existing fill rule: it fills when the bar's low reaches the trigger, at `min(open, trigger)`. A bar where the limit is not live SHALL NOT buy and SHALL NOT count as a blocked add.

#### Scenario: Previous close OK fills at the trigger

- **WHEN** capital 1000 with `pct:50/50` opens A at 100 on bar 0, the reading at bar 0 is OK, and bar 1 has open 90 and low 70
- **THEN** R2 is bought on bar 1 at 76.4

#### Scenario: Failure — same-bar reading does not arm the limit

- **WHEN** the reading at bar 0 is not OK and at bar 1 is OK, and bar 1 has open 80 and low 70
- **THEN** no R2 is bought on bar 1 and blocked adds stay 0

#### Scenario: Arming while already below the trigger fills at the open

- **WHEN** the next bar 2 has open 72 and low 71, and the reading at bar 1 is OK
- **THEN** R2 is bought on bar 2 at 72, the open

#### Scenario: Failure — unknown previous reading arms the limit

- **WHEN** the reading at bar `i − 1` is unknown
- **THEN** the limit is live on bar `i`

### Requirement: Cash reserve for new entries (`--reserve`)

With a reserve of X%, an R1 entry SHALL be funded only when `cash − amount ≥ X / 100 × (capital + realized net)` at that moment. Otherwise it SHALL be counted as a blocked entry. Rung adds SHALL keep the existing rule (`amount ≤ cash`) and may use the reserve. Cash SHALL never go negative. A reserve of 0 SHALL block no entry.

#### Scenario: Entry blocked by the reserve, rung add allowed into it

- **WHEN** capital 1000 with `pct:40/40` and reserve 30 sees A and B enter at 100 on bar 0, and A's bar 1 low is 70
- **THEN** A opens (cash 600), B is a blocked entry (it would leave 200, under 300), and A's R2 of 400 is bought on bar 1, leaving cash 200
- **THEN** with reserve 0, A and B open and A's R2 is a blocked add

#### Scenario: Failure — exactly at the reserve is allowed

- **WHEN** the same run uses reserve 20
- **THEN** B opens, leaving cash exactly 200

#### Scenario: Failure — reserve 0 changes nothing

- **WHEN** any fixture runs with reserve 0
- **THEN** every result field other than the recorded options equals the same run with no reserve

### Requirement: Protection options are selectable and off by default

The CLI SHALL accept `--trend <measure>[,<measure>...]`, `--protect <item>[,<item>...]` and `--reserve <pct>[,<pct>...]` (`0 ≤ pct < 100`). Each `--protect` item is `none` or a `+`-joined combination of `rank`, `no-rungs` and `gated-rungs`; `none` SHALL NOT be combined with another protection. Each item and each value is one run. `--trend` and `--protect` SHALL be given together. Runs SHALL be the cross product of the trend, protect and reserve lists, multiplied with entry, exit and sizing.

`runPortfolio` SHALL accept `trendMode` (null or a measure), `protect` (list of names, empty for none) and `reservePct`, defaulting to null, empty and 0. With `trendMode` set and `protect` empty, a run SHALL behave exactly as unprotected, apart from the recorded `trendMode`. Every result SHALL record `trendMode` (null when off), `protect` (empty list when off) and `reservePct`. Accounting SHALL hold under every option: end equity equals capital plus realized net plus open unrealized.

The text table SHALL add a last column `Protect`, one cell per run, formatted `<measure or -> <protections joined by + or none> r<reservePct>` (for example `sma200 none r0`). The column SHALL appear only when some run has `trendMode` set, a non-empty `protect`, or a non-zero `reservePct`. Otherwise the text table SHALL have only the existing columns.

#### Scenario: Options are off by default

- **WHEN** `runPortfolio` runs without the new options, and again with `trendMode` null, `protect` empty and `reservePct` 0
- **THEN** the two results are deep-equal
- **WHEN** the CLI runs with no new flag
- **THEN** its text table has only the existing columns

#### Scenario: Protection none shares the baseline table

- **WHEN** the CLI runs with `--trend sma200 --protect none,rank+gated-rungs --sizing pct:8/13/21@8/5/3 --start 2025-12-03`
- **THEN** it prints two rows, the first with `Protect` cell `sma200 none r0` and the same figures as the run without options

#### Scenario: Options are recorded and multiplied out

- **WHEN** the CLI runs with `--trend sma200,mom126 --protect rank,no-rungs --reserve 0,20 --sizing pct:8/13/21@8/5/3 --json`
- **THEN** it prints eight results (two measures × two protections × two reserves), each recording its own `trendMode`, `protect` and `reservePct`

#### Scenario: Failure — invalid options are refused

- **WHEN** the CLI gets `--trend sma100`, `--protect stop`, `--protect ""`, `--protect none+rank`, `--protect rank` without `--trend`, `--trend sma200` without `--protect`, `--reserve -1`, `--reserve 100`, or `--reserve abc`
- **THEN** `parseArgs` throws an error naming the option, before the database is read, and the CLI exits non-zero
- **WHEN** `runPortfolio` gets an unknown `trendMode` or protection, a reserve outside `[0, 100)`, or a non-empty `protect` with `trendMode` null
- **THEN** it throws

#### Scenario: Failure — accounting under combined options

- **WHEN** a multi-instrument fixture with closes, rung adds and blocked entries runs with `rank`, `no-rungs`, `gated-rungs` and reserve 20
- **THEN** cash never goes below 0, and end equity equals capital plus realized net plus open unrealized
