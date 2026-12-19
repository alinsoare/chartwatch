# Strategy search against the ADR 6 baseline (SXR8 + EUNL held)

€40,000 lump sum, daily closes from `data/market.db` to 2026-12-03, signals at close t and trades at close t+1. Costs as in ADR 6: 0.1% fee per side, 10% tax on each realized gain, value net of liquidation, idle cash at 0%. The engine reproduces the ADR 6 references (SXR8 2015–: 13.1% / 32.0%; SXR8 + EUNL 2020–: 12.7% / 33.2%).

Ranking: XIRR must reach 12% a year (the 1%-a-month target), then higher XIRR / max DD wins. This matches both stated preferences: 20/15 beats 10/10 and 20/25 beats 30/50.

"Days ≥ 12% pace" counts trading days on which the account is at or above €40,000 × 1.12^years since the start.

| # | Strategy | 2015– XIRR / DD | Days ≥ 12% pace, 2015– | 2020– XIRR / DD | Days ≥ 12% pace, 2020– | Median of 13 start years 2011–2023 | Worst start year XIRR |
|---|---|---|---|---|---|---|---|
| 1 | SXRV / gold 50/50, rebalanced yearly | 14.5 / 16.7 | 1,681 / 3,030 (55%) | 16.2 / 16.9 | 1,495 / 1,763 (85%) | 15.0 / 16.7 | 13.3 |
| 2 | SXRV / gold 60/40, yearly | 15.2 / 18.6 | 2,020 (67%) | 16.6 / 18.8 | 1,573 (89%) | 15.6 / 18.6 | 14.1 |
| 3 | SXRV / gold 70/30, yearly | 15.9 / 20.6 | 2,373 (78%) | 17.0 / 20.7 | 1,589 (90%) | 16.2 / 20.6 | 13.5 |
| 4 | SXRV / gold 80/20, yearly | 16.5 / 24.0 | 2,639 (87%) | 17.3 / 23.3 | 1,621 (92%) | 17.1 / 23.8 | 12.9 |
| 5 | SXR8 + SXRV / gold 60/40, yearly | 13.8 / 19.4 | 1,333 (44%) | 15.4 / 19.8 | 1,348 (76%) | 14.3 / 19.3 | 13.1 |
| 6 | SXR8 / gold 60/40, yearly | 12.3 / 20.5 | 506 (17%) | 14.0 / 21.4 | 904 (51%) | 13.0 / 20.4 | 11.8 |
| 7 | SXRV held alone | 17.8 / 30.5 | 2,835 (94%) | 17.7 / 29.6 | 1,656 (94%) | 17.8 / 30.1 | — |
| — | **Baseline: SXR8 + EUNL held** | 12.2 / 31.8 | 598 (20%) | 12.7 / 33.2 | 667 (38%) | 12.9 / 31.8 | 10.2 |

Modelled, not a traded series: a 2x daily Nasdaq-100 (SXRV × 2, 2%/yr cost) with gold, 40/60 yearly, gives 19.7 / 24.1 (2015–), 22.0 / 24.2 (2020–) and 97% of days above the pace in 2020–. Real 2x UCITS products exist, but their costs and tracking were not tested here.

## Second pass: improvements on SXRV / gold

Medians over the start years with prices (13 for SXRV, 8 from 2016 for QDVE, the S&P 500 IT sector ETF).

| Strategy | 2015– XIRR / DD | 2020– XIRR / DD | Days ≥ 12% pace, 2020– | Median XIRR / DD | Worst start year XIRR |
|---|---|---|---|---|---|
| Risk parity SXRV / gold (weights ∝ 1 / 6-month vol, set yearly) | 13.6 / 15.9 | 16.0 / 15.8 | 1,361 (77%) | 14.6 / 15.9 | 12.6 |
| QDVE / gold 60/40, yearly | 18.2 / 19.5 (2017–) | 18.7 / 19.8 | 1,654 (94%) | 18.5 / 19.5 | 16.7 |
| SXRV / QDVE / gold 35/30/35, yearly | 17.4 / 19.8 (2017–) | 17.9 / 20.1 | 1,625 (92%) | 17.6 / 19.6 | 15.1 |
| Walk-forward: each January the best 3-year return/DD ETF of 8, 60/40 with gold | 14.8 / 19.2 | 16.0 / 19.8 | 1,511 (86%) | 15.6 / 19.1 | 13.9 |
| Modelled: SXRV / 2x SXRV / gold 30/20/50, yearly | 17.4 / 21.4 | 19.3 / 21.5 | 1,652 (94%) | 18.1 / 21.3 | 16.5 |
| Reference: SXRV / gold 60/40, yearly | 15.2 / 18.6 | 16.6 / 18.8 | 1,573 (89%) | 15.6 / 18.6 | 14.1 |

- **Risk parity has the lowest DD of anything above 12%** (about 16%, worst 12 months −8%), at 1 point less XIRR than 60/40. In 2020–2026 it set SXRV at 32–50% each January, gold the rest.
- **QDVE in place of SXRV adds 3 points at the same DD**, but it is one US sector, about 20 stocks dominated by three, and only 8 start years of data. It is the most hindsight-dependent row.
- **The walk-forward row picks the equity ETF with past data only** (SXRV in 2015–2018, QDVE in most years since 2019, from SXR8, EUNL, SXRV, SXRT, IS3N, QDVE, ZPRV, IUSQ) and lands at the static mix's result. The gold mix with a strong equity sleeve does not rely on knowing the winner in advance; the menu itself is still today's.
- **Tilting by trend does not help.** Moving between 80/20 and 40/60 (or other pairs) on SXRV's SMA 200 or 12-month momentum gives 13.4–16.1% XIRR at 20–27% DD, worse than the fixed mix in every variant. Silver, EM or Euro Stoxx as a 10% third sleeve lowers the Calmar ratio. Daily drift bands instead of a yearly rebalance change nothing.

## Third pass: exits from ADRs 1–6 on the equity sleeve

The equity sleeve is one lot from its fill. When its exit fires, it is sold at the next close and the money waits in cash (or moves to gold) until a re-entry rule buys it back. Gold is rebalanced each January. Indicator readings (ATR, Parabolic SAR, bearish candles, MACD exit and peak, score, swing lower lows) come from the ladder tool's own `loadSeries`. The ADR-armed exits use ADR 0001's R1 target: 8% net, raised by 1% per 30 days held.

- Exits:
  - TP 8 with escalation (ADR 0001); TP 10/25/60 (ADR 0006).
  - ATR 2.5 armed at TP, the ADR baseline; plain ATR 2/3/4; ATR 3 armed at +25%.
  - PSAR armed at TP; raw PSAR; TP then bearish candle; TP then MACD exit; TP then peak limit.
  - Stop-losses 30/40/50% under cost (ADR 0002); swing lower low (ADR 0003); trailing stops of 10/20/30%; stops of 10/20%.
- Re-entry: next month (ADR 0006 blind), score ≥ 2 (ADR 0001 R1), or score ≥ 2 at least 10% below the last exit (ADR 0002 NR10).
- 138 combinations per mix, over 13 start years (QDVE: 7).

Paired with holding the same mix, cash parking. "Years better" counts the start years with a higher XIRR/DD.

| Exit, re-entry | SXRV/gold 60/40: years better, median XIRR change, median DD change | SXRV/gold risk parity | QDVE/gold 60/40 |
|---|---|---|---|
| TP then bearish candle, score | 9/13, −0.5, −2.0 | 4/13, −0.4, −0.2 | 7/7, +1.2, −1.1 |
| ATR 3 armed at +25%, next month | 11/13, −0.1, −1.6 | 11/13, −0.1, −0.4 | 5/7, −0.4, −1.1 |
| Trailing stop 20%, score | 11/13, 0.0, −1.2 | 12/13, +0.1, −0.2 | 3/7, +0.3, +1.0 |
| PSAR armed at TP, score | 9/13, −0.7, −2.0 | 11/13, −0.4, −1.3 | 3/7, −1.5, −1.1 |
| TP 8 with escalation, score | 10/13, −0.8, −2.1 | 10/13, −0.6, −1.3 | 3/7, −1.2, −1.1 |
| ATR 2.5 armed at TP (ADR baseline), score | 8/13, −1.0, −2.0 | 10/13, −0.6, −1.3 | 1/7, −1.8, −0.8 |
| Stop-loss 30% under cost, score | never fires | never fires | never fires |
| Swing lower low, next month | 0/13, −7.6, +3.3 | 0/13, −4.8, +1.1 | 0/7, −5.2, 0.0 |
| Plain ATR 2, score | 1/13, −4.3, +4.6 | 1/13, −2.8, −0.9 | 6/7, −2.1, −3.5 |

Best cells, median over start years:
- SXRV/gold 60/40 with TP + bearish candle: 15.6 / 16.5, against 15.8 / 18.6 held. 2,416 of 3,030 days at the 12% pace from 2015.
- Risk parity with TP 8 + escalation: 14.6 / 14.5, against 14.5 / 15.8 held.
- QDVE/gold with TP + bearish candle, parked in gold: 20.8 / 17.9, against 18.9 / 19.4 held. 1,739 of 1,763 days at the pace from 2020.

- **ADR exits armed at a profit help a little.** They take 1–2 points off DD for 0–1 point of XIRR, on 8–12 of 13 start years. That is about what moving 10% from SXRV to gold does (50/50 held: 15.0 / 16.7). The best cells are the best of 138 per mix, so part of their lead is selection.
- **Score re-entry beats next-month re-entry for the armed exits, and parking in cash beats gold**, except for QDVE with the candle exit.
- **Exits that fire on any dip lose**: plain ATR 2–4, raw PSAR, the swing lower low and the 10% trailing stop (a 10% stop under cost is neutral). They sell in dips and pay tax each time, as in the ADR 0006 lump-sum exit report. Stop-losses of 30–50% under cost never fire: from no start year did the sleeve close 30% below its first fill.
- **NR10 re-entry (ADR 0002) leaves the money out**: in a rising market the price rarely comes back 10% below the exit, so XIRR falls to 5–8% with most exits.
- Not tested: the resistance exit (its helper is not exported) and ADR 0004's breakeven stop with a next-Fibonacci TP (built for ladders with rungs).

## Fourth pass: rebalance only once the asset to buy stops falling

Rebalancing buys the asset that fell or lagged, sometimes while it is still falling (gold in early 2014). Here the yearly rebalance waits until the asset below its target "stops falling".

**How it works**
- At the January month-end check, if the stop-falling test already holds for that asset, the rebalance trades at the next close as before.
- Otherwise it waits for the test, at most 126 trading days (about 6 months), then trades anyway.
- Mode A keeps both positions untouched while waiting. Mode B sells the overweight asset at once and holds the cash at 0% until the buy.

**Stop-falling tests**, on the daily closes of the asset to buy:
- the close is above its SMA 20;
- the lowest close of the last 20 days is at least 10 days old;
- the close is 3% or 5% above that 20-day low;
- the screener score ≥ 2, or score ≥ 2 with the MACD trough trigger, or a bullish candle pattern (`loadSeries`, as in ADRs 0001 and 0006).

Median change against the immediate yearly rebalance. "Years better" counts the start years with a higher XIRR/DD. Start years overlap in time, so they are not independent tests.

| Test, mode | SXRV/gold 60/40 | SXRV/gold 70/30 | Risk parity | QDVE/gold 60/40 | SXR8/gold 60/40 |
|---|---|---|---|---|---|
| No new 20-day low for 10 days, A | 13/13, +0.26 XIRR, 0.0 DD | 13/13, +0.23, 0.0 | 13/13, +0.41, +0.06 | 7/7, +0.42, +0.19 | 13/13, +0.14, 0.0 |
| Close above SMA 20, A | 12/13, +0.14, 0.0 | 13/13, +0.12, −0.08 | 13/13, +0.17, +0.04 | 7/7, +0.37, +0.17 | 13/13, +0.12, 0.0 |
| 3% off the 20-day low, A | 13/13, +0.23, 0.0 | 9/13, +0.20, +0.19 | 13/13, +0.24, +0.04 | 7/7, +0.19, +0.10 | 13/13, +0.06, 0.0 |
| Bullish candle, A | 13/13, +0.12, −0.19 | 11/13, +0.10, +0.09 | 13/13, +0.38, +0.03 | 6/7, +0.19, +0.12 | 10/13, −0.03, −0.27 |
| 5% off the 20-day low, A | 12/13, +0.09, −0.22 | 3/13, +0.08, +0.59 | 5/13, −0.03, +0.02 | 6/7, +0.16, +0.08 | 13/13, −0.02, −0.21 |
| Score ≥ 2 / MACD, A | 8–10/13, +0.10, 0.0 to +0.10 | 3/13, +0.09, +0.15 | 12/13, +0.26 to +0.30, +0.04 | 1/7, 0.0, +0.14 | 0/13, −0.05, +0.23 |

Mode B is mostly the same as mode A or slightly worse, because the sold money earns nothing while it waits.

- **The effect is a few tenths of a point.** The best rule, "no new 20-day low for 10 days" with mode A, adds 0.14–0.42 points of XIRR in every start year of every mix and leaves DD unchanged. It delays about one rebalance in three, by 13 trading days on average, and never needed the timeout. Days at the 12% pace barely move: SXRV/gold 60/40 from 2015 is 2,015 of 3,030 against 2,020.
- **Waiting for a bigger bounce or an ADR entry signal does not help.** The 5% bounce hit the 6-month timeout 8 times. Score ≥ 2 and MACD wait about 34 trading days and lose on QDVE and SXR8.
- The gain is small enough that the simple yearly rebalance stays the practical rule. Checking "no new 20-day low in the last 10 days" before buying is a free refinement, not a different strategy.

## What did not beat the baseline on the ranking

- Trend exits (close vs SMA 100/200, monthly or daily with a 3% buffer, to cash or gold): DD 15–26%, but XIRR 5–11%, below the target. Same as the ADR 6 exit report.
- Dual momentum and top-N momentum rotation over SXR8, EUNL, SXRV, SXRT, IS3N and gold: 8.5–13.6% XIRR; the top-3 with an SMA 200 filter has the lowest DD (15%) at 11% XIRR.
- Volatility targeting at 12–18%: lower XIRR, DD barely lower.
- Keeping a 20–30% cash reserve for −10/−15% dips: 0.5–2 points less XIRR, DD 2–3 points lower.
- 60/40 with the € govt bond ETF (EUNH): 7.5% XIRR. EUNH is distributing, so coupons are missing and bonds are understated.
- ADRs 1–6 (ladders, monthly DCA lots, entries and take-profits on the lump sum): none beats holding SXR8 on XIRR (ADR 6 baseline tables).

## Why the winners work, and the risk

Gold and the Nasdaq-100 rarely had their bad years together, so each January's rebalance usually had a winner to sell and a loser to buy. Each year run on its own (fresh account, net of fee and tax), SXRV / gold 60/40 against the baseline:

| Year | Gold | SXRV | Baseline | SXRV / gold 60/40 | Difference |
|---|---|---|---|---|---|
| 2011 | +13.9 | +5.7 | −0.3 | +7.5 | +7.7 |
| 2012 | +3.8 | +13.0 | +9.2 | +6.8 | −2.4 |
| 2013 | −30.6 | +32.3 | +18.8 | +1.7 | −17.1 |
| 2014 | +11.5 | +37.3 | +22.3 | +22.7 | +0.4 |
| 2015 | +0.4 | +21.9 | +10.6 | +11.8 | +1.2 |
| 2016 | +12.4 | +10.0 | +14.1 | +11.3 | −2.8 |
| 2017 | −1.7 | +15.8 | +5.6 | +7.6 | +2.0 |
| 2018 | +3.2 | +3.0 | −2.6 | +2.3 | +4.9 |
| 2019 | +21.2 | +42.9 | +28.5 | +29.1 | +0.5 |
| 2020 | +13.1 | +34.5 | +5.3 | +22.4 | +17.2 |
| 2021 | +4.0 | +39.3 | +33.9 | +22.2 | −11.7 |
| 2022 | +7.1 | −30.1 | −13.9 | −15.5 | −1.7 |
| 2023 | +9.3 | +51.2 | +16.6 | +28.2 | +11.6 |
| 2024 | +34.6 | +33.5 | +26.0 | +30.5 | +4.5 |
| 2025 | +49.3 | +7.0 | +3.9 | +18.9 | +14.9 |
| 2026 (to 3 Dec) | −7.2 | +17.8 | +15.8 | +7.9 | −7.9 |

- The mix beats the baseline in 10 of 16 years. Most of its lead comes from four: 2011, 2020, 2023 and 2025, the last driven by gold's +49%.
- In 2022 gold rose 7%, but that did not offset SXRV's −30%, and the mix lost slightly more than the baseline.
- In 2026 gold fell 30% from its 2 March high to its 25 November low. In March it fell together with the Nasdaq, and the mix's 2026 drawdown is 15.8% against the baseline's 7.4%. Gold is not a hedge in every fall.
- A smaller gold share, or the S&P 500 as the equity sleeve (SXR8 / gold 60/40: 13.0 / 20.4 median), depends less on gold's 2024–2025 rally.

A yearly rebalance sells the leg that ran and buys the one that lagged, which is where most of the DD cut comes from: the same 70/30 mix never rebalanced draws down 25.5% (2015–) instead of 20.6%. The rebalance frequency barely matters (quarterly, half-yearly, yearly and a 5% band are within 0.3 points of each other).

The asset choice is in sample. The Nasdaq-100 and gold were among the best assets of 2011–2026. Starting in 2011 or 2012, just before gold fell 37% in EUR (September 2012 to December 2013), still gives 13.3–15.4%, but a decade like 2000–2010 for the Nasdaq is not in the data. The gold-only part of the gain (SXR8 / gold 60/40: same XIRR as the baseline at two thirds of the DD) relies less on hindsight than the Nasdaq tilt does.

## Reproduce

```bash
cd tools/strategy_search && python3 grid.py && python3 robust.py && python3 improve.py && python3 walkforward.py
node dump_signals.mjs signals.json SXRV.DE,QDVE.DE,SXR8.DE,EUNL.DE,4GLD.DE && python3 adr_exits.py signals.json adr_exits.json && python3 wait_rebalance.py signals.json wait.json
```
