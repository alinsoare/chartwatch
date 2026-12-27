# account-benchmark Specification

## Purpose
Measures the account's money-weighted return (XIRR) from the deposits and withdrawals in an imported report. Any figure that cannot be established reads as undeterminable with its reason rather than as a number — all computed client-side.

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
- **THEN** the account XIRR is undeterminable with reason "report does not start at the account's first deposit", not +156.66 %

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
