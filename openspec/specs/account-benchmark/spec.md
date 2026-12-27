# account-benchmark Specification

## Purpose
Measures the account's money-weighted return (XIRR) from the deposits and withdrawals in an imported report, and the return the same flows would have earned in VWCE.DE at its published daily closes, so the account can be judged against simply holding the index. Any figure that cannot be established reads as undeterminable with its reason rather than as a number — all computed client-side.

## Requirements

### Requirement: Take the account's external cash flows from the Cash Operations rows

The system SHALL take as the account's external cash flows exactly the Cash Operations rows whose type contains `deposit` or `withdraw`, matched case-insensitively, each with its signed `Amount` as stated (deposits positive, withdrawals negative) and dated by the UTC calendar date of its `Time`. Every other row type — stock purchases and sales, taxes, interest, dividends, fees — SHALL be excluded, since it is a return or cost inside the account, not money moved in or out of it. The flows SHALL be computed from the parsed report (fresh or restored from cache) and SHALL NOT depend on the category filter.

The flows SHALL be **undeterminable**, with the stated reason, when:

- no row is a deposit ("no deposits in the report"), whether or not there are withdrawals;
- a deposit or withdrawal row has no parsable `Time` or no parsable `Amount` ("deposit or withdrawal row without a date or amount"), rather than skipping that row;
- any Cash Operations row is dated strictly before the earliest deposit ("report does not start at the account's first deposit"), since the report then omits an opening balance;
- any open leg or closed trade has an open time dated strictly before the earliest deposit ("report does not start at the account's first deposit"), since a position cannot predate the money that bought it in a full-history report.

#### Scenario: Only deposits and withdrawals are external flows

- **WHEN** a report's Cash Operations rows are `Deposit` +2000.00 on 2025-03-03, `Stock purchase` −500.00 on 2025-03-04, `RO tax` −0.25 on 2025-03-05, `Free funds interest` +1.20 on 2025-03-31 and `Withdrawal` −300.00 on 2025-04-01
- **THEN** the external flows are exactly +2000.00 dated 2025-03-03 and −300.00 dated 2025-04-01

#### Scenario: Type match ignores case

- **WHEN** a row's type is `IKE DEPOSIT`
- **THEN** it is an external flow

#### Scenario: Failure — no deposits

- **WHEN** a report's Cash Operations rows contain no deposit or withdrawal
- **THEN** the flows are undeterminable with reason "no deposits in the report", and no XIRR is computed from them

#### Scenario: Failure — a deposit without a date is not skipped

- **WHEN** one of two `Deposit` rows has an empty `Time` cell
- **THEN** the flows are undeterminable with reason "deposit or withdrawal row without a date or amount", not computed from the other deposit alone

#### Scenario: Failure — a position opened before the first deposit

- **WHEN** the as-of date is 2025-12-01 and Account equity is 16,000.00, the Cash Operations rows are `Deposit` +10,000.00 on 2025-06-02 and `Stock purchase` −500.00 on 2025-06-03, and an open leg was opened on 2024-03-01
- **THEN** the account XIRR, the Benchmark XIRR and the gap are undeterminable with reason "report does not start at the account's first deposit", not an account XIRR of +156.66 % and a gap of +5,500.00 EUR

#### Scenario: Failure — report starts after the first deposit

- **WHEN** the earliest Cash Operations row is a `Stock purchase` on 2025-02-10 and the earliest `Deposit` is on 2025-02-12
- **THEN** the flows are undeterminable with reason "report does not start at the account's first deposit"

### Requirement: Compute the account's money-weighted return (XIRR)

The system SHALL compute the account's XIRR as the annual rate `r` solving `Σ CFᵢ × (1 + r)^(−dᵢ / 365) = 0`, where each deposit is a negative cash flow, each withdrawal a positive one, the report's Account equity is a positive cash flow on the as-of date, and `dᵢ` is the number of calendar days from the earliest flow's date. Flows on the same date SHALL simply add. The rate SHALL be searched within −99.99 % to +10 000 % and found to within 1e-9; a real result of zero SHALL be reported as 0 %, not as undeterminable.

The account XIRR SHALL be **undeterminable**, with the stated reason, when the external flows are undeterminable (their reason), when the report has no parsable as-of date ("report has no as-of date"), when Account equity is undeterminable (the parser's equity reason, or "account equity is undeterminable" when the parser states none), when the earliest flow is dated on or after the as-of date ("less than one day between the first deposit and the as-of date"), or when no rate in the search range solves the equation ("no rate solves the flows"). It SHALL never be shown as 0 % in any of these cases.

#### Scenario: One deposit over one year

- **WHEN** the only external flow is a deposit of 1000.00 on 2025-01-02 and Account equity on the as-of date 2026-01-02 is 1100.00
- **THEN** the account XIRR is 10.00 % to two decimals

#### Scenario: Two deposits

- **WHEN** deposits of 1000.00 are dated 2025-01-02 and 2026-01-02 and Account equity on the as-of date 2027-01-02 is 2310.00
- **THEN** the account XIRR is 10.00 % to two decimals

#### Scenario: Flat account is zero, not undeterminable

- **WHEN** the only flow is a deposit of 1000.00 on 2025-01-02 and Account equity on 2026-01-02 is 1000.00
- **THEN** the account XIRR is 0.00 %

#### Scenario: Failure — equity undeterminable

- **WHEN** the report's Account equity is undeterminable because the Open Positions sheet has no open-position-value header
- **THEN** the account XIRR is undeterminable with that same reason

#### Scenario: Failure — no elapsed time

- **WHEN** the only deposit is dated on the as-of date
- **THEN** the account XIRR is undeterminable with reason "less than one day between the first deposit and the as-of date"

#### Scenario: Failure — no solving rate

- **WHEN** the only flow is a deposit of 1000.00 on 2025-01-02 and Account equity on 2026-01-02 is −50.00
- **THEN** the account XIRR is undeterminable with reason "no rate solves the flows"

### Requirement: Compute the Benchmark XIRR from published VWCE.DE daily closes

The system SHALL compute the **Benchmark XIRR** from the same external flows had each deposit bought, and each withdrawal sold, VWCE.DE units at that flow date's close, with the holding valued at the as-of date's close; the rate SHALL be solved exactly as the account XIRR, with the benchmark value in place of Account equity. A date's close SHALL be the close of the last **completed** daily candle dated on or before it in `data/candles/VWCE.DE/d1.json`, a candle's date being the UTC calendar date of its `time` (epoch seconds). The candles SHALL be cached together with the `generated_utc` of the `data/catalog.json` fetched in the same automatic data check (their **snapshot stamp**), and a candle SHALL count as completed only when its date is strictly before the UTC date of that stamp; a candle dated on or after it is a forming session and SHALL be ignored. Kept candles SHALL keep their own stamp when a later check replaces only the catalog and signals. A deploy between the candles fetch and the catalog fetch can leave the stamp later than the candles' build; that race is accepted, as it is today. Candles cached before this change keep the scan-bars stamp they were cached with. The system SHALL also expose the benchmark's terminal value and the **gap** — Account equity minus the benchmark's terminal value, in EUR. The benchmark ticker and the close-gap limit (7 calendar days) SHALL come from the settings module; the ticker labels the fixed published file `data/candles/VWCE.DE/d1.json` in the benchmark's reasons, and the fetched path and the dashboard labels stay `VWCE.DE` whatever its value.

The Benchmark XIRR and benchmark value SHALL be **undeterminable**, with the stated reason, when the external flows are undeterminable, when the report has no parsable as-of date ("report has no as-of date"), when the settings carry an empty benchmark ticker or a close-gap limit that is not a finite non-negative number ("benchmark settings missing"), when no candle payload has been loaded or it is not a list of candles with finite positive closes ("benchmark closes unavailable"), when the cached candles carry no parsable snapshot stamp ("benchmark snapshot time unknown"), when a flow date or the as-of date precedes the first candle ("VWCE.DE closes start <first candle date>"), when the last candle on or before a flow date or the as-of date is more than the close-gap limit earlier ("no VWCE.DE close within 7 days before <date>"), when a withdrawal needs more units than the benchmark holds at that date ("benchmark holding cannot cover the withdrawal on <date>"), or when the elapsed-time or solving conditions of the account XIRR fail. Account equity being undeterminable SHALL NOT make the Benchmark XIRR undeterminable. The gap SHALL be undeterminable whenever either Account equity or the benchmark value is.

#### Scenario: Account behind the benchmark

- **WHEN** the only flow is a deposit of 1000.00 on 2025-01-02, VWCE.DE closes at 100.00 on 2025-01-02 and at 110.00 on 2026-01-02, and Account equity on the as-of date 2026-01-02 is 1050.00
- **THEN** the account XIRR is 5.00 %, the Benchmark XIRR is 10.00 %, the benchmark value is 1100.00 EUR and the gap is −50.00 EUR

#### Scenario: Weekend deposit takes the previous session's close

- **WHEN** a deposit is dated Saturday 2025-01-04 and the candles hold 2025-01-03 (close 101.00) and 2025-01-06 (close 99.00)
- **THEN** the deposit buys units at 101.00

#### Scenario: A forming as-of candle is not a close

- **WHEN** the as-of date is 2026-12-08, the catalog `generated_utc` fetched with the candles is 2026-12-08T15:00:00Z, and the candles hold 2026-12-07 (close 110.00) and 2026-12-08 (close 100.00)
- **THEN** the as-of close is 110.00, from 2026-12-07; the 2026-12-08 candle is ignored

#### Scenario: Failure — no snapshot time

- **WHEN** candles are cached with no parsable stamp, because the catalog of their check carried no `generated_utc`
- **THEN** the Benchmark XIRR and the gap are undeterminable with reason "benchmark snapshot time unknown", and the account XIRR is still computed

#### Scenario: Failure — kept candles keep their own stamp

- **WHEN** candles were cached with stamp 2026-12-08T15:00:00Z and hold a 2026-12-08 candle, and a later check on 2026-12-09 refreshes the catalog (stamp 2026-12-09T15:00:00Z) while its candles fetch fails
- **THEN** the kept candles are still judged against 2026-12-08, so their 2026-12-08 candle stays ignored as forming

#### Scenario: Failure — candles cached before this change keep their stamp

- **WHEN** a record cached before this change holds candles stamped with a scan-bars `generated_utc` and no signals artifact
- **THEN** the benchmark is computed against that stamp until a new check replaces the candles

#### Scenario: Equity undeterminable still yields the benchmark

- **WHEN** Account equity is undeterminable and the flows and closes are complete
- **THEN** the Benchmark XIRR and benchmark value are computed, while the account XIRR and the gap are undeterminable

#### Scenario: Failure — closes not loaded

- **WHEN** no VWCE.DE candle payload has been fetched or cached yet, or the cached payload has no `candles` array
- **THEN** the Benchmark XIRR and the gap are undeterminable with reason "benchmark closes unavailable", and the account XIRR is still computed

#### Scenario: Failure — deposit before the ETF's history

- **WHEN** a deposit is dated 2019-01-10 and the first candle is dated 2019-07-25
- **THEN** the Benchmark XIRR is undeterminable with reason "VWCE.DE closes start 2019-07-25"

#### Scenario: Failure — gap in the closes

- **WHEN** a deposit is dated 2025-01-20 and the last candle on or before it is dated 2025-01-09
- **THEN** the Benchmark XIRR is undeterminable with reason "no VWCE.DE close within 7 days before 2025-01-20"

#### Scenario: Failure — withdrawal larger than the benchmark holding

- **WHEN** a deposit of 1000.00 buys 10 units at 100.00 and a withdrawal of 600.00 is dated on a day VWCE.DE closes at 50.00
- **THEN** the Benchmark XIRR is undeterminable with reason "benchmark holding cannot cover the withdrawal on <that date>", and no negative holding is valued
