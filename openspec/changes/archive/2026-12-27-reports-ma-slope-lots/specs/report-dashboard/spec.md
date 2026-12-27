## ADDED Requirements

### Requirement: Show one row per open lot with its status

The Open lots tab SHALL render one row per lot (per `report-lots`) with: instrument (ticker set apart from name), open date, entry, latest D1 close with its date, unrealized P/L in EUR with sign styling, rung (R1, R2 or R3+), and status. SELL SHALL render as a badge distinct in word and colour from the others and SHALL show the projected net result with its currency; HOLD (at loss), KEEP and NO DATA SHALL render as their own labelled badges, NO DATA with its reason on hover or focus and in text. A short position SHALL render as one unsupported row. Open P/L and the open-leg count in the summary SHALL count every open leg, cash-parking and short legs included, under the current filter; a lot's unrealized P/L is the sum of its legs'. A lot of unknown direction SHALL show the note `direction not reported, assumed long` in its row. Report- and catalog-derived text (names, tickers, reasons) SHALL be displayed as literal text.

#### Scenario: A SELL lot shows its projected net result

- **WHEN** a lot with status SELL and projected net result 94.00 on an EUR instrument renders
- **THEN** its row shows a `SELL` badge and `94.00 EUR`, and no other status badge

#### Scenario: Failure — NO DATA states its reason

- **WHEN** a lot's status is NO DATA with reason "insufficient history (40 / 73)"
- **THEN** its row shows a `NO DATA` badge and that reason, and no `SELL` badge

#### Scenario: Failure — a markup-like name stays literal

- **WHEN** a lot's instrument name is `<b>X</b> & Y`
- **THEN** the page shows that exact text and contains no injected `<b>` element

#### Scenario: Failure — open P/L counts every lot

- **WHEN** the only lots are a KEEP lot at +5.00 EUR and a NO DATA lot at −2.00 EUR
- **THEN** the summary's open P/L reads `+3.00 EUR`

#### Scenario: Failure — cash-parking and short legs count in the summary

- **WHEN** the report holds a KEEP lot of two legs at +5.00 EUR in total, an `XEON.DE` leg at +12.00 EUR and a short leg at −3.00 EUR
- **THEN** the summary's open P/L reads `+14.00 EUR`, its open-leg count is 4, and the Open lots tab lists the KEEP lot and the short row but no `XEON.DE` row

#### Scenario: The assumed direction is noted in the lot row

- **WHEN** a leg with no reported direction forms a lot
- **THEN** its lot row shows the note `direction not reported, assumed long` beside its status badge

### Requirement: Show buy signals today with their sizing

The Buy signals today tab SHALL render one row per listed instrument (per `report-lots`) with: instrument, signal date, latest close date with a `stale` mark when it applies, a `bought` mark when it applies, next rung, EUR amount, indicative units or the named quote currency, and a `cash short` flag when it applies. Insufficient-history rows SHALL read "insufficient history (<bars> / <buy_min_bars>)" in place of the signal fields. A note above the table SHALL state the basis: lot percentage, Account equity, and available cash with the parking tickers it includes. When equity or available cash is undeterminable the note SHALL state the reason, and no amount reads as zero. When no artifact is loaded the tab SHALL say the strategy data has not been checked yet.

#### Scenario: A signal row renders its sizing

- **WHEN** an EUR instrument with signal date 2026-12-02, close 25.00 and no lot renders at equity 20,000.00 EUR
- **THEN** its row shows `R1`, `500.00 EUR` and `20.00` units, and no `bought` mark

#### Scenario: Failure — a stale row shows its close date and mark

- **WHEN** a listed instrument's close date is 4 calendar days older than the newest close date across the artifact
- **THEN** its row shows that close date and the `stale` mark

#### Scenario: Failure — undeterminable equity shows no amounts

- **WHEN** equity is undeterminable with reason "Open Positions sheet has no open-position-value header"
- **THEN** the note shows that reason and no row contains an `EUR` amount

#### Scenario: Failure — no artifact yet

- **WHEN** a cached report restores and no signals artifact has ever been cached
- **THEN** the tab says the strategy data has not been checked yet and lists no row

### Requirement: Surface a failed data check with a retry affordance

When the automatic data check fails, or completes with the candles fetch failed, the page SHALL show a dismissible notice naming the failed file and its cause, while the previously cached lots, buy signals and benchmark stay displayed. The notice SHALL offer a retry that re-runs the same check, all three files, subject to the same in-flight joining. Dismissing the notice SHALL NOT clear cached data. A retry after any partial failure SHALL be safe to repeat: it overwrites only what it fetches successfully.

#### Scenario: Failure notice names the file and offers retry

- **WHEN** `data/ma-slope-signals.json` returns HTTP 404 during the check
- **THEN** the notice names `data/ma-slope-signals.json` and the status, offers retry, and the cached lots and buy rows stay displayed

#### Scenario: Failure — retry joins an in-flight check

- **WHEN** the user presses retry while a check from another trigger is in flight
- **THEN** no second fetch starts and the retry shows that check's outcome

#### Scenario: Failure — dismissing keeps the cache

- **WHEN** the user dismisses the notice
- **THEN** the cached lots, buy rows and benchmark stay displayed unchanged

### Requirement: Name the broker generically

Visible text, error strings and comments under `web/`, `README.md`, every `docs/backtests/*.html` and `openspec/config.yaml` SHALL say "broker report" (or "broker") rather than naming the broker, and no tracked path outside `docs/adr/`, `openspec/adr/`, `openspec/specs/` and `openspec/changes/archive/` SHALL contain the name. A runner under `tests/js/` SHALL enforce this: it SHALL match the letters `xtb` case-insensitively anywhere in every checked file of that content scope and in every path of that path scope (paths tracked or not ignored by git), except inside the words `textBaseline` and `textbook`, and SHALL fail naming each file and line, or each path. Files whose extension is on a binary list SHALL be skipped; a file whose extension is on neither the binary list nor the text list (`.js`, `.mjs`, `.html`, `.css`, `.json`, `.md`, `.yaml`) SHALL fail the runner, naming the file. The ma-slope pages on the `backtests` branch name the broker until that branch applies the same rename; the runner failing on them there is expected and is fixed on that branch.

#### Scenario: The renamed tree passes

- **WHEN** the runner checks the tree after the rename, which contains `textBaseline` in `web/indicators/registry.js` and "textbook" in `web/indicators/candles.js`
- **THEN** it passes

#### Scenario: Failure — case and separator variants fail

- **WHEN** a checked file contains `XTB`, `Xtb`, `xtb-reports` or `xtb_trading`
- **THEN** the runner fails, naming the file and line for each

#### Scenario: Failure — camel-case identifiers fail

- **WHEN** a checked file contains `parseXtbReport`, `xtbTicker` or `XtbRow`
- **THEN** the runner fails, naming the file and line for each

#### Scenario: Failure — an unclassified extension fails

- **WHEN** a file under `web/` has an extension on neither the binary list nor the text list
- **THEN** the runner fails naming the file, rather than skipping it

#### Scenario: Failure — a renamed path is caught

- **WHEN** a tracked path such as `tests/fixtures/xtb-report/synthetic.xlsx` exists
- **THEN** the runner fails, naming the path, even though the file itself is binary

#### Scenario: Historical records are exempt

- **WHEN** `docs/adr/0001-ladder-reinvestment-sizing.md` or a file under `openspec/changes/archive/` names the broker
- **THEN** the runner passes

### Requirement: Present the lot tabs below a fixed header

The summary, benchmark values, import control, freshness indicators and category filter SHALL stay visible above a tab bar. There SHALL be no manual data-check control in the header; the check runs automatically per `report-lots`. Below the header the page SHALL present four tabs in this order — Open lots, Instrument ranking, Buy signals today, No closed trade history — showing one section at a time without reloading, with Open lots selected on every load (selection not persisted). Each tab label SHALL carry the count of rows visible under the current filter and update when the filter changes; the count SHALL be visually distinct from the label text. The selected tab SHALL be visually distinguished and exposed to assistive technology as selected, and each section SHALL be exposed as the panel of its tab. Tabs SHALL be keyboard operable with left/right arrow keys.

#### Scenario: Tab order and default

- **WHEN** the dashboard renders after a load, whatever tab was selected before
- **THEN** the tabs read Open lots, Instrument ranking, Buy signals today, No closed trade history, and Open lots is selected

#### Scenario: Tab counts follow the filter

- **WHEN** the user unticks a category
- **THEN** every tab's count drops by that category's visible rows

#### Scenario: Selected tab is distinguishable and exposed

- **WHEN** the dashboard renders or the user switches tabs
- **THEN** exactly one tab is marked and reported as selected, and the visible section is its panel

#### Scenario: Failure — no manual check control

- **WHEN** the header renders, with or without a cached report
- **THEN** no control for triggering a data or screener check is present outside the failure notice's retry

### Requirement: Sort the lot, buy-signal and no-history tables with empty values last

The empty-values-last rule of the ranking table SHALL also hold in the Open lots, Buy signals today and no-history tables: rows whose sort cell has no value (absent, empty text, or not-applicable) SHALL follow every row that has one, in both directions, for every column, keeping their relative order. The status column SHALL sort by its text.

#### Scenario: Buy rows without an amount sort last

- **WHEN** buy rows with amounts 500.00 and 812.50 and an insufficient-history row are sorted by amount descending, then ascending
- **THEN** the insufficient-history row is last both times

#### Scenario: Failure — mixed empty representations keep their order

- **WHEN** no-history rows X (`n/a`), Y (absent) and Z (empty text), in that order, are sorted with a row of value −4.2, descending then ascending
- **THEN** the row with a value comes first and X, Y, Z follow in input order both times

## MODIFIED Requirements

### Requirement: The page is empty until the user imports a report

On first visit, and on any visit where the browser holds no cached report, the page SHALL show no instrument, ranking, lot, or buy-signal data and SHALL present only the import control. The automatic data check MAY load the strategy data before any import; the page SHALL still list no buy-signal row, and its empty state SHALL say that a report must be imported. The page SHALL NOT ship with, fetch, or display any pre-loaded or example report data.

#### Scenario: First visit is empty

- **WHEN** a user loads the page for the first time, with nothing in the browser's cache
- **THEN** no trades, rankings, lots, or buy rows are shown, and the import control is the primary element on the page

#### Scenario: Cleared browser storage returns to empty

- **WHEN** the user clears site data and reloads the page
- **THEN** the page shows the same empty state as a first visit

#### Scenario: Failure — strategy data loaded before import lists no buy row

- **WHEN** the page loads with no cached report and the automatic data check succeeds
- **THEN** no buy-signal row is listed, the empty state says that a report must be imported, and no EUR amount is rendered

### Requirement: A successful import renders the full dashboard

Once a report is imported and parsed (per `report-parser`), the system SHALL compute rankings (`report-ranking`), lots and buy signals (`report-lots`) and render: a portfolio summary (realized P/L, open P/L, taxes paid, closed-trade count, open-leg count, and — only when present — the parsed-versus-stated reconciliation discrepancy), an Open lots section, a sortable ranking table, a Buy signals today section, and a no-history section — all client-side, with no page reload.

#### Scenario: Import renders every section

- **WHEN** a valid broker report is imported
- **THEN** the summary, Open lots, ranking table, Buy signals today and no-history sections all populate from that import and the cached data

#### Scenario: Reconciliation notice only when needed

- **WHEN** the parsed total matches the stated total within one cent
- **THEN** no reconciliation notice is rendered

#### Scenario: Failure — a report with no open position

- **WHEN** an imported report has no open legs
- **THEN** the Open lots tab shows its empty-state message and the other sections still populate

### Requirement: Cache the imported report in the browser and recompute on return

After a successful import the system SHALL persist the parsed records and report metadata to IndexedDB; after each automatic data check it SHALL persist the fetched catalog, signals artifact and benchmark candles (with the candles' snapshot stamp) and the fetch time, keeping the previous candles when their fetch failed. On every load with a cached report, lots, statuses, buy rows, rankings and the benchmark SHALL be recomputed from the cached data and the current settings module, without re-picking or re-parsing the file. Reading the cache SHALL make no network request.

A record written before this change (screener scores and scan bars, no signals artifact) SHALL restore: lots read NO DATA "strategy data not checked yet", the Buy signals tab says the data has not been checked, and the cached candles keep their stamp, until the next check completes. The next write SHALL drop the screener and scan-bars payloads. A record written by this change SHALL hold the report, catalog, signals artifact, candles with their stamp and fetch time, and no screener or scan-bars payload.

A denied or unavailable IndexedDB SHALL degrade to an in-memory session with a visible notice; the current import still renders.

#### Scenario: Reload restores the dashboard

- **WHEN** a user imports a report, then reloads the page
- **THEN** the dashboard renders from the cache, and the only network requests are the data check's three fetches

#### Scenario: Settings change applies to a cached report

- **WHEN** `lotEquityPct` changes between two loads of the same cached report
- **THEN** the second load shows the new amounts without a re-import

#### Scenario: Failure — an older cache restores without the new payloads

- **WHEN** the cached record holds a report, screener scores, scan bars and candles but no signals artifact
- **THEN** the dashboard restores with lots NO DATA "strategy data not checked yet", the benchmark computed from the cached candles and their stamp, and after the next successful check the record holds no screener or scan-bars payload

#### Scenario: A written record holds no old payloads

- **WHEN** a successful check completes after an import
- **THEN** the record holds the report, catalog, signals artifact, candles with their stamp and fetch time, and no screener or scan-bars payload

#### Scenario: Storage denied still allows the current session to work

- **WHEN** the browser denies IndexedDB access
- **THEN** the imported report renders for the current session and the page states it could not cache the data

### Requirement: A new import replaces the cached report

When the user imports a file while a cached report exists, the system SHALL ask for confirmation and then replace the cached parsed data with the new import; it SHALL NOT merge the two imports. The cached catalog, signals artifact and candles SHALL be kept.

#### Scenario: Re-import replaces, not merges

- **WHEN** a user with a cached report confirms the import of a new `.xlsx`
- **THEN** the dashboard reflects only the new file, and the cached catalog, artifact and candles are unchanged

#### Scenario: Re-import is confirmed first

- **WHEN** the user picks a new file while cached data exists and declines the confirmation
- **THEN** the cached report is unchanged

#### Scenario: Failure — a rejected file keeps the cached report

- **WHEN** the user confirms a new file that is not a recognized broker report
- **THEN** the rejection is shown and the cached report, catalog, artifact and candles are unchanged

### Requirement: Filter instruments by category from the page

The page SHALL provide a checkbox per category present in the imported report, derived from the data. A report row (lot, short row, ranking, no-history) SHALL take its report category; a buy-signal row SHALL take `categoryByAssetClass[asset_class]` from the settings. Unticking a category SHALL hide its rows in every tab and in the summary. A row whose category is empty, unmapped, or not one of the checkboxes SHALL always be shown. The selection SHALL persist across reloads of the same cached report; all categories SHALL be ticked when a report is first imported.

#### Scenario: Unticking hides rows everywhere

- **WHEN** the user unticks ETF
- **THEN** ETF lots, ranking rows, no-history rows and buy rows of catalog asset class ETF disappear, and the summary excludes them

#### Scenario: Failure — unmapped and absent categories stay visible

- **WHEN** a buy row's asset class is `COMMODITY` (unmapped), and another's maps to `ETC`, which the report has no checkbox for
- **THEN** both rows are shown whatever the ticked categories

#### Scenario: Filter persists across reloads

- **WHEN** the user unticks a category, then reloads the page
- **THEN** the same category stays unticked

### Requirement: State the data's provenance and freshness

The page SHALL show the report's as-of date, when the report was imported, and when the strategy data was last checked, each as its own indicator, so a user can judge each independently.

#### Scenario: Three independent indicators

- **WHEN** a report dated 2026-10-02 was imported yesterday and the data was last checked an hour ago
- **THEN** the page shows all three distinctly

#### Scenario: Failure — never checked

- **WHEN** no data check has completed yet
- **THEN** the data indicator reads not checked, not a time

### Requirement: Show portfolio figures as a scannable, sign-aware summary

The portfolio summary SHALL present each figure as a labelled value in a compact strip. Realized P/L and open P/L SHALL carry an explicit sign and use a positive style for gains and a negative style for losses, and zero SHALL use neither. Taxes paid SHALL always be styled as a cost. EUR amounts SHALL use thousands separators. The values SHALL be exactly the figures computed for the current category filter. The subset note and the reconciliation notice SHALL render as distinct banners. The three provenance indicators (report as-of, import, data check) SHALL each render as their own labelled chip.

#### Scenario: Gains and losses are told apart at a glance

- **WHEN** realized P/L is positive and open P/L is negative
- **THEN** realized P/L renders with a leading plus sign in the positive style and open P/L with a minus sign in the negative style

#### Scenario: Taxes read as a cost

- **WHEN** taxes paid is any non-zero amount
- **THEN** it renders in the negative style

#### Scenario: Figures are unchanged by styling

- **WHEN** the same report and filter are rendered
- **THEN** every summary figure equals the value computed for that filter

#### Scenario: Failure — zero takes neither style

- **WHEN** open P/L is 0.00
- **THEN** it renders with neither the positive nor the negative style

## REMOVED Requirements

### Requirement: Surface a failed automatic screener check with a retry affordance

**Reason**: The screener check is replaced by the automatic data check.

**Migration**: See "Surface a failed data check with a retry affordance".

### Requirement: Render two views per projecting ladder, every figure labelled with its basis

**Reason**: Ladder projection is removed from the page (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012).

**Migration**: Open lots shows one row per lot; see "Show one row per open lot with its status".

### Requirement: Mark a take-profit level whose net target was escalated by holding time

**Reason**: Take-profit levels are removed with the ladder.

**Migration**: None; lots sell on the sell condition, not a take-profit level.

### Requirement: Mark the active rung and the recommended rung distinctly

**Reason**: Active-rung and RECOMMENDED badges belonged to the ladder and screener confirmation.

**Migration**: Rungs are shown per lot; new buys are listed in Buy signals today.

### Requirement: Present each ladder's compliance flags and take-profit lines as distinct, state-aware elements

**Reason**: Compliance flags and take-profit lines are removed with the ladder.

**Migration**: Lot status badges; see "Show one row per open lot with its status".

### Requirement: Show each open ladder's traded volume next to its leg count

**Reason**: The ladder table is removed; the lot row carries the fields the strategy needs.

**Migration**: Lot volume is used in the projected net result.

### Requirement: Show a TP-reached ladder's exit status as a distinct callout

**Reason**: The ATR trailing exit is removed (openspec ADR 0003 supersedes openspec ADR 0001; project record docs/adr/0012).

**Migration**: The lot status SELL replaces the exit callout.

### Requirement: Show a ladder whose rung sizing is undeterminable

**Reason**: Lot statuses do not depend on equity.

**Migration**: Undeterminable equity hides only the Buy signals amounts; see "Show buy signals today with their sizing".

### Requirement: Present sections as tabs below a fixed header

**Reason**: The tab set changes to Open lots, Instrument ranking, Buy signals today and No closed trade history.

**Migration**: See "Present the lot tabs below a fixed header".

### Requirement: Sort the other reports tables with empty values last

**Reason**: The ladder and watch-list tables it named are removed.

**Migration**: See "Sort the lot, buy-signal and no-history tables with empty values last".
