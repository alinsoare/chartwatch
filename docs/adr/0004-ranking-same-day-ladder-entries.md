# ADR 0004: Ranking same-day ladder entries

**Status:** abandoned. On the solid mix (ADR 0007, "Every ADR on the solid mix"), the p33 rise gate trails buy & hold by 7.1 points a year on average and loses all 8 runs. Earlier status: proposed — two rankings tested (a swing-rise gate and a shadow-ladder score) and neither beats the references; no ranking adopted. Decision pending.

## Context

With about 100% of cash deployed, several instruments often signal an R1 on the same day and cash covers only some of them. The order in which they are funded changes the whole run, because the ladders that open first lock cash for weeks. ADR 0001 handles this by shuffling the order with a seed and reporting the median of 30 runs. That measures the strategy but cannot be traded: a live account gets one order, not a median.

This ADR asks for a deterministic rank that removes the luck, and tests two candidates. All runs use the ADR 0001 Decision: `8/13/21%` rungs, net TP 8/5/3, score entry at the close, no limit on open ladders, €40k.

## Universe

`tools/universes/diversified-91.csv`: 50 ordinary shares (NY 16, LON 12, SYD 10, HK 12) and 41 ETFs, all found on live.deutsche-boerse.com and priced in EUR on their Xetra or Frankfurt listing. Every instrument has at least three years of history. Weekly-return correlation is at most 0.55 between stocks and 0.90 between ETFs; only 42 ETFs on the site had enough history, so the ETF side stops at 41. Frankfurt listings of foreign shares can be thin and the backtest does not model their spreads. ADR 0001 records the runs on this list over two years and one year.

## How much luck is there

The seeded median is itself a sample. Three different sets of 30 seeds, median return:

| Window | Seeds 1–30 | Seeds 31–60 | Seeds 61–90 |
|---|---|---|---|
| Design, 2024-12-06 to 2025-12-03 | −1.0% | −2.7% | −0.8% |
| Holdout, from 2025-12-06 | 12.9% | 12.4% | 13.0% |
| Two years, from 2024-12-06 | 20.8% | 20.1% | 26.7% |

- A median of 30 is stable on the short windows (spread 1.9 and 0.6 points) and less so over two years (6.6 points).
- A single order is very noisy: within one set, runs span −8.9% to 8.3% on the design window and −3.0% to 34.3% on the holdout. The same strategy unseeded, in file order, returned 0.8% over two years against a 20.8% median.
- Any comparison with a deterministic rank is therefore made against the seeded median, with that spread in mind, and against a deterministic control.

## Stocks against ETFs

The Decision run on each half of the universe on its own €40k, median of 30 seeds (1–30), with p10–p90 for
return. Each half has fewer instruments than the full list, so the numbers are not the same account as the
mixed run.

| Window | Universe | Return | Net | Max DD | Closed | Open at end |
|---|---|---|---|---|---|---|
| 2 years | Stocks (50) | 14.5% (2.2–34.3) | €5,790 | 14.6% | 23.5 | 10 |
| 2 years | ETFs (41) | 41.0% (31.2–45.5) | €16,417 | 20.7% | 54 | 12 |
| 2 years | All 91 | 20.8% | €8,323 | 16.4% | 29 | 9.5 |
| 1 year | Stocks (50) | 10.7% (2.2–18.2) | €4,297 | 10.4% | 34.5 | 10 |
| 1 year | ETFs (41) | 15.5% (11.3–20.8) | €6,185 | 9.9% | 33 | 12 |
| 1 year | All 91 | 12.9% | €5,140 | 9.4% | 30.5 | 12 |

- The ETFs return 41.0% against 14.5% over two years and 15.5% against 10.7% over the last year. Over two
  years they close more than twice as many ladders (54 against 23.5) with a much tighter spread across seeds,
  and carry a higher drawdown (20.7% against 14.6%); in the last year the drawdowns are level.
- The mixed list sits between the two over two years and below both over the last year.
- Not checked: which ETFs carry the result, or whether it holds outside these two years, which favoured ETFs.

## Ten large instruments, every variant

Five domains, one stock and one ETF each, all from the 91-instrument list: Technology (`MSF.DE`, `XUTC.DE`),
Healthcare (`UNH.DE`, `ESIH.DE`), Financials (`BRYN.DE`, `LYBK.DE`), Industrials (`CAT1.DE`, `ZPDI.DE`),
Energy (`WOP0.F`, `XUEN.DE`). The stocks are large companies; ETF fund sizes were not checked. €40k,
`8/13/21%` rungs, several R1s a day allowed, from 2024-12-06 and 2025-12-06. Runs with seeds are the median
of 30; the ranked and gated runs are single deterministic runs. All 30 seeds of the Decision gave the same
result: with 10 instruments funding order almost never matters.

| Variant | 2y return | 2y net | 2y max DD | 1y return | 1y net | 1y max DD |
|---|---|---|---|---|---|---|
| Flat 21/21/21 | 38.9% | €15,578 | 17.4% | 22.7% | €9,063 | 8.0% |
| TP 21/8/3 | 35.6% | €14,255 | 17.4% | 22.2% | €8,893 | 8.0% |
| TP 21/13/8 | 34.6% | €13,832 | 17.4% | 21.0% | €8,394 | 8.1% |
| Breakeven stop, next-Fibonacci TP | 29.4% | €11,743 | 16.7% | 10.8% | €4,307 | 11.8% |
| Flat 13/13/13 | 28.7% | €11,461 | 17.4% | 12.4% | €4,966 | 12.2% |
| Decision, TP 8/5/3 | 25.6% | €10,241 | 17.2% | 8.6% | €3,451 | 11.9% |
| No FVG trigger | 24.8% | €9,901 | 16.7% | 7.4% | €2,974 | 11.6% |
| Swing gate p90 | 24.5% | €9,788 | 16.1% | 7.8% | €3,121 | 12.4% |
| Flat 8/8/8 | 23.9% | €9,542 | 17.2% | 9.5% | €3,786 | 11.9% |
| Flat 5/5/5 | 22.4% | €8,961 | 17.3% | 6.6% | €2,630 | 11.7% |
| R1 hold (funded) | 22.0% | €8,818 | 14.8% | 16.7% | €6,700 | 7.7% |
| Flat 3/3/3 | 20.2% | €8,078 | 16.0% | 4.3% | €1,740 | 11.4% |
| Swing gate median | 20.1% | €8,038 | 11.0% | 6.5% | €2,588 | 9.7% |
| Half rungs 4/6.5/10.5, TP 5/3/2, max 20 | 10.6% | €4,228 | 8.5% | 3.3% | €1,327 | 5.9% |
| Swing gate p33 | 3.7% | €1,479 | 0.9% | 2.3% | €927 | 0.9% |

- Wider TPs win here by 9 to 13 points over two years and 12 to 14 over the last year, with the same
  drawdown over two years and a lower one over the last (8.0% against 11.9%). ADR 0001's preference for
  8/5/3 came from the broader list and this ten-instrument sample does not overturn it.
- The funded R1 hold beats the Decision over the last year (16.7% against 8.6%) with a lower drawdown, and
  loses to every wider-TP ladder over two years.
- The classifier order, the classifier with one R1 a day, and the shadow-ladder rank, with and without the
  cap, equal the Decision within €2 over two years and €98 over the last year. With 10 instruments there is
  almost never a funding conflict, so a ranking has nothing to decide.
- Swing gate p33 blocks nearly every entry: 4 closed ladders and 1 open over two years.
- Per instrument over two years, the Decision's average realized profit is largest on `CAT1.DE` (€2,894 from
  9 closed ladders), which also ends with about €2.2k of open loss; several instruments closed one or two
  ladders, so the per-instrument figures are thin.

## Intel and Oracle

`INL.DE` and `ORC.DE`, confirmed on live.deutsche-boerse.com as ordinary shares (`INL`, `ORC`). €40k,
`8/13/21%` rungs, from 2024-12-06 and 2025-12-06, seeds 1–5 (funding order cannot matter with two
instruments).

| Instruments | Variant | 2y return | 2y net | 2y max DD | 1y return | 1y net | 1y max DD |
|---|---|---|---|---|---|---|---|
| Both | Decision, TP 8/5/3 | 24.0% | €9,603 | 12.7% | 7.2% | €2,865 | 9.7% |
| Both | Flat 13/13/13 | 17.9% | €7,156 | 15.8% | 0.2% | €82 | 15.8% |
| Both | TP 21/13/8 | 13.3% | €5,329 | 15.9% | −1.0% | −€406 | 15.9% |
| Both | R1 hold (funded) | 10.2% | €4,063 | 23.9% | 1.1% | €446 | 17.3% |
| Both | Flat 21/21/21 | 0.4% | €169 | 28.7% | 2.4% | €980 | 15.8% |
| Intel | Decision | 11.3% | €4,516 | 8.8% | 4.3% | €1,738 | 8.8% |
| Intel | Flat 13/13/13 | 12.6% | €5,056 | 8.8% | 5.4% | €2,158 | 8.8% |
| Intel | Flat 21/21/21 | 11.5% | €4,589 | 8.9% | 6.0% | €2,415 | 8.9% |
| Intel | R1 hold | 14.1% | €5,655 | 22.3% | 4.7% | €1,880 | 15.0% |
| Oracle | Decision | 11.8% | €4,711 | 13.8% | 2.8% | €1,107 | 5.0% |
| Oracle | Flat 13/13/13 | 5.1% | €2,022 | 14.2% | −5.0% | −€2,000 | 9.1% |
| Oracle | Flat 21/21/21 | −11.3% | −€4,508 | 26.2% | −3.4% | −€1,378 | 9.1% |
| Oracle | R1 hold | −4.0% | −€1,592 | 8.4% | −3.6% | −€1,434 | 5.6% |

- Together the Decision is the best variant in both windows, the reverse of the ten-instrument list where
  wider TPs won. It closes 26 ladders over two years against 8 to 14 for the wider TPs.
- Intel returns 10 to 14% over two years under every variant; the ladders cut the drawdown from 22.3% (hold)
  to about 8.8% for a slightly lower return.
- Oracle falls in the last year and only the Decision stays positive. Wider TPs end with a stuck ladder, and
  flat 21/21/21 loses 11.3% over two years. A small TP closes ladders before the decline, which frees cash
  for Intel's entries.
- Two instruments over two years is a narrow sample, and Oracle's last year is one drawdown.

## Nvidia and AMD

`NVD.DE` and `AMD.DE`, confirmed on live.deutsche-boerse.com as ordinary shares (`NVD`, `AMD`). €40k,
`8/13/21%` rungs, from 2024-12-06 and 2025-12-06, seeds 1–5 (funding order cannot matter with two
instruments).

| Instruments | Variant | 2y return | 2y net | 2y max DD | 1y return | 1y net | 1y max DD |
|---|---|---|---|---|---|---|---|
| Both | Flat 21/21/21 | 30.9% | €12,359 | 12.3% | 8.4% | €3,342 | 5.8% |
| Both | Decision, TP 8/5/3 | 17.7% | €7,094 | 7.3% | 5.7% | €2,298 | 5.9% |
| Both | Flat 13/13/13 | 17.4% | €6,976 | 12.3% | 2.7% | €1,063 | 7.1% |
| Both | R1 hold (funded) | 16.5% | €6,598 | 14.8% | 9.2% | €3,691 | 12.5% |
| Both | TP 21/13/8 | 15.9% | €6,342 | 12.3% | 5.3% | €2,104 | 7.1% |
| Nvidia | Decision | 5.4% | €2,141 | 4.9% | −2.4% | −€979 | 4.9% |
| Nvidia | Flat 21/21/21 | 6.2% | €2,466 | 5.8% | −2.5% | −€995 | 5.6% |
| Nvidia | R1 hold | −0.4% | −€163 | 5.1% | −1.2% | −€463 | 4.7% |
| AMD | Decision | 11.9% | €4,745 | 9.3% | 8.3% | €3,321 | 3.1% |
| AMD | Flat 21/21/21 | 23.9% | €9,550 | 9.3% | 10.9% | €4,344 | 3.1% |
| AMD | R1 hold | 16.9% | €6,761 | 11.4% | 10.4% | €4,154 | 9.0% |

- Flat 21/21/21 leads together in both windows, and on AMD it doubles the Decision over two years (23.9%
  against 11.9%). The Decision has the lowest two-year drawdown together (7.3% against 12.3%) and closes 23
  ladders against 7 to 8 for the wider TPs.
- The funded R1 hold leads over the last year (9.2%) with a drawdown of 12.5% against 5.9%.
- Nvidia is negative over the last year under every variant, and its R1 hold is negative in both windows, so
  the ladders help there.
- AMD carries most of the return; two instruments over two years is a narrow sample.

## UiPath

`9UV.F`, confirmed on live.deutsche-boerse.com as an ordinary share (`9UV`). The Xetra listing has only 25
bars on Yahoo, so the Frankfurt listing is used (1,435 bars since 2021-04); it is thinner and the backtest
does not model its spreads. €40k, `8/13/21%` rungs, from 2024-12-06 and 2025-12-06, one run each (a single
instrument has no funding order).

| Variant | 2y return | 2y net | 2y max DD | 1y return | 1y net | 1y max DD | Closed (2y / 1y) |
|---|---|---|---|---|---|---|---|
| Flat 21/21/21 | 24.6% | €9,853 | 11.2% | 7.0% | €2,790 | 11.2% | 4 / 1 |
| Flat 13/13/13 | 13.2% | €5,271 | 11.2% | 3.7% | €1,469 | 11.2% | 6 / 1 |
| TP 21/13/8 | 11.2% | €4,497 | 11.2% | 2.4% | €951 | 11.2% | 4 / 1 |
| Decision, TP 8/5/3 | 8.4% | €3,373 | 11.2% | 2.4% | €951 | 11.2% | 8 / 1 |
| R1 hold (funded) | −1.9% | −€762 | 5.5% | −3.0% | −€1,206 | 3.9% | 0 / 0 |

- Flat 21/21/21 leads in both windows; the Decision is last of the four ladder variants over two years.
- The R1 hold is negative in both windows, so the ladders add profit here.
- Every ladder variant ends with one open ladder at about −€750 to −€860 unrealized.
- Every variant closes one ladder in the last year, so the last-year differences are one exit price; over two
  years there are 4 to 8 closed ladders.

## Two single ETFs

Both on live.deutsche-boerse.com and run alone on €40k with `8/13/21%` rungs from 2024-12-06 and 2025-12-06.
R1 is 8% of the account, so a slow single fund shows as a small portfolio return. Fund sizes were not checked.

**VanEck Gold Miners UCITS ETF** (`G2X.DE`, site symbol `G2X`; 2,930 bars since 2015-05). The Junior Gold
Miners fund is a separate listing (`G2XJ`).

| Variant | 2y return | 2y net | 2y max DD | 1y return | 1y net | 1y max DD | Closed (2y / 1y) |
|---|---|---|---|---|---|---|---|
| Flat 21/21/21 | 15.9% | €6,369 | 6.6% | 10.0% | €3,998 | 6.6% | 6 / 3 |
| Flat 13/13/13 | 13.6% | €5,458 | 2.2% | 7.9% | €3,166 | 2.2% | 9 / 4 |
| TP 21/13/8 | 12.2% | €4,883 | 2.8% | 6.5% | €2,588 | 2.8% | 6 / 3 |
| Decision, TP 8/5/3 | 11.2% | €4,474 | 2.1% | 6.2% | €2,498 | 2.1% | 15 / 8 |
| R1 hold (funded) | 10.8% | €4,301 | 7.4% | 0.9% | €363 | 3.9% | 0 / 0 |

- Wider TPs lead; the Decision has the lowest drawdown and ends with no open ladder.
- Over two years the hold is close to the Decision (10.8% against 11.2%) at a much higher drawdown (7.4%
  against 2.1%); over the last year it returns 0.9%.

**State Street SPDR S&P U.S. Health Care Select Sector UCITS ETF (Acc)** (`ZPDH.DE`, site symbol `ZPDH`;
2,902 bars since 2015-07). This is the Xetra UCITS fund, not the US-listed XLV.

| Variant | 2y return | 2y net | 2y max DD | 1y return | 1y net | 1y max DD | Closed (2y / 1y) |
|---|---|---|---|---|---|---|---|
| Decision, TP 8/5/3 | 2.2% | €874 | 1.9% | 1.5% | €589 | 0.9% | 1 / 2 |
| TP 21/13/8 | 2.2% | €874 | 1.9% | 1.9% | €743 | 0.9% | 1 / 1 |
| Flat 13/13/13 | 2.2% | €874 | 1.9% | 2.3% | €908 | 0.9% | 1 / 2 |
| Flat 21/21/21 | 2.2% | €874 | 1.9% | 1.9% | €743 | 0.9% | 1 / 1 |
| R1 hold (funded) | 2.3% | €922 | 1.9% | 2.6% | €1,044 | 0.9% | 0 / 0 |

- The fund moved little: every variant closes one ladder over two years and ends with one open ladder worth
  about €72, so the TP choice does not matter here.
- The R1 hold matches or slightly beats every ladder, because there was nothing to average down on.

## Top 25 European ETFs by turnover

`tools/universes/eu-etf-25.csv`: the first 25 rows of live.deutsche-boerse.com's ETF search with EUR funds,
long only, EUR trading currency, listed by the end of 2016, product fee up to 1.06% and accumulating,
sorted by turnover in euro. Symbols are the Xetra symbols on each fund's page, run as `<symbol>.DE`. All 25
have at least three years of EUR history with no gaps; the shortest is `ENOA.DE`, with 2,597 bars since
2016-09. The page shows one day's turnover (2026-12-04), so the ranking changes from day to day. The list
holds near-duplicates, kept because the request was the top 25 by turnover: four DAX funds (`EXS1`, `DBXD`,
`EL4A`, `CG1G`), three Euro Stoxx 50 funds (`XESC`, `SXRT`, `LYSX`) and several MSCI Europe and USA funds.
The MicroSectors Solactive FANG ETN was dropped because it is not on the site.

€40k, `8/13/21%` rungs, from 2024-12-06 and 2025-12-06, median of 30 seeds with p10–p90 for return.

| Variant | 2y return | 2y net | 2y max DD | 1y return | 1y net | 1y max DD | Closed (2y / 1y) |
|---|---|---|---|---|---|---|---|
| R1 hold (funded) | 34.7% (34.7–34.7) | €13,864 | 15.6% | 12.0% (12.0–12.7) | €4,798 | 6.4% | 0 / 0 |
| TP 21/13/8 | 27.4% (27.3–28.4) | €10,960 | 15.7% | 9.8% (9.8–10.6) | €3,938 | 8.5% | 12 / 1 |
| TP 21/8/3 | 27.4% (27.3–28.4) | €10,960 | 15.7% | 9.8% (9.8–10.6) | €3,938 | 8.5% | 12 / 1 |
| Flat 21/21/21 | 27.4% (27.3–28.4) | €10,960 | 15.7% | 9.8% (9.8–10.6) | €3,938 | 8.5% | 12 / 1 |
| Flat 13/13/13 | 25.2% (24.8–26.0) | €10,078 | 13.0% | 9.7% (9.0–10.2) | €3,878 | 9.3% | 17 / 6 |
| Breakeven stop, next-Fibonacci TP | 23.7% (22.7–26.0) | €9,500 | 13.2% | 8.9% (8.3–10.1) | €3,566 | 9.5% | 26.5 / 13.5 |
| Decision, TP 8/5/3 | 22.1% (21.1–23.3) | €8,842 | 13.0% | 8.5% (7.7–9.8) | €3,382 | 9.3% | 25.5 / 12 |
| Half rungs 4/6.5/10.5, TP 5/3/2, max 20 | 21.0% (20.7–21.2) | €8,388 | 11.0% | 7.8% (7.6–8.0) | €3,117 | 6.5% | 77 / 40 |

- The funded R1 hold beats every ladder: 12.6 points over the Decision over two years and 3.5 over the last
  year. The Decision's two-year drawdown is lower (13.0% against 15.6%).
- The spread across seeds is 1 to 2 points for every variant, so funding order matters little on a list this
  correlated.
- The three 21% variants are identical: R2 and R3 almost never fill when the funds move together. They close
  one ladder over the last year and 12 of the 25 are open at the end, so most of the account is held, not
  traded.
- The list behaves like fewer than 25 independent bets because of the duplicates above.

### Without the near-duplicates

`tools/universes/eu-etf-25-dedup.csv`: the same 25 funds in turnover order, keeping a fund only when its weekly
return correlation with every fund already kept is under 0.90 (from 2023-12-01), the cap used for the ETF side
of ADR 0001's universe. That keeps 12: `XEON`, `EUNK`, `SPYN`, `D5BG`, `EXS3`, `XB4A`, `USCP`, `IBCH`, `ENOA`,
`SC0U`, `XMK9`, `LYMD` (all `.DE`); the highest correlation left is 0.88. Dropped: the four DAX and three Euro
Stoxx 50 funds, `XSX6` and `IUSK` (0.95 or more with `EUNK`), `IS3U`, `XMAW`, `SXRJ` and `IBCF`. Same account,
rungs, windows and seeds as above. All 30 seeds gave the same result: with 12 mostly uncorrelated funds there
are almost no same-day funding conflicts.

| Variant | 2y return | 2y net | 2y max DD | 1y return | 1y net | 1y max DD | Closed (2y / 1y) |
|---|---|---|---|---|---|---|---|
| R1 hold (funded) | 31.8% | €12,736 | 12.5% | 11.9% | €4,762 | 4.9% | 0 / 0 |
| Flat 13/13/13 | 28.8% | €11,513 | 10.8% | 10.6% | €4,256 | 5.8% | 22 / 9 |
| Flat 21/21/21 | 28.8% | €11,503 | 12.8% | 11.2% | €4,494 | 5.4% | 14 / 3 |
| TP 21/13/8 | 28.8% | €11,503 | 12.8% | 11.2% | €4,494 | 5.4% | 14 / 3 |
| TP 21/8/3 | 28.8% | €11,503 | 12.8% | 11.2% | €4,494 | 5.4% | 14 / 3 |
| Breakeven stop, next-Fibonacci TP | 26.5% | €10,614 | 11.0% | 9.2% | €3,691 | 6.1% | 29 / 16 |
| Decision, TP 8/5/3 | 26.1% | €10,432 | 10.6% | 8.8% | €3,503 | 5.8% | 31 / 14 |
| Half rungs 4/6.5/10.5, TP 5/3/2, max 20 | 12.3% | €4,920 | 5.5% | 4.6% | €1,843 | 2.9% | 46 / 24 |

- Against the full 25 the Decision gains 4 points over two years (26.1% against 22.1%) with a lower drawdown
  (10.6% against 13.0%); half rungs fall from 21.0% to 12.3%.
- The hold's lead over the Decision narrows from 12.6 points to 5.7 over two years; over the last year the
  wider TPs lead the Decision by 2.4 points.
- Ten or eleven of the 12 funds are open at the end, so most of the account is held, not traded.

## Top 25 European dividend stocks by turnover

`tools/universes/eu-stocks-25.csv`: the first 25 rows of live.deutsche-boerse.com's equities search with
region Europe, dividend yield at least 4%, P/E at least 10, at least 50m shares, market capitalisation at
least €1bn and the open market, sorted by turnover. Symbols are the Xetra symbols on each stock's page, run
as `<symbol>.DE`, or `.F` where the Xetra listing was too short or thin: 15 run on Xetra and 10 on Frankfurt
(`7MP`, `LGI`, `7PI`, `MPI0`, `NZM2`, `1T4`, `9TG`, `BAKA`, `A16` and the shortest history, M&G since
2019-10); Frankfurt is thinner and the backtest does not model its spreads. Unipol (`UIPN`) and Partners
Group (`P2H`) were gappy on both listings (406 and 484 bars of 763 since 2023-12) and were replaced by the
next two by turnover, ASR Nederland (`A16.F`) and Michelin (`MCHA.DE`). Every other stock has at least three
years of EUR history with no gaps. The page shows one day's turnover (2026-12-04). The list was not
de-duplicated; it holds many banks and insurers that probably move together.

€40k, `8/13/21%` rungs, from 2024-12-06 and 2025-12-06, median of 30 seeds with p10–p90 for return.

| Variant | 2y return | 2y net | 2y max DD | 1y return | 1y net | 1y max DD | Closed (2y / 1y) |
|---|---|---|---|---|---|---|---|
| R1 hold (funded) | 36.9% (34.7–38.4) | €14,754 | 15.5% | 25.4% (25.4–25.4) | €10,169 | 6.9% | 0 / 0 |
| Breakeven stop, next-Fibonacci TP | 32.6% (26.3–37.1) | €13,052 | 15.3% | 20.0% (17.6–22.2) | €8,006 | 7.6% | 59 / 35 |
| Half rungs 4/6.5/10.5, TP 5/3/2, max 20 | 31.5% (31.0–31.9) | €12,598 | 8.7% | 11.2% (10.8–11.6) | €4,498 | 6.1% | 156 / 69 |
| Decision, TP 8/5/3 | 30.4% (23.3–33.9) | €12,170 | 15.4% | 18.3% (15.6–21.0) | €7,317 | 8.9% | 51.5 / 32 |
| TP 21/13/8 | 21.0% (17.2–27.6) | €8,413 | 16.1% | 27.1% (23.1–31.1) | €10,847 | 6.4% | 20 / 14.5 |
| TP 21/8/3 | 21.0% (17.2–27.6) | €8,413 | 16.1% | 27.1% (23.1–31.1) | €10,847 | 6.4% | 20 / 14.5 |
| Flat 21/21/21 | 21.0% (17.2–27.6) | €8,413 | 16.1% | 27.1% (23.1–31.1) | €10,847 | 6.4% | 20 / 14.5 |
| Flat 13/13/13 | 14.9% (10.4–19.9) | €5,963 | 19.6% | 20.4% (17.2–23.6) | €8,156 | 9.4% | 28 / 21 |

- The windows disagree: over two years the small TPs beat the wide ones (Decision 30.4% against 21.0%) and
  over the last year the order reverses (18.3% against 27.1%). The 21% variants are identical because the
  deep rungs rarely fill.
- Half rungs match the Decision over two years (31.5%) with a drawdown of 8.7% against 15.4%, and fall far
  behind over the last year (11.2%).
- Funding order matters here: the Decision's two-year return spans 23.3% to 33.9% across seeds, wider than on
  the ETF lists.
- The funded R1 hold leads over two years (36.9%) and the wide TPs lead over the last year.

## Weekly €100 buy-and-hold on the entry signal

`tools/weekly_dca_backtest.mjs`. Asked because the funded R1 hold led on several lists: what if, instead of a
ladder, €100 of new money buys one instrument a week and is never sold (about €400 a month)? Signal: the first
day of the week with any score≥2 close entry buys one signalled instrument, picked by a seeded shuffle. Blind:
the first trading day of the week buys a random instrument. Weeks without a signal buy nothing. Medians of 30
seeds; value at the end is taxed like a sale, per lot. Lists: the 25 ETFs, the 25 dividend stocks and both
together (`tools/universes/eu-mixed-50.csv`).

| List | Window | Mode | Invested | Net | Return | XIRR/yr |
|---|---|---|---|---|---|---|
| ETFs | 2y | signal | 9,100 | 1,029 | 11.3% | 11.5% |
| ETFs | 2y | blind | 10,500 | 1,217 | 11.6% | 11.3% |
| ETFs | 1y | signal | 4,600 | 229 | 5.0% | 10.8% |
| ETFs | 1y | blind | 5,200 | 210 | 4.0% | 8.2% |
| Stocks | 2y | signal | 10,400 | 1,847 | 17.8% | 17.2% |
| Stocks | 2y | blind | 10,500 | 2,022 | 19.3% | 18.5% |
| Stocks | 1y | signal | 5,200 | 468 | 9.0% | 18.5% |
| Stocks | 1y | blind | 5,200 | 331 | 6.4% | 13.0% |
| Mixed | 2y | signal | 10,400 | 1,746 | 16.8% | 16.3% |
| Mixed | 2y | blind | 10,500 | 1,628 | 15.5% | 15.0% |
| Mixed | 1y | signal | 5,200 | 431 | 8.3% | 17.0% |
| Mixed | 1y | blind | 5,200 | 271 | 5.2% | 10.6% |

- The signal leads blind buying by 3-6 points of XIRR over the last year and is level or behind over two years.
  Both gaps are inside the seed spread (3-10 points of return), so the entry signal shows no clear edge here.
- Stocks return about 17% a year against 11% for the ETFs, the same order as in the ladder tests.

On the 91-instrument watchlist (`tools/universes/diversified-91.csv`) the signal bought every week, since some
instrument always has an entry:

| Window | Mode | Invested | Net | Return | XIRR/yr |
|---|---|---|---|---|---|
| 2y | signal | 10,500 | 1,569 | 14.9% | 14.5% |
| 2y | blind | 10,500 | 1,707 | 16.3% | 15.7% |
| 1y | signal | 5,200 | 265 | 5.1% | 10.4% |
| 1y | blind | 5,200 | 384 | 7.4% | 15.1% |

- Here the signal trails blind buying on both windows, inside the seed spread (1y return 0.7-9.2% against
  1.1-13.7%). The smaller lists had it ahead over the last year, so the lead there was not robust.

Profit over time on the same list, two years, as a share of the money invested up to each date (after tax,
30 seeds; the script returns the daily curve as `curve`):

| Date | Invested | Signal p10 | Signal p50 | Signal p90 | Signal p95 | Blind p90 | Blind p95 |
|---|---|---|---|---|---|---|---|
| 2025-02-05 | 1,000 | -0.2% | 2.2% | 4.3% | 6.0% | 3.4% | 3.8% |
| 2025-05-27 | 2,600 | -2.2% | -0.3% | 2.6% | 2.7% | 3.2% | 3.6% |
| 2025-09-10 | 4,100 | 0.5% | 2.7% | 5.5% | 6.3% | 5.9% | 6.1% |
| 2025-12-30 | 5,700 | 4.0% | 7.4% | 9.8% | 11.8% | 8.6% | 10.2% |
| 2026-04-21 | 7,300 | 9.6% | 13.4% | 16.1% | 18.1% | 15.4% | 16.9% |
| 2026-08-06 | 8,800 | 12.8% | 16.3% | 19.5% | 20.5% | 18.7% | 20.4% |
| 2026-09-29 | 9,600 | 8.8% | 11.9% | 17.0% | 17.6% | 16.3% | 17.6% |
| 2026-11-20 | 10,300 | 4.7% | 8.1% | 11.3% | 11.8% | 12.0% | 12.1% |
| 2026-12-04 | 10,500 | 11.0% | 15.2% | 18.7% | 19.2% | 18.6% | 18.9% |

- The signal's p95 peaks at 22.0% (2026-08-21) and ends at 19.2% (€2,017); profit fell by about 8 points of
  the invested sum between August and November 2026 before recovering.
- p90 and p95 are ranks of the weekly pick's luck: the p10-p95 band is wide, and p95 over 30 seeds is noisy.

The same curves on the two 25-instrument lists (signal; blind p90/p95 for comparison):

| List | Date | Invested | p10 | p50 | p90 | p95 | Blind p90/p95 |
|---|---|---|---|---|---|---|---|
| ETFs | 2025-05-27 | 1,900 | 3.0% | 3.8% | 5.0% | 5.3% | 6.4% / 6.9% |
| ETFs | 2025-12-30 | 4,700 | 6.1% | 6.7% | 7.8% | 8.0% | 9.4% / 9.7% |
| ETFs | 2026-04-21 | 6,100 | 7.4% | 8.4% | 9.9% | 10.2% | 10.2% / 11.2% |
| ETFs | 2026-08-06 | 7,500 | 12.6% | 13.6% | 15.1% | 15.6% | 16.5% / 17.3% |
| ETFs | 2026-11-20 | 8,900 | 6.3% | 7.0% | 8.7% | 8.7% | 8.3% / 9.0% |
| ETFs | 2026-12-04 | 9,100 | 10.5% | 11.3% | 12.7% | 13.1% | 12.6% / 12.8% |
| Stocks | 2025-05-27 | 2,400 | 5.1% | 8.2% | 10.3% | 12.0% | 11.0% / 14.3% |
| Stocks | 2025-12-30 | 5,600 | 9.3% | 11.8% | 14.2% | 14.3% | 17.0% / 18.6% |
| Stocks | 2026-04-21 | 7,200 | 7.8% | 11.3% | 14.2% | 15.3% | 19.3% / 20.3% |
| Stocks | 2026-08-06 | 8,700 | 16.2% | 19.1% | 22.3% | 22.9% | 26.2% / 29.4% |
| Stocks | 2026-11-20 | 10,200 | 10.8% | 12.9% | 14.6% | 15.2% | 17.6% / 19.4% |
| Stocks | 2026-12-04 | 10,400 | 15.6% | 17.8% | 19.5% | 20.4% | 21.6% / 23.4% |

- All three lists peak in August 2026 (p95 16.3% ETFs on 08-14, 23.7% stocks on 08-07) and dip into November.
- The p10-p95 band at the end is 2.6 points for the ETFs, 4.8 for the stocks and 8.2 for the 91-instrument list.
- On the ETFs and stocks blind buying leads at p90 and p95 for most of the window, by 2-6 points on the stocks;
  on the 91-instrument list the two curves are close. The signal shows no consistent edge.

On the ten large instruments (the list of the section above; 30 seeds, taxed like a sale):

| Window | Mode | Buys | Invested | Net | Return | Return range | XIRR/yr |
|---|---|---|---|---|---|---|---|
| 2y | signal | 103 | 10,300 | 1,862 | 18.1% | 16.5-21.0% | 17.6% |
| 2y | blind | 105 | 10,500 | 1,932 | 18.4% | 14.0-21.7% | 17.7% |
| 1y | signal | 52 | 5,200 | 502 | 9.6% | 7.5-12.7% | 19.9% |
| 1y | blind | 52 | 5,200 | 419 | 8.1% | 4.9-11.4% | 16.6% |

| Date (2y) | Invested | p10 | p50 | p90 | p95 | Blind p90/p95 |
|---|---|---|---|---|---|---|
| 2025-02-05 | 1,000 | -0.6% | 0.2% | 1.0% | 1.6% | 2.7% / 3.5% |
| 2025-05-27 | 2,600 | -10.6% | -8.5% | -6.8% | -6.7% | -0.2% / 2.4% |
| 2025-09-10 | 3,900 | -4.3% | -2.5% | -1.4% | -1.3% | 6.1% / 6.7% |
| 2025-12-30 | 5,500 | 1.8% | 2.8% | 5.2% | 5.6% | 9.7% / 10.6% |
| 2026-04-21 | 7,100 | 9.2% | 11.5% | 14.8% | 15.1% | 17.2% / 19.2% |
| 2026-08-06 | 8,600 | 17.4% | 19.5% | 22.5% | 22.8% | 26.3% / 27.1% |
| 2026-11-20 | 10,100 | 11.1% | 12.4% | 13.3% | 14.2% | 14.5% / 16.0% |
| 2026-12-04 | 10,300 | 16.9% | 18.1% | 19.3% | 20.6% | 20.7% / 21.5% |

- The signal matches blind buying over two years and leads by 3 points of XIRR over the last year, both inside
  the seed spread.
- This list had the deepest early loss: -8.5% at the median in spring 2025, and the p95 stayed below zero until
  after September 2025, while blind buying was at or above zero. The p95 peaks at 25.3% (2026-06-30).
- The p10-p95 band at the end is 3.7 points, the narrowest of the lists: with ten instruments the weekly pick
  matters less.

On Nvidia and AMD (`NVD.DE`, `AMD.DE`; 30 seeds, taxed like a sale):

| Window | Mode | Buys | Invested | Net | Return | Return range | XIRR/yr |
|---|---|---|---|---|---|---|---|
| 2y | signal | 66 | 6,600 | 2,541 | 38.5% | 30.2-45.6% | 40.0% |
| 2y | blind | 105 | 10,500 | 6,302 | 60.0% | 42.1-80.9% | 54.5% |
| 1y | signal | 38 | 3,800 | 272 | 7.2% | 2.9-12.2% | 15.4% |
| 1y | blind | 52 | 5,200 | 508 | 9.8% | -5.3-20.2% | 20.1% |

| Date (2y) | Invested | p10 | p50 | p90 | p95 | Blind p90/p95 |
|---|---|---|---|---|---|---|
| 2025-02-05 | 700 | -8.0% | -6.7% | -5.7% | -5.7% | -8.9% / -8.5% |
| 2025-05-27 | 1,400 | 2.1% | 3.0% | 3.7% | 3.7% | 2.3% / 2.5% |
| 2025-09-10 | 1,900 | 23.3% | 23.7% | 24.0% | 24.1% | 23.3% / 23.4% |
| 2025-12-30 | 3,100 | 25.7% | 26.3% | 27.6% | 28.0% | 35.7% / 36.5% |
| 2026-04-21 | 4,200 | 38.4% | 39.5% | 41.7% | 42.0% | 52.8% / 54.4% |
| 2026-08-06 | 5,200 | 75.3% | 79.6% | 84.2% | 85.7% | 109.6% / 116.0% |
| 2026-09-29 | 5,800 | 97.5% | 102.9% | 108.8% | 110.4% | 141.7% / 151.1% |
| 2026-11-20 | 6,400 | 31.2% | 35.1% | 40.2% | 41.0% | 65.8% / 73.3% |
| 2026-12-04 | 6,600 | 35.1% | 38.9% | 44.2% | 45.0% | 71.1% / 78.9% |

- Blind buying beats the signal by a wide margin (XIRR 54.5% against 40.0% over two years, 20.1% against 15.4%
  over the last year). The signal skipped weeks (66 buys in 105, 38 in 52), and the money it held back missed
  the strongest run of the two stocks.
- Profit peaked in late September 2026 and then fell sharply: the signal's p95 went from 123.8% (2026-10-06) to
  45.0% at the end, blind p95 from 151% to 79%.

On Intel and Oracle (`INL.DE`, `ORC.DE`; 30 seeds, taxed like a sale):

| Window | Mode | Buys | Invested | Net | Return | Return range | XIRR/yr |
|---|---|---|---|---|---|---|---|
| 2y | signal | 79 | 7,900 | 648 | 8.2% | 4.2-12.0% | 8.7% |
| 2y | blind | 105 | 10,500 | 1,587 | 15.1% | 3.2-35.2% | 14.6% |
| 1y | signal | 44 | 4,400 | -485 | -11.0% | -15.7 to -7.4% | -20.7% |
| 1y | blind | 52 | 5,200 | -919 | -17.7% | -26.7 to -11.3% | -33.1% |

| Date (2y) | Invested | p10 | p50 | p90 | p95 | Blind p90/p95 |
|---|---|---|---|---|---|---|
| 2025-02-05 | 700 | -1.0% | -1.0% | -1.0% | -1.0% | -0.5% / 0.0% |
| 2025-05-27 | 1,500 | -6.1% | -6.1% | -4.9% | -4.9% | -4.2% / -4.1% |
| 2025-09-10 | 2,300 | 41.1% | 41.1% | 46.1% | 46.1% | 44.3% / 46.2% |
| 2025-12-30 | 3,900 | 10.3% | 10.8% | 11.6% | 11.6% | 23.8% / 27.1% |
| 2026-04-21 | 5,400 | 45.6% | 48.8% | 51.9% | 53.2% | 71.1% / 79.1% |
| 2026-08-06 | 6,500 | 71.1% | 77.1% | 82.6% | 85.0% | 107.2% / 117.6% |
| 2026-09-29 | 7,200 | 85.7% | 92.2% | 98.0% | 101.1% | 126.0% / 137.5% |
| 2026-11-20 | 7,700 | -1.6% | 1.6% | 4.2% | 4.7% | 16.3% / 20.9% |
| 2026-12-04 | 7,900 | 4.9% | 8.3% | 11.1% | 11.7% | 24.3% / 29.2% |

- Almost all of the paper gain was given back in the autumn of 2026: the signal's p95 went from 159.4%
  (2026-06-22) to 11.7%, the median from about 92% to 8%.
- The signal skipped weeks (79 buys in 105, 44 in 52). Over two years that cost it the run-up (XIRR 8.7%
  against 14.6%); over the last year, while the stocks fell, skipping lost less (-20.7% against -33.1%).
- With two instruments the early rows have one or two buys and the percentiles coincide.

### Semi-blind: deposit weekly, buy on the MACD trigger

`--semi`. €100 is deposited on the first trading day of each week and waits as cash. On any day an instrument
shows the MACD red morning-star trough (the screener trigger on its own, no score), all free cash is split
equally across that day's signalled instruments and bought at the close; nothing is sold. Deterministic, so
one run; blind is the 30-seed median from above.

| List | Window | Semi net | Semi return | Semi XIRR | Blind net | Blind return | Blind XIRR |
|---|---|---|---|---|---|---|---|
| 91 watchlist | 2y | 1,478 | 14.1% | 13.6% | 1,707 | 16.3% | 15.7% |
| 91 watchlist | 1y | 319 | 6.1% | 12.5% | 384 | 7.4% | 15.1% |
| 25 ETFs | 2y | 1,227 | 11.7% | 11.4% | 1,217 | 11.6% | 11.3% |
| 25 ETFs | 1y | 240 | 4.6% | 9.4% | 210 | 4.0% | 8.2% |
| 25 stocks | 2y | 1,612 | 15.4% | 14.9% | 2,022 | 19.3% | 18.5% |
| 25 stocks | 1y | 273 | 5.3% | 10.7% | 331 | 6.4% | 13.0% |
| Mixed 50 | 2y | 1,445 | 13.8% | 13.3% | 1,628 | 15.5% | 15.0% |
| Mixed 50 | 1y | 294 | 5.6% | 11.5% | 271 | 5.2% | 10.6% |
| 10 large | 2y | 1,863 | 17.7% | 17.1% | 1,932 | 18.4% | 17.7% |
| 10 large | 1y | 342 | 6.6% | 13.5% | 419 | 8.1% | 16.6% |
| NVD + AMD | 2y | 5,154 | 49.1% | 45.2% | 6,302 | 60.0% | 54.5% |
| NVD + AMD | 1y | -622 | -12.0% | -22.9% | 508 | 9.8% | 20.1% |
| INL + ORC | 2y | 1,010 | 9.6% | 9.4% | 1,587 | 15.1% | 14.6% |
| INL + ORC | 1y | -1,018 | -19.6% | -36.4% | -919 | -17.7% | -33.1% |

Deposits are 10,500 over two years and 5,200 over one.

- The trigger fires so often that cash rarely waits: it bought in 97-105 of 105 weeks on the larger lists, and
  average idle cash is under 20 on the 25- and 10-instrument lists. The mode is blind buying with a
  signal-picked set, and it adds no clear edge.
- On the two-instrument lists it bought in only 51-60 weeks and cash waited (average 97-162). That cost it on
  NVD + AMD (XIRR 45.2% against 54.5% over two years) and turned the last year from +20.1% to -22.9%.

Semi-blind profit over time: net profit after tax as a share of all deposits up to the date (two years).

| List | 2025-05-27 | 2025-09-10 | 2025-12-30 | 2026-04-21 | 2026-08-06 | 2026-11-20 | End |
|---|---|---|---|---|---|---|---|
| 91 watchlist | -0.7% | 2.4% | 5.5% | 10.6% | 14.3% | 8.4% | 14.1% |
| 25 ETFs | 3.3% | 4.0% | 6.2% | 8.5% | 12.7% | 8.2% | 11.7% |
| 25 stocks | 7.5% | 6.7% | 11.0% | 12.1% | 20.5% | 11.4% | 15.4% |
| Mixed 50 | 5.6% | 5.3% | 8.3% | 9.8% | 16.3% | 9.9% | 13.8% |
| 10 large | -3.8% | 2.3% | 6.8% | 12.7% | 22.2% | 12.1% | 17.7% |
| NVD + AMD | 1.9% | 20.3% | 31.4% | 44.9% | 87.3% | 44.5% | 49.1% |
| INL + ORC | -2.4% | 39.7% | 15.2% | 52.2% | 78.7% | 3.1% | 9.6% |

Peak day (best share on a day with at least 1,000 deposited; 1y window: at least 500):

| List | 2y peak | Date | Profit | Deposited | 1y peak | Date | 1y end |
|---|---|---|---|---|---|---|---|
| 91 watchlist | 14.9% | 2026-08-11 | 1,325 | 8,900 | 7.0% | 2026-11-11 | 6.1% |
| 25 ETFs | 13.2% | 2026-08-14 | 1,174 | 8,900 | 6.0% | 2026-11-13 | 4.6% |
| 25 stocks | 21.2% | 2026-08-07 | 1,863 | 8,800 | 9.1% | 2026-07-31 | 5.3% |
| Mixed 50 | 16.7% | 2026-08-07 | 1,473 | 8,800 | 7.4% | 2026-08-07 | 5.6% |
| 10 large | 22.7% | 2026-08-10 | 2,022 | 8,900 | 10.7% | 2026-08-11 | 6.6% |
| NVD + AMD | 125.2% | 2026-10-06 | 12,149 | 9,700 | 33.9% | 2026-10-06 | -12.0% |
| INL + ORC | 146.4% | 2026-06-22 | 12,009 | 8,200 | 74.7% | 2026-05-11 | -19.6% |

- The five broad lists peak in August 2026 and give back 1-6 points by the end of two years. Deposits keep
  growing, so the euro profit can peak later than the share: October or November on the 91 watchlist, the ETFs,
  the mixed list and the ten large instruments.
- The two-instrument lists reach 125% and 146% on a few large holdings: NVD + AMD gives back 76 points, INL + ORC
  137 points (ending at 9.6%).

![Semi-blind weekly profit over two years](0004-semi-blind-profit.svg)

Two y-axes: the five broad lists on the left, NVD + AMD and INL + ORC (dashed) on the right, because those two
reach 125-146% against 22% at most. The scales differ, so read the dashed lines against the right axis only.

### Amazon and Tesla

`AMZ.DE` and `TL0.DE` (Xetra). Tesla was not in the research DB; its Xetra bars come from Yahoo, and the ticker
was not checked on the Deutsche Börse site. 30 seeds, taxed like a sale; the semi-blind run is deterministic.

| Window | Mode | Buys | Invested | Net | Return | Return range | XIRR/yr |
|---|---|---|---|---|---|---|---|
| 2y | signal | 86 | 8,600 | 1,479 | 17.2% | 16.7-17.8% | 18.3% |
| 2y | blind | 105 | 10,500 | 1,677 | 16.0% | 13.6-17.6% | 15.4% |
| 2y | semi-blind | 65 | 10,500 deposited | 1,565 | 14.9% | | 14.4% |
| 1y | signal | 48 | 4,800 | 525 | 10.9% | 10.3-11.9% | 22.8% |
| 1y | blind | 52 | 5,200 | 576 | 11.1% | 8.9-13.2% | 22.9% |
| 1y | semi-blind | 38 | 5,200 deposited | 523 | 10.1% | | 20.8% |

| Date (2y) | Invested | p10 | p50 | p90 | p95 | Blind p90/p95 | Semi-blind |
|---|---|---|---|---|---|---|---|
| 2025-05-27 | 1,600 | 3.2% | 3.9% | 5.0% | 5.0% | 1.6% / 1.8% | -5.6% |
| 2025-09-10 | 2,900 | 5.9% | 6.1% | 6.3% | 6.3% | 4.1% / 5.0% | 2.0% |
| 2025-12-30 | 4,200 | 17.4% | 18.2% | 19.2% | 19.6% | 14.2% / 15.1% | 12.2% |
| 2026-04-21 | 5,600 | 9.6% | 9.9% | 10.2% | 10.4% | 8.5% / 9.1% | 5.4% |
| 2026-08-06 | 7,000 | 3.2% | 4.0% | 5.0% | 5.2% | 6.1% / 7.8% | 0.8% |
| 2026-11-20 | 8,400 | 7.9% | 8.2% | 8.8% | 8.9% | 8.7% / 8.9% | 5.7% |
| 2026-12-04 | 8,600 | 17.0% | 17.2% | 17.6% | 17.7% | 17.2% / 17.3% | 14.9% |

- The three modes land within a few points of each other, inside the seed spread: no edge from the signal.
- Profit peaked early (semi-blind 21.1% on 2025-11-03 with 4,900 deposited) and sat well below that through 2026
  before recovering to 15-18%. A calm pair: the signal's p10-p95 band at the end is 0.7 points.

### Microsoft and Apple, one instrument each

`MSF.DE` and `APC.DE` (Xetra). With one instrument there is no pick to shuffle, so the 30 seeds give identical
results and one column per mode is enough. Taxed like a sale; the semi-blind run is deterministic.

| Instrument | Window | Mode | Buys | Invested | Net | Return | XIRR/yr |
|---|---|---|---|---|---|---|---|
| Microsoft | 2y | signal | 35 | 3,500 | 157 | 4.5% | 4.8% |
| Microsoft | 2y | blind | 105 | 10,500 | 514 | 4.9% | 4.8% |
| Microsoft | 2y | semi-blind | 40 | 10,500 deposited | 447 | 4.3% | 4.2% |
| Microsoft | 1y | signal | 19 | 1,900 | 113 | 5.9% | 12.7% |
| Microsoft | 1y | blind | 52 | 5,200 | 393 | 7.6% | 15.5% |
| Microsoft | 1y | semi-blind | 20 | 5,200 deposited | 353 | 6.8% | 13.9% |
| Apple | 2y | signal | 33 | 3,300 | 1,415 | 42.9% | 37.1% |
| Apple | 2y | blind | 105 | 10,500 | 3,962 | 37.7% | 35.3% |
| Apple | 2y | semi-blind | 30 | 10,500 deposited | 4,014 | 38.2% | 35.7% |
| Apple | 1y | signal | 19 | 1,900 | 629 | 33.1% | 54.6% |
| Apple | 1y | blind | 52 | 5,200 | 1,216 | 23.4% | 50.2% |
| Apple | 1y | semi-blind | 17 | 5,200 deposited | 1,101 | 21.2% | 45.2% |

Profit over time (2y, share of money invested so far; signal / blind / semi-blind):

| Date | Microsoft | Apple |
|---|---|---|
| 2025-05-27 | 5.0% / 4.9% / 3.3% | -15.4% / -15.1% / -9.5% |
| 2025-09-10 | 6.6% / 6.4% / 5.2% | -2.4% / -2.7% / 0.9% |
| 2025-12-30 | 1.5% / 1.1% / 0.6% | 14.1% / 11.9% / 14.2% |
| 2026-04-21 | -8.3% / -8.3% / -8.3% | 8.8% / 8.4% / 10.1% |
| 2026-08-06 | 10.9% / 10.3% / 9.5% | 24.3% / 22.2% / 23.5% |
| 2026-11-20 | 11.6% / 11.9% / 11.1% | 41.1% / 36.8% / 37.3% |
| 2026-12-04 | 4.5% / 4.9% / 4.3% | 42.9% / 37.7% / 38.2% |

- Microsoft: the semi-blind peak is 22.2% (2026-11-04, 2,244 on 10,100 deposited) and it ended at 4.3% (447);
  almost all the euro gain went in the last month. The signal fired in 35 of 105 weeks and adds nothing.
- Apple: the semi-blind peak is 41.3% (2026-11-27, 4,295 on 10,400 deposited), ending at 38.2%. The signal bought
  in 33 of 105 weeks and is 1-5 points of XIRR ahead of blind buying, which on one instrument is not an edge.

### Alphabet, one instrument

`ABEA.DE` (Class A, Xetra). Not in the research DB; its bars come from Yahoo and the ticker was not checked on the
Deutsche Börse site. One instrument, so the seeds give identical results.

| Window | Mode | Buys | Invested | Net | Return | XIRR/yr |
|---|---|---|---|---|---|---|
| 2y | signal | 48 | 4,800 | 567 | 11.8% | 13.3% |
| 2y | blind | 105 | 10,500 | 2,133 | 20.3% | 19.5% |
| 2y | semi-blind | 36 | 10,500 deposited | 2,014 | 19.2% | 18.4% |
| 1y | signal | 32 | 3,200 | -257 | -8.0% | -17.0% |
| 1y | blind | 52 | 5,200 | -399 | -7.7% | -15.0% |
| 1y | semi-blind | 21 | 5,200 deposited | -369 | -7.1% | -13.9% |

| Date (2y) | Invested (signal) | Signal | Blind | Semi-blind |
|---|---|---|---|---|
| 2025-05-27 | 1,100 | -10.3% | -6.1% | -7.6% |
| 2025-09-10 | 1,500 | 22.2% | 24.3% | 21.8% |
| 2025-12-30 | 1,900 | 44.0% | 45.0% | 42.4% |
| 2026-04-21 | 2,600 | 41.4% | 44.5% | 42.4% |
| 2026-08-06 | 3,500 | 39.8% | 46.8% | 44.9% |
| 2026-11-20 | 4,700 | 6.5% | 14.8% | 13.8% |
| 2026-12-04 | 4,800 | 11.8% | 20.3% | 19.2% |

- The semi-blind peak is 65.6% (2026-05-18, 5,049 on 7,700 deposited) and it ended at 19.2% (2,014): about two
  thirds of the gain was given back, mostly after August 2026.
- The signal bought in 48 of 105 weeks, skipped much of the run-up and trails blind buying by about 6 points of
  XIRR over two years; over the last year all three modes lose.

### Alphabet with an account take-profit

Semi-blind buying on `ABEA.DE` plus an account-level take-profit: when the net profit after tax of the held lots
reaches the TP percentage of their cost, everything is sold at that close. Only the €100 weekly deposit is ever
added; no outside money tops up a restart.

Two restart rules, then a cap on each entry:

- **Restart now**: re-buy at the same close with min(2× the cycle cost, cash). Cash after a sale is the whole
  account, so this re-invests all of it and the 2× is never reached. It is sell and rebuy, and costs only the tax.
- **Cash-wait**: keep the proceeds as cash until the next MACD trigger. Each trigger spends min(€200, cash), so the
  account re-enters in steps of €200 and falls back to the weekly €100 only once cash is down to the deposit.

| Window | Variant | TP sales | Entries | Net | Return | XIRR/yr |
|---|---|---|---|---|---|---|
| 2y | No TP | 0 | 36 | 2,014 | 19.2% | 18.4% |
| 2y | No TP, €200 cap | 0 | 54 | 1,365 | 13.0% | 12.6% |
| 2y | TP 20%, restart now | 3 | 39 | 1,848 | 17.6% | 17.0% |
| 2y | TP 12%, restart now | 4 | 40 | 1,834 | 17.5% | 16.8% |
| 2y | TP 20%, cash-wait, €200 | 3 | 57 | 968 | 9.2% | 9.0% |
| 2y | TP 12%, cash-wait, €200 | 3 | 57 | 519 | 4.9% | 4.9% |
| 1y | No TP | 0 | 21 | -369 | -7.1% | -13.9% |
| 1y | No TP, €200 cap | 0 | 28 | -313 | -6.0% | -11.8% |
| 1y | TP 20%, restart now | 1 | 22 | -404 | -7.8% | -15.1% |
| 1y | TP 12%, restart now | 2 | 23 | -399 | -7.7% | -15.0% |
| 1y | TP 20%, cash-wait, €200 | 1 | 32 | -90 | -1.7% | -3.5% |
| 1y | TP 12%, cash-wait, €200 | 1 | 32 | -231 | -4.4% | -8.8% |

Idle cash explains the cash-wait gap over two years: average cash is 4,440 (TP 20%) and 4,231 (TP 12%), and 7,508
and 7,058 sit uninvested at the end, against 257 and 400 with no TP.

- With no outside money, restart-now TP only gives up tax early: 2y net 1,848 and 1,834 against 2,014.
- Sitting in cash costs most of the 2y return (XIRR 9.0% and 4.9% against 18.4%) because the account is out of the
  market while Alphabet rises. Over the last year it wins (-90 against -369 at 20%) because the sale on 2026-05-04
  came before the autumn drop. That is one sale on one instrument, not an edge.
- The €200 cap alone costs 2y return (13.0% against 19.2%) and barely helps over 1y.
- Every entry in the cash-wait and no-TP runs is on a MACD trigger day. The restart-now runs add forced re-entries on
  the TP day that no signal produced (3 in the 2y 20% run).

## Test 1: swing rise as an R1 gate

Rule: R1 only (not R2 or R3) when the instrument's own percentile of its HL → HH rises, over every swing confirmed before the entry bar (ADR 0003), is at least the R1 net TP of 8%. The day's candidates are ranked by that percentile, highest first, and one R1 opens a day; passed-over candidates are not queued and enter later only if the score entry fires again. An instrument needs five prior rises to have a percentile.

The control keeps the one-R1-a-day cap but ranks by the classifier (`tools/classifier.mjs`) with no swing gate, so the gate is measured on its own.

| Window | Variant | Return | Net | Max DD | Closed |
|---|---|---|---|---|---|
| 2 years | Gate p33 | 8.3% | €3,308 | 16.9% | 50 |
| 2 years | Gate median | −7.0% | −€2,784 | 20.3% | 40 |
| 2 years | Gate p90 | −12.0% | −€4,781 | 19.0% | 26 |
| 2 years | Control, classifier, 1/day | 12.5% | €5,013 | 22.3% | 24 |
| 1 year | Gate p33 | 12.0% | €4,800 | 15.1% | 39 |
| 1 year | Gate median | 6.5% | €2,589 | 16.9% | 37 |
| 1 year | Gate p90 | 5.8% | €2,333 | 17.5% | 35 |
| 1 year | Control, classifier, 1/day | 25.1% | €10,028 | 12.8% | 52 |

- A higher percentile is worse: p33 beats the median, which beats p90, in both windows. Instruments with large swings are not better entries, and ranking by swing size hurts.
- p33 is 4.2 points under the control over two years and 13.1 under over the last year, with a higher drawdown in the last year.
- The swing percentile does not predict which ladder turns cash over best. This agrees with ADR 0003, where no swing-structure gate protected entries.

## Test 2: shadow-ladder score

### Design

- **Score:** net profit per euro-day, where a ladder's euro-days are each leg's amount times the days it was held.
- **Evidence:** per instrument, shadow ladders and the run's own ladders are pooled. A shadow ladder is the live strategy replayed alone on the instrument's own bars with unlimited cash, so every instrument has history before its first real trade. It reads only data up to the ranking day. Shadow ladders are scaled to the account's capital so they and real ladders pool at the same size.
- **Open ladders** count, marked at the ranking day's close with profit taxed as in a sale, so a stuck ladder lowers its instrument's score while it is stuck. Closed ladders are weighted 2^(−age / 365 days) from their close, so old behaviour fades without a cliff.
- **Thin evidence:** `(net + k·μ) / (euroDays + k)`. μ is the pooled closed-ladder rate of all instruments that day, and k is the median euro-days of shadow ladders closed more than a year before the last bar (251,248 here). A new instrument therefore starts near the middle, not at the top by luck.
- **Order:** score descending, then more euro-days, then alphabetical, so a run never depends on file order. The rank is recomputed every trading day.
- **Source of trades:** the rank takes a list of ladders, so the app could later feed it real broker trades; this ADR evaluates the backtest only.
- **Pass:** return above both the seeded median and the classifier control, with max drawdown no more than 2 points worse, in the design window, on the 12-month holdout and over two years. The holdout is read after the rank is fixed. The holdout is not fresh data: the last year already appears in ADR 0001.

### Result

Single deterministic runs, except the seeded median of 30 (seeds 1–30). "1/day" adds the one-R1-a-day cap.

| Window | Variant | Return | Net | Max DD |
|---|---|---|---|---|
| Design | Rank | −9.3% | −€3,710 | 18.2% |
| Design | Rank, 1/day | −6.0% | −€2,389 | 22.5% |
| Design | Classifier | −8.6% | −€3,441 | 19.6% |
| Design | Classifier, 1/day | 0.4% | €177 | 22.3% |
| Design | Seeded median | −1.0% | −€419 | 16.4% |
| Holdout | Rank | 14.8% | €5,907 | 15.8% |
| Holdout | Rank, 1/day | 21.1% | €8,423 | 14.8% |
| Holdout | Classifier | 12.0% | €4,819 | 13.0% |
| Holdout | Classifier, 1/day | 25.1% | €10,028 | 12.8% |
| Holdout | Seeded median | 12.9% | €5,140 | 9.4% |
| Two years | Rank | 1.8% | €734 | 18.2% |
| Two years | Rank, 1/day | −2.8% | −€1,106 | 22.5% |
| Two years | Classifier | 19.1% | €7,624 | 19.6% |
| Two years | Classifier, 1/day | 12.5% | €5,013 | 22.3% |
| Two years | Seeded median | 20.8% | €8,323 | 16.4% |

- **It fails the pass test in every window.** On the design window both rank variants are below the seeded median and their matching classifier control. Over two years the rank is far below everything (1.8% against 20.8% and 19.1%).
- **On the holdout** the uncapped rank beats the seeded median and the classifier on return (14.8% against 12.9% and 12.0%) but its drawdown is 15.8% against 9.4%, over the 2-point limit. With the cap it beats the seeded median but loses to the capped classifier (21.1% against 25.1%).
- **The capped classifier's holdout lead is one window:** 25.1% on the holdout, 12.5% over two years, 0.4% on the design window.
- **Reliability.** The first evaluation pooled shadow ladders at a €1e12 basis against €40k real trades, which gave real trades about 1e-8 of the weight. The fix scaled the shadow ladders to the account's capital; the numbers barely moved, but the holdout had been read before the fix, so it is not blind.

## Decision

Pending. Settled so far:

- Do not rank by the swing rise percentile. It is worse than a classifier-ordered control in both windows.
- Do not adopt the shadow-ladder score as designed. It beats nothing consistently, and its results across windows depend on which single funding order they happen to produce, as the seeded runs do.
- Judge any deterministic rank against the seeded median over several seed sets, not one set, and against a rank-free deterministic control with the same cap.

## Open points

- A funding order matters more than any ranking tested. Neither rank explains why: the same strategy returns −9% to +34% across orders in one window. A study of what the good orders have in common (cash turnover, avoiding the four instruments that carry the stuck money) would say what a rank must capture.
- The classifier with a one-a-day cap is the strongest deterministic setup on the holdout and weak elsewhere. One window is not evidence.
- The shadow ladders use unlimited cash. A shadow with the same cash limit would show how much of a rank's value is funding order rather than instrument quality.

## Test 3: the best recent strategy opens the day's ladders

Instead of ranking instruments, rank strategies. Four sleeves (macd-limit entry with 8/13/21 at TP 8/8/8, swing-hh-hl with the scaled-prev ladder, psar exit, half rungs with at most 20 open) each run a standalone €40k shadow account from the start of the year before the test. Each day the sleeve with the best shadow equity change over the last 126 trading days, read before that day's bars, is the winner and the only one allowed to open new ladders, on any instrument. A ladder follows its opening sleeve's rungs and exit until it closes. One €40k account per calendar year, alphabetical funding, the 91 list; signals the shared cash cannot fund are dropped.

| Year | Winner-picks | Max drawdown | Closed / open | macd-limit | scaled-prev | psar | half |
|---|---|---|---|---|---|---|---|
| 2023 | −1.1% | 7.6% | 25 / 20 | −5.9% | 2.3% | −3.7% | 4.9% |
| 2024 | 19.9% | 6.1% | 63 / 9 | 21.3% | 21.7% | 17.4% | 12.6% |
| 2025 | 4.4% | 17.2% | 21 / 20 | 10.0% | 6.1% | 12.7% | 9.5% |
| 2026 | 11.5% | 8.6% | 37 / 8 | 16.5% | 29.7% | 20.4% | 20.3% |
| Mean | 8.7% | | | 10.5% | 14.9% | 11.7% | 11.8% |

Compounded over the four years: about +38%, against +55.8% for the fixed aggressive split of the same sleeves and about +64.5% for equal-weight buy-and-hold. The mean is below every sleeve held alone, and 2025 had the worst drawdown of the four years. Trailing return picks the sleeve that just did well, and the lead rotated: days as winner in 2023 were psar 95 and half 120 of 255, in 2024 scaled-prev 127 and half 96, in 2026 scaled-prev 132 and macd-limit 101. Switching did not capture the best sleeve of the year.

A limit order a sleeve placed while it was the winner still fills later, whoever leads then. The half sleeve's cap counts its own open ladders only.

## Harness

`tools/ladder_portfolio_backtest.mjs`, with unit tests in `tests/js/run_ladder_portfolio_backtest.mjs`:

- `--rise-gate none,p33,median,p90`: Test 1.
- `--one-per-day none,yes`: at most one R1 a day, ranked by the gate, the shadow score or `--priority classifier`.
- `--rank none,shadow` and `--rank-from 2015-01-01`: Test 2; `--rank-from` is where shadow history starts.
- `tools/weekly_dca_backtest.mjs --symbols <csv> --start <date> --seeds 30`: the weekly buy-and-hold test.
- `--semi` runs the semi-blind mode; `--tp <pct>`, `--restart now|wait` and `--entry-eur <n>` add the account take-profit, its restart rule and the per-trigger cap.
- `tools/ladder_winner_backtest.mjs --years 2023,2024,2025,2026 --score-days 126`: Test 3; `runPortfolio` takes `strategies` and `winnerAt` for it.
