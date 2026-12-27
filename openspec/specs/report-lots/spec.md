# report-lots Specification

## Purpose
Turns an imported broker report and the published MA slope signal facts into lots, their sell status, available cash and today's sized buy signals, computed client-side from settings the page's settings module holds.

## Requirements

### Requirement: Hold the lot strategy settings in the page's settings module

`web/reports/settings.js` SHALL hold, with no settings user interface, these shipped values: `lotEquityPct` 2.5, `rungMultipliers` `[1, 1.625, 2.625]`, `freshnessBars` 3, `buyInstrumentTypes` `["REAL"]`, `categoryByAssetClass` `{ETF: "ETF", STOCK: "STOCK", ETC: "ETC", ETN: "ETN"}`, `cashParkingTickers` `["XEON.DE"]`, `incomeTaxPct` 6, `longHoldTaxPct` 3, `longHoldDays` 365, plus the existing ranking constants, benchmark ticker and close-gap limit, and the suffix alias table. It SHALL export no ladder constant (rung percentages, triggers, net take-profit rates, flat tax rate, minimum net profit, escalation, equity cap, ATR, screener staleness, watch-list cap) and no SMA length and no rise or fall count. Editing a value and reloading SHALL change every dependent figure for a cached report with no re-import.

Before use, the page SHALL validate each lot setting: `lotEquityPct` a number with `0 < x ≤ 100`; `rungMultipliers` an array of exactly three finite numbers above 0; `freshnessBars` an integer from 1 to the loaded artifact's `recent_buy_bars`; `buyInstrumentTypes` a non-empty array of non-empty strings; `categoryByAssetClass` a plain object whose values are strings; `cashParkingTickers` an array of strings, possibly empty; `incomeTaxPct`, `longHoldTaxPct` and `sellTargetPctPer30Days` numbers from 0 to 100; `longHoldDays` a non-negative integer. A value that fails SHALL stop only the outputs that depend on it, and the page SHALL name the key and the rule it broke. It SHALL NOT fall back to a default. The dependencies are: `lotEquityPct` and `rungMultipliers` → every Buy signals amount; `freshnessBars` and `buyInstrumentTypes` → the Buy signals listing; `categoryByAssetClass` → the category of buy rows; `cashParkingTickers` → available cash, the lot listing and the Buy signals listing; `incomeTaxPct`, `longHoldTaxPct`, `longHoldDays` and `sellTargetPctPer30Days` → the ladder sell statuses.

#### Scenario: Shipped values apply

- **WHEN** the page loads as shipped with Account equity of 20,000.00 EUR and no open lot on an instrument with a fresh buy signal
- **THEN** that row's amount reads 500.00 EUR at rung R1, and no control on the page lets a visitor change a setting

#### Scenario: Legitimate boundary values pass

- **WHEN** `freshnessBars` is 1, or 20 with an artifact whose `recent_buy_bars` is 20, and `cashParkingTickers` is empty
- **THEN** validation passes and the Buy signals tab lists rows

#### Scenario: Failure — near-miss freshness values are refused

- **WHEN** `freshnessBars` is `0`, `2.5`, the string `"3"`, or 21 with `recent_buy_bars` 20
- **THEN** the Buy signals tab lists no signal rows and names `freshnessBars` and its rule, and the Open lots tab still renders

#### Scenario: Failure — a malformed lot size or rung list is refused

- **WHEN** `lotEquityPct` is the string `"2.5"`, `0` or `101`, or `rungMultipliers` has two entries
- **THEN** no EUR amount is shown in the Buy signals tab and the page names the key and its rule

#### Scenario: Failure — a malformed tax rate stops only the ladder sell statuses

- **WHEN** `incomeTaxPct` is the string `"6"` or `101`
- **THEN** ladders under the sell condition read NO DATA "tax or sell target setting invalid", the page names `incomeTaxPct` and its rule, and the Buy signals tab still lists its rows with amounts

#### Scenario: Failure — a malformed parking list stops the parking-dependent outputs

- **WHEN** `cashParkingTickers` holds the number `5`
- **THEN** the Open lots and Buy signals tabs name `cashParkingTickers` and its rule and show no lot or buy row, and the Instrument ranking tab still renders

#### Scenario: Failure — no ladder constant remains

- **WHEN** the module's exports and `defaultSettings()` are read
- **THEN** neither carries `RUNG_EQUITY_PCT`, `RUNG_TRIGGERS_PCT`, `RUNG_NET_TP_PCT`, `TAX_RATE`, `ATR_PERIOD`, `WATCH_LIST_CAP`, `SCREENER_STALE_HOURS` or any SMA length

### Requirement: Resolve a report ticker to a catalog symbol, confirming suffix aliases by name

The system SHALL resolve a report ticker to a catalog ticker by trying, in order: the ticker verbatim among the catalog's tickers, whether or not the signals artifact holds it; a catalog entry listing the ticker among its `aliases`; then a same-listing suffix alias from the settings' suffix table (`.FR`→`.PA`, `.NL`→`.AS`, `.BE`→`.BR`, `.PT`→`.LS`, `.UK`→`.L`, `.US`→bare, `.IT`→`.MI`, `.ES`→`.MC`, `.FI`→`.HE`, `.SE`→`.ST`, `.NO`→`.OL`, `.DK`→`.CO`, `.CH`→`.SW`, `.PL`→`.WA`). It SHALL NOT alias across different listings of one security. A suffix candidate SHALL be accepted only when the report's instrument name matches the catalog's `name` or `display_name` after the existing normalization (lower-case, punctuation and legal or fund suffixes stripped; identical, or one containing the other). The matched ticker and how it matched SHALL be exposed. An artifact key with no catalog symbol SHALL NOT resolve any ticker. There SHALL be no other broker-to-catalog ticker map.

#### Scenario: Catalog alias wins over the suffix table

- **WHEN** the artifact has no `C7A0.DU` key and the catalog lists `C7A0.DU` as an alias of `C7A0.DE`
- **THEN** `C7A0.DU` resolves to `C7A0.DE` with no name check

#### Scenario: Same-listing suffix alias confirmed by name

- **WHEN** the artifact has no `BLC.FR` key but has `BLC.PA`, the report names the instrument "Believe SA" and the catalog names `BLC.PA` "Believe"
- **THEN** `BLC.FR` resolves to `BLC.PA`, exposed as suffix-confirmed

#### Scenario: Failure — suffix alias rejected on name mismatch

- **WHEN** a suffix candidate exists but its catalog name shares nothing with the report's instrument name after normalization
- **THEN** the ticker is unresolved, and the candidate is not used

#### Scenario: Failure — no cross-listing alias

- **WHEN** the report ticker is `ABC.F` and the artifact holds only `ABC.DE`
- **THEN** the ticker is unresolved

### Requirement: Fetch the strategy data automatically on load and import

The page SHALL run an **automatic data check** that fetches `data/catalog.json`, `data/ma-slope-signals.json` and `data/candles/VWCE.DE/d1.json` as same-origin relative paths: once on every page load, whether or not a report is cached, after each successful import, and from the failure notice's retry. A trigger arriving while a check is in flight SHALL join it instead of fetching again. The page SHALL NOT fetch these files at any other moment, such as on a filter change or tab switch, and SHALL NOT fetch `data/screener-scores.json` or `data/scan-bars.json`.

The catalog and the signals artifact are required. A required file that fails to load or parse, or a signals artifact whose `symbols` is not an object, whose `signal_model_version` is not an integer of at least 2, or whose `recent_buy_bars` is not a positive integer, SHALL fail the check: every previously cached payload stays, and the failure names the file. A failed candles fetch SHALL NOT fail the check: the fresh catalog and signals are applied and cached, the previous candles are kept with their own snapshot stamp, and the failure names `data/candles/VWCE.DE/d1.json`. Candles fetched successfully SHALL be cached with the catalog's `generated_utc` from the same check as their snapshot stamp.

The page SHALL NOT require the catalog's and the signals artifact's `generated_utc` to match, since the dev backend builds them in separate requests and a deploy can land between the fetches. A catalog symbol absent from the artifact SHALL count as having no signal data, and an artifact entry with no catalog symbol SHALL be ignored.

The named offline-first exception in `openspec/config.yaml` SHALL name exactly these three files and SHALL NOT name a broker.

#### Scenario: Check on load with no cached report

- **WHEN** the page loads with nothing cached
- **THEN** exactly the three files are fetched and cached, neither `screener-scores.json` nor `scan-bars.json` is requested, and no buy row renders before an import

#### Scenario: Overlapping triggers share one fetch

- **WHEN** an import completes while the load-time check is in flight
- **THEN** each of the three files is fetched once and both triggers see the same outcome

#### Scenario: Failure — a version-1 artifact fails the check

- **WHEN** the signals fetch returns `signal_model_version: 1`, or `"2"` as a string, and a valid cached version-2 artifact exists
- **THEN** the check fails naming `data/ma-slope-signals.json`, and the cached artifact and catalog stay in use

#### Scenario: Version 3 with the same fields is accepted

- **WHEN** the signals fetch returns `signal_model_version: 3` with every field version 2 defines
- **THEN** the check succeeds and the artifact is applied

#### Scenario: Failure — a failed candles fetch keeps the old candles

- **WHEN** the candles fetch returns HTTP 500 while catalog and signals load
- **THEN** the fresh catalog and signals are applied, the previous candles and their stamp stay cached, and the failure names `data/candles/VWCE.DE/d1.json`

#### Scenario: Failure — catalog and artifact from different snapshots

- **WHEN** the catalog lists `NEW.DE`, which the artifact lacks, and the artifact holds `OLD.DE`, which the catalog lacks
- **THEN** the check succeeds, lots on `NEW.DE` read NO DATA, `OLD.DE` appears nowhere, and nothing throws

#### Scenario: The offline-first exception names the three files

- **WHEN** the `context` of `openspec/config.yaml` is read
- **THEN** its reports-page exception names `data/catalog.json`, `data/ma-slope-signals.json` and `data/candles/VWCE.DE/d1.json`, and neither `screener-scores.json`, `scan-bars.json` nor the broker

#### Scenario: No implicit fetch

- **WHEN** the user changes the category filter or switches tabs
- **THEN** none of the three files is fetched

### Requirement: Merge open legs into lots and number their rungs

The system SHALL build lots from the report's open long legs, a leg of unknown direction counting as long and carrying an assumed-direction note shown in its lot row (`report-dashboard`). Legs with the same ticker, the same open time to the second and the same open price SHALL form one lot: one opening order filled as several legs. A lot's entry SHALL be that open price, its open date the UTC date of its open time, its volume the legs' sum, and its unrealized P/L the sum of the legs' stated net profit (`volume × (current price − open price)` for a leg with none). Lots SHALL be grouped per instrument, the resolved catalog ticker or else the report ticker, and numbered by open time within it, lots sharing an open time (at different prices) in report row order: the first R1, the second R2, the third and every later one R3+. A leg missing its open time or open price, or with no parsable volume, SHALL be its own lot with status NO DATA and the reason ("open time or price missing" or "volume missing"), counted in the instrument's open-lot count and numbered after every dated lot. Cash-parking legs form no lot. Open short legs SHALL render as one unsupported row per ticker with their factual figures and no lot, rung or status.

#### Scenario: Split fills merge into one lot

- **WHEN** two long legs of `ABC.DE` both opened at 2026-11-03 09:15:02 UTC at 41.20, with volumes 3 and 2
- **THEN** they form one lot of volume 5, entry 41.20, open date 2026-11-03, rung R1

#### Scenario: Four lots number R1, R2, R3+, R3+

- **WHEN** an instrument holds legs opened at four different times
- **THEN** in open-time order they are R1, R2, R3+ and R3+, and the open-lot count is 4

#### Scenario: Failure — same time, different price stays two lots

- **WHEN** two legs share ticker and open time but open at 41.20 and 41.25, the 41.25 leg listed first in the report
- **THEN** they form two lots, numbered R1 and R2 in report row order, so the 41.25 lot is R1

#### Scenario: Failure — a leg without an open price

- **WHEN** a long leg has no parsable open price
- **THEN** it is its own lot with status NO DATA and reason "open time or price missing", numbered after the dated lots, and counted in the open-lot count

#### Scenario: Failure — a leg without a parsable volume

- **WHEN** a long leg has an open time and price but no parsable volume
- **THEN** it is its own lot with status NO DATA and reason "volume missing", numbered after the dated lots, and its unrealized P/L is undeterminable

#### Scenario: Failure — a short position is unsupported

- **WHEN** a ticker has open short legs
- **THEN** one unsupported row shows their volume, average open price, current price and unrealized P/L, and no rung or status

### Requirement: Classify each lot's sell status

Each long lot SHALL carry exactly one status, judged from its instrument's `d1` object in the signals artifact:

- **NO DATA**, with its reason: the ticker is unresolved, the catalog symbol is disabled or absent from the artifact, no artifact is loaded, or `sell` or `close` is `null` (reason "insufficient history (<bars> / <sell_min_bars>)" when `bars` is known). A `d1` object missing any of its seven fields, or an enabled symbol whose `bars` is `null`, SHALL read NO DATA with reason "signal data incomplete".
- **SELL**: `sell` is `true` and `close` is strictly above the entry.
- **HOLD (at loss)**: `sell` is `true` and `close` is at or below the entry.
- **KEEP**: `sell` is `false`.

The test SHALL be gross, with no fee or tax. A lot's projected net result is gross `(close − entry) × volume` less, when that gross is positive, income tax of `incomeTaxPct` on it (a losing lot pays no tax and earns no credit), or `longHoldTaxPct` when the days from the lot's open date to the UTC date of `close_time` exceed `longHoldDays`. It SHALL be labelled with the catalog's `quote_currency` and SHALL NOT be converted to another currency. Each lot SHALL show the latest D1 close and its date.

#### Scenario: Profitable lot under the sell condition

- **WHEN** a lot of volume 10, entry 100.00, opened 100 days before `close_time`, has `sell: true` and `close` 110.00 on an EUR instrument
- **THEN** its status is SELL and its projected net result is 94.00 EUR

#### Scenario: Long hold pays the lower rate

- **WHEN** the same lot was opened 400 days before `close_time`
- **THEN** its projected net result is 97.00 EUR

#### Scenario: Failure — exactly 365 days pays the full rate

- **WHEN** the same lot was opened exactly 365 days before `close_time`
- **THEN** its projected net result is 94.00 EUR

#### Scenario: Failure — a close equal to the entry is held

- **WHEN** a lot with entry 100.00 has `sell: true` and `close` 100.00
- **THEN** its status is HOLD (at loss) and no net result is projected

#### Scenario: Failure — no sell condition keeps a winning lot

- **WHEN** a lot with entry 100.00 has `sell: false` and `close` 150.00
- **THEN** its status is KEEP

#### Scenario: Failure — insufficient history and unmatched tickers

- **WHEN** one lot's instrument has `bars: 40` and `sell: null`, and another lot's ticker is unresolved
- **THEN** the first reads NO DATA "insufficient history (40 / 73)" and the second NO DATA "no catalog match"

#### Scenario: Failure — an incomplete d1 object reads NO DATA

- **WHEN** a lot's instrument has a `d1` object with no `recent_buys` field
- **THEN** the lot reads NO DATA "signal data incomplete" and nothing throws

### Requirement: Judge each instrument's ladder as a whole

The open lots on one instrument form its ladder, and the advice SHALL be the ladder's status, judged from its lots. The ladder's net result is the sum of its lots' projected net results, so only winning lots are taxed. Its target is `sellTargetPctPer30Days` percent of its cost `Σ entry × volume` for every full 30 days from its R1 open date to the UTC date of `close_time`.

- **NO DATA**, when any lot reads NO DATA, with that lot's reason, prefixed by its rung ("R2 lot: volume missing") when the ladder holds more than one lot; or, under the sell condition, when a tax setting or `sellTargetPctPer30Days` is invalid, with reason "tax or sell target setting invalid".
- **KEEP**: `sell` is `false`.
- **SELL**: `sell` is `true` and the net result is strictly above the target.
- **HOLD (below target)**: `sell` is `true` and the net result is positive but at or below the target.
- **HOLD (at loss)**: `sell` is `true` and the net result is zero or negative.

A ladder under the sell condition SHALL carry its net result, labelled with the catalog's `quote_currency`, and its target. A ladder SHALL carry its lot count, first and last open dates, volume-weighted average entry, latest D1 close with its date, and the sum of its lots' unrealized P/L.

#### Scenario: A ladder in profit overall sells every rung

- **WHEN** an EUR instrument with `sell: true` and `close` 110.00 holds lots of volume 10 at 100.00 opened 100 days before `close_time` and volume 2 at 120.00 opened 50 days before
- **THEN** the net result is 74.00 EUR (94.00 − 20.00), the target is 37.20 EUR (3% of 1,240.00), and the ladder is SELL though its R2 lot is at a loss

#### Scenario: Tax falls on the winning lot only

- **WHEN** R1 is at −10.00 and R2 at +20.00 gross, both under 30 days old
- **THEN** the net result is 8.80 EUR (20.00 × 0.94 − 10.00) and the ladder is SELL

#### Scenario: Failure — a profit under the time target is held

- **WHEN** one lot of volume 10 at 100.00, opened 100 days before `close_time`, has `sell: true` and `close` 103.00
- **THEN** the net result 28.20 EUR is under the 30.00 EUR target and the ladder is HOLD (below target)

#### Scenario: Failure — a ladder at a loss after tax is held

- **WHEN** a ladder's lots are at +10.00 and −10.00 gross
- **THEN** the net result is −0.60 EUR and the ladder is HOLD (at loss)

#### Scenario: Failure — one lot without data blocks the ladder

- **WHEN** a ladder's R2 lot has no parsable volume
- **THEN** the ladder reads NO DATA "R2 lot: volume missing"

### Requirement: Treat cash-parking positions as cash

An open long leg whose report ticker equals an entry of `cashParkingTickers`, or resolves to one, SHALL be treated as cash: it forms no lot, gets no status and never appears in Buy signals today. **Available cash** SHALL be the report's free cash plus the parking legs' stated value (`volume × current price` for a leg with none). Account equity SHALL stay as the parser derives it, since it already includes them. When a parking leg has neither a value nor a current price, available cash SHALL be undeterminable with that reason.

#### Scenario: Parking adds to available cash only

- **WHEN** free cash is 250.00 EUR, an `XEON.DE` leg is valued at 4,750.00 EUR and Account equity is 20,000.00 EUR
- **THEN** available cash is 5,000.00 EUR, equity stays 20,000.00 EUR, and no `XEON.DE` lot is listed

#### Scenario: Failure — an empty list parks nothing

- **WHEN** `cashParkingTickers` is empty
- **THEN** an `XEON.DE` leg is an ordinary lot and available cash equals free cash

#### Scenario: Failure — a parking leg with no value

- **WHEN** a parking leg has no value and no current price
- **THEN** available cash is undeterminable with reason naming the ticker, and no row is flagged or cleared as cash short

### Requirement: List buy signals within the freshness window and size the next lot

The Buy signals today list SHALL hold every enabled catalog symbol whose `instrument_type` is in `buyInstrumentTypes`, that is not a parking ticker and whose `d1.recent_buys[0].bars_ago` is below `freshnessBars`. The window counts the instrument's own D1 bars back from its newest complete bar, not calendar days. A `d1` object missing a v2 field SHALL NOT produce a row, and nothing SHALL throw. Each row SHALL show:

- the signal date (UTC date of `recent_buys[0].time`) and the date of `close_time`, marked **stale** when that `close_time` is more than 3 calendar days earlier than the newest `close_time` across the artifact's `d1` objects;
- **bought** when a lot on that instrument opened on or after the signal date;
- the next rung from the instrument's open-lot count `k`: R1, R2 or R3+ for `min(k, 2)` = 0, 1 or 2;
- the amount `lotEquityPct / 100 × equity × rungMultipliers[min(k, 2)]` in EUR, to the cent;
- indicative units, the amount over `close` rounded down to two decimals, only when `quote_currency` is EUR; otherwise the quote currency is named instead;
- **cash short** when the amount exceeds available cash, each row judged alone.

An enabled symbol of an allowed type with `d1.status` `insufficient-history` SHALL be listed as "insufficient history (<bars> / <buy_min_bars>)". With equity undeterminable, rows SHALL still list date, bought mark and next rung, but no amount, units or cash flag, and the tab SHALL state the reason.

#### Scenario: Rung multipliers size the next lot

- **WHEN** Account equity is 20,000.00 EUR and an instrument with a fresh signal holds 0, 1 and then 3 open lots
- **THEN** its row reads R1 500.00 EUR, then R2 812.50 EUR, then R3+ 1,312.50 EUR

#### Scenario: Boundary — the window edge

- **WHEN** `freshnessBars` is 3 and two instruments' newest signals have `bars_ago` 2 and 3
- **THEN** the first is listed and the second is not

#### Scenario: Failure — a series that stopped receiving bars is marked stale

- **WHEN** the newest `close_time` across the artifact is 2026-12-24, and two listed instruments have `close_time` 2026-11-20 and 2026-12-21
- **THEN** the first row is marked stale and the second is not

#### Scenario: Failure — a d1 without recent_buys is not listed

- **WHEN** an enabled symbol of an allowed type has a `d1` object with no `recent_buys` field
- **THEN** it is not listed and no other row changes

#### Scenario: Bought mark from the lot's open date

- **WHEN** a signal is dated 2026-12-02 and lots opened on 2026-12-02 and 2026-12-01
- **THEN** the row is marked bought, and with only the 2026-12-01 lot it is not

#### Scenario: Failure — cash short and non-EUR units

- **WHEN** a USD-quoted instrument's R1 amount is 500.00 EUR and available cash is 400.00 EUR
- **THEN** the row is flagged cash short and shows no units, naming USD

#### Scenario: Failure — excluded types and parking

- **WHEN** a CFD symbol and `XEON.DE` both carry fresh signals
- **THEN** neither is listed

#### Scenario: Failure — insufficient history and undeterminable equity

- **WHEN** an allowed symbol has `bars: 900`, and equity is undeterminable for a symbol with a fresh signal
- **THEN** the first reads "insufficient history (900 / 1505)", and the second lists date, bought mark and next rung with no EUR figure, the tab stating why
