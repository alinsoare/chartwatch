## MODIFIED Requirements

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

## ADDED Requirements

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
