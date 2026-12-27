# ADR 0013: High-Low Bands dip buys on D1

**Status:** not adopted. Buying bullish D1 bars that dip below the lower High-Low Band while SMA70 rises trails buy & hold in 23 of 24 D1 runs, by 6.8 points a year, and trails MA slope (ADR 0007) on every list. The signal is rare: on the solid mix only 18% of equity is invested on average. It loses less in bear windows, but mostly because it is out of the market.

## Context

High-Low Bands, as drawn on Yahoo Finance's charts, put a band a fixed percentage above and below a triangular moving average. A bar whose low pokes under the lower band while the trend is still up looks like a buyable dip. The upper band marks a stretched rally, so a fall back from it towards the median looks like a natural exit. This tests that idea as a full portfolio strategy against ADR 0007's setup.

## Decision

Indicator, as Yahoo (ChartIQ) computes it, with its defaults:
- **Period** 10, **shift** 5%.
- **Upper band** = TMA(high) × 1.05, **median** = TMA(close), **lower band** = TMA(low) × 0.95.
- **TMA(n)** = SMA over ⌊n/2⌋+1 bars of an SMA over ⌈n/2⌉ bars, so it spans n bars.

Rules, D1 only:
- **Buy signal:** a bar with close > open, low < lower band, and SMA70 above its value on the previous bar.
- **Entry:** the next bar's open, on every signal, including consecutive signal bars.
- **Exit, whichever comes first:**
  - **Take-profit:** +20% over the lot's entry. It fills at the target, or at the open when the bar gaps above it.
  - **Median exit:** armed once a bar after entry closes above the upper band and a later bar closes back below it. It then exits on the first later bar whose low reaches the median, filled at the median or at the open on a gap down.
  - Neither exit fires on the entry bar. When both levels trade inside one bar, the one nearer the open counts as hit first.
- **Losers are held:** a median touch below the entry price does not sell. It disarms the exit, which then needs a new close above the upper band and back below it.

Account, as in ADR 0007 and 0011:
- **Lots:** 2.5% of equity, ×1 / 1.625 / 2.625 by the instrument's open-lot count.
- **Cash:** idle cash sits in XEON, and a lot XEON cannot fund is skipped.
- **Costs:** no tax and no fees.

Runs:
- **Lists:** the solid mix (20), the half (32) and all 89.
- **D1:** start years 2017, 2020, 2022 and 2025, each with €500 and with €20,000 to start, both topping up €500 a month, to 2026-12-18. The solid mix also gets the start years in between, for 18 runs.
- **Bear windows:** the 7 windows of ADR 0007's "Dropping the slow MA", with both account setups.
- **Baselines:** buy & hold, and ADR 0007's setup with the 3/2 rule.
- **Warm-up:** the rules need 72 bars, against 1,502 for MA slope, so instruments join earlier and buy & hold includes them earlier too. The gap over buy & hold is the fair comparison, not raw XIRR.

Data and tool:
- **Closes and XEON:** from `docs/backtests/ma-slope-portfolio.html`, so the baseline matches that page.
- **Open, high and low:** Yahoo D1, fetched with `tools/fetch_d1_ohlc.py` and rescaled to the page close of the same day. Yahoo's unadjusted series has quote-unit changes on a few instruments, such as LYBK.DE.
- **Tool:** `tools/high_low_bands_backtest.mjs`. It reproduces ADR 0011's MA slope rows to within 0.1 point of XIRR. The half beats buy & hold in 4/8 runs here, against 3/8 there.

## Findings

D1. Each cell gives XIRR · gap over buy & hold · runs beating B&H · drawdown / worst:

| Strategy | Solid 20 | Half 32 | All 89 | All three: gap · beats |
|---|---|---|---|---|
| MA slope (ADR 0007) | 20.5 · +3.3 · 8/8 · 17.8% / 28% | 11.0 · −0.2 · 4/8 · 14.3% / 18% | 13.2 · +0.5 · 5/8 · 19.5% / 27% | +1.2 · 17/24 |
| High-Low Bands | 6.3 · −12.3 · 0/8 · 8.4% / 10% | 7.5 · −4.5 · 0/8 · 5.0% / 9% | 11.1 · −3.7 · 1/8 · 25.3% / 35% | −6.8 · 1/24 |

Trading per run, averaged:

| List | Buys | Sells | Sold at +20% | Bars held | Open at end | Invested |
|---|---|---|---|---|---|---|
| Solid 20 | 100 | 85 | 37% | 89 | 15 | 18% |
| Half 32 | 79 | 65 | 43% | 156 | 14 | 22% |
| All 89 | 340 | 296 | 33% | 114 | 44 | 78% |

For comparison, MA slope buys 265, 253 and 359 times per run and keeps 75–93% invested.

The solid mix on D1 over all 18 runs (start years 2017–2025):

| Strategy | XIRR | Gap | Beats B&H | Drawdown / worst |
|---|---|---|---|---|
| MA slope | 20.2 | +2.4 | 18/18 | 17.6% / 28% |
| High-Low Bands | 6.3 | −12.6 | 0/18 | 8.5% / 10% |

Bear windows on D1, averaged over the windows and both accounts. Each cell gives XIRR (gap) / drawdown; the solid mix also shows 2008's XIRR:

| Strategy | Solid 20 | Solid 20, 2008 | Half 32 (from 2015) | All 89 |
|---|---|---|---|---|
| MA slope | −2.8 (−2.3) / 8.8% | −8.0 | −2.0 (+0.7) / 5.4% | −8.1 (−6.8) / 16.3% |
| High-Low Bands | 1.7 (+3.8) / 5.4% | −5.1 | −0.9 (+2.9) / 2.4% | 0.5 (+3.0) / 10.6% |

- **The dip is too rare on solid instruments.**
  - A low 5% under the smoothed lows while SMA70 still rises needs a sharp drop inside an uptrend. SXR8.DE (S&P 500) gave 3 signals from 2014 to 2026.
  - On the solid mix and the half, about four fifths of equity sits in XEON, so the strategy earns little more than XEON whatever its trades do.
- **The broad list trades, but with losses held.** All 89 trades almost as often as MA slope and is 78% invested, but it still trails buy & hold by 3.7 points, with the deepest drawdowns tested (25% / 35%). Held losers pile up there: 44 lots are open at the end.
- **The exits work as designed but cap the winners.** About a third of sales hit +20%. The rest leave on the median after a stretch above the upper band, always below +20%, since the take-profit would have fired first. MA slope instead rides a trend until SMA70 turns.
- **Bear windows look better only because the money is idle.** The gap over buy & hold is positive in every list, and 2008 loses −5.1% against −8.0%. The same low exposure costs 12 points a year on the solid mix in full windows.

### Without the take-profit

The grid was rerun with the median exit as the only exit. Everything else is unchanged.

D1, in the same format as the first table:

| Strategy | Solid 20 | Half 32 | All 89 | All three: gap · beats |
|---|---|---|---|---|
| MA slope (ADR 0007) | 20.5 · +3.3 · 8/8 · 17.8% / 28% | 11.0 · −0.2 · 4/8 · 14.3% / 18% | 13.2 · +0.5 · 5/8 · 19.5% / 27% | +1.2 · 17/24 |
| With +20% take-profit | 6.3 · −12.3 · 0/8 · 8.4% / 10% | 7.5 · −4.5 · 0/8 · 5.0% / 9% | 11.1 · −3.7 · 1/8 · 25.3% / 35% | −6.8 · 1/24 |
| Median exit only | 8.7 · −9.9 · 0/8 · 9.8% / 13% | 8.9 · −3.2 · 0/8 · 5.5% / 8% | 12.2 · −2.5 · 1/8 · 25.6% / 34% | −5.2 · 1/24 |

| Exit | Solid 20: bars held · invested | Half 32: bars held · invested | All 89: bars held · invested |
|---|---|---|---|
| With +20% take-profit | 89 · 18% | 156 · 22% | 114 · 78% |
| Median exit only | 124 · 27% | 195 · 33% | 128 · 80% |

The solid mix over 18 runs gives 8.6 · −10.2 · 0/18 · 9.8% / 13%. In the bear windows the solid mix averages 2.3 (+4.3) / 5.6%, the half and 2008 are unchanged, and all 89 gives 0.3 (+2.8) / 10.8%.

- **Dropping the cap gains about 1.5 points a year on every list.** Winners run longer and more money stays invested, at a slightly deeper drawdown.
- **It does not change the verdict.** The rare entry, not the exit, keeps the solid mix and the half mostly in XEON. The gap to MA slope stays about 10 points on the solid mix.

### Volatility-scaled shift

A fixed 5% fits a volatile stock like AMD.DE but is rarely reached by a calm index ETF. Here the shift is set on every bar to k × ATR(20) as a percentage of the close, for both bands. Over the last 18 months ATR(20) averaged 1.0% of the close on SXR8.DE and 3.0% on AMD.DE, so k ≈ 1.7 gives about 1.7% and 5%.

To keep the result out of sample, k was chosen on runs that start in 2017–2019 and end on 2021-12-31, both accounts, on all three lists. It was then judged on runs that start in 2022–2025 and run to 2026-12-18, 8 per list. Each cell gives the gap over buy & hold, averaged over the three lists:

| Shift | +20% take-profit: train | test | Median exit only: train | test |
|---|---|---|---|---|
| Fixed 5% | −14.2 | −6.5 | −12.9 | −5.0 |
| k = 0.5 | −2.5 | −2.4 | −2.6 | −2.6 |
| k = 0.75 | **−1.7** | −4.4 | −2.0 | −4.2 |
| k = 1 | −3.0 | −4.5 | −2.9 | −4.5 |
| k = 1.25 | −2.3 | −4.2 | **−1.6** | −4.6 |
| k = 1.5 | −3.0 | −1.4 | −2.9 | −1.4 |
| k = 2 | −6.9 | −4.7 | −6.1 | −5.5 |
| k = 2.5 | −11.6 | −5.6 | −11.4 | −5.6 |
| k = 3 | −16.9 | −8.1 | −14.5 | −6.8 |
| MA slope (ADR 0007) | | +1.5 | | +1.5 |

Test runs for the training picks, giving XIRR · gap · runs beating B&H · drawdown · invested:

| Variant | Solid 20 | Half 32 | All 89 |
|---|---|---|---|
| k = 0.75, take-profit | 12.1 · −6.8 · 0/8 · 27.5% · 81% | 10.9 · −3.4 · 0/8 · 18.0% · 91% | 12.9 · −3.1 · 0/8 · 19.6% · 96% |
| k = 1.25, median only | 12.9 · −6.0 · 0/8 · 25.5% · 69% | 13.1 · −1.2 · 3/8 · 15.4% · 83% | 9.3 · −6.6 · 0/8 · 22.3% · 94% |
| MA slope | 22.1 · +3.1 · 8/8 · 12.5% · 72% | 13.4 · −0.4 · 3/8 · 13.0% · 82% | 15.8 · +1.7 · 5/8 · 14.7% · 93% |

- **Scaling fixes the rare entry.** With k around 1, the solid mix and the half are 70–90% invested instead of about a fifth.
- **It gains about 2 points out of sample but still trails buy & hold.** The training picks test at −4.4 and −4.6, against −6.5 and −5.0 for a fixed 5%. MA slope gives +1.5 on the same runs.
- **There is no stable k.** Test gaps jump from −2.4 at k = 0.5 to −4.4 at 0.75 and back to −1.4 at 1.5. The best test value, k = 1.5, ranks in the middle in training, and its 8/8 on the half does not carry to the other lists.
- **More entries mean deeper drawdowns.** At k ≤ 1.25 the solid mix draws down 25–28%, about twice MA slope's 12.5%, because the extra dips are bought and held.

## Consequences

- ADR 0007's MA-slope signals stay, and the pages are unchanged.
- A volatility-scaled shift makes the dip fire on solid instruments, and the median exit alone beats the +20% cap. Even together they trail buy & hold out of sample, so buying dips and holding losers does not compete with MA slope's trend exit on these lists.
