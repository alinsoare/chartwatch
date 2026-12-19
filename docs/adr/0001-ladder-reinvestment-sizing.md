# ADR 0001: Ladder reinvestment / rung-sizing strategy

**Status:** accepted — keep static EUR rung sizing for now; findings below guide a future reinvestment feature.

**Note (2026-12-06):** the figures in this ADR were produced before
`tools/ladder_portfolio_backtest.mjs` counted rungs by exact invested amount and valued open ladders
at the last close. Before that, a ladder holding only R1 of an instrument priced above a rung's
shortfall was counted as a deeper rung: it sold at that rung's lower TP and skipped rung buys. The
figures have not been rerun.

## Context

Rungs are sized with fixed EUR amounts from `settings.js`: `RUNG_AMOUNTS_EUR = [300, 500, 800, 1300]`,
Fibonacci triggers `-23.6/-38.2/-61.8`%, net TP `[8, 5, 3, 2]`%. These never grow with the account,
so each rung becomes a shrinking share of the portfolio as it compounds.

We backtested whether rung sizes should scale with account growth ("reinvestment") against the real
production code (`computeLadders`, `computeRankings`, `scoreInstrument`) on the 71-instrument XTB
universe and its top-10 / worst-10 subsets.

## Decision

Keep static EUR rung amounts. Do not ship dynamic sizing yet; record the findings for the next attempt.

Preferred strategy for when reinvestment ships, chosen after the comparisons below:

| Rung | Size (% of basis) | Trigger | Net TP |
|---|---|---|---|
| R1 | 8% | score ≥ 2, bought at the close | 8% |
| R2 | 13% | −23.6% | 5% |
| R3 | 21% | −38.2% | 3% |

- Open ladders: no limit. On the watchlist a cap of 20 is close to neutral (25.4% against 25.1%), so it is
  not needed to ship this. If one is added later, which same-day signals get free slots is not settled,
  and the tests picked at random.
- Exit: a resting sell limit at the formula TP, with the 1%-per-30-days escalation. There is no
  indicator-based exit.
- Universe: the watchlist. On the full catalog use `8/12/18/27%`.

It was chosen for return. On the watchlist over three years, against the lower-risk alternative of half
rungs at 5/3/2 with a cap of 20:

| Strategy | Yearly return (median) | Last year | Worst DD | Median hold | Stuck ladders per run |
|---|---|---|---|---|---|
| 8/13/21%, 8/5/3, no limit | 28.7% | 24.2% | 16.6% | 74 days | 2.4 |
| Half rungs, 5/3/2, max 20 | 25.1% (p10–p90 22.9–27.3) | 26.1% | 20.2% | 35 days | 1.3 |

`8/13/21%` earns about 3.6 points a year more over three years and has the lower worst drawdown, 16.6%
against 20.2%. On single instruments from 2025-01 it also earned more on both S0LR.DE and 1YD.DE, at about
twice the capital deployed and twice the drawdown (see "Single instruments" below).

The cost is time and tail loss. It holds more than twice as long, leaves more ladders stuck below −30%,
and loses to the half-rung strategy in 48 of 50 last-year runs. A single stuck instrument costs twice as
much of the account: CBUK.DE lost €690 against €345. Half rungs at 5/3/2 stay the choice for someone who
wants lower risk and faster turnover over return.

Every order is a price-level order placed in advance: the R1 buy at the signal close, the R2/R3 buy
limits, and the TP sell limit. Nothing needs to be watched on the charts. Dynamic exits such as the ATR
trail and `tp-candle` beat plain TP in several tests. But they need a decision at each daily close, and
their edge comes mostly from holding past TP rather than from the indicator.

## Findings

### Sizing basis
Use **initial balance + deposits + cumulative realized profit**, ignoring unrealized P/L. With no
stop-loss and no losing closes, this basis never decreases, so rung sizes never shrink mid-drawdown.
- Equity is wrong: it dips during exactly the drawdowns this strategy averages into.
- Cash-only is worse: it whipsaws with every buy and sell.

### Sizing scheme
**%-of-basis** (R1–R4 as fixed % of the basis when the ladder opens, frozen for its life) beats
**scale-factor-with-cap** (uncapped, 2x, 3x; recomputed monthly). %-of-basis is more conservative than
even cap=2, because it shrinks new entries when other positions are underwater.

Freezing sizes at ladder open is required: `inferActiveRung` derives the active rung from cumulative
rung amounts, so resizing mid-ladder would reinterpret money already invested.

### %-of-basis scales tested

| Scale | Result |
|---|---|
| `3/5/8/13%` | Baseline: safe, modest returns |
| `5/8/13/21%` | More profit, similar trade count |
| `8/13/21/34%` | Most profit of the 4-rung scales; 34% R4 too concentrated to use as-is |
| `8/12/18/27%` | Same with R4 pulled back |
| `8/13/21%` (3 rungs) | Recommended for narrow universes; loses nothing where R4 is never used |
| `13/21/34%` | Blocked entries jumped 10 → 307; the point where bigger bets stop being free |

Larger percentages raise profit at roughly the same trade count, until they start exhausting capital.

### Rung count depends on universe breadth
In the 3-year backtest R4 was used 0 times on top-10 and worst-10, and once (helpfully) on the full 71.
Broader universes hit deep drawdowns more often, so a narrow watchlist can drop R4; the full universe
should keep it.

### Concentration risk
Under %-of-basis, rung percentages draw on one shared pool, so their sum (e.g. `8+13+21+34 = 76%`) is
the worst-case share of the account tied up in one fully escalated ladder. Scale-factor sizing has no
equivalent risk.

### Ranking validation (side finding)
Worst-10 returned +17% vs +121% for top-10 over 3 years with identical sizing, so `scoreInstrument`
ranking adds real value on its own.

### Methodology notes
- To test rung count, hold R1–R3 fixed and add/remove R4 only. Comparing scales with different R1 sizes
  tests bet size instead: profit per trade scales roughly with R1.
- Always state the backtest window. A 2026-only run gives about 10%/year, which is not comparable to
  multi-year compounded figures.

### Shared-cash portfolio rerun

`tools/ladder_portfolio_backtest.mjs` replays every instrument against one cash pool, which is what
makes sizing matter: ladders compete for the same balance. Window 2023-12-01 to 2026-12-03, entry gate
score >= 2 on the live 420-bar scan window. Orders are modelled the way they are placed at the broker:
rungs are buy limits at their trigger (filled when the day's low reaches it, at the trigger or a lower
open) and TP is a sell limit (filled when the day's high reaches it, at TP or a higher open). Exits
driven by an indicator signal act at the close of the signal day.

The stored D1 prices contain unadjusted share splits (6AQQ.DE 2026-11-18, BNKE.PA 2026-10-27,
P500.DE 2025-12-15) and bad ticks (EGAS.L, 2024). The harness back-adjusts splits and drops reverting
spikes before running; without that, a split looks like a 98-99% crash, fires every rung trigger at once
and books phantom losses or gains in most watchlist runs.

Catalog universe (164 instruments), €20,000 start, plain TP:

| Sizing | Closed | Realized net | Realized CAGR | Return | Max DD | Largest ladder |
|---|---|---|---|---|---|---|
| static €300/500/800/1300 | 610 | 17,983 | 23.8% | 74.8% | 21.1% | 14.7% |
| `3/5/8/13%` | 269 | 21,688 | 27.7% | 96.6% | 19.3% | 15.5% |
| `5/8/13/21%` | 170 | 22,406 | 28.4% | 104.4% | 20.7% | 25.6% |
| `8/12/18/27%` | 116 | 26,113 | 32.0% | 121.7% | 20.6% | 30.1% |
| `8/13/21%` | 111 | 24,755 | 30.7% | 113.4% | 21.1% | 34.3% |

- The larger %-of-basis scales beat static sizing, as in the earlier runs.
- Capital is fully deployed in every run, with thousands of entries blocked for cash. Most ladders close
  at R1, so these numbers mostly measure bet size per trade rather than the averaging-down logic.
- %-of-basis results scale almost linearly with starting capital; the one-share tolerance in
  `inferActiveRung` is in absolute price, so a few trades differ. Static sizing gets relatively worse as
  capital grows, because a fixed €300 R1 becomes a smaller bet spread across more, smaller ladders.
- The largest single ladder reaches 30-34% of equity at `8/12/18/27%` and `8/13/21%`, at the 33% equity
  cap.
- Prices are used in each instrument's quote currency with no FX conversion.

### Dynamic exits compared

Eight exit rules over 20 scenarios (watchlist and catalog, €10k and €20k, all five sizings):

- **TP**: sell limit at formula TP.
- **TP + MACD**: sell at the close of a day that closes at or above TP and has a MACD exit event.
- **TP + peak target**: after a MACD exit event, sell limit at max(formula TP, highest MACD-peak-bar high
  since the last rung buy), live from the next day. The target only moves up, a rung buy resets it, and
  there is no fallback when the price drops.
- **ATR ×k**: once a close reaches TP, sell at the first close under max(formula TP, highest close since
  − k × ATR(14)).
- **Parabolic SAR**: once a close reaches TP, sell at the first close under formula TP or with SAR
  (0.02/0.02/0.2) above price.
- **Resistance**: sell limit at max(formula TP, the screener's distance target fixed at the latest buy).

| Exit | Mean return | Worst | Best | Spread (sd) | Beats TP | Best in scenario | Net per close | Median days |
|---|---|---|---|---|---|---|---|---|
| TP | 99.2% | 65.8% | 121.7% | 15.5 | — | 0/20 | 8.8% | 67 |
| TP + MACD | 92.3% | 69.6% | 122.8% | 16.0 | 9/20 | 1/20 | 11.7% | 91 |
| TP + peak target | 90.2% | 62.7% | 108.0% | 12.8 | 4/20 | 1/20 | 10.3% | 87 |
| ATR ×2 | 103.7% | 72.6% | 146.4% | 19.0 | 16/20 | 5/20 | 10.4% | 85 |
| ATR ×2.5 | 106.6% | 73.0% | 135.6% | 18.5 | 16/20 | 9/20 | 10.8% | 90 |
| ATR ×3 | 98.9% | 75.3% | 113.8% | 12.8 | 12/20 | 4/20 | 10.7% | 93 |
| Parabolic SAR | 88.1% | 53.1% | 109.5% | 14.6 | 8/20 | 0/20 | 10.6% | 84 |
| Resistance | 94.1% | 72.0% | 103.5% | 9.3 | 7/20 | 0/20 | 10.1% | 75 |

- With limit fills, plain TP earns exactly its target per close (8.8% net on cost, R1-heavy) and frees
  cash fastest (median 67 days).
- The ATR trailing stop is the only rule that beats plain TP in most scenarios: ×2 and ×2.5 win 16 of
  20, with a mean edge of +4.5 and +7.4 points and a better worst case. Its spread is the widest (18-19
  points), so the edge is real but small next to the scenario-to-scenario noise.
- MACD-based exits, Parabolic SAR and the resistance target lose to plain TP in most scenarios.
- Results swing sharply between neighbouring settings (ATR ×3 with `8/13/21%`: +105.9% on the
  watchlist, +76.5% on the catalog). With one cash pool, which ladders get funded first is
  path-dependent, so a single scenario's winner is not evidence.

### Instrument selection (out of sample)

`tools/instrument_scorecard.mjs` scores instruments on bars before 2025-12-03 only. It then runs
`8/13/21%` with plain TP from 2025-12-03 to 2026-12-03, so no selection uses the period it is judged on.

- Filters: annual volatility 15–35% or median ATR 1–2.5% of price, 5-year max drawdown ≥ −40%,
  ≥ 3 years of history, not leveraged, ≥ 4 resolved entry signals since 2023-12-03. 53 of 190 pass.
  The signal count removes the most (86).
- Score: TP hit rate ÷ median days to TP × (1 − R2-touch rate). Signals are taken one at a time, with a
  120-bar horizon, and only when the full horizon ends before the as-of date.
- One per theme: greedy by score, skipping any instrument whose daily returns correlate ≥ 0.85 with a
  pick. This removes cross-listings (AJI.DE/AJI.F, BNKE.FR/BNKE.PA) and overlapping sector ETFs.

| Set (€10k; €20k identical) | Instruments | Return | Max DD |
|---|---|---|---|
| Picked | 20 | 23.2% | 15.2% |
| All filter-passers | 53 | 18.9% | 9.2% |
| Catalog | 164 | 11.5% | 12.6% |
| Watchlist | 89 | 24.1% | 6.4% |

| Pick size | Random from catalog (median) | Pick percentile | Random from filter-passers (median) | Pick percentile |
|---|---|---|---|---|
| 10 | 11.9% | 92 | 16.1% | 80 |
| 20 | 16.8% | 86 | 22.2% | 56 |
| 30 | 17.6% | 88 | 26.0% | 48 |

Random sets are 50 seeded draws of the same size.

- The filters carry the edge. Random draws from filter-passers beat random draws from the catalog by
  4–8 points at every size.
- The score adds little beyond the filters. It helps only for the 10-instrument set, and at 20 or 30
  it is no better than a random draw from the filter-passers.
- Fewer instruments do better under one cash pool. All 53 filter-passers return less than 20 or 30
  of them, because more instruments compete for the same cash and entries are funded in order.
- The hand-picked watchlist matches the best picked set, with the lowest drawdown. This is one
  out-of-sample year, so these results support filtering a universe but do not support a ranking rule.

The same year and the same sets, rerun with TP + MACD and `5/8/13/21%`:

| Set | Instruments | TP, `8/13/21%` | TP + MACD, `5/8/13/21%` |
|---|---|---|---|
| Picked | 10 / 20 / 30 | 20.6% / 23.2% / 25.7% | 13.6% / 15.1% / 20.0% |
| All filter-passers | 53 | 18.9% | 31.8% |
| Catalog | 164 | 11.5% | 24.9% |
| Watchlist | 89 | 24.1% | 30.0% |

| Pick size | TP, `8/13/21%`: catalog / filter-passers | TP + MACD, `5/8/13/21%`: catalog / filter-passers |
|---|---|---|
| 10 | 11.9% / 16.1% | 9.0% / 10.0% |
| 20 | 16.8% / 22.2% | 15.1% / 17.8% |
| 30 | 17.6% / 26.0% | 17.1% / 22.8% |

Random-set medians, from each pool.

- Sizing must match the universe's breadth. With `8/13/21%` and plain TP, cash is used up by a
  short list, and wider sets only compete for it. With `5/8/13/21%` and TP + MACD, rungs are smaller
  and ladders are held longer, so the cash stays deployed only on a wide list. On 10–20 instruments
  much of it sits idle.
- With TP + MACD the ranking hurts. The 20- and 30-instrument picks fall at the 28th and 22nd
  percentile of random filter-passer sets.
- In this year, the best results come from the 53 filter-passers with TP + MACD and `5/8/13/21%`
  (31.8%), and from the watchlist with the same rules (30.0%, max drawdown 6.2%).
- Over the earlier three years, TP + MACD beat plain TP in only 9 of 20 scenarios, so this year
  alone does not justify changing the exit.

### Net TP 9/7/5 vs 8/5/3

The `8/13/21%` sizing with plain TP, with the per-rung net TP raised from 8/5/3 to 9/7/5
(`--sizing pct:8/13/21@9/7/5`).

| Set, 2025-12-03 → 2026-12-03 | 8/5/3 | 9/7/5 |
|---|---|---|
| Picked 10 / 20 / 30 | 20.6% / 23.2% / 25.7% | 21.0% / 22.2% / 23.0% |
| All filter-passers (53) | 18.9% | 18.0% |
| Catalog | 11.5% | 17.1% |
| Watchlist | 24.1% | 18.2% |

| Three years to 2026-12-03, start | Watchlist 8/5/3 | Watchlist 9/7/5 | Catalog 8/5/3 | Catalog 9/7/5 |
|---|---|---|---|---|
| 2023-12-01 | 93.2% | 107.3% | 113.4% | 115.0% |
| 2023-12-03 | 89.7% | 123.5% | 92.1% | 110.0% |
| 2024-01-02 | 122.8% | 117.0% | 96.3% | 122.4% |
| 2024-03-01 | 83.6% | 78.5% | 75.2% | 59.9% |

All runs use €10k; €20k matches within a few points.

- Across the eight three-year runs, 9/7/5 wins 5 of 8 and is ahead by about 8 points on average. In the
  out-of-sample year it loses on the watchlist and the picked sets, and wins on the catalog.
- Shifting the start date by a few weeks moves the return by 15–35 points. That is more than the
  difference between the two TP sets, so neither one is shown to be better.
- With the higher targets, a larger share of ladders closes at R1: 109 of 114 vs 99 of 105 on the
  watchlist from 2023-12-03. The catalog's max drawdown is slightly worse (24.9% vs 21.2%).
- Keep 8/5/3, the production default. Before changing TP levels, compare them across several start
  dates, not one window.

### Smaller rungs, wider targets: 5/8/13 with net TP 13/8/5

All runs use plain TP and €10k.

| Set, 2025-12-03 → 2026-12-03 | `8/13/21%`, TP 8/5/3 | `5/8/13%`, TP 8/5/3 | `5/8/13%`, TP 13/8/5 |
|---|---|---|---|
| Picked 10 / 20 / 30 | 20.6% / 23.2% / 25.7% | 13.9% / 21.1% / 28.9% | 18.7% / 27.4% / 27.2% |
| All filter-passers (53) | 18.9% | 23.1% | 32.2% |
| Catalog | 11.5% | 12.1% | 11.2% |
| Watchlist | 24.1% | 24.3% | 24.8% |

| Three years to 2026-12-03 | Watchlist mean | Watchlist range | Catalog mean | Catalog range |
|---|---|---|---|---|
| `8/13/21%`, TP 8/5/3 | 97.3% | 83.6–122.8% | 94.3% | 75.2–113.4% |
| `5/8/13%`, TP 8/5/3 | 100.5% | 87.6–110.0% | 89.9% | 80.2–104.2% |
| `5/8/13%`, TP 13/8/5 | 106.1% | 81.0–115.3% | 84.1% | 64.7–119.5% |

The three-year figures use start dates 2023-12-01, 2023-12-03, 2024-01-02 and 2024-03-01.

- On the watchlist, `5/8/13%` with TP 13/8/5 has the best three-year mean and the best last year, with
  a similar max drawdown (14–16%). Its edge (+9 points over the mean) is smaller than the swing caused by
  the start date.
- On the catalog it has the worst three-year mean and the widest range. An R1 target of 13% net
  (≈14.4% gross) is reached by fewer ladders in a broad list, so more cash stays tied up in open ladders.
- Both `5/8/13%` sizings cap the largest single ladder at 21–27% of equity on the catalog, against up to
  42% with `8/13/21%`.
- In the last year, the score ranking added value with TP 13/8/5. The 10- and 20-instrument picks fell at
  the 86th and 72nd percentile of random filter-passer sets. This is the only setup where the ranking
  helped beyond 10 instruments.
- `5/8/13%` with TP 13/8/5 is a candidate for a narrow, hand-picked list. It is not suited to a broad
  universe.

### Fixed net TP: 8/13/21 with TP 8/8/8

The same rung sizes and triggers, but every rung targets 8% net instead of 8/5/3. Plain TP, €10k.

| Set, 2025-12-03 → 2026-12-03 | TP 8/5/3 | TP 8/8/8 |
|---|---|---|
| Picked 10 / 20 / 30 | 20.6% / 23.2% / 25.7% | 20.5% / 23.9% / 25.1% |
| All filter-passers (53) | 18.9% | 18.9% |
| Catalog | 11.5% | 12.5% |
| Watchlist | 24.1% | 24.4% |

| Three years to 2026-12-03, start | Watchlist 8/5/3 | Watchlist 8/8/8 | Catalog 8/5/3 | Catalog 8/8/8 |
|---|---|---|---|---|
| 2023-12-01 | 93.2% | 108.3% | 113.4% | 113.8% |
| 2023-12-03 | 89.7% | 101.8% | 92.1% | 92.1% |
| 2024-01-02 | 122.8% | 135.6% | 96.3% | 107.7% |
| 2024-03-01 | 83.6% | 88.3% | 75.2% | 56.8% |
| Mean | 97.3% | 108.5% | 94.3% | 92.6% |

- On the watchlist, 8/8/8 wins at all four start dates (+11 points mean) with a similar max drawdown
  (14–17%). It is the only variant tested here that never loses to 8/5/3 on the watchlist.
- In the out-of-sample year the two are nearly identical, because few ladders reached R2.
- The gain comes from the few ladders that reach R2 or R3. They wait for 8% instead of taking 5% or 3%.
  The cost is that those ladders hold cash longer. On the catalog this lost 18 points from one start
  date, and it is flat on average.
- 8/8/8 has the highest return on a watchlist-sized universe. The Decision keeps 8/5/3 anyway, because
  it closes R2/R3 ladders sooner.

### Fixed net TP with smaller rungs: 5/8/13 with TP 8/8/8

Plain TP, €10k.

| Set, 2025-12-03 → 2026-12-03 | `8/13/21%`, TP 8/8/8 | `5/8/13%`, TP 8/5/3 | `5/8/13%`, TP 8/8/8 |
|---|---|---|---|
| Picked 10 / 20 / 30 | 20.5% / 23.9% / 25.1% | 13.9% / 21.1% / 28.9% | 15.3% / 23.2% / 28.3% |
| All filter-passers (53) | 18.9% | 23.1% | 23.4% |
| Catalog | 12.5% | 12.1% | 19.1% |
| Watchlist | 24.4% | 24.3% | 22.4% |

Three-year means for each sizing and TP set tried, over the four start dates:

| Sizing, TP | Watchlist mean | Catalog mean |
|---|---|---|
| `8/13/21%`, 8/8/8 | 108.5% | 92.6% |
| `5/8/13%`, 13/8/5 | 106.1% | 84.1% |
| `5/8/13%`, 8/5/3 | 100.5% | 89.9% |
| `5/8/13%`, 8/8/8 | 98.2% (77.6–119.3%) | 83.6% (70.6–97.5%) |
| `8/13/21%`, 8/5/3 | 97.3% | 94.3% |

- A fixed 8% TP helps `8/13/21%` (+11 points on the watchlist) but not `5/8/13%` (−2). With small rungs,
  an R2/R3 ladder is still small, so waiting for 8% adds little profit and keeps the cash tied up longer.
- In the out-of-sample year, `5/8/13%` with TP 8/8/8 did best on the catalog of all plain-TP variants
  (19.1%). The ranking also helped at every pick size, with the picks between the 84th and 92nd
  percentile of random filter-passer sets. Over three years the same variant has the lowest catalog mean.
- `8/13/21%` with TP 8/8/8 keeps the higher watchlist return. See the Decision for why TP 8/5/3 is
  kept.

### Lower net TP: 8/13/21 with TP 5/3/2

The 1%-per-30-days escalation still applies. Plain TP, €10k.

| Set, 2025-12-03 → 2026-12-03 | TP 8/5/3 | TP 5/3/2 |
|---|---|---|
| Picked 10 / 20 / 30 | 20.6% / 23.2% / 25.7% | 18.1% / 20.9% / 20.3% |
| All filter-passers (53) | 18.9% | 13.7% |
| Catalog | 11.5% | 20.1% |
| Watchlist | 24.1% | 24.4% |

| Three years to 2026-12-03, start | Watchlist 8/5/3 | Watchlist 5/3/2 | Catalog 8/5/3 | Catalog 5/3/2 |
|---|---|---|---|---|
| 2023-12-01 | 93.2% | 89.6% | 113.4% | 70.9% |
| 2023-12-03 | 89.7% | 88.5% | 92.1% | 73.9% |
| 2024-01-02 | 122.8% | 109.4% | 96.3% | 82.2% |
| 2024-03-01 | 83.6% | 79.6% | 75.2% | 60.0% |
| Mean | 97.3% | 91.8% | 94.3% | 71.8% |

- 5/3/2 loses to 8/5/3 at all four start dates on both universes. Its catalog mean (71.8%) is the
  lowest of every TP set tested.
- Lower targets mean more closes (130–174 on the watchlist, against 90–124), but each close earns less.
  At about 5.5% gross, an R1 target is within ordinary daily noise, and the faster turnover does not
  make up for the smaller gain per close.
- The higher catalog return in the out-of-sample year comes from more closes in a choppy year. The
  three-year runs do not show it.

### Candlestick patterns as entry filter and exit

`web/indicators/candles.js` detects bullish/bearish engulfing, morning/evening star, and hammer/shooting
star on D1 bars. Body and shadow sizes are measured against ATR(14). Stars use body sizes only, because
European ETFs rarely gap. A pattern needs a prior trend: bullish patterns need a close under SMA(20)
before the reversal bars, and bearish ones a close above it.

- `--entry confirm`: the score signal, plus a bullish pattern on that bar or one of the two before it.
- `--entry candle`: a bullish pattern alone, with no score signal.
- `--exit tp-candle`: sell at the close of a day that closes at or above TP and completes a bearish
  pattern.

On their own, the patterns barely predict anything. On the watchlist, the share of bars that are higher
20 bars later is 53–70% after a pattern, against 66% for any bar. Shooting stars (34 per 1000 bars) and
hammers (21) are by far the most frequent.

Runs use `8/13/21%`, TP 8/5/3 and €10k. Three-year figures are means over the four start dates.

| Entry, exit | Watchlist 3y | Catalog 3y | Watchlist 1y | Catalog 1y | Beats score + TP (of 8) |
|---|---|---|---|---|---|
| score, TP | 97.3% | 94.3% | 24.1% | 11.5% | — |
| score, tp-candle | 124.3% | 114.3% | 37.7% | 16.4% | 8 |
| confirm, TP | 71.3% | 43.7% | 13.5% | 13.7% | 0 |
| confirm, tp-candle | 77.7% | 55.8% | 13.8% | 20.3% | 1 |
| candle, TP | 79.5% | 42.0% | 24.9% | 30.8% | 0 |
| candle, tp-candle | 77.0% | 107.8% | 24.7% | 35.9% | 3 |
| confirm with star / engulfing / hammer only, TP | 47–74% | 22–36% | 10–18% | 18–23% | 0 |

- As an entry filter, the patterns cost returns everywhere. Requiring one keeps only about 1 in 5 score
  signals (1,523 of 7,980), so the cash sits idle. Pattern-only entries are worse than score entries.
- As an exit, `tp-candle` wins at all eight start dates. Each close earns more (15.4% net, against 9.1%),
  ladders are held longer (median 103 days, against 74), and less is stuck in losing open ladders at the
  end. Max drawdown rises slightly (27% at worst, against 24%).
- Control: replacing the bearish patterns with random days, at each instrument's own pattern rate,
  10 seeds. The random-day exit also beats plain TP by a wide margin (watchlist median 123–125% for the
  December starts, against 97%). The real patterns beat the random days in 71 of 100 runs. Most of the
  gain comes from holding past TP and selling on a later close that is still at or above TP, not from
  the pattern. The ATR trailing stop shows the same effect.
- If a dynamic exit ships, compare `tp-candle` with a simple post-TP trailing rule. The extra edge from
  the pattern itself is small.

### MACD-confirmed limit entry

`--entry macd-limit` takes a bar with score ≥ 2 whose reasons include the D1 MACD negative trough. It
places a BUY LIMIT at that bar's open, live for the next two bars only and never on the signal bar
itself. The order fills when a bar's low reaches the limit, at min(open, limit). A newer qualifying
signal replaces a pending order, and cash is only reserved at the fill.

Runs use `8/13/21%`, plain TP and €10k. Three-year figures are means over the four start dates.

| Entry, net TP | Watchlist 3y | Watchlist 1y | Catalog 3y | Catalog 1y |
|---|---|---|---|---|
| score at close, 8/8/8 | 108.5% | 24.4% | 92.6% | 12.5% |
| score with MACD at close, 8/8/8 | 95.4% | 22.3% | 49.7% | 6.8% |
| `macd-limit`, 8/8/8 | 86.8% | 24.6% | 79.2% | 6.4% |
| score at close, 8/5/3 | 97.3% | 24.1% | 94.3% | 11.5% |
| `macd-limit`, 8/5/3 | 92.1% | 23.9% | 78.5% | 7.9% |

- With TP 8/8/8 on the watchlist, `macd-limit` loses at all four start dates and ties the
  out-of-sample year (24.6% against 24.4%).
- Trade quality does not change. The mean net per close is 9.3%, against 9.2%. Twenty bars after a limit
  fill, price is up 2.52% on average, against 2.50% after buying at the signal close.
- The loss comes from fewer entries. About 56% of score ≥ 2 bars include the MACD trigger, and 65% of
  those limit orders fill. That leaves about a third of today's entries, so cash sits idle in good
  periods. Requiring MACD at the close costs the most: the catalog mean falls to 49.7%. The lower limit
  price recovers part of that.
- Keep the entry as score ≥ 2, bought at the close.

### MACD-required entry at the close

`--entry macd` requires score ≥ 2 with the MACD trough among its reasons, bought at the signal close.
Runs use `8/13/21%`, net TP 8/8/8, plain TP and €10k.

| Start | Watchlist, score | Watchlist, `macd` | Catalog, score | Catalog, `macd` |
|---|---|---|---|---|
| 2023-12-01 | 108.3% | 114.2% | 113.8% | 39.3% |
| 2023-12-03 | 101.8% | 98.4% | 92.1% | 84.8% |
| 2024-01-02 | 135.6% | 91.5% | 107.7% | 57.3% |
| 2024-03-01 | 88.3% | 77.5% | 56.8% | 17.5% |
| Three-year mean | 108.5% | 95.4% | 92.6% | 49.7% |
| 2025-12-03 → 2026-12-03 | 24.4% | 22.3% | 12.5% | 6.8% |
| Worst max drawdown | 16.8% | 17.6% | 22.1% | 35.0% |

With net TP 8/5/3 the result is the same: a watchlist mean of 93.9% against 97.3%, and a catalog mean
of 54.2% against 94.3%.

- `macd` beats the score entry at only 1 of 8 start dates, and in neither out-of-sample year. Net per
  close is 8.9%, against 9.2%, so the MACD trigger does not pick better trades.
- On the catalog, the losses trace back to a few deep ladders. A MACD trough means the price fell
  sharply, and the filter twice routes the cash into NOV.DE in July 2024. That ladder filled R2 and R3
  and held about €2,300 at a loss for more than two years. Under the score entry, the shared pool had
  funded other ladders first. With one cash pool, a single stuck ladder can decide the outcome.
- Entry filters tested so far (candlestick confirmation, MACD required, MACD limit) all lose to the plain
  score entry. The gains found so far come from the exit side: holding past TP, as with ATR trailing
  and `tp-candle`.

### Scheduled entry: first Monday of each month

`--entry monthly` uses no signal. Every instrument without an open ladder buys R1 at the open of the
month's first Monday, or the next bar's open when that Monday is a holiday. Runs use `8/13/21%`, net TP
8/8/8, plain TP and €10k.

| Start | Watchlist, score | Watchlist, `monthly` | Catalog, score | Catalog, `monthly` |
|---|---|---|---|---|
| 2023-12-01 | 108.3% | 67.6% | 113.8% | 84.6% |
| 2023-12-03 | 101.8% | 67.6% | 92.1% | 84.6% |
| 2024-01-02 | 135.6% | 70.8% | 107.7% | 77.6% |
| 2024-03-01 | 88.3% | 65.7% | 56.8% | 60.6% |
| Three-year mean | 108.5% | 67.9% | 92.6% | 76.9% |
| 2025-12-03 → 2026-12-03 | 24.4% | 15.3% | 12.5% | 11.5% |
| Worst max drawdown | 16.8% | 20.3% | 22.1% | 24.8% |

The first two start dates give the same `monthly` result, because both fall before the first Monday,
2023-12-04.

- Every instrument buys on the same day, but the cash covers about 12 R1 buys. Alphabetical funding
  therefore always picks the same names. Across 10 random funding orders, the three-year median is
  51–67% on the watchlist (range 37–90%) and 54–58% on the catalog (range 23–123%). The alphabetical
  figures in the table are on the lucky side.
- Net per close is about the same (8.8–9.3%), but ladders close far less often (74 against 108 on the
  watchlist). A calendar entry buys at arbitrary points, often near local highs, so R1 takes longer to
  reach TP.
- Against fair (random-order) funding, the score ≥ 2 signal is worth about 40–50 points over three years
  on the watchlist, and about 35 on the catalog. It is the part of the strategy doing the most work. The
  extra filters tested above only removed some of its good entries.

### Candle trigger in the score, and a threshold of 3

`scoreInstrument` accepts `candleTrigger: true`. A bullish candlestick pattern (star, engulfing or
hammer) on the scored bar then counts as a fourth +1 trigger. Like the other triggers, it unlocks the
distance points. It is off by default, because the accumulation-screener spec defines three triggers.
The backtest compares `--entry score:N` (without the candle trigger) with `--entry score+candle:N`
(with it). Runs use `8/13/21%`, net TP 8/8/8, plain TP and €10k.

| Entry | Watchlist 3y mean | Wins of 4 | Watchlist 1y | Catalog 3y mean | Catalog 1y | Worst max DD |
|---|---|---|---|---|---|---|
| score ≥ 2 (current) | 108.5% | — | 24.4% | 92.6% | 12.5% | 22.1% |
| score + candle ≥ 3 | 111.9% | 2 | 28.6% | 88.0% | 8.6% | 24.0% |
| score ≥ 3 | 113.9% | 3 | 28.5% | 77.8% | 13.2% | 29.8% |
| score + candle ≥ 2 | 106.0% | 2 | 24.7% | 94.0% | 14.5% | 24.0% |

"Wins of 4" counts the watchlist start dates where the entry beats score ≥ 2.

- The candle trigger does not improve trades: net per close is 9.3%, against 9.2%. With the candle
  trigger, score ≥ 3 does slightly worse than score ≥ 3 without it. The candle point mostly lets weaker
  signals back in.
- On the watchlist, raising the threshold to 3 is what helps. It skips weaker signals and leaves cash
  for stronger ones (+5 points on the mean, 3 of 4 start dates, +4 points in the out-of-sample year).
  The gain is smaller than the 15–25-point swing between start dates.
- On the catalog, a threshold of 3 drops good entries and raises max drawdown. With 164 instruments the
  cash is used up even at score ≥ 2.
- Keep the candle trigger off. Score ≥ 3 is a candidate for a watchlist-sized universe only, and it
  needs no screener change.

### Trend protection against bad entries

Stuck deep ladders drive the losses, so these options test whether a trend reading at entry can avoid
them without dropping signals (dropping signals loses, see above). The trend measures are: `sma200`
(close above its 200-day SMA), `sma200-slope` (SMA200 above its value 20 bars earlier), `ema50-200`
(EMA50 above EMA200) and `mom126` (6-month return above 0). An unknown reading counts as OK. There are
three protections:

- `rank` funds same-day entries trend-OK first, strongest first.
- `no-rungs` buys no R2/R3 when the trend at entry is bad.
- `gated-rungs` makes R2/R3 live only after a trend-OK close.

`--reserve` keeps a share of the basis that rung adds may use but new R1 entries may not. Runs use the
preferred strategy at €10k. To pass, an option must:

- beat the baseline at ≥ 3 of 4 watchlist start dates;
- not be worse in the out-of-sample year;
- have a worst max drawdown that is not higher;
- have a median hold that is not longer.

| Option (watchlist) | 3y mean | Wins of 4 | 1y | Worst DD | Median hold |
|---|---|---|---|---|---|
| Baseline | 97.3% | — | 24.1% | 18.3% | 78d |
| rank · mom126 | 110.0% | 2 | 27.6% | 18.9% | 53d |
| rank · sma200 | 107.2% | 2 | 19.8% | 18.8% | 54d |
| rank · ema50-200 | 103.0% | 1 | 25.0% | 18.6% | 58d |
| rank · sma200-slope | 98.8% | 2 | 24.0% | 21.2% | 54d |
| no-rungs (any measure) | 96.4–97.3% | 0 | 24.1% | 18.3% | 78d |
| gated-rungs (any measure) | 90.2–94.3% | 0–1 | 24.1% | 18.3% | 84–86d |
| reserve 10% | 104.6% | 2 | 21.6% | 14.5% | 68d |
| reserve 20% | 93.1% | 1 | 22.6% | 12.1% | 68d |
| reserve 30% | 79.4% | 0 | 19.9% | 12.4% | 72d |

- No option passes, so nothing is combined, and the screener stays unchanged.
- `no-rungs` barely matters on the watchlist. Few ladders reach R2/R3, and most of those had an OK
  trend at entry. The stuck-ladder problem lives mostly in the catalog.
- `gated-rungs` buys the delayed rungs higher, and ladders are held longer.
- `rank` by 6-month momentum is the near miss: +13 points on the mean, +3.5 in the out-of-sample year,
  and holds 25 days shorter. It loses 2 of the 4 start dates by 4–5 points, and its worst drawdown is
  0.6 points higher.
- A 10% reserve cuts the worst drawdown from 18.3% to 14.5%, but costs 2.5 points in the out-of-sample
  year. Larger reserves leave too much cash idle.
- Catalog, reported only: `gated-rungs · sma200` wins all 4 start dates (mean 106.1% against 94.3%), but
  does worse in the out-of-sample year (7.5% against 11.5%).

### Trend protection: full grid and random catalog sets

The staged runs above never combined `rank` with a reserve. This grid does. It covers every trend
measure, every mix of the three protections and reserves of 0/5/10/20%, which is 116 settings with the
baseline. It uses the same pass rule.

On the watchlist, one family passes: `rank · sma200-slope` with a 10% reserve, and with `no-rungs` or
`gated-rungs` added.

| Option (watchlist) | Start returns | 3y mean | Wins of 4 | 1y | Worst DD | Median hold |
|---|---|---|---|---|---|---|
| Baseline | 93 / 90 / 123 / 84 | 97.3% | — | 24.1% | 18.3% | 78d |
| rank · sma200-slope · reserve 10% | 167 / 143 / 129 / 86 | 131.3% | 4 | 24.6% | 18.0% | 49d |
| rank · sma200-slope · reserve 5% | 132 / 142 / 136 / 62 | 118.2% | 3 | 24.0% | 17.6% | 46d |
| rank · sma200-slope · reserve 20% | 125 / 109 / 129 / 99 | 115.6% | 4 | 26.2% | 18.7% | 50d |
| rank · sma200 · reserve 10% | 136 / 116 / 123 / 100 | 118.8% | 4 | 30.9% | 18.6% | 50.5d |

The pass is fragile. The 1y margin is 0.5 points and the drawdown margin 0.3. The 5% and 20% neighbours
each miss on one of those two. With 116 settings tried, a pass this narrow can be luck.

To check whether it generalises, the grid ran on 10 random sets of 10 catalog instruments. The 100
instruments are all different, drawn from the 143 with enough history. Each set has its own baseline.

| Set | Baseline 3y mean | Baseline 1y | Baseline worst DD | Settings passing | rank · sma200-slope · reserve 10% |
|---|---|---|---|---|---|
| 0 | 73.4% | 12.2% | 17.7% | 13 | 82.0%, fails 1y |
| 1 | 28.4% | 6.0% | 20.8% | 68 | wins 0 of 4 |
| 2 | 54.9% | 6.3% | 18.3% | 16 | wins 0 of 4 |
| 3 | 63.6% | 25.0% | 19.8% | 0 | wins 2 of 4 |
| 4 | 54.6% | 11.2% | 14.9% | 5 | wins 0 of 4 |
| 5 | 58.8% | 9.4% | 19.6% | 0 | wins 0 of 4 |
| 6 (holds NOV.DE) | 12.6% | 9.2% | 37.1% | 5 | wins 0 of 4 |
| 7 | 49.5% | −3.0% | 12.6% | 0 | fails 1y, hold |
| 8 | 63.0% | 24.2% | 13.5% | 0 | fails 1y, hold |
| 9 | 86.7% | 19.1% | 12.2% | 0 | wins 0 of 4 |

- The watchlist winner passes in no catalog set. It has a higher mean in only 3 of 10 and ranks 109th
  of 115.
- No setting passes in more than 2 of 10 sets. Most passes are near-ties with the baseline. The best
  overall, a 5% reserve alone, has a median uplift of 0.0 points.
- `rank` needs many instruments competing for one cash pool. With 10 instruments cash rarely runs short,
  so it seldom acts. Its watchlist gain is a property of an 89-instrument pool, not a general rule.
- Rung gating is the only protection with a large effect, and only in sets with a deep faller. In set 6,
  `gated-rungs · ema50-200` lifts the mean from 12.6% to 27.5% and cuts the worst drawdown from 37.1%
  to 14.8%. It fails on the 1y return (5.8% against 9.2%) and on the hold. In sets with no crash it costs
  a little return.
- The screener stays unchanged. `rank · sma200-slope` with a 10% reserve is worth re-checking only for a
  universe the size of the watchlist, on a later out-of-sample year.

The experiments below ran on a modified copy of `tools/ladder_portfolio_backtest.mjs` that is not in
the repo. With the new options off, it reproduces the tool exactly. All runs use the preferred strategy
and the same 4 start dates plus the out-of-sample year. "Yearly return" is money-weighted, so deposits
count as money put in when they are made.

### Cash reserve sized to the rungs

A 10% reserve cannot fund a 13% R2 on its own. These runs reserve 13% (one R2) and 21% (one R3),
starting from €10k.

| Reserve | Watchlist start returns | Mean | Wins | 1y | Worst DD | Catalog start returns | Mean | Wins | 1y | Worst DD |
|---|---|---|---|---|---|---|---|---|---|---|
| 0% | 93 / 90 / 123 / 84 | 97.3% | — | 24.1% | 18.3% | 113 / 92 / 96 / 75 | 94.3% | — | 11.5% | 23.7% |
| 10% | 118 / 120 / 98 / 83 | 104.6% | 2 | 21.6% | 14.5% | 114 / 61 / 113 / 85 | 93.2% | 3 | 11.0% | 22.2% |
| 13% | 103 / 96 / 120 / 91 | 102.6% | 3 | 22.4% | 16.3% | 99 / 83 / 114 / 54 | 87.7% | 1 | 10.7% | 22.0% |
| 21% | 98 / 94 / 102 / 72 | 91.6% | 2 | 17.4% | 13.7% | 92 / 92 / 132 / 50 | 91.8% | 2 | 5.8% | 25.3% |

- A 13% reserve funds almost every rung: 3–9 skipped rung adds on the watchlist, against 67–123 with no
  reserve. 21% gets that close to zero.
- Every reserve loses last-year return on both universes. The R1 entries it blocks earn more than the
  deeper rungs it saves.

A conditional reserve was also tried: hold 13% only while an open ladder closes more than 12% below its
R1 price. It passes on the full catalog (95 / 101 / 121 / 101, mean 104.5%, 3 wins, 1y 19.8%, worst DD
22.7%). It fails on the watchlist (mean 93.4%, 1 win, 1y 22.2%).

The rule is on for 64–96% of days, because with 10–15 ladders open one is nearly always 12% down. On
the 10 random catalog sets it matches a fixed 13% reserve exactly in every set. It passes in 1 of 10,
and its mean is 2.4 points below the baseline. The full-catalog pass depends on which entries happened
to land in the short off periods.

### Top-up deposits for R2 and R3

Instead of a reserve, the owner deposits the shortfall whenever an R2 or R3 triggers and cash is short.
No rung is skipped. Three versions were tried, each changing what the deposit does after it buys the
rung.

| Version, 3 years | Watchlist yearly return | Deposits, watchlist | Catalog yearly return | Deposits, catalog | Catalog worst DD |
|---|---|---|---|---|---|
| Baseline, €10k | 23.8–31.6% | — | 22.6–28.7% | — | 21–24% |
| Deposit joins the balance, €10k | 28.6–35.1% | €17–32k, 8–15 calls | 29.4–32.1% | €70–91k, 30–33 calls | 31–42% |
| Deposit kept in a pool for rungs only, €10k | 26.5–28.1% | fund peaks at €4.7–10.5k | 19.5–24.1% | fund peaks at €16–22k | 27–39% |
| Baseline, €40k | 27.7–29.7% | — | 24.0–28.7% | — | 20–22% |
| Deposit joins the balance and raises the base, €40k | 30.0–34.8% | €55–103k, 7–11 calls | 30.1–35.3% | €258–668k | 29–51% |

- Funding every rung helps. With a pool, return on the starting €10k rose to 133 / 132 / 149 / 117 on
  the watchlist (from 93 / 90 / 123 / 84). Counting the idle pool as money in, the yearly return barely
  changes on the watchlist and drops on the catalog.
- A deposit that becomes free balance funds later R1s. More open ladders call for more R2s, so the
  deposits keep growing. When deposits also raise the base, rungs grow with them and the calls grow
  faster. Watchlist deposits from 2023-12-01 were €3.4k in 2023, €5.7k in 2024, €32k in 2025 and €35k
  in 2026. On the catalog the largest single call reached €87k.
- The watchlist gains 0.3–5.7 points a year for 1.4–2.6× the starting capital in deposits. The catalog
  is open-ended, and drawdown doubles.

### Rung caps and half-size rungs

These runs use €40k and the base-raising deposits from the last row above. The rung sizes are capped
at a fixed base.

| Setup, 3 years | Watchlist yearly return | Deposits, watchlist | Catalog yearly return | Deposits, catalog | Catalog worst DD |
|---|---|---|---|---|---|
| 8/13/21%, no cap, no deposits | 27.7–29.7% | — | 24.0–28.7% | — | 20–22% |
| 8/13/21% capped at a €50k base, no deposits | 25.2–32.1% | — | 24.0–30.9% | — | 20–22% |
| 8/13/21% capped at €50k, with deposits | 31.3–33.5% | €48–112k, 11–20 calls | 24.2–29.3% | €236–405k | 29–41% |
| 4/6.5/10.5% capped at €100k, no deposits | 23.8–26.9% | — | 17.3–27.6% | — | 19–23% |
| 4/6.5/10.5% capped at €100k, with deposits | 31.8–32.8% | €78–96k, 20–23 calls | 23.1–27.2% | €224–287k | 31–46% |

- A cap limits each deposit (at most €10.5k) but not the total. The total comes from deposits funding
  new R1s, and no rung size changes that.
- Half rungs spread cash thinner. More ladders open at once and more rungs are skipped, which costs
  1–7 points a year over 3 years. The €100k cap never binds without deposits.
- Capping 8/13/21% at €50k without deposits raised the yearly return at 3 of 4 start dates on both
  universes. Smaller late rungs leave cash for more entries.

The same cap, without deposits, at €40k on the 10 random catalog sets:

| Set | Uncapped start returns | Capped start returns | 3y mean | Wins of 4 | Median hold |
|---|---|---|---|---|---|
| 0 | 76 / 76 / 75 / 66 | 71 / 71 / 70 / 63 | 73.4% → 68.7% | 0 | 52d → 52d |
| 1 | 28 / 28 / 26 / 31 | 29 / 29 / 27 / 32 | 28.4% → 29.5% | 4 | 62d → 62d |
| 2 | 56 / 56 / 55 / 53 | 57 / 57 / 54 / 52 | 54.9% → 54.7% | 2 | 69d → 69d |
| 3 | 64 / 64 / 65 / 62 | 60 / 60 / 60 / 58 | 63.6% → 59.6% | 0 | 58d → 58d |
| 4 | 56 / 56 / 56 / 50 | 54 / 54 / 54 / 49 | 54.6% → 52.9% | 0 | 50d → 50d |
| 5 | 61 / 60 / 60 / 54 | 74 / 73 / 73 / 67 | 58.8% → 71.6% | 4 | 74d → 57d |
| 6 | 14 / 14 / 13 / 10 | 13 / 13 / 13 / 10 | 12.6% → 12.5% | 1 | 79d → 79d |
| 7 | 52 / 52 / 49 / 46 | 52 / 52 / 50 / 47 | 49.8% → 50.3% | 4 | 86d → 86d |
| 8 | 65 / 65 / 64 / 59 | 62 / 62 / 61 / 57 | 63.0% → 60.2% | 0 | 48d → 48d |
| 9 | 91 / 91 / 88 / 84 | 90 / 90 / 88 / 72 | 88.6% → 84.8% | 0 | 51.5d → 47d |

- It passes in 3 of 10 sets. Two of the passes are within about a point (sets 1 and 7). Averaged over
  the sets, the 3y mean changes by −0.3 points (median −1.0).
- The 1y return and worst drawdown are identical in every set. Within one year the base never reaches
  €50k, so the cap only affects later ladders.
- With 10 instruments the account is already fully invested (peak 94–100%). A smaller late rung mostly
  means a smaller profit, not cash for an extra entry.
- The gain on the watchlist and full catalog needs a large pool of signals to absorb the freed cash.
  The preferred strategy stays uncapped.

### Open-ladder limit and same-day funding order

These runs use the preferred strategy at €40k. At most N ladders are open at once. When a day has more
signals than free slots, the slots are filled at random. Each limit ran with 50 random seeds. Without a
limit, the harness funds a day's signals in symbol order.

| Limit | Watchlist 3y yearly return, median by start (p10–p90) | Watchlist 1y median | Catalog 3y yearly return, median by start (p10–p90) | Catalog 1y median | Catalog worst DD, worst seed |
|---|---|---|---|---|---|
| None | 28.4 / 29.7 / 29.1 / 27.7 | 24.2% | 28.7 / 24.3 / 26.0 / 24.0 | 11.5% | 21.9% |
| 10 | 25.6 / 24.3 / 24.9 / 21.1 (19.3–27.7) | 26.8% | 20.4 / 21.4 / 18.2 / 18.2 (11.5–25.9) | 12.9% | 38.0% |
| 15, 20, 25 | 28.3 / 28.8 / 27.3 / 23.7 (21.8–31.2) | 30.5% | 22.3 / 20.4 / 21.6 / 18.9 (13.2–26.7) | 13.4% | 36.2% |

- With 8% R1s, cash runs out at about 12 open ladders, so limits of 15, 20 and 25 never bind and give
  identical results. A limit of 10 leaves cash idle and costs 3–8 points a year.
- With 4% R1s, 10 ladders use at most 40% of the account. The yearly return halves to 11–13%, drawdown
  falls to 7–12%, and no deposit is ever needed.
- Funding order alone moves the yearly return by 10–14 points between seeds with the same rules.
  Over 3 years, symbol order beat a typical random pick, by 4–6 points on the catalog. In the last year,
  random picks beat it in 45 of 50 draws on the watchlist. Every result in this ADR carries this luck. A
  difference of a few points between options is within it.

The top 3 variants were rerun at a limit of 10, starting with €40k and using 50 random seeds. The table shows
median yearly returns for the 4 start dates. "Beats fav" counts the 3-year runs (of 200) and the 1-year
runs (of 50) where the variant beat the favorite on the same seed.

| Variant | Watchlist 3y | WL 1y | Beats fav | Catalog 3y | Cat 1y | Beats fav | Worst DD (cat) |
|---|---|---|---|---|---|---|---|
| Favorite | 25.6 / 24.3 / 24.9 / 21.1 | 26.8 | – | 20.4 / 21.4 / 18.2 / 18.2 | 12.9 | – | 38.0 |
| tp-candle | 28.3 / 29.1 / 27.0 / 23.3 | 32.7 | 157 · 43 | 24.0 / 20.9 / 23.0 / 18.6 | 11.1 | 120 · 21 | 40.9 |
| ATR ×2.5 | 24.9 / 26.4 / 25.2 / 22.0 | 27.8 | 116 · 28 | 22.6 / 22.6 / 20.0 / 18.7 | 11.8 | 120 · 26 | 32.8 |
| TP 8/8/8 | 25.6 / 26.0 / 25.7 / 21.3 | 26.3 | 120 · 35 | 21.0 / 21.4 / 19.3 / 17.6 | 13.9 | 113 · 31 | 38.3 |

- The limit costs every variant 3–8 points a year compared with no limit.
- tp-candle keeps its watchlist edge, beating the favorite in 157 of 200 runs and 43 of 50 last-year runs.
  On the catalog it is close to a coin flip and loses the last year.
- ATR ×2.5 and TP 8/8/8 are coin flips against the favorite. ATR ×2.5 cuts the catalog's worst drawdown
  by 5 points.

### Half rungs, 25 open ladders and a rung-only top-up pool

The setup starts with €40k. Rungs are 4/6.5/10.5% of basis, with the basis capped at €100k. At most 25
ladders are open at once, picked at random over 50 seeds. Deposits fund only R2 and R3, and only
when free cash is short. Deposits go into a separate pool. When a ladder sells, the pool money it used goes
back into the pool, and the profit goes to main cash. The pool never raises the basis.

Two return measures are shown. "Money-weighted" counts the deposits as money invested. "On 40k" counts
only the starting €40k.

| Universe | Variant | 3y yearly return (4 starts) | 1y | Worst DD | Pool deposited |
|---|---|---|---|---|---|
| Watchlist | Favorite | 28.4 / 29.7 / 29.1 / 27.7 | 24.2 | 16.6 | – |
| | Half rungs, no limit | 26.9 / 23.8 / 26.9 / 25.6 | 24.9 | – | – |
| | Half rungs, max 25 | 26.7 / 26.7 / 26.5 / 25.0 | 28.1 | 20.1 | – |
| | + pool, money-weighted | 25.5 / 25.8 / 25.6 / 23.7 | 30.0 | 22.5 | €32k (€26–40k) |
| | + pool, on 40k | 33.6 / 33.9 / 33.8 / 31.5 | 31.6 | | |
| Catalog | Favorite | 28.7 / 24.3 / 26.0 / 24.0 | 11.5 | 21.9 | – |
| | Half rungs, max 25 | 20.4 / 20.3 / 20.8 / 20.2 | 12.9 | – | – |
| | + pool, money-weighted | 20.2 / 19.6 / 18.7 / 19.4 | 20.3 | 45.8 | €48.7k (€35–61k) |
| | + pool, on 40k | 29.4 / 29.9 / 29.8 / 28.5 | 23.7 | | |

The pool ranges are p10–p90.

- On the watchlist the pool takes about 11 deposits, the largest about €3.6k. Most of the money goes in
  during 2025 (€28k), with €3.6k in 2024 and nothing in 2026.
- On the catalog the pool takes about 16 deposits, €39k of them in 2025.
- Pool money earns less than the starting capital. Counted as invested, the pool costs 3–4 points a year on
  the watchlist and 4–9 on the catalog, compared with the favorite.
- On the €40k alone the pool adds 4–5 points a year on the watchlist and 1–6 on the catalog. That gain comes
  from €30–60k of extra money, not from better trades.
- The last year is the exception. On the watchlist, half rungs with the pool reach 30.0% against 24.2%,
  with only €6.3k deposited.
- The cost is risk. Worst drawdown rises to 22.5% on the watchlist and 45.8% on the catalog.
- With 4% R1s the 25-ladder limit binds. Without the limit, the pool grows to €29.6k on the watchlist and
  €64k on the catalog.
- The favorite stays the preferred strategy.

### Half rungs at 20 open ladders against the favorite at 10

The setup starts with €40k, with no top-ups and no cap. Each limited variant ran on 50 random seeds.
"Beats fav" counts the 3-year runs (of 200) and the 1-year runs (of 50) that beat the favorite with no
limit.

| Universe | Variant | 3y yearly return (4 starts) | 1y | Worst DD | Hold | Beats fav | 3y p10–p90 |
|---|---|---|---|---|---|---|---|
| Watchlist | Favorite, no limit | 28.4 / 29.7 / 29.1 / 27.7 | 24.2 | 16.6 | 74d | – | – |
| | Favorite, max 10 | 25.8 / 24.4 / 25.0 / 21.2 | 27.1 | 21.4 | 68d | 12 · 34 | 19.3–27.8 |
| | Half rungs, max 20 | 25.1 / 25.0 / 25.5 / 22.8 | 25.7 | 18.3 | 69d | 1 · 42 | 22.4–26.9 |
| Catalog | Favorite, no limit | 28.7 / 24.3 / 26.0 / 24.0 | 11.5 | 21.9 | 54d | – | – |
| | Favorite, max 10 | 20.4 / 21.7 / 18.2 / 18.3 | 13.1 | 38.0 | 63d | 23 · 29 | 11.5–25.9 |
| | Half rungs, max 20 | 19.6 / 20.1 / 19.7 / 18.9 | 17.7 | 26.5 | 63d | 14 · 41 | 13.5–24.9 |

- Over 3 years both limits cost about the same: 3–5 points a year on the watchlist and 4–8 on the catalog.
- Twenty 4% R1s plus their adds still use almost all the cash. The limit mostly blocks new ladders, and it
  does not leave cash for R2 and R3.
- On the same seed, half rungs at 20 beat the favorite at 10 in 116 of 200 3-year runs on the watchlist,
  and in 106 of 200 on the catalog. The spread between seeds is narrower, and the worst drawdown on the
  catalog is 26.5% against 38.0%.
- In the last year both limited variants beat the favorite with no limit. The favorite at 10 is best on
  the watchlist, and half rungs at 20 are best on the catalog.
- When a limit on open ladders is required, half rungs at 20 are safer than the favorite at 10. With no
  limit, the favorite stays preferred.

### Drawdown per ladder

Account drawdown is measured on total equity, marked to market at each daily close. A ladder's drawdown is
its worst unrealized loss over its life, at the daily close. It is shown two ways: as a percentage of the
ladder's own cost, and as a percentage of the account on that day. The runs are the same as in the
previous section.

| Universe | Variant | Account DD (worst) | Ladder, % of cost: median run / worst | Ladder, % of account: median run / worst |
|---|---|---|---|---|
| Watchlist | Favorite, no limit | 16.6 | −39.7 / −43.2 | −3.2 / −3.7 |
| | Favorite, max 10 | 21.4 | −27.9 / −42.0 | −4.7 / −9.1 |
| | Half rungs, max 20 | 18.3 | −32.3 / −40.7 | −2.7 / −6.3 |
| Catalog | Favorite, no limit | 21.9 | −44.2 / −47.4 | −8.1 / −11.5 |
| | Favorite, max 10 | 38.0 | −38.0 / −70.0 | −8.5 / −42.2 |
| | Half rungs, max 20 | 26.5 | −45.8 / −69.4 | −8.9 / −16.8 |

Worst instruments on the catalog, shown as % of cost / % of account:

| Instrument | Favorite, no limit | Favorite, max 10 | Half rungs, max 20 |
|---|---|---|---|
| NOV.DE | −2.2 / −0.2 | −70.0 / −33.7, still open at the end | −67.3 / −14.6, still open at the end |
| NESTE.HE | −3.5 / −0.3 | −69.5 / −42.2 | −69.4 / −16.8 |
| RHM.DE | −3.2 / −0.3 | −55.6 / −19.3, still open at the end | −54.0 / −11.0, still open at the end |
| AMD.DE | −47.4 / −10.3 | −54.9 / −14.7 | −46.2 / −5.9 |
| BTCE.DE | −43.9 / −9.6 | −45.6 / −10.9 | −46.9 / −5.9 |

- A limit on open ladders means fewer ladders, so each one is a larger share of the account. One stuck
  ladder then drives the account drawdown. That is where the catalog's 38% at max 10 comes from.
- Half rungs lose about the same share of their cost, but about half as much of the account.
- With no limit, the favorite's worst ladder stays under 12% of the account.
- The comparison is not like-for-like. The limited variants pick ladders at random over 50 seeds, so they
  hold instruments the favorite never opens on that day. The favorite's runs bought NOV.DE and NESTE.HE
  early and sold them for small gains. The limited runs opened them later, near the top.
- A ladder's share of the account is measured against that day's equity, which has usually fallen too. So
  one ladder can show more than the account's own drawdown.

### Headroom entry gate

Headroom is the distance from the entry price up to a target. The gate checks whether it exceeds a
threshold, R1's 8% TP or a nearby value. The entry score has no such floor: one trigger plus 3% distance
already scores 2. The test uses the favorite on €40k, with no limit.

The measures tested:
- the high over the last 30, 60 or 90 days, or 52 weeks;
- the score's pivot target, with a 30- or 90-day window;
- ATR(14) × √20, a typical month's move.

The thresholds were 5, 8, 10 and 13%. A signal below the threshold is handled one of three ways:
- **Block:** it is skipped.
- **Rank:** same-day signals are funded highest headroom first.
- **Shrink:** R1 is halved.

The universes were the watchlist, the catalog, and 7 big caps: MSF.DE, ABEA.DE, AMZ.DE, NVD.DE, TL0.DE,
FB2A.DE and SXR8.DE. AAPL is only a CFD and was excluded. The tie rule applied: within ±1 point a year,
the lower drawdown and fewer stuck ladders win.

| Universe | Gate | Mean 3y vs favorite | 1y vs favorite | Worst DD (favorite) | Verdict |
|---|---|---|---|---|---|
| Watchlist | 30-day high, 8%, block | −1.8 | −5.1 | 15.7 (16.6) | Fails |
| | 90-day high, 8%, block | +2.7 | +3.0 | 14.9 | Passes at 5, 8 and 10% |
| | 52-week high, 10%, block | +6.0 | +9.6 | 16.2 | Passes at 10 and 13% |
| | Pivot 90d, 8%, block | +5.8 | +5.3 | 14.1 | Passes at 8 and 10% |
| | Pivot 30d, rank | +3.6 | +3.4 | 15.2 | Passes at any threshold |
| Catalog | 30-day high, 8%, block | −4.4 | −2.9 | 33.2 (21.9) | Fails |
| | 90-day high, 13%, block | +7.2 | +13.5 | 25.4 | Fails on drawdown |
| | Any | | | 21–40 | Nothing passes |
| Big caps | Block or shrink | −1 to −2 | | 19.7 (21.8) | Fails |
| | Rank | 0 | 0 | 21.8 | Identical to the favorite |

The watchlist winners were rerun on the 10 disjoint catalog sets:

| Gate | Pass | Mean 3y vs favorite (range) | Worst DD vs favorite | Stuck vs favorite |
|---|---|---|---|---|
| 90-day high, 8%, block | 1/10 | −3.3 (−7.7 … +3.5) | −1.9 | −3.3 |
| 52-week high, 10%, block | 0/10 | −4.9 (−9.1 … −2.8) | −2.0 | −3.1 |
| Pivot 90d, 8%, block | 1/10 | −3.6 (−8.0 … +2.8) | −2.4 | −3.7 |
| 60-day high, 8%, block | 1/10 | −3.5 (−8.0 … +3.5) | −1.9 | −3.3 |
| Pivot 30d, rank | 0/10 | 0.0 | 0.0 | 0.0 |

- Lookbacks longer than 30 days do better than 30 days on the watchlist and on the catalog's returns. The
  30-day gate is the weakest everywhere.
- The watchlist gain does not carry over to other universes, like sma200-slope with rank and a 10%
  reserve. It comes from which other entries the freed cash funds, not from spotting bad entries.
- On the full catalog the freed cash goes into other ladders that get stuck. Worst drawdown rises to
  24–40%.
- In a 10-instrument universe a blocked signal has no replacement. The gate then costs 3–5 points a year,
  but it lowers worst drawdown by about 2 points and leaves about 3 fewer ladders stuck. It is a real
  risk reduction for short lists, paid for with return.
- Ranking matters only when same-day signals compete for the last cash. With 7–10 instruments that never
  happens.
- Results jump between neighboring thresholds: the 52-week high gives +1.6 at 8% and +6.0 at 10%.
- The favorite stays without a headroom gate.

### R3 trigger at −50%

This test moves R3's trigger from −38.2% to −50%, with everything else as in the favorite. It starts with
€40k. It runs once with no limit on open ladders, and once at max 10 with 50 random seeds.

No limit:

| Universe | R3 trigger | 3y yearly return (4 starts) | 1y | Worst DD | Ladders closed at R3 |
|---|---|---|---|---|---|
| Watchlist | −38.2% | 28.4 / 29.7 / 29.1 / 27.7 | 24.2 | 16.6 | 0 |
| | −50% | identical | 24.2 | 16.6 | 0 |
| Catalog | −38.2% | 28.7 / 24.3 / 26.0 / 24.0 | 11.5 | 21.9 | 0–1 |
| | −50% | 28.6 / 22.8 / 23.2 / 24.0 | 11.5 | 25.9 | 0 |
| Big caps | −38.2% | 18.5 / 18.6 / 18.1 / 18.2 | 11.2 | 21.8 | 1 |
| | −50% | 18.4 / 18.4 / 18.0 / 18.1 | 11.2 | 21.0 | 0 |

On the 10 catalog sets with no limit, −50% passes in 1 of 10. It averages −0.7 points a year, with a range
of −3.9 to +2.5.

Max 10 open ladders. Returns are medians. "Beats / ties" counts the 3-year runs (of 200) and the 1-year
runs (of 50) where −50% beat or tied −38.2% on the same seed.

| Universe | R3 trigger | 3y yearly return (4 starts) | 1y | Worst DD | Worst ladder (% of account) | R3 closes | Beats / ties |
|---|---|---|---|---|---|---|---|
| Watchlist | −38.2% | 25.8 / 24.4 / 25.0 / 21.2 | 27.1 | 21.4 | 9.1 | 75 | – |
| | −50% | 24.0 / 22.5 / 23.4 / 20.2 | 27.1 | 21.4 | 9.1 | 0 | 10 / 130 · 0 / 50 |
| Catalog | −38.2% | 20.4 / 21.7 / 18.2 / 18.3 | 13.1 | 38.0 | 42.2 | 109 | – |
| | −50% | 21.1 / 21.7 / 17.6 / 16.6 | 12.9 | 33.5 | 36.6 | 14 | 63 / 61 · 6 / 33 |

- With no limit, R3 almost never fills. When a ladder reaches −38%, the cash is already in other R1s, so
  the R3 buy is skipped and its trigger does not matter.
- With a limit, cash is free and R3 fills. On the watchlist those ladders recover, so −50% loses 1–2
  points a year.
- On the catalog under a limit, −50% is about even on return. It lowers worst drawdown from 38.0% to
  33.5%, because less money goes into instruments that keep falling.
- R3 stays at −38.2%. With no limit, R3's 21% size is the open question, not its trigger.

### Big caps: favorite and half rungs, with and without a limit

Each variant starts with €40k. Limited variants ran on 50 random seeds; their returns are medians. "Beats
fav" counts the 3-year runs (of 200) and the 1-year runs (of 50) that beat the favorite with no limit.

Big caps alone (MSF.DE, ABEA.DE, AMZ.DE, NVD.DE, TL0.DE, FB2A.DE, SXR8.DE):

| Variant | 3y yearly return (4 starts) | 1y | Worst DD | Max cash invested | Skipped R2/R3 buys | Worst ladder (cost / account) |
|---|---|---|---|---|---|---|
| Favorite, no limit or max 10 | 18.5 / 18.6 / 18.1 / 18.2 | 11.2 | 21.8 | 99.7% | 28 | −33.2 / −12.4 |
| Half rungs, no limit or max 20 | 10.2 / 10.2 / 10.0 / 10.2 | 5.5 | 9.8 | 73.7% | 0 | −23.7 / −5.4 |

The watchlist plus the 6 big caps it lacks:

| Variant | 3y yearly return (4 starts) | Mean | 1y | Worst DD | Hold | Worst ladder (cost / account) | Beats fav |
|---|---|---|---|---|---|---|---|
| Favorite, no limit | 30.4 / 26.5 / 29.9 / 25.5 | 28.1 | 22.3 | 20.0 | 67d | −39.7 / −5.0 | – |
| Favorite, max 10 | 26.7 / 26.6 / 25.2 / 22.3 | 25.2 | 24.4 | 22.7 | 63d | −46.3 / −14.2 | 37 · 29 |
| Half rungs, no limit | 28.1 / 26.6 / 26.2 / 27.7 | 27.2 | 22.0 | 19.4 | 79d | −43.2 / −3.2 | 2 of 4 · 0 of 1 |
| Half rungs, max 20 | 25.9 / 26.1 / 25.8 / 23.5 | 25.3 | 26.8 | 21.5 | 65d | −46.3 / −7.2 | 27 · 45 |

- With 7 instruments, at most 7 ladders can be open, so limits of 10 and 20 never bind. Rung size alone
  sets the trade-off. Half rungs never run out of cash and leave about a quarter of the account unused.
  They return about 10% a year at 9.8% worst drawdown, against the favorite's 18% at 21.8%.
- On the watchlist plus big caps, the favorite with no limit keeps the highest 3-year mean. Half rungs
  with no limit are about 1 point behind, with the lowest drawdown and the smallest worst ladder, but they
  hold the longest. Half rungs at max 20 win the last year in 45 of 50 seeds.
- Adding the big caps to the watchlist lowers the favorite from 28.7% to 28.1% a year and raises worst
  drawdown from 16.6% to 20.0%.

### Envelope entry

The envelope's lower band is a simple moving average × (1 − k). The test used SMA 20 or 50, with k at 3,
5 or 8%. Two entry rules were compared with score ≥ 2, at €40k with no limit:
- **Score + envelope:** score ≥ 2 and the close at or below the band.
- **Envelope only:** the close at or below the band, with no score.

Each entry is a buy at the close of any day at or below the band.

| Universe | Entry | Mean 3y | vs score | 1y | Worst DD | Hold | Verdict |
|---|---|---|---|---|---|---|---|
| Watchlist | Score ≥ 2 | 28.7 | – | 24.2 | 16.6 | 70d | – |
| | Envelope only, SMA20 −3% | 33.0 | +4.2 | 31.1 | 14.3 | 44d | Passes, 4 of 4 starts |
| | Score + envelope, SMA20 −3% | 29.0 | +0.3 | 29.5 | 15.3 | 46d | Passes, 3 of 4 starts |
| | Envelope only, SMA20 −5% | 36.5 | +7.8 | 29.1 | 20.7 | 27d | Fails on drawdown |
| | Envelope only, SMA50 −5% | 33.2 | +4.4 | 33.5 | 17.2 | 33d | Fails on drawdown |
| | Score + envelope, SMA50 −3% or −5% | 28.8–29.1 | +0.1 to +0.4 | 33.3–33.7 | 13.1–14.7 | 30–55d | Tie, with lower drawdown |
| | Any −8% band | 18.5–23.4 | −5 to −10 | | | | Fails |
| Catalog | Score ≥ 2 | 25.8 | – | 11.5 | 21.9 | 54d | – |
| | Envelope only, SMA20 −8% | 27.5 | +1.8 | 14.7 | 27.4 | 21d | Fails on drawdown |
| | All others | 13.6–27.1 | −15.4 to +1.3 | | 23.1–35.4 | | Fail |
| Big caps | Score ≥ 2 | 18.3 | – | 11.2 | 21.8 | 42d | – |
| | Envelope only, SMA50 −3% | 16.7 | −1.7 | 15.1 | 13.7 | 27d | Fails on return |
| | All others | 7.5–15.7 | −2.6 to −10.9 | | 6.2–22.4 | | Fail |

The same rules on the 10 disjoint catalog sets:

| Entry | Pass | Mean 3y vs score (range) | 1y vs score | Worst DD vs score |
|---|---|---|---|---|
| Envelope only, SMA20 −3% | 1/10, plus 2 ties | −2.3 (−7.8 … +3.8) | +0.5 | +0.8 |
| Envelope only, SMA50 −3% | 0/10, plus 1 tie | −4.1 | −0.3 | −3.0 |
| Score + envelope, SMA20 −3% | 0/10 | −4.3 | −4.1 | −1.9 |
| All others | 0–1/10 | −5.6 to −12.1 | | |

- Envelope only at SMA20 −3% is the strongest entry alternative tested. It wins clearly on the watchlist
  and stays within about 2 points a year on the 10 sets. It still passes outside the watchlist only once.
- Combining the envelope with score ≥ 2 drops signals and leaves cash idle, which loses like every other
  filter.
- Wider bands cut drawdown and stuck ladders, but cost much of the return. On big caps, drawdown falls to
  6–14% against 21.8%, at roughly half the return.
- Score ≥ 2 stays the entry.

### Volatility filter: 90-day HV between 20% and 50%

At each entry signal, the instrument's 90-day historical volatility must be between 20% and 50%. HV is the
standard deviation of daily log returns, annualized with √252. It is checked on the signal day, so it uses
no future data. The test runs on the catalog at €40k, and limited variants use 50 seeds with median
returns.

| Variant | HV filter | 3y yearly return (4 starts) | Mean | 1y | Worst DD | Hold | Stuck per run | Filter beats none |
|---|---|---|---|---|---|---|---|---|
| Favorite, no limit | – | 28.7 / 24.3 / 26.0 / 24.0 | 25.8 | 11.5 | 21.9 | 54d | 4.0 | |
| | 20–50% | 29.3 / 18.7 / 28.8 / 27.4 | 26.0 | 8.2 | 22.8 | 49d | 4.4 | 3 of 4 · 0 of 1 |
| Favorite, max 10 | – | 20.4 / 21.7 / 18.2 / 18.3 | 19.6 | 13.1 | 38.0 | 63d | 2.7 | |
| | 20–50% | 18.9 / 18.8 / 18.2 / 18.8 | 18.7 | 2.8 | 37.6 | 49d | 4.7 | 92/200 · 5/50 |
| Half rungs, no limit | – | 27.6 / 17.3 / 22.2 / 23.0 | 22.5 | 17.6 | 22.9 | 60d | 7.8 | |
| | 20–50% | 21.4 / 18.0 / 22.9 / 24.6 | 21.7 | 12.9 | 25.9 | 53d | 9.6 | 3 of 4 · 0 of 1 |
| Half rungs, max 20 | – | 19.6 / 20.1 / 19.7 / 18.9 | 19.6 | 17.7 | 26.5 | 63d | 5.1 | |
| | 20–50% | 18.9 / 18.7 / 16.9 / 20.1 | 18.6 | 16.0 | 28.8 | 46d | 9.2 | 90/200 · 23/50 |

- The filter does not keep out the instruments that get stuck. NOV.DE and NESTE.HE were inside the band
  when they were bought. Their volatility rose only while they fell.
- The filter is flat to −1 point a year over 3 years, worse in the last year, and leaves more ladders stuck
  in 3 of 4 variants. Holds get shorter, because quiet instruments that are slow to reach TP are dropped.
- Volatility before entry does not predict a stuck ladder. Only a fall that keeps going after entry does.

### Why the catalog's last year is weaker

The favorite with no limit returns 11.5% in the last year on the catalog, against 22.2% on the watchlist
plus big caps.

| | Watchlist + big caps | Catalog |
|---|---|---|
| Realized profit | €12.0k | €7.7k |
| Open losses at the end | −€3.1k | −€3.1k |
| Ladders closed | 42 | 27 |
| Ladders opened on day 1 | 6, all closed | 12, of which 3 never closed |
| Days of cash tied in day-1 ladders | 370 | 1,790 |
| Entry signals skipped for lack of cash | 2,854 | 6,617 |

- The gap is entirely realized profit. Open losses at the end are the same.
- On the start date, 12 catalog instruments score ≥ 2. At 8% each, they fill the account at once.
- CBUK.DE, H4ZP.DE and LDAX.DE never close, and they hold about a quarter of the cash for the whole year.
  The rest of the cash cycles through fewer trades.
- The 1-year test has a single start date and funds same-day signals in symbol order, so this is mostly
  start-date luck. At max 10 with random funding order, the catalog's median 1-year return is 13.1%.

### A stuck ladder: CBUK.DE in the last year

CBUK.DE is the iShares MSCI China Tech ETF. It is one of the catalog's day-1 ladders that never closes. Its
data is clean: no gap longer than Christmas, and no daily move over 12% since 2022.

| Date | Event |
|---|---|
| 2025-12-03 | Score jumps from 0 to 5. R1 is bought at 4.514, 14% below the 3-month high. |
| 2026-01-12 | Peak 4.842, 1.5% short of the TP at 4.915 (8% net). |
| Aug–Dec 2026 | Escalation raises net TP 1% a month, to 13% (5.166). The price falls to 3.57. |
| 2026-11-19 → 26 | R2's trigger (3.449) is hit on 6 days. R2 is blocked each time: it needs €5,200 against €1,773 cash, with 13 ladders open. |

- Escalation helps a rising ladder hold past TP. It pushes a falling ladder's exit further away: by
  December the price needs +45% to reach TP.
- On its own, the ladder would have bought R2 on 2026-11-19. In a full account the cash is in other
  ladders, so deep rungs are often skipped when they trigger.
- With half rungs the path is the same, and R2 is blocked again: it needs €2,600 against €853 cash, with 22
  ladders open. The loss halves to −€345. The account returns 17.6% against 11.5% because its cash cycles
  through 73 closed ladders against 27, not because of CBUK.DE itself.

Any R1 net TP of about 6% or less would have caught the January peak. Lower TPs on the whole strategy:

| Universe | Net TP | 3y yearly return (4 starts) | Mean | 1y | Worst DD | Hold | Closed | Stuck |
|---|---|---|---|---|---|---|---|---|
| Watchlist | 8/5/3 | 28.4 / 29.7 / 29.1 / 27.7 | 28.7 | 24.2 | 16.6 | 70d | 116 | 12 |
| | 5/3/2 | 30.5 / 31.6 / 27.0 / 25.8 | 28.7 | 22.8 | 17.8 | 32d | 172 | 7 |
| | 6/4/2 | 23.9 / 28.4 / 23.3 / 24.0 | 24.9 | 18.7 | 16.3 | 48d | 124 | 8 |
| Catalog | 8/5/3 | 28.7 / 24.3 / 26.0 / 24.0 | 25.8 | 11.5 | 21.9 | 54d | 98 | 20 |
| | 5/3/2 | 20.0 / 20.3 / 17.6 / 6.6 | 16.1 | 17.5 | 24.6 | 33d | 125 | 25 |
| | 6/4/2 | 17.1 / 17.3 / 18.1 / 17.1 | 17.4 | 17.6 | 20.7 | 39d | 101 | 22 |
| Big caps | 8/5/3 | 18.5 / 18.6 / 18.1 / 18.2 | 18.3 | 11.2 | 21.8 | 42d | 70 | 4 |
| | 5/3/2 | 17.5 / 17.5 / 17.2 / 17.5 | 17.4 | 9.0 | 15.6 | 19d | 102 | 0 |
| | 6/4/2 | 16.4 / 16.5 / 16.2 / 16.9 | 16.5 | 9.5 | 21.9 | 30d | 75 | 8 |

On the 10 catalog sets, 5/3/2 passes in 0 of 10 at −1.2 points a year, and 6/4/2 in 0 of 10 at −1.0.

- With 5/3/2, CBUK.DE closes in January and again in May. With 6/4/2 it closes in January, then re-enters
  in May and gets stuck again.
- A lower TP closes more, smaller wins. It ties on the watchlist and loses 9.6 points a year on the
  catalog, where the stuck ladders remain.
- On big caps, 5/3/2 is the steadiest: worst drawdown 15.6% with no stuck ladders, for about 1 point a year
  less.
- Net TP stays 8/5/3. A lower TP fixes a near miss but not a ladder that keeps falling.

### Half rungs with net TP 5/3/2

Half rungs (4/6.5/10.5%) at net TP 5/3/2 against the favorite and half rungs at 8/5/3. All start with
€40k, no limit.

| Universe | Variant | 3y yearly return (4 starts) | Mean | 1y | Worst DD | Hold | Closed | Stuck | Worst ladder (% of account) |
|---|---|---|---|---|---|---|---|---|---|
| Watchlist | Favorite 8/5/3 | 28.4 / 29.7 / 29.1 / 27.7 | 28.7 | 24.2 | 16.6 | 70d | 116 | 12 | 3.7 |
| | Half 8/5/3 | 26.9 / 23.8 / 26.9 / 25.6 | 25.8 | 24.9 | 17.9 | 78d | 207 | 24 | 2.5 |
| | Half 5/3/2 | 28.7 / 26.0 / 23.9 / 22.9 | 25.4 | 29.0 | 18.7 | 41d | 285 | 25 | 3.6 |
| Catalog | Favorite 8/5/3 | 28.7 / 24.3 / 26.0 / 24.0 | 25.8 | 11.5 | 21.9 | 54d | 98 | 20 | 11.5 |
| | Half 8/5/3 | 27.6 / 17.3 / 22.2 / 23.0 | 22.5 | 17.6 | 22.9 | 59d | 173 | 39 | 14.0 |
| | Half 5/3/2 | 15.1 / 22.1 / 18.8 / 18.2 | 18.5 | 18.2 | 23.1 | 32d | 239 | 29 | 15.8 |
| Big caps | Favorite 8/5/3 | 18.5 / 18.6 / 18.1 / 18.2 | 18.3 | 11.2 | 21.8 | 42d | 70 | 4 | 12.4 |
| | Half 8/5/3 | 10.2 / 10.2 / 10.0 / 10.2 | 10.1 | 5.5 | 9.8 | 38d | 75 | 0 | 5.4 |
| | Half 5/3/2 | 9.3 / 9.3 / 9.2 / 9.4 | 9.3 | 4.5 | 5.9 | 18d | 106 | 0 | 2.5 |

On the 10 catalog sets:

| Comparison | Pass | Mean 3y (range) | 1y | Worst DD | Stuck |
|---|---|---|---|---|---|
| Half 8/5/3 vs favorite | 0/10 | −6.7 (−11.6 … −1.9) | −5.7 | −8.4 | −4.4 |
| Half 5/3/2 vs favorite | 0/10 | −7.5 (−12.4 … −2.5) | −6.7 | −8.9 | −4.4 |
| Half 5/3/2 vs half 8/5/3 | 0/10 | −0.9 (−1.5 … −0.5) | −1.0 | −0.5 | 0.0 |

- Lowering half rungs' TP to 5/3/2 costs about 1 point a year, and never wins on the 10 sets.
- On the watchlist it has the best last year of any no-limit variant: 29.0%, with the shortest hold. That
  comes from a single start date.
- On big caps it is the lowest-risk setup tested: worst drawdown 5.9%, worst ladder 2.5% of the account,
  and an 18-day hold. It earns half the favorite's return.
- Half rungs at either TP trade about 7 points a year of return for about 8.5 points less drawdown on
  10-instrument universes.

Half 5/3/2 at max 20 open ladders, with 50 random seeds and median returns. Big caps and the 10 sets are
left out, because a cap of 20 never binds with 10 or fewer instruments.

| Universe | Variant | 3y yearly return (4 starts) | Mean | p10–p90 | 1y | Worst DD | Hold | Stuck per run | Worst ladder (% of account) |
|---|---|---|---|---|---|---|---|---|---|
| Watchlist | Favorite 8/5/3 | 28.4 / 29.7 / 29.1 / 27.7 | 28.7 | – | 24.2 | 16.6 | 74d | 2.4 | 3.7 |
| | Half 5/3/2, no limit | 28.7 / 26.0 / 23.9 / 22.9 | 25.4 | – | 29.0 | 18.7 | 41d | 5.0 | 3.6 |
| | Half 5/3/2, max 20 | 25.8 / 25.6 / 25.4 / 23.7 | 25.1 | 22.9–27.3 | 26.1 | 20.2 | 35d | 1.3 | 6.4 |
| | Half 8/5/3, max 20 | 25.1 / 25.0 / 25.5 / 22.8 | 24.6 | 22.4–26.9 | 25.7 | 18.3 | 69d | 0.8 | 6.3 |
| Catalog | Favorite 8/5/3 | 28.7 / 24.3 / 26.0 / 24.0 | 25.8 | – | 11.5 | 21.9 | 54d | 4.0 | 11.5 |
| | Half 5/3/2, no limit | 15.1 / 22.1 / 18.8 / 18.2 | 18.5 | – | 18.2 | 23.1 | 33d | 5.8 | 15.8 |
| | Half 5/3/2, max 20 | 17.4 / 14.3 / 16.0 / 14.4 | 15.5 | 9.5–21.4 | 15.3 | 28.2 | 32d | 6.0 | 18.1 |
| | Half 8/5/3, max 20 | 19.6 / 20.1 / 19.7 / 18.9 | 19.6 | 13.5–24.9 | 17.7 | 26.5 | 63d | 5.1 | 16.8 |

Half 5/3/2 at max 20 against the favorite and against half 5/3/2 with no limit, on the same seeds:

| Universe | Beats favorite (3y · 1y) | Beats no limit (3y · 1y) |
|---|---|---|
| Watchlist | 1/200 · 48/50 | 93/200 · 2/50 |
| Catalog | 2/200 · 35/50 | 53/200 · 12/50 |

- On the watchlist the cap is close to neutral over 3 years. It cuts stuck ladders from 5.0 to 1.3 per run
  and gives the shortest hold, at 35 days. It costs 3 points in the last year.
- On the catalog the cap costs 3 points a year and raises worst drawdown to 28.2%. Half 8/5/3 at max 20
  does 4 points better there.
- Against the favorite, half 5/3/2 at max 20 wins most last-year runs, but almost never a 3-year run.

### Frankfurt ETF lists

Two universes taken from the Deutsche Börse ETF list (live.deutsche-boerse.com, 2026-12-04), outside the
catalog. Xetra D1 bars (`SYM.DE`) were fetched from Yahoo with `fetch_bars` into a separate database. Same
setup as above: €40k, end 2026-12-03, the four 3-year start dates, 1y from 2025-12-03, and 50 seeds for
the capped runs.

- **Top 100 by 3-month performance.** This list is mostly defensive sectors: cybersecurity, consumer
  staples, health care, utilities and India. It includes three inverse ETFs (DBPK, DXS3, VOON), and some
  funds have very short histories (IBOT has 9 bars, BGX 21).
- **Top 50 by 1-year performance, one share class per fund.** Acc/Dist and 1C/1D twins were dropped.
  Funds from different issuers on the same index were kept, so this list holds three Korea, three Taiwan
  and several energy ETFs.

| Universe | Variant | 3y yearly return (4 starts) | Mean | p10–p90 | 1y | Worst DD | Hold | Closed |
|---|---|---|---|---|---|---|---|---|
| Top 100 by 3m | Favorite 8/5/3 | 6.4 / 6.4 / 3.7 / 4.1 | 5.1 | – | 21.8 | 14.0 | 127d | 24 |
| | Half 5/3/2, no limit | 7.7 / 7.7 / 11.6 / 8.0 | 8.8 | – | 19.3 | 11.4 | 59d | 77 |
| | Half 5/3/2, max 20 | 9.2 / 9.3 / 9.3 / 9.5 | 9.3 | 7.5–10.4 | 18.8 | 11.7 | 61d | 75 |
| Top 50 by 1y | Favorite 8/5/3 | 22.6 / 21.4 / 22.6 / 17.9 | 21.1 | – | 34.5 | 24.3 | 84d | 93 |
| | Half 5/3/2, no limit | 21.1 / 21.1 / 21.5 / 20.9 | 21.2 | – | 31.0 | 23.0 | 35d | 248 |
| | Half 5/3/2, max 20 | 20.4 / 20.9 / 21.0 / 20.1 | 20.6 | 19.6–21.5 | 31.5 | 21.2 | 36d | 232 |

| Universe | Beats favorite (3y · 1y) | Beats no limit (3y · 1y) |
|---|---|---|
| Top 100 by 3m | 200/200 · 0/50 | 124/200 · 10/50 |
| Top 50 by 1y | 58/200 · 0/50 | 38/200 · 29/50 |

- On the 3-month list, equity stays flat from March 2024 to September 2026 and gains about 15% in the
  last quarter, which is the rally that put these funds on the list. The account is fully deployed (98.5%
  at peak), with thousands of entries blocked. Defensive, low-volatility ETFs rarely reach the −23.6%
  trigger, so nearly every ladder closes at R1, and they also take long to reach TP. The two inverse
  S&P 500 ETFs were the worst instruments.
- On the 1-year list, the strategy earns about the same as the watchlist and no ladder ends below −30%.
  The cap binds there: it costs about half a point a year and lowers the worst drawdown by about 2
  points. Most of the profit comes from the Korea and cybersecurity ETFs.
- Both lists were picked by their recent return, so the 1y figures are inflated by the selection. The
  3y figures are less affected, but still not out of sample.
- Ranking ETFs by trailing return does not make a good universe on its own. The 3-month list, which is
  dominated by low-volatility sectors, earns a third of the 1-year list's return.

### TP escalation off, top 50 by 1y

The escalation sets a minimum net TP of 1% for each started 30-day period, counted from R1. The ladder
sells at the higher of that minimum and the configured TP, so the target only ever rises. Here the
minimum is set to 0 (`escalationStepPct: 0`), on the same universe, seeds and dates as above.

| Variant | 3y mean, on → off | 3y starts, off | 1y | Worst DD | Hold | Closed |
|---|---|---|---|---|---|---|
| Half 5/3/2, max 20 | 20.6 → 17.4 | 17.5 / 17.5 / 17.9 / 16.9 (p10–p90 16.6–18.4) | 31.5 → 31.0 | 21.2 → 21.0 | 36d → 35d | 232 → 251 |
| Half 5/3/2, no limit | 21.2 → 18.2 | 18.3 / 18.4 / 18.7 / 17.5 | 31.0 → 30.5 | 23.0 → 23.0 | 35d → 35d | 248 → 278 |
| Favorite 8/5/3 | 21.1 → 19.9 | 20.9 / 19.7 / 21.3 / 17.8 | 34.5 → 34.5 | 24.3 → 22.5 | 84d → 84d | 93 → 101 |

- Turning escalation off costs half 5/3/2 about 3 points a year and the favorite about 1. Without it,
  half 5/3/2 at max 20 beats the favorite in 1 of 200 3-year runs, against 58 with it.
- Low TPs lose the most. Escalation raises R3's 2% from day 61 and R2's 3% from day 91, but R1's 5% only
  from day 151 (8% from day 211). On a list picked for momentum, the ladders that last that long usually
  keep rising, so the raised target sells them higher.
- It does not shorten the hold or reduce stuck ladders. It closes more ladders for less each.
- Keep the escalation.

### Large accumulating ETFs: 141 by fund size

This is a Deutsche Börse ETF search: traded in EUR, listed by 2021-12-31, assets under management of €2bn
or more, accumulating, 141 funds. Unlike the two lists above, it is not ranked by past return. It holds
about 21 bond and money-market ETFs, and many equity funds that track the same index (about a dozen each
for the S&P 500 and for MSCI World/ACWI). Same setup as above, with escalation on. Yahoo has short
histories for VUAA, LYP6, LBNK, AMEI and XZE5. Splits were back-adjusted for P500 and LYBK.

| Universe | Variant | 3y yearly return (4 starts) | Mean | p10–p90 | 1y | Worst DD | Hold | Closed |
|---|---|---|---|---|---|---|---|---|
| All 141 | Favorite 8/5/3 | 15.7 / 16.8 / 17.1 / 15.1 | 16.2 | – | 10.7 | 19.0 | 92d | 62 |
| | Half 5/3/2, no limit | 15.0 / 14.9 / 14.9 / 14.2 | 14.7 | – | 16.3 | 18.0 | 65d | 166 |
| | Half 5/3/2, max 20 | 11.5 / 11.4 / 11.6 / 11.3 | 11.4 | 10.5–12.2 | 13.0 | 16.4 | 65d | 117 |
| 120 without bonds | Favorite 8/5/3 | 18.4 / 19.3 / 19.1 / 17.2 | 18.5 | – | 13.8 | 22.3 | 93d | 73 |
| | Half 5/3/2, no limit | 17.8 / 17.7 / 18.3 / 16.7 | 17.6 | – | 18.7 | 20.8 | 68d | 204 |
| | Half 5/3/2, max 20 | 15.2 / 15.1 / 15.3 / 14.3 | 15.0 | 14.2–15.6 | 16.2 | 19.5 | 63d | 163 |

Half 5/3/2 at max 20 against the favorite and against no limit, on the same seeds:

| Universe | Beats favorite (3y · 1y) | Beats no limit (3y · 1y) |
|---|---|---|
| All 141 | 0/200 · 50/50 | 0/200 · 0/50 |
| 120 without bonds | 0/200 · 50/50 | 0/200 · 0/50 |

- The cap loses every run on both universes, costing 3.3 points a year with bonds and 2.6 without.
- Bond and money-market ETFs rarely fall to R2 and are slow to reach even a 5% TP, so they hold slots for
  months. In one run (2023-12-01, seed 1) they were 7 of the 20 ladders still open at the end. Dropping
  them adds about 3.6 points a year to the capped strategy.
- Without bonds the cap still binds, because funds on the same index signal on the same days and compete
  for the same slots.
- Half 5/3/2 wins every last-year run against the favorite, as on the watchlist, and has a lower worst
  drawdown. It loses every 3-year run.
- No ladder ends below −30% in any variant.

### Top 100 European stocks by Xetra turnover

This is the first page of a Deutsche Börse equity search: region Europe, sorted by turnover. It is
mostly DAX and MDAX names plus large foreign stocks (ASML, Airbus, Stellantis, Novo Nordisk, BP and
others). Same setup as above, with escalation on. Yahoo has short histories for ZEG, YDX, TKMS, 1INN and
R3NK.

| Variant | 3y yearly return (4 starts) | Mean | p10–p90 | 1y | Worst DD | Hold | Stuck per run | Worst ladder (% of account) |
|---|---|---|---|---|---|---|---|---|
| Favorite 8/5/3 | −0.9 / −3.8 / 1.9 / 2.1 | −0.2 | – | −5.6 | 34.4 | 50d | 2.3 | 62.8 |
| Half 5/3/2, no limit | 2.6 / 2.0 / 2.0 / −4.3 | 0.6 | – | 8.0 | 30.6 | 25d | 4.3 | 31.9 |
| Half 5/3/2, max 20 | 7.1 / 6.3 / 5.0 / 0.5 | 4.7 | −1.5–10.3 | −6.1 | 34.8 | 24d | 3.3 | 33.3 |

Half 5/3/2 at max 20 beats the favorite in 158 of 200 3-year runs and 23 of 50 last-year runs. It beats no
limit in 169 of 200 3-year runs and 3 of 50 last-year runs.

- The strategy does not work on single stocks. Most ladders close fast, but with no stop-loss a stock that
  keeps falling takes all three rungs and never recovers. In one run (2023-12-01, seed 1) Stellantis
  (8TI.DE, about €27 to €3.2 in the window) lost €6.9k on its own, at −73%. Volkswagen (both share
  classes), Mercedes and Hamborner each lost €1.4–2k.
- 2–4 ladders per run end below −30%, against none on the ETF lists. A fully escalated favorite ladder
  reached 63% of the shrunken account.
- The cap helps on stocks, unlike on ETFs, because it limits how many falling names are averaged into at
  once. It costs the recovery year: −6.1% against +8.0% with no limit.
- The edge depends on instruments that recover from drawdowns. Broad ETFs do, and single stocks often
  do not. A broad stock universe needs a stop-loss or a trend filter. The watchlist's 16 hand-picked stocks
  are a different case and are not tested here.

### Global large caps: P/E ≥ 18, market cap ≥ €100bn

This is the top 100 of a Deutsche Börse equity search: all regions, P/E of at least 18, market cap of at
least €100bn, sorted by 1-year performance (203 results). Most of them are US stocks, plus Japan, Europe,
Canada, Australia, Singapore and Hong Kong.

Frankfurt quotes for foreign stocks are mostly stale, with 80–100% of D1 bars showing no trade. So each
ISIN was mapped to its home listing on Yahoo instead. ADRs were mapped to their home shares or, where
that company was already on the list, collapsed into it. TSMC, Arm, JOYY and Coca-Cola FEMSA keep their
US listing. That leaves 92 instruments, with Roche counted twice for its two share classes. Prices are in
each listing's currency with no FX conversion. Only Arm has a short history (listed September 2023). Same
setup as above, with escalation on.

| Variant | 3y yearly return (4 starts) | Mean | p10–p90 | 1y | Worst DD | Hold | Closed | Stuck per run |
|---|---|---|---|---|---|---|---|---|
| Favorite 8/5/3 | 25.3 / 28.8 / 28.0 / 26.9 | 27.2 | – | 42.7 | 19.8 | 30d | 103 | 0.0 |
| Half 5/3/2, no limit | 31.5 / 28.9 / 30.0 / 26.6 | 29.2 | – | 52.3 | 16.1 | 18d | 343 | 0.0 |
| Half 5/3/2, max 20 | 28.3 / 27.9 / 27.1 / 26.6 | 27.5 | 24.5–30.6 | 41.3 | 20.4 | 21d | 292 | 0.0 |

Half 5/3/2 at max 20 beats the favorite in 106 of 200 3-year runs and 22 of 50 last-year runs. It beats no
limit in 57 of 200 3-year runs and 1 of 50 last-year runs.

- This is the best 3-year result of any universe tested, and no ladder ends below −30%. In one run
  (2023-12-01, seed 1) the worst instrument lost €130 (BOC Hong Kong). The best were Regeneron (+€2.7k),
  BHP, Cintas, AMD and Eli Lilly.
- Large, profitable companies recover from drawdowns the way broad ETFs do. The European turnover list
  fails because a few names never recover. The difference between the two lists is quality, not asset type.
- The cap costs about 1.7 points a year and 11 points of last-year return, and it raises the worst
  drawdown. Signals are frequent and short-lived (median hold 18–21 days), so idle slots matter more than
  concentration.
- Escalation keeps old ladders open past their original TP. Union Pacific ends +21% and Linde +11% unsold,
  because their minimum net TP has outgrown the recovery. Escalation has no upper bound.
- The list is ranked by 1-year return, so the 1y figures are inflated by the selection.

Rung depth and open ladders at the end, medians over the same runs (200 for max 20, 4 otherwise). "Skipped
rung buys" counts R2/R3 buys that the cash pool could not cover. "Open losses" sums the unrealized loss of
the ladders under water. It is already included in end equity.

| Variant | Closed R1 / R2 / R3 | Avg net per close R1 / R2 / R3 | Skipped rung buys | Open at end (in loss) | Invested in open | Open losses | Net unrealized | Worst run's open losses |
|---|---|---|---|---|---|---|---|---|
| Favorite 8/5/3 | 66 / 20 / 17 | €365 / €690 / €247 | 570 | 11.5 (6.5) | €76.3k | −€3.0k | +€0.7k | −€7.4k |
| Half 5/3/2, no limit | 253 / 32 / 60 | €129 / €260 / €116 | 294 | 20.5 (12) | €88.5k | −€5.6k | −€3.6k | −€7.0k |
| Half 5/3/2, max 20 | 253 / 25 / 15 | €125 / €325 / €181 | 76 | 20 (11) | €69.4k | −€2.0k | −€0.4k | −€7.0k |

- With the cap, 14% of closes reach R2 or R3, against 27% with no limit. Fewer ladders are open at once,
  so fewer of them fall far enough for R3, and the cash pool covers more rung buys.
- R3 closes earn less than R2 closes. R3's 2% TP usually fills soon after the R3 buy, before escalation
  raises it. R2 ladders last longer and are raised to 4–5%.
- Open ladders at the end are shallow. The worst single one in any run is −€2.3k to −€2.9k, and none is below
  −30%. Most are recent R1 buys within −10%.
- The open losses come mostly from the chip stocks that fell at the end of the window (Applied
  Materials, Tokyo Electron, Advantest, ASML). Without the cap more of them are open at once, which almost
  triples the open losses.

### Bollinger Band entry instead of score ≥ 2

R1 enters on a Bollinger Band rule instead of the screener score. R2/R3, TP, escalation and the
cap are unchanged: half 5/3/2, max 20, €40k, 50 seeds. The bands are an N-day SMA ± 2 standard
deviations of the same N closes. The slope is the SMA against its value 7 bars earlier, read strictly
(flat means no signal). A crossover is a close at or below the line on the previous bar and above it on
this one. R1 is bought at that close, and the score is not used.
- reversal: SMA falling, close crosses above the SMA.
- breakout: SMA rising, close crosses above the upper band.
- pullback: SMA rising, close crosses above the SMA.
- rev+brk and rev+pull combine two legs.

The win bar was set before the runs. A variant replaces `score ≥ 2` only if it beats the baseline's 3y
mean in at least 4 of 5 universes, wins at least 120 of 200 paired 3y runs on both the watchlist and the
catalog, and has a worst drawdown no more than 3 points above the baseline's in any universe.

3y mean yearly return, MA50 → MA20:

| Variant | Watchlist | Catalog | ETF141 | Large caps | EU turnover |
|---|---|---|---|---|---|
| `score ≥ 2` | 25.1 | 15.3 | 11.4 | 27.5 | 4.7 |
| reversal | 16.1 → 19.0 | 14.6 → 14.7 | 5.3 → 6.6 | 25.1 → 27.5 | 2.3 → 8.2 |
| breakout | 18.4 → 18.7 | 17.1 → 18.5 | 9.1 → 8.8 | 24.4 → 24.6 | 7.8 → 4.0 |
| pullback | 14.2 → 17.2 | 15.9 → 17.3 | 6.5 → 7.9 | 24.7 → 25.0 | 3.4 → 10.0 |
| rev+brk | 19.4 → 19.2 | 16.5 → 16.2 | 8.5 → 8.3 | 24.7 → 25.3 | 7.5 → 6.9 |
| rev+pull | 16.3 → 17.8 | 19.2 → 16.5 | 5.4 → 7.2 | 25.6 → 25.8 | 6.9 → 8.1 |

Paired 3y wins against `score ≥ 2` at MA20, out of 200 (MA50 in brackets):

| Variant | Watchlist | Catalog | ETF141 | Large caps | EU turnover |
|---|---|---|---|---|---|
| reversal | 0 (0) | 92 (110) | 0 (0) | 100 (36) | 149 (66) |
| breakout | 0 (0) | 144 (124) | 9 (7) | 31 (23) | 96 (141) |
| pullback | 0 (0) | 125 (112) | 0 (0) | 35 (21) | 158 (75) |
| rev+brk | 0 (0) | 113 (117) | 3 (1) | 40 (28) | 120 (133) |
| rev+pull | 0 (0) | 111 (150) | 0 (0) | 59 (55) | 142 (125) |

- No variant passes at either length. All fail the 3y-mean and paired-win criteria, and all pass the
  drawdown criterion (at most 2.6 points worse).
- The Bollinger rules fire much less often: 3–5 signals per instrument a year per leg at MA50, 6–9 at
  MA20, and up to 15 for a combination. The score fires 22–51. Fewer entries leave cash idle, and on the
  watchlist and ETF141, where frequent score entries compound in smooth uptrends, that costs 3–11 points.
  Every variant loses all 200 watchlist runs.
- MA20 helps reversal and pullback the most, but does not close the gap. The Bollinger rules win where
  signals are plentiful or the universe is weak: breakout on the catalog (18.5%, 144/200), pullback and
  reversal on EU turnover (10.0% and 8.2%, with fewer stuck ladders), and reversal on large caps (level
  over 3y, 44.0% against 41.3% in the last year).
- On Dell (12DA.DE) alone, rev+brk earns €2,158 at MA50, €2,285 at MA35 and €3,914 at MA20, against
  €3,546 for `score ≥ 2`. The MA20 lead rests on one earnings-gap fill (2026-05-28, +26% open, €562), and
  the universes do not confirm it.

#### 4h bars, Dell, last year

The same rev+brk rule at MA20, run on 4h bars of 12DA.DE from 2025-12-03 to 2026-12-03. The bars are built
from Yahoo 1h data, which only goes back 730 days, as two Xetra sessions a day: 09:00–13:00 and
13:00–17:30 Berlin time. The shared-cash harness keys bars by calendar day, so this run uses a
single-instrument simulator with the same rules and `computeLadders`. On D1 it reproduces the harness
exactly (13 closes, €1,614). Escalation still counts calendar days.

| Setup | Signals | Closed (R1/R2/R3) | Realized | Max DD |
|---|---|---|---|---|
| 4h, BB MA20 rev+brk | 32 | 13 (12/0/1) | €1,174 | 4.3% |
| D1, BB MA20 rev+brk | 18 | 13 (13/0/0) | €1,614 | 0.7% |
| D1, `score ≥ 2` | – | 14 (13/0/1) | €1,362 | 3.5% |

- 4h doubles the signals but not the trades, because most signals arrive while a ladder is open. MA20 on
  4h bars covers about 10 trading days, so it reacts to intraday swings.
- The whole gap is one trade. D1 was in the 2026-05-28 ladder before the +26% earnings gap (€532), while
  4h re-entered only after it. Without that fill, D1 earns €1,082.
- 4h averaged into the November fall to R3 (€172), which accounts for its larger drawdown.
- On one stock and one year, 4h adds noise without edge. It was not run on the universes.

### Bull → bear candle entry

R1 is bought at the close of a bearish D1 bar (close < open) that follows a bullish one (close > open). If
either bar is a doji, there is no signal. A doji is a bar whose body is at most 10% of its high–low range.
The screener score is not used. Everything else is as in the Bollinger section: half 5/3/2, max 20,
escalation 1%, €40k, 50 seeds, and the same win bar.

On Dell (12DA.DE) alone it was the best entry tested. Over 3 years it closed 35 ladders for €4,957, with
one R3 ladder open at −€198 and a 6.5% drawdown. That compares with €3,546 for `score ≥ 2` and €3,914 for
BB MA20 rev+brk. In the last year it made €1,994, against €1,362 and €1,614.

| Universe | `score ≥ 2`: 3y mean · 1y · worst DD | Bull → bear: 3y mean · 1y · worst DD | Hold | Closed | Wins vs score (3y · 1y) |
|---|---|---|---|---|---|
| Watchlist | 25.1 · 26.1 · 20.2 | 18.3 · 17.7 · 20.3 | 35d → 50d | 270 → 196 | 0/200 · 0/50 |
| Catalog | 15.3 · 15.2 · 28.2 | 16.1 · 11.0 · 29.1 | 32d → 42.5d | 207 → 181 | 113/200 · 16/50 |
| ETF141 | 11.4 · 13.0 · 16.4 | 6.4 · 10.4 · 11.7 | 65d → 71d | 117 → 57 | 0/200 · 1/50 |
| Large caps | 27.5 · 41.3 · 20.4 | 25.0 · 36.1 · 20.4 | 21d → 24.5d | 292 → 268.5 | 48/200 · 15/50 |
| EU turnover | 4.7 · −6.1 · 34.8 | 5.4 · −1.2 · 38.4 | 24d → 24d | 110 → 111 | 103/200 · 35/50 |

- It fails all three criteria. It beats the baseline's 3y mean in 2 of 5 universes (catalog +0.8, EU
  turnover +0.7). It wins 0/200 on the watchlist and 113/200 on the catalog. Its worst DD on EU turnover is
  3.6 points above the baseline.
- The pattern fires about 52 times per instrument a year, so it does not pick dips. With 20 slots, whoever
  had a red day gets funded. The score needs a MACD trough, an FVG or an OB, and room to its target, so its
  R1s sit lower and reach TP sooner. The candle entry's ladders hold longer and fewer close, which roughly
  halves the ETF141 return.
- Dell did not test the entry's selectivity. A single instrument never competes for slots, and in a strong
  uptrend any red day is a good buy.
- Single-instrument wins do not predict universe results here. Every entry that beat `score ≥ 2` on Dell
  (BB MA20, bull → bear) lost on the watchlist.

#### Five blue chips, one at a time

Apple, Johnson & Johnson, Coca-Cola, Procter & Gamble and Visa were each run alone on their US listings,
with half 5/3/2, escalation 1% and €40k. The table shows realized net profit, with the ladders closed in
brackets.

| Window | Stock (price change) | `score ≥ 2` | BB MA50 rev+brk | BB MA20 rev+brk | Bull → bear |
|---|---|---|---|---|---|
| 3y | AAPL (+81%) | €1,373 (14) | €950 (8) | €1,317 (13) | €1,367 (13) |
| | JNJ (+67%) | €761 (6) | €611 (4) | €692 (5) | €871 (7) |
| | KO (+62%) | €530 (3) | €643 (4) | €743 (8) | €876 (7) |
| | PG (+15%) | €405 (5) | €325 (4) | €240 (3) | €240 (3) |
| | V (+68%) | €644 (5) | €692 (6) | €741 (6) | €545 (6), +€307 open |
| | Total | €3,713 | €3,221 | €3,733 | €3,899 |
| 1y | AAPL (+22%) | €340 | €321 | €402 | €420 |
| | JNJ (+29%) | €406 | €240 | €321 | €482 |
| | KO (+34%) | €493 | €321 | €403 | €441 |
| | PG (+19%) | €305 | €80 | €356 | €160 |
| | V (+31%) | €423 | €305 | €321 | €401 |
| | Total | €1,967 | €1,267 | €1,803 | €1,904 |

- Only Apple reaches R2, once per entry, and nothing reaches R3. Every entry collects €80 R1 closes, so the
  total depends on how often it fires and how soon it re-enters after a sale.
- The 3y totals fall within about 20% of each other, and the best entry changes from stock to stock.
  BB MA50 is lowest in both windows because it fires least.
- Drawdowns are 0.2–2.1%. One €1.6k ladder cannot move a €40k account, so these runs say nothing about risk
  or about competition for slots, which is what decides the universe results.

### TP escalation halved: 0.5% per 30 days

The escalation step is cut from 1% to 0.5% of net TP per started 30-day period (`escalationStepPct: 0.5`).
A 5% R1 target now starts rising after 300 days instead of 150. Both runs use half 5/3/2 at max 20, €40k
and 50 seeds, with two entries:
- `score ≥ 2`
- BB rev+brk at MA50, from the section above.

The trigger was a stuck ladder. On SXR8.DE alone, a BB breakout bought 2024-11-22 at 606.76 peaked near 624
against a 640.47 limit, fell to 465.00 (0.3% above the R2 trigger) and recovered. By then 1% a month had
lifted its limit to 775.30, or 25% net after 739 days, against a high of 755.30. It was still open at the
end, +22% unrealized. At 0.5% it sells on 2026-05-06 at 667.44 for €145.

| Universe | Entry | 3y mean, 1% → 0.5% | 1y | Worst DD | Closed | 0.5% wins (3y · 1y) |
|---|---|---|---|---|---|---|
| Watchlist | score ≥ 2 | 25.1 → 24.2 | 26.1 → 25.8 | 20.2 → 20.1 | 270 → 294 | 56/200 · 21/50 |
| | BB rev+brk | 19.4 → 19.1 | 22.1 → 21.7 | 20.5 → 20.8 | 209 → 240 | 87/200 · 17/50 |
| Catalog | score ≥ 2 | 15.3 → 17.8 | 15.2 → 15.8 | 28.2 → 27.0 | 207 → 246 | 134/200 · 25/50 |
| | BB rev+brk | 16.5 → 14.9 | 17.5 → 16.6 | 27.1 → 27.7 | 195 → 222 | 62/200 · 15/50 |
| ETF141 | score ≥ 2 | 11.4 → 11.4 | 13.0 → 13.0 | 16.4 → 18.3 | 117 → 149 | 101/200 · 27/50 |
| | BB rev+brk | 8.5 → 8.4 | 10.9 → 10.7 | 11.2 → 12.9 | 83 → 105 | 99/200 · 25/50 |
| Large caps | score ≥ 2 | 27.5 → 26.9 | 41.3 → 38.8 | 20.4 → 21.6 | 292 → 337 | 85/200 · 21/50 |
| | BB rev+brk | 24.7 → 24.5 | 30.8 → 30.3 | 19.6 → 17.6 | 269 → 314 | 99/200 · 23/50 |
| EU turnover | score ≥ 2 | 4.7 → 2.3 | −6.1 → −7.0 | 34.8 → 37.7 | 110 → 126 | 52/200 · 23/50 |
| | BB rev+brk | 7.5 → 6.9 | 3.9 → 1.2 | 30.7 → 40.0 | 123 → 151 | 82/200 · 15/50 |

- A smaller step closes 10–20% more ladders for less each, so returns barely move. The watchlist loses
  0.9 points, the large caps 0.6, and ETF141 is unchanged.
- The only clear gain is the catalog with `score ≥ 2`: +2.5 points, winning 134 of 200 paired runs. It is
  the widest universe, so the cash from earlier exits funds signals that were waiting for a slot. With BB
  rev+brk the catalog loses 1.6 points.
- On weak universes, earlier exits put the cash back in before further falls. Worst drawdown rises on EU
  turnover (+2.9 and +9.3 points) and on ETF141 (+1.7 to +1.9).
- On SXR8 alone, `score ≥ 2` earns less at 0.5% (€411 against €498): a ladder that sold for €337 sells
  sooner for €80, and the extra trades do not make up for it.
- The 20 slots stay full at the end in both settings, so the change does not free capacity.
- Keep 1% for the watchlist and large caps. A smaller step pays only on a broad universe where signals
  outnumber free slots. An upper bound on the escalated TP is the other fix for stuck ladders. It is
  untested.

### Bluechip ladder tuning on Dow 30 and Euro Stoxx 50

Question: does one change to the half-rung 5/3/2 ladder improve safety on a bluechip list and also on the
global large caps? The tuning set is the Dow Jones Industrial Average and the Euro Stoxx 50 (80 instruments,
`tools/universes/dow30-eurostoxx50.csv`). The second universe is the 92 global large caps above.

- **Membership.** Constituent lists read on 2026-12-04 from
  `https://en.wikipedia.org/wiki/Dow_Jones_Industrial_Average` and
  `https://en.wikipedia.org/wiki/EURO_STOXX_50`. The DJIA list follows that page as read: it includes
  Alphabet (class A) and not Verizon. Bars exist for 80 of 80, none missing. Home listings in local
  currency, no FX. Ferrari (`RACE.MI`), Argenx (`ARGX.BR`) and Airbus (`AIR.PA`) are Dutch-registered
  without an Amsterdam listing, so their primary euro-area listing is used. The list is chosen by membership, not by past returns.
- **Survivorship.** Current members applied to 2023–2026 windows carry survivorship bias, on both lists.
- **Overlap.** The two universes share 16 symbols, so the second one is a different selection rule, not a
  later period: AAPL.US, ABI.BR, AI.PA, AMGN.US, ASML.AS, CSCO.US, CVX.US, DIS.US, HON.US, IBE.MC, JNJ.US,
  KO.US, MRK.US, PG.US, TRV.US, V.US. The 76 large caps outside it are reported in the last column.
- **Protocol.** Half rungs `pct:4/6.5/10.5@5/3/2`, triggers −23.6/−38.2, max 20 open, seeded same-day
  funding, production escalation, €40k, entry `score`, exit `tp`. Seeds 1–50 for the 3y starts 2023-12-01,
  2023-12-03, 2024-01-02, 2024-03-01 and the 1y start 2025-12-03, all ending 2026-12-03: 200 3y and 50 1y
  runs per row and universe.
- **Metrics.** Yearly return is `(end equity / capital)^(1 / years) − 1`. Worst DD is the largest max
  drawdown over the 200 runs. Stuck is the mean number of ladders open at the end at −30% or worse. p10 is
  the 21st lowest of the 200 yearly returns. Median is over the 200 3y runs, 1y over the 50 1y runs. Wins
  are (start, seed) pairs on the tuning set where the variant's yearly return is strictly above the
  baseline's.
- **Qualify.** On both universes: worst DD and stuck no higher than the baseline's, p10 no lower, compared
  unrounded. The table rounds, so a printed tie can still fail by a hair. The winner needs to qualify, beat
  the baseline's tuning median and win at least 120 of 200 pairs.
- **Port fidelity.** The committed harness at max 20 with seeds 1–50 reproduces all 250 3y and 1y yearly
  returns of the earlier large-caps `score` run, maximum absolute difference 0.

Stage 1 changes one axis at a time. Tune is the 80-name list, LC the 92 large caps. Returns in percent per
year, stuck per run. The last column repeats the three comparisons on the 76 non-overlapping large caps.

| Variant | Tune DD | Tune stuck | Tune p10 | Tune median | Tune 1y | LC DD | LC stuck | LC p10 | LC median | LC 1y | Wins /200 | Qualifies | Non-overlap |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Baseline | 24.6 | 2.220 | 6.6 | 10.2 | −3.9 | 20.4 | 0.025 | 24.5 | 27.5 | 41.3 | – | yes | yes |
| TP cap +3 | 20.7 | 1.275 | 7.7 | 11.2 | −4.5 | 22.4 | 0.020 | 23.9 | 26.9 | 41.0 | 115 | LC DD, LC p10 | DD, p10 |
| TP cap +5 | 20.7 | 1.255 | 7.7 | 12.3 | −4.1 | 22.2 | 0.020 | 24.6 | 27.1 | 41.3 | 131 | LC DD | DD, p10 |
| TP cap +8 | 21.5 | 1.165 | 8.0 | 12.4 | −3.9 | 21.0 | 0.025 | 24.5 | 26.9 | 41.3 | 140 | LC DD, LC p10 | p10 |
| Size ×0.75 | 28.8 | 2.215 | 5.3 | 10.6 | −2.8 | 23.3 | 0.060 | 23.6 | 28.1 | 45.7 | 105 | Tune DD, Tune p10, LC DD, LC stuck, LC p10 | DD, stuck, p10 |
| Size ×1.0 | 34.6 | 1.805 | 4.3 | 10.2 | −5.1 | 25.5 | 0.070 | 21.3 | 27.3 | 43.2 | 99 | Tune DD, Tune p10, LC DD, LC stuck, LC p10 | DD, stuck, p10 |
| Triggers −20/−35 | 28.5 | 2.575 | 5.4 | 9.8 | −1.9 | 19.7 | 0.010 | 24.1 | 27.4 | 41.9 | 91 | Tune DD, Tune stuck, Tune p10, LC p10 | p10 |
| Triggers −30/−50 | 20.7 | 2.525 | 6.0 | 9.2 | 1.2 | 19.6 | 0.110 | 20.1 | 22.8 | 37.2 | 83 | Tune stuck, Tune p10, LC stuck, LC p10 | stuck, p10 |
| Max open 10 | 28.7 | 0.710 | 2.1 | 7.3 | −2.0 | 18.0 | 0.000 | 12.7 | 14.8 | 19.6 | 45 | Tune DD, Tune p10, LC p10 | p10 |
| Max open 15 | 24.8 | 1.325 | 5.6 | 9.9 | −3.2 | 21.8 | 0.000 | 19.0 | 21.5 | 31.7 | 91 | Tune DD, Tune p10, LC DD, LC p10 | p10 |
| Max open 30 | 25.3 | 2.785 | 6.7 | 9.7 | −2.8 | 21.1 | 0.055 | 23.9 | 28.7 | 47.6 | 90 | Tune DD, Tune stuck, LC DD, LC stuck, LC p10 | stuck, p10 |
| Max open none | 25.3 | 2.785 | 6.7 | 9.7 | −2.8 | 21.1 | 0.055 | 23.9 | 28.7 | 47.6 | 90 | Tune DD, Tune stuck, LC DD, LC stuck, LC p10 | stuck, p10 |
| Net TP 6/4/2 | 24.1 | 1.965 | 7.7 | 10.7 | −4.3 | 19.0 | 0.025 | 24.7 | 28.1 | 42.2 | 108 | yes | p10 |
| Net TP 8/5/3 | 22.6 | 2.125 | 7.8 | 11.3 | −4.9 | 20.5 | 0.005 | 23.9 | 26.7 | 38.3 | 109 | LC DD, LC p10 | yes |
| Net TP 4/3/2 | 24.2 | 2.160 | 6.4 | 9.9 | −4.0 | 20.1 | 0.015 | 25.0 | 27.6 | 43.3 | 91 | Tune p10 | p10 |

- **Baseline stays.** No axis has a winner, so there is no stage 2 and the Decision is unchanged.
- A TP cap of +5 or +8 comes closest. It beats the baseline in 131 and 140 of 200 pairs, lifts the tuning
  median by 2.0 and 2.1 points, and improves every tuning safety metric: worst DD 24.6 → 20.7 and 21.5,
  stuck 2.22 → 1.26 and 1.17, p10 6.6 → 7.7 and 8.0. It fails on the large caps, where worst DD rises
  from 20.4 to 22.2 and 21.0 and the median falls. The cap is the first candidate for a later test, for
  example on the watchlist and catalog.
- Net TP 6/4/2 is the only qualifier, but it wins 108 of 200 pairs, short of 120.
- Size ×0.75 and ×1.0, wider or narrower triggers and a lower cap on open ladders all raise worst DD or
  lower p10 on at least one universe. A cap of 10 or 15 cuts the large-caps median from 27.5 to 14.8 and 21.5.
- Max open 30 and none give identical rows: the peak number of open ladders is 25–29, so 30 never binds.
- Anomaly check on the tuning bars: IBM 2026-07-14 (−25%) and NVDA 2026-11-23 (+31.5%) were checked against
  volume and the following bars and kept as genuine moves.

### R2/R3 confirmed by score ≥ 2

`--rung-confirm score` replaces the resting R2/R3 buy limits with a buy at the close of a bar that has
score ≥ 2 and closes at or below the effective trigger, the same rule as R1. The score is only known at
the close, so the buy cannot fill at the trigger intraday. Everything else is the favorite: half rungs
`pct:4/6.5/10.5@5/3/2`, max 20 open, seeds 1–50, €40k, the four 3y starts and the 1y start 2025-12-03,
all ending 2026-12-03. Metrics as in the bluechip tuning above. Both baselines reproduce their earlier
returns and drawdowns. Stuck uses the tuning definition (open at the end at −30% of invested or worse),
so the watchlist's 0.0 is not comparable with the 1.3 in the Decision table.

| Universe | R2/R3 buy | Worst DD | Stuck/run | p10 | Median | 1y | Hold | R2/R3 closes | Wins /200 |
|---|---|---|---|---|---|---|---|---|---|
| Watchlist | Limit at trigger | 20.2 | 0.0 | 22.9 | 25.3 | 26.1 | 35d | 12/6 | – |
| | Score ≥ 2 at close | 17.7 | 0.0 | 20.8 | 22.4 | 23.5 | 37d | 9/5 | 16 |
| Dow 30 + Euro Stoxx 50 | Limit at trigger | 24.6 | 2.22 | 6.6 | 10.2 | −3.9 | 30d | 8/0 | – |
| | Score ≥ 2 at close | 20.3 | 2.85 | 7.3 | 10.5 | −2.1 | 30d | 6/0 | 106 |

- On the watchlist it loses about 3 points a year and wins 16 of 200 pairs. Most deep drops never meet a
  score ≥ 2 close below the trigger, so those ladders stay at R1 instead of averaging down and recovering
  at the lower R2/R3 targets. The confirmed buys are not cheaper: they fill at the close, not the trigger.
- On the blue chips it lowers worst DD by 4.3 points and lifts p10, the median and the last year a little,
  because it skips R2 buys into names that keep falling. Without that R2 the average stays high, so more
  ladders end stuck: 2.85 against 2.22. It fails the tuning rule on stuck and on wins (106 of 200).
- R2/R3 stay resting limits at the trigger. The MACD trough as the rung confirmation is untested; it is
  one of the score's triggers, and the MACD entry filters above lost for the same reason, fewer buys.

### R4 safety net with a fixed 2% net TP

Question: does a deep R4 rung rescue ladders that fall past R3? R4 exits at 2% net on everything invested
in the ladder, and `--fixed-tp-from 4` keeps it there with no 30-day escalation; R1–R3 keep escalation.
Half rungs `pct:4/6.5/10.5` (max 20 open) and quarter rungs `pct:2/3.25/5.25` (max 40), net TP 5/3/2/2,
triggers −23.6/−38.2/R4. Same protocol and metrics as the bluechip tuning, plus the watchlist.

Bounce from the R4 fill to its TP, at nominal triggers (re-anchoring can put R4 lower). The sizes are given
as quarter-rung %, and half rungs at double the size have the same geometry:

| R4 size | R4 trigger | TP vs R1 | Bounce needed |
|---|---|---|---|
| 8.5% | −45% | −35.7% | +16.9% |
| 13.5% | −45% | −37.6% | +13.5% |
| 8.5% | −55% | −42.3% | +28.3% |
| 13.5% | −55% | −45.2% | +21.8% |

- **R4 alone does nothing.** With no reserve, R4 at 10.5–27% (half) or 5.25–13.5% (quarter) and −50,
  −55 or −61.8% left every metric within noise on the blue chips (10-seed screen), with 0 R4 closes. New R1
  entries spend the cash before a ladder falls that far, so R4 is skipped. At −61.8% every row matched
  the run without R4.
- **R4 needs reserved cash.** `--reserve` 10–20% keeps cash for the deep rungs. A 10-seed screen of R4
  size × trigger −45/−50/−55 × reserve 10/15/20 × max 30/40 picked the rows below for 50 seeds.

Returns in percent per year, stuck per run.

| Setup | Tune DD | Tune stuck | Tune p10 | Tune median | Tune 1y | Watchlist p10 | Watchlist median | LC DD | LC stuck | LC p10 | LC median | Wins /200 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Half, max 20 (baseline) | 24.6 | 2.22 | 6.5 | 10.2 | −3.9 | 22.9 | 25.3 | 20.4 | 0.03 | 24.4 | 27.5 | – |
| Half, reserve 10% | 25.6 | 1.16 | 5.2 | 10.7 | −3.4 | 22.3 | 24.6 | 21.0 | 0.01 | 23.7 | 27.0 | 103 |
| Half, R4 27% @−55, reserve 10% | 25.6 | 0.91 | 5.2 | 10.4 | −3.4 | 22.3 | 24.6 | 21.0 | 0.01 | 24.0 | 26.9 | 100 |
| Quarter, max 40 | 16.0 | 3.52 | 7.9 | 9.7 | 0.5 | 20.8 | 21.3 | 18.6 | 0.28 | 26.1 | 27.8 | 88 |
| Quarter, reserve 15% | 19.8 | 2.01 | 7.9 | 9.8 | 0.7 | 20.5 | 21.1 | 17.8 | 0.24 | 25.3 | 27.1 | 92 |
| Quarter, R4 8.5% @−45, reserve 15% | 19.1 | 1.13 | 7.7 | 9.8 | 5.0 | 20.5 | 21.2 | 18.6 | 0.26 | 25.2 | 27.1 | 88 |
| **Quarter, R4 13.5% @−45, reserve 15%** | 21.2 | 1.01 | 7.7 | 9.9 | 7.3 | 20.5 | 21.1 | 18.4 | 0.26 | 25.3 | 26.9 | 93 |
| Quarter, R4 13.5% @−45, reserve 20% | 19.3 | 0.85 | 7.7 | 10.5 | 7.1 | 20.2 | 20.7 | 17.8 | 0.23 | 24.5 | 26.5 | 100 |
| Quarter, R4 8.5% @−55, reserve 15% | 19.8 | 1.12 | 7.9 | 9.9 | 3.2 | 20.5 | 21.1 | 17.8 | 0.23 | 25.4 | 27.0 | 93 |

- **Baseline stays.** Every quarter row fails the tuning rule on large-caps stuck (0.23–0.28 against
  0.03), the tuning median, and wins (88–100 of 200). On the watchlist quarter rungs trail half rungs by
  about 4 points a year with or without R4.
- **On quarter rungs, R4 adds value beyond the reserve.** On the blue chips, R4 13.5% at −45% with a 15%
  reserve halves stuck ladders against the reserve alone (2.01 → 1.01) and lifts the last year from +0.7%
  to +7.3%, with the worst 1y run at −0.4%. Worst DD rises 19.8 → 21.2. Part of the stuck drop is
  mechanical, because buying R4 low lowers the average, but the 1y gain is realized and open equity.
- On the large caps R4 is used: 27–34 R4 closes per run, against 0–2 on the blue chips. It costs about
  0.2 points a year there. On the watchlist it is neutral.
- **On half rungs R4 barely matters.** The reserve does almost all of the stuck reduction, and it costs
  p10 on the blue chips (6.5 → 5.2) and the watchlist.
- At −45% R4 fills often enough to work and needs a +13.5–17% bounce. At −55% the bounce is +22–28%,
  and R4 rarely closes.
- A cap of 30 open quarter ladders cost 2.6 points a year on the watchlist and 5.2 on the large caps.
- If a safety net is wanted over return, the candidate is quarter rungs 2/3.25/5.25/13.5%, triggers
  −23.6/−38.2/−45, net TP 5/3/2/2 with R4 fixed, max 40 open and a 15% reserve. It trades about 4 points a
  year on the watchlist for no losing last year on the blue chips.

### Single instruments: S0LR.DE and 1YD.DE

Question: on one name at a time, does 8/13/21% beat the half-rung strategy? Each run is one
instrument alone with €10k, from 2025-01-02 to 2026-12-03, max 20 open (never binding with one name),
score ≥ 2 entry at the close, plain TP exit. Half rungs are `pct:4/6.5/10.5@5/3/2`, the other
`pct:8/13/21@8/5/3`. Net is end equity minus capital, so it counts the open ladder at the last close.

| Instrument | Strategy | Realized | Open unrealized | Net | Return | Max DD | Max deployed | R1/R2/R3 |
|---|---|---|---|---|---|---|---|---|
| S0LR.DE | 4/6.5/10.5%, TP 5/3/2 | €203 | −€90 | €112 | 1.1% | 4.2% | 20.3% | 9/0/0 |
| S0LR.DE | 8/13/21%, TP 8/5/3 | €491 | −€185 | €306 | 3.1% | 8.4% | 41.0% | 5/1/0 |
| 1YD.DE | 4/6.5/10.5%, TP 5/3/2 | €316 | −€3 | €313 | 3.1% | 4.1% | 20.1% | 8/1/1 |
| 1YD.DE | 8/13/21%, TP 8/5/3 | €716 | −€6 | €709 | 7.1% | 8.1% | 40.6% | 6/1/1 |

- **8/13/21% earns more on both names**: 2.0 and 4.0 points over the window, and 2.7 and 2.3 times the
  net profit. This matches the watchlist result in the Decision, where it leads by about 3.6 points a year.
- **The extra return is more capital at risk, not a better signal.** It deploys about twice as much
  (41% against 20%) and its worst drawdown is about twice as deep (8.4 and 8.1% against 4.2 and 4.1%).
  Return per point of peak deployment is 0.05 against 0.08 on S0LR.DE and 0.15 against 0.17 on 1YD.DE, so
  most of the gap is size.
- **Both enter on the same signals.** Entries are MACD-trough or OB-touch plus a distance point, and
  MACD led on S0LR.DE (8 of 10 preferred entries). The higher TP only makes ladders last longer, so
  8/13/21% sees fewer signals: 6 closed ladders against 9 on S0LR.DE.
- **The half-rung strategy's edge is the stuck ladder, and it did not show here.** S0LR.DE's open ladder
  is down €90 at half size and €185 at full size. Half rungs halve the loss, but with one name there is
  no shared-cash effect and no slot cap, so the cases the Decision relies on are not exercised.
- Two single-name runs on 23 months do not overturn the Decision. They agree with the watchlist and
  large-cap results that 8/13/21% returns more and costs more drawdown, so half rungs remain a
  choice of lower risk over return.

### Breakeven stop and next-Fibonacci TP

Question: does locking breakeven once a rung is well in profit, and widening its TP one Fibonacci step,
beat the plain TP? `--exit tp-be`, with `8/13/21%` sizing, score ≥ 2 entry at the close and no open-ladder
limit, from the same windows as above. Two rules, read at each close, per ladder:

- **Rule 1, once per ladder:** a close above the midpoint between the held average and the TP sets a stop
  at the held average and raises the active rung's net TP to the next Fibonacci level (8→13, 5→8, 3→5).
- **Rule 2:** a close under the active rung's entry price switches rule 1 off for that ladder. The TP is
  already the decision level, so this only cancels the boost. On R2 and R3 it often fires at once,
  because the close usually sits under the fill price.

A stop is checked before the TP on the same bar, the pessimistic order, because the intrabar order is
unknown. Net is end equity minus capital, so it counts open ladders at the last close. Runs are one pass in
alphabetical order, not a seed average, so use them to compare exits against each other.

Net TP 8/5/3, boosted to 13/8/5:

| Case | Exit | Closed | Net | Return | Max DD | Exits |
|---|---|---|---|---|---|---|
| S0LR.DE 2025-01 | TP | 6 | €306 | 3.1% | 8.4% | 6 TP |
| | TP + rules | 7 | €347 | 3.5% | 8.4% | 6 TP, 1 stop |
| 1YD.DE 2025-01 | TP | 8 | €709 | 7.1% | 8.1% | 8 TP |
| | TP + rules | 9 | €730 | 7.3% | 8.1% | 8 TP, 1 stop |
| Watchlist, 3 years | TP | 120 | €11,932 | 119.3% | 14.4% | 120 TP |
| | TP + rules | 114 | €9,320 | 93.2% | 16.4% | 99 TP, 15 stops |
| Watchlist, last year | TP | 45 | €2,442 | 24.4% | 6.4% | 45 TP |
| | TP + rules | 38 | €2,168 | 21.7% | 6.8% | 37 TP, 1 stop |

Net TP one step lower, 5/3/2, boosted to 8/5/3:

| Case | Exit | Closed | Net | Return | Max DD | Exits |
|---|---|---|---|---|---|---|
| S0LR.DE 2025-01 | TP | 9 | €225 | 2.2% | 8.4% | 9 TP |
| | TP + rules | 9 | €211 | 2.1% | 8.4% | 8 TP, 1 stop |
| 1YD.DE 2025-01 | TP | 10 | €635 | 6.3% | 8.1% | 10 TP |
| | TP + rules | 13 | €603 | 6.0% | 7.9% | 8 TP, 5 stops |
| Watchlist, 3 years | TP | 154 | €10,112 | 101.1% | 17.6% | 154 TP |
| | TP + rules | 159 | €8,383 | 83.8% | 16.4% | 139 TP, 20 stops |
| Watchlist, last year | TP | 65 | €2,286 | 22.9% | 5.8% | 65 TP |
| | TP + rules | 63 | €1,841 | 18.4% | 9.4% | 55 TP, 8 stops |

- **The rules lose on the watchlist at both TP scales.** Over three years they trail by €2,600 at 8/5/3
  and €1,700 at 5/3/2, and the last year is also lower. The stops close ladders at about zero (−€163 and
  −€170 in total) that plain TP would have held to a profit, and the widened TP is reached less often
  than the original one. At 8/5/3 the median hold rises from 65 to 84 days.
- **On the two single names the rules are within €45 of plain TP**: slightly ahead at 8/5/3, slightly
  behind at 5/3/2. That is noise next to the watchlist gap.
- **A lower TP scale does not help.** Plain TP at 5/3/2 earns less than 8/5/3 in all four cases (for
  example €10,112 against €11,932 over three years on the watchlist) and has the higher three-year
  drawdown, 17.6% against 14.4%.
- **The Decision is unchanged:** `8/13/21%` with plain TP 8/5/3. Neither the breakeven stop nor the
  Fibonacci TP ships.

### Score without the FVG trigger

Question: does the score need the bullish D1 FVG touch? `--drop-trigger fvg` stops it from firing, so the
score loses its point and the distance points only it unlocked. Entries only. The Decision strategy
(`8/13/21%`, plain TP 8/5/3, no open-ladder limit, score ≥ 2 at the close).

Watchlist, 30 seeds, median with p10–p90:

| Window | Score | Realized CAGR | Return | Max DD | Ladders |
|---|---|---|---|---|---|
| 3 years | all triggers | 30.1% (27.9–34.4) | 115.5% | 17.2% | 129 |
| 3 years | without FVG | 28.3% (25.1–31.5) | 103.9% | 17.3% | 120 |
| Last year | all triggers | 34.9% (30.5–40.3) | 28.5% | 6.7% | 61 |
| Last year | without FVG | 36.3% (32.7–40.8) | 29.6% | 6.0% | 62 |

Single names from 2025-01, one run each:

| Instrument | Score | Ladders | Net | Return | Open at end |
|---|---|---|---|---|---|
| S0LR.DE | all triggers | 7 | €306 | 3.1% | 1 |
| S0LR.DE | without FVG | 7 | €306 | 3.1% | 1 |
| 1YD.DE | all triggers | 9 | €709 | 7.1% | 1 |
| 1YD.DE | without FVG | 9 | €786 | 7.9% | 0 |

- **FVG helps a little over three years**: dropping it costs 1.8 points a year and about 9 ladders. The
  p10–p90 ranges overlap.
- **In the last year dropping it is level to slightly better** (+1.4 points, ranges overlap more).
- **Both are within noise at this sample**, so the score keeps all three triggers. On S0LR.DE FVG fired
  on 3 of 89 signal bars and none became an entry. 1YD.DE entered on different signals and ended with
  no open ladder.

### Against a funded R1 hold, and wider net TPs at €40k

Question: does the ladder beat buying the same first positions and never selling? `--exit hold` with a
one-rung sizing (`pct:8`) uses the same signals, funding order and cash pool as the ladder, buys R1 only
and keeps every position to the end. The `R1 hold net` column in the table is a different, unfunded
benchmark: it buys every instrument's first R1 whatever the cash, so on the watchlist it invests €46k of a
€10k account and is not comparable. Watchlist, €40k, 30 seeds, median with p10–p90. Rung sizes are a % of
basis, so the ladder's return equals its €10k result.

| Window | Strategy | Return | Net | Max DD | Max deployed |
|---|---|---|---|---|---|
| 3 years | R1 hold (funded) | 180.8% (173.5–191.6) | €72,309 | 16.8% | 98.7% |
| 3 years | Ladder `8/13/21%`, TP 8/5/3 | 115.5% (100.3–136.9) | €46,196 | 17.2% | 100% |
| 3 years | Ladder, TP 21/13/8 | 104.6% (87.9–126.9) | €41,835 | 16.7% | 99.9% |
| 3 years | Ladder, TP 21/8/3 | 102.4% (88.8–124.4) | €40,971 | 16.6% | 99.9% |
| Last year | R1 hold (funded) | 39.7% (38.9–41.5) | €15,869 | 7.6% | 97.2% |
| Last year | Ladder, TP 8/5/3 | 28.5% (25.4–36.7) | €11,380 | 6.7% | 99.9% |
| Last year | Ladder, TP 21/13/8 | 35.3% (32.0–41.4) | €14,119 | 5.8% | 98.6% |
| Last year | Ladder, TP 21/8/3 | 35.9% (31.8–41.4) | €14,378 | 6.2% | 98.6% |

Single names from 2025-01, one run each, `8/13/21%`:

| Instrument | Net TP | Realized | Net | Return | Closed |
|---|---|---|---|---|---|
| S0LR.DE | 8/5/3 | €491 | €306 | 3.1% | 6 |
| S0LR.DE | 21/13/8 | €803 | €612 | 6.1% | 4 |
| S0LR.DE | 21/8/3 | €692 | €503 | 5.0% | 4 |
| S0LR.DE | R1 hold, unfunded | – | €95 | 1.0% | – |
| 1YD.DE | 8/5/3 | €716 | €709 | 7.1% | 8 |
| 1YD.DE | 21/13/8 | €729 | €868 | 8.7% | 3 |
| 1YD.DE | 21/8/3 | €685 | €679 | 6.8% | 4 |
| 1YD.DE | R1 hold, unfunded | – | €292 | 2.9% | – |

- **On the watchlist the funded hold beats the ladder in both windows**, by about 65 points over three
  years and 11 in the last year, with a similar drawdown (16.8% against 17.2% over three years). The ladder
  shows no drawdown advantage in these windows.
- **Why:** both runs use all the capital. The hold keeps 12 positions to the end, while the TP exits sell
  winners at a small gain and recycle the cash. The windows are strongly up, the watchlist was picked with
  hindsight, and the hold has only 12 names (narrow p10–p90), so this favours holding. No window here is a
  sustained fall, which is where the ladder's averaging down would be expected to help.
- **On single names the ladder beats an R1 hold**, 2–3 times over, because it recycles one position's
  capital through repeated ladders. That comparison is unfunded and uses only one position per name.
- **Wider net TPs trade windows.** Moving R1's TP from 8 to 21 costs 11–13 points over three years and
  gains about 7 in the last year (ranges overlap). 21/8/3 and 21/13/8 differ by 2 points on the
  watchlist, so the R2/R3 TPs matter little there. On the single names 21/13/8 beats 21/8/3 by €109 and
  €189. R1's TP carries the result because most ladders close at R1.
- The Decision stands as the choice among ladder variants. These runs do not show the ladder beating a
  funded hold on this watchlist, so whether the ladder is worth running over holding is open until it is
  tested on a window with a sustained fall.

### Flat net TP on every rung

Question: does one net TP for all three rungs work as well as 8/5/3? `8/13/21%` sizing, plain TP, no
open-ladder limit, score ≥ 2 at the close. Watchlist, €40k, 30 seeds, median with p10–p90. The 1%-per-30-days
escalation still applies as a floor.

| Window | Net TP | Return | Net | Max DD | Ladders |
|---|---|---|---|---|---|
| 3 years | 3/3/3 | 98.6% (78.6–119.7) | €39,433 | 18.4% | 233 |
| 3 years | 5/5/5 | 101.7% (88.1–120.4) | €40,674 | 18.6% | 166 |
| 3 years | 8/8/8 | 109.4% (95.7–125.4) | €43,778 | 16.5% | 123 |
| 3 years | 13/13/13 | 114.9% (101.4–130.4) | €45,962 | 16.1% | 89 |
| 3 years | 8/5/3 (Decision) | 115.5% (100.3–136.9) | €46,196 | 17.2% | 129 |
| Last year | 3/3/3 | 31.6% (27.7–35.9) | €12,649 | 6.5% | 130 |
| Last year | 5/5/5 | 31.1% (24.5–35.8) | €12,421 | 6.8% | 87 |
| Last year | 8/8/8 | 29.5% (25.5–35.0) | €11,797 | 6.7% | 62 |
| Last year | 13/13/13 | 31.5% (25.2–39.1) | €12,589 | 7.8% | 43 |
| Last year | 8/5/3 (Decision) | 28.5% (25.4–36.7) | €11,380 | 6.7% | 61 |

Single names from 2025-01, one run each:

| Instrument | Net TP | Closed | Realized | Net | Return | Max DD |
|---|---|---|---|---|---|---|
| S0LR.DE | 3/3/3 | 9 | €255 | €74 | 0.7% | 8.4% |
| S0LR.DE | 5/5/5 | 9 | €409 | €225 | 2.2% | 8.4% |
| S0LR.DE | 8/8/8 | 6 | €505 | €319 | 3.2% | 8.4% |
| S0LR.DE | 13/13/13 | 6 | €830 | €639 | 6.4% | 8.4% |
| 1YD.DE | 3/3/3 | 21 | €887 | €887 | 8.9% | 7.4% |
| 1YD.DE | 5/5/5 | 10 | €689 | €682 | 6.8% | 8.1% |
| 1YD.DE | 8/8/8 | 8 | €985 | €979 | 9.8% | 8.1% |
| 1YD.DE | 13/13/13 | 5 | €1,015 | €1,158 | 11.6% | 8.1% |

- **Over three years a higher flat TP is better.** Each step up gains 3–7 points and the median drawdown
  falls from 18.4% to 16.1%. 13/13/13 is within a point of 8/5/3 (114.9% against 115.5%), so a flat 13 matches
  the declining TP without a rule per rung.
- **In the last year the four are level**, within 2 points with overlapping ranges. 3/3/3 equals 13/13/13
  there with a lower drawdown (6.5% against 7.8%), so that window favours no TP.
- **A small TP only adds trades**: 233 ladders at 3/3/3 against 89 at 13/13/13, for less return over three
  years.
- **On the single names 13/13/13 is best**, €639 on S0LR.DE (twice 8/5/3's €306) and €1,158 on 1YD.DE
  (against €709). 3/3/3 on 1YD.DE is the outlier, with 21 closed ladders and none open.
- **Against the wider TPs above**, 13/13/13 beats 21/13/8 and 21/8/3 over three years (114.9% against
  104.6% and 102.4%) but not in the last year (31.5% against 35.3% and 35.9%).
- Differences of about 2 points are within noise at this sample. The Decision keeps 8/5/3.

### Exchange-listed watchlist, two years and one year

The earlier watchlist mixed Yahoo tickers for US, London, Sydney and Hong Kong shares and several non-Xetra
ETFs. `tools/universes/diversified-91.csv` replaces it with instruments that all exist on
live.deutsche-boerse.com, so the results are not comparable with the tables above. It has 50 ordinary shares
(NY 16, LON 12, SYD 10, HK 12) priced in EUR on their Xetra or Frankfurt listing, and 41 ETFs. Every
instrument has at least three years of history and no gap filter failures. The greedy selection keeps weekly
return correlations at most 0.55 between stocks and 0.90 between ETFs. Only 42 ETFs on the site had enough
history, so the ETF side stops at 41 rather than 50. Frankfurt listings of foreign shares can be thin;
the backtest does not model their spreads.

€40k, 30 seeds, median with p10–p90. Starts are 2024-12-06 and 2025-12-06; sizing is `8/13/21%`.

| Window | Strategy | Return | Net | Max DD | Closed |
|---|---|---|---|---|---|
| 2 years | R1 hold (funded) | -0.1% (-1.4–3.9) | -€36 | 17.9% | 0 |
| 2 years | Decision, TP 8/5/3 | 20.8% (10.6–37.2) | €8,323 | 16.4% | 29 |
| 2 years | TP 21/13/8 | 15.4% (2.3–21.1) | €6,152 | 15.2% | 13 |
| 2 years | TP 21/8/3 | 15.4% (2.3–21.1) | €6,152 | 15.2% | 13 |
| 2 years | Flat 13/13/13 | 25.3% (12.5–35.7) | €10,126 | 14.6% | 20.5 |
| 1 year | R1 hold (funded) | 3.4% (3.4–4.2) | €1,353 | 10.5% | 0 |
| 1 year | Decision, TP 8/5/3 | 12.9% (5.2–22.4) | €5,140 | 9.4% | 30.5 |
| 1 year | TP 21/13/8 | 12.6% (7.2–19.3) | €5,021 | 8.3% | 11 |
| 1 year | TP 21/8/3 | 14.4% (7.2–21.2) | €5,759 | 8.1% | 11 |
| 1 year | Flat 13/13/13 | 15.6% (7.0–22.4) | €6,243 | 9.0% | 20 |
| 2 years | Flat 21/21/21 | 15.4% (2.3–23.6) | €6,152 | 15.2% | 13 |
| 1 year | Flat 21/21/21 | 11.2% (7.2–16.9) | €4,496 | 8.8% | 11 |

- **The ladder beats a funded hold here**, by 21 points over two years and 9.5 in the last year. On the
  earlier watchlist the hold won. The hold ends with 12 positions open and a 17.9% two-year drawdown.
- **Flat 13/13/13 is ahead of the Decision** by about 4.5 points over two years and 2.7 in the last year,
  with a lower drawdown, but the p10–p90 ranges overlap heavily.
- **21/13/8 and 21/8/3 are identical over two years**: the deep rungs rarely fill at this size. This was not
  checked against the trade logs.
- **Flat 21/21/21 is below both** the Decision and flat 13 in each window. Its two-year net equals 21/13/8
  and 21/8/3, so the 21% R1 target alone decides those runs; the only gain over them is a wider p90.
- The Decision keeps 8/5/3; the gaps to flat 13 are within noise at this sample.

### R1 only, fixed 21% net take-profit, no stop-loss

One rung of 2% of the account (`pct:2@21`), no R2 or R3, no stop-loss: a ladder closes only at its take-profit and otherwise stays open. Every entry rule, one fresh €40k account per year, the 91 list, alphabetical funding and the YTD order with new R1s kept to the weakest N% by YTD. Mean return over 2023–2026, in %:

| Entry | Alpha | YTD | Bottom 100 | 95 | 90 | 66 | 50 | 33 |
|---|---|---|---|---|---|---|---|---|
| score | 10.6 | 10.7 | 10.7 | 10.8 | 10.6 | 9.1 | 9.3 | 9.4 |
| candle | 11.4 | 11.3 | 11.3 | 11.2 | 10.7 | 9.7 | 9.4 | 8.4 |
| confirm | 9.8 | 9.7 | 9.7 | 10.0 | 9.8 | 9.7 | 8.1 | 5.8 |
| macd | 10.1 | 9.8 | 9.8 | 8.9 | 8.5 | 9.8 | 9.3 | 9.3 |
| macd-limit | 8.6 | 8.4 | 8.4 | 9.1 | 8.3 | 7.9 | 9.2 | 7.9 |
| monthly | 11.6 | 10.3 | 10.3 | 11.1 | 10.6 | 11.5 | 11.3 | 10.0 |
| score:3 | 10.3 | 10.3 | 10.3 | 10.3 | 9.4 | 8.8 | 9.0 | 9.2 |
| score+candle:2 | 9.8 | 9.9 | 9.9 | 10.6 | 11.2 | 10.3 | 9.7 | 10.0 |
| swing-hh | 11.3 | 11.1 | 11.1 | 11.4 | 11.1 | 8.6 | 6.6 | 3.7 |
| swing-hh-hl | 11.8 | 11.8 | 11.8 | 11.0 | 10.4 | 6.6 | 4.6 | 2.7 |

- Equal-weight buy-and-hold of the 91 averaged 13.3% over the same years (6.2, 15.9, 13.1, 18.2); no cell reaches it. The best is swing-hh-hl alphabetical at 11.8%.
- Bottom cuts do not help. The swing entries lose most at the 66, 50 and 33 cuts (swing-hh-hl 11.8 down to 2.7); only monthly and score+candle:2 hold up. Bottom 100 equals plain YTD by construction.
- Alphabetical is at or near the top for most entries, so funding order matters little here.
- 2023 was the weak year (−4.2% to +6.0% by entry). Drawdowns are mostly 6–8%, 9–17% in 2025.
- With no stop-loss about 50 ladders (43–55) are still open at each year end, so part of the return is unrealized; only 5–45 ladders close per year.

### R1 only at 5%, 8% and 13% net take-profit

Same test as above with `pct:2@5`, `pct:2@8` and `pct:2@13`. Mean return over 2023–2026, in %:

**TP 5**

| Entry | Alpha | YTD | Bottom 100 | 95 | 90 | 66 | 50 | 33 |
|---|---|---|---|---|---|---|---|---|
| score | 7.0 | 7.6 | 7.6 | 7.4 | 8.0 | 7.5 | 7.1 | 5.9 |
| candle | 7.4 | 7.5 | 7.5 | 7.3 | 7.0 | 6.4 | 4.8 | 3.9 |
| confirm | 7.3 | 7.3 | 7.3 | 7.3 | 6.9 | 5.7 | 4.1 | 3.0 |
| macd | 7.3 | 7.5 | 7.5 | 7.7 | 8.4 | 7.5 | 6.7 | 5.8 |
| macd-limit | 7.3 | 7.5 | 7.5 | 7.3 | 7.6 | 7.0 | 6.3 | 5.2 |
| monthly | 8.9 | 9.3 | 9.3 | 9.8 | 9.6 | 9.8 | 8.9 | 6.6 |
| score:3 | 8.5 | 8.2 | 8.2 | 8.3 | 8.8 | 7.0 | 6.4 | 5.3 |
| score+candle:2 | 7.6 | 7.5 | 7.5 | 6.9 | 8.4 | 7.5 | 7.5 | 6.3 |
| swing-hh | 9.0 | 9.0 | 9.0 | 8.5 | 7.8 | 4.9 | 3.3 | 1.8 |
| swing-hh-hl | 7.8 | 7.8 | 7.8 | 7.3 | 6.7 | 3.5 | 2.3 | 1.3 |

**TP 8**

| Entry | Alpha | YTD | Bottom 100 | 95 | 90 | 66 | 50 | 33 |
|---|---|---|---|---|---|---|---|---|
| score | 8.2 | 8.6 | 8.6 | 8.7 | 8.9 | 7.3 | 7.3 | 6.8 |
| candle | 8.3 | 8.3 | 8.3 | 8.1 | 8.1 | 8.0 | 6.6 | 5.1 |
| confirm | 8.5 | 8.5 | 8.5 | 8.9 | 8.8 | 7.3 | 5.4 | 3.7 |
| macd | 8.6 | 8.6 | 8.6 | 9.2 | 9.1 | 7.8 | 7.2 | 6.8 |
| macd-limit | 8.8 | 8.1 | 8.1 | 8.3 | 8.4 | 8.5 | 7.8 | 5.8 |
| monthly | 9.4 | 9.4 | 9.4 | 10.3 | 9.8 | 10.6 | 9.6 | 7.7 |
| score:3 | 8.8 | 7.7 | 7.7 | 7.5 | 8.2 | 7.1 | 7.1 | 6.3 |
| score+candle:2 | 8.2 | 8.9 | 8.9 | 9.4 | 8.7 | 7.8 | 7.7 | 7.5 |
| swing-hh | 10.2 | 10.1 | 10.1 | 9.6 | 9.1 | 6.1 | 4.4 | 2.3 |
| swing-hh-hl | 8.8 | 8.8 | 8.8 | 8.4 | 7.8 | 4.4 | 3.0 | 1.7 |

**TP 13**

| Entry | Alpha | YTD | Bottom 100 | 95 | 90 | 66 | 50 | 33 |
|---|---|---|---|---|---|---|---|---|
| score | 11.0 | 10.6 | 10.6 | 10.3 | 11.1 | 8.8 | 8.3 | 8.0 |
| candle | 9.8 | 9.9 | 9.9 | 9.0 | 9.3 | 9.4 | 8.0 | 6.5 |
| confirm | 9.5 | 9.4 | 9.4 | 9.6 | 9.7 | 8.5 | 6.8 | 4.7 |
| macd | 10.1 | 9.7 | 9.7 | 10.6 | 10.2 | 8.2 | 8.1 | 7.8 |
| macd-limit | 10.0 | 9.4 | 9.4 | 9.6 | 9.2 | 9.1 | 9.0 | 6.6 |
| monthly | 11.1 | 9.2 | 9.2 | 10.0 | 9.6 | 11.6 | 10.2 | 9.6 |
| score:3 | 10.1 | 8.8 | 8.8 | 8.6 | 8.4 | 7.8 | 7.9 | 7.7 |
| score+candle:2 | 10.7 | 9.5 | 9.5 | 10.4 | 10.6 | 9.4 | 9.0 | 8.5 |
| swing-hh | 11.7 | 11.3 | 11.3 | 11.5 | 10.8 | 7.6 | 5.8 | 3.3 |
| swing-hh-hl | 10.3 | 10.2 | 10.2 | 10.1 | 9.1 | 5.5 | 3.9 | 2.3 |

- A lower take-profit gives a lower return. The best cell is 9.8% (monthly, bottom 95) at TP 5, 10.6% (monthly, bottom 66) at TP 8 and 11.7% (swing-hh, alphabetical) at TP 13, against 11.8% at TP 21 and 13.3% for buy-and-hold.
- Closed ladders per year rise as the take-profit falls (alphabetical swing-hh: 8/31/20/43 at TP 21, 41/98/78/117 at TP 8). About 50 ladders are still open at every year end at every level, so part of each return is unrealized.
- Bottom cuts still do not help: the swing entries fall sharply at the 66, 50 and 33 cuts (swing-hh-hl 4.4 / 3.0 / 1.7 at TP 8), only monthly holds up.
- 2023 stays the weak year; drawdowns are 5–9%, 12–17% in 2025.

### Stocks and ETFs sized apart, macd entry with psar exit

Question: does a smaller fixed rung for single stocks keep the return of the full-size ladder while cutting the loss
when one stock keeps falling? The 91 list has 46 stocks and 41 ETFs. Entry `macd`, exit `psar` with SAR step 0.02 and
cap 0.3 (picked from a 4×4 step/cap grid on four years, so the pick carries selection risk), YTD funding, one €40k
account per calendar year, `pct` rungs as a fixed share of the initial €40k rather than of capital plus realized profit.
ETFs 8/13/21%; stocks 4/6/10%, that is €1,600 / €2,400 / €4,000, at most €8,000 per ladder against €16,800 for an ETF.
Gate: a new ladder opens only when SMA75 is at or above SMA200 (or SMA175) on the signal bar; open ladders keep
buying lower rungs. Each setting runs with MACD 13/34/9 and 12/26/9.

Three views per year: the return at year end; the return with the year-end rule (ladders in profit sold at the last
close, losers moved to break-even and waited for, valued at the last bar if never reached; not available for 2026, which
runs to the last bar 2026-12-04); and the account followed to 2026-12-04 with no new entries after the year ("hold"),
whose open ladders are valued gross.

| MACD | Gate | 2023 | 2024 | 2025 | 2026 |
|---|---|---|---|---|---|
| 13/34/9 | SMA200 | 6.7 → 13.1 | 23.1 → 27.3 | 7.0 → 11.4 | 11.5 |
| 13/34/9 | SMA175 | 5.2 → 11.6 | 21.6 → 25.6 | 5.3 → 10.6 | 12.4 |
| 12/26/9 | SMA200 | 4.1 → 10.9 | 22.6 → 27.8 | 4.2 → 10.7 | 19.3 |
| 12/26/9 | SMA175 | 5.4 → 11.2 | 21.7 → 27.3 | 4.2 → 10.8 | 18.5 |

Cells are the return at year end → with the year-end rule, in % of €40k.

| MACD | Gate | Year end, 2023–2026 | Year-end rule, 2023–2025 | Hold, 2023–2026 | Unrealized on ladders still open, mean per year |
|---|---|---|---|---|---|
| 13/34/9 | SMA200 | 12.1% | 17.3% | 32.4% | +€6 |
| 13/34/9 | SMA175 | 11.1% | 15.9% | 30.6% | +€401 |
| 12/26/9 | SMA200 | 12.5% | 16.4% | 36.7% | +€1,666 |
| 12/26/9 | SMA175 | 12.5% | 16.4% | 33.8% | +€1,506 |

Stock rung size, all with the SMA200 gate, year-end rule mean 2023–2025 (ETFs 8/13/21 throughout):

| Stock rungs | 13/34/9 | 12/26/9 | Largest open loss |
|---|---|---|---|
| 8/13/21% of capital plus realized profit | 17.3% | 15.8% | −€10.6k (Meituan, 2024) |
| 4/6/10% of €40k | 17.3% | 16.4% | −€4.2k (Meituan, 2024) |
| 2/3/5% of €40k | 15.5% | 15.5% | −€2.5k (Nike, 2022) |

- Halving the stock rungs to 4/6/10 keeps the year-end-rule return of the full-size ladder and cuts the largest open
  loss from −€10.6k to −€4.2k. 2/3/5 cuts it further to −€2.5k but gives up about 2 points on 13/34/9.
- SMA200 is at least as good as SMA175. With 12/26/9 the two gates are within 0.1 points on the year-end-rule mean;
  with 13/34/9 SMA175 is 1.4 points lower and lets Nike back in 2024 (−€3,947 open at 4/6/10).
- The gate removes Nike from the open book at every stock size, but a trend gate on new ladders does not stop a lower
  rung from buying a falling stock. Smaller stock rungs bound that loss; the gate only changes which stock it is.
- Which MACD setting is better changed with the instrument list and the funding order (12/26/9 ahead on the full
  91 list over 2015–2025, 13/34/9 ahead on the blue-chip and ETF subset), so neither is a settled choice.
- 19–29 ladders are open at the end of 2023–2025, against about 13 with full-size stock rungs.
- The year-end-rule and hold figures assume every waiting ladder recovers; the waits reach up to about 2.5 years (762
  days, 2023, SMA200 gate) and a few ladders never reach break-even by the last bar.

## Consequences

- If reinvestment ships: use the realized-profit basis above, `8/13/21%` (net TP 8/5/3) for a narrow
  watchlist and `8/12/18/27%` for the full universe, with sizes frozen at ladder open. Half rungs
  `4/6.5/10.5%` (net TP 5/3/2, max 20 open) are the lower-risk alternative.
- The open-ladder cap and a rule for which same-day signals get the free slots exist in
  `tools/ladder_portfolio_backtest.mjs` (`--max-open`, `--seed`) but not in the app. They are needed only
  if the half-rung alternative ships.
- Decide and enforce a cap on the sum of rung percentages before shipping.
- `web/reports/ladder.js` derives all bounds from `settings.rungAmountsEur.length`, so N rungs need only
  matching `rungTriggersPct`/`rungNetTpPct` slices; the engine change is computing `rungAmountsEur`
  dynamically.
- The original multi-run harnesses (`tools/ladder_backtest_*.mjs`) were deleted; this ADR is their only
  record. `tools/ladder_portfolio_backtest.mjs` replaces them for shared-cash comparisons
  (`--sizing` with an optional `@` net-TP list, `--exit tp,tp-macd,tp-peak,atr:k,psar,resistance,tp-candle,tp-be,hold`,
  `--entry score,score:N,score+candle:N,monthly,macd,macd-limit,candle,confirm[:pattern]`,
  `--trend sma200,sma200-slope,ema50-200,mom126` with `--protect none,rank,no-rungs,gated-rungs` (`+` combines),
  `--reserve pct`, `--max-open n,none`, `--seed n`, `--esc-step pct`, `--tp-cap pts,none`,
  `--triggers -a/-b`, `--rung-confirm none,score`, `--fixed-tp-from n,none`, `--symbols file`). The single-instrument harness `tools/ladder_backtest.mjs`
  remains and uses the production modules, but reads `RUNG_AMOUNTS_EUR` directly and must switch to
  `settings.rungAmountsEur` for dynamic sizing.
- `tools/instrument_scorecard.mjs` holds the selection filters and the out-of-sample check
  (`--as-of`, `--top`, `--corr`, `--sizing`, `--exit`); rerun it with a later `--as-of` before relying on
  the ranking.
- `tools/r1_only_backtest.mjs [--years ...] [--sizing pct:2@21]`: the R1-only test across entries and funding orders.
- `tools/macd_psar_stock_etf_backtest.mjs [--years ...] [--stock-sizing pct:4/6/10] [--etf-sizing pct:8/13/21] [--ma-slow 200|none]`:
  the stock/ETF sizing and trend-gate test. `runPortfolio` gained `sizingBySymbol` (a sizing per symbol), `fixedBasis`
  (rungs as a share of the initial capital), `entriesEnd` (no new ladders after a day, so open ladders can be followed to
  the last bar) and `fundingGroups` (separate YTD rank per group, groups interleaved by size).
