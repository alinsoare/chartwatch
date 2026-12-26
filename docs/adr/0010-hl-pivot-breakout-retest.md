# ADR 0010: H/L pivot breakout retest on H1

**Status:** abandoned. It is not profitable compared to MA slope (ADR 0007). Buying the retest of a broken pivot high, with a take-profit 2% above the new high, trails buy & hold in 47 of 48 runs and MA slope 70/1500 in all 48. Holding losers wins every closed trade but leaves too little money invested. A stop at the pivot low cuts drawdown to 1–4% and the return with it.

## Context

The OB indicator on main labels confirmed swing pivots `H` and `L`. A rising high that clears the previous one by a margin looks like a breakout, and the old high is the obvious level for a pullback to retest. This tests that idea with no moving averages, on the three lists used for MA slope in ADR 0007: all 89, the half (32) and the solid mix (20).

## Decision

Rules:
- **Pivots:** main's OB swing structure (`computeSwingStructure`, 3 pivot bars, 50-point confirmation, structure containment).
- **Setup:** a confirmed H1, then L, then H2, with H2 > H1 × 1.02.
  - When H2 confirms, place a buy limit at H1.
  - The variant places it at the midpoint, (H1 + H2) / 2.
- **Cancel:** the next confirmed high (H3) cancels a pending order. If H2-L'-H3 qualifies, it starts the next setup.
- **Exit:** take-profit at H2 × 1.02, with no stop. The variant adds a stop at L.
- **Fills:**
  - The limit fills when the low reaches it, at the limit or at the open on a gap down.
  - Take-profit and stop fill the same way: at their level, or at the open on a gap.
  - An exit cannot trigger on the bar where the order filled. When a stop and take-profit both trigger on one bar, the stop wins.

Account:
- **Cash:** idle cash sits in XEON.
- **Lot size:** each fill is 2.5% of equity, with no rungs. A pending order does not hold cash back, and a fill XEON cannot fund is skipped.
- **Lots:** several open lots per instrument are allowed.
- **Costs:** no tax and no fees.

Data:
- **Source:** H1 OHLC to 2026-12-03.
  - 44 of the 89 instruments come from the local database, starting 2024-08.
  - The other 45 were fetched from Yahoo, starting 2024-12-30, so they have almost no warm-up before a 2025 start.
- **Hindsight check:** a single run over the whole series revises pivots. On 6–9% of bars, it disagreed with the pivots visible at the time. So the structure was recomputed bar by bar, and a setup uses only the pivots known on that bar.

Runs and comparison:
- **Runs:** each list starts on 2025-01-01 and 2026-01-01, with €500 + €500/month and with €20k + €500/month.
- **Baselines:** buy & hold, and MA slope 70/1500 with 2.5% lots and rungs on H1. Both come from `docs/backtests/ma-slope-portfolio.html`, run on the same lists and dates.
- **XIRR** is annualised over 11–23 months.

## Findings

The figures average the 4 runs per list. The table gives XIRR, gap over buy & hold, runs beating buy & hold, money drawdown, fills, setups cancelled by H3, win rate, lots open at the end and average share invested.

| List | Entry | Exit | XIRR | Gap | Beats | Drawdown | Fills | Cancelled | Win rate | Open | Invested |
|---|---|---|---|---|---|---|---|---|---|---|---|
| All 89 | H1 | Hold | 14.8 | −4.0 | 1/4 | 12.2% | 325 | 48% | 100% | 57 | 93% |
| | H1 | Stop at L | 7.2 | −11.6 | 0/4 | 2.7% | 624 | 48% | 41% | 12 | 30% |
| | Mid | Hold | 9.5 | −9.3 | 0/4 | 12.5% | 388 | 22% | 100% | 57 | 91% |
| | Mid | Stop at L | 12.3 | −6.5 | 0/4 | 4.0% | 940 | 22% | 55% | 16 | 39% |
| Half 32 | H1 | Hold | 12.8 | −6.4 | 0/4 | 3.4% | 125 | 53% | 100% | 22 | 45% |
| | H1 | Stop at L | 4.7 | −14.5 | 0/4 | 0.8% | 125 | 53% | 42% | 5 | 13% |
| | Mid | Hold | 15.7 | −3.5 | 0/4 | 3.4% | 198 | 26% | 100% | 25 | 48% |
| | Mid | Stop at L | 6.7 | −12.5 | 0/4 | 1.1% | 198 | 26% | 58% | 5 | 12% |
| Solid 20 | H1 | Hold | 7.7 | −13.4 | 0/4 | 5.8% | 137 | 52% | 100% | 26 | 53% |
| | H1 | Stop at L | 2.6 | −18.4 | 0/4 | 0.9% | 137 | 52% | 33% | 2 | 5% |
| | Mid | Hold | 7.7 | −13.4 | 0/4 | 7.6% | 211 | 28% | 100% | 33 | 68% |
| | Mid | Stop at L | 2.8 | −18.3 | 0/4 | 1.3% | 211 | 28% | 51% | 5 | 13% |

Baselines on the same runs (XIRR / money drawdown):

| List | Buy & hold | MA slope 2.5% | MA slope beats B&H |
|---|---|---|---|
| All 89 | 18.8 / 10.2% | 33.6 / 11.1% | 4/4 |
| Half 32 | 19.2 / 7.8% | 25.2 / 9.1% | 4/4 |
| Solid 20 | 21.0 / 11.9% | 24.8 / 13.4% | 3/4 |

- **The take-profit is small and slow.**
  - A take-profit trade makes 4–6.5% on its lot, but the lot is only 2.5% of equity, so each win adds about 0.15% to the account.
  - Trades held to target average 37–70 days.
- **Holding losers keeps a perfect win rate, but the money sits idle.**
  - On the half and the solid mix only 45–68% of equity is invested. The rest earns XEON's rate while buy & hold earns the market.
  - On all 89, the account is fully invested and fills are skipped for cash. About 57 lots are still open at the end, 12–15% under water.
- **Half the setups never fill.**
  - With the limit at H1, about 50% of setups are cancelled by the next high before price pulls back that far, which is the strongest part of a rally.
  - The midpoint fills more often (22–28% cancelled) but earns less per trade.
- **The stop at L trades return for drawdown.**
  - Drawdown falls to 1–4%, but about half the trades stop out at a 2–4% loss.
  - With only 5–30% invested, the account behaves like XEON with a small trading sleeve.
- **The solid mix, where MA slope does best, is the worst list here.** Steady trends give few deep pullbacks to H1 and long waits to H2 + 2%.
- **The one run that beat buy & hold:** all 89, 2026 start, €500 + €500/month, holding to target. It made 21.4 against 17.2 for buy & hold, but MA slope made 33.3 on the same run.

## Consequences

- **The H/L pivot retest is abandoned.** MA slope 70/1500 with 2.5% lots (ADR 0007) stays the strategy.
- **Possible follow-ups, all untested:**
  - Larger lots, so the strategy is invested more of the time.
  - A take-profit scaled to the H1–H2 distance instead of a fixed 2%.
  - Using the setup only as an entry filter inside MA slope.
- **The harness is not committed.** It lives in the session scratchpad.
  - The bar-by-bar pivot recompute is about O(n²) per instrument and needs about 2 minutes for 99 instruments on 4 cores.
