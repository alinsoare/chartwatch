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

With `rank` on, the R1 entries of one day SHALL be funded in this order: known trend OK by strength descending, then unknown, then known not OK by strength descending. Ties SHALL go alphabetically by symbol. With `rank` off, no `seed` and no `priority`, the order SHALL be alphabetical. With `rank` off and a `seed` set, the order SHALL be the seeded shuffle defined in "Seeded random same-day funding". With `priority` `"classifier"`, the order SHALL be the one defined in "Funding priority by classifier value (`priority`)". Ranking SHALL only reorder funding and never drop a signal. Inputs are assumed to hold at most one D1 bar per instrument per day. Under `rank`, a `seed` or a `priority`, an instrument is offered at most once per day, so a second same-day bar is skipped even when the first one's funding is blocked.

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

Every result SHALL record `maxOpen`, `seed`, `escalationStepPct`, `tpCapPts` and `triggersPct`, null when unset. With none of them set, every other result field SHALL equal the value a run without the options gives. The text table SHALL add a last column `Tuning` only when some run sets one of them or sets `minHistory`, `entryFill`, `priority`, `ladder` or `swingExit`. Each cell SHALL be the space-joined tokens of that run's set options, in this order: `max<N>`, `seed<N>`, `esc<x>`, `cap+<x>`, `trg<t2>/<t3>...`, `rc-<mode>`, `tpfix-R<N>`, `min<N>`, `fill-next`, `prio-cls`, `scaled`, `ll-exit`. A run with none set SHALL show `-`. When both appear, `Protect` SHALL come before `Tuning`.

#### Scenario: Tuning options multiply out and are recorded

- **WHEN** the CLI runs with `--max-open 10,none --seed 1,2 --tp-cap 3 --sizing pct:4/6.5/10.5@5/3/2 --json`
- **THEN** it prints four results, each recording its own `maxOpen` (10 or null) and `seed`, with `tpCapPts` 3 and `escalationStepPct` and `triggersPct` null

#### Scenario: Tuning column

- **WHEN** `renderTable` gets one run with no tuning option and one with `maxOpen` 20, `seed` 7 and `triggersPct` [−20, −35]
- **THEN** the header ends with `Tuning`, the first row's cell is `-`, and the second's is `max20 seed7 trg-20/-35`
- **WHEN** no run sets a tuning option
- **THEN** there is no `Tuning` column

#### Scenario: Old and new tokens share one cell

- **WHEN** `renderTable` gets a run with `maxOpen` 20, `priority` `"classifier"` and `swingExit` `"lower-low"`, and a run with only `priority` `"classifier"`
- **THEN** the header ends with `Tuning`, the first cell is `max20 prio-cls ll-exit`, and the second is `prio-cls`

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

### Requirement: Runs without the new options are unchanged

With none of `minHistory`, `entryFill`, `priority`, `ladder` and `swingExit` set and no swing entry mode, `runPortfolio` and the CLI SHALL behave as before this change, apart from the two corrections "Rungs are counted by exact invested amount" and "Open ladders are valued at the last close". Before those corrections are applied, the CLI's text output and its `--json` output SHALL be byte-identical to the output before this change. No result SHALL carry the keys `minHistory`, `entryFill`, `priority`, `ladder`, `swingExit`, `rungReach` or `stuckAtEnd`. For such runs, the series `loadSeries` returns SHALL carry no swing readings. Giving an option its off value (`none`, or `null` in `runPortfolio`) SHALL equal omitting it.

#### Scenario: Default CLI output is byte-identical

- **WHEN** `node tools/ladder_portfolio_backtest.mjs --db <copy of data/market.db> --sizing pct:4/6.5/10.5@5/3/2,pct:8/13/21@8/5/3 --start 2025-12-03 --end 2026-12-03 --entry score,macd-limit --exit tp --max-open 20,none` is run before and after the change, once as text and once with `--json`
- **THEN** with the tool as it stands before the two corrections, `cmp` finds both outputs identical

#### Scenario: Failure — off values equal omitted options

- **WHEN** every existing `runPortfolio` fixture runs with the five options `null`, and again with them omitted
- **THEN** the results are deep-equal and none has a new key
- **WHEN** the CLI fixture runs with `--min-history none --entry-fill none --priority none --ladder none --swing-exit none`
- **THEN** its stdout equals the run without those flags

### Requirement: Rungs are counted by exact invested amount

The tool buys fractional volumes, so every rung is bought for exactly its configured amount. A ladder's active rung SHALL be the deepest rung whose cumulative amount the ladder's invested amount equals or exceeds, within floating-point noise. The report projection's whole-share rule (a rung counts as reached when its shortfall is below one share's price) SHALL NOT apply in the tool. Every use of the active rung SHALL follow this count: the TP level and exit price, the next rung to buy, `rung` in closed and open-at-end ladders, `rungAtClose`, `rungReach` and `stuckAtEnd`. Nothing under `web/` SHALL be edited for it.

#### Scenario: A high-priced instrument holding only R1 stays on R1

- **WHEN** under the static rules a ladder holds only R1 on an instrument whose price exceeds the R2 amount, and the price then rises to R1's exit price
- **THEN** the ladder closes with `rung` 1 at R1's net TP, not at a deeper rung's
- **WHEN** instead a bar's low reaches the R2 trigger
- **THEN** R2 is bought for its configured amount and the active rung is 2

#### Scenario: Results do not depend on the price unit

- **WHEN** a fixture that buys R1, R2 and R3 and closes ladders is run once as is and once with every bar price multiplied by 1024
- **THEN** both runs close the same ladders on the same days with the same `rung`, `net` and `invested`, and report the same `rungAtClose`, end equity and open-at-end rungs

#### Scenario: Failure — a shortfall of one cent short of a share is still a shortfall

- **WHEN** a ladder's invested amount is short of R2's cumulative amount by less than the current price
- **THEN** its active rung is 1

### Requirement: Open ladders are valued at the last close

At the end of a run, every open ladder SHALL be valued at its instrument's last close in `openAtEnd`, `unrealized`, end equity and `stuckAtEnd`, including a ladder whose R1 or latest rung was bought on its last bar.

#### Scenario: A ladder filled on the last bar

- **WHEN** a ladder's R1 fills on the last bar at 100 and that bar closes at 90
- **THEN** its `unrealized` is −10% of its invested amount and end equity equals cash plus the open volumes at the last close

#### Scenario: Failure — a rung bought on the last bar

- **WHEN** a ladder opened earlier buys R2 on the last bar at 80 and that bar closes at 85
- **THEN** all of its volume is valued at 85

### Requirement: Instrument eligibility (`minHistory`)

`runPortfolio` SHALL accept `minHistory`: null (the default, no rule) or an integer ≥ 1. With a value N, an R1 entry signal whose decision bar has index `d` in the instrument's cleaned D1 bars SHALL count only when `d + 1 ≥ N`. An ineligible signal SHALL NOT be offered for funding and SHALL NOT count as a blocked entry. Rung adds and exits SHALL NOT be affected.

#### Scenario: Signals before the Nth bar are ignored

- **WHEN** an instrument has score signals on bars 2 and 3 and `minHistory` is 4
- **THEN** no ladder opens on bar 2, a ladder opens on bar 3, and blocked entries stay 0

#### Scenario: Failure — invalid and boundary values

- **WHEN** `runPortfolio` gets `minHistory` 0, −1, 1.5 or `"420"`, or `parseArgs` gets `--min-history 0` or `--min-history x`
- **THEN** it throws, naming the option in the CLI case
- **WHEN** a fixture runs with `minHistory` 1 and again with null
- **THEN** every result field other than `minHistory`, `rungReach` and `stuckAtEnd` is deep-equal

### Requirement: Swing readings use only confirmed pivots known at the bar

The tool SHALL export `swingReadings(bars, pointSize, scales)`. `scales` is optional: for a series whose bars were back-adjusted for splits, `scales[i]` is the product of the split factors applied after bar `i`, and reading `i` SHALL use `pointSize × scales[i]`, because the confirmation distance is a fixed price amount and a back-adjusted bar is priced in a later scale. For each bar `i` it SHALL call `computeSwingStructure` on bars `max(0, i − 419)..i` with `pivotBars` 3 and `confirmPoints` 50, keep only the `pivots` entries with `isConfirmed` true, and ignore `pending`. It SHALL record for bar `i`: the last confirmed high pivot (time, high) and the confirmed high pivot before it, the last confirmed low pivot before that high and the confirmed low pivot before that low, and the time of the latest confirmed lower low. A confirmed low pivot is a lower low when its low is strictly below the low of the confirmed low pivot before it. A reading with no such pivot SHALL hold null in that place. Pivots SHALL be identified by their bar time. A reading SHALL use no bar after `i`; because the indicator treats the newest bar of its input as still forming, a pivot is first read on the bar after its `confirmationBarIndex` as reported on the bars up to that bar.

#### Scenario: A reading never uses later bars

- **WHEN** `swingReadings` runs on a 700-bar random walk, and again on its first `k + 1` bars, for every `k`
- **THEN** reading `k` is deep-equal in both runs

#### Scenario: A pivot is read only once confirmed

- **WHEN** a synthetic series of at most 420 bars has a high pivot, and `c` is the `confirmationBarIndex` that `computeSwingStructure` reports on the shortest prefix `0..j` of the series that confirms it (so `j = c + 1`)
- **THEN** no reading before bar `c + 1` contains it, and reading `c + 1` does

#### Scenario: Readings before a split do not depend on the split

- **WHEN** a series loaded through `loadSeries` has a split, and the same series is loaded cut before the split
- **THEN** the readings and swing trigger days before the split are equal in both, with prices compared in one scale

#### Scenario: Failure — short history, base pivots and the window edge

- **WHEN** fewer than 10 bars are available up to `i`
- **THEN** reading `i` is all null
- **WHEN** the structure's two base pivots have `isConfirmed` false
- **THEN** no reading contains them
- **WHEN** a pivot's bar is more than 419 bars before `i`
- **THEN** reading `i` does not contain it

### Requirement: Swing trigger entry modes (`swing-hh`, `swing-hh-hl`)

`parseEntry` SHALL accept `swing-hh` (T1) and `swing-hh-hl` (T2). On bar `i`, let H be the reading's last confirmed high, H′ the confirmed high before it, L the last confirmed low before H and L′ the confirmed low before L. T1 SHALL fire on bar `i` when H.high > H′.high, L exists, `close(i) < (L.low + H.high) / 2`, T1 has not fired for H before, and H is not cancelled. T2 SHALL fire under the same rule with also L.low > L′.low, tracked separately from T1. H SHALL be cancelled from the first bar whose reading has a lower low with a time after H's, and stay cancelled even if a later reading drops that low. A trigger SHALL record the rise (L.low, H.high). It MAY fire on the first bar whose reading contains H. The decision bar is `i`, and R1 SHALL fill at the next open ("Next-open R1 fill"). A fired trigger that cannot be used is dropped: when the instrument has an open ladder at the end of bar `i`, after that bar's closes, it is not counted, and when cash or the open-ladder cap blocks it, it counts as one blocked entry.

#### Scenario: T1 fires once below the midpoint of a higher-high rise

- **WHEN** injected readings show H.high 120 above H′.high 110 with L.low 100, and closes 112, 109, 108 on bars 5, 6 and 7
- **THEN** T1 fires on bar 6 only, with rise (100, 120)

#### Scenario: T2 needs a higher low

- **WHEN** the same readings have L′.low 95
- **THEN** T2 fires on bar 6
- **WHEN** L′.low is 100 or 104
- **THEN** T2 never fires, and T1 still fires on bar 6

#### Scenario: Failure — no higher high, the midpoint itself, missing pivots and cancellation

- **WHEN** H.high is 110 and H′.high is 110, or H′ or L is null
- **THEN** neither trigger fires
- **WHEN** the close equals the midpoint exactly
- **THEN** no trigger fires on that bar
- **WHEN** a reading on bar 5 has a lower low after H, and later readings do not
- **THEN** neither trigger fires on bar 5 or later for H, and a later higher high H₂ can fire

#### Scenario: Failure — a used-up trigger does not wait

- **WHEN** T1 fires on bar 6 while the instrument already has an open ladder
- **THEN** no ladder opens for that trigger, blocked entries stay 0, and the trigger does not fire again for H
- **WHEN** the instrument's ladder closes by TP on bar 6 and T1 fires on bar 6
- **THEN** a ladder opens at bar 7's open

### Requirement: Next-open R1 fill (`entryFill`)

`runPortfolio` SHALL accept `entryFill`: null (each mode's own fill) or `"next-open"`. The swing modes SHALL always fill at the next open. With `"next-open"`, a close-filled mode (`score`, `score:N`, `score+candle:N`, `macd`, `candle`, `confirm`) SHALL fill a signal on decision bar `d` at the open of the instrument's bar `d + 1`, on that bar's day, in the entries step after that day's closes and adds. The ladder SHALL be evaluated for TP and rungs from the following bar, as `monthly` entries are. "The instrument has an open ladder" SHALL be judged at the end of decision bar `d`, after that bar's closes: a ladder that closed by TP on `d` does not block a signal on `d`, and a ladder still open after `d` does. A signal SHALL fill only when bar `d`'s day is on or after `start` and bar `d + 1` exists. `"next-open"` with `monthly` or `macd-limit` SHALL be refused. The decision bar for `rank`, `no-rungs`, `priority` and `minHistory` SHALL be `d`.

#### Scenario: Score signal fills at the next open

- **WHEN** capital 1000 with `pct:50/50` sees A's score signal on bar 3 (close 100) and bar 4 opens at 97
- **THEN** with `entryFill` `"next-open"`, the ladder opens on bar 4's day at 97
- **THEN** with `entryFill` null, it opens on bar 3's day at 100

#### Scenario: Failure — last bar, before the start, taken instrument and refused modes

- **WHEN** the signal is on the instrument's last bar, or on a bar before `start`
- **THEN** no ladder opens and blocked entries stay 0
- **WHEN** the instrument's ladder is still open after bar 3's closes and closes on bar 4
- **THEN** no ladder opens on bar 4
- **WHEN** the instrument's ladder closes by TP on bar 3 and a score signal fires on bar 3
- **THEN** a ladder opens at bar 4's open, with `entryFill` `"next-open"` and with a swing mode alike
- **WHEN** `entryFill` is `"next-open"` with entry `monthly` or `macd-limit`, or any value other than null and `"next-open"`
- **THEN** `runPortfolio` throws

### Requirement: Classifier value computed from database closes

`tools/classifier.mjs` SHALL export `classifierMeasures(closes)` and `classifierRaw(closes)`. They SHALL compute the five measures of `tools/classify_instrument.py` with its constants and bands: `ret_6m`, `ret_1y`, `ret_3y_per_year`, `from_1y_high` and `trend`, each present under the same history condition as in `measures()`. The raw value SHALL be the sum of weight × points over the five measures divided by 16 (twice the total weight 8), where a missing measure scores 0 points and keeps its weight. A measure whose closes are not all positive finite numbers SHALL count as missing. `tests/fixtures/classifier/measures.json` SHALL be generated by `tools/generate_classifier_fixtures.py` from the Python functions, and `tests/test_classifier_fixture.py` SHALL regenerate it and compare.

#### Scenario: JS matches Python on every history boundary

- **WHEN** the fixture holds seeded random-walk closes of lengths 126, 127, 220, 221, 252, 253, 756, 757 and 900
- **THEN** every JS measure equals the Python measure within 1e-12 relative, every band point is equal, and the JS raw equals the Python points divided by 16 within 1e-12
- **THEN** for the 757- and 900-close series, which have all five measures, the JS raw equals Python's `classify().raw`

#### Scenario: Failure — short, empty and bad closes

- **WHEN** closes are empty or 126 long
- **THEN** `classifierRaw` returns 0 and `classifierMeasures` returns no measure
- **WHEN** a close inside a measure's lookback is 0, negative or NaN
- **THEN** that measure is missing and scores 0 points

### Requirement: Funding priority by classifier value (`priority`)

`runPortfolio` SHALL accept `priority`: null (the default) or `"classifier"`. With `"classifier"`, the day's R1 candidates SHALL be collected at most once per instrument and funded in descending order of `classifierRaw` on the instrument's cleaned closes `0..d`, where `d` is the candidate's decision bar. Ties SHALL go alphabetically by symbol. A series MAY carry a precomputed `classifier` array that replaces the computation. `priority` together with `rank` or a `seed` SHALL be refused. The value SHALL never use a close after `d`.

#### Scenario: Highest raw value is funded first

- **WHEN** capital 1000 with `pct:40/40` sees A (raw −0.2), B (raw 0.1) and C (raw 0.5) enter on the same day
- **THEN** with `priority` `"classifier"`, C and B open and A is one blocked entry

#### Scenario: Failure — ties, combinations and later closes

- **WHEN** D and E both have raw 0.25 and cash covers one entry
- **THEN** D opens
- **WHEN** `priority` is combined with `protect` containing `rank` or with a `seed`, or is any other value than null and `"classifier"`
- **THEN** `runPortfolio` throws, and `parseArgs` throws naming `--priority` for the CLI form
- **WHEN** the closes after `d` are changed
- **THEN** the funding order on the day of `d + 1` is unchanged

### Requirement: Scaled ladder from the swing rise (`ladder`)

`runPortfolio` SHALL accept `ladder`: null (the default) or `"scaled"`. It SHALL be refused unless the entry is a swing mode and the sizing is `pct` with exactly three rungs and no `@` net TPs, and refused together with `triggersPct` or `rungConfirm`. With the trigger's rise (L, H) and `r = H / L − 1`, R1 SHALL fill as the entry mode defines. R2 SHALL be a resting buy limit at L. R3 SHALL be a resting buy limit at `L − (H − L) / 2`, and when that is not positive, R3 SHALL never buy. Each limit SHALL fill when a bar's low reaches it, at `min(open, limit)`, with no re-anchoring. The rung net TPs SHALL be `50r`, `30r` and `20r` percent for one, two and three rungs filled, taken on the blended average through `computeLadders`, with the tax gross-up and escalation unchanged. Rung euros SHALL be frozen at ladder open from the sizing basis.

#### Scenario: Levels and TP from a 20% rise

- **WHEN** a T1 trigger has rise (100, 120) and the next bar opens at 108
- **THEN** R1 buys at 108, R2 rests at 100, R3 rests at 90, net TPs are 10 / 6 / 4%, and R1's exit price is 108 × (1 + 0.10 / 0.9) = 120
- **WHEN** a later bar opens at 101 with low 99
- **THEN** R2 buys at 100. A bar opening at 88 with low 85 then buys R3 at 88

#### Scenario: Failure — a gap under the low and an R3 at or below zero

- **WHEN** the next bar after the trigger opens at 98, below L = 100
- **THEN** R1 buys at 98 and R2 buys on the first later bar whose low reaches 100, at `min(open, 100)`
- **WHEN** the rise is (10, 30)
- **THEN** R3's level is 0 and R3 never buys
- **WHEN** `ladder` `"scaled"` is given with entry `score`, sizing `static`, `pct:50/50`, `pct:8/13/21@8/5/3`, or `triggersPct`
- **THEN** `runPortfolio` throws

### Requirement: Lower-low exit (`swingExit`)

`runPortfolio` SHALL accept `swingExit`: null (the default) or `"lower-low"`, with any entry mode. A ladder SHALL store the latest-lower-low time of its decision bar's reading (null when none). On any bar `j` from its R1 fill bar on, when the reading's latest-lower-low time is later than the stored one, the whole ladder SHALL be sold at the open of the instrument's bar `j + 1`, before that bar's TP and rung checks, with reason `lower-low`. When bar `j` already closes the ladder through its TP, that sale stands. The sale SHALL be booked through `computeLadders` at that price: a gain after the tax rate, a loss in full. Realized net, and so the sizing basis of later ladders, SHALL include the loss. When bar `j` is the instrument's last bar, the ladder SHALL stay open.

#### Scenario: A newer lower low sells at the next open and lowers the basis

- **WHEN** capital 1000 with `pct:50/50` opens A at 100, a reading on bar 6 shows a newer lower low, and bar 7 opens at 80
- **THEN** A sells on bar 7 at 80 for a net of −100 (no tax offset), `exitReasons["lower-low"]` is 1, and a ladder opened later is sized from basis 900, so its R1 is 450

#### Scenario: Failure — an old lower low, an equal low and the last bar

- **WHEN** the decision bar's reading already shows the lower low that later readings show
- **THEN** no lower-low sale happens
- **WHEN** a new low pivot's low equals the previous low
- **THEN** it is not a lower low and nothing sells
- **WHEN** the newer lower low first appears on the instrument's last bar
- **THEN** the ladder stays open at the end

### Requirement: New options are selectable, recorded and reported

The CLI SHALL accept `--entry swing-hh`, `--entry swing-hh-hl`, `--min-history <none|N>[,...]`, `--entry-fill <none|next-open>[,...]`, `--priority <none|classifier>[,...]`, `--ladder <none|scaled>[,...]` and `--swing-exit <none|lower-low>[,...]`, every comma item one run, multiplied with the other option lists. A list whose product contains a refused combination SHALL be refused as a whole; because the default `--sizing` list includes `static`, `--ladder scaled` needs an explicit `--sizing`. A bad value or refused combination SHALL make `parseArgs` throw an error naming the option, before the database opens. `loadSeries` SHALL compute swing readings only for runs that use a swing mode or `swingExit`. A result SHALL record `minHistory`, `entryFill`, `priority`, `ladder` and `swingExit` only when set. When any of them is set or the entry is a swing mode, the result SHALL also hold:

- `rungReach`: `{ STOCK, ETF, OTHER }`, each `{ ladders, reachedR2 }`, over every ladder of the run, closed or open at the end, with `reachedR2` counting those whose active rung reached 2 or deeper. The class SHALL come from the catalog's `asset_class` (`STOCK`, `ETF`, all else and unknown symbols `OTHER`).
- `stuckAtEnd`: `{ count, invested }` over the ladders open at the end whose active rung's exit price is more than 50% above the last close.

#### Scenario: Swing runs multiply out and report

- **WHEN** the CLI runs against a temporary SQLite file with `--entry swing-hh,swing-hh-hl --swing-exit none,lower-low --priority classifier --min-history 420 --json`
- **THEN** it exits 0 with four results, each recording its own entry and `swingExit`, `priority` and `minHistory`, and in each the `rungReach` ladder counts sum to `closedCount + openAtEndCount`

#### Scenario: Failure — refused values and accounting

- **WHEN** `parseArgs` gets `--entry swing`, `--entry-fill open`, `--priority score`, `--ladder steep`, `--swing-exit ll`, `--ladder scaled --entry score`, or `--priority classifier --seed 1`, with a `--db` path that does not exist
- **THEN** it throws naming the option, and the database is never opened
- **WHEN** a multi-instrument fixture with fills, rung adds, blocked entries and lower-low sales runs with every new option
- **THEN** cash never goes below 0, and end equity equals capital plus realized net plus open unrealized
