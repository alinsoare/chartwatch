# ADR 0001: Ladder reinvestment / rung-sizing strategy

**Status:** accepted — keep static EUR rung sizing for now; findings below guide a future reinvestment feature.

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

- Exit: a resting sell limit at the formula TP, with the 1%-per-30-days escalation. There is no
  indicator-based exit.
- Universe: the watchlist.

It was chosen for the best balance of return and risk, not the highest return in a single test. Entry
filters, a scheduled entry, smaller rungs and indicator exits are within noise of it or lose to it.
Over three years it has a 97.3% mean on the watchlist, with a max drawdown of 15–18%.

The net TP is kept at 8/5/3 rather than 8/8/8. A ladder that reaches R2 or R3 has already tied up most
of its cash for a while. The lower TP closes it sooner and frees that cash. Net TP 8/8/8 had a higher
watchlist mean (108.5%) and won at every start date. Its gain comes from those few deep ladders waiting
longer, and shorter holds are preferred over that extra return.

It is also the simplest rule set to run and fully automatable. Every order is a price-level order
placed in advance: the R1 buy at the signal close, the R2/R3 buy limits, and the TP sell limit. Nothing
needs to be watched on the charts. Dynamic exits such as the ATR trail and `tp-candle` beat plain TP in
several tests. But they need a decision at each daily close, and their edge comes mostly from holding
past TP rather than from the indicator.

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

## Consequences

- If reinvestment ships: use the realized-profit basis above, `8/13/21%` (net TP 8/5/3) for a narrow watchlist and
  `8/12/18/27%` for the full universe, with sizes frozen at ladder open.
- Decide and enforce a cap on the sum of rung percentages before shipping.
- `web/reports/ladder.js` derives all bounds from `settings.rungAmountsEur.length`, so N rungs need only
  matching `rungTriggersPct`/`rungNetTpPct` slices; the engine change is computing `rungAmountsEur`
  dynamically.
- The original multi-run harnesses (`tools/ladder_backtest_*.mjs`) were deleted; this ADR is their only
  record. `tools/ladder_portfolio_backtest.mjs` replaces them for shared-cash comparisons
  (`--sizing` with an optional `@` net-TP list, `--exit tp,tp-macd,tp-peak,atr:k,psar,resistance,tp-candle`,
  `--entry score,score:N,score+candle:N,monthly,macd,macd-limit,candle,confirm[:pattern]`,
  `--trend sma200,sma200-slope,ema50-200,mom126` with `--protect none,rank,no-rungs,gated-rungs` (`+` combines),
  `--reserve pct`). The single-instrument harness `tools/ladder_backtest.mjs`
  remains and uses the production modules, but reads `RUNG_AMOUNTS_EUR` directly and must switch to
  `settings.rungAmountsEur` for dynamic sizing.
- `tools/instrument_scorecard.mjs` holds the selection filters and the out-of-sample check
  (`--as-of`, `--top`, `--corr`, `--sizing`, `--exit`); rerun it with a later `--as-of` before relying on
  the ranking.
