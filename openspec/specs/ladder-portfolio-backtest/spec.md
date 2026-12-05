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

With `rank` on, the R1 entries of one day SHALL be funded in this order: known trend OK by strength descending, then unknown, then known not OK by strength descending. Ties SHALL go alphabetically by symbol. With `rank` off and no `seed`, the order SHALL be alphabetical. With `rank` off and a `seed` set, the order SHALL be the seeded shuffle defined in "Seeded random same-day funding". Ranking SHALL only reorder funding and never drop a signal. Inputs are assumed to hold at most one D1 bar per instrument per day. Under `rank` or a `seed`, an instrument is offered at most once per day, so a second same-day bar is skipped even when the first one's funding is blocked.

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

The CLI SHALL accept `--trend <measure>[,<measure>...]`, `--protect <item>[,<item>...]` and `--reserve <pct>[,<pct>...]` (`0 ≤ pct < 100`). Each `--protect` item is `none` or a `+`-joined combination of `rank`, `no-rungs` and `gated-rungs`. `none` SHALL NOT be combined with another protection. Each item and each value is one run. `--trend` and `--protect` SHALL be given together. Runs SHALL be the cross product of the trend, protect and reserve lists, multiplied with entry, exit, sizing and the tuning option lists ("Tuning options are selectable, recorded and off by default").

`runPortfolio` SHALL accept `trendMode` (null or a measure), `protect` (list of names, empty for none) and `reservePct`, defaulting to null, empty and 0. With `trendMode` set and `protect` empty, a run SHALL behave exactly as unprotected, apart from the recorded `trendMode`. Every result SHALL record `trendMode` (null when off), `protect` (empty list when off) and `reservePct`. Accounting SHALL hold under every option: end equity equals capital plus realized net plus open unrealized.

The text table SHALL add a column `Protect` after the existing columns, one cell per run, formatted `<measure or -> <protections joined by + or none> r<reservePct>` (for example `sma200 none r0`). The column SHALL appear only when some run has `trendMode` set, a non-empty `protect`, or a non-zero `reservePct`. Otherwise the text table SHALL have no `Protect` column.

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

### Requirement: Open-ladder cap (`maxOpen`)

`runPortfolio` SHALL accept `maxOpen`: null (no cap, the default) or a positive integer. With a cap of N, an R1 entry SHALL NOT be funded while N ladders are open, and it SHALL count as one blocked entry. The count is taken when the entry is offered. It includes ladders opened earlier that day and excludes ladders closed earlier that day, because closes run before entries. Rung adds SHALL NOT be affected by the cap.

#### Scenario: Entries beyond the cap are blocked

- **WHEN** capital 1000 with `pct:20/20` and `maxOpen` 2 sees A, B and C enter on the same day with no `seed`
- **THEN** A and B open, C does not, and blocked entries is 1

#### Scenario: A same-day close frees a slot

- **WHEN** A and B are open with `maxOpen` 2, A's bar reaches its TP on day 1, and D enters on day 1
- **THEN** A closes and D opens on day 1

#### Scenario: Failure — invalid caps are refused

- **WHEN** `runPortfolio` gets `maxOpen` 0, −1, 1.5 or `"20"`
- **THEN** it throws

#### Scenario: Failure — a cap that never binds changes nothing

- **WHEN** a fixture with three instruments runs with `maxOpen` 3 and again with `maxOpen` null
- **THEN** every result field other than `maxOpen` is deep-equal

### Requirement: Seeded random same-day funding (`seed`)

`runPortfolio` SHALL accept `seed`: null (the default) or an integer in `[0, 2^32)`. With a seed and `rank` off, each run SHALL create one mulberry32 generator from the seed at run start, whose first three outputs for seed 1 are 0.6270739405881613, 0.002735721180215478 and 0.5274470399599522. On each day it SHALL take the day's R1 candidates in alphabetical order, at most one per instrument. With two or more candidates, it SHALL shuffle them with Fisher–Yates: for `k` from `n − 1` down to 1, draw `u` and swap positions `k` and `floor(u × (k + 1))`. It SHALL then fund them in the shuffled order. A day with fewer than two candidates SHALL draw nothing. The shuffle SHALL use only the day's candidate list, never later bars. A `seed` together with `rank` SHALL be refused.

#### Scenario: Seed 1 funds C and A

- **WHEN** capital 1000 with `pct:40/40` and `seed` 1 sees A, B and C enter on the same day
- **THEN** the funding order is C, A, B: C and A open and B is one blocked entry

#### Scenario: Same seed, same run

- **WHEN** a fixture with several multi-candidate days runs twice with `seed` 7
- **THEN** the two results are deep-equal
- **WHEN** the same fixture, with cash for one of three same-day candidates, runs with seeds 1 to 20
- **THEN** at least two different symbols open across those runs

#### Scenario: Failure — single-candidate days draw nothing

- **WHEN** a fixture where no day has more than one candidate runs with `seed` 5 and again with no seed
- **THEN** every result field other than `seed` is deep-equal

#### Scenario: Failure — invalid seeds and rank are refused

- **WHEN** `runPortfolio` gets `seed` −1, 1.5, 2^32 or `"1"`, or a seed together with `protect` containing `rank`
- **THEN** it throws

#### Scenario: Failure — duplicate same-day bars fund once under a seed

- **WHEN** A has two bars on one day, both signalling, and the run has `seed` 1
- **THEN** A is funded once and end equity equals capital plus realized net plus open unrealized

### Requirement: Escalation step override (`escalationStepPct`)

`runPortfolio` SHALL accept `escalationStepPct`: null (the default, meaning the production setting of 1) or a finite number ≥ 0. When set, it SHALL replace the escalation step in every ladder's settings for that run. 0 SHALL mean no escalation. Escalation SHALL still be computed by `computeLadders`.

#### Scenario: Step changes the exit limit after 200 days

- **WHEN** capital 1000 with `pct:50/50@5/3` opens A at 100 on day 0, closes stay at 100, and day 200 has high 107 (seven started 30-day periods)
- **THEN** with no override, the limit is 107.78 (net 7%) and A does not sell
- **THEN** with step 0 or 0.5, the limit is 105.56 (net 5%) and A sells on day 200 at 105.56

#### Scenario: Failure — invalid steps are refused, the default step changes nothing

- **WHEN** `runPortfolio` gets `escalationStepPct` −1, NaN, Infinity or `"1"`
- **THEN** it throws
- **WHEN** a fixture runs with `escalationStepPct` 1 and again with null
- **THEN** every result field other than `escalationStepPct` is deep-equal

### Requirement: Escalated net TP cap (`tpCapPts`)

`runPortfolio` SHALL accept `tpCapPts`: null (no cap, the default) or a finite number ≥ 0. With a cap of C, each rung's effective net TP SHALL be `min(escalated net TP, base net TP + C)`. The escalated net TP is the one `computeLadders` gives for the ladder's age, and the base net TP is the rung's configured net TP for the run. The capped value SHALL set the exit limit and every exit mode's formula TP. Sale accounting SHALL stay with `computeLadders` at the fill price. `computeLadders` and `defaultSettings` SHALL NOT change.

#### Scenario: Cap lowers the escalated limit

- **WHEN** the 200-day fixture from the escalation requirement runs with the production step
- **THEN** with `tpCapPts` 1, the limit is 106.67 (net 6%) and A sells on day 200 at 106.67
- **THEN** with `tpCapPts` 0, the limit is 105.56 and A sells on day 200
- **THEN** with `tpCapPts` 3, the limit stays 107.78 (7 ≤ 5 + 3) and A does not sell

#### Scenario: Failure — invalid caps are refused, a non-binding cap changes nothing

- **WHEN** `runPortfolio` gets `tpCapPts` −1, NaN or `"3"`
- **THEN** it throws
- **WHEN** a fixture runs with `tpCapPts` 1000, and again with null
- **THEN** every result field other than `tpCapPts` is deep-equal

### Requirement: Rung trigger override (`triggersPct`)

`runPortfolio` SHALL accept `triggersPct`: null (the default, meaning the production triggers sliced to the rung count) or a list of R2..Rn trigger percentages. The list's length SHALL equal the sizing's rung count minus one. Each value SHALL satisfy `−100 < t < 0`, and the list SHALL be strictly decreasing. When set, it SHALL replace the triggers in every ladder's settings. Re-anchoring and effective triggers SHALL still come from `computeLadders`.

#### Scenario: A shallower R2 trigger fills

- **WHEN** capital 1000 with `pct:50/50` opens A at 100 on bar 0, and bar 1 has open 90 and low 79
- **THEN** with `triggersPct` [−20], R2 is bought on bar 1 at 80
- **THEN** with no override, no R2 is bought (79 is above the 76.4 trigger)

#### Scenario: Failure — invalid trigger lists are refused

- **WHEN** `runPortfolio` gets `triggersPct` [−20, −35] with a 2-rung sizing, [−35, −20] or [−20, −20] with a 3-rung sizing, or [0], [−100] or [5] with a 2-rung sizing
- **THEN** it throws
- **WHEN** a 3-rung fixture runs with `triggersPct` [−23.6, −38.2], and again with null
- **THEN** every result field other than `triggersPct` is deep-equal

### Requirement: Symbol-list universe (`--symbols`)

The CLI SHALL accept `--symbols <path>`: a CSV file whose header row has a `symbol` column. Each later non-blank row's `symbol` cell, trimmed, SHALL be one requested instrument, with repeats collapsed and other columns ignored. Cells SHALL be parsed with the same quoting rules as the catalog CSV. The list SHALL replace `--universe`, and giving both SHALL be refused. Bars SHALL be read from `--db`, opened read-only, under the existing query and cleaning. A requested symbol with no D1 bars on or after `--start` SHALL be reported as missing, not dropped silently. A symbol outside the catalog SHALL use point size 0.01. The JSON output's `universe` SHALL be `file:<path as given>`, and the text header SHALL name the same label.

#### Scenario: A list file runs against an external database

- **WHEN** a temporary SQLite file holds D1 bars for `X.US` and `Y.DE`, and the list holds `X.US`, `Y.DE`, `Z.US` and `X.US` again, and the CLI runs with `--db <file> --symbols <list> --start <first bar day> --json`
- **THEN** it exits 0, `instruments` is 2, `missing` is `["Z.US"]`, and `universe` is `file:<list>`

#### Scenario: Failure — unusable lists are refused before the database is read

- **WHEN** `--symbols` names a missing file, a file without a `symbol` header column, a file with a header and no symbol rows, or is given together with `--universe`
- **THEN** the CLI exits non-zero with an error naming `--symbols`, and a `--db` path that does not exist is never opened

### Requirement: Tuning options are selectable, recorded and off by default

The CLI SHALL accept the following options. In each, every comma item is one run:

- `--max-open <n|none>[,...]`
- `--seed <n>[,...]`
- `--esc-step <x>[,...]`
- `--tp-cap <x|none>[,...]`
- `--triggers <t2/t3...>[,...]`

Values SHALL be validated as in the matching `runPortfolio` requirement. A trigger list SHALL also be refused when its length does not fit some requested sizing. A bad value SHALL make `parseArgs` throw an error naming the option, before the database is read, and the CLI SHALL exit non-zero. `--seed` together with any `--protect` item containing `rank` SHALL be refused. No option SHALL be read from environment variables.

Every result SHALL record `maxOpen`, `seed`, `escalationStepPct`, `tpCapPts` and `triggersPct`, null when unset. With none of them set, every other result field SHALL equal the value a run without the options gives. The text table SHALL add a last column `Tuning` only when some run sets one of them. Each cell SHALL be the space-joined tokens of that run's set options, in this order: `max<N>`, `seed<N>`, `esc<x>`, `cap+<x>`, `trg<t2>/<t3>...`. A run with none set SHALL show `-`. When both appear, `Protect` SHALL come before `Tuning`.

#### Scenario: Tuning options multiply out and are recorded

- **WHEN** the CLI runs with `--max-open 10,none --seed 1,2 --tp-cap 3 --sizing pct:4/6.5/10.5@5/3/2 --json`
- **THEN** it prints four results, each recording its own `maxOpen` (10 or null) and `seed`, with `tpCapPts` 3 and `escalationStepPct` and `triggersPct` null

#### Scenario: Tuning column

- **WHEN** `renderTable` gets one run with no tuning option and one with `maxOpen` 20, `seed` 7 and `triggersPct` [−20, −35]
- **THEN** the header ends with `Tuning`, the first row's cell is `-`, and the second's is `max20 seed7 trg-20/-35`
- **WHEN** no run sets a tuning option
- **THEN** there is no `Tuning` column

#### Scenario: Failure — invalid tuning options are refused

- **WHEN** the CLI gets `--max-open 0`, `--max-open x`, `--seed -1`, `--seed 1.5`, `--esc-step -1`, `--tp-cap -2`, `--tp-cap abc`, `--triggers -20/-35` with `--sizing pct:50/50`, `--triggers -35/-20` with a 3-rung sizing, or `--seed 1 --trend sma200 --protect rank`
- **THEN** `parseArgs` throws an error naming the option, and the CLI exits non-zero

#### Scenario: Unset options change nothing

- **WHEN** `runPortfolio` runs with the five options null, and again with them omitted
- **THEN** the two results are deep-equal

#### Scenario: Failure — accounting under every tuning option

- **WHEN** a multi-instrument fixture with closes, rung adds and blocked entries runs with `maxOpen` 2, `seed` 3, `escalationStepPct` 0.5, `tpCapPts` 2 and `triggersPct` [−20]
- **THEN** cash never goes below 0, the open count never exceeds 2, and end equity equals capital plus realized net plus open unrealized

### Requirement: Score-confirmed rung buys (`--rung-confirm`)

`runPortfolio` SHALL accept `rungConfirm`, `null` (default) or `"score"`, and any other value SHALL throw. With `"score"`, an R2+ rung SHALL buy only on a bar whose entry signal (score ≥ 2) fires and whose close is at or below the rung's effective trigger, filled at that close, instead of resting as a limit filled at min(open, trigger). Every other rung rule (one rung per bar, TP before rungs, cash, trend protections) SHALL be unchanged. A bar that fails the confirmation SHALL NOT count as a blocked add. Every result SHALL record `rungConfirm`. The CLI SHALL accept `--rung-confirm <none|score>[,...]`, every comma item one run, and an unknown value SHALL make `parseArgs` throw an error naming the option. A run with it set SHALL add the token `rc-<mode>` last in its `Tuning` cell.

#### Scenario: A confirmed rung buys at the close

- **WHEN** capital 1000 with `pct:50/50` opens A at 100 on bar 0, and bar 1 has low 70, close 75 and the entry signal
- **THEN** with `rungConfirm` `"score"`, R2 is bought on bar 1 at 75

#### Scenario: Failure — an unconfirmed bar does not buy

- **WHEN** the same bar 1 has no entry signal, or has the signal and closes at 85, above the 76.4 trigger
- **THEN** with `rungConfirm` `"score"`, no R2 is bought and `blocked.adds` is 0
- **THEN** with `rungConfirm` null, R2 is bought at the trigger

### Requirement: Fixed net TP on deep rungs (`--fixed-tp-from`)

`runPortfolio` SHALL accept `fixedTpFromRung`, `null` (default) or an integer ≥ 1, and any other value SHALL throw. When set, every rung with number ≥ `fixedTpFromRung` SHALL exit at its configured net TP with no escalation, however long the ladder has been held. Shallower rungs SHALL keep escalation and any `tpCapPts` cap. On the fixed rungs the fixed value SHALL win over `tpCapPts`. Every result SHALL record `fixedTpFromRung`. The CLI SHALL accept `--fixed-tp-from <none|N>[,...]`, where every comma item is one run, and an unknown value SHALL make `parseArgs` throw an error naming the option. A run with it set SHALL add the token `tpfix-R<N>` last in its `Tuning` cell.

#### Scenario: A fixed rung ignores escalation

- **WHEN** capital 1000 with `pct:50/50@5/3` opens A at 100, holds it flat for 200 bars, and bar 200 has high 107
- **THEN** with `fixedTpFromRung` 1, the ladder sells at 100 × (1 + 5/0.9 %) ≈ 105.56
- **THEN** with `fixedTpFromRung` 2 or null, R1's escalated TP is above 107 and nothing sells

#### Scenario: Failure — invalid rung number

- **WHEN** `fixedTpFromRung` is 0, 1.5 or the string "2", or `--fixed-tp-from 0` is parsed
- **THEN** `runPortfolio` or `parseArgs` throws

### Requirement: Blue-chip symbol list

The repository SHALL hold `tools/universes/dow30-eurostoxx50.csv` with header `symbol,name,index`. It SHALL have exactly 30 rows with index `DJIA` and 50 with index `SX5E`, and the 80 symbols SHALL be unique. Each SHALL be the Yahoo symbol of the company's home listing: its primary exchange listing in its home country or, for a company listed in two countries, the listing in its legal domicile. When the legal domicile has no listing, the company's primary euro-area listing is used. US listings use the store's `.US` suffix, which the fetcher strips.

#### Scenario: List shape

- **WHEN** the file is parsed as CSV
- **THEN** it has 80 data rows, 30 `DJIA` and 50 `SX5E`, no repeated symbol, every `DJIA` symbol ends in `.US`, and no `SX5E` symbol ends in `.US`

#### Scenario: Legal domicile without a listing

- **WHEN** a constituent is registered in the Netherlands without an Amsterdam listing, as Ferrari, Argenx and Airbus are
- **THEN** its row uses the primary euro-area listing: `RACE.MI`, `ARGX.BR` and `AIR.PA`

#### Scenario: Failure — a constituent without enough history stays listed

- **WHEN** a constituent has no Yahoo D1 bars on or after 2023-12-01
- **THEN** it stays in the file and the harness reports it as missing
