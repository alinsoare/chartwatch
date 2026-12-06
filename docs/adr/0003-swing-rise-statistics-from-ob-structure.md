# ADR 0003: How far a rise goes, measured on the OB indicator's swings

**Status:** proposed — measurements, plus a test of the swing structure as a ladder gate (ADR 0002): it does not protect entries. Not tested as a TP or rung-distance rule.

## Context

ADR 0001 and 0002 size the ladder's rungs and targets as fixed percentages and test them by running
the ladder. This ADR takes a different route: it measures the instrument itself. The OB indicator
(`web/indicators/ob.js`) already finds swing lows and highs on every chart. The size of the rises
between them says how far a bounce usually goes, which is what a take-profit has to be reachable
within.

## Question

From a swing low to the next swing high, how large is the rise, as a percentage? Does it depend on
whether the swing made a higher high or started from a lower low? How many watchlist instruments are in
an uptrend by the same structure? How much do the answers depend on the indicator's `pivotBars`
setting?

## Method

- **Swings.** The confirmed pivots of `computeSwingStructure` (`web/indicators/ob-structure.js`), with
  the indicator's defaults: `pivotBars` 3, `confirmPoints` 50. Daily bars.
- **Rise.** High of the high pivot divided by the low of the preceding low pivot, minus one. Wicks, not
  closes. Falls (high → low) are not measured.
- **Situation.** A high is a higher high (HH) when it is above the previous high pivot, otherwise a
  lower high (LH). A low is a lower low (LL) when it is below the previous low pivot, otherwise a higher
  low (HL). Each rise is labelled by its low and its high, which gives three groups that do not overlap:
  HL → HH (continuation), LL → LH (failed bounce), LL → HH (reversal). HL → LH hardly occurs.
- **Percentiles.** Linear interpolation on the sorted rises: position `f × (n − 1)`. p33 means two
  rises in three went further; p90 means one in ten did.
- **Period.** Rises whose low falls on or after 2024-12-03, to the last bar, 2026-12-03. Pivots are
  computed on the full daily history, because the chart's 420-bar window does not reach back two years.
- **Uptrend count.** On the 420-bar chart window: the structure's own `currentTrend`, and separately
  the last high being an HH together with the last low being an HL.

## Data

- Bars: `data/market.db`, timeframe `d1`, last bar 2026-12-03.
- Instruments: the 173 enabled rows of `data/symbols.csv` (37 stocks, 122 ETFs, 14 others). Eleven have
  less than two years of bars.
- The measurements were made with local scripts that import the two indicator files unchanged. No
  committed tool produces them yet.

## Results

### Invesco Solar Energy (`S0LR.DE`), two years

| Rises (low → high) | Swings | p33 | Median | p90 |
|---|---|---|---|---|
| All | 12 | 12.9% | 15.8% | 40.1% |
| HL → HH | 3 | 14.8% | 16.1% | 19.4% |
| LL → LH | 5 | 6.4% | 6.6% | 14.6% |
| LL → HH | 4 | 23.7% | 32.8% | 55.0% |

### Watchlist, two years

| Group | Rises | Swings | p33 | Median | p90 |
|---|---|---|---|---|---|
| All | All | 2,202 | 5.9% | 8.4% | 29.3% |
| All | HL → HH | 1,133 | 5.6% | 7.5% | 24.5% |
| All | LL → LH | 452 | 4.2% | 5.7% | 17.0% |
| All | LL → HH | 613 | 11.2% | 16.7% | 42.3% |
| Stocks | All | 489 | 10.2% | 15.0% | 43.5% |
| Stocks | HL → HH | 218 | 11.3% | 15.7% | 40.0% |
| Stocks | LL → LH | 131 | 5.5% | 8.1% | 19.2% |
| Stocks | LL → HH | 139 | 17.2% | 22.6% | 56.3% |
| ETFs | All | 1,511 | 5.4% | 7.2% | 25.6% |
| ETFs | HL → HH | 824 | 5.0% | 6.6% | 18.7% |
| ETFs | LL → LH | 275 | 4.0% | 5.4% | 11.6% |
| ETFs | LL → HH | 410 | 9.5% | 15.0% | 34.8% |

- A rise from a lower low either fails small or runs far. On the watchlist the failed bounce has a
  median of 5.7% and the reversal 16.7%. At the low the two cannot be told apart.
- Stocks swing 1.5 to 2.4 times as far as ETFs at the median, in every group.
- ETFs are 69% of the swings, so the all-instrument rows mostly describe ETFs.

### Uptrend count, 2026-12-03

| Measure | `pivotBars` 3 | `pivotBars` 2 |
|---|---|---|
| Structure trend is up | 53 of 173 | 89 |
| Last high HH and last low HL | 30 | 25 |
| Last high HH, low ignored | 131 | 102 |

- "Last high is an HH" overstates an uptrend. A new high pivot is only accepted above the previous one
  unless structure breaks, so most instruments show one by construction; for 101 of the 131 the last
  low is a lower low.

### `pivotBars` 3 against 2

| Group | Rises | Swings | p33 | p90 |
|---|---|---|---|---|
| `S0LR.DE` | HL → HH | 3 → 5 | 14.8% → 17.5% | 19.4% → 22.5% |
| `S0LR.DE` | LL → LH | 5 → 8 | 6.4% → 5.4% | 14.6% → 14.0% |
| Stocks | HL → HH | 218 → 281 | 11.3% → 9.1% | 40.0% → 31.6% |
| Stocks | LL → LH | 131 → 182 | 5.5% → 4.3% | 19.2% → 17.6% |
| ETFs | HL → HH | 824 → 958 | 5.0% → 4.5% | 18.7% → 17.5% |
| ETFs | LL → LH | 275 → 391 | 4.0% → 2.6% | 11.6% → 10.4% |

- At 2 the watchlist has about 20% more swings, and they are smaller.
- The case that prompted the comparison: on `S0LR.DE` the high of 2026-05-18 (29.18) is not a pivot at
  3. A high is confirmed by a bar at least `pivotBars` bars later whose typical price is 0.50 under the
  candidate's, with no higher high in between. The dip lasted two bars and 2026-05-22 made a higher
  high, so the rise from 23.79 (2026-04-07) to 33.77 (2026-05-29) counts as one 42% swing. At 2 the
  high is accepted and that rise splits into smaller legs.
- At 2 the low after that high lands on 2026-05-21 (28.00), not on the bottom of the dip, 2026-05-19
  (27.00). Not traced.

## What the OB indicator draws

A demand zone is only drawn on a rise that ends in an HH, a supply zone only on a fall that ends in an
LL (`ob.js`, the `isFromImpulse` filter). Both HL → HH and LL → HH rises can carry a demand zone; an
LL → LH rise never does. So "how far does a rise go when a demand zone is drawn" is the HH rows
together, and "how far does a continuation go" is HL → HH alone.

## Tested as a ladder gate

Five gates built from this structure were run on ADR 0002's protocol (six stocks alone, 80 stocks and
the top 50 as one €40k portfolio, three starts, four rule sets). The numbers and the per-variant
detail are in ADR 0002 under + ST, + HL, + RM50, + RM33 and + HH.

| Gate | Rule | Ref on 80 stocks, P/L from the three starts | Six-stock sum, Ref |
|---|---|---|---|
| None | – | +€11,899 / +€11,402 / +€2,221 | +€163 |
| + ST | R1 only when the structure trend is up | +€9,564 / +€9,579 / +€2,259 | +€655 |
| + HL | R1 only when the last swing low is a higher low | +€7,829 / +€7,922 / +€1,699 | +€863 |
| + RM50 | R1 only when the last swing low plus the instrument's median rise still reaches the R1 target | +€10,845 / +€10,762 / +€1,990 | +€315 |
| + RM33 | Same with the 33rd percentile | +€10,721 / +€10,556 / +€1,840 | +€291 |
| + HH | Every rung only while the last swing high is a higher high | +€10,289 / +€9,592 / +€1,741 | −€942 |

- No gate beats no gate on the portfolio from either early start. The six-stock sums improve only
  because the entry gates keep Nike's later ladders out.
- The structure at the entry bar does not sort the ladders. Of the 615 ungated ladders from
  2023-12-01, those opened on a lower low closed as often as those opened on a higher low (88%) and
  earned €21.7 per ladder against €17.8.
- The five ladders left furthest from their TP were all opened with the trend up on a higher low.
- The room test applies to a quarter of the entries. Most ladders open in a fall, after a swing high
  and before the next low is confirmed, where there is no low to measure from.
- "Last high is an HH" is true on most bars, as the uptrend count above shows, so + HH hardly gates
  R1. On the deeper rungs it delays the buy until after a bounce, like the rung gates of ADR 0002.

## Decision

Pending. What is settled so far:

- Do not use the swing structure as an R1 gate or a rung gate. It lowers the number of ladders and
  the profit together and leaves the stuck ladders in.

- Keep `pivotBars` at 3. It is the setting the port was verified at against the source indicator, it
  needs three bars of retreat before a swing counts, and it calls fewer uptrends (53 against 89). At 2
  nothing is verified and one swing low already looks wrong.
- Read rises in the three groups, not as one distribution. The reversal group is what makes the upper
  percentiles large, and it is the one that cannot be recognised at the low.
- Use the stock rows for the ladder stocks. The all-instrument figures are ETF figures.

## Open points

- The percentiles are untested as a TP or rung distance. The next step would be a ladder run with
  either taken from an instrument's own percentiles, against the fixed percentages of ADR 0001 and 0002.
- Single-instrument samples are small (3 to 8 swings per group on `S0LR.DE`). A percentile from so few
  swings is one or two moves.
- A rise is measured after the fact, wick to wick. A ladder buys after the low and sells before the
  high, so the tradable part is smaller.
- The measurement needs a committed tool before anyone else can reproduce it.
