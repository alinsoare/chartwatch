## ADDED Requirements

### Requirement: Classify a TP-reached ladder's exit status from the screener snapshot

For every ladder whose active rung's level is **TP reached** (`reached === true`, per the existing reached/pending classification on the effective, escalated net take-profit), the system SHALL attach an exit status derived from the screener snapshot the page already fetches — no additional fetch — using the same ticker resolution and the same staleness threshold as the screener confirmation:

- **stale** — the snapshot's `generated_utc` is older than the staleness threshold (18 hours shipped); takes precedence over every other outcome for a TP-reached ladder.
- **unconfirmed**, with a reason — the ticker does not resolve (`absent`, or a rejected suffix candidate), the resolved entry is missing (`no-data`), its `status` is not `screened` (`not-screened`, `insufficient-history`), or its `macdExit` is not a boolean (`no-exit-data`, e.g. a snapshot built before the field existed).
- **sell** — a fresh snapshot, a resolved screened entry, and `macdExit === true`: the **Sell signal**.
- **holding** — a fresh snapshot, a resolved screened entry, and `macdExit === false`: **Holding for exit**.

The exit status SHALL expose the snapshot's `generated_utc` and, when resolved, the matched screener key. A ladder that is not TP reached (pending, `reached` null, unsupported, or with no levels) SHALL carry no exit status (`null`), whatever its `macdExit`. The entry score (`score`, `marks`) SHALL NOT influence the exit status. Attaching the exit status SHALL NOT change the ladder's `reached`, `recommendation`, plan states, flags, `screener` or `recommendedBadge`.

#### Scenario: TP reached with an exit event is a Sell signal

- **WHEN** a ladder's active level has `reached: true` and a fresh snapshot resolves its ticker to a screened entry with `macdExit: true` and `score: 0`
- **THEN** its exit status is `sell`, with the matched screener key and `generated_utc` exposed

#### Scenario: TP reached without an exit event is Holding for exit

- **WHEN** the same ladder's resolved entry carries `macdExit: false`
- **THEN** its exit status is `holding`

#### Scenario: Exit event without TP reached adds nothing

- **WHEN** a ladder's active level has `reached: false` and its resolved entry carries `macdExit: true`
- **THEN** its exit status is `null`, and its `screener`, `recommendation` and `recommendedBadge` equal what they were before this change

#### Scenario: Failure — a stale snapshot never yields a Sell signal

- **WHEN** a TP-reached ladder's resolved entry carries `macdExit: true` but the snapshot's `generated_utc` is 19 hours old
- **THEN** its exit status is `stale`, not `sell`

#### Scenario: Failure — unresolved or exit-less entries are unconfirmed

- **WHEN** a TP-reached ladder's ticker is absent from the snapshot, or resolves to an entry with `status: "insufficient-history"`, or to a screened entry with no `macdExit` field
- **THEN** its exit status is `unconfirmed` with reason `absent`, `insufficient-history` or `no-exit-data` respectively, and never `sell`

### Requirement: Backtest the ladder with an optional MACD exit confirmation

The backtest harness `tools/ladder_backtest.mjs` SHALL accept an optional seventh positional argument `exitMode`, after `startDate`: `tp` (the default when omitted) or `tp-macd`. Under `tp` it SHALL close a ladder exactly as it does today, on the first day the active rung is TP reached. Under `tp-macd` it SHALL close a ladder only on a day where the active rung is TP reached **and** the MACD exit event fires in the score computed from the bars up to and including that day (the same as-of scoring the entry gate uses); a TP-reached day without the event SHALL keep the ladder open, and rung adds, the forced close at end and every other rule SHALL be unchanged. An as-of score that is not screened SHALL count as no exit event.

The JSON output SHALL carry `exitMode` naming the mode that ran. Apart from that one added field, a run with `exitMode` omitted SHALL produce the same JSON as the harness did before this change, for the same arguments and bars. An unrecognized `exitMode` value SHALL be refused with a usage message on stderr and a non-zero exit, rather than silently falling back.

#### Scenario: Default run is unchanged and labelled

- **WHEN** the harness runs on a fixture with `exitMode` omitted, and the pre-change harness runs on the same fixture with the golden argument tuple (ticker `SYNTH`, maxEntries `10`, signal `monday`, closeAtEnd `0`, startDate `2026-01-01`)
- **THEN** the new output carries `exitMode: "tp"` and, with that field removed, equals the pre-change output

#### Scenario: MACD exit mode closes only on a confirmed day

- **WHEN** the harness runs the same fixture with `exitMode` `tp-macd`
- **THEN** the output carries `exitMode: "tp-macd"`, and for every entry with status `success` its close date is a day on which the active rung was TP reached and `scoreInstrument()` on the bars up to that day reports `macdExit: true`

#### Scenario: Failure — an unknown exit mode is refused

- **WHEN** the harness is run with `exitMode` `macd-only`
- **THEN** it exits non-zero, writes a usage message naming `tp` and `tp-macd` to stderr, and prints no JSON result
