## MODIFIED Requirements

### Requirement: Screener scores are exported as a standalone artifact

The system SHALL produce a `data/screener-scores.json` artifact, served by the dev backend and written by the static exporter with identical content, carrying one entry per **catalog** symbol — enabled and disabled alike — keyed by `ticker`.

Each entry SHALL carry exactly the fields `scoreInstrument()` produces for that instrument: `status` (`screened` | `insufficient-history` | `not-screened`), `score`, `marks`, `reasons` (each with `rule`, `points`, `source`), `rangePct`, `positionPct`, `headroomPct`, and `macdExit` (`true` | `false` for a screened entry, `null` otherwise — the MACD exit event fact, never a contributor to `score`). The artifact SHALL NOT carry raw bars, targets, entries, stops, position sizes, or recommendation language — it is the scored result only, not the inputs used to compute it and not a suggestion of what to do with it.

A disabled catalog symbol, or one otherwise absent from the scan payload, SHALL appear in the artifact with `status: "not-screened"`, matching what the browser already reports for such a symbol. An entry whose scoring threw SHALL carry `status: "insufficient-history"` and `macdExit: null`.

#### Scenario: Every catalog symbol is present

- **WHEN** the artifact is built from a catalog holding both enabled and disabled symbols
- **THEN** every catalog symbol has an entry, keyed by its `ticker`

#### Scenario: A disabled symbol is not-screened

- **WHEN** a catalog symbol is disabled
- **THEN** its entry in the artifact has `status: "not-screened"`, with no score, no marks, no reasons and `macdExit: null`

#### Scenario: A screened entry matches the scoring result

- **WHEN** an enabled symbol has sufficient stored history to be screened
- **THEN** its entry's `status`, `score`, `marks`, `reasons`, `rangePct`, `positionPct`, `headroomPct` and `macdExit` equal what `scoreInstrument()` computes for that symbol from the same stored bars, and `macdExit` is a boolean

#### Scenario: No raw bars or recommendations leak into the artifact

- **WHEN** the artifact is inspected for any single symbol
- **THEN** it contains no OHLC bar data and no target, entry, stop, position size, or buy/sell language

#### Scenario: Failure — an enabled symbol missing from the scan payload

- **WHEN** an enabled catalog symbol has no series in the scan payload
- **THEN** its entry is not screened (`status` other than `screened`), carries `macdExit: null`, and the build still exits zero with an entry for every other symbol
