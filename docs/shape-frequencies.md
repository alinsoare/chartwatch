# Price-shape frequencies

How often an instrument's close path over a window looks like each of five shapes. Meant for sizing dedicated entry buckets per shape.

## Result

| Type | Ascending | Declining | Flat | Inverted V | V | Sum |
|---|---|---|---|---|---|---|
| ETFs | 48 | 18 | 18 | 10 | 6 | 100 |
| Stocks | 36 | 27 | 12 | 14 | 11 | 100 |

## How it was derived

`tools/shape_census.mjs` classifies every instrument of `tools/universes/diversified-91.csv` (41 ETFs, 46 stocks, `data/universe-100.db`) in each window of 2022-2026: calendar years, and Jan-Jun and Jul-Dec halves (2026 H2 runs to 2026-12-09). The path is the daily closes divided by the last close before the window. Each of ascending, declining, V and inverted V is fitted by least squares with a free positive amplitude, and the best fit wins; a best amplitude under 5% is flat.

| Window | Type | Ascending | Declining | Flat | Inverted V | V |
|---|---|---|---|---|---|---|
| 1 year (202 ETF-years, 230 stock-years) | ETFs | 52% | 19% | 13% | 9% | 6% |
| 1 year | Stocks | 39% | 29% | 10% | 13% | 10% |
| 6 months (405 ETF windows, 460 stock windows) | ETFs | 44% | 17% | 23% | 10% | 6% |
| 6 months | Stocks | 34% | 25% | 15% | 15% | 11% |

The result is the plain average of the two windows, so both count equally although the 6-month sample is about twice as large. The averaged shares summed to 99.5% (ETFs) and 100.5% (stocks); each row was scaled to 100 and rounded to whole numbers. The stocks row then summed to 99, and the extra point went to V (10.45, the largest fraction rounded down).

## Limits

- The 5% flat threshold and the template shapes are choices; the percentages move with them. Ascending stayed first in every cut.
- Overlapping windows (a year and its two halves) are counted separately, and one year is only five samples per instrument, so the figures describe 2022-2026, not a long-run rate.
- Shape is known only after the window ends. These shares are base rates, not a signal for what the next window will look like.
