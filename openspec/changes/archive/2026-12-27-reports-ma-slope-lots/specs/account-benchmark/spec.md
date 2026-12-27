## MODIFIED Requirements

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
