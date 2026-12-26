# ADR 0011: MACD histogram buy and sell signals on MA slope

**Status:** not adopted. MACD(70/1500/100) does not replace the MA-slope signals of ADR 0007. The EMA version used for both buy and sell beats the current setup on the solid mix on D1, by 2.2 points a year in 14 of 18 runs. It loses on the half, on every H1 list and in the bear windows, where 2008 loses −15.1% against −8.0%, and its D1 lead comes mostly from start years 2023–2025.

## Context

ADR 0007's chosen setup buys when SMA70 and SMA1500 have both risen 3 bars with SMA70 above SMA1500, and sells profitable lots when SMA70 has fallen 2 bars. MACD with the same lengths measures the gap between the two averages and how fast it changes, so its histogram could time the same trend turns differently. This tests MACD as the buy and sell signal, with everything else unchanged.

## Decision

MACD is computed the way Yahoo Finance's chart (ChartIQ) computes it:
- **MACD** = MA(70) − MA(1500) of closes.
- **Signal** = EMA(100) of MACD, Yahoo's "Signal Period".
- **Histogram** = MACD − signal.
- **EMA seeding:** each EMA starts as the mean of its first n values, then uses α = 2/(n+1).
- **Two versions:**
  - **EMA:** EMA70 − EMA1500, Yahoo's default.
  - **SMA:** SMA70 − SMA1500, which is what Yahoo shows with "Moving Average Type" set to simple. The signal stays EMA100, because Yahoo sets its type separately.
- **Warm-up:** the histogram exists after 1,599 bars, 100 bars after SMA1500.

Rules:
- **MACD buy:** SMA70 > SMA1500 and the histogram has risen 3 bars running, on the first bar this holds. Every new signal buys again, with rungs.
- **MACD sell:** the histogram has fallen 2 bars running. Only lots in profit are sold, as in ADR 0007.
- **Variants, for each version:**
  - (a) MACD buy and MACD sell.
  - (b) MACD buy, current sell (SMA70 falls 2 bars).
  - (c) Current buy, MACD sell.
- **Baseline:** ADR 0007's chosen setup with the 3/2 rule.

Runs:
- **Lists:** the solid mix (20), the half (32) and all 89.
- **D1:** 8 runs per list. Start years 2017, 2020, 2022 and 2025, each with €500 and with €20,000 to start, both topping up €500 a month. The solid mix also gets the five start years in between, for 18 runs.
- **H1:** 4 runs per list, starting 2025 and 2026.
- **Bear windows:** the 7 windows of ADR 0007's "Dropping the slow MA".
- **Settings:** 2.5% lots, rungs, no reserve, no tax, from the page script run headless.

## Findings

D1. Each cell gives XIRR · gap over buy & hold · runs beating B&H · drawdown / worst:

| Variant | Solid 20 | Half 32 | All 89 | All three: gap · beats |
|---|---|---|---|---|
| Current (ADR 0007) | 20.5 · +3.3 · 8/8 · 17.8% / 28% | 11.0 · −0.2 · 3/8 · 14.3% / 18% | 13.1 · +0.5 · 5/8 · 19.6% / 28% | +1.2 · 16/24 |
| EMA (a) buy + sell | 22.5 · +5.3 · 8/8 · 18.9% / 28% | 8.8 · −2.3 · 0/8 · 17.2% / 27% | 13.2 · +0.5 · 4/8 · 19.6% / 42% | +1.2 · 12/24 |
| EMA (b) buy only | 18.2 · +1.0 · 4/8 · 19.9% / 36% | 11.2 · 0.0 · 4/8 · 15.9% / 21% | 11.6 · −1.1 · 1/8 · 22.0% / 41% | 0.0 · 9/24 |
| EMA (c) sell only | 14.5 · −2.8 · 1/8 · 9.5% / 17% | 7.0 · −4.1 · 0/8 · 14.7% / 24% | 13.3 · +0.7 · 5/8 · 20.1% / 46% | −2.1 · 6/24 |
| SMA (a) buy + sell | 15.0 · −2.3 · 0/8 · 16.8% / 23% | 9.4 · −1.7 · 0/8 · 13.0% / 17% | 14.9 · +2.2 · 6/8 · 19.8% / 50% | −0.6 · 6/24 |
| SMA (b) buy only | 15.7 · −1.6 · 1/8 · 15.2% / 23% | 9.9 · −1.3 · 0/8 · 20.7% / 34% | 14.1 · +1.5 · 6/8 · 22.7% / 56% | −0.4 · 7/24 |
| SMA (c) sell only | 12.4 · −4.8 · 0/8 · 11.0% / 17% | 7.1 · −4.0 · 0/8 · 11.0% / 17% | 16.1 · +3.5 · 8/8 · 20.1% / 29% | −1.8 · 8/24 |

The solid mix on D1 over all 18 runs (start years 2017–2025):

| Variant | XIRR | Gap | Beats B&H | Drawdown / worst |
|---|---|---|---|---|
| Current | 20.2 | +2.4 | 18/18 | 17.6% / 28% |
| EMA (a) | 22.4 | +4.6 | 18/18 | 19.7% / 33% |
| EMA (b) | 17.9 | +0.1 | 7/18 | 19.0% / 36% |

EMA (a) beats the current setup in 14 of 18 runs. For start years 2017–2020 it leads by at most 1 point a year. For 2021–2025 it leads by 3.7 points on average, ranging from −0.1 to +10.3.

H1, giving XIRR · gap · runs beating B&H:

| Variant | Solid 20 | Half 32 | All 89 | All three: gap · beats |
|---|---|---|---|---|
| Current | 24.5 · +5.3 · 3/4 | 24.8 · +7.6 · 4/4 | 36.2 · +20.3 · 4/4 | +11.1 · 11/12 |
| EMA (a) | 18.3 · −0.9 · 1/4 | 17.5 · +0.3 · 2/4 | 14.7 · −1.2 · 2/4 | −0.6 · 5/12 |
| EMA (b) | 20.1 · +0.9 · 2/4 | 17.2 · 0.0 · 2/4 | 23.0 · +7.1 · 4/4 | +2.7 · 8/12 |
| EMA (c) | 12.5 · −6.6 · 1/4 | 17.1 · −0.1 · 2/4 | 14.8 · −1.1 · 3/4 | −2.6 · 6/12 |
| SMA (a) | 23.0 · +3.8 · 3/4 | 19.7 · +2.5 · 4/4 | 22.4 · +6.5 · 3/4 | +4.3 · 10/12 |
| SMA (b) | 20.1 · +0.9 · 2/4 | 17.9 · +0.6 · 1/4 | 24.6 · +8.7 · 3/4 | +3.4 · 6/12 |
| SMA (c) | 11.7 · −7.5 · 0/4 | 17.5 · +0.3 · 2/4 | 21.8 · +5.9 · 3/4 | −0.5 · 5/12 |

Bear windows on D1, averaged over the windows. Each cell gives XIRR (gap) / drawdown; the solid mix also shows 2008's XIRR:

| Variant | Solid 20 | Solid 20, 2008 | Half 32 (from 2015) | All 89 |
|---|---|---|---|---|
| Current | −2.7 (−2.3) / 8.8% | −8.0 | −1.9 (+0.7) / 5.4% | −8.1 (−6.7) / 16.3% |
| EMA (a) | −2.8 (−2.4) / 14.3% | −15.1 | −2.8 (−0.1) / 7.2% | −10.0 (−8.7) / 21.2% |
| EMA (b) | 0.9 (+1.4) / 8.6% | −4.3 | −0.2 (+2.5) / 5.0% | −6.3 (−5.0) / 16.7% |
| EMA (c) | −3.2 (−2.7) / 8.3% | −10.3 | −3.8 (−1.2) / 5.4% | −10.2 (−8.8) / 16.1% |
| SMA (a) | −2.3 (−1.9) / 8.7% | −6.3 | −1.4 (+1.2) / 6.5% | −7.5 (−6.2) / 17.4% |
| SMA (b) | 0.7 (+1.1) / 7.4% | −0.3 | −1.3 (+1.3) / 5.7% | −5.9 (−4.5) / 14.0% |
| SMA (c) | −3.0 (−2.6) / 7.7% | −9.0 | −2.2 (+0.5) / 4.8% | −8.2 (−6.9) / 15.6% |

- **The two MACD halves only work together, and only as EMAs on the solid mix on D1.**
  - EMA (a) trades about 85% more than the current setup (488 buys per run against 265), because the histogram turns much more often than SMA70's slope.
  - Each half alone is worse than the current setup. The current buy with a MACD exit (c) sells too soon: open lots drop to 11 against 19, and the solid mix falls to 14.5%.
- **EMA (a)'s D1 lead is recent and costs drawdown.**
  - Over 18 solid-mix runs it gains 2.2 points a year, but the lead comes from start years 2021–2025.
  - Average drawdown is 2 points higher and the worst is 33% against 28%.
  - In 2008 and 2007–09 it loses about twice as much as the current setup (−15.1 and −17.0 against −8.0 and −9.7).
- **It does not carry to other lists or to H1.** On the half it beats buy & hold in 0 of 8 D1 runs, and on H1 it trails the current setup by about 12 points of gap across the three lists.
- **The MACD buy with the current sell (b) is the gentlest in bear windows.** The EMA version averages +0.9 on the solid mix and loses −4.3 in 2008, but over full D1 windows it trails buy & hold.
- **The SMA version is worse than the EMA version on the solid mix**, by 7.5 points for (a). Only all 89 gains, with worst drawdowns of 50–56%.

### Histogram sell after 3 bars

The MACD sell was retested with the histogram falling 3 bars running instead of 2. The MACD buy already waits 3 bars, so this is 3/3 for (a). Variant (b) uses the current sell and is unchanged. Runs and settings are as above.

D1, in the same format as the first table:

| Variant | Solid 20 | Half 32 | All 89 | All three: gap · beats |
|---|---|---|---|---|
| Current | 20.5 · +3.3 · 8/8 · 17.8% / 28% | 11.0 · −0.2 · 3/8 · 14.3% / 18% | 13.1 · +0.5 · 5/8 · 19.6% / 28% | +1.2 · 16/24 |
| EMA (a) 3/3 | 22.1 · +4.8 · 8/8 · 21.0% / 35% | 9.0 · −2.1 · 0/8 · 16.6% / 28% | 13.2 · +0.6 · 5/8 · 17.5% / 25% | +1.1 · 13/24 |
| EMA (c) 3/3 | 14.5 · −2.7 · 1/8 · 9.8% / 17% | 7.0 · −4.2 · 0/8 · 15.8% / 27% | 13.7 · +1.1 · 4/8 · 19.4% / 47% | −2.0 · 5/24 |
| SMA (a) 3/3 | 15.1 · −2.2 · 0/8 · 19.1% / 28% | 10.0 · −1.1 · 0/8 · 14.3% / 23% | 15.0 · +2.4 · 7/8 · 22.1% / 57% | −0.3 · 7/24 |
| SMA (c) 3/3 | 13.2 · −4.0 · 0/8 · 11.0% / 18% | 7.3 · −3.9 · 0/8 · 12.6% / 23% | 14.8 · +2.1 · 6/8 · 18.6% / 25% | −1.9 · 6/24 |

Over the solid mix's 18 D1 runs, EMA (a) 3/3 gives 22.1 · +4.3 · 18/18 · 20.8% / 35%, against 22.4 · +4.6 · 18/18 · 19.7% / 33% with a 2-bar sell.

H1 and bear windows, in the same formats as above:

| Variant | H1: Solid 20 | H1: Half 32 | H1: All 89 | H1 all three | Bear: Solid 20 | Bear: 2008 | Bear: Half 32 | Bear: All 89 |
|---|---|---|---|---|---|---|---|---|
| Current | 24.5 · +5.3 · 3/4 | 24.8 · +7.6 · 4/4 | 36.2 · +20.3 · 4/4 | +11.1 · 11/12 | −2.7 (−2.3) / 8.8% | −8.0 | −1.9 (+0.7) / 5.4% | −8.1 (−6.7) / 16.3% |
| EMA (a) 3/3 | 20.1 · +0.9 · 1/4 | 17.1 · −0.1 · 2/4 | 19.7 · +3.7 · 3/4 | +1.5 · 6/12 | −3.6 (−3.2) / 15.1% | −16.5 | −2.4 (+0.2) / 7.5% | −10.6 (−9.2) / 21.0% |
| EMA (c) 3/3 | 11.3 · −7.9 · 0/4 | 18.3 · +1.0 · 4/4 | 13.9 · −2.0 · 2/4 | −2.9 · 6/12 | −3.3 (−2.9) / 8.6% | −10.4 | −3.8 (−1.1) / 5.6% | −11.0 (−9.7) / 16.8% |
| SMA (a) 3/3 | 21.6 · +2.4 · 3/4 | 19.8 · +2.5 · 4/4 | 27.6 · +11.7 · 4/4 | +5.6 · 11/12 | −2.9 (−2.5) / 9.5% | −6.2 | −2.1 (+0.6) / 7.1% | −9.4 (−8.0) / 19.0% |
| SMA (c) 3/3 | 11.1 · −8.0 · 0/4 | 19.3 · +2.1 · 3/4 | 22.2 · +6.3 · 3/4 | +0.1 · 6/12 | −3.2 (−2.8) / 8.1% | −9.1 | −1.9 (+0.7) / 4.9% | −9.3 (−7.9) / 16.5% |

- **EMA (a) 3/3 keeps most of its solid-mix lead on D1 but with deeper drawdowns.** It trades about 9% less than with a 2-bar sell (446 buys per run against 488). Its worst drawdown rises to 35%, and in 2008 it loses −16.5% against −8.0% for the current setup.
- **H1 improves for (a) but stays well behind the current setup.** EMA (a) goes from −0.6 to +1.5 points of gap and SMA (a) from +4.3 to +5.6, against +11.1 for the current setup.
- **Every 3/3 variant does worse in the bear windows than its 2-bar version.**
- **The MACD exit alone (c) barely changes.** The solid mix keeps 11 open lots, against 19 for the current setup.

## Consequences

- ADR 0007's MA-slope signals stay, and the pages are unchanged.
- EMA MACD (a) is the only variant that beat the current setup on the solid mix on D1. Its lead depends on recent start years and it is weaker in crashes, so it would need an out-of-sample year before being reconsidered.
