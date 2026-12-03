## ADDED Requirements

### Requirement: Show a TP-reached ladder's exit status as a distinct callout

In the Open ladders section, every ladder whose active rung is TP reached SHALL render an exit callout in its take-profit detail row, distinct from the next-rung recommendation callout, whose content follows the ladder's exit status:

- **sell** — a **SELL SIGNAL** badge, styled distinctly in word and color from the ACTIVE and RECOMMENDED badges.
- **holding** — a **HOLDING FOR EXIT** badge with the note exactly "No MACD exit event yet."
- **stale** — no badge; a neutral note reading "Exit unconfirmed: screener snapshot stale (<generated_utc>)".
- **unconfirmed** — no badge; a neutral note reading "Exit unconfirmed: <reason>".
- **no exit status attached** (the screener has not been checked yet) — no badge; a neutral note reading "Exit unconfirmed: screener not checked".

The stale, unconfirmed and not-checked notes SHALL NOT contain the words "SELL SIGNAL" or "HOLDING FOR EXIT", so a withheld state can never be mistaken for either. When the ticker was matched through the screener, the matched screener symbol and snapshot time SHALL be available on hover or focus, as for the recommendation callout. A ladder that is not TP reached SHALL render no exit callout. Report-derived text in the callout SHALL be escaped. The existing take-profit lines, ACTIVE marker, recommendation callout and its badges and notes SHALL render exactly as before.

#### Scenario: Sell signal renders its badge

- **WHEN** the exit callout is rendered for a ladder with exit status `sell`
- **THEN** it contains a `SELL SIGNAL` badge and no "Exit unconfirmed" note

#### Scenario: Holding for exit renders its badge

- **WHEN** the exit callout is rendered for a ladder with exit status `holding`
- **THEN** it contains a `HOLDING FOR EXIT` badge and no `SELL SIGNAL` badge

#### Scenario: Not TP reached renders nothing

- **WHEN** the exit callout is rendered for a ladder whose active level has `reached: false`
- **THEN** it returns an empty string, even if the ladder carries a resolved entry with `macdExit: true`

#### Scenario: Failure — withheld states are visibly distinct

- **WHEN** the exit callout is rendered for a TP-reached ladder with exit status `stale` (generated_utc `2026-12-01T03:00:00Z`), with `unconfirmed` reason `absent`, and with no exit status attached
- **THEN** the three outputs read "Exit unconfirmed: screener snapshot stale (2026-12-01T03:00:00Z)", "Exit unconfirmed: absent" and "Exit unconfirmed: screener not checked", none contains `SELL SIGNAL` or `HOLDING FOR EXIT`, and the three differ from each other

#### Scenario: Failure — report-derived text is escaped

- **WHEN** the exit callout is rendered for a TP-reached ladder with exit status `stale` and `generated_utc` `"><b>X</b>`
- **THEN** the output contains no unescaped `<b>` element and no attribute breakout, and the note's timestamp text is the escaped form of `"><b>X</b>`
