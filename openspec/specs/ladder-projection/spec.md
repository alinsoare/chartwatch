# ladder-projection Specification

## Purpose
Projects an averaging-down ladder (three rungs sized as percentages of Account equity) for every open long position from an imported report, with net-of-tax take-profit targets on every rung, a time-escalating floor, plan-state and reached/pending classification, a position-sizing cap, a ladder budget, and an automatic on-load/on-import screener confirmation for the next-rung recommendation — all computed client-side from the imported report plus the page's settings module.

## Requirements

### Requirement: Define the ladder schedule and strategy constants in one settings module

The system SHALL hold every ladder and strategy constant in a single settings module shipped with the page; there SHALL be no settings user interface in this version. The shipped values SHALL be: three rungs R1–R3 sized at 8 % / 13 % / 21 % of Account equity, trigger percentages (drawdown from the base price at which the rung becomes eligible) −23.6 % / −38.2 % for R2–R3, net-after-tax take-profit rates 8 % / 5 % / 3 %, a tax rate of 10 %, a minimum net profit of 15 EUR, an escalation step of 1 % per 30-day period, an instrument equity cap of 33 %, an ATR period of 14 and multiplier of 2.5 for the trailing exit, and the benchmark ticker `VWCE.DE` with a close-gap limit of 7 calendar days. The maximum ladder budget SHALL be the last rung's cumulative amount (42 % of Account equity), derived rather than configured. Changing a value in the module SHALL change every downstream figure with no other edit.

#### Scenario: Shipped values apply

- **WHEN** the page is loaded as shipped
- **THEN** ladders are projected using the schedule above, and no control on the page lets a visitor alter it

#### Scenario: Cumulative amounts derive from rung amounts

- **WHEN** the shipped percentages are in force and Account equity is 10,000.00 EUR
- **THEN** R3's cumulative invested amount and the maximum ladder budget are both 4200 EUR

#### Scenario: Failure — no fixed euro schedule remains

- **WHEN** the settings module's default settings are read
- **THEN** they carry no fixed EUR rung amounts and no configured ladder budget, so no ladder can be sized without Account equity

### Requirement: Anchor every time-dependent figure to the report's as-of date

Every figure that depends on "now" — holding period, escalation periods, ladder age — SHALL be measured to the imported report's own as-of date (the end of the report period stated in the workbook), not to the moment the page is viewed, so that time-based figures stay consistent with the report's frozen current prices and do not drift between visits to the same cached report. Screener staleness is the one exception: it concerns the screener payload's age and SHALL be measured against wall-clock time.

#### Scenario: Reload does not age the ladder

- **WHEN** a cached report is reopened a week after it was imported
- **THEN** every ladder's age and periods-held are the same as on the day of import

#### Scenario: Screener age uses wall-clock time

- **WHEN** the cached screener payload is older than the staleness threshold at the moment the page is viewed
- **THEN** every ticker resolves to stale, regardless of the report's as-of date

### Requirement: Group open legs by ticker and direction

The system SHALL group open legs by the combination of ticker and trade direction, so that each group holds legs of one instrument in one direction and produces its own ladder state. A leg whose direction cannot be determined SHALL be grouped as long, and the assumption SHALL be surfaced on that ladder rather than applied silently.

#### Scenario: Long and short legs on one ticker

- **WHEN** one ticker has both long and short open legs
- **THEN** two ladder states are produced, one per direction

#### Scenario: Unknown direction is assumed long and flagged

- **WHEN** an open leg's direction is unknown
- **THEN** it is grouped with long legs and the ladder carries an assumed-direction note

### Requirement: Compute blended average and infer the active rung per ticker

For each ticker's open long legs, the system SHALL compute a volume-weighted blended average open price, the total invested amount, and the base price (the oldest open leg's open price), and SHALL infer the **active rung** as the deepest rung whose cumulative invested amount the ladder's total invested capital has reached, walking legs in open-time order. An invested amount SHALL count as **reaching** a rung's cumulative amount when it equals or exceeds it, or when the remaining shortfall to it is strictly less than the price of one share at the current price; when the current price is unknown, only an invested amount equal to or above the cumulative amount reaches it.

#### Scenario: Below the first tier still reports R1

- **WHEN** a ladder's invested capital has not reached R2's cumulative tier
- **THEN** its active rung is reported as R1

#### Scenario: A whole-share buy short of the tier by less than one share reaches the rung

- **WHEN** under the shipped settings and Account equity of 10,000.00 EUR a ladder's base leg is 80 shares at 10 (800 EUR), R2 was bought as 171 whole shares at 7.6 (1299.60 EUR, leaving 0.40 EUR short of R2's 2100 EUR tier), and the current price is 7.6
- **THEN** the active rung is R2, the anchor drawdown is −24 %, R2 is not recommended again, and R3 is not recommended at 7.6

#### Scenario: A shortfall of at least one share keeps the lower rung

- **WHEN** the same base leg is followed by 170 shares at 7.6 (1292.00 EUR, 8.00 EUR short of 2100 EUR) and the current price is 7.6, past R2's −23.6 % trigger
- **THEN** its active rung is R1 and R2 is recommended with an 8.00 EUR shortfall

#### Scenario: Unknown current price uses the exact tier

- **WHEN** a ladder's current price is unknown and its invested amount is below R2's cumulative amount by any amount
- **THEN** its active rung is R1

#### Scenario: Failure — undeterminable sizing infers no active rung

- **WHEN** a long ladder's rung sizing is undeterminable
- **THEN** it reports no active rung, rather than R1 or any rung inferred from a zero or default amount

### Requirement: Derive each rung's gross price move from its net take-profit rate

Each rung's net-after-tax take-profit rate SHALL be converted to a gross price-move percentage using the configured tax rate, at full precision, so the exit price yields the stated net return after tax on the gain.

#### Scenario: Gross move derived from net rate and tax rate

- **WHEN** a rung's net rate is 5 % and the tax rate is 10 %
- **THEN** its derived gross price move is 5 % / (1 − 10 %) ≈ 5.56 %

### Requirement: Escalate every rung's net take-profit target with the holding period

Every rung's net-after-tax target SHALL resolve to an **effective rate** of `max(configured_net_rate, floor_step × periods_held)`, where `periods_held = max(1, ceil(days_held / period_days))` and `days_held` is measured from the ladder's oldest open leg to the report's as-of date. Rounding SHALL be upward, so any part of a period counts as a whole one. Every downstream figure for that rung (gross move, exit price, net/gross EUR results, reached/pending classification, floor judgment, trailing level) SHALL use the effective rate once the floor exceeds the configured one. A zero `floor_step` SHALL disable escalation entirely. Adding a leg or partially closing a ladder SHALL NOT reset the holding period as long as a leg from the original entry remains open; when the oldest remaining leg changes, the period SHALL be measured from the oldest leg still open. The system SHALL expose, per rung, whether its effective rate exceeds its configured rate, and per ladder, its `periods_held`.

#### Scenario: Floor raises a low-rate rung after one period

- **WHEN** a ladder's first entry was opened 100 days before the report's as-of date under the shipped schedule
- **THEN** `periods_held` is 4, the floor is 4 %, R3 is escalated from its configured 3 % to 4 %, and R1's 8 % and R2's 5 % are unchanged and not marked as escalated

#### Scenario: Any part of a period counts

- **WHEN** a ladder has been held 31 days at 30-day periods
- **THEN** `periods_held` is 2

#### Scenario: Escalation is disabled by a zero step

- **WHEN** the escalation step is 0
- **THEN** every rung's effective rate equals its configured rate, unaffected by holding time

#### Scenario: Failure — an as-of date before the oldest leg still counts one period

- **WHEN** a ladder's oldest leg is dated after the report's as-of date
- **THEN** `periods_held` is 1, never 0 or negative, and no rung is escalated

### Requirement: Derive each rung's blended average from the position held and the rung's cumulative amount

For each rung the system SHALL derive the blended average price that rung's exit is priced on, in one of three ways determined by the rung's position relative to the active rung:

1. A rung **below** the active rung SHALL be priced on the **pure staged plan**: rung *k*'s planned entry price is the base price reduced by rung *k*'s configured trigger percentage, its planned share count is its entry amount divided by that entry price, and the plan's blended average at rung *k* is the cumulative planned amount through *k* divided by the cumulative planned shares through *k*. The ladder's actual legs SHALL NOT enter this derivation.
2. The **active** rung SHALL be priced on the **position held today**: the ladder's current blended average, current total shares, and actual invested amount.
3. A rung **above** the active rung SHALL be priced on the ladder's **actual legs topped up** to that rung's cumulative amount: for each unfunded rung *j* from the rung after the active one through *k*, the top-up amount is rung *j*'s cumulative amount less the amount committed so far, bought at rung *j*'s configured trigger price; the blended average is the resulting total amount divided by the resulting total shares.

A ladder that has followed the plan exactly SHALL have all three derivations agree with the pure staged plan. A ladder with no base price or no legs SHALL produce no projections rather than figures computed against zero.

#### Scenario: Rung above the active one depends on the position held

- **WHEN** two ladders are both on R2 but hold different amounts and averages
- **THEN** their R3 exit prices differ, because each is the held position topped up to R3's cumulative amount

#### Scenario: On-plan ladder matches the staged plan

- **WHEN** a ladder's legs were bought exactly at each rung's trigger price for exactly each rung's amount
- **THEN** every rung's derived blended average equals the pure staged plan's

### Requirement: Estimate the net profit of every projected level

For every level the system SHALL estimate the net profit in EUR after applying the tax rate once to the gross gain implied by the exit price; a loss SHALL NOT be reduced by the tax rate. For a non-active rung the gross gain SHALL be measured against that rung's cumulative invested amount on the share count its blended average was derived from; for the active rung, against the ladder's actual invested amount on the current shares. Because the gross rate is derived at full precision, a non-active rung's net figure SHALL equal its effective net rate applied to its cumulative amount — 64.00, 105.00 and 126.00 EUR for R1–R3 under the shipped schedule with Account equity of 10,000.00 EUR and no escalation.

#### Scenario: Plan net figure equals rate times cumulative amount

- **WHEN** R3 is a non-active rung with no escalation under the shipped schedule and Account equity of 10,000.00 EUR
- **THEN** its projected net profit is 126.00 EUR (3 % of 4200 EUR)

#### Scenario: Loss is not taxed

- **WHEN** a level's exit price is below the basis it is priced on
- **THEN** its net result equals its gross result

#### Scenario: Failure — undeterminable sizing estimates no net figure

- **WHEN** a long ladder's rung sizing is undeterminable
- **THEN** no net profit figure is produced for any rung, and none reads as 0.00 EUR

### Requirement: Report each rung's plan state

Each rung SHALL report a **plan state** derived from the ladder's invested amount against that rung's cumulative amount: *filled* when the invested amount reaches it (as defined for active-rung inference, including the one-share tolerance at the current price), otherwise *awaiting trigger* with the trigger price it waits for. The trigger a rung waits for SHALL be that rung's **effective trigger** — the re-anchored trigger the ladder exposes, which equals the ideal trigger when no re-anchoring applies — priced from the base price. A rung awaiting a trigger the current price has already crossed (current price at or below the effective trigger price) SHALL be reported as *due*, distinguishable from one whose trigger is still ahead; a rung whose ideal trigger has been crossed but whose effective trigger has not SHALL be reported as awaiting trigger, not due. The filled rungs SHALL be exactly the active rung and those below it; leg count SHALL NOT determine plan state.

#### Scenario: Leg without committed amount is still awaiting

- **WHEN** a rung's trigger has been crossed and a small leg was bought there, leaving the invested amount short of that rung's cumulative amount by at least the price of one share at the current price
- **THEN** that rung's plan state is awaiting trigger (due), not filled

#### Scenario: Re-anchored next rung past its ideal trigger is not due

- **WHEN** under the shipped settings and Account equity of 10,000.00 EUR a long ladder holds, in open-time order, 80 shares at 10 (base) and 200 shares at 6.5 (active rung R2, anchor drawdown −35 %, R3 effective trigger −49.6 %), and the current price is 6.0 (drawdown −40 %, past R3's ideal −38.2 %)
- **THEN** R3's plan state is awaiting trigger, not due, and the ladder has no recommendation

#### Scenario: Re-anchored next rung becomes due at its effective trigger

- **WHEN** the same ladder's current price falls to 5.0, at or below the base price times (1 − 0.496)
- **THEN** R3's plan state is due

#### Scenario: Failure — unknown current price is never due

- **WHEN** a ladder's current price is unknown and a rung above its active rung is unfunded
- **THEN** that rung's plan state is awaiting trigger, not due

### Requirement: Classify the active rung's level as reached or pending

The system SHALL classify the active rung's current-position projection as *reached* when the current price is at or above its exit price and *pending* otherwise, as an explicit property; for a reached projection it SHALL also expose how far past the exit price the current price is. Non-active rungs SHALL NOT be classified reached/pending — they carry a plan state instead. The classification SHALL be independent of the minimum-net-profit judgment.

#### Scenario: Reached but below floor

- **WHEN** the current price exceeds the active rung's exit price but the projected net profit is below the minimum net profit
- **THEN** the level is reached and the floor flag is raised, both at once

### Requirement: Project the after-tax result of selling at the current price

For each projecting ladder the system SHALL compute a sell-now projection: the gross unrealized result of exiting the whole position at the current price, the net result after tax on a gain (a loss not reduced), and whether that net result meets the minimum net profit.

#### Scenario: Sell-now on an underwater ladder

- **WHEN** a ladder's current price is below its blended average
- **THEN** its sell-now net result equals its gross result and does not meet the minimum net profit

### Requirement: Judge the minimum net profit floor at the active rung's exit target

The system SHALL raise a ladder-level compliance flag when the net profit projected at the active rung's exit target — its effective net rate priced on the current blended average and measured against the actual invested amount — falls below the configured minimum net profit in EUR. The floor SHALL NOT be scaled by rung or ladder size, and no non-active rung's plan figure nor the sell-now projection SHALL substitute for this judgment.

#### Scenario: Small R1 fails the floor

- **WHEN** a ladder holds 120 EUR on R1 at its 8 % net target
- **THEN** its projected net profit of 9.60 EUR is below the 15 EUR floor and the flag is raised

#### Scenario: R1 at full size passes the floor

- **WHEN** a ladder holds R1's full 800 EUR (Account equity 10,000.00 EUR) at its 8 % net target
- **THEN** its projected net profit is 64.00 EUR and no floor flag is raised

#### Scenario: Failure — sell-now does not substitute for the floor

- **WHEN** a ladder holds 120 EUR on R1 and its current price puts its sell-now net result above 15 EUR
- **THEN** the floor flag is still raised, because the projected net at the active rung's target is 9.60 EUR

### Requirement: Flag a ladder over the maximum ladder budget

The system SHALL raise a compliance flag when a ladder's total invested amount exceeds the maximum ladder budget, which is the last rung's cumulative amount.

#### Scenario: Over budget

- **WHEN** a ladder's invested amount is 4300 EUR and Account equity is 10,000.00 EUR (budget 4200 EUR)
- **THEN** the over-budget flag is raised, naming the budget

#### Scenario: Failure — at budget is not flagged

- **WHEN** a ladder's invested amount is exactly 4200 EUR under the same equity
- **THEN** no over-budget flag is raised

### Requirement: Re-anchor unfunded rung triggers to the active rung's actual crossing leg

In addition to each rung's ideal configured trigger, the system SHALL compute a re-anchored trigger derived from the active rung's **anchor drawdown** — the percentage move from the base price of the leg that actually crossed the active rung's cumulative tier. The crossing leg SHALL be the first leg, taking the ladder's legs in open-time order, at which the running cumulative invested amount reaches the active rung's cumulative amount (using the same reaching rule, one-share tolerance included, as active-rung inference); when the active rung is R1 there SHALL be no anchor drawdown and every effective trigger SHALL equal its ideal trigger. For rung `k = active_rung + 1`, the raw re-anchored trigger SHALL be `anchor − delta_k`, where `delta_k` is that rung's ideal-schedule spacing from the rung below it, taken as a positive magnitude in percentage points (R1's absent trigger counting as 0); for rungs further out, spacing SHALL chain forward from the preceding rung's **effective** trigger. A rung's effective trigger SHALL be `min(ideal, raw)` — re-anchoring only ever delays eligibility, never accelerates it.

#### Scenario: Re-anchoring delays, never accelerates

- **WHEN** a ladder's active rung was reached by a single large entry landing near the base price, giving an anchor drawdown near 0
- **THEN** the next rung's effective trigger is its ideal trigger, not a shallower raw re-anchored one

#### Scenario: Slippage pushes the next trigger deeper

- **WHEN** a ladder's active rung R2 was actually funded at −35 %, 11.4 points deeper than R2's ideal −23.6 %
- **THEN** R3's effective trigger is −49.6 %, deeper than its ideal −38.2 % by the same 11.4 points

#### Scenario: R1 ladder keeps ideal triggers

- **WHEN** a ladder holds only its base leg, so its active rung is R1
- **THEN** it reports no anchor drawdown and its effective triggers equal the ideal triggers

#### Scenario: Funding the recommended rung at the current price clears the recommendation

- **WHEN** under the shipped settings and Account equity of 10,000.00 EUR a ladder's base leg is 80 shares at 10, R2 was funded by 200 shares at 6.5 (1300 EUR, −35 %), and the report is regenerated with the current price still 6.5
- **THEN** the active rung is R2, the anchor drawdown is −35 %, the effective triggers are R2 −23.6 % and R3 −49.6 %, and no recommendation is raised

#### Scenario: Next rung is recommended only a further spacing below the funding leg

- **WHEN** the same R2-funded ladder is regenerated with the current price at 5.1 (−49 %), and again at 5.0 (−50 %)
- **THEN** at 5.1 no recommendation is raised, and at 5.0 the recommendation names R3 with a 2100 EUR shortfall

#### Scenario: Failure — the anchor leg is found with the one-share tolerance

- **WHEN** under the shipped settings and Account equity of 10,000.00 EUR a ladder holds, in open-time order, 80 shares at 10, 171 shares at 7.6 (0.40 EUR short of R2's 2100 EUR tier) and 10 shares at 7.0, with the current price 7.0
- **THEN** the anchor leg is the 7.6 leg, the anchor drawdown is −24 % (not −30 %), and R3's effective trigger is −38.6 %

### Requirement: Recommend the next rung only when its own effective trigger is crossed

For every projecting long ladder not on its terminal rung, the system SHALL recommend adding at rung `active_rung + 1` — and only that rung — exactly when the current price has crossed that rung's effective trigger. The recommendation SHALL be suppressed (reported as none, never re-targeted) when the active rung is terminal, when the next rung's effective trigger is not crossed, when the ladder is short or assumed-direction or has no base price or has undeterminable rung sizing, or when the instrument carries a red semaphore signal. The recommendation SHALL carry the tier named, the drawdown, and the EUR shortfall to that rung's cumulative amount.

#### Scenario: Deep drawdown still recommends only the next rung

- **WHEN** a ladder's active rung is R1 and the current price has fallen past R2's and R3's effective triggers
- **THEN** the recommendation names R2, never R3

#### Scenario: No averaging into red

- **WHEN** an instrument's semaphore signal is red
- **THEN** no next-rung recommendation is raised for it, regardless of trigger crossings

#### Scenario: Failure — terminal rung recommends nothing

- **WHEN** a ladder's active rung is R3 and the current price is far below the base price
- **THEN** no recommendation is raised

### Requirement: Get screener confirmation automatically on load and import

The system SHALL run an **automatic screener check** that fetches the site's own published screener scores (`data/screener-scores.json`), instrument catalog (`data/catalog.json`), daily scan bars (`data/scan-bars.json`) and benchmark closes (`data/candles/VWCE.DE/d1.json`) — all as same-origin relative paths, so the same page works on the dev server and on the published site — automatically rather than behind a user-pressed control: once on every page load, unconditionally, whether or not a report is cached or restored, and again after each report import completes successfully. The screener scores feed the next-rung confirmation, the scan bars the exit status, and the closes the benchmark (`account-benchmark`). A load with no cached report SHALL still fetch and cache the payloads, so the data is ready as soon as a report is later imported or restored. The fetched payloads SHALL be cached in the browser so a later load shows the last-checked confirmation, exit status and benchmark immediately while a fresh automatic check runs in the background; a check already in flight SHALL NOT be duplicated by a second trigger (e.g. an import landing while the boot-time check is still running) — the second trigger SHALL join the in-flight check rather than starting a new fetch; if no check is in flight, each trigger (load, import) starts its own new fetch of all four files regardless of how recently the data was last fetched.

A failed fetch of the screener scores or the catalog SHALL fail the check: every previously cached payload stays in place and the failure is reported. A failed or unreadable fetch of the scan bars or the benchmark closes SHALL NOT fail the check: the fresh screener and catalog are applied and cached, the previously cached copy of the failed file stays in place, and the failure is reported naming that file. The payloads the page applies after a check SHALL be the merged set that was cached — fresh files plus kept copies — so a kept copy is what the page shows and what any later cache write (a report import, a filter change) preserves. Outside of these two triggers (page load, and completing an import) and the failure notice's retry, the system SHALL NOT fetch any of the four files — not periodically, and not merely because the user changed the category filter or switched tabs.

#### Scenario: Automatic check on load with no cached report

- **WHEN** the page loads with no cached report
- **THEN** a fetch of all four files still starts automatically, and the result is cached so it is ready to apply once a report is imported or restored

#### Scenario: Automatic check on load with a cached report

- **WHEN** the user reopens the page and a cached report is restored
- **THEN** a fetch of all four files starts automatically, with no control to press

#### Scenario: Automatic check after import

- **WHEN** a report import completes successfully
- **THEN** a fetch of all four files starts automatically for the newly imported report

#### Scenario: Cached confirmation survives a reload

- **WHEN** the page has previously cached payloads and an automatic check is triggered
- **THEN** the last-cached confirmation, exit status and benchmark render immediately, and the display updates in place once the automatic fetch resolves

#### Scenario: Overlapping triggers do not duplicate the fetch

- **WHEN** a report import completes while the boot-time automatic check is still in flight
- **THEN** each of the four files is fetched once, and both triggers observe the same outcome

#### Scenario: Failed check keeps the last good data

- **WHEN** the screener scores or catalog fetch fails
- **THEN** the page reports the failure and every previously cached payload, including scan bars and closes, stays in place

#### Scenario: Failure — failed scan-bars fetch keeps the old bars only

- **WHEN** the scan-bars fetch returns HTTP 404 while the other three succeed
- **THEN** the fresh screener, catalog and closes are cached and applied, the previously cached scan bars stay in place, and the reported failure names `data/scan-bars.json`

#### Scenario: Failure — a kept copy survives into the page and later saves

- **WHEN** after that partial failure the page re-renders and then the user imports a new report
- **THEN** the exit statuses are computed from the kept scan bars, and after the import's cache write the cached record still holds those scan bars

#### Scenario: No implicit fetch

- **WHEN** the user changes the category filter or switches tabs on an already-loaded report
- **THEN** none of the four files is fetched

### Requirement: Resolve an XTB ticker to a screener symbol, confirming suffix aliases by name

The system SHALL resolve a ticker to a screener key by trying, in order: the ticker verbatim in the screener payload's `symbols` map; a catalog entry listing the ticker among its `aliases`; then a same-listing exchange-suffix alias from the table `.FR`→`.PA`, `.NL`→`.AS`, `.BE`→`.BR`, `.PT`→`.LS`, `.UK`→`.L`, `.US`→bare, `.IT`→`.MI`, `.ES`→`.MC`, `.FI`→`.HE`, `.SE`→`.ST`, `.NO`→`.OL`, `.DK`→`.CO`, `.CH`→`.SW`, `.PL`→`.WA`. It SHALL NOT alias across different listings of one security (e.g. `.DE` is never aliased to `.F` or `.DU`).

A suffix-table candidate SHALL be accepted only when the report's instrument name matches the catalog's `name` or `display_name` for that candidate after normalization — lower-casing, stripping punctuation, and stripping legal and fund suffixes (such as Inc, PLC, SA, AG, NV, ETF, UCITS, Acc, Dist) — with the two accepted as matching when identical or when one contains the other. A suffix candidate whose name does not match SHALL be rejected and the ticker treated as absent. The matched screener key and the catalog name it was confirmed against SHALL be exposed for audit.

#### Scenario: Catalog alias wins over the suffix table

- **WHEN** the payload has no `C7A0.DU` key and the catalog lists `C7A0.DU` as an alias of `C7A0.DE`
- **THEN** `C7A0.DU` resolves via `C7A0.DE`, with no name check needed

#### Scenario: Same-listing suffix alias confirmed by name

- **WHEN** the payload has no `BLC.FR` key, `symbols["BLC.PA"]` has a positive score, and the report names the instrument "Believe SA" while the catalog names `BLC.PA` "Believe"
- **THEN** `BLC.FR` resolves to confirmed via `BLC.PA`, with the matched key and name exposed

#### Scenario: Suffix alias rejected on name mismatch

- **WHEN** a suffix-table candidate exists but its catalog name shares nothing with the report's instrument name after normalization
- **THEN** the ticker resolves to unknown with reason absent, and the rejected candidate is not used

### Requirement: Resolve a per-ticker screener confirmation status

A payload older than the configured staleness threshold (18 hours shipped) SHALL cause every ticker to resolve to **stale**. Otherwise a ticker resolves to **unknown** (reason exposed: no-data, absent, not-screened, or insufficient-history), **confirmed** (screened with score ≥ 1), or **not-confirmed** (screened with score 0). The ticker's raw `score` and `marks` (0–3, read as-is, never derived from `reasons` nor substituted by `score`; absent when the entry carries none) and the payload's `generated_utc` SHALL be exposed alongside the status.

#### Scenario: Stale payload overrides every ticker's status

- **WHEN** the fetched payload's `generated_utc` is older than the staleness threshold
- **THEN** every ticker resolves to stale, regardless of its recorded score

#### Scenario: `marks` is independent of `score`

- **WHEN** a ticker's entry has `score` 5 and `marks` 3
- **THEN** the exposed `marks` is 3

### Requirement: Cap an instrument's current market value at 33 % of account equity

The system SHALL flag any instrument whose current market value (sum of its open legs' `volume × current_price`) is at or above 33 % of account equity, as derived by `report-parser`. A next-rung recommendation that would push an instrument past the cap if funded SHALL still be raised, carrying an equity-cap-breach note naming the projected overshoot, rather than being suppressed. When account equity cannot be derived, the cap SHALL report as unenforceable for that report, stating the reason.

#### Scenario: Breach is annotated, not suppressed

- **WHEN** a next-rung recommendation would push an instrument's market value above the 33 % cap if funded
- **THEN** the recommendation is still raised, carrying an equity-cap-breach note naming the EUR overshoot

### Requirement: Aggregate compliance flags per ladder

The system SHALL expose, per ladder, the set of compliance flags: configured trigger hit (the deepest crossed unfunded rung), the next-rung recommendation (separately, naming its tier), minimum-net-profit floor failing at the active rung's target, over maximum ladder budget, equity-cap breach, assumed direction, no-averaging-into-red, and undeterminable rung sizing.

#### Scenario: Trigger hit and recommendation are separate flags

- **WHEN** a ladder on R1 has its price past R3's trigger
- **THEN** the trigger-hit flag names R3 and the recommendation flag names R2

#### Scenario: Failure — undeterminable sizing carries only its own projection flag

- **WHEN** a long ladder's rung sizing is undeterminable
- **THEN** its flags include `rung-sizing-undeterminable` and no trigger-hit, recommendation, floor or over-budget flag

### Requirement: Mark short positions as unsupported by the ladder rules

Open short legs SHALL be surfaced with their factual figures (volume, average open price, current price, unrealized P/L) but SHALL produce no rung, trigger, take-profit projection, escalation, or recommendation, since the ladder rules are long-only. The unsupported state SHALL be distinguishable from a blank/missing value.

#### Scenario: Short position surfaced without projection

- **WHEN** an open leg's direction is short
- **THEN** its factual figures are shown, and its rung/trigger/take-profit fields are marked unsupported rather than blank

### Requirement: Backtest the ladder with an optional MACD exit confirmation

The backtest harness `tools/ladder_backtest.mjs` SHALL project its ladders on its own pinned static schedule — rung amounts 300 / 500 / 800 / 1300 EUR, triggers −23.6 % / −38.2 % / −61.8 %, net take-profit rates 8 % / 5 % / 3 % / 2 % — held in a module of the harness, not in the page's settings module, with every other constant taken from the page's settings module; it reproduces the static-rung reference and SHALL NOT need Account equity. It SHALL accept an optional seventh positional argument `exitMode`, after `startDate`: `tp` (the default when omitted) or `tp-macd`. Under `tp` it SHALL close a ladder on the first day the active rung is TP reached. Under `tp-macd` it SHALL close a ladder only on a day where the active rung is TP reached **and** the MACD exit event fires in the score computed from the bars up to and including that day (the same as-of scoring the entry gate uses); a TP-reached day without the event SHALL keep the ladder open, and rung adds, the forced close at end and every other rule SHALL be unchanged. An as-of score that is not screened SHALL count as no exit event.

The JSON output SHALL carry `exitMode` naming the mode that ran. A run with `exitMode` omitted SHALL produce the same JSON as the committed golden output, for the same arguments and bars. An unrecognized `exitMode` value SHALL be refused with a usage message on stderr and a non-zero exit, rather than silently falling back.

#### Scenario: Default run is unchanged and labelled

- **WHEN** the harness runs on the fixture with `exitMode` omitted and the golden argument tuple (ticker `SYNTH`, maxEntries `10`, signal `monday`, closeAtEnd `0`, startDate `2026-01-01`), after the page's settings module has moved to equity-relative rungs
- **THEN** the output carries `exitMode: "tp"` and, with that field removed, equals `tests/fixtures/ladder_backtest/default.json`

#### Scenario: MACD exit mode closes only on a confirmed day

- **WHEN** the harness runs the same fixture with `exitMode` `tp-macd`
- **THEN** the output carries `exitMode: "tp-macd"`, and for every entry with status `success` its close date is a day on which the active rung was TP reached and `scoreInstrument()` on the bars up to that day reports `macdExit: true`

#### Scenario: Failure — an unknown exit mode is refused

- **WHEN** the harness is run with `exitMode` `macd-only`
- **THEN** it exits non-zero, writes a usage message naming `tp` and `tp-macd` to stderr, and prints no JSON result

### Requirement: Size every rung as a percentage of Account equity

Each rung's entry amount SHALL be its configured percentage of the imported report's **Account equity** (free cash plus open position value at the as-of date, per `report-parser`), at full precision: 8 %, 13 % and 21 % for R1–R3 under the shipped settings. The amounts SHALL be resolved again from each report's equity, so a new import or a settings change resizes every ladder with no other edit. A rung's **cumulative invested amount** SHALL be the sum of the entry amounts of rungs 1 through that rung — 8 %, 21 % and 42 % of Account equity — derived, not configured separately. Because the tiers move with equity, the same legs MAY read as a lower active rung under a higher equity and a higher one under a lower equity; the result SHALL depend only on the report's legs, current prices and equity, so the same report always projects the same rungs.

When Account equity is undeterminable, absent, or not positive, the system SHALL NOT size rungs from any other figure: every long ladder SHALL be reported as having **undeterminable rung sizing**, carrying the `rung-sizing-undeterminable` flag and the reason (the parser's equity reason, "account equity is undeterminable" when the parser states none, or "account equity is not positive"), together with its factual figures (legs, invested amount, blended average, market value, current price, unrealized result) and its non-projection flags (`assumed-direction` when its direction was assumed, `equity-cap-unenforceable` when equity is undeterminable), and SHALL produce no take-profit level, plan state, recommendation, active rung or exit status. Short ladders are unaffected.

#### Scenario: Amounts follow equity

- **WHEN** a report's Account equity is 10,000.00 EUR under the shipped settings
- **THEN** the rung amounts are 800, 1300 and 2100 EUR and the cumulative amounts 800, 2100 and 4200 EUR

#### Scenario: A new report resizes the rungs

- **WHEN** the same ladder legs are projected against Account equity of 20,000.00 EUR instead of 10,000.00 EUR
- **THEN** every rung amount and cumulative amount doubles

#### Scenario: Higher equity can demote a funded ladder

- **WHEN** a ladder holds 80 shares at 10 and 200 shares at 6.5 (2100.00 EUR invested) with the current price 6.5, projected under Account equity of 10,000.00 EUR and again under 10,100.00 EUR
- **THEN** at 10,000.00 EUR its active rung is R2; at 10,100.00 EUR (R2 tier 2121.00 EUR, 21.00 EUR short, more than one share at 6.5) its active rung is R1 and R2 is recommended with a 21.00 EUR shortfall

#### Scenario: Lower equity can promote a funded ladder

- **WHEN** the same ladder is projected under Account equity of 5,000.00 EUR (tiers 400, 1050 and 2100 EUR)
- **THEN** its active rung is R3, the terminal rung, and no recommendation is raised

#### Scenario: Failure — equity undeterminable projects nothing

- **WHEN** a report's Account equity is undeterminable with a stated reason and it holds an open long ladder
- **THEN** the ladder carries `rung-sizing-undeterminable` with that reason and its invested amount and current price, and has no levels, no recommendation and no exit status — no amount is derived from zero or a default

#### Scenario: Failure — undeterminable sizing keeps its facts and other flags

- **WHEN** a report's Account equity is undeterminable and a ladder of unknown direction holds legs of 10 shares opened at 18 and 5 shares opened at 20, both now at 19
- **THEN** its flags are `rung-sizing-undeterminable`, `assumed-direction` and `equity-cap-unenforceable`, its invested amount is 280.00 EUR and its unrealized result is +5.00 EUR, not 0 or absent

#### Scenario: Failure — zero equity is not a size

- **WHEN** a report's Account equity is 0.00 EUR
- **THEN** every long ladder carries `rung-sizing-undeterminable` with reason "account equity is not positive"

### Requirement: Classify an armed ladder's exit status from the ATR trailing level

For every projecting long ladder, the system SHALL determine from the ladder instrument's **completed** daily bars whether it is **armed**, and SHALL attach an exit status, following the glossary's Trailing level, Sell signal and Holding for exit (`openspec/CONTEXT.md`). The bars are `symbols[<key>].d1` in the already-fetched `data/scan-bars.json` (columns `t` in UTC epoch seconds, `o`, `h`, `l`, `c`, oldest first), with the key resolved by the same ticker resolution as the screener confirmation applied to the scan-bars symbols:

- **Completed bar** — a bar whose UTC date is strictly before the UTC date of the payload's `generated_utc`. A bar dated on that date is a forming session and SHALL be excluded from the arming test, the highest close, ATR14 and the last close. When `generated_utc` is missing or unparsable, the newest bar SHALL be treated as forming.
- **Newest buy** — the UTC date of the ladder's newest open leg.
- **Armed** — from the first completed bar dated on or after the newest buy whose close is at or above the active level's exit price; when the newest buy precedes the series' first bar, arming SHALL be judged over the whole available series. The ladder SHALL stay armed through every later completed bar, including closes below the exit price; a newer buy moves the newest-buy date, so arming is judged again from it.
- **ATR14** — Wilder's average true range over the completed bars, period 14: true range from the second bar on, seeded by the mean of the first 14 true ranges, then `(previous × 13 + true range) / 14`; the value at the last completed bar is used.
- **Trailing level** — `max(exit price, highest completed close from the arming bar through the last completed bar − 2.5 × ATR14)`, the period and multiplier coming from the settings module.

Arming SHALL be judged whenever the ticker resolves to a well-formed `d1` series and a leg has an open time, whatever the payload's age. The exit status of a ladder that is TP reached (`reached === true`) or armed SHALL then be, in this order of precedence:

- **not-checked** — no scan-bars payload has been fetched or cached (TP reached only, since arming cannot be judged).
- **unconfirmed** with reason `no-snapshot-time` — `generated_utc` is missing or unparsable.
- **stale** — `generated_utc` is older than the staleness threshold (18 hours shipped), so an armed ladder below its exit price over a weekend still reports `stale`, never `null`.
- **unconfirmed** with reason `absent` (or the rejected suffix candidate's reason) when the ticker does not resolve, `no-data` when the key has no well-formed `d1` series, `invalid-settings` when the settings' ATR period is not a positive integer or its multiplier is not a positive finite number, `insufficient-history` when there are fewer than 15 completed bars or no leg has an open time (TP reached only, since arming cannot be judged), and `no-close-at-tp` when TP reached but not armed.
- **sell** — armed, and the last completed close is below the trailing level: the **Sell signal**. This holds whether or not the report's current price is at or above the exit price.
- **holding** — armed, and the last completed close is at or above the trailing level: **Holding for exit**.

Every other ladder — neither armed nor TP reached, short, unsupported or without levels — SHALL carry no exit status (`null`). A ladder SHALL never be `sell` or `holding` from a missing, undated, stale or unresolved payload. A sell or holding status SHALL expose the trailing level, the highest close, the ATR14, the last completed close and its date, the arming date, the matched key and `generated_utc`. The screener entry's `macdExit`, `score` and `marks` SHALL NOT influence the exit status, and attaching it SHALL NOT change the ladder's `reached`, `recommendation`, plan states, flags, `screener` or `recommendedBadge`. No fetch other than the automatic screener check SHALL be made for it.

#### Scenario: Close below the trailing level is a Sell signal

- **WHEN** a TP-reached ladder's exit price is 105, every completed bar has high − low = 1 and closes within 0.5 of the previous close (so ATR14 is 1), the completed closes since its newest buy first reach 105 and peak at 112, and the last completed close is 109
- **THEN** its trailing level is 109.5 and its exit status is `sell`, exposing 109.5, 112, 1 and 109

#### Scenario: Close at or above the trailing level is Holding for exit

- **WHEN** the same ladder's last completed close is 110, and in a second case exactly 109.5
- **THEN** its exit status is `holding` in both cases

#### Scenario: The exit price floors the trailing level

- **WHEN** the same bars peak at 106 after first reaching 105 and the last completed close is 105
- **THEN** the trailing level is 105 (not 103.5) and the exit status is `holding`

#### Scenario: Armed ladder closing below the exit price is a Sell signal

- **WHEN** a ladder armed at a completed close of 105.5 against exit price 105 (ATR14 1) peaks at 106 and its last completed close is 104, so the report's current price 104 leaves its active level not TP reached (`reached: false`)
- **THEN** it is still armed, its trailing level is 105 and its exit status is `sell`

#### Scenario: A new buy re-arms from scratch

- **WHEN** an armed ladder falls to 80, adds its next rung there (the newest buy), which moves the active exit price to 95, and no completed close since that buy is at or above 95 while its active level is not TP reached
- **THEN** it is not armed and its exit status is `null`

#### Scenario: A MACD exit event no longer sells

- **WHEN** an armed ladder's last completed close is above its trailing level and its screener entry carries `macdExit: true`
- **THEN** its exit status is `holding`

#### Scenario: Neither armed nor TP reached adds nothing

- **WHEN** a ladder's active level has `reached: false` and no completed close since its newest buy reached its exit price
- **THEN** its exit status is `null`, and its `screener`, `recommendation` and `recommendedBadge` equal what they were without the exit status

#### Scenario: Failure — a forming bar is not a close

- **WHEN** the scan-bars `generated_utc` is 2026-12-08T15:00:00Z, the armed ladder's completed closes (ATR14 1, peak 112) end with 110 on 2026-12-07, and the series' newest bar, dated 2026-12-08, has close 100 — and in a second case close 120
- **THEN** in both cases the 2026-12-08 bar is excluded: the last completed close is 110 dated 2026-12-07, the highest close stays 112, ATR14 stays 1, the trailing level is 109.5 and the exit status is `holding` — not `sell` from the forming 100, and not a level lifted by the forming 120

#### Scenario: A bar dated before the snapshot date is completed

- **WHEN** the scan-bars `generated_utc` is 2026-12-09T03:00:00Z and the newest bar is dated 2026-12-08
- **THEN** that bar is completed and is the last completed close

#### Scenario: Failure — stale bars never yield a Sell signal

- **WHEN** a TP-reached ladder's bars would give `sell` but the scan-bars `generated_utc` is 19 hours old
- **THEN** its exit status is `stale`, not `sell`

#### Scenario: Failure — an undated snapshot never yields a Sell signal

- **WHEN** a TP-reached ladder's bars would give `sell` but the scan-bars payload has no `generated_utc`, or one that does not parse as a date
- **THEN** its exit status is `unconfirmed` with reason `no-snapshot-time`

#### Scenario: Failure — too little history

- **WHEN** a TP-reached ladder's resolved `d1` series holds 14 completed bars, and in a second case none of its legs has an open time
- **THEN** its exit status is `unconfirmed` with reason `insufficient-history` in both cases

#### Scenario: A buy older than the bar window judges arming over the window

- **WHEN** a ladder's newest buy is dated before the first bar of its 420-bar `d1` series and a completed close in that series is at or above its exit price
- **THEN** arming is judged from the series' first bar, the ladder is armed, and its exit status is `sell` or `holding` by the trailing level, not `insufficient-history`

#### Scenario: Failure — an armed ladder under a stale payload reports stale

- **WHEN** a ladder armed at 105.5 against exit price 105 has its last completed close at 104 (so `reached: false`) and the scan-bars `generated_utc` is 60 hours old
- **THEN** its exit status is `stale`, not `null` and not `sell`

#### Scenario: Failure — no close reached the exit price

- **WHEN** a ladder is TP reached by the report's current price but no completed close since its newest buy is at or above the exit price
- **THEN** its exit status is `unconfirmed` with reason `no-close-at-tp`, never `sell`

#### Scenario: Failure — unresolved or missing bars

- **WHEN** a TP-reached ladder's ticker is absent from the scan-bars symbols, and in a second case resolves to an entry with no `d1` key
- **THEN** its exit status is `unconfirmed` with reason `absent` and `no-data` respectively

#### Scenario: Failure — bars never checked

- **WHEN** a TP-reached ladder is projected before any scan-bars payload has been fetched or cached
- **THEN** its exit status is `not-checked`

### Requirement: Project one take-profit level per configured rung, on an explicit basis

The system SHALL project exactly one take-profit level per configured rung — three under the shipped schedule — ordered R1 through R3, each with an exit price equal to that rung's derived blended average multiplied by `1 + gross rate` (from the rung's effective net rate), and each reporting its exit price's offset from the current price. Only the active rung SHALL report a **distance to target**.

Every projected figure SHALL carry which of two bases it is on, as an explicit property: a **staged-plan projection** for every rung other than the active one (what following the plan to rung *k* and exiting there nets), or a **current-position projection** for the active rung only (what exiting today's position at the active rung's target nets). A figure SHALL NOT mix the two bases, and both SHALL NOT be produced for the active rung.

#### Scenario: Three levels, one basis each

- **WHEN** a projecting long ladder is on R2
- **THEN** three levels are projected, R1 and R3 on the staged-plan basis and R2 alone on the current-position basis

#### Scenario: Failure — undeterminable sizing projects no level

- **WHEN** a long ladder's rung sizing is undeterminable
- **THEN** it has no levels and no distance to target
