# ADR 0009: Monthly DCA — equal spread vs buying only oversold instruments

**Status:** not adopted. Buying only instruments with a D1 RSI under 20 beats an equal monthly spread in 9 of 48 portfolio-period runs, mostly by holding cash. RSI under 30 wins 35 of 48 on 2025–26, but the edge depends on which day of the month the deposit lands: with deposits on the 16th, or on daily bars from 2015, it is no better than a coin flip and concentrates the money. Buying only instruments above their 300- or 100-day average roughly ties the equal spread. Equal-spread DCA stays the default.

## Context

ADR 0006 and ADR 0008 found that trend filters make monthly buying worse. The opposite idea is to buy weakness: put the monthly deposit only into instruments that are oversold. RSI under 20 on daily closes was the threshold tested.

## Decision

Both rules deposit €500 on the first Monday of each month (the next trading day after a holiday) from €0, never sell, and keep uninvested money in XEON.

- **Equal spread:** every instrument trading that day gets an equal part of the deposit, bought at its first H1 bar.
- **Oversold, deposit day:** on the deposit day, all cash goes in equal parts to the instruments whose previous D1 RSI(14) was under 20, bought at their first H1 bar. With none oversold the cash waits for the next deposit day.
- **Oversold, any day:** an instrument whose D1 RSI(14) closes under 20 is bought at its first H1 bar of the next trading day, with all cash split over that day's buys. The signal lapses if there is no cash.

D1 closes are the last H1 close of each Berlin day from the page's data; RSI is Wilder's 14-day. The portfolios are the ones on `docs/backtests/ma-slope-portfolio.html` (All includes Tesla); the weighted mix is taken at equal weight across its 81 instruments. Results run to 2026-12-18 and carry no tax, since nothing is sold.

## Findings

Profit / XIRR / time-weighted max drawdown. For the oversold rules the brackets give the average share of equity invested and the number of instruments ever bought.

From 2025-01-06 (€12,000 deposited):

| Portfolio | Equal spread | Oversold, deposit day | Oversold, any day |
|---|---|---|---|
| All (89) | €2,247 / 18.2% / −16.5% | €1,523 / 12.5% / −13.4% (70%, 9) | €2,008 / 16.3% / −22.3% (83%, 12) |
| ETFs (44) | €2,639 / 21.3% / −18.0% | €1,520 / 12.4% / −5.9% (38%, 1) | €1,075 / 8.9% / −18.1% (40%, 1) |
| Stocks (45) | €1,862 / 15.2% / −16.1% | €1,480 / 12.1% / −13.9% (70%, 8) | €2,171 / 17.6% / −19.2% (83%, 12) |
| Half (32) | €2,222 / 18.0% / −14.5% | €1,520 / 12.5% / −5.3% (37%, 2) | €1,402 / 11.5% / −17.8% (58%, 3) |
| Half ETFs (19) | €2,126 / 17.3% / −14.4% | €1,520 / 12.4% / −5.9% (38%, 1) | €1,075 / 8.9% / −18.1% (40%, 1) |
| Half stocks (13) | €2,363 / 19.1% / −15.5% | €1,521 / 12.5% / −9.6% (36%, 1) | €1,848 / 15.1% / −16.0% (55%, 2) |
| Volatile half (32) | €2,402 / 19.5% / −19.2% | €2,202 / 17.9% / −17.0% (71%, 5) | €1,618 / 13.2% / −21.8% (80%, 7) |
| Vol. half ETFs (19) | €2,977 / 23.9% / −20.0% | €261 / 2.2% / −0.1% (0%, 0) | €1,432 / 11.7% / −7.4% (39%, 3) |
| Vol. half stocks (13) | €1,556 / 12.7% / −20.2% | €2,202 / 17.9% / −17.0% (71%, 5) | €1,618 / 13.2% / −21.8% (80%, 7) |
| Original 4 | €1,779 / 14.5% / −23.7% | €261 / 2.2% / −0.1% (0%, 0) | €1,230 / 10.1% / −22.7% (50%, 3) |
| Metals (8) | −€118 / −1.0% / −35.6% | €752 / 6.2% / −5.0% (35%, 1) | €845 / 7.0% / −18.2% (41%, 2) |
| Weighted mix, equal weight (81) | €2,386 / 19.3% / −15.9% | €2,371 / 19.2% / −9.5% (58%, 8) | €1,813 / 14.8% / −17.5% (75%, 10) |

From 2026-01-05 (€6,000 deposited):

| Portfolio | Equal spread | Oversold, deposit day | Oversold, any day |
|---|---|---|---|
| All (89) | €350 / 12.0% / −6.5% | −€355 / −11.7% / −15.1% (41%, 1) | −€578 / −18.8% / −18.4% (57%, 3) |
| ETFs (44) | €375 / 12.9% / −9.6% | €68 / 2.3% / 0.0% (0%, 0) | €68 / 2.3% / 0.0% (0%, 0) |
| Stocks (45) | €326 / 11.2% / −7.1% | −€355 / −11.7% / −15.1% (41%, 1) | −€578 / −18.8% / −18.4% (57%, 3) |
| Half (32) | €515 / 17.8% / −5.5% | €68 / 2.3% / 0.0% (0%, 0) | €68 / 2.3% / 0.0% (0%, 0) |
| Half ETFs (19) | €421 / 14.5% / −5.5% | €68 / 2.3% / 0.0% (0%, 0) | €68 / 2.3% / 0.0% (0%, 0) |
| Half stocks (13) | €652 / 22.7% / −6.3% | €68 / 2.3% / 0.0% (0%, 0) | €68 / 2.3% / 0.0% (0%, 0) |
| Volatile half (32) | €95 / 3.2% / −14.0% | −€355 / −11.7% / −15.1% (41%, 1) | −€578 / −18.8% / −18.4% (57%, 3) |
| Vol. half ETFs (19) | €193 / 6.5% / −18.2% | €68 / 2.3% / 0.0% (0%, 0) | €68 / 2.3% / 0.0% (0%, 0) |
| Vol. half stocks (13) | −€48 / −1.6% / −10.6% | −€355 / −11.7% / −15.1% (41%, 1) | −€578 / −18.8% / −18.4% (57%, 3) |
| Original 4 | −€353 / −11.6% / −19.6% | €68 / 2.3% / 0.0% (0%, 0) | −€350 / −11.5% / −14.3% (7%, 1) |
| Metals (8) | −€812 / −25.9% / −32.0% | €68 / 2.3% / 0.0% (0%, 0) | €154 / 5.2% / −20.5% (13%, 1) |
| Weighted mix, equal weight (81) | €408 / 14.0% / −6.5% | €68 / 2.3% / 0.0% (0%, 0) | −€34 / −1.1% / −23.6% (36%, 1) |

- **RSI under 20 is rare on these instruments.** ETFs almost never reach it: in 2026 none did, and from 2025 the 44-ETF portfolio bought a single ETF. Money sits in XEON at about 2% a year while the equal spread is fully invested.
- **When it fires it concentrates.** All the waiting cash goes into one to three names. In 2026 the deposit-day rule put all of All, stocks and the volatile half into NKE alone, and the any-day rule into NKE, 2RR and NESTE; those runs lost 12–19% a year while the equal spread gained. The deep RSI readings came from persistent decliners, the instruments the ADR 0008 screen removes.
- **The wins are mostly cash.** Of the 9 runs where an oversold rule beats the equal spread, 4 are metals, where staying in XEON beat buying falling metals, and 2 are the original four in 2026: the deposit-day rule never bought, and the any-day rule won by 0.1 points. Only three runs won on their purchases: stocks from 2025 (any day, +2.4 points) and volatile-half stocks from 2025 (both rules), a 13-stock portfolio where the equal spread itself trails the other stock groups.
- **Lower drawdowns are not a benefit here.** The deposit-day rule often shows −5% to 0% drawdowns because most of the money never left XEON.

## RSI under 30

The same three rules, with the threshold raised to 30. XIRR / time-weighted max drawdown; deposits on the first Monday, as above.

| Portfolio | From | Equal spread | Oversold, deposit day | Oversold, any day |
|---|---|---|---|---|
| All | 2025 | 18.2% / −16.5% | 25.4% / −15.4% | 13.2% / −8.9% |
| ETFs | 2025 | 21.3% / −18.0% | 30.7% / −10.1% | 13.7% / −7.9% |
| Stocks | 2025 | 15.2% / −16.1% | 23.4% / −21.9% | 11.3% / −16.2% |
| Half | 2025 | 18.0% / −14.5% | 20.3% / −8.5% | 16.0% / −7.0% |
| Volatile half | 2025 | 19.5% / −19.2% | 36.1% / −26.2% | 20.3% / −29.2% |
| Vol. half ETFs | 2025 | 23.9% / −20.0% | 48.7% / −16.3% | 24.9% / −25.5% |
| Weighted mix, equal weight | 2025 | 19.3% / −15.9% | 20.6% / −11.5% | 15.7% / −12.6% |
| All | 2026 | 12.0% / −6.5% | 24.8% / −10.6% | 10.7% / −7.3% |
| ETFs | 2026 | 12.9% / −9.6% | 27.0% / −10.9% | 20.2% / −10.0% |
| Stocks | 2026 | 11.2% / −7.1% | 2.5% / −17.5% | −0.3% / −10.5% |
| Half | 2026 | 17.8% / −5.5% | 38.1% / −11.1% | 28.2% / −8.5% |
| Volatile half | 2026 | 3.2% / −14.0% | 22.3% / −14.6% | 8.9% / −13.0% |
| Original 4 | 2026 | −11.6% / −19.6% | 2.3% / 0.0% | −16.3% / −21.6% |
| Weighted mix, equal weight | 2026 | 14.0% / −6.5% | 22.7% / −10.6% | 10.1% / −8.4% |

Across all 12 portfolios and both periods the oversold rules win 35 of 48 runs (deposit day 22 of 24, any day 13 of 24). The edge does not hold up:

- **One day carries 2025.** The deposit-day rule's big buy was 2025-04-07, the first Monday after the tariff sell-off and close to its low; All spread its waiting cash over 50 instruments that day.
- **The money concentrates.** Vol. half ETFs put €2,007 into 13 ETFs on 2025-04-07, then €5,037 into one ETF on 2026-02-02 and €4,533 into one ETF on 2026-11-02.
- **The deposit date decides it.** Moving the deposit to the Nth trading day of the month (N = 1–10) swings the deposit-day rule's XIRR gap to equal spread from −27 to +27 points within one portfolio-year. Stocks 2026 wins on only 2 of the 10 dates; Half 2026 on all 10.
- **The 16th of the month removes most of it.** With the deposit on the first trading day on or after the 16th, the oversold rules win 26 of 48 runs at RSI under 30 (10 of 48 at RSI under 20). From 2025 the deposit-day rule then loses on All (13.9% vs 17.6%), Stocks and the volatile half, which drops from 36.1% to 5.7%.

## 2015–2026 on daily bars

To include the 2022 bear market and years without a crash on the deposit date, the rules were rerun on D1 bars from 2015, from the project's daily price history with splits and bad prints removed by `cleanBars` (`tools/ladder_portfolio_backtest.mjs`). Instruments join when their daily history starts. Buys fill at the D1 open: the deposit day's open, or for the any-day rule the open after the signal. Cash earns XEON's daily return. The portfolios are the page's All, ETFs, Stocks, Half, Volatile half and the weighted mix without metals at equal weight.

Each calendar year from €0, oversold rule vs equal spread, out of 72 portfolio-years:

| Rule | First Monday: years won / median XIRR gap | 16th: years won / median XIRR gap |
|---|---|---|
| RSI < 20, deposit day | 28 / −6.1 pts | 17 / −9.9 pts |
| RSI < 20, any day | 30 / −4.0 pts | 34 / −3.5 pts |
| RSI < 30, deposit day | 40 / +2.6 pts | 37 / +1.2 pts |
| RSI < 30, any day | 32 / −0.5 pts | 27 / −3.1 pts |

Continuous runs from 2015, 2020 and 2022 to 2026-12-18, RSI under 30, XIRR / time-weighted max drawdown:

| Portfolio | From | Equal, 1st Monday | Deposit day, 1st Monday | Equal, 16th | Deposit day, 16th |
|---|---|---|---|---|---|
| All | 2015 | 16.4% / −32.4% | 19.4% / −35.6% | 16.4% / −32.4% | 16.5% / −34.6% |
| All | 2022 | 15.6% / −17.7% | 14.6% / −18.9% | 15.6% / −17.8% | 8.6% / −19.6% |
| ETFs | 2015 | 12.5% / −34.6% | 12.3% / −35.0% | 12.5% / −34.6% | 9.6% / −32.9% |
| Stocks | 2015 | 17.9% / −31.5% | 20.5% / −35.4% | 17.9% / −31.6% | 17.0% / −40.3% |
| Stocks | 2022 | 13.6% / −17.0% | 14.2% / −20.7% | 13.4% / −17.1% | 7.7% / −24.0% |
| Half | 2015 | 9.5% / −32.4% | 8.8% / −30.6% | 9.5% / −32.4% | 6.4% / −28.4% |
| Volatile half | 2015 | 17.5% / −32.6% | 15.1% / −68.8% | 17.5% / −32.7% | 13.0% / −61.0% |
| Mix, no metals | 2015 | 16.6% / −32.1% | 16.8% / −31.0% | 16.6% / −32.1% | 19.4% / −41.9% |

Of the 18 continuous runs, the deposit-day rule at RSI under 30 beats equal spread in 9 with first-Monday deposits and 3 with deposits on the 16th; the any-day rule in 2 either way. At RSI under 20 the deposit-day rule wins 11 and 0.

- **The yearly wins are lumpy.** 2019 and 2024–25 carry the first-Monday result; 2015, 2016, 2017 and 2021 lose by double digits on several portfolios. With deposits on the 16th, 2017 shows +96 to +109 points on All, Stocks and the mix because €1,000 went into argenx on 2017-05-16 and was worth €3,345 by December; one pick, not a repeatable edge.
- **2022 did not help much.** The deposit-day rule won 2022 on most portfolios at both thresholds, by up to 23 points, but the runs from 2022 still mostly favour equal spread.
- **Drawdowns get worse where it concentrates.** The volatile half from 2015 fell 61–69% against 33% for equal spread.

## Buying only above the 300-day average

The opposite filter: on the deposit day, all cash goes in equal parts to the instruments whose previous D1 close is above their 300-day simple average; with none above, the cash waits in XEON. Instruments with under 300 daily closes are not eligible. Same D1 setup as above, adding the half and volatile-half ETF and stock splits (10 portfolios).

| | First Monday | 16th |
|---|---|---|
| Calendar years won, of 120 / median XIRR gap | 55 / −0.2 pts | 58 / −0.5 pts |
| Continuous runs won, of 50 | 18 | 20 |

Continuous runs to 2026-12-18, first-Monday deposits, XIRR equal → above-MA300:

| Portfolio | From 2015 | From 2020 | From 2022 | From 2025 | From 2026 |
|---|---|---|---|---|---|
| All | 16.4 → 16.8 | 14.7 → 15.0 | 15.6 → 16.0 | 20.3 → 18.5 | 15.4 → 13.3 |
| ETFs | 12.5 → 12.1 | 15.9 → 15.1 | 17.7 → 16.9 | 22.4 → 20.0 | 14.0 → 12.4 |
| Stocks | 17.9 → 18.1 | 13.5 → 14.6 | 13.6 → 14.9 | 18.2 → 16.8 | 16.7 → 14.3 |
| Half | 9.5 → 9.3 | 12.2 → 11.9 | 13.4 → 13.7 | 19.5 → 17.9 | 20.6 → 15.0 |
| Half ETFs | 10.7 → 10.0 | 13.4 → 12.5 | 14.5 → 14.1 | 18.5 → 18.0 | 16.6 → 16.1 |
| Half stocks | 8.0 → 8.3 | 10.4 → 11.7 | 11.8 → 14.0 | 21.2 → 18.0 | 27.5 → 13.6 |
| Volatile half | 17.5 → 15.9 | 16.7 → 17.5 | 17.9 → 20.0 | 22.8 → 19.8 | 7.5 → 8.3 |
| Vol. half ETFs | 13.8 → 14.3 | 19.1 → 18.3 | 21.3 → 21.1 | 26.1 → 22.4 | 8.6 → 5.7 |
| Vol. half stocks | 18.7 → 16.6 | 14.0 → 16.5 | 12.6 → 17.4 | 17.9 → 14.7 | 5.8 → 13.4 |
| Mix, no metals | 16.6 → 17.2 | 15.8 → 15.7 | 17.1 → 16.6 | 21.9 → 19.3 | 19.2 → 15.5 |

- **About a tie overall.** The filter moves 32 of the 50 continuous runs by under 2 points either way, and time-weighted max drawdowns stay within 3 points of the equal spread in every continuous run, because most of the money stays invested.
- **ETFs lose.** Most ETFs sit above their 300-day average most of the time, so the filter rarely acts, and when it does it skips the cheap months: 2016 cost ETFs 12 points and the volatile-half ETFs 16, 2020 cost the half ETFs 10.
- **Stock portfolios gain from 2020 and 2022, not after.** The filter skips persistent decliners such as UNH and NKE, both under their average at the start of 2025 and of 2026, and the stock portfolios gain over the longer runs (volatile-half stocks +2.5 and +4.8 points). From 2025 every portfolio loses.
- **Not adopted.** Like the MA-slope filter in ADR 0008, a trend filter on monthly buys reshuffles results without a consistent edge over the equal spread.

### 100-day average

The same rule with a 100-day average instead of 300.

| | MA300, first Monday | MA100, first Monday | MA100, 16th |
|---|---|---|---|
| Calendar years won, of 120 / median XIRR gap | 55 / −0.2 pts | 60 / +0.1 pts | 61 / +0.2 pts |
| Continuous runs won, of 50 | 18 | 15 | 21 |
| Continuous runs within 2 points of equal | 32 | 39 | 38 |

Continuous runs to 2026-12-18, first-Monday deposits, XIRR equal → above-MA100:

| Portfolio | From 2015 | From 2020 | From 2022 | From 2025 | From 2026 |
|---|---|---|---|---|---|
| All | 16.4 → 16.7 | 14.7 → 15.2 | 15.6 → 15.4 | 20.3 → 18.7 | 15.4 → 12.5 |
| ETFs | 12.5 → 12.0 | 15.9 → 14.9 | 17.7 → 16.6 | 22.4 → 21.5 | 14.0 → 12.1 |
| Stocks | 17.9 → 18.0 | 13.5 → 14.5 | 13.6 → 14.0 | 18.2 → 16.3 | 16.7 → 12.7 |
| Half | 9.5 → 9.1 | 12.2 → 12.2 | 13.4 → 13.4 | 19.5 → 17.9 | 20.6 → 15.3 |
| Half ETFs | 10.7 → 10.0 | 13.4 → 12.4 | 14.5 → 13.9 | 18.5 → 18.2 | 16.6 → 14.7 |
| Half stocks | 8.0 → 7.5 | 10.4 → 11.1 | 11.8 → 12.8 | 21.2 → 18.3 | 27.5 → 17.1 |
| Volatile half | 17.5 → 15.4 | 16.7 → 17.1 | 17.9 → 18.4 | 22.8 → 21.5 | 7.5 → 7.0 |
| Vol. half ETFs | 13.8 → 14.9 | 19.1 → 18.2 | 21.3 → 20.8 | 26.1 → 25.1 | 8.6 → 6.8 |
| Vol. half stocks | 18.7 → 15.9 | 14.0 → 15.3 | 12.6 → 14.5 | 17.9 → 14.3 | 5.8 → 7.8 |
| Mix, no metals | 16.6 → 17.6 | 15.8 → 16.6 | 17.1 → 16.5 | 21.9 → 19.7 | 19.2 → 15.0 |

- **The shorter average moves drawdowns more, not returns.** From 2020 it cut the volatile-half ETFs' drawdown from −36.6% to −26.8% and the ETFs' from −35.1% to −31.2%, yet both ended with a lower XIRR. The 2020 calendar year cost the half portfolios, the volatile-half stocks and the mix 7 to 8.5 points.
- **2025–26 is worse than with MA300.** With first-Monday deposits every portfolio loses from 2025 and 9 of 10 from 2026; the volatile-half stocks from 2025 lose 3.6 points with a drawdown of −26.4% against −19.0%.
- **Same pattern as MA300:** ETFs slightly behind, stock portfolios slightly ahead from 2020 and 2022, and no consistent edge.

## Risks and open questions

- **Shorter RSI periods** were not tested.
- **No cap per name.** Splitting all waiting cash over the day's oversold instruments is what concentrates the money; a per-name cap would leave more in XEON instead.
- **Few sell-offs.** April 2025 is the only broad sell-off in the H1 data; the D1 history adds 2018, 2020 and 2022, but a rule that buys a handful of names on a few crash days is still decided by a few dates.
