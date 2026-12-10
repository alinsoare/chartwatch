## ADDED Requirements

### Requirement: Show the account's XIRR against the VWCE.DE benchmark in the summary header

The portfolio summary strip SHALL show, after its existing figures, three labelled values computed per `account-benchmark`: **XIRR** (the account's money-weighted return), **VWCE.DE XIRR** (the Benchmark XIRR) and **vs VWCE.DE** (the euro gap, Account equity minus the benchmark's terminal value). Rates SHALL render as percentages with two decimals and an explicit sign for non-zero values; the gap SHALL render as a signed EUR amount with thousands separators. Each SHALL use the positive style when above zero and the negative style when below, and neither at zero. The three values SHALL be whole-account figures, identical under every category filter, and in a filtered view their labels SHALL say so as the Equity label does. A value that is undeterminable SHALL read `undeterminable`, with its stated reason available on hover or focus, and SHALL NOT read as zero, a dash or blank. Reasons and labels SHALL be displayed as literal text.

#### Scenario: Benchmark figures render signed

- **WHEN** the account XIRR is 5.00 %, the Benchmark XIRR 10.00 % and the gap −50.00 EUR
- **THEN** the strip shows `XIRR` `+5.00%` and `VWCE.DE XIRR` `+10.00%` in the positive style, and `vs VWCE.DE` `-50.00 EUR` in the negative style

#### Scenario: Filter does not change the benchmark

- **WHEN** the user unticks a category
- **THEN** the three benchmark values are unchanged and their labels mark them as account-wide

#### Scenario: Failure — undeterminable is stated with its reason

- **WHEN** the Benchmark XIRR is undeterminable with reason "benchmark closes unavailable" and the account XIRR is 5.00 %
- **THEN** `VWCE.DE XIRR` and `vs VWCE.DE` read `undeterminable` with that reason on hover or focus, `XIRR` reads `+5.00%`, and no benchmark value reads `0.00%` or `0.00 EUR`

#### Scenario: Failure — reason text is escaped

- **WHEN** an undeterminable reason contains `"><b>X</b>`
- **THEN** the rendered strip contains no unescaped `<b>` element and no attribute breakout

### Requirement: Show a ladder whose rung sizing is undeterminable

In the Open ladders section, a long ladder with undeterminable rung sizing (per `ladder-projection`) SHALL render as a single row with its factual figures (instrument, legs, volume, invested amount, current price, unrealized result), a `rung-sizing-undeterminable` flag element styled as needing attention, its other flags (`assumed-direction`, `equity-cap-unenforceable`) as their own elements, and the stated reason visible in text. Its unrealized result SHALL count toward the summary's open P/L exactly as any other ladder's does. It SHALL render no take-profit line, no rung number, no recommendation callout and no exit callout, and SHALL NOT show a rung amount, trigger or exit price.

#### Scenario: Undeterminable sizing renders its reason

- **WHEN** the report's equity is undeterminable with reason "Open Positions sheet has no open-position-value header" and it holds one long ladder
- **THEN** that ladder's row shows its invested amount and current price, a `rung-sizing-undeterminable` flag and the reason text, and no take-profit line

#### Scenario: Failure — no invented amounts

- **WHEN** the same ladder renders
- **THEN** its row contains no `EUR` figure for any rung, no `R1`–`R3` take-profit line and no `SELL SIGNAL` or `HOLDING FOR EXIT` badge

#### Scenario: Failure — its open result is not dropped from the summary

- **WHEN** equity is undeterminable and the only open ladder's unrealized result is +5.00 EUR
- **THEN** the summary's open P/L reads `+5.00 EUR`, not `0.00 EUR`

## MODIFIED Requirements

### Requirement: Cache the imported report in the browser and recompute on return

After a successful import, the system SHALL persist the parsed records and report metadata to the browser's IndexedDB; after each automatic screener check (per `ladder-projection`) it SHALL likewise persist the fetched screener, catalog, scan-bars and benchmark-closes payloads with the time they were fetched, keeping the previously cached copy of any optional file whose fetch failed. On every load with a cached report, rankings, ladders, exit statuses and the benchmark SHALL be recomputed from the cached parsed data, the cached payloads and the current settings module, so the dashboard restores without re-picking or re-parsing the file. Caching itself SHALL make no network request (the automatic screener check is a separate, already-specified trigger, not a side effect of reading the cache). A cache written before this change, which holds no scan-bars or closes payload, SHALL restore with the exit statuses not checked and the benchmark undeterminable until the next check completes.

A storage failure (denied or unavailable IndexedDB) SHALL degrade to an in-memory-only session — the current import still renders — with a visible notice, rather than blocking the import or crashing the page.

#### Scenario: Reload restores the dashboard

- **WHEN** a user imports a report, then reloads the page
- **THEN** the dashboard renders from the cached parsed data and payloads, with no re-import required, and the only network requests made are the automatic screener check's four fetches

#### Scenario: Settings change applies to a cached report

- **WHEN** a value in the settings module changes between two loads of the same cached report
- **THEN** the second load reflects the new value without a re-import

#### Scenario: Failure — an older cache restores without the new payloads

- **WHEN** the cached record holds a report and a screener bundle but no scan-bars or closes payload
- **THEN** the dashboard restores, TP-reached ladders show the not-checked exit note, and the benchmark values read undeterminable until the automatic check resolves

#### Scenario: Storage denied still allows the current session to work

- **WHEN** the browser denies IndexedDB access
- **THEN** the just-imported report still renders for the current page session, and the page states that it could not cache the data for next time

### Requirement: Surface a failed automatic screener check with a retry affordance

When the automatic screener check (per `ladder-projection`) fails, or completes with one of its optional files failed, the page SHALL show a dismissible notice naming the failure — and, for an optional file, which file — alongside whatever previously cached confirmation, exit status and benchmark are still displayed. Because there is no manual check control to press again, the notice SHALL offer a retry action that re-runs the same automatic check, all four files, on demand, subject to the same no-duplicate-concurrent-fetch rule as the automatic triggers.

#### Scenario: Failure notice offers retry

- **WHEN** the automatic check fails after an import or on load
- **THEN** the page shows a notice naming the failure and a control to retry the check

#### Scenario: Failure — optional file failure is named

- **WHEN** the check completes but `data/candles/VWCE.DE/d1.json` returned HTTP 500
- **THEN** the notice names `data/candles/VWCE.DE/d1.json`, the fresh screener confirmation is shown, and the retry control is offered

#### Scenario: Retry reuses the in-flight guard

- **WHEN** the user presses retry while an automatic check from another trigger is still in flight
- **THEN** no second concurrent fetch starts; the retry observes the outcome of the in-flight check

#### Scenario: Dismissing the notice does not clear cached data

- **WHEN** the user dismisses the failure notice
- **THEN** the previously cached screener confirmation, exit status and benchmark, if any, remain displayed unchanged

### Requirement: Render two views per projecting ladder, every figure labelled with its basis

Each open long ladder with projections SHALL be rendered with its summary facts (instrument, strategy stating the active rung's *effective* net target, invested amount, blended average, current price, unrealized P/L, age, periods held) separate from its take-profit levels — **at most two** take-profit lines: the **active** rung and, when one exists, the **next** rung only (`active_rung + 1`). Deeper rungs (R+2 through terminal) SHALL NOT be listed in the UI even though they remain computed. Each visible line SHALL carry its gross percentage, exit price, offset from current price (on the active rung only where applicable), plan state, and projected net result — with compliance flags shown once per ladder. Every projected figure on a visible line SHALL be labelled in text with its basis — staged plan together with the cumulative amount it is measured against, or current position together with the amount held — so no bare EUR amount or exit price appears without its basis. The active rung's line SHALL carry the current-position basis only. A short position SHALL render as a single unsupported entry with no take-profit levels.

#### Scenario: Projecting ladder shows both views

- **WHEN** a long ladder with projections is rendered
- **THEN** its summary facts and its take-profit levels are both shown, with compliance flags appearing once for the ladder

#### Scenario: Basis is on every line

- **WHEN** a ladder on R2 is rendered with Account equity of 10,000.00 EUR
- **THEN** exactly two take-profit lines are shown: R2 reads as current position on the amount held, and R3 reads as staged plan on 4200 EUR

#### Scenario: Terminal active rung shows one line

- **WHEN** a ladder's active rung is R3
- **THEN** only R3's take-profit line is shown and no further rung line appears

#### Scenario: Active R1 shows current and next only

- **WHEN** a ladder's active rung is R1 and deeper rungs are computed
- **THEN** the UI lists R1 and R2 only, not R3

#### Scenario: Failure — a short position renders no take-profit lines

- **WHEN** a short ladder is rendered
- **THEN** it renders as a single unsupported entry with no take-profit line and no basis label

### Requirement: Mark a take-profit level whose net target was escalated by holding time

A rendered level whose effective net target exceeds its configured target SHALL carry a text marker stating the configured target it replaced (for example "escalated from 3 %"); a level whose two targets are equal SHALL carry none. The marker SHALL use the section's neutral styling and SHALL NOT add a line to the level.

#### Scenario: Escalated terminal rung is marked

- **WHEN** a ladder on R2 has a floor of 4 % and R3's configured target is 3 %
- **THEN** R3's line carries the escalation marker naming 3 %, and R2's line (configured 5 %) carries none

#### Scenario: Failure — equal targets carry no marker

- **WHEN** a level's effective and configured targets are both 5 %
- **THEN** its line contains no "escalated from" text

### Requirement: Show a TP-reached ladder's exit status as a distinct callout

In the Open ladders section, every ladder that carries an exit status (per `ladder-projection`: an armed ladder, or a TP-reached one whose arming cannot be shown) — and every TP-reached ladder with no exit status attached — SHALL render an exit callout in its take-profit detail row, distinct from the next-rung recommendation callout, whose content follows the ladder's exit status, prices shown with four decimals as exit prices are:

- **sell** — a **SELL SIGNAL** badge, styled distinctly in word and color from the ACTIVE and RECOMMENDED badges, with the note "Last close <last close> (<date>) below trailing level <trailing level>."
- **holding** — a **HOLDING FOR EXIT** badge with the note "Trailing level <trailing level>; last close <last close> (<date>)."
- **stale** — no badge; a neutral note reading "Exit unconfirmed: daily bars stale (<generated_utc>)".
- **unconfirmed** — no badge; a neutral note reading "Exit unconfirmed: <reason>".
- **not-checked**, or no exit status attached — no badge; a neutral note reading "Exit unconfirmed: daily bars not checked".

The stale, unconfirmed and not-checked notes SHALL NOT contain the words "SELL SIGNAL" or "HOLDING FOR EXIT", so a withheld state can never be mistaken for either, and no note SHALL mention MACD. When the ticker was matched through the scan-bars symbols, the matched symbol and snapshot time SHALL be available on hover or focus, as for the recommendation callout. A ladder with no exit status that is not TP reached SHALL render no exit callout; an armed ladder whose current price has fallen below its exit price SHALL still render its sell or holding callout. Report-derived text in the callout SHALL be escaped. The existing take-profit lines, ACTIVE marker, recommendation callout and its badges and notes SHALL render exactly as before.

#### Scenario: Sell signal renders its badge

- **WHEN** the exit callout is rendered for a ladder with exit status `sell`, trailing level 109.5, last close 109 dated 2026-12-08
- **THEN** it contains a `SELL SIGNAL` badge and the note "Last close 109.0000 (2026-12-08) below trailing level 109.5000.", and no "Exit unconfirmed" note

#### Scenario: Holding for exit renders its badge

- **WHEN** the exit callout is rendered for a ladder with exit status `holding`, trailing level 109.5, last close 110 dated 2026-12-08
- **THEN** it contains a `HOLDING FOR EXIT` badge and the note "Trailing level 109.5000; last close 110.0000 (2026-12-08).", and no `SELL SIGNAL` badge

#### Scenario: Not TP reached renders nothing

- **WHEN** the exit callout is rendered for a ladder whose active level has `reached: false` and whose exit status is `null`
- **THEN** it returns an empty string

#### Scenario: Armed ladder below its exit price still shows the Sell signal

- **WHEN** the exit callout is rendered for a ladder whose active level has `reached: false` and whose exit status is `sell` with trailing level 105 and last close 104 dated 2026-12-08
- **THEN** it contains a `SELL SIGNAL` badge and the note "Last close 104.0000 (2026-12-08) below trailing level 105.0000."

#### Scenario: Failure — withheld states are visibly distinct

- **WHEN** the exit callout is rendered for a TP-reached ladder with exit status `stale` (generated_utc `2026-12-01T03:00:00Z`), with `unconfirmed` reason `no-close-at-tp`, and with `not-checked`
- **THEN** the three outputs read "Exit unconfirmed: daily bars stale (2026-12-01T03:00:00Z)", "Exit unconfirmed: no-close-at-tp" and "Exit unconfirmed: daily bars not checked", none contains `SELL SIGNAL`, `HOLDING FOR EXIT` or `MACD`, and the three differ from each other; `unconfirmed` reason `no-snapshot-time` reads "Exit unconfirmed: no-snapshot-time"

#### Scenario: Failure — report-derived text is escaped

- **WHEN** the exit callout is rendered for a TP-reached ladder with exit status `stale` and `generated_utc` `"><b>X</b>`
- **THEN** the output contains no unescaped `<b>` element and no attribute breakout, and the note's timestamp text is the escaped form of `"><b>X</b>`
