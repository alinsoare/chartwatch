# ADR 0006: Monthly DCA per instrument with one take-profit per entry

**Status:** proposed — tested on 2015–2026 and 2020–2026 with 30 random 10 ETF + 10 stock draws. Holding every lot beats every take-profit level on XIRR, with or without reinvesting the sold money, and the entry signal does not help. Not adopted.

## Context

ADRs 0001–0005 test a ladder on one instrument with averaging-down rungs. This ADR tests the opposite shape: no rungs, new money every month, and each purchase is its own small position with its own take-profit.

## Strategy tested

- 20 instruments per draw: 10 ETFs and 10 stocks chosen at random from `tools/universes/diversified-91.csv`, among instruments with a bar in the first month of the window. 30 seeded draws per window.
- On the first trading day of each month every instrument accrues €100 (€2,000 a month in total).
- On the first close from then on where the instrument's entry signal holds, the whole accrued amount is bought as one lot. A month without a signal carries the money forward, so the next entry is €200, then €300, and so on. One lot per instrument per month at most.
- Each lot sells at a close when its net profit, after a 0.1% sale fee and 10% tax on the gain, reaches the TP percentage of its cost. A lot is never tested on its buy day. There is no stop-loss. Proceeds leave the account.
- Buys also pay 0.1%. Open lots and unspent cash are valued at the last close, with sale fee and tax applied to the lots, so the figures are net.
- TP levels: 10, 15, 25, 40, 60% net, and hold (no TP).
- Entries, all on daily closes: **blind** (the first trading day of the month, no signal; the control), **score:2** (the screener score ≥ 2; the harness's `score` is the same signal), **score+candle:2**, **macd** (score entry plus the MACD trough trigger), **candle** (a bullish candle pattern), **confirm** (score entry with a bullish pattern in the last three bars), and **psar-flip** (Parabolic SAR moves from above price to below; new here, the harness only uses PSAR as an exit).

Metric: XIRR of the monthly deposits against sale proceeds and the final value. Cash waiting for a signal counts as deposited and earns nothing. "Max DD" is the deepest fall of total net P&L from its peak, as a percentage of the deposits made by then. Tables show the median over the 30 draws as XIRR % / max DD %. The first two tables take sold money out of the account.

## Results

**2015–2026** (pool: 13 ETFs and 41 stocks with bars in January 2015, so ETF draws overlap heavily)

| Entry | TP 10 | TP 15 | TP 25 | TP 40 | TP 60 | Hold |
|---|---|---|---|---|---|---|
| blind | 6.1 / 11 | 6.3 / 14 | 6.8 / 20 | 7.4 / 27 | 8.2 / 32 | 10.3 / 41 |
| score:2 | 5.6 / 12 | 5.9 / 13 | 6.6 / 19 | 7.3 / 26 | 8.1 / 32 | 10.3 / 40 |
| score+candle:2 | 5.7 / 12 | 5.9 / 13 | 6.6 / 19 | 7.3 / 26 | 8.1 / 32 | 10.2 / 41 |
| macd | 5.6 / 11 | 5.9 / 13 | 6.5 / 19 | 7.2 / 26 | 8.0 / 32 | 10.2 / 40 |
| candle | 4.6 / 10 | 5.1 / 13 | 6.1 / 19 | 6.9 / 26 | 7.6 / 29 | 9.8 / 37 |
| confirm | 3.8 / 9 | 4.6 / 12 | 5.7 / 18 | 6.5 / 25 | 7.4 / 29 | 9.6 / 36 |
| psar-flip | 5.5 / 12 | 5.8 / 14 | 6.4 / 20 | 7.1 / 27 | 8.0 / 31 | 10.2 / 40 |

**2020–2026** (pool: 30 ETFs and 46 stocks)

| Entry | TP 10 | TP 15 | TP 25 | TP 40 | TP 60 | Hold |
|---|---|---|---|---|---|---|
| blind | 8.9 / 28 | 9.9 / 30 | 10.4 / 31 | 11.1 / 31 | 11.4 / 31 | 12.1 / 31 |
| score:2 | 8.1 / 26 | 8.9 / 26 | 9.6 / 27 | 10.8 / 27 | 11.2 / 27 | 11.9 / 27 |
| score+candle:2 | 8.1 / 26 | 9.0 / 27 | 9.6 / 27 | 10.8 / 27 | 11.3 / 27 | 11.9 / 27 |
| macd | 7.9 / 26 | 8.6 / 26 | 9.5 / 26 | 10.6 / 26 | 11.0 / 26 | 11.8 / 26 |
| candle | 6.1 / 21 | 7.3 / 22 | 8.9 / 22 | 10.3 / 22 | 10.6 / 22 | 11.4 / 22 |
| confirm | 5.5 / 18 | 6.5 / 18 | 7.8 / 18 | 9.4 / 18 | 9.9 / 18 | 11.2 / 20 |
| psar-flip | 8.2 / 22 | 9.1 / 23 | 10.0 / 24 | 10.7 / 24 | 11.1 / 24 | 11.8 / 24 |

Detail for the 25% TP, mean over draws:

| Window | Entry | Closed lots | Open lots | Win rate | Avg days held | Idle cash | Money multiple | XIRR 10th–90th pct |
|---|---|---|---|---|---|---|---|---|
| 2015– | blind, hold | 0 | 2,880 | 84% | 2,179 | 0% | 1.98 | 8.6–13.5 |
| 2015– | blind, TP 25 | 2,202 | 678 | 87% | 991 | 0% | 1.18 | 5.9–8.0 |
| 2015– | score:2, TP 25 | 1,433 | 416 | 87% | 918 | 7.2% | 1.18 | 5.8–7.7 |
| 2015– | confirm, TP 25 | 544 | 115 | 90% | 886 | 20.5% | 1.17 | 4.8–6.7 |
| 2020– | blind, hold | 0 | 1,680 | 83% | 1,265 | 0% | 1.52 | 9.9–13.8 |
| 2020– | blind, TP 25 | 1,149 | 531 | 86% | 621 | 0% | 1.17 | 8.2–12.9 |
| 2020– | score:2, TP 25 | 798 | 352 | 86% | 623 | 5.4% | 1.16 | 7.5–11.3 |
| 2020– | confirm, TP 25 | 302 | 106 | 88% | 595 | 22.5% | 1.15 | 6.1–9.3 |

## Results with sold money reinvested

Same draws and rules, but a sold lot's net proceeds are added to that instrument's accrued amount and buy at its next entry signal, together with any monthly money still waiting (`--reinvest`). Nothing leaves the account, so XIRR sees only the monthly deposits. The instrument cannot re-buy on the day it sold.

**2015–2026**

| Entry | TP 10 | TP 15 | TP 25 | TP 40 | TP 60 | Hold |
|---|---|---|---|---|---|---|
| blind | 10.1 / 42 | 9.7 / 41 | 9.9 / 41 | 10.0 / 41 | 10.0 / 41 | 10.3 / 41 |
| score:2 | 9.1 / 38 | 9.6 / 39 | 9.5 / 39 | 10.1 / 40 | 9.8 / 40 | 10.3 / 40 |
| macd | 9.0 / 37 | 9.1 / 39 | 9.6 / 39 | 9.9 / 40 | 9.7 / 40 | 10.2 / 40 |
| candle | 7.8 / 30 | 8.4 / 33 | 9.1 / 35 | 9.5 / 35 | 9.7 / 36 | 9.8 / 37 |
| confirm | 7.1 / 29 | 7.8 / 31 | 8.9 / 33 | 9.1 / 34 | 9.2 / 35 | 9.6 / 36 |
| psar-flip | 8.8 / 35 | 9.3 / 36 | 9.4 / 38 | 9.6 / 39 | 9.7 / 39 | 10.2 / 40 |

**2020–2026**

| Entry | TP 10 | TP 15 | TP 25 | TP 40 | TP 60 | Hold |
|---|---|---|---|---|---|---|
| blind | 11.4 / 31 | 11.5 / 31 | 11.6 / 31 | 11.6 / 31 | 11.8 / 31 | 12.1 / 31 |
| score:2 | 10.1 / 26 | 11.1 / 27 | 10.9 / 27 | 11.7 / 27 | 11.7 / 27 | 11.9 / 27 |
| macd | 10.3 / 26 | 10.5 / 26 | 10.9 / 26 | 11.5 / 26 | 11.7 / 26 | 11.8 / 26 |
| candle | 8.4 / 21 | 9.4 / 22 | 10.5 / 22 | 10.7 / 22 | 11.0 / 22 | 11.4 / 22 |
| confirm | 7.6 / 18 | 8.1 / 18 | 9.4 / 18 | 10.3 / 19 | 10.4 / 19 | 11.2 / 20 |
| psar-flip | 10.1 / 23 | 10.4 / 24 | 11.0 / 24 | 11.2 / 24 | 11.5 / 24 | 11.8 / 24 |

- Reinvesting removes most of the take-profit penalty: blind at TP 25 goes from 6.8 to 9.9 (2015–2026) and from 10.4 to 11.6 (2020–2026). Hold is unchanged and still the best or tied.
- The drawdown benefit of a take-profit disappears: with reinvestment, blind at TP 25 draws down 41%, the same as holding, because the money is back in the market.
- The signal penalty grows. Waiting for a signal now also delays the reinvestment, and idle cash reaches 11–12% for score:2 and 33–35% for confirm at TP 25 (blind: 0.3%).
- score:2, score+candle:2 and macd remain within noise of each other.

## Reading

- **Take-profit costs return.** XIRR rises with every step from 10% to 60% and again to hold, in both windows and for every entry. With a 25% TP the average lot, open ones included, is held about 1,000 days in 2015–2026 and 620 in 2020–2026. Once a lot sells, its money leaves the account and stops compounding. With the sold money reinvested the gap shrinks to 0–2 points but holding is still best or tied.
- **A TP trades drawdown for return.** In 2015–2026, max DD falls from 41% (hold) to 20% (TP 25) and 11% (TP 10). In 2020–2026 it does not fall for the blind entry, 31% at every TP above 10%, because the draws are carried mostly by lots opened shortly before 2022.
- **No entry signal beats buying on the first day of the month.** The blind control is best or tied at every TP level. The more selective the signal, the lower the result: confirm is 0.4–2.4 points below blind at TP 25. Waiting for a signal leaves 5–22% of deposits idle, earning nothing, and the signals do not buy at better prices on average.
- **score:2, score+candle:2, macd and psar-flip are one strategy.** They differ by under 0.3 points at every level.
- **The win rate is high and uninformative.** 84–91% of lots are in profit, but every lot has a fixed target and no stop, so the rate mostly reflects 2015–2026 being a rising market. The losing lots are held, not closed.
- **Spread across draws is wide.** The 10th–90th percentile range of XIRR is 2–5 points, larger than the differences between signals. Differences under about 0.5 points between medians are within that noise.

## Limits

- The lists are today's instruments, so every result is survivorship-biased, and holding benefits most.
- The 2015 pool has only 13 ETFs, so 10-ETF draws overlap and the 2015–2026 spread understates the real randomness.
- XIRR assumes 0% on idle cash and, in the first two tables, on withdrawn proceeds.
- Daily closes only, EUR-quoted listings and USD ones unconverted, no spreads beyond the 0.1% fee.

## Reproduce

```bash
node tools/monthly_dca_lots_backtest.mjs --db data/universe-100.db --symbols tools/universes/diversified-91.csv --start 2015-01-01 --seeds 30 --out dca-2015.json
```

Add `--reinvest` for the reinvestment tables. `tools/monthly_dca_lots_report.mjs` renders the outputs to `docs/backtests/monthly-dca-lots.html`.
