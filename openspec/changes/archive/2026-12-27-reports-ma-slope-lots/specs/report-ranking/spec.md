## MODIFIED Requirements

### Requirement: Hold ranking constants in the page's settings module

Every ranking constant SHALL live in the page's single settings module, with no settings user interface in this version. Shipped values SHALL be: a velocity reference of 0.002 per day for `ETF`, `ETN`, `ETC`, and `STOCK` with `CFD` uncalibrated; velocity weight 0.55 and win-rate weight 0.45; full confidence at 5 trades; and semaphore thresholds of −8 % open drawdown for amber, −15 % for red, and a 60 % minimum win rate for green. There SHALL be no watch-list cap.

#### Scenario: Shipped values apply

- **WHEN** the page is loaded as shipped
- **THEN** rankings use the values above, and no control on the page lets a visitor alter them

#### Scenario: Failure — the watch list is gone

- **WHEN** rankings are computed for any report
- **THEN** the result carries no watch list and the settings carry no watch-list cap

## REMOVED Requirements

### Requirement: Build a watch list scoped by rating alone, capped

**Reason**: The Watch list tab is replaced by Buy signals today, which lists fresh MA slope buy signals instead of green-rated instruments without a position.

**Migration**: See "List buy signals within the freshness window and size the next lot" in `report-lots`; the ranking table and its signals are unchanged.
