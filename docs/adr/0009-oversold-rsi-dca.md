# ADR 0009: Monthly DCA — equal spread vs buying only oversold instruments

**Status:** not adopted. Buying only instruments with a D1 RSI under 20 beats an equal monthly spread in 9 of 48 portfolio-period runs, and in most of those it wins by holding cash while the instruments fell, not by its entries. Equal-spread DCA stays the default.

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

## Risks and open questions

- **One threshold.** RSI under 30, or a shorter RSI, would fire more often and invest more; it was not tested here.
- **No cap per name.** Splitting all waiting cash over the day's oversold instruments is what concentrates the money; a per-name cap would leave more in XEON instead.
- **Two short periods.** April 2025 was the only broad sell-off in the data, so the rules had one real chance to buy weakness across many instruments.
