# ADR 0007: MA slope portfolio on H1 with XEON parking and median lot sizing

**Status:** accepted. The chosen setup (see "Chosen setup") is:
- SMA 70/1500 on D1 closes, on the solid mix of 20 instruments.
- Buy once both SMAs have risen 3 bars running; sell once the fast SMA has fallen 2 bars running (3/2).
- Lots of 2.5% of equity, with rungs of ×1 / 1.625 / 2.625.
- No reserve; idle cash sits in XEON.
- Only lots in profit are sold.

From start years 2017–2025 with monthly top-ups and no tax, it averages 20.5% XIRR against 17.3% for the page's buy & hold, beats it in 8 of 8 runs, and has an 18% money drawdown (worst 28%) against 35% (worst 56%). The 2/2 rule it replaced made 21.5% with a 22% drawdown (worst 35%); see "Rise and fall bar counts". With 2/2, against a buy & hold that spreads every deposit over all 20 instruments from the start, it was 22.0 against 19.4, with 6 of 8 runs and a 22% drawdown against 39% (see "Every ADR on the solid mix"). On broad lists the edge shrinks: it about ties buy & hold on all 89 and trails p50 or 4% lots on the half. It is the reference that ADRs 0008–0010 were measured against.

The page `docs/backtests/ma-slope-portfolio.html` runs every variant here, from its original H1 default. When the lot size is 0, the page sizes lots as equity ÷ p75 of the open-lot count; it used p50 until the percentile sweep below. The main open risks:
- Losing lots are never sold, so a crash is not cushioned.
- The solid list was chosen with hindsight.

## Context

The page backtests one account trading many instruments with the MA slope signal on Yahoo H1 closes (730 days, Feb 2024 – Dec 2026). The questions were how to size lots across many instruments sharing one pot of cash, which MA lengths to use, which instruments to include, and whether the result holds outside the period it was tuned on.

All figures below come from the page's own script run headless in node, so they match the browser. Unless stated, results start on 2025-01-01, buy on every signal, and use no top-ups. The universe grew during the work (65 → 64 → 89 → 96 → 88 instruments), so each figure names the universe it was measured on.

## Decision

- **Signals:** SMA 70 and SMA 1500 of H1 closes. Buy when both are rising (MA[t] > MA[t−1] > MA[t−2]) and fast > slow, on the first bar this holds. Sell a lot when the fast MA is falling and the close is above that lot's entry. Lots at a loss are held.
- **Cash:** the account starts fully in XEON. Each buy sells XEON; each sale goes back to XEON. A signal is skipped when XEON can't fund a lot.
- **Lot size:** equity ÷ p50, where p50 is the time-weighted median open-lot count of a background run that takes every signal with unlimited money. The page now uses p75 (see "Lot-size percentile").
- **Ramp-up:** double lots from the start while XEON can fund two; after the first time it can't, single lots for good.
- **Top-up:** a configurable amount (default 0) goes into XEON on the first Monday of each month. Return is final equity over money paid in, for the strategy, buy & hold and all in XEON alike, so it matches the euro amounts; max drawdown is the largest fall of value minus money paid in so far, as a share of money paid in at the trough, for the strategy and buy & hold; XIRR counts each top-up as a flow.
- **Costs:** a fee per side (default 0), plus the broker rule that orders after a calendar month's turnover passes €100,000 pay 0.2% with a €10 minimum. Income tax of 6% on each sale's gain net of fees, 3% if the lot was held more than 365 days. CASS once a year on that year's net realised gains: nothing up to €4,500, then €450, €900 or €1,800 above €9,000 and €18,000. An option sells everything at the last close so both the strategy and buy & hold pay their tax.
- **Universe:** S0LR, NESTE, SXR8, EUNK, the deduplicated 91 list and my-lists, minus instruments without full H1 history, with fewer than five H1 bars a day, or tracking an index or sector already present. 88 instruments: 44 ETFs and 44 stocks. The 8 metals (SGLD and 7 metal ETCs) are a separate portfolio only.

## Findings

### Lot sizing

The lot divisor sets how much of the account each signal gets. A higher percentile means smaller lots and fewer skipped signals but more idle cash.

All 65, every signal, before the ramp-up:

| Divisor | p90 | p80 | p70 | p60 | p50 |
|---|---|---|---|---|---|
| Return | +24.0% | +25.9% | +28.0% | +30.3% | +32.7% |

The median was chosen: it keeps the account about 90–95% invested. The double-lot ramp-up added about a point on top (+33.9% on All 65 at 75/300) because the background run's count starts low and lots would otherwise be tiny in the first weeks. A triple ramp and ramps capped at 80% invested gave mixed results and were dropped.

Before costs, results don't depend on account size: lots are a share of equity and shares are fractional, so €20k and €40k give identical percentages. The broker's turnover tier changes that (see After costs).

**Signal rungs.** Borrowing the ladder's 8/13/21% rung ratios, a buy on an instrument that already has open lots can be scaled by how many are open: 1× for the first, 1.625× for the second, 2.625× for the third and later, resetting once all its lots are sold. Rungs come from repeat buy signals, not price drops; signals and exits are unchanged. H1 70/1500 from 2025, XIRR / max drawdown:

| Portfolio | Funding | Equal lots | Signal rungs | Rungs, max 3 open | Buy & hold |
|---|---|---|---|---|---|
| All | €20,000 | 16.5% / −18.3% | 17.4% / −18.0% | 16.0% / −18.0% | 17.1% |
| All | €500 a month | 20.4% / −14.8% | 24.7% / −17.3% | 18.9% / −17.0% | 17.9% |
| ETFs | €20,000 | 17.3% / −18.1% | 20.0% / −19.6% | 17.9% / −18.2% | 20.0% |
| ETFs | €500 a month | 16.9% / −15.1% | 24.9% / −16.1% | 19.6% / −17.1% | 20.9% |
| Stocks | €20,000 | 16.6% / −16.6% | 16.0% / −18.6% | 11.7% / −18.1% | 14.1% |
| Original 4 | €20,000 | 18.2% / −18.2% | 14.3% / −19.9% | 14.3% / −19.9% | 16.5% |
| Mix | €500 a month | 17.9% / −10.3% | 21.1% / −10.1% | 19.4% / −10.2% | 18.6% |

Across all 14 H1 runs (7 portfolios, both funding modes) and D1 over the 56 runs from 2017–2025 starts:

| | Beats equal lots | XIRR change | Drawdown change | Beats buy & hold |
|---|---|---|---|---|
| H1, signal rungs (14 runs) | 10 | +1.6 | 1.0 deeper | 10 (equal lots 6) |
| H1, max 3 open | 5 | −1.3 | 0.8 deeper | 4 |
| D1, signal rungs (56 runs) | 37 | +0.4 | 0.6 deeper | 28 (equal lots 24) |
| D1, max 3 open | 36 | +0.3 | 0.4 deeper | 29 |

- **Repeat signals mark persistent trends.** An instrument whose MA70 keeps turning up while lots are open is trending, so bigger later lots there beat a fresh entry elsewhere.
- **Deposits gain most** (3–8 points on H1), since each one funds the larger rungs. With a lump sum about twice as many signals are skipped for cash and results are mixed: ETFs +2.7, the original four −3.9.
- **On H1 the gain is in the fourth and later lots**, so capping at three open loses it; on D1, where few instruments hold more than three, the cap barely matters.
- **The evidence is thin.** H1 covers two years; D1, back to 2017, confirms the direction at +0.4 points.

**Funding the rungs.** With the account 95–97% invested, larger rungs are the first buys skipped: on H1 All with €20,000 only 47% of second-rung and 42% of later-rung signals are bought, against 72–76% at equal lots. Three ways to make room, all on top of signal rungs: a smaller base (every lot ÷ 1.6, so a full ladder costs about what equal lots do); a reserve (a first lot may not take cash below 10% or 20% of equity, which only rung 2+ may use); and selling the most profitable lot of another instrument (gain over 1%) when a rung 2+ is short, only if that covers it.

| | H1 XIRR | H1 beats equal | H1 drawdown | D1 XIRR | D1 beats equal | D1 drawdown | D1 beats buy & hold |
|---|---|---|---|---|---|---|---|
| Equal lots | 18.0% | | −16.1% | 12.4% | | −19.4% | 24 |
| Signal rungs | 19.6% | 10 of 14 | −17.1% | 12.8% | 37 of 56 | −20.0% | 28 |
| Smaller base | 19.0% | 9 | −16.0% | 12.2% | 25 | −19.0% | 23 |
| Reserve 10% | 19.9% | 9 | −16.8% | 13.3% | 38 | −19.2% | 30 |
| Reserve 20% | 21.7% | 12 | −16.4% | 13.0% | 29 | −20.3% | 24 |
| Sell best | 18.4% | 8 | −19.8% | 11.3% | 15 | −23.0% | 21 |

Averages over the 14 H1 runs from 2025 and the 56 D1 runs.

- **A reserve moves money from new positions to proven trends.** First-lot fills fall to 20–30% while rung fills rise to 56–89%, and the gain comes without deeper drawdowns: H1 All averages 23.6% with a 20% reserve against 18.4% at equal lots, D1 All 14.9% with 10% against 12.7%.
- **The best level differs by timeframe** (20% on H1, 10% on D1) and by start year (D1 All with 10% gains from 2017, 12.8% vs 10.0%, but trails from 2025), so treat it as approximate. The original four and the mix do not benefit.
- **A smaller base fills most rungs but shrinks every lot**, so the account ends up close to equal lots and gains less than plain rungs.
- **Selling winners to fund rungs cuts the best trends**: about 715 forced sales per H1 run, more tax and the deepest drawdowns. Only the original four on H1, with few lots to sell from, gain.

**Rungs only below earlier entries, and at most three.** Two restrictions on signal rungs, tested separately and together:

- **Below only:** "buy on every signal" is off, and a repeat buy happens only if the close is below the entry of every open lot of the instrument, so R3 < R2 < R1.
- **Max R3:** no buy once an instrument has three open lots.

The p50 background count follows the same rules, so lot sizes match the lots actually held. The earlier "max 3 open" test (Signal rungs) kept the uncapped count, which shrinks lots (H1 All, €20,000: 16.0% there, 17.5% here). Reserve 20% on H1 and 10% on D1. Average XIRR / max drawdown, how many runs beat buy & hold:

| | H1 (14 runs) | D1 (56 runs) |
|---|---|---|
| Equal lots | 18.0% / −16.1%, 6 | 12.4% / −19.4%, 24 |
| Signal rungs | 19.6% / −17.1%, 10 | 12.8% / −20.0%, 28 |
| Max R3 | 18.9% / −17.6%, 9 | 12.5% / −20.2%, 28 |
| Below only | 18.8% / −16.5%, 6 | 11.7% / −20.5%, 21 |
| Below only, max R3 | 18.2% / −17.0%, 8 | 11.9% / −20.9%, 22 |
| Rungs + reserve | 21.7% / −16.4%, 9 | 13.3% / −19.2%, 31 |
| Rungs + reserve, max R3 | 16.6% / −16.6%, 6 | 12.9% / −19.9%, 24 |
| Below only + reserve | 21.0% / −16.6%, 11 | 10.6% / −18.1%, 10 |
| Below only + reserve, max R3 | 17.4% / −16.0%, 5 | 10.9% / −18.4%, 13 |

- **Buying lower adds to falling instruments.**
  - On D1, below only trails signal rungs, and with a reserve it beats them in only 5 of 56 runs.
  - Few later rungs pass: R3 buys per D1 run drop from 26.7 to 5.7. The ones that pass buy into an instrument that has fallen below all its earlier entries.
  - Those lots sell only above their entry, so they hold the reserve that signal rungs spend on trends that keep rising.
  - On H1 it trails by 0.7–0.8 points.
- **The cap costs most with a reserve.** On H1, rungs with a 20% reserve drop from 21.7% to 16.6%: the gain is in the fourth and later lots of long trends, and the cap leaves the reserve holding back first lots. Without a reserve it costs 0.7 points on H1 and 0.3 on D1, where few instruments get past R3.
- **No combination beats uncapped signal rungs with a reserve.** With a reserve and the cap, below only edges ahead on H1 (17.4% against 16.6%, 10 of 14 runs), but both are well below the uncapped 21.7%, and on D1 it trails (10.9% against 12.9%).

**Skipping rungs far below R1** does nothing. A repeat buy is skipped when the close is more than 10, 15, 20 or 25% below the entry of the instrument's earliest open lot; the p50 count follows the rule. Average XIRR / max drawdown, runs that beat plain rungs:

| Skip below R1 by | H1 rungs | H1 rungs + 20% reserve | D1 rungs | D1 rungs + 10% reserve |
|---|---|---|---|---|
| Never | 19.6% / −17.1% | 21.7% / −16.4% | 12.8% / −20.0% | 13.3% / −19.2% |
| 10% | 18.9% / −17.0%, 4 of 14 | 21.4% / −15.8%, 5 | 12.6% / −19.8%, 22 of 56 | 13.5% / −19.2%, 16 |
| 15% | 19.2% / −17.0%, 4 | 21.1% / −16.1%, 4 | 12.6% / −20.0%, 14 | 13.3% / −19.5%, 12 |
| 20% | 19.4% / −17.1%, 6 | 21.5% / −16.4%, 4 | 12.6% / −19.8%, 9 | 13.3% / −19.5%, 8 |
| 25% | 19.3% / −17.1%, 3 | 21.5% / −16.4%, 4 | 12.7% / −19.8%, 10 | 13.3% / −19.4%, 10 |

Runs not counted as wins are mostly ties: they never had a rung that far down. On H1 the rule rarely fires (second rungs 395 → 386–393 a run). On D1 at 10% it removes about half the third and later rungs (26.7 → 11.8 a run) and moves the result by at most 0.2 points either way. The worst runs come from lots that fell after they were bought, not from rungs bought low.

### MA lengths

The surface is noisy: neighbouring settings often differ by a point or more, so a single best cell means little.

- **Full-period grid** (All 65, fast 53–159 × slow 10–1000, 4,583 settings): median +33.3%, range +21.5% to +48.0%; best 117/690.
- **Fit on 2025, test on 2026:** the rank correlation between the two years was −0.07 for All, 0.09 for ETFs and 0.06 for stocks. Picking the best 2025 setting did not predict 2026, so the choice rests on broad regions, not cells.
- **Longer slow MAs** (All 64, slow 100–3000): from 2026 the median return rose steadily with the slow MA, from about +12% at 300–500 to about +23% at 2300–3000, with fast around 70 best almost everywhere. Max drawdown stayed at −5% to −7%.
- **Fast below 53** (30–52) was worse at every slow length; **fast 250** was worse than 117/700 almost everywhere, with deeper drawdowns, because the sell rule then waits for long pullbacks.

Selected settings (return / max drawdown):

| Setting | All 64, from 2025 | All 64, from 2026 | Stocks only, 2026 | ETFs only, 2026 |
|---|---|---|---|---|
| 75/300 | +32.8% | +12.4% | +9.9% | +14.7% |
| 117/700 | +48.2% / −12.7% | +18.0% / −5.1% | +12.6% | +21.1% |
| 70/1500 | +38.9% / −18.2% | +24.0% / −6.4% | +25.4% | +19.7% |
| 145/3000 | (warm-up) | +23.2% / −6.3% | +24.8% | +20.3% |
| Buy & hold | about +38% | +16.5% | +13.3% | +18.7% |

70/1500 was chosen: in 2026 it beats 75/300 and 117/700 on the full and stock portfolios with similar drawdowns, and its 1,502-bar warm-up (about 167 trading days at 9 bars a day) still leaves all of 2025 usable. 145/3000 does as well in 2026 but needs a warm-up into mid-2025. On NESTE alone 117/700 is best; 70/1500 had a −40% drawdown there, so the setting is a portfolio choice, not a per-instrument one.

**Fast MA with the current sizing.** The tests above used equal lots on H1 only. With slow fixed at 1500, fast 30–140 on the 14 H1 and 56 D1 runs; reserve 20% on H1 and 10% on D1. Average XIRR / max drawdown:

| Fast | H1 equal | H1 rungs | H1 rungs + reserve | D1 equal | D1 rungs | D1 rungs + reserve |
|---|---|---|---|---|---|---|
| 30 | 14.1% / −16.5% | 15.3% / −17.9% | 14.1% / −18.1% | 11.6% / −21.8% | 11.8% / −21.7% | 11.0% / −22.4% |
| 50 | 14.9% / −16.3% | 15.9% / −16.5% | 13.8% / −15.3% | 11.0% / −20.4% | 10.6% / −20.6% | 10.2% / −19.7% |
| 70 | 18.0% / −16.1% | 19.6% / −17.1% | 21.7% / −16.4% | 12.4% / −19.4% | 12.8% / −20.0% | 13.3% / −19.2% |
| 100 | 16.9% / −16.1% | 18.7% / −17.6% | 17.3% / −16.4% | 13.3% / −22.6% | 13.7% / −22.4% | 12.1% / −21.9% |
| 140 | 16.9% / −13.8% | 17.4% / −15.6% | 16.8% / −14.5% | 10.9% / −26.0% | 11.9% / −23.6% | 11.3% / −22.8% |

- **70 holds on H1** in every setup; no other length beats it in more than 7 of 14 runs. 140 has the shallowest drawdowns for 1–5 points less return.
- **The H1 peak with a reserve is partly fitted.** 21.7% against 17.3% at 100 is too sharp for a noisy surface, and both 70/1500 and the 20% reserve were chosen on this data.
- **On D1 without a reserve, 100 does slightly better**: equal lots +0.9 points, beating 70 in 36 of 56 runs and buy & hold in 30 against 24, in every start year but 2025 (a tie). It sells later in pullbacks, so drawdowns are about 3 points deeper and the worst run goes from −43.1% to −48.7%. With a reserve 70 is best.
- **Short fast MAs lose everywhere**: 30 and 50 trade more (H1 equal lots: 2,907 buys at 30 against 1,849) and sell on ordinary pullbacks. **140 is unsafe on D1**: the original four with equal lots fell about 90% from 2017 and 2020.

### Warm-up artefacts

A result is only meaningful once every instrument has finished its warm-up and the background run has history.

- With slow ≥ about 2000 H1 bars, instruments join between spring and autumn 2025, early lots are huge and buy & hold changes with the setting. Examples: 117/2200 showed a −42% drawdown; slow 2800 took a median of 146 trades.
- BY6.F (BYD) has a longer Frankfurt session, so with long slow MAs it warmed up months before the XETRA stocks and took two thirds of the stock portfolio in February 2025. It was removed.
- When the first signal arrives before the background run has 30 days of history, p50 is 1 and that lot takes the whole account. A D1 test at 16/220 showed +120% because Alibaba was that first lot.

### Universe

- ETFs on the same base or index (WTEH vs SXRS, 6PSA vs QDVI, VUAA vs SXR8, QDVF vs XUEN, XUHC vs QDVG, IS0E vs ETLX) are kept once, so overlapping exposure doesn't get double lot slots. IWDA stays next to VWCE, as SXR8 does, because All-World adds emerging markets.
- Thin listings (fewer than five H1 bars a day) were dropped: a 1500-bar MA there spans years, not months.
- **Crypto ETNs were tested and excluded.** Metals & crypto alone returned −18.6% (−38.3% drawdown, buy & hold −11.7%); Ethereum, Solana, Bitcoin and XRP lots bought near the highs were held through the falls, and the full portfolio dropped from +39.6% to +27.3%. **Metals were moved out of the main universe.** Alone they trail buy & hold (+7.4% vs +18.3% from 2025 after a flat 10% tax). Removing them from All 96 lifted 70/1500 from +31.8% to +34.7% from 2025 and from +15.9% to +21.1% in 2026 (10% tax), more than it lifted buy & hold (+1.5 and +2.5 points). A metals-only MA grid from 2026 had no stable best region: the top cell (300/900, +11.3%) sat among losing neighbours and half the settings trailed buy & hold.

### Where it works

70/1500 from 2025 with €200 top-ups:

| Portfolio | Return | Buy & hold |
|---|---|---|
| All 89 | +39.6% | +36.5% |
| ETFs only (45) | +42.1% | +43.1% |
| Stocks only (44) | +41.7% | +29.8% |
| Calm half (32) | +27.5% | +29.8% |
| Volatile half (32) | +51.4% | +45.6% |
| Volatile half stocks (13) | +52.5% | +26.1% |

The halves split the original 64 by daily-close volatility, which is hindsight. The strategy adds value on stocks and on volatile instruments, mostly by avoiding big losers (NKE, UNH, 9MD); on ETFs and calm instruments it gives back trend by selling winners on small dips. On a low-volatility mix of 5 ETFs and 5–20 stocks, trading the stocks and simply holding the ETFs did better than trading both; with 20 low-volatility stocks and nothing else, 70/1500 made +27.6% in 2026 against +17.1% for buy & hold.

### Region portfolios

Four EUR portfolios on the page: US and EU solid ETFs and stocks. A first version took the 10 least volatile by 2022–2024 closes from names already on the page; volatility alone let UnitedHealth in, and on D1 from 2025 a single ramp lot of it (two-thirds of the account) took the US stocks to −44%. They now come from `tools/solid_filter.mjs`, which picks from the 185 EUR names in the local databases (`tools/universes/solid-pool.csv`) using only closes before the selection date:

- **Eligible:** at least 1,502 D1 bars before the date, so the 1500-day MA can trade from the start (with fewer, a pick holds its share as idle cash, in the strategy and in buy & hold, until about six years after its data begins); metrics over up to 10 years and at least 3, no gap over 30 days, under 10% repeated closes (illiquid or badly fed listings read as calm), first 20 bars dropped (listings often open with misprints). EU stocks are EU-domiciled; pan-European ETFs count as EU.
- **Gates:** drop the worst quarter of each pool by Ulcer index and by longest time under water as a share of the window. Both are length-neutral, so a 3-year and a 10-year history compete fairly.
- **Score:** mean rank of Ulcer index, share of rising 12-month windows, downside volatility and time under water; volatility breaks ties. Past return is left out.
- **Picks:** up to 10, one ETF per index family (an index with its screened and ESG variants; same-stock listings caught by weekly correlation above 0.97), at most 2 sector and 3 single-country ETFs, at most 3 stocks per sector (labels in the pool file). Index membership is not used: today's lists would leak survivors into earlier selections.

Walk-forward on D1, a new selection before each start (2017, 2020, 2022, 2025), to 2026-12-03, default settings. Compared with volatility-only picks under the same rules and with every eligible name in the pool. The MA requirement leaves three runs with under 5 picks, because most US data in the databases starts in 2014: US ETFs from 2017 and 2020 (2 each) and US stocks from 2017 (Tesla alone). Averages over the other 13 runs with €20,000, XIRR / max drawdown:

| Selection | Strategy | Buy & hold | Strategy beats volatility-only | Profit, 13 runs (strategy / buy & hold) |
|---|---|---|---|---|
| Score | 11.1% / −24.1% | 13.5% / −28.4% | 12 of 13 | €185k / €297k |
| Volatility only | 8.7% / −22.6% | 12.1% / −26.8% | | €149k / €266k |
| Whole pool | 12.0% / −23.4% | 16.1% / −28.8% | 13 of 13 | €205k / €339k |

With €500 a month the order is the same (strategy 13.9 / 11.7 / 12.9%, buy & hold 16.5 / 15.2 / 18.8%).

- **The score picks better solid names than volatility.** It beats volatility-only in 12 of 13 runs for the strategy and 10 for buy & hold, by 2.4 and 1.4 points a year, at average drawdowns about 1.5 points deeper. In the 2025 US stock lists, volatility-only takes Verizon and Pfizer where the score takes Alphabet and Apple; the other eight are the same.
- **"Solid" costs return against the whole pool.** Holding every eligible name returns 2.6 points a year more than the score picks and 4.0 more than volatility-only, for average drawdowns 0.4–2.0 points deeper. The filter buys a slightly calmer ride, not a better one.
- **Still trails holding.** The strategy beats buy & hold of its own picks in 3 of 13 runs (score), 1 (volatility), 1 (pool).
- **Small pools are not solid.** US stocks from 2020 have only 6 eligible names, mostly large tech (Microsoft, Alphabet, Amazon, Meta, Tesla), and both picks fall about 50%.
- **Runs from 2025 with the current lists (as on the page):** US ETFs 10.2% / −17.0%, EU ETFs 14.9% / −14.9%, US stocks 19.4% / −16.2%, EU stocks 16.8% / −9.4% (buy & hold 13.9%, 21.0%, 8.5%, 16.5%). UnitedHealth is no longer picked. Without the MA requirement the EU ETFs included health care and energy ETFs with D1 data only from late 2020, which could not trade until October–November 2026.
- **Limits.** The pool holds only instruments still listed in 2026, so names that collapsed and were delisted are missing, flattering every selection about equally. Of the new instruments, 8 have H1 data (from Aug–Oct 2024 to 2026-12-03), so on H1 the US and EU ETF portfolios hold 6 and 4.

### Solid mix

One portfolio of 20 from the same filter, with ETFs and stocks of both regions ranked together under the same gates, score and caps instead of four pools of 10. It takes only the 104 pool names with H1 data, so H1 and D1 hold the same members. Selected with data to the end of 2024: 12 ETFs (8 US, 4 EU) and 8 stocks (3 US, 5 EU). Six of the 20 are not in any of the four region lists. €20,000, default settings, to 2026-12-03, XIRR / max drawdown:

| From | D1 strategy | D1 buy & hold | H1 strategy | H1 buy & hold |
|---|---|---|---|---|
| 2025 | 17.2% / −15.0% | 16.7% / −22.1% | 15.8% / −19.9% | 20.0% / −12.0% |
| 2026 | 22.9% / −10.0% | 21.7% / −9.8% | 17.1% / −9.4% | 19.9% / −9.7% |

- **On D1 it beats holding its own picks** from both starts, with about 7 points less drawdown from 2025, where the four region portfolios beat holding only for US and EU stocks.
- **H1 from 2025 is not comparable.** Half the members have H1 data only from Aug–Oct 2024, so their 1500-bar MA is ready only in April–June 2025. Until then their share sits as idle cash in both the strategy and buy & hold, which is why H1 buy & hold missed most of the April 2025 drop. From 2026 all 20 trade from the start on both timeframes.
- **The selection has no walk-forward.** Earlier selection dates would be limited to names that have H1 data today.

### D1 checks

A daily version is a different, slower strategy, not a cheaper copy. On All 96 with daily closes:

- D1 SMA 8/167 (the 70/1500 window in days) made +35.4% from 2025 and +12.8% in 2026, against +37.6% and +19.4% for H1 70/1500 and +13.5% for buy & hold in 2026. It takes about 60% fewer trades; the H1 edge comes largely from intraday profit-taking.
- A grid of fast 3–20 × slow 20–330 days against the matching H1 lengths (× 9) had a rank correlation of 0.55 in 2026 and D1 beat H1 in 105 of 576 settings.
- Requiring one rise instead of two (MA[t] > MA[t−1]) improved D1 8/167 to +39.2% from 2025 and +14.1% in 2026.
- Year by year 2022–2026 on Yahoo daily data, one-rise D1 8/167 had a shallower drawdown than buy & hold in 14 of 15 group-years and lost 2–8 points less in 2022. It beat buy & hold on stocks in 4 of 5 years, on ETFs only in 2022, and lagged after the 2025 V-shaped recovery. The volatile half beat buy & hold over the five years (+84.1% vs +80.4%) and the calm half did not (+43.7% vs +45.7%).

### SMA 70/1500 on daily closes

The same lengths in days rather than hours, run through the page's own engine (rules, XEON parking, p50 sizing, tax and fees unchanged) with the H1 bars replaced by split-adjusted daily closes, so the slow MA spans about six years. Daily data ends 2026-12-03, and the H1 comparison is cut there too. Six of the seven metal ETCs have no daily history, so the mix runs without silver on both timeframes. An instrument joins once it has 1,502 daily closes, and buy & hold buys it at that point, so the longer runs start with the instruments that have the longest history.

From 2025, €20,000 start (XIRR / time-weighted max drawdown; buy & hold XIRR):

| Portfolio | D1 strategy | D1 B&H | H1 strategy | H1 B&H |
|---|---|---|---|---|
| All (89) | 19.0% / −13.6% | 16.4% | 18.1% / −18.3% | 18.6% |
| ETFs | 25.4% / −13.2% | 17.9% | 18.5% / −18.1% | 21.3% |
| Stocks | 10.4% / −13.2% | 14.9% | 18.2% / −16.6% | 15.8% |
| Half | 13.5% / −14.9% | 15.2% | 13.3% / −19.8% | 15.0% |
| Volatile half | 26.1% / −17.8% | 17.8% | 20.6% / −16.8% | 23.1% |
| Original 4 | 11.2% / −11.2% | 18.6% | 19.3% / −18.2% | 20.1% |
| Weighted mix | 18.3% / −11.5% | 16.8% | 16.2% / −15.3% | 18.7% |

Longer D1 runs, €20,000 start (strategy XIRR vs buy & hold XIRR; max drawdown on All):

| From | All | ETFs | Stocks | Volatile half | Mix | All drawdown, strategy vs B&H |
|---|---|---|---|---|---|---|
| 2022 | 8.6 vs 9.9 | 11.1 vs 9.8 | 9.1 vs 9.9 | 13.9 vs 10.9 | 9.6 vs 11.0 | −16.6% vs −14.6% |
| 2020 | 9.9 vs 11.3 | 10.4 vs 8.3 | 8.7 vs 13.8 | 10.1 vs 11.3 | 9.7 vs 10.5 | −19.5% vs −20.3% |
| 2017 | 10.0 vs 10.9 | 6.6 vs 6.6 | 10.7 vs 14.0 | 13.8 vs 11.4 | 8.1 vs 9.5 | −34.4% vs −22.3% |

- **2025–26 favours D1.** It beats its buy & hold in 4 of 7 portfolios against 1 of 7 for H1, with shallower drawdowns in 6 of 7 (by 3–7 points), while taking a fraction of the trades (212 lots on All against 3,242).
- **Over longer periods it does not hold up.** Across 7 portfolios, 4 start years and both funding modes (€20,000 lump sum, €0 plus €500 a month), D1 beats buy & hold in 24 of 56 runs, with one tie. ETFs win 7 of their 8 runs plus the tie; stocks lose all 8 and the mix 7 of 8.
- **Drawdowns grow with the history.** From 2017 All, ETFs and both halves fell 28–35% against 15–22% for buy & hold, and the volatile half from 2020 fell 43% against 15%.
- **Cash limits it.** Often more than half the signals are skipped for lack of cash (1,319 skipped against 749 taken on All from 2017), so results depend on which signals happen to be funded.

Halving both lengths to 35/750 days, same setup (strategy XIRR vs its buy & hold XIRR, €20,000 start):

| From | Portfolio | 35/750 | B&H | 70/1500 | B&H |
|---|---|---|---|---|---|
| 2025 | All | 15.9% | 18.1% | 19.0% | 16.4% |
| 2025 | ETFs | 12.6% | 20.8% | 25.4% | 17.9% |
| 2025 | Volatile half | 15.8% | 22.1% | 26.1% | 17.8% |
| 2022 | All | 10.1% | 11.0% | 8.6% | 9.9% |
| 2020 | All | 10.0% | 12.7% | 9.9% | 11.3% |
| 2017 | All | 10.4% | 14.3% | 10.0% | 10.9% |
| 2017 | Stocks | 10.4% | 17.9% | 10.7% | 14.0% |
| 2017 | Volatile half | 8.8% | 13.7% | 13.8% | 11.4% |

- **It almost never beats holding.** 35/750 beats its buy & hold in 2 of 56 runs, both on the original four (from 2017 and 2022) where holding made only 8.4% and 3.7% a year.
- **Against 70/1500 it wins 16 of 56.** It is slightly ahead on All from 2017, 2020 and 2022, but well behind on ETFs, the volatile half and the original four, and from 2025 with a lump sum it trails everywhere except stocks.
- **Drawdowns are shallower than holding from 2022 and 2025, deeper from 2020:** All fell 34% against 25% and the volatile half 40% against 20%.
- **The buy & hold baselines differ between the two settings.** The slow MA warms up after about three years of daily data instead of six, so instruments join, and are bought for buy & hold, earlier; comparing the two strategies' own returns avoids that.

Other lengths on D1 from 2025, same setup (XIRR; max drawdown on All). The last row holds every instrument from the first day, so it is the same baseline for every setting:

| D1 fast/slow | All | ETFs | Stocks | Half | Volatile half | Mix | All drawdown |
|---|---|---|---|---|---|---|---|
| 8/167 | 17.8 | 18.3 | 13.7 | 13.7 | 18.0 | 14.7 | −15.8% |
| 10/50 | 13.5 | 14.8 | 7.9 | 11.0 | 9.1 | 12.6 | −15.0% |
| 20/100 | 15.9 | 15.8 | 12.9 | 13.1 | 21.8 | 15.2 | −16.1% |
| 20/200 | 18.9 | 17.1 | 14.9 | 13.7 | 22.2 | 15.6 | −15.2% |
| 50/200 | 14.3 | 15.5 | 9.6 | 11.8 | 24.3 | 15.7 | −18.4% |
| 20/300 | 17.8 | 15.5 | 13.1 | 14.0 | 20.0 | 15.0 | −14.7% |
| 35/300 | 14.5 | 11.9 | 10.0 | 9.1 | 19.1 | 11.2 | −16.7% |
| 50/500 | 15.8 | 17.1 | 11.9 | 13.0 | 20.9 | 14.8 | −16.6% |
| 35/750 | 15.9 | 12.6 | 10.7 | 9.1 | 15.8 | 12.4 | −13.4% |
| 70/750 | 18.3 | 23.6 | 6.0 | 13.3 | 21.2 | 16.8 | −14.6% |
| 100/1000 | 16.4 | 18.9 | 12.4 | 13.1 | 18.1 | 13.8 | −17.7% |
| 70/1500 | 19.0 | 25.4 | 10.4 | 13.5 | 26.1 | 18.3 | −13.6% |
| 100/1500 | 15.4 | 19.1 | 14.4 | 14.0 | 23.4 | 14.9 | −17.0% |
| H1 70/1500 | 18.1 | 18.5 | 18.2 | 13.3 | 20.6 | 16.2 | −18.3% |
| Buy & hold, all from day one | 18.2 | 21.0 | 15.3 | 15.5 | 22.5 | 18.5 | |

- **70/1500 is the best daily setting, but not robustly.** Against the common baseline it wins on All, ETFs and the volatile half and loses on the other three; no other daily setting wins more than 2 of 6. Its own buy & hold is lower (16.4% on All) because 14 of the 89 instruments lack six years of history and join late.
- **Next best are 20/200 and 70/750.** 20/200 roughly ties holding on All with a shallower drawdown; 70/750 is strong on ETFs and weak on stocks.
- **Short lengths do worst.** 10/50, 35/300 and 35/750 trail holding everywhere.
- **Stocks favour H1.** H1 70/1500 makes 18.2% on stocks against at most 14.9% for any daily setting, while daily 70/1500 leads on ETFs, the volatile half and the mix.

Entries per trading day for 70/1500, from 2025 to 2026-12-03, €20,000 start (about 490 trading days):

| Portfolio | H1 lots | H1 per day | H1 days with entries | D1 lots | D1 per day | D1 days with entries |
|---|---|---|---|---|---|---|
| All | 3,242 | 6.6 | 453 | 212 | 0.43 | 145 |
| ETFs | 1,718 | 3.5 | 395 | 104 | 0.21 | 79 |
| Stocks | 1,537 | 3.1 | 426 | 198 | 0.40 | 152 |
| Half | 1,055 | 2.2 | 322 | 65 | 0.13 | 55 |
| Volatile half | 1,158 | 2.4 | 388 | 39 | 0.08 | 38 |
| Original 4 | 134 | 0.27 | 111 | 18 | 0.04 | 17 |
| Weighted mix | 2,682 | 5.5 | 466 | 274 | 0.56 | 182 |

- **H1 trades almost daily, D1 occasionally.** On All, H1 opens lots on 92% of trading days (median 6, peak 29), D1 on 29% (median 1, peak 6), 8–30× fewer lots across portfolios.
- **D1 entries come in bursts.** On All its busiest months took 23–26 lots and April 2025 took none, while H1 never opened fewer than 46 in a month. Most of H1's extra lots are small re-entries into the same trends, which is why it runs out of cash so often.

Calendar years on a €40,000 account (one run from 2025-01-02 to 2026-12-03, no top-ups; return / max drawdown within the year). Buy & hold is the H1 page's, which holds every instrument from the first day:

| | 2025 | 2026 (to Dec 3) | Total | Lots |
|---|---|---|---|---|
| Buy & hold All | 17.4% / −16.6% | 18.0% / −8.5% | 38.6% | |
| Buy & hold ETFs | 20.2% / −18.8% | 20.5% / −11.7% | 44.8% | |
| Buy & hold Stocks | 14.7% / −15.5% | 15.5% / −7.6% | 32.5% | |
| Buy & hold Half | 10.0% / −15.1% | 18.9% / −6.1% | 30.7% | |
| Buy & hold Volatile half | 25.6% / −19.2% | 18.6% / −16.8% | 49.0% | |
| Buy & hold Mix | 17.0% / −15.4% | 18.7% / −7.2% | 38.9% | |
| H1 Half | 1.9% / −19.8% | 22.9% / −5.0% | 25.3% | 1,041 |
| H1 Volatile half | 18.1% / −15.8% | 19.8% / −13.5% | 41.6% | 1,158 |
| D1 All | 21.2% / −13.6% | 15.1% / −11.0% | 39.5% | 212 |
| D1 ETFs | 29.2% / −13.2% | 19.4% / −12.0% | 54.3% | 104 |
| D1 Stocks | 4.4% / −13.2% | 14.7% / −5.6% | 19.7% | 198 |
| D1 Mix | 19.7% / −11.5% | 15.4% / −8.7% | 38.1% | 274 |

- **Only D1 on ETFs beats holding over the two years.** D1 All and Mix match it with drawdowns 3–4 points shallower; H1 on the volatile half trails it by 7 points with a shallower drawdown; H1 Half and D1 Stocks trail on both.
- **The timeframes alternate.** D1 on All, ETFs and Mix led in the 2025 crash-and-recovery year; H1 lagged it and then beat holding in 2026's steady rise.
- **Two years is too short to choose between them.** From 2017, daily drawdowns reached 28–35% against 15–22% for holding.

D1 is the calmer way to run the strategy, not a safer one:

- **Less to manage.** About 2 entries a week against 6 a day on All, no broker fees (on the €40,000 account H1 on ETFs crossed €100,000 monthly turnover in 7 months and paid €1,290; at €20,000 neither timeframe pays any), far fewer signals skipped for cash (308 against 1,135 on the €40,000 account), and signals form at the daily close, so nothing needs watching intraday.
- **Shallower drawdowns only in 2025–26.** 3–7 points better than H1 in 6 of 7 portfolios, but from 2017 the daily runs fell 28–35% against 15–22% for holding, and 43% on the volatile half from 2020. H1 data starts in 2024, so H1 cannot be compared over those periods.
- **Concentrated.** Few, long-held lots make each instrument matter more, and which signals get funded is partly chance.
- **Best on ETFs.** They are the only portfolio that holds up over the longer daily runs (7 of 8 plus a tie) and lead 2025–26; stocks trail holding in both years.

A faster exit, selling when MA30 rather than MA70 falls two days running (entry and the above-entry condition unchanged), is worse. Over the 56 runs below it averages 10.7% XIRR against 12.4% and a −17.2% drawdown against −19.4%, beats the current exit in 12 and buy & hold in 11 (against 24). It loses most where the current exit is strongest: −4.4 points a year on the volatile half and −2.8 on ETFs (from 2025, 26.1% → 11.5% and 25.4% → 15.2%). Only the original four (5 of 8 wins) and the mix (3 of 8) gain, mostly through drawdowns 7–12 points shallower from 2017; All and ETFs from 2017 still fall about a third.

Selling on momentum loss rather than on a falling MA70 does not help. A simple MA's daily change is (P[t] − P[t−n]) / n, so the slope S and its change A = S[t] − S[t−1] are known each day; momentum loss here is S > 0 with A < 0 for three days running. Lots still sell only above their entry, and the two-falling-days rule stays as a backstop. Over the same 56 runs (7 portfolios, from 2025, 2022, 2020 and 2017, €20,000 lump sum and €0 plus €500 a month, to 2026-12-03):

| | Current exit | Sell half on momentum loss | Sell all on momentum loss |
|---|---|---|---|
| Average XIRR | 12.4% | 11.2% | 9.6% |
| Average max drawdown | −19.4% | −18.5% | −17.7% |
| Beats the current exit | | 14 of 56 | 7 of 56 |
| Beats buy & hold | 24 of 56 | 16 of 56 | 7 of 56 |
| Lots per run | 330 | 431 | 566 |

- **Selling half is close only on ETFs.** It wins 5 of 8 ETF runs at −0.4 points a year with drawdowns 2 points shallower; on All and the mix it costs 0.1–0.2 points but wins only 3 of 8, and it loses every stock and Half run.
- **Selling everything trades return for drawdown.** From 2017 it cuts the drawdown on All from −34% to −21% and on stocks from −32% to −16%, but costs 2–3 points a year, and from 2025 the volatile half falls from 26.1% to 4.6%.
- **Early sales cut good trends.** The freed cash funds 30–70% more lots, and those re-entries do worse than the trends they replace. The volatile half's 43% drawdown from 2020 is unchanged under all three exits.

Selling when the close drops below MA70, instead of waiting for MA70 itself to fall twice, is worse too. Same grids, equal lots:

| | Beats current | XIRR change | Drawdown change | Beats buy & hold |
|---|---|---|---|---|
| H1, close < MA70, above entry | 0 of 14 | −4.1 | 1.1 shallower | 1 (current 6) |
| H1, close < MA70, any price | 0 of 14 | −15.1 | 13.0 shallower | 0 |
| D1, close < MA70, above entry | 13 of 56 | −1.6 | 1.6 shallower | 11 (current 24) |
| D1, close < MA70, any price | 2 of 56 | −5.2 | 7.7 shallower | 2 |

- **Ordinary pullbacks cross MA70 while it keeps rising**, so the earlier sale cuts winners: the average closed lot on D1 ETFs from 2025 falls from +11.4% to +8.1%, and the volatile half loses 6.5 points a year on H1. Waiting for MA70 to turn is what lets trends run.
- **At any price it repeats the sell-on-every-signal failure**: H1 All ends at 0% a year, and D1 All from 2017 trades a −34% drawdown for −14% at 4.2% a year instead of 10.0%.
- Only the original four on D1 gain (5 of 8 runs, +0.5 points), as with the other faster exits.

Loosening the above-entry rule by 1% fails both ways it can be read. Selling on the signal also when a lot is down more than 1% (only lots between −1% and 0% wait) is close to selling at any price; selling when the lot is above −1% instead of above entry lets lots leave with small losses while deep losers still wait:

| | Beats current | XIRR change | Drawdown change | Beats buy & hold |
|---|---|---|---|---|
| H1, also sell below −1% | 0 of 14 | −12.6 | 13.0 shallower | 1 (current 6) |
| H1, sell above −1% | 1 of 14 | −5.5 | 6.4 shallower | 2 |
| D1, also sell below −1% | 2 of 56 | −3.7 | 3.8 shallower | 4 (current 24) |
| D1, sell above −1% | 13 of 56 | −0.5 | 0.5 shallower | 23 |

The first locks in 2,195 losing lots on H1 All (−€5,143) and falls to 4.3% a year. The second still costs 5.5 points on H1, where the frequent signal sells lots for about −0.5% that would have recovered (2,326 small losses on All), and does nothing for stuck losers on D1, which sit far below −1%.

A loss cut does help on D1. On top of the normal exit, every lot of an instrument is sold, at a gain or a loss, once MA70 closes below a longer MA. Same 56 D1 runs and the 14 H1 runs from 2025, equal lots:

| Cut when MA70 < | H1 beats current | H1 XIRR / drawdown change | D1 beats current | D1 XIRR change | D1 drawdown change | D1 beats buy & hold |
|---|---|---|---|---|---|---|
| no cut | | | | | | 24 |
| MA1500 | 1 of 14 | −6.6 / 4.2 shallower | 19 of 56 | −0.3 | 1.6 shallower | 23 |
| MA1000 | 1 of 14 | −8.5 / 6.1 shallower | 21 of 56 | −0.1 | 1.9 shallower | 32 |
| MA750 | 0 of 14 | −8.3 / 7.1 shallower | 25 of 56 | +0.1 | 2.3 shallower | 32 |
| MA500 | 0 of 14 | −11.6 / 9.7 shallower | 18 of 56 | −0.6 | 2.6 shallower | 26 |
| MA400 | 0 of 14 | −12.6 / 10.4 shallower | 16 of 56 | −0.9 | 1.3 shallower | 23 |
| MA300 | 0 of 14 | −12.5 / 11.1 shallower | 17 of 56 | −1.2 | 2.4 shallower | 21 |

D1, €20,000 start (XIRR / max drawdown):

| Run | No cut | MA1000 | MA750 | MA500 |
|---|---|---|---|---|
| All from 2025 | 19.0% / −13.6% | 20.4% / −12.2% | 20.4% / −11.7% | 21.2% / −11.6% |
| All from 2022 | 8.6% / −16.6% | 10.7% / −14.1% | 11.9% / −15.0% | 9.4% / −15.1% |
| All from 2020 | 9.9% / −19.5% | 11.9% / −17.2% | 12.4% / −16.9% | 12.2% / −15.9% |
| All from 2017 | 10.0% / −34.4% | 10.3% / −23.9% | 10.5% / −24.7% | 9.6% / −24.5% |
| ETFs from 2025 | 25.4% / −13.2% | 23.7% / −13.2% | 22.4% / −12.8% | 22.8% / −12.6% |
| ETFs from 2017 | 6.6% / −35.2% | 7.4% / −19.6% | 7.1% / −23.7% | 6.3% / −25.0% |

- **MA750 is the best D1 cut.** Return is unchanged on average, drawdowns are 2.3 points shallower, and it beats buy & hold in 32 runs against 24. MA1000 is close.
- **The gain is on All and the volatile half.** At MA750 All with a lump sum improves in every start year (+1.6 points on average across both funding modes) and its 2017 drawdown falls from −34% to about −24%; ETFs, stocks and the mix lose 0.8–1.3 points, though ETFs from 2017 still see their drawdown cut from −35% to −24% (cheaper with MA1500 or MA1000).
- **Shorter cuts hurt stocks** (−3 to −4 points at MA300–500), where ordinary pullbacks trigger them.
- **On H1 every cut fires too often:** about 310 lots a run at MA1500 and 600–1,200 at the shorter lengths. Entry only needs MA70 above MA1500, so with a shorter cut MA a lot can be cut right after it is bought.

A trailing stop does not help either. On top of the normal exit, once a lot's best close is a target gain above entry, it is sold when its gain falls back by a given share of that best gain (target 10%, giveback 50%: a lot that peaked at +18% is sold at +9%). Average XIRR, H1 / D1, same grids, equal lots (current 18.0% / 12.4%):

| Target \ giveback | 20% | 30% | 40% | 50% | 60% | 70% | 80% | 90% |
|---|---|---|---|---|---|---|---|---|
| 5% | 15.1 / 9.7 | 16.2 / 10.2 | 16.4 / 9.9 | 16.5 / 10.9 | 16.8 / 10.3 | 17.4 / 11.2 | 17.4 / 11.1 | 17.4 / 10.9 |
| 8% | 16.6 / 11.1 | 17.1 / 10.7 | 17.9 / 10.0 | 17.8 / 10.9 | 17.7 / 10.6 | 17.7 / 11.1 | 17.8 / 11.0 | 17.7 / 11.3 |
| 10% | 17.3 / 11.2 | 17.6 / 11.0 | 18.5 / 10.4 | 18.0 / 10.9 | 18.0 / 10.6 | 18.0 / 11.4 | 18.0 / 11.5 | 17.9 / 11.8 |
| 14% | 17.8 / 12.1 | 18.0 / 11.6 | 18.4 / 10.8 | 18.3 / 11.2 | 18.3 / 11.1 | 18.1 / 11.8 | 18.0 / 12.0 | 18.0 / 12.2 |
| 20% | 18.2 / 11.6 | 18.4 / 11.5 | 18.3 / 11.4 | 18.2 / 11.4 | 18.2 / 11.1 | 18.0 / 12.0 | 18.0 / 12.3 | 18.0 / 12.3 |

- **H1 barely moves.** Most lots leave through the normal exit before reaching the target. The best cell (10% / 40%, 9 of 14 wins) sits between 17.6 and 18.0, so it is likely noise; 14% with 40–60% giveback gains 0.3–0.4 points. Drawdowns do not change.
- **D1 loses in every cell.** D1 lots are held for months, and the stop sells winners during pullbacks the normal exit rides out, leaving the money in XEON until the next signal. Low targets cut average drawdown by up to 2.6 points (5% / 50–70%: −16.8% against −19.4%) at a cost of 1.2–2.1 points a year. The volatile half loses most (10% / 50%: from 2025 with €20,000, 26.1% → 10.1%). The worst run stays at −43.1% (volatile half from 2020), whose lots fell without ever reaching a target.
- The looser the stop, the closer to the current result: profits come from the few long winners the stop cuts short.

A profit bar that grows with time held helps on D1 but not with rungs on H1. Instead of the above-entry condition, the normal exit sells only if the gain net of both fees, before tax, is at least 1% for every 30 days held (pro rata: 3% after 90 days). With equal lots each lot is judged on its own. With rungs the instrument's open lots count as one ladder from its first entry, and they are sold together, losing lots included, or not at all. The p50 count is unchanged. Same grids; reserve 20% on H1 and 10% on D1. Average XIRR / max drawdown:

| | Current | With time-scaled bar | Beats current | Beats buy & hold (current → bar) | Lots sold per run |
|---|---|---|---|---|---|
| H1 equal lots | 18.0% / −16.1% | 18.4% / −16.8% | 11 of 14 | 6 → 8 | 1,735 → 1,213 |
| H1 rungs | 19.6% / −17.1% | 16.8% / −19.0% | 4 of 14 | 10 → 8 | 1,179 → 471 |
| H1 rungs + reserve | 21.7% / −16.4% | 16.9% / −17.9% | 4 of 14 | 9 → 8 | 949 → 265 |
| D1 equal lots | 12.4% / −19.4% | 13.6% / −20.6% | 48 of 56 | 24 → 34 | 284 → 143 |
| D1 rungs | 12.8% / −20.0% | 14.1% / −21.0% | 45 of 56 | 28 → 36 | 224 → 82 |
| D1 rungs + reserve | 13.3% / −19.2% | 13.7% / −20.6% | 29 of 56 | 31 → 35 | 192 → 53 |

- **On D1 it lets trends run.** Small sales after long holds stop, so about half as many lots are sold and the money stays in instruments that keep trending: +1.2 points a year with equal lots and +1.3 with rungs, beating buy & hold in 8–10 more runs. Drawdowns deepen by about a point; the worst run with equal lots goes from −29.5% to −51.0% (volatile half from 2017, €20,000), at about the same return.
- **On H1 a ladder ties up cash.** A whole ladder rarely clears the bar, so lots stay open and buys fall (All, €20,000, rungs: 2,229 → 834). With €500 a month rungs lose in all 7 runs (−4.1 points, −7.5 with the reserve): rungs on H1 gain from quick sales recycling cash into new signals. Equal lots gain 1.5 points with deposits and lose 0.7 with a lump sum.
- **The reserve already does most of it on D1.** With rungs and a reserve the bar adds only 0.4 points, beating the current exit in 29 of 56 runs.
- Not separated: whether the ladder grouping or the time scaling costs the rungs on H1.

About 28% of buy signals come with the close below MA70 (1,231 of 4,421 on H1 from 2025, 829 of 2,873 on D1 from 2000): the MA turns up because the close dropping out of the window is lower still, typically on a bounce. Skipping them does not help. They are weaker but safer lots, closing at +1.5% (H1) and +4.8% (D1) against +3.1% and +9.2% for buys above MA70, and about half as often still open (H1 from 2025, D1 from 2000). On the same grids, equal lots:

| | Beats current | XIRR change | Drawdown change | Beats buy & hold | Lots kept |
|---|---|---|---|---|---|
| H1, 14 runs | 0 of 14 | −1.8 | 1.5 shallower | 3 (current 6) | 78% |
| D1, 56 runs | 8 of 56 | −1.8 | 0.6 deeper | 14 (current 24) | 81% |

The freed cash goes to buys above MA70, which more often stall near a top, so stuck losses do not shrink (H1 All −€2,243 → −€2,357 unrealised). The volatile half, whose best entries are bounces, loses most on D1 (−5.1 points a year).

### Entry timing on H1

The entry needs SMA 70 rising twice (MA[t] > MA[t−1] > MA[t−2]). Faster entries were tested on H1 with SMA 1500 still rising twice and the sell rule unchanged:

- **One rise:** enter when SMA 70 has risen for one bar (MA[t] > MA[t−1]).
- **Arming (B):** the first signal in a trend only arms; later signals enter until SMA 1500 stops rising or SMA 70 drops below it.
- **Arming with a timeout (Tn):** the first signal arms for n H1 bars; signals within that window enter, after it the next signal re-arms.

70/1500 from 2025, 88-instrument universe, €20k, return after tax:

| Entry | All | ETFs | Stocks | Half stocks | Vol. half | Vol. half stocks | Beats two rises (of 10) |
|---|---|---|---|---|---|---|---|
| Two rises | +34.8% | +36.7% | +35.4% | +24.6% | +40.0% | +41.6% | – |
| One rise | +31.1% | +33.4% | +29.1% | +25.3% | +32.7% | +16.5% | 2 |
| One rise, B | +30.7% | +35.2% | +27.7% | +31.3% | +31.1% | +6.4% | 3 |
| Two rises, B | +35.5% | +39.3% | +32.2% | +32.6% | +38.8% | +24.3% | 5 |
| One rise, T7 | +42.8% | +38.8% | +33.7% | +43.9% | +45.7% | +17.8% | 6 |
| Two rises, T7 | +39.4% | +28.6% | +33.8% | +30.1% | +56.6% | +18.6% | 6 |
| One rise, T14 | +34.4% | +36.3% | +29.1% | +40.0% | +35.0% | +22.5% | 1 |
| Two rises, T14 | +39.9% | +34.5% | +31.4% | +35.7% | +42.8% | −0.3% | 3 |
| One rise, T21 | +36.2% | +37.6% | +33.4% | +31.4% | +39.4% | +37.9% | 4 |
| Two rises, T21 | +37.4% | +34.3% | +37.2% | +24.7% | +37.1% | +10.4% | 3 |
| One rise, T28 | +33.0% | +36.6% | +34.4% | +33.3% | +33.6% | +35.4% | 2 |
| Two rises, T28 | +34.3% | +36.0% | +33.7% | +32.6% | +37.5% | +13.6% | 1 |
| Buy & hold | +36.4% | +43.0% | +29.7% | +28.9% | +45.3% | +25.9% | |

The last column counts wins over the 10 non-metal portfolios on the page (the six shown plus the half, half ETFs, volatile-half ETFs and the original four).

- **One rise alone** adds about a thousand entries, mostly false starts that stall, and the losing ones stay open.
- **Arming without a timeout** skips the first entry of each trend, which is often the best one.
- **Timeouts help on All only through lot size.** The winning variants take 375–1,000 entries instead of 3,253, so the median open-lot count falls from 249 to 31–74 and each lot is 3–8× larger. All then beats both its ETF and stock halves, which a genuinely better entry would not do. Neighbouring timeouts differ by 5–10 points.
- **Every variant loses the volatile-stock edge**, the main place the strategy beats buy & hold.

T7 across MA lengths (fast 50–145 × slow 300–1500 from 2025, and fast 70/145 × slow 1500–3000 from 2026; 26 settings, after tax), compared with two rises:

| Portfolio | One rise, T7: wins / median | Two rises, T7: wins / median |
|---|---|---|
| All | 11/26, −1.0 pts | 7/26, −2.1 pts |
| ETFs | 5/26, −4.0 pts | 4/26, −4.5 pts |
| Stocks | 12/26, −0.2 pts | 9/26, −1.1 pts |
| Volatile half stocks | 17/26, +11.9 pts | 16/26, +3.4 pts |

70/1500 is one of T7's best settings; at fast 117–145 it trails by up to 18 points on All, and two rises with T7 lost about 60% on the volatile-half stocks at 117/300, 117/1000 and 117/1500. The volatile-half stocks gain is on 13 instruments, where two rises itself ranges from −5% to +42% across settings.

Started on 2026-01-01 at 70/1500, one rise with T7 trails two rises on 9 of 11 portfolios after tax: All +17.4% vs +20.3%, stocks +15.6% vs +18.9%, ETFs +16.4% vs +17.1%, with deeper drawdowns on 8. Its 2025 lead on All came from 2025 trades. Two rises stays the entry.

### After costs

70/1500 from 2025, 88-instrument universe, no top-ups, €20k (return / buy & hold). "Tax" is income tax plus CASS. Under "tax, closed at end" both sides sell everything at the last close and pay tax on it; buy & hold otherwise pays none:

| Portfolio | No costs | Tax | Tax, closed at end | 0.1% fee + tax |
|---|---|---|---|---|
| All (88) | +40.5% / +36.4% | +34.8% / +36.4% | +37.0% / +32.9% | +29.9% / +36.2% |
| ETFs (44) | +42.7% / +43.0% | +36.7% / +43.0% | +36.6% / +39.5% | +32.4% / +42.9% |
| Stocks (44) | +39.5% / +29.7% | +35.4% / +29.7% | +37.6% / +26.3% | +31.3% / +29.5% |
| Calm half (32) | +27.5% / +29.8% | +25.9% / +29.8% | +25.9% / +26.6% | +22.3% / +29.6% |
| Volatile half (32) | +50.5% / +45.3% | +40.0% / +45.3% | +42.2% / +39.3% | +35.3% / +45.2% |
| Volatile half stocks (13) | +53.5% / +25.9% | +41.6% / +25.9% | +41.6% / +22.5% | +34.5% / +25.8% |

- **Tax is the large cost.** The strategy realises gains on about 3,000 sales and pays tax as it goes, while buy & hold defers it. Almost every lot is sold within a year, so income tax runs at about 6%. Losing lots stay open, so their paper loss (about €2.2k on All) never offsets the tax on the winners.
- **CASS is a step, not a rate.** On All at €20k, 2025's net gains were €3.5k (no CASS) and 2026's €6.7k (€450, about 2 points of return). Closing the losing lots at the end cut 2026 to €4.4k, under the €4,500 threshold, which is why closing raises the return on All, stocks and the volatile half. Harvesting losses before year end to stay under a band is a real lever the backtest doesn't otherwise use.
- **Comparing like for like narrows the gap.** If buy & hold is also sold at the end, the strategy is ahead on All (+4.1 points), stocks and the volatile half, and still behind on ETFs and the calm half.
- **A per-side fee costs about 5 points at 0.1%.** Turnover is about 40× the account in two years with a median lot of about €115.
- **The turnover tier caps the account size.** Lots are a share of equity, so turnover grows with the account. The busiest month (January 2025) turns over about 3× the account. CASS also takes a bigger bite at €40k, where both years cross a band:

| Account | Months over €100k | Orders at 0.2% / €10 min | CASS | Return (fee 0, tax) | Buy & hold |
|---|---|---|---|---|---|
| €20k | 0 | 0 | €450 | +34.8% | +36.4% |
| €40k | 1 | 46 | €1,350 | +31.1% | +36.4% |
| €60k | 10 | 658 | €1,350 | +21.2% | +36.4% |
| €100k | 17 | 2,192 | €1,350 | +9.6% | +36.4% |

Above about €35k the account needs a minimum lot size, fewer instruments or a second broker to stay under the tier.

### Against the reports-page ladder

The strategy main runs on the reports page (openspec ADR 0001) is a D1 ladder: entry on screener score ≥ 2, rungs of 8/13/21% of equity at −23.6/−38.2%, net TP 8/5/3%, then an ATR trailing exit (highest close − 2.5 × ATR14). It was run with `tools/ladder_portfolio_backtest.mjs` on the same 88 instruments, D1 bars merged from the local databases since none holds all 88. Both sides use €20k, no top-ups, a flat 10% tax on gains (the ladder tool's model) and end on 2026-12-03, where the D1 data stops:

| Portfolio | From | MA slope | Ladder | Buy & hold |
|---|---|---|---|---|
| All (88) | 2025 | +37.0% / −18.5% | +35.8% / −20.0% | +38.7% |
| ETFs (44) | 2025 | +38.6% / −18.3% | +34.0% / −15.2% | +44.8% |
| Stocks (44) | 2025 | +38.2% / −16.8% | +11.8% / −19.6% | +32.5% |
| All (88) | 2026 | +23.2% / −6.5% | +28.0% / −8.1% | +17.4% |
| ETFs (44) | 2026 | +20.0% / −9.7% | +15.9% / −12.5% | +20.6% |
| Stocks (44) | 2026 | +22.0% / −5.6% | +7.1% / −14.3% | +14.1% |

- **Stocks decide it.** The ladder makes +11.8% on stocks from 2025 against +38.2%, and ends with about €3.5k of open losses there; it also holds losers.
- **The ladder is a few large bets.** It is almost always fully deployed, skips about 6,700 entries in two years, closes about 48 ladders, and a single ladder reached 24–43% of the account. Its one win on return, All from 2026, is not backed by either half (ETFs +15.9%, stocks +7.1%).
- **Drawdowns are shallower for MA slope** everywhere except ETFs from 2025.
- With the page's own tax (6%/3% and CASS) MA slope moves by under a point. The ladder tool earns nothing on idle cash where MA slope earns XEON, worth about a point at 88–95% invested.

**Monthly deposits.** Starting from €0 with €500 on the first Monday of each month (€11,500 from 2025-01-06, €5,500 from 2026-01-05, to 2026-12-03), buy & hold becomes an equal-weight DCA that never sells and so pays no tax. Profit / XIRR / time-weighted max drawdown, flat 10% tax:

| Portfolio | From | MA slope | Ladder | DCA buy & hold |
|---|---|---|---|---|
| All (88) | 2025 | €2,626 / 22.1% / −14.9% | €2,322 / 19.6% / −17.7% | €2,422 / 20.5% / −17.8% |
| ETFs (44) | 2025 | €2,174 / 18.4% / −15.3% | €2,924 / 24.6% / −17.7% | €2,734 / 23.0% / −19.8% |
| Stocks (44) | 2025 | €2,557 / 21.6% / −15.9% | €1,074 / 9.2% / −15.7% | €2,112 / 17.9% / −17.2% |
| All (88) | 2026 | €495 / 18.6% / −6.5% | €626 / 23.8% / −8.2% | €438 / 16.5% / −6.5% |
| ETFs (44) | 2026 | €442 / 16.6% / −8.5% | €608 / 23.1% / −11.2% | €433 / 16.3% / −9.7% |
| Stocks (44) | 2026 | €493 / 18.6% / −5.1% | €394 / 14.8% / −8.8% | €443 / 16.7% / −7.4% |

- **MA slope beats the DCA** in 5 of 6 rows by 1–4 XIRR points, with the lowest drawdown in every row; the exception is ETFs from 2025.
- **Deposits suit the ladder better than a lump sum**, since each one is cash it can deploy at once: it leads on ETFs in both periods and on All in 2026. On stocks it still trails the DCA from 2025 (9.2% vs 17.9%).
- With the page's own tax MA slope gains about a point of XIRR (All from 2025: €2,747, 23.1%). Early lots are tens of euros; both backtests assume fractional shares with no minimum order. The ladder tool fails when it starts before the first deposit, so both runs start on the first deposit day.

The drawdowns above are time-weighted, so a fall on a small early balance counts as much as one late on. In euros (largest fall in equity minus deposits to date, and that fall as a share of deposits at the trough):

| Portfolio | From | MA slope | Ladder | DCA buy & hold |
|---|---|---|---|---|
| All (88) | 2025 | €863 (7.5%) | €1,358 (11.8%) | €979 (8.5%) |
| ETFs (44) | 2025 | €1,173 (10.2%) | €1,640 (14.3%) | €1,549 (13.5%) |
| Stocks (44) | 2025 | €733 (6.4%) | €1,094 (9.5%) | €834 (7.3%) |
| All (88) | 2026 | €388 (7.1%) | €497 (9.0%) | €387 (7.0%) |
| ETFs (44) | 2026 | €498 (9.1%) | €672 (12.2%) | €571 (10.4%) |
| Stocks (44) | 2026 | €309 (5.6%) | €436 (7.9%) | €346 (6.3%) |

Every worst fall is in October–November 2026, when the balance is largest. The ladder loses the most in every row (about 40% more than MA slope on All from 2025), since it is nearly always fully deployed in a few large positions; MA slope loses less than the DCA everywhere except All from 2026, where they are level.

### Combining the changes

Three changes held up on their own: signal rungs with a cash reserve (Lot sizing), the MA750 loss cut on D1, and on H1 skipping buys more than 15% below the 250-bar high (+0.6 points over the 14 runs, 10 wins, but chosen after a single S0LR loss and not confirmed on D1). Combined: on H1 rungs, a 20% reserve and the 15% filter; on D1 rungs, a 10% reserve and the MA750 cut. Same grids:

| | Average XIRR | Beats equal lots | Average max drawdown | Worst drawdown | Beats buy & hold |
|---|---|---|---|---|---|
| H1 equal lots | 18.0% | | −16.1% | −19.8% | 6 of 14 |
| H1 rungs + 20% reserve | 21.7% | 12 | −16.4% | −23.1% | 9 |
| H1 combined | 22.0% | 12 | −15.9% | −23.1% | 9 |
| H1 buy & hold | 17.4% | | −18.8% | | |
| D1 equal lots | 12.4% | | −19.4% | −43.1% | 24 of 56 |
| D1 MA750 cut | 12.5% | 25 | −17.0% | −32.2% | 32 |
| D1 rungs + 10% reserve | 13.3% | 38 | −19.2% | −40.7% | 30 |
| D1 combined | 13.0% | 36 | −17.1% | −31.9% | 33 |
| D1 buy & hold | 12.5% | | −18.2% | | |

- **On H1 the parts add up.** Rungs and the reserve do most of it; the filter adds a little and trims drawdowns. ETFs and All gain 5–7 points a year (ETFs 17.1% → 24.3%), but the worst drawdown deepens from −20% to −23% as money concentrates in fewer, larger positions, and the data covers two years.
- **On D1 the cut and the reserve partly offset.** Return is slightly below rungs and reserve alone, but the cut keeps its protection (worst run −32% instead of −41–43%) and the combination beats buy & hold most often. All gains most: 15.6% a year against 12.7% now and 13.2% for holding, with €20,000 from 2025/2022/2020/2017 at 22.9/11.9/14.7/11.9% against 19.0/8.6/9.9/10.0%.
- **Not everywhere.** On D1 the mix (12.0% → 10.9%) and the original four lose, stocks still trail holding, and ETFs do better with rungs and reserve without the cut (15.8% against 14.9%). From 2025 with €500 a month, D1 All makes 18.6% combined against 27.3% without the cut.
- The reserve levels and the filter were chosen from these same runs, so the gains are an upper bound.

### Monthly deposits, all variants

A lump sum puts buy & hold fully in the market on day one, so in a rising period every strategy that waits in XEON looks worse. Most real money arrives monthly, so the main variants were rerun with a €500 start and €500 on the first Monday of each month, from 2025-01-02 to 2026-12-18 (€12,500 paid in), with no income tax, no CASS and no fee. Buy & hold is then a monthly DCA with the same flows. Return is final equity over money paid in. Drawdown is the largest fall of equity minus money paid in so far, as a share of money paid in at the trough, so a fall on a small early balance counts for little. 14 portfolios (All, ETFs, stocks, metals, half, volatile half, original four, the four region lists, solid mix, weighted mix traded and held; the mix without PHAG):

| Variant | H1 return | Beats B&H | H1 drawdown avg / worst | D1 return | Beats B&H | D1 drawdown avg / worst |
|---|---|---|---|---|---|---|
| Buy & hold | 19.3% | | 14.0 / 42.6% | 17.1% | | 12.2 / 35.0% |
| Equal lots | 19.3% | 9 of 14 | 10.9 / 29.4% | 17.4% | 6 | 9.1 / 29.4% |
| One lot per instrument | 13.6% | 0 | 11.4 / 33.3% | 16.7% | 6 | 10.2 / 29.4% |
| Rungs | 22.6% | 10 | 10.9 / 27.9% | 17.4% | 6 | 9.6 / 29.4% |
| Rungs + reserve (20% H1, 10% D1) | 24.2% | 10 | 10.1 / 23.4% | 17.4% | 6 | 10.0 / 31.9% |
| Rungs only below entries | 22.4% | 10 | 10.7 / 30.7% | 15.7% | 6 | 9.5 / 29.4% |
| Rungs, at most R3 | 22.3% | 11 | 10.8 / 27.2% | 18.0% | 7 | 9.9 / 29.4% |
| Profit bar 1% per 30 days | 20.0% | 8 | 10.9 / 28.7% | 19.1% | 8 | 8.8 / 29.5% |
| Fast MA 50 | 16.8% | 2 | 12.6 / 40.0% | 13.9% | 2 | 9.7 / 26.9% |
| Fast MA 100 | 18.1% | 7 | 10.2 / 25.8% | 17.4% | 5 | 8.4 / 23.8% |
| MA750 loss cut | 11.2% | 2 | 6.6 / 15.2% | 15.6% | 4 | 9.2 / 29.4% |
| Skip buys 15% below the 250-bar high | 19.9% | 9 | 10.6 / 27.7% | 15.3% | 3 | 9.2 / 29.4% |
| Combined (H1 rungs, reserve, 15% filter; D1 rungs, reserve, MA750 cut) | 23.7% | 10 | 10.4 / 23.5% | 14.6% | 4 | 10.5 / 31.9% |

- **Drawdowns are smaller than holding.** Equal lots fall less than buy & hold in 12 of 14 portfolios on both timeframes, and almost every variant does the same.
- **On H1 the strategy beats holding.** Equal lots match buy & hold on return with smaller falls; rungs with a reserve add about five points and have the shallowest worst case.
- **On D1 it ties holding.** Only the profit bar clearly improves on equal lots (12 of 14); the MA750 cut, the 15% filter and the combined set lose return.
- **The same weak spots.** The US and EU solid ETF lists trail holding in every variant, and metals stay near zero. Fast MA 70 is still the best length.
- The MA750 cut and the 15% filter apply to real buys only, not to the p50 background run. One two-year window, mostly rising.

### Fixed lots, instrument pots and rung direction

Equity ÷ p50 lots skip most signals in a 20-instrument list, so the solid mix was rerun on D1 with fixed lot sizes, from 2025-01-02 to 2026-12-18 with rungs, no income tax, no CASS and no fee. A fixed R1 lot of €X makes R2 1.625X and R3 2.625X, and drops the double-lot start. A 10% reserve is held back for R1 buys only.

| Start / monthly | Sizing | Return | Drawdown | Taken / skipped |
|---|---|---|---|---|
| €500 / €500 | Equity ÷ p50 | 21.9% | 17.1% | 70 / 68 |
| | Equity ÷ p50, 10% reserve | 17.7% | 17.2% | 58 / 80 |
| | €1,200 R1 | 19.0% | 24.9% | 36 / 102 |
| | €1,200 R1, 10% reserve | 25.5% | 16.5% | 31 / 107 |
| | €500 R1 | 30.2% | 10.9% | 71 / 67 |
| | €500 R1, 10% reserve | 19.8% | 18.1% | 55 / 83 |
| | Buy & hold | 21.9% | 12.4% | |
| €20k / none | Equity ÷ p50 | 39.9% | 23.9% | 38 / 100 |
| | Equity ÷ p50, 10% reserve | 34.5% | 18.9% | 29 / 109 |
| | €1,200 R1 | 36.3% | 20.5% | 62 / 76 |
| | €1,200 R1, 10% reserve | 32.4% | 24.4% | 48 / 90 |
| | €500 R1 | 50.9% | 15.4% | 107 / 31 |
| | €500 R1, 10% reserve | 49.8% | 15.3% | 95 / 43 |
| | Buy & hold | 33.8% | 22.9% | |
| €20k / €500 | Equity ÷ p50 | 34.1% | 18.4% | 49 / 89 |
| | Equity ÷ p50, 10% reserve | 30.2% | 18.5% | 39 / 99 |
| | €1,200 R1 | 41.7% | 10.6% | 82 / 56 |
| | €1,200 R1, 10% reserve | 40.3% | 12.5% | 64 / 74 |
| | €500 R1 | 39.0% | 11.1% | 124 / 14 |
| | €500 R1, 10% reserve | 36.6% | 11.8% | 113 / 25 |
| | Buy & hold | 29.1% | 22.4% | |

Return and drawdown are on money paid in, as in the previous section.

With €20k plus €500 a month, two more rules were tested on top of €500 lots:
- **Instrument pots:** each of the 20 instruments owns €1k of XEON. A buy spends its own pot first and then the shared rest, never another instrument's pot. Sale proceeds refill the pot to €1k and the excess joins the shared rest.
- **Reversed rungs:** R2 is 0.66 × R1 and R3 is 0.66 × R2.

| R1 lot | Rungs | Pots | Return | Drawdown | Taken / skipped | Average lot R1 / R2 / R3 |
|---|---|---|---|---|---|---|
| €500 | normal | none | 39.0% | 11.1% | 124 / 14 | |
| €500 | normal | €1k | 30.6% | 8.8% | 116 / 22 | |
| €500 | reversed | none or €1k | 19.2% | 4.4% | 138 / 0 | €500 / €330 / €218 |
| Equity ÷ p50 | reversed | none | 31.5% | 16.9% | 67 / 71 | €2,260 / €1,540 / €883 |
| Equity ÷ p50 | reversed | €1k | 22.4% | 10.3% | 14 / 124 | €4,184 / €3,156 / – |
| Equity ÷ p50 | normal | none | 34.1% | 18.4% | 49 / 89 | €2,343 / €4,320 / €5,382 |
| Equity ÷ p50 | normal | €1k | 21.9% | 10.5% | 12 / 126 | €4,196 / €7,809 / – |
| Buy & hold | | | 29.1% | 22.4% | | |

- **Small fixed lots fund more signals.** €500 R1 lots beat equity ÷ p50 sizing in every setup, on both return and drawdown. They take 2–3× as many trades, and most of the gain comes from repeat buys below earlier entries.
- **Bigger fixed lots need money in the account.** €1,200 lots skip most signals with €500 a month. They edge out €500 lots only once €20k is invested and deposits keep coming.
- **The reserve rarely helps.** It hurts €500 lots everywhere. It only helps €1,200 lots when money is tight.
- **Pots buy calm with idle cash.** Since 20 × €1k uses the whole €20k start, about €10k is still parked in pots at the end: drawdown drops to 8.8%, but return falls by 8 points. With equity ÷ p50 lots, a lot is bigger than a pot and other pots lock up the rest, so almost nothing is bought.
- **Reversed rungs cut the gain.** They shrink the repeat buys that carry the return, leaving most of the money in XEON. With €500 lots they return less than holding. Sizing R1 from p50 brings them back above holding (31.5%), but still below normal rungs.
- Fixed lots are not rescaled as the account grows, and every size was picked from this one rising window.

### Lot size as a share of equity, earlier windows

The fixed-lot results above came from one two-year window. The 13 portfolios from the monthly-deposit grid were rerun on D1 from 2017, 2020, 2022 and 2025, each to 2026-12-18. Every run had rungs, €500 a month, and no tax or fee. Five lot sizes were compared:
- equity ÷ p50
- a fixed €500 R1
- R1 as 1.5%, 2.5% or 4% of equity at the buy

Fixed and %-of-equity lots skip the double-lot start. Each cell is XIRR averaged over the 13 portfolios.

| Start | From | Equity ÷ p50 | €500 R1 | 1.5% | 2.5% | 4% | Buy & hold |
|---|---|---|---|---|---|---|---|
| €500 | 2017 | 12.8 | 8.0 | 8.6 | 10.0 | 10.5 | 12.2 |
| | 2020 | 13.7 | 9.9 | 9.5 | 11.2 | 11.4 | 13.1 |
| | 2022 | 14.2 | 12.0 | 11.0 | 12.9 | 13.8 | 13.9 |
| | 2025 | 16.3 | 16.8 | 11.7 | 14.2 | 15.4 | 15.9 |
| €20k | 2017 | 12.5 | 6.3 | 8.1 | 9.2 | 10.1 | 11.6 |
| | 2020 | 12.4 | 8.0 | 8.9 | 10.1 | 11.1 | 12.3 |
| | 2022 | 12.7 | 9.2 | 9.8 | 10.7 | 11.1 | 11.8 |
| | 2025 | 17.0 | 12.9 | 11.7 | 14.2 | 15.4 | 15.2 |

On the solid mix, 2.5% of equity beat both p50 sizing and buy & hold in all 8 runs. Each cell is XIRR / money drawdown:

| From | Start | Equity ÷ p50 | 2.5% | Buy & hold |
|---|---|---|---|---|
| 2017 | €500 | 17.9 / 44.7% | 19.7 / 27.0% | 16.4 / 46.8% |
| | €20k | 17.3 / 48.4% | 18.0 / 34.8% | 15.8 / 56.0% |
| 2020 | €500 | 18.2 / 34.5% | 21.0 / 24.0% | 17.4 / 35.6% |
| | €20k | 18.8 / 41.5% | 20.2 / 26.8% | 16.8 / 41.8% |
| 2022 | €500 | 18.8 / 23.8% | 23.3 / 15.5% | 18.6 / 30.4% |
| | €20k | 17.4 / 32.5% | 19.0 / 22.9% | 15.7 / 31.2% |
| 2025 | €500 | 20.4 / 17.1% | 23.6 / 13.2% | 20.4 / 12.4% |
| | €20k | 19.8 / 18.4% | 26.9 / 12.5% | 17.0 / 22.4% |

All 19 page portfolios were then run with 2.5% lots. Counts are out of 8 runs; XIRR is the average over the 8 runs.

| Portfolio (D1 instruments) | 2.5% beats buy & hold | 2.5% beats p50 | Average XIRR: 2.5% / p50 / buy & hold |
|---|---|---|---|
| Solid mix (20) | 8 | 8 | 21.5 / 18.6 / 17.3 |
| ETFs (44) | 8 | 3 | 15.7 / 16.7 / 12.2 |
| Volatile half ETFs (19) | 7 | 1 | 12.9 / 15.5 / 11.9 |
| Vol20 (20) | 5 | 7 | 18.7 / 17.8 / 19.5 |
| EU solid stocks (10) | 5 | 3 | 18.2 / 18.8 / 16.8 |
| Half (32) | 5 | 3 | 11.1 / 12.7 / 11.2 |
| All (89) | 4 | 4 | 13.6 / 13.2 / 12.7 |
| Stocks (45) | 3 | 3 | 12.2 / 12.9 / 12.9 |
| Half ETFs (19) | 3 | 0 | 11.4 / 13.5 / 11.6 |
| US solid stocks (10) | 3 | 0 | 11.1 / 16.6 / 11.7 |
| Volatile half (32) | 2 | 2 | 12.3 / 15.5 / 12.5 |
| Weighted mix, metals held (80) | 1 | 2 | 12.6 / 13.3 / 13.1 |
| Weighted mix, metals traded (80) | 0 | 1 | 12.1 / 12.9 / 13.1 |
| Half stocks (13) | 0 | 1 | 4.8 / 6.3 / 11.1 |
| Volatile half stocks (13) | 0 | 0 | 7.3 / 14.9 / 12.9 |
| US solid ETFs (8) | 0 | 0 | 8.0 / 11.3 / 14.6 |
| EU solid ETFs (8) | 0 | 0 | 9.3 / 12.3 / 14.3 |
| Original four (4) | 0 | 0 | 2.9 / 10.3 / 9.0 |
| Metals (1) | 0 | 1 | 2.4 / 9.7 / 14.0 |

- **Fixed lots fall behind as the account grows.** €500 won only from 2025, the window it was picked in. Earlier, it trailed buy & hold by 2–5 points a year: the account outgrows the lot and most of the money sits in XEON.
- **Equity ÷ p50 is the robust default.** It is ahead of buy & hold on average in almost every window and setup, at a similar average drawdown. Its worst case per window is deep, though: a 54–69% money drawdown.
- **A share of equity suits mid-sized solid or ETF lists.** A full R1–R3 ladder holds about 13% of equity, so with N instruments at most N × 13% is invested. Below about 10 instruments most of the money stays idle. On large lists, signals overlap and cash runs short anyway. On volatile stock lists, p50's bigger lots catch the moves that matter.
- 2.5% was the best of three shares tried on the same data, so its edge on the solid mix is an upper bound; 4% came close. The page's lot size field takes a share of equity for this, with 0 meaning equity ÷ p50.

### Screener score entry

The former 2026 single-instrument page (now `ma-slope-per-instrument.html`, which runs the portfolio rules and has no score entry) offered a screener-score entry instead of the MA signal. It buys on the first day of a run of days with score ≥ 2, and the MA sell rule is unchanged. Scores come from `screenSignals` in `tools/ladder_portfolio_backtest.mjs`, without the candle trigger, on D1 bars from the local databases.

All 19 portfolios were run on D1 with rungs, €500 a month and no tax, to 2026-12-08, where the local daily data stops. Each cell is XIRR averaged over the 19 portfolios, then how many of the 19 beat buy & hold.

| Start | From | MA, p50 | MA, 2.5% | Score, p50 | Score, 2.5% | Buy & hold |
|---|---|---|---|---|---|---|
| €500 | 2017 | 12.7 (9) | 10.2 (4) | 10.1 (5) | 11.8 (10) | 12.4 |
| | 2020 | 13.8 (13) | 11.3 (6) | 8.2 (4) | 11.7 (5) | 13.1 |
| | 2022 | 14.3 (11) | 13.0 (9) | 10.1 (5) | 14.1 (9) | 14.0 |
| | 2025 | 15.4 (6) | 12.8 (6) | 11.2 (5) | 15.6 (5) | 16.7 |
| €20k | 2017 | 12.5 (12) | 9.7 (5) | 8.9 (8) | 11.4 (11) | 11.8 |
| | 2020 | 12.3 (8) | 10.4 (5) | 10.3 (6) | 11.6 (8) | 12.4 |
| | 2022 | 13.3 (12) | 11.3 (9) | 9.7 (5) | 11.6 (12) | 11.9 |
| | 2025 | 16.4 (11) | 13.1 (6) | 8.5 (4) | 14.0 (7) | 15.7 |

- **The MA entry stays ahead.** MA with p50 sizing had the best XIRR in 66 of 152 runs, against 39 for score with 2.5% lots. On the solid mix, MA with 2.5% averages 21.3% a year, against 19.4% for score with 2.5% and 17.2% for buy & hold.
- **Score fires too often for p50 lots.** A score ≥ 2 run starts about ten times as often as an MA up-turn. With p50 sizing about 90% of signals go unfunded, and the ones bought are often dips that keep falling. It is the weakest variant in every window, with the deepest drawdowns.
- **With 2.5% lots, score and MA are close.** They differ by ±1.5 points a year on average. Score keeps more money invested but adds 4–12 points of drawdown.
- **Score only helps where the MA entry leaves cash idle.** On US solid ETFs, half stocks and the original four, it lifts 2.5% lots from 3–8% a year to 11–14%. That still only matches buy & hold.

### Selling at any price with share-of-equity lots

The any-price exits above were tested with equal lots. This one was rerun with 2.5% lots and rungs: when the fast MA falls two days running, every lot of that instrument is sold, at a gain or a loss. All 19 portfolios were run on D1 from each start year to 2026-12-18, with €500 a month and no tax.

Each cell averages the 19 portfolios: XIRR (number beating buy & hold), then money drawdown. Losing sales and realised losses are per portfolio.

| Start | From | Hold losers | Any price | Buy & hold | Losing sales, any price | Realised losses, any price |
|---|---|---|---|---|---|---|
| €500 | 2017 | 10.2 (4) / 24.5% | 5.1 (0) / 10.7% | 12.3 / 34.3% | 386 | −€13,383 |
| | 2020 | 11.3 (7) / 18.0% | 6.0 (0) / 8.3% | 13.0 / 26.4% | 317 | −€6,940 |
| | 2022 | 13.0 (10) / 16.0% | 7.0 (1) / 7.2% | 13.7 / 22.9% | 249 | −€3,488 |
| | 2025 | 12.6 (6) / 7.6% | 6.6 (0) / 4.2% | 16.0 / 12.5% | 83 | −€612 |
| €20k | 2017 | 9.7 (6) / 29.7% | 4.5 (0) / 11.8% | 11.8 / 42.2% | 386 | −€21,009 |
| | 2020 | 10.4 (5) / 23.1% | 5.6 (0) / 10.8% | 12.4 / 31.1% | 315 | −€13,434 |
| | 2022 | 11.3 (9) / 18.2% | 5.9 (0) / 8.0% | 11.7 / 24.3% | 247 | −€8,031 |
| | 2025 | 13.1 (8) / 9.3% | 8.1 (1) / 6.1% | 15.3 / 18.8% | 81 | −€2,228 |

- **About 60% of sales become losses.** The fast MA turns down in ordinary dips, so lots are sold near the bottom of pullbacks they would have recovered from.
- **It loses about 5–6 points a year in every window.** It beats holding losers in only 16 of 152 runs, mostly on metals and the original four, where 2.5% lots barely trade. On the solid mix, XIRR falls from 21.5% to 8.5%.
- **The only gain is a drawdown roughly half as deep.** At 4–8% a year, that is not worth the lost return. The MA750 cut on D1 is the loss rule that held up: it sells only when the longer trend breaks.

### Dropping the slow MA

Two looser entries were tested on the solid mix on D1, with rungs, no reserve and no tax:

- **No fast > slow:** the slow MA must still rise two days running.
- **No slow MA:** buy when the fast MA rises two days running. Warm-up drops from 1,502 to 72 bars, so more instruments can trade early, and buy & hold includes them too.

Full windows run from each start year to 2026-12-18. The figures average 8 runs (four start years, each with €500 + €500/month and €20k + €500/month): XIRR, gap over buy & hold, runs beating buy & hold, money drawdown.

| Lots | Entry | XIRR | Gap | Beats | Drawdown |
|---|---|---|---|---|---|
| p50 | Both MAs | 18.6 | +1.3 | 7/8 | 32.6% |
| p50 | No fast > slow | 18.6 | +1.4 | 7/8 | 29.9% |
| p50 | No slow MA | 20.7 | +2.0 | 6/8 | 23.7% |
| 2.5% | Both MAs | 21.5 | +4.2 | 8/8 | 22.1% |
| 2.5% | No fast > slow | 20.8 | +3.5 | 8/8 | 24.0% |
| 2.5% | No slow MA | 21.4 | +2.8 | 7/8 | 25.1% |

Bear windows use 2.5% lots, averaged over the two account setups. Each cell gives XIRR (gap over buy & hold), then money drawdown. Short windows are annualised, which inflates the figures.

| Window | Instruments (both MAs / no slow MA) | Both MAs | No slow MA |
|---|---|---|---|
| Oct 2007 – Mar 2009 | 4 / 4 | −11.9 (−7.7) / 20.8% | −17.9 (−10.9) / 30.5% |
| 2008 | 4 / 4 | −9.7 (−3.6) / 12.2% | −23.4 (−12.5) / 22.6% |
| 2011 | 4 / 10 | −0.1 (+0.8) / 6.5% | 6.7 (+6.3) / 10.5% |
| Aug 2015 – Feb 2016 | 7 / 15 | 1.0 (−1.3) / 4.6% | −10.3 (−3.6) / 14.6% |
| 2018 | 11 / 20 | −6.8 (−3.3) / 8.8% | −8.0 (−2.1) / 11.4% |
| 2020 | 11 / 20 | 19.6 (−0.3) / 8.2% | 25.6 (−1.8) / 10.2% |
| 2022 | 18 / 20 | −10.9 (−0.5) / 13.9% | −9.5 (+1.6) / 13.6% |

- **Dropping only fast > slow changes little.** With 2.5% lots it is slightly worse.
- **Without the slow MA, buys roughly double.**
  - With p50 lots, the extra buys fill p50 slots that would otherwise sit empty, so it helps.
  - With 2.5% lots, those slots are already full, so the extra buys are weaker entries and the gap falls from +4.2 to +2.8.
- **The slow MA is the bear-market filter.**
  - In 2008 and 2007–09, both versions had the same four stocks, and the slow MA more than halved the loss.
  - In 2015–16, without it the strategy kept buying rallies inside the downtrend.
  - Its apparent gains in 2011 and 2020 come mostly from trading more instruments.
- **Neither version protects in a bear market.** Losing lots are held, so both track buy & hold down.

### Chosen setup

The setup chosen from these tests is MA 70/1500 on D1 on the solid mix, with 2.5% lots, rungs and a 3/2 bar rule. It was chosen with a 2/2 bar rule; the switch to 3/2 is explained in "Rise and fall bar counts". The figures under Why are for 2/2.

Rules:
- **Cash:** idle money sits in XEON. Monthly top-ups go to XEON.
- **Buying:**
  - Buy on the first day both SMAs have risen three days running with the fast above the slow.
  - Every new signal buys again, even on an instrument already held.
- **Lot size:** 2.5% of equity, which is XEON plus open lots at market value.
- **Rungs:** the instrument's open-lot count sets the size: ×1, ×1.625, then ×2.625. That is about 2.5%, 4.1% and 6.6% of equity.
- **Cash shortfall:** a signal XEON cannot fund is skipped. No reserve is kept.
- **Selling:** each lot is sold when the fast SMA falls two days running, but only if that lot is in profit. Losing lots are held.

Why:
- **It beat the page's buy & hold in all 8 full-window runs,** by +4.2 points a year, with the lowest drawdown tested (22% against 35%). Against an equal-spread buy & hold it wins 6 of 8, by +2.6 points (see "Every ADR on the solid mix").
- **One percentage replaces the p50 shadow run and the start ramp,** and lots scale with the account.
- **The slow MA filters bear-market rallies.**
- **Selling only in profit is worth about 5–6 points a year** over selling at any price.

Costs:
- **No crash protection.** Losing lots are held. In the bear windows it trailed buy & hold by 0.3–7.7 points, and capital sits in losers until the next profitable fall signal.
- **The edge comes from the list.** On lists under about 10 instruments, p50 or buy & hold did better. The solid mix was chosen with hindsight.
- **The 1,500-day warm-up keeps new listings out for about six years.**
- **Trade count is high.** About 450 buys from 2017 make fees and the 6% / 3% income tax matter. These runs charged no tax.

### Three mixed lists: lot size and the reports-page ladder

These runs used three lists: all 89, the half (32) and the solid mix (20). Each ran on D1 with rungs and no reserve, from each of the four start years to 2026-12-18. There were two account setups, €500 + €500/month and €20k + €500/month, so each list has 8 runs.

The lot-size table gives the gap over buy & hold in XIRR points, averaged per list:

| Lots | All 89 | Half 32 | Solid 20 | Average gap | Runs beating B&H | Worst gap | Average drawdown | Worst drawdown |
|---|---|---|---|---|---|---|---|---|
| p50 | +0.5 | +1.5 | +1.3 | +1.1 | 16/24 | −1.6 | 23.9% | 49% |
| 2% | −0.3 | −1.1 | +3.0 | +0.5 | 10/24 | −3.0 | 17.7% | 32% |
| 2.5% | +0.9 | −0.1 | +4.2 | +1.7 | 17/24 | −2.1 | 18.2% | 35% |
| 3% | −0.5 | +0.8 | +3.8 | +1.4 | 16/24 | −2.5 | 19.8% | 40% |
| 3.5% | +1.0 | +0.9 | +3.7 | +1.8 | 18/24 | −2.9 | 20.4% | 42% |
| 4% | +0.2 | +1.7 | +3.3 | +1.8 | 17/24 | −3.2 | 20.5% | 46% |

- **2.5% is the compromise.** Its gap is within 0.2 points of the best, and its drawdown is second lowest, behind 2%, which gains only +0.5.
- **The gap does not change smoothly with lot size,** so differences of a few tenths are noise.
- **List by list:**
  - On all 89, every setting roughly ties buy & hold.
  - On the half, 4% or p50 did better by about 1.5 points.
  - The edge is on the solid mix.

The reports-page ladder was run on the same lists, account setups and start years. Its rules are:
- **Entry:** screener score ≥ 2.
- **Lots:** 8/13/21% of equity.
- **Exit:** either an ATR 2.5 exit or take-profit.

It used `runPortfolio` with no tax. Each cell gives XIRR · runs beating buy & hold · money drawdown:

| List | Ladder, ATR 2.5 | Ladder, take-profit | MA slope 2.5% | Buy & hold |
|---|---|---|---|---|
| All 89 | 13.4 · 5/8 · 24.7% | 11.9 · 3/8 · 21.4% | 13.6 · 4/8 · 18.4% | 12.7 · 19.6% |
| Half 32 | 11.7 · 4/8 · 18.1% | 11.9 · 5/8 · 18.7% | 11.1 · 5/8 · 14.1% | 11.2 · 15.7% |
| Solid 20 | 15.7 · 3/8 · 38.3% | 17.1 · 5/8 · 38.5% | 21.5 · 8/8 · 22.1% | 17.3 · 34.6% |

- **On the solid mix, the ladder trails MA slope by 4–6 points a year,** with drawdowns of about 38%. In the 2017 runs these reached 62–67%. Lots of 8–21% hit hard when a few names fall together.
- **On all 89 and the half, the two are about level on XIRR.** The ladder's drawdown is 4–6 points deeper, and its results swing more between windows: +5 to +7 points in 2020, but −10 points in 2025 with €20k.
- **The comparison slightly favours MA slope.** The ladder's idle cash earns nothing, while MA slope's sits in XEON. The local database also ends on 2026-12-08, against 2026-12-18 for the page.

### Half at 4% and solid at 2.5% in one account

The half and the solid mix were run as two sleeves in one account, using the same 8 runs as above.

- **Cash and top-ups:** each sleeve keeps its own XEON. Top-ups go to the sleeve below its target weight, and free XEON is rebalanced once a year.
- **Lot size:** lots are a share of the sleeve's equity, not the account's, so 4% of a 50% sleeve is about 2% of the account.
- **Shared instruments:** QDVI, ZPDI, ZPRV and CEMS trade only in the solid sleeve, which leaves 28 + 20 instruments.
- **Page support:** the page has no per-sleeve lot size, so these runs used the test harness.

| Setup | XIRR | Gap | Beats B&H | Worst gap | Drawdown | Worst drawdown |
|---|---|---|---|---|---|---|
| Half 4% alone | 12.9 | +1.7 | 7/8 | −0.4 | 15.7% | 23.7% |
| Solid 2.5% alone | 21.5 | +4.2 | 8/8 | +2.2 | 22.1% | 34.8% |
| Half 4% + solid 2.5%, 50/50 | 16.0 | +2.1 | 8/8 | +1.2 | 15.2% | 27.6% |
| Same, 58/42 by instrument count | 15.0 | +1.6 | 8/8 | +0.6 | 15.8% | 27.4% |
| Both 2.5%, 50/50 | 15.3 | +1.3 | 8/8 | +0.3 | 15.3% | 26.2% |
| Both 4%, 50/50 | 15.8 | +1.9 | 8/8 | +0.8 | 14.0% | 28.9% |

- **Per-sleeve lot sizes help a little.** The 4% / 2.5% split beats a single size on both sleeves, and every combined run beat buy & hold.
- **A 50/50 split beats weighting by instrument count,** because more weight goes to the solid sleeve.
- **The solid mix alone is still best on return,** about 5 points a year ahead of the 50/50 combination, with the largest gap over buy & hold and the best worst case.
  - Its cost is about 7 more points of drawdown, from 20 instruments instead of 48.
  - The list was also chosen with hindsight: buy & hold on it already returns 17.3, against 11–13 for the other lists.
- **The combination is the lower-risk choice.** It keeps the half's drawdown, beats buy & hold in every run, and depends less on how one list was picked.

### Every ADR on the solid mix

Each ADR's headline strategy was rerun on the solid mix with the same money rules, to compare like with like:
- **Runs:** 8 D1 runs, from the start years 2017, 2020, 2022 and 2025, each with €500 + €500/month and with €20k + €500/month. Every run ends on 2026-12-03 and charges no tax.
- **Ladder ADRs (0001–0005):** run through `runPortfolio` and `runMulti`, in a scratch copy with the 10% tax set to zero. Their idle cash earns nothing.
- **ADRs 0006, 0009 and 0010:** rebuilt on D1 bars with idle cash in XEON. ADR 0010's pivots were recomputed bar by bar.
- **Buy & hold:** spreads every deposit equally over the 20 instruments from the start date.
- **ADR 0008** weights several lists, so on the solid mix alone it is this ADR.

Averages over the 8 runs:

| ADR | Strategy | XIRR | Gap | Beats B&H | Drawdown | Worst drawdown | Worst XIRR |
|---|---|---|---|---|---|---|---|
| — | Buy & hold, equal spread | 19.4 | — | — | 39.2% | 80% | 16.0 |
| 0007 | MA slope, 2.5% lots | 22.0 | +2.6 | 6/8 | 22.1% | 35% | 18.1 |
| 0007 | MA slope, p50 lots | 18.9 | −0.5 | 3/8 | 32.6% | 48% | 17.4 |
| 0009 | RSI < 30, any day | 24.0 | +4.6 | 6/8 | 36.9% | 56% | 15.8 |
| 0009 | RSI < 20, any day | 22.8 | +3.4 | 6/8 | 46.7% | 99% | 6.9 |
| 0009 | RSI < 20, deposit day | 0.4 | −19.0 | 0/8 | 31.5% | 48% | −8.6 |
| 0001 | Ladder decision, 8/13/21% | 19.7 | +0.3 | 5/8 | 38.8% | 71% | 17.0 |
| 0002 | B (8/13/21% @ 8/5/3) | 19.7 | +0.3 | 5/8 | 38.7% | 70% | 17.0 |
| 0002 | A | 13.6 | −5.8 | 0/8 | 23.2% | 38% | 11.0 |
| 0002 | C | 7.4 | −12.0 | 0/8 | 9.4% | 13% | 5.4 |
| 0002 | Ref, static € rungs | 5.8 | −13.6 | 0/8 | 6.8% | 11% | 2.8 |
| 0003 | A, scaled, swing HH-HL trigger | 14.8 | −4.6 | 0/8 | 21.3% | 33% | 14.0 |
| 0004 | Rise gate p33 | 12.3 | −7.1 | 0/8 | 12.4% | 19% | 11.1 |
| 0005 | Cap 5, R2-gated | 7.7 | −11.7 | 0/8 | 8.1% | 12% | 3.6 |
| 0005 | Cap 1 | 6.8 | −12.6 | 0/8 | 7.2% | 11% | 3.1 |
| 0006 | Monthly DCA, take-profit 60% | 18.9 | −0.5 | 6/8 | 33.9% | 55% | 16.2 |
| 0006 | Monthly DCA, take-profit 25% | 19.0 | −0.4 | 5/8 | 33.3% | 53% | 16.4 |
| 0010 | Pivot retest at H1, hold | 7.9 | −11.5 | 0/8 | 10.9% | 16% | 6.1 |
| 0010 | Pivot retest at the midpoint, stop at L | 2.8 | −16.6 | 0/8 | 4.2% | 7% | 2.1 |

- **MA slope with 2.5% lots is the only strategy that beats buy & hold while roughly halving its drawdown.** Its worst run, at 18.1, is also the best worst case in the table.
- **RSI < 30 bought on any day has the highest XIRR, with close to buy & hold's drawdown.**
  - It puts all available cash into the few instruments that are oversold, which concentrates the money.
  - Its edge also depends on the deposit day (ADR 0009).
- **The 8/13/21% ladder ties buy & hold with the same deep drawdowns.** The small-rung ladders show low drawdowns only because most of their money sits idle and earns nothing.
- **A take-profit on DCA lots changes almost nothing.** The pivot retest stays far behind.
- **The page's buy & hold understates holding.**
  - It keeps an instrument's money as idle cash until its 1,500-day MA exists, and several solid ETFs only reach that in 2021–22.
  - Against the equal-spread buy & hold, MA slope 2.5% loses both 2017 runs: 19.9 against 20.4, and 18.1 against 22.1.
  - Its "8 of 8" above is therefore 6 of 8.

### Lot-size percentile

The p50 rule sizes lots at about 1 ÷ the number of instruments. On the solid mix, its 16 slots make each lot 6.3% of equity, against 3.7% on the half and 1.5% on all 89. The sweep below replaces the median with other percentiles of the same open-lot count, so each lot is equity ÷ pN. The runs are the 8 D1 runs used above, with rungs and no tax.

The solid mix, giving XIRR · gap over B&H · runs beating B&H · drawdown / worst:

| Sizing | Slots | Result |
|---|---|---|
| 2.5% of equity | — | 21.5 · +4.2 · 8/8 · 22.1% / 35% |
| p50 | 16 | 18.6 · +1.3 · 7/8 · 32.6% / 48% |
| p70 | 26 | 19.6 · +2.3 · 8/8 · 24.2% / 37% |
| p75 | 30 | 21.0 · +3.8 · 8/8 · 24.4% / 38% |
| p90 | 41 | 20.7 · +3.4 · 7/8 · 22.7% / 39% |
| p95 | 49 | 20.4 · +3.1 · 8/8 · 21.5% / 34% |
| p100 | 73 | 17.7 · +0.5 · 5/8 · 18.5% / 40% |

All three lists together (24 runs):

| Sizing | XIRR | Gap | Beats B&H | Drawdown | Worst drawdown |
|---|---|---|---|---|---|
| 2.5% of equity | 15.4 | +1.68 | 17/24 | 18.2% | 35% |
| p50 | 14.8 | +1.11 | 16/24 | 23.9% | 49% |
| p60 | 14.4 | +0.73 | 18/24 | 21.0% | 45% |
| p75 | 15.1 | +1.41 | 15/24 | 19.5% | 38% |
| p85 | 14.8 | +1.10 | 14/24 | 18.3% | 38% |
| p90 | 14.8 | +1.11 | 14/24 | 18.1% | 39% |
| p95 | 14.6 | +0.86 | 12/24 | 17.7% | 34% |

- **No percentile beats a flat 2.5%.**
  - p75 comes closest on return: on the solid mix it gives up 0.5 points a year, still wins 8/8, and has 2 points more drawdown.
  - p95 has a slightly lower drawdown than 2.5% on the solid mix, but gives up 1.1 points a year.
- **Each list prefers a different percentile:** the half is best at p50 (+1.5), all 89 at p85, and the solid mix at p75.
  - The percentile follows each list's history, not its size. On the half, p60 is already 48 slots for 32 instruments.
- **The page now uses p75 when the lot size is 0.** It is the closest dynamic match to 2.5%. A flat 2.5% stays the chosen setup.

### Exit on a close below MA70

The current exit sells profitable lots when the fast SMA falls two days running. Two alternatives were tested:
- **Cross below, in profit:** sells profitable lots on the day the close crosses below MA70.
- **Cross below, any price:** sells every lot on the crossdown.

The runs are the 8 D1 runs used above, with 2.5% lots, rungs and no tax. Each cell gives XIRR · gap · runs beating B&H · drawdown / worst:

| List | Slope fall, in profit | Cross below, in profit | Cross below, any price |
|---|---|---|---|
| Solid 20 | 21.5 · +4.2 · 8/8 · 22.1% / 35% | 18.9 · +1.7 · 7/8 · 27.9% / 42% | 9.5 · −7.8 · 0/8 · 6.7% / 12% |
| Half 32 | 11.1 · −0.1 · 5/8 · 14.1% / 19% | 9.7 · −1.4 · 1/8 · 14.0% / 21% | 4.8 · −6.4 · 0/8 · 6.3% / 9% |
| All 89 | 13.6 · +0.9 · 4/8 · 18.4% / 27% | 13.9 · +1.3 · 7/8 · 19.8% / 43% | 13.6 · +0.9 · 5/8 · 11.9% / 15% |
| All three | 15.4 · +1.68 · 17/24 · 18.2% / 35% | 14.2 · +0.51 · 15/24 · 20.6% / 43% | 9.3 · −4.40 · 5/24 · 8.3% / 15% |

- **A crossdown triggers earlier than a falling MA.**
  - With in-profit sales, that cuts trends short and leaves more lots stuck below their entry. On the solid mix, open lots end at −€1.8k against +€8.6k.
  - It costs 2.6 points a year on the solid mix and 1.4 on the half.
- **Selling at any price on the crossdown repeats the earlier any-price result.**
  - About half the sales are losses (218 of 430 on the solid mix), and drawdown falls to 6–12% along with the return.
- **All 89 is the exception.**
  - The any-price crossdown matches the current exit's XIRR, 13.6, with about two-thirds of the drawdown: 11.9% against 18.4%, and a worst of 15% against 27%.
  - A broad list absorbs the losing sales, and the quick exits free cash for the next signal.
  - It is the lower-risk option for all 89. The solid mix keeps the current exit.

### Dead-band on the slope

The slope tests are strict comparisons, so a flat bar counts as neither rising nor falling. One example is VWCE.DE on H1 at 2025-09-25 14:00, where MA70 repeated 138.780. A dead-band ε relative to the SMA's level would ignore moves too small to matter, at the same scale on a €140 ETF as on a €10 one:
- **Buy:** both SMAs rise more than ε_buy × SMA per bar, two bars running.
- **Sell:** the fast SMA falls more than ε_sell × SMA per bar, two bars running.

The runs use the same setup as above: 2.5% lots, rungs, no tax, and 8 D1 runs per list. H1 adds 4 runs per list, starting in 2025 and 2026. Each cell gives XIRR · gap · runs beating B&H · drawdown:

**D1**

| ε buy / sell | Solid 20 | Half 32 | All 89 | All three: gap · beats · dd / worst | Lots bought |
|---|---|---|---|---|---|
| 0 / 0 | 21.5 · +4.2 · 8/8 · 22.1% | 11.1 · −0.1 · 5/8 · 14.1% | 13.6 · +1.0 · 4/8 · 18.4% | +1.68 · 17/24 · 18.2% / 35% | 314 |
| 0.001% / 0.001% | 21.3 · +4.1 · 8/8 · 23.2% | 11.4 · +0.2 · 4/8 · 14.3% | 13.1 · +0.4 · 3/8 · 17.9% | +1.56 · 15/24 · 18.5% / 37% | 308 |
| 0.001% / 0.002% | 21.7 · +4.4 · 8/8 · 20.2% | 11.4 · +0.2 · 5/8 · 15.2% | 12.5 · −0.2 · 3/8 · 21.1% | +1.47 · 16/24 · 18.8% / 48% | 309 |
| 0.002% / 0.01% | 20.1 · +2.9 · 8/8 · 23.6% | 11.5 · +0.3 · 2/8 · 14.7% | 14.2 · +1.5 · 6/8 · 18.8% | +1.58 · 16/24 · 19.0% / 36% | 269 |
| 0.02% / 0.1% | 17.0 · −0.3 · 2/8 · 16.9% | 12.0 · +0.8 · 7/8 · 17.0% | 13.6 · +0.9 · 6/8 · 21.5% | +0.48 · 15/24 · 18.5% / 40% | 134 |

**H1**

| ε buy / sell | Solid 20 | Half 32 | All 89 | All three: gap · beats · dd / worst | Lots bought |
|---|---|---|---|---|---|
| 0 / 0 | 22.9 · +3.7 · 3/4 · 13.4% | 23.4 · +6.2 · 4/4 · 9.1% | 30.3 · +14.4 · 4/4 · 11.1% | +8.08 · 11/12 · 11.2% / 22% | 500 |
| 0.001% / 0.001% | 23.0 · +3.9 · 3/4 · 13.1% | 24.3 · +7.1 · 4/4 · 8.9% | 30.0 · +14.1 · 4/4 · 11.3% | +8.33 · 11/12 · 11.1% / 22% | 479 |
| 0.001% / 0.002% | 23.4 · +4.2 · 3/4 · 12.3% | 27.0 · +9.8 · 4/4 · 9.6% | 31.1 · +15.3 · 4/4 · 11.0% | +9.74 · 11/12 · 11.0% / 20% | 453 |
| 0.002% / 0.01% | 27.7 · +8.5 · 4/4 · 11.3% | 20.4 · +3.2 · 3/4 · 9.4% | 29.5 · +13.6 · 4/4 · 11.4% | +8.43 · 11/12 · 10.7% / 21% | 346 |
| 0.02% / 0.1% | 10.6 · −8.6 · 0/4 · 19.3% | 4.9 · −12.3 · 0/4 · 11.5% | 6.5 · −9.4 · 0/4 · 16.5% | −10.10 · 0/12 · 15.7% / 22% | 85 |

- **D1 keeps the strict rule.** No dead-band beats it across the three lists. Each band helps one list and hurts another, which reads as noise rather than an edge.
- **H1 gains a little from a small band.** 0.001% buy / 0.002% sell lifts the overall gap from +8.1 to +9.7 at the same drawdown. It rests on two start years.
- **Wider bands starve the entry.** The slow SMA must also clear ε_buy, and an SMA 1500 rarely rises 0.02% a bar. At 0.02% / 0.1%, purchases fall to a sixth on H1, idle cash sits in XEON, and no H1 run beats B&H.
- **The pages keep ε = 0.**

### Rise and fall bar counts

The entry needed both SMAs to rise 2 bars running and the exit needed the fast SMA to fall 2 bars running. Longer streaks were tested as buy bars / sell bars, with the same setup and runs as the dead-band test. Each D1 cell gives XIRR · gap · runs beating B&H · drawdown:

**D1**

| Buy / sell bars | Solid 20 | Half 32 | All 89 | All three: gap · beats · dd / worst | Lots bought |
|---|---|---|---|---|---|
| 2/2 | 21.5 · +4.2 · 8/8 · 22.1% | 11.1 · −0.1 · 5/8 · 14.1% | 13.6 · +1.0 · 4/8 · 18.4% | +1.68 · 17/24 · 18.2% / 35% | 314 |
| 3/2 | 20.5 · +3.3 · 8/8 · 17.8% | 11.0 · −0.2 · 3/8 · 14.3% | 13.1 · +0.5 · 5/8 · 19.6% | +1.18 · 16/24 · 17.2% / 28% | 293 |
| 3/3 | 20.7 · +3.4 · 8/8 · 17.4% | 10.1 · −1.1 · 0/8 · 15.5% | 13.4 · +0.7 · 4/8 · 19.6% | +1.02 · 12/24 · 17.5% / 33% | 272 |
| 2/3 | 20.8 · +3.5 · 8/8 · 27.1% | 11.0 · −0.2 · 2/8 · 14.5% | 14.0 · +1.4 · 5/8 · 23.8% | +1.57 · 15/24 · 21.8% / 60% | 290 |
| 2/4 | 20.5 · +3.3 · 8/8 · 25.0% | 9.5 · −1.7 · 0/8 · 16.8% | 14.4 · +1.7 · 4/8 · 23.0% | +1.11 · 12/24 · 21.6% / 57% | 265 |
| 4/4 | 17.8 · +0.5 · 4/8 · 17.1% | 9.6 · −1.6 · 0/8 · 15.6% | 13.7 · +1.0 · 6/8 · 21.6% | −0.01 · 10/24 · 18.1% / 37% | 248 |
| 5/5 | 20.0 · +2.7 · 7/8 · 17.6% | 9.0 · −2.2 · 0/8 · 16.0% | 13.2 · +0.6 · 4/8 · 20.7% | +0.36 · 11/24 · 18.1% / 38% | 228 |

**H1** (XIRR · gap)

| Buy / sell bars | Solid 20 | Half 32 | All 89 | All three: gap · beats · dd / worst | Lots bought |
|---|---|---|---|---|---|
| 2/2 | 22.9 · +3.7 | 23.4 · +6.2 | 30.3 · +14.4 | +8.08 · 11/12 · 11.2% / 22% | 500 |
| 3/2 | 24.5 · +5.3 | 24.8 · +7.6 | 36.2 · +20.3 | +11.06 · 11/12 · 10.8% / 22% | 473 |
| 3/3 | 27.4 · +8.2 | 20.0 · +2.8 | 35.1 · +19.2 | +10.05 · 11/12 · 10.9% / 22% | 442 |
| 2/3 | 25.0 · +5.9 | 23.5 · +6.3 | 26.3 · +10.4 | +7.51 · 10/12 · 11.0% / 23% | 455 |
| 4/4 | 18.1 · −1.1 | 22.0 · +4.8 | 31.3 · +15.4 | +6.35 · 10/12 · 10.8% / 21% | 389 |
| 8/8 | 21.3 · +2.1 | 15.5 · −1.7 | 25.4 · +9.5 | +3.27 · 9/12 · 9.3% / 18% | 317 |
| 12/12 | 16.6 · −2.6 | 16.7 · −0.6 | 25.4 · +9.5 | +2.11 · 5/12 · 8.8% / 17% | 284 |

- **3/2 is now the chosen rule.**
  - On the solid mix (D1) it gives up 1 point a year against 2/2. In return, drawdown falls from 22% to 18% and the worst from 35% to 28%. It still beats buy & hold in 8 of 8 runs.
  - On H1 it is the best setting tested, at +11.1 against +8.1 for 2/2, with no added drawdown. H1 covers only two start years.
- **Longer sell streaks hurt.** At 2/3 and 2/4, drawdown rises and the worst on all 89 reaches 57–60%. The likely cause is that waiting longer lets profitable lots slip back under entry, where they are no longer sold.
- **The half gets worse with every longer streak on D1.** At 3/3 and above it beats buy & hold in 0 of 8 runs.
- **Beyond 3 bars the results stop being monotonic.** For example, the solid mix does worse at 4/4 than at 5/5, so the differences there are noise.
- **Both pages default to 3/2.** The buy and sell bar counts are inputs on both.

### Small start: p75 against 2.5%

The sweeps above average two accounts: €500 and €20,000 to start, both topping up €500 a month. This test takes only the small start, €500 plus €500 a month, with the 3/2 rule, rungs and no tax. D1 has one run per start year, 2017–2025 (9 runs per list). H1 starts in 2025 and 2026. Each cell gives XIRR · gap · runs beating B&H · drawdown / worst:

**D1**

| List | p75 | 2.5% |
|---|---|---|
| Solid 20 | 22.1 · +4.0 · 9/9 · 15.7% / 24% | 20.5 · +2.3 · 9/9 · 16.1% / 24% |
| Half 32 | 11.2 · −0.8 · 1/9 · 14.5% / 19% | 11.7 · −0.2 · 1/9 · 14.6% / 18% |
| All 89 | 15.4 · +2.3 · 9/9 · 18.5% / 25% | 13.8 · +0.7 · 5/9 · 18.9% / 26% |
| All three | 16.2 · +1.8 · 19/27 · 16.2% | 15.3 · +0.9 · 15/27 · 16.5% |

**H1**

| List | p75 | 2.5% |
|---|---|---|
| Solid 20 | 27.1 · +8.6 · 2/2 · 8.6% | 27.1 · +8.6 · 2/2 · 10.8% |
| Half 32 | 25.8 · +8.2 · 2/2 · 4.2% | 25.9 · +8.3 · 2/2 · 4.4% |
| All 89 | 24.3 · +9.0 · 2/2 · 7.2% | 36.5 · +21.3 · 2/2 · 6.8% |
| All three | 25.7 · +8.6 · 6/6 · 6.7% | 29.8 · +12.7 · 6/6 · 7.3% |

- **On the solid mix (D1), p75 beats 2.5% when starting small.**
  - It wins 8 of 9 start years, by 1.6 points a year on average, at the same drawdown.
  - p75 gives about 30 slots, so each lot is about 3.3% of equity. Larger lots put the deposits to work sooner, even though more signals go unfunded (174 against 90 per run).
  - In the two-account average with 2/2, p75 trailed 2.5% by 0.5 points (see "Lot-size percentile"). The advantage comes from the small start.
- **All 89 splits by timeframe.**
  - On D1, p75 lots are smaller than 2.5% and fund more signals (623 buys against 391), which wins 9 of 9.
  - On H1, p75 makes about 2,090 buys and dilutes the strong moves, and 2.5% leads by 12 points.
- **The half is about the same with either sizing.** Both trail buy & hold in 8 of 9 D1 runs.
- **The chosen setup keeps 2.5%.** For an account built from small monthly deposits on the solid mix, p75 (Lot size 0 on the pages) is the better D1 choice.

### Take-profit at the recent high

The current exit sells a profitable lot at the close of the sell-signal bar. The alternative tested holds out for a better price:
- **Setting the TP:** on a sell signal, each lot in profit at that close gets a take-profit. The TP is the highest close of the last 3 × sell bars, which is 6 bars with 3/2, counting the signal bar. The data has closes only, so no intrabar highs are used.
- **Filling:** the lot sells at the TP on the first later bar that closes at or above it.
- **Resetting:** each new sell signal resets the TP of every lot then in profit. Lots without a TP are held as before.

The runs use 3/2 bars, 2.5% lots, rungs, no tax and both account setups. D1 has 8 runs per list. H1 has 4 runs per list, starting in 2025 and 2026. Each cell gives XIRR · gap · runs beating B&H · drawdown / worst:

| List | D1, sell at signal | D1, TP at 6-bar high | H1, sell at signal | H1, TP at 6-bar high |
|---|---|---|---|---|
| Solid 20 | 20.5 · +3.3 · 8/8 · 17.8% / 28% | 19.8 · +2.6 · 8/8 · 18.2% / 30% | 24.5 · +5.3 · 3/4 · 14.0% | 12.6 · −6.5 · 1/4 · 15.7% |
| Half 32 | 11.0 · −0.2 · 3/8 · 14.3% / 18% | 10.2 · −1.0 · 1/8 · 15.6% / 34% | 24.8 · +7.6 · 4/4 · 8.4% | 17.6 · +0.4 · 2/4 · 9.4% |
| All 89 | 13.1 · +0.5 · 5/8 · 19.6% / 28% | 13.2 · +0.6 · 2/8 · 18.7% / 29% | 36.2 · +20.3 · 4/4 · 9.8% | 26.3 · +10.4 · 4/4 · 10.7% |
| All three | 14.9 · +1.2 · 16/24 · 17.2% / 28% | 14.4 · +0.7 · 11/24 · 17.5% / 34% | 28.5 · +11.1 · 11/12 · 10.8% | 18.8 · +1.4 · 7/12 · 11.9% |

- **The TP is worse everywhere.** It costs about 0.5 points a year on D1 and 10 points on H1. No list improves: All 89 on D1 ties on XIRR but beats buy & hold in 2 of 8 runs against 5 of 8.
- **A sell signal comes after the peak.** The fast MA has already turned down, so the price seldom climbs back to the recent high soon. On H1 the 6 bars are 6 hours, and the next leg down usually comes first.
- **Waiting lots starve new buys.** Buy on every signal stays on, and both exits see the same signals, since signals depend only on prices. But a waiting lot keeps its cash out of XEON, and it still counts as an open lot, so the instrument's next buy is a larger rung. More signals go unfunded: about 7% fewer buys on D1 and 11% fewer on H1.
- **Some TPs never fill.** About 2 lots per run on D1 and 7 on H1 are still waiting at the end.
- **The exit stays at the signal close.**

### Keltner channel exit

**Status:** not accepted.

This replaces the falling-MA exit with a Keltner channel built the way Yahoo Finance's chart (ChartIQ) builds it: middle = MA(close, Period), upper = middle + Shift × ATR(Period), with a Wilder-smoothed ATR. Yahoo's defaults are 10 / 5 / EMA. The test used SMA 70 and Shift 7, so upper = SMA70 + 7 × ATR(70).
- **Sell:** a lot in profit sells when the close crosses above the upper band (previous close at or below it, this close above).
- **Buy:** the 3-bar signal as before, taken only if the close is below the upper band.
- **True range:** the page holds closes only, so highs and lows come from the local databases. They cover 98% of D1 bars, and 99% of H1 bars from 2025. H1 in 2024 is older than Yahoo's 730-day limit, so those bars use the close-to-close move scaled by each instrument's measured true-range ratio. They only warm up the ATR before the 2025 start.

The runs use 3/2 bars, 2.5% lots, rungs, no tax and both account setups. D1 has 8 runs per list, and H1 has 4. Each cell gives XIRR · gap · runs beating B&H · drawdown / worst:

| List | D1, falling MA | D1, Keltner | H1, falling MA | H1, Keltner |
|---|---|---|---|---|
| Solid 20 | 20.5 · +3.3 · 8/8 · 17.8% / 28% | 18.9 · +1.6 · 7/8 · 30.2% / 50% | 24.5 · +5.3 · 3/4 · 14.0% | 12.2 · −7.0 · 0/4 · 13.1% |
| Half 32 | 11.0 · −0.2 · 3/8 · 14.3% / 18% | 12.2 · +1.0 · 6/8 · 13.1% / 21% | 24.8 · +7.6 · 4/4 · 8.4% | 14.6 · −2.6 · 0/4 · 11.0% |
| All 89 | 13.1 · +0.5 · 5/8 · 19.6% / 28% | 13.9 · +1.3 · 6/8 · 19.7% / 40% | 36.2 · +20.3 · 4/4 · 9.8% | 11.8 · −4.1 · 0/4 · 12.3% |
| All three | 14.9 · +1.2 · 16/24 · 17.2% / 28% | 15.0 · +1.3 · 19/24 · 21.0% / 50% | 28.5 · +11.1 · 11/12 · 10.8% | 12.9 · −4.6 · 0/12 · 12.2% |

- **On D1 it ties overall but hurts the solid mix.**
  - 7 × ATR(70) sits well above SMA70, so lots wait for a strong rally and ride through the pullbacks the falling-MA exit sells into.
  - That helps the half (6 of 8 runs beat buy & hold, against 3) and all 89.
  - On the solid mix, drawdown rises from 18% to 30% and the worst from 28% to 50%.
  - Fewer sales leave less cash in XEON, so about 30% fewer buys are made.
- **On H1 it loses everywhere.** The band is only a few percent above a 70-hour average, so the exit fires on short spikes and sells winners early. No H1 run beats buy & hold.
- **The buy filter rarely bites.** It blocks about 1–1.5% of buy signals on D1 and 4–5% on H1.
- **The falling-MA exit stays.**

### Sell threshold against the entry price

A lot sells on a signal only if its close is above its entry close. Two variations were tested:
- **Loss allowance:** the lot may also sell up to 1/2/5/10% below its entry.
- **Minimum profit:** the lot must be at least 1/2/5/10% above its entry.

The setup is the solid mix on D1, with 3/2 bars, 2.5% lots, rungs and no tax. There are 18 runs: start years 2017–2025, each with €500 and with €20,000 to start, both topping up €500 a month. Each row gives XIRR · gap · runs beating B&H · drawdown / worst, plus lots bought and lots still open at the end:

| Sell when the close is above | Result | Bought | Open at end |
|---|---|---|---|
| entry − 10% | 8.7 · −9.1 · 0/18 · 10.4% / 19% | 364 | 12 |
| entry − 5% | 11.0 · −6.8 · 0/18 · 10.9% / 20% | 362 | 16 |
| entry − 2% | 17.0 · −0.8 · 6/18 · 14.7% / 29% | 336 | 18 |
| entry − 1% | 18.5 · +0.8 · 12/18 · 17.5% / 27% | 308 | 18 |
| entry (current) | 20.2 · +2.4 · 18/18 · 17.6% / 28% | 268 | 19 |
| entry + 1% | 20.2 · +2.5 · 18/18 · 19.0% / 29% | 242 | 23 |
| entry + 2% | 19.4 · +1.6 · 18/18 · 20.0% / 34% | 215 | 26 |
| entry + 5% | 19.7 · +1.9 · 18/18 · 19.7% / 32% | 183 | 27 |
| entry + 10% | 20.1 · +2.3 · 17/18 · 19.6% / 29% | 151 | 28 |

The bear windows from "Dropping the slow MA" were rerun with the same setup. Each cell gives XIRR (gap) / drawdown:

| Window | −10% | −5% | −2% | −1% | 0 (current) | +1% | +2% | +5% | +10% |
|---|---|---|---|---|---|---|---|---|---|
| Oct 2007 – Mar 2009 | −1.4 (+2.8) / 2.5% | −2.8 (+1.4) / 5.0% | −7.2 (−3.0) / 12.0% | −9.8 (−5.6) / 17.0% | −9.7 (−5.5) / 16.9% | −9.6 (−5.3) / 16.8% | −9.6 (−5.3) / 17.6% | −10.3 (−6.2) / 19.7% | −13.5 (−9.3) / 24.6% |
| 2008 | −1.8 (+4.3) / 2.5% | −3.7 (+2.4) / 4.7% | −7.2 (−1.1) / 9.0% | −8.2 (−2.1) / 10.2% | −8.0 (−1.9) / 10.1% | −8.0 (−1.9) / 10.0% | −7.7 (−1.6) / 9.8% | −8.6 (−2.5) / 10.8% | −13.2 (−7.1) / 15.6% |
| 2011 | −0.1 (+0.8) / 0.6% | 0.1 (+1.0) / 0.7% | 0.0 (+0.9) / 1.4% | −1.0 (0.0) / 2.6% | −0.5 (+0.6) / 4.2% | 0.4 (+1.4) / 6.6% | 0.7 (+1.6) / 7.2% | −0.8 (+0.3) / 7.2% | −1.8 (−0.8) / 7.2% |
| Aug 2015 – Feb 2016 | −3.6 (−5.9) / 2.1% | −2.3 (−4.6) / 3.6% | −1.0 (−3.3) / 3.6% | −0.3 (−2.6) / 3.9% | 0.1 (−2.2) / 4.0% | 0.6 (−1.6) / 4.2% | −0.2 (−2.5) / 4.8% | −0.7 (−2.9) / 5.5% | −0.7 (−2.9) / 5.5% |
| 2018 | −2.8 (+0.8) / 2.3% | −3.4 (+0.1) / 3.3% | −3.0 (+0.6) / 3.5% | −3.7 (−0.2) / 4.2% | −6.5 (−3.0) / 7.5% | −9.2 (−5.7) / 10.7% | −10.8 (−7.3) / 11.7% | −13.1 (−9.5) / 14.4% | −15.2 (−11.7) / 16.6% |
| 2020 | 7.8 (−12.2) / 4.5% | 8.3 (−11.6) / 4.5% | 11.9 (−8.1) / 4.4% | 14.4 (−5.5) / 5.0% | 16.1 (−3.8) / 5.1% | 18.3 (−1.7) / 5.5% | 20.1 (+0.2) / 6.3% | 23.5 (+3.6) / 7.3% | 26.7 (+6.8) / 8.6% |
| 2022 | −8.3 (+2.1) / 6.9% | −7.2 (+3.2) / 8.0% | −7.0 (+3.3) / 11.9% | −7.4 (+3.0) / 12.5% | −10.7 (−0.3) / 13.9% | −9.8 (+0.6) / 13.5% | −9.2 (+1.2) / 12.3% | −10.3 (+0.1) / 12.9% | −10.4 (0.0) / 12.7% |
| Average | −1.5 (−1.0) / 3.1% | −1.6 (−1.1) / 4.2% | −1.9 (−1.5) / 6.6% | −2.3 (−1.9) / 7.9% | −2.7 (−2.3) / 8.8% | −2.5 (−2.0) / 9.6% | −2.4 (−1.9) / 10.0% | −2.9 (−2.4) / 11.1% | −4.0 (−3.6) / 13.0% |

- **Allowing losses costs return in normal years.**
  - Even 1% turns about 100 lots a run into realised losses, many of them sold soon after a buy that had not moved yet.
  - At 5–10% the strategy becomes a trend follower that cuts losers. It beats buy & hold in 2007–09 and 2008, with drawdowns of 2.5–5%, but no full-period run beats buy & hold, and it misses 2020's rebound by up to 12 points.
  - It is not a stop-loss: at 10%, about 12 lots per run are still held at the end, more than 10% under their entry.
- **Demanding a minimum profit leaves return about the same and adds risk.**
  - Lots ride through sell signals until a bigger gain, so more stay open and drawdown rises 1.4–6 points.
  - Cash stays in waiting lots, so up to 44% fewer lots are bought.
  - Bear windows get worse, for example 2018 falls to −15.2 at +10% against −6.5. The one gain is a V-shaped rebound like 2020.
- **Selling at any profit stays.** Lowering the bar costs return; raising it adds risk without return.

### p75 against 2.5% with the 3/2 rule

The lot-size percentile sweep ran with the 2/2 rule. This test reruns p75 against 2.5% with 3/2 on the three lists, with rungs, no tax and both account setups. D1 has 8 runs per list and H1 has 4. Each cell gives XIRR · gap · runs beating B&H · drawdown / worst:

| List | D1, p75 | D1, 2.5% | H1, p75 | H1, 2.5% |
|---|---|---|---|---|
| Solid 20 | 20.7 · +3.5 · 8/8 · 19.2% / 41% | 20.5 · +3.3 · 8/8 · 17.8% / 28% | 24.5 · +5.3 · 4/4 · 12.4% | 24.5 · +5.3 · 3/4 · 14.0% |
| Half 32 | 10.3 · −0.8 · 2/8 · 15.0% / 22% | 11.0 · −0.2 · 3/8 · 14.3% / 18% | 25.1 · +7.9 · 4/4 · 8.3% | 24.8 · +7.6 · 4/4 · 8.4% |
| All 89 | 14.4 · +1.8 · 6/8 · 19.6% / 29% | 13.1 · +0.5 · 5/8 · 19.6% / 28% | 24.1 · +8.2 · 4/4 · 10.4% | 36.2 · +20.3 · 4/4 · 9.8% |
| All three | 15.2 · +1.5 · 16/24 · 17.9% / 41% | 14.9 · +1.2 · 16/24 · 17.2% / 28% | 24.6 · +7.2 · 12/12 · 10.4% | 28.5 · +11.1 · 11/12 · 10.8% |

The solid mix on D1, split by starting capital:

| Start | p75 | 2.5% |
|---|---|---|
| €500 + €500/month | 21.8 · +3.6 · 4/4 · 15.6% / 24% | 21.0 · +2.8 · 4/4 · 16.6% / 24% |
| €20,000 + €500/month | 19.7 · +3.4 · 4/4 · 22.8% / 41% | 20.1 · +3.8 · 4/4 · 19.0% / 28% |

- **On the solid mix the averages tie, but the starting capital decides.**
  - From €500, p75 leads by 0.8 points with less drawdown, as in "Small start: p75 against 2.5%".
  - From €20,000, 2.5% leads by 0.4 points. p75 deploys the lump sum in larger lots (about 30 slots in the percentile sweep, or 3.3% of equity), and its worst drawdown reaches 41% against 28%.
- **On all 89 the timeframes split.**
  - On D1, p75's smaller lots fund more signals (574 buys against 360) and gain 1.3 points.
  - On H1, they make about 2,000 buys, dilute the strong moves, and trail 2.5% by 12 points.
- **On the half, 2.5% is slightly better on D1, and the two tie on H1.**
- **2.5% stays the chosen lot size.** It matches p75's return on the solid mix and caps the worst drawdown at 28%. p75 is the better choice only for an account built from small deposits.

### Slow MA with the 3/2 rule: buy gate or sell gate

"Dropping the slow MA" was tested with 2/2 on the solid mix only. This reruns it with 3/2 on the three lists, comparing three variants:
- **Current:** buy needs both SMAs rising 3 bars and fast > slow.
- **No slow MA:** buy needs only the fast SMA rising 3 bars. The sell rule is unchanged.
- **Sell gate:** buy as in "No slow MA". A profitable lot sells on the fast-MA signal only while fast > slow, so below the slow MA lots are held. Before the slow MA exists (its first 1,500 bars) the gate is open, so lots bought in the 72-bar warm-up can still sell.

Without the slow MA, more instruments trade early, and buy & hold includes them too, so the gap is the fair comparison rather than raw XIRR. The runs use 2.5% lots, rungs, no tax and both account setups. D1 has 8 runs per list, H1 has 4. Each cell gives XIRR · gap · runs beating B&H · drawdown:

**D1**

| List | Current | No slow MA | Sell gate |
|---|---|---|---|
| Solid 20 | 20.5 · +3.3 · 8/8 · 17.8% | 20.0 · +1.3 · 6/8 · 17.6% | 19.5 · +0.9 · 5/8 · 17.1% |
| Half 32 | 11.0 · −0.2 · 3/8 · 14.3% | 12.8 · +0.7 · 7/8 · 15.1% | 13.7 · +1.6 · 8/8 · 14.0% |
| All 89 | 13.1 · +0.5 · 5/8 · 19.6% | 15.5 · +0.8 · 3/8 · 18.4% | 14.7 · −0.1 · 3/8 · 17.2% |
| All three | 14.9 · +1.2 · 16/24 · 17.2% | 16.1 · +1.0 · 16/24 · 17.0% | 16.0 · +0.8 · 16/24 · 16.1% |

**H1**

| List | Current | No slow MA | Sell gate |
|---|---|---|---|
| Solid 20 | 24.5 · +5.3 · 3/4 · 14.0% | 19.9 · +1.6 · 2/4 · 13.8% | 17.4 · −0.8 · 2/4 · 13.5% |
| Half 32 | 24.8 · +7.6 · 4/4 · 8.4% | 23.0 · +5.6 · 4/4 · 8.7% | 24.9 · +7.5 · 4/4 · 7.8% |
| All 89 | 36.2 · +20.3 · 4/4 · 9.8% | 29.1 · +13.1 · 4/4 · 10.8% | 26.2 · +10.3 · 4/4 · 10.6% |
| All three | 28.5 · +11.1 · 11/12 · 10.8% | 24.0 · +6.8 · 10/12 · 11.1% | 22.9 · +5.6 · 10/12 · 10.6% |

The bear windows of "Dropping the slow MA", averaged over the 7 windows. Each cell gives XIRR (gap) / drawdown:

| List | Current | No slow MA | Sell gate |
|---|---|---|---|
| Solid 20 | −2.7 (−2.3) / 8.8% | −5.6 (−3.7) / 14.3% | −5.7 (−3.8) / 14.0% |
| All 89 | −8.1 (−6.7) / 16.3% | −10.8 (−8.4) / 21.7% | −11.6 (−9.2) / 22.5% |

- **The slow MA still filters bear markets with 3/2.** Without it, the solid mix loses −23.4 in 2008 against −8.0, and −17.4 in 2007–09 against −9.7.
- **A sell gate cannot undo bad buys.** The damage comes from buying bear-market rallies. Holding those lots below the slow MA only keeps them longer, so the bear windows stay as deep as with no slow MA. In 6 of the 7 solid-mix windows the gate changed no sale, and the results match no slow MA exactly.
- **On H1, both variants lose on every list except the half**, where the sell gate ties the current setup.
- **The half on D1 is the exception.** With the sell gate it beats buy & hold in 8 of 8 runs, its best result so far, at less drawdown than now. In its bear windows, though, 2015–16 and 2018 reach 11–13% drawdowns against 1–3%.
- **The slow MA stays a buy gate in the chosen setup.**

### Entry checks on the slow MA with the 3/2 rule

The entry checks two things on SMA1500: its slope (rising 3 bars) and its level (SMA70 above it). Each check was dropped in turn, with the same setup and runs as above. Each cell gives XIRR · gap · runs beating B&H · drawdown / worst:

| List | D1, current | D1, no level check | D1, no slope check | H1, current | H1, no level check | H1, no slope check |
|---|---|---|---|---|---|---|
| Solid 20 | 20.5 · +3.3 · 8/8 · 17.8% / 28% | 20.1 · +2.9 · 8/8 · 17.4% / 28% | 20.6 · +3.4 · 8/8 · 17.3% / 28% | 24.5 · +5.3 · 3/4 · 14.0% | 22.3 · +3.1 · 3/4 · 13.2% | 25.4 · +6.2 · 4/4 · 12.0% |
| Half 32 | 11.0 · −0.2 · 3/8 · 14.3% / 18% | 11.0 · −0.1 · 4/8 · 15.1% / 23% | 10.9 · −0.2 · 3/8 · 15.1% / 22% | 24.8 · +7.6 · 4/4 · 8.4% | 23.4 · +6.2 · 4/4 · 8.6% | 22.0 · +4.8 · 3/4 · 8.6% |
| All 89 | 13.1 · +0.5 · 5/8 · 19.6% / 28% | 14.1 · +1.5 · 7/8 · 20.0% / 29% | 13.5 · +0.8 · 5/8 · 18.8% / 26% | 36.2 · +20.3 · 4/4 · 9.8% | 31.9 · +16.0 · 4/4 · 10.2% | 34.4 · +18.5 · 4/4 · 9.8% |
| All three | 14.9 · +1.2 · 16/24 · 17.2% / 28% | 15.1 · +1.4 · 19/24 · 17.5% / 29% | 15.0 · +1.3 · 16/24 · 17.0% / 28% | 28.5 · +11.1 · 11/12 · 10.8% | 25.9 · +8.4 · 11/12 · 10.7% | 27.3 · +9.8 · 11/12 · 10.1% |

Bear windows, averaged over the 7 windows. Each cell gives XIRR (gap) / drawdown:

| List | Current | No level check | No slope check |
|---|---|---|---|
| Solid 20 | −2.7 (−2.3) / 8.8% | −2.6 (−2.2) / 8.8% | −2.6 (−2.2) / 8.9% |
| Half 32 (from 2015) | −1.9 (+0.7) / 5.4% | −2.6 (+0.1) / 6.3% | −1.0 (+1.6) / 5.3% |
| All 89 | −8.1 (−6.7) / 16.3% | −10.5 (−9.1) / 18.5% | −7.6 (−6.2) / 16.9% |

- **Both checks change purchases by under 3%.** When both MAs have risen 3 bars, SMA70 is usually above SMA1500, and when SMA70 is above SMA1500 and rising, SMA1500 is usually rising too.
- **Dropping the level check costs 1.4–4.3 points of gap on H1.** It adds buys while SMA70 is still below a rising SMA1500, usually early recoveries. On all 89 on D1 they help (7 of 8 runs beat B&H against 5), but in its deep bears they are failed rallies: 2008 loses −32.1 against −25.3.
- **Dropping the slope check is neutral to slightly positive on the solid mix.** On H1 it lifts the solid mix (+6.2, 4 of 4 runs) but costs the half 2.8 points. 5 of the 7 solid-mix bear windows are identical.
- **Both checks stay.** For the chosen setup either entry gives the same result within 0.4 points.

### Slow MA length with the 3/2 rule

The slow MA was swept from 200 to 2000 with the current entry and exit, the same setup and runs as above. The slow MA also sets the warm-up, so shorter lengths let younger instruments trade, and enter buy & hold, sooner. The gap is the fair comparison. D1, each cell gives XIRR · gap · runs beating B&H · drawdown:

| Slow MA | Solid 20 | Half 32 | All 89 | All three: gap · beats |
|---|---|---|---|---|
| 200 | 13.6 · −5.0 · 0/8 · 14.4% | 12.5 · +0.4 · 5/8 · 14.5% | 15.5 · +0.8 · 4/8 · 19.9% | −1.3 · 9/24 |
| 300 | 13.5 · −5.2 · 0/8 · 14.5% | 11.3 · −0.7 · 3/8 · 14.6% | 15.4 · +0.8 · 6/8 · 20.1% | −1.7 · 9/24 |
| 500 | 16.2 · −2.4 · 1/8 · 13.8% | 9.3 · −2.7 · 0/8 · 15.1% | 13.1 · −1.4 · 1/8 · 21.9% | −2.2 · 2/24 |
| 750 | 17.0 · −1.5 · 2/8 · 13.3% | 10.9 · −1.0 · 0/8 · 13.9% | 14.8 · +0.4 · 5/8 · 19.3% | −0.7 · 7/24 |
| 1000 | 17.1 · −0.7 · 1/8 · 14.3% | 11.3 · −0.4 · 2/8 · 14.7% | 15.6 · +2.0 · 8/8 · 19.3% | +0.3 · 11/24 |
| 1500 (current) | 20.5 · +3.3 · 8/8 · 17.8% | 11.0 · −0.2 · 3/8 · 14.3% | 13.1 · +0.5 · 5/8 · 19.6% | +1.2 · 16/24 |
| 2000 | 20.2 · +3.6 · 8/8 · 17.9% | 10.3 · +0.3 · 4/8 · 14.9% | 13.2 · +2.0 · 8/8 · 19.6% | +2.0 · 20/24 |

H1 gap over B&H, and the bear windows on D1, where each bear cell gives average XIRR (gap) / drawdown and then 2008's XIRR:

| Slow MA | H1 solid mix | H1 half | H1 all 89 | H1 all three · beats | Bear, solid mix | Bear, all 89 |
|---|---|---|---|---|---|---|
| 200 | +3.1 | +2.4 | +8.4 | +4.6 · 11/12 | 0.1 (+1.7) / 4.7% · 2008: 0.2 | −2.1 (−0.1) / 10.7% · 2008: −3.0 |
| 500 | −5.1 | +7.8 | +6.8 | +3.2 · 8/12 | −0.7 (−0.2) / 6.0% · 2008: 0.7 | −0.4 (+1.4) / 9.6% · 2008: −0.9 |
| 750 | −2.2 | +3.4 | +15.4 | +5.5 · 9/12 | 0.1 (+0.4) / 6.5% · 2008: 0.7 | 0.1 (+1.8) / 9.9% · 2008: −2.0 |
| 1000 | +8.2 | +3.7 | +14.9 | +8.9 · 11/12 | −2.5 (−2.3) / 8.3% · 2008: −5.4 | −2.5 (−0.9) / 11.9% · 2008: −10.1 |
| 1500 (current) | +5.3 | +7.6 | +20.3 | +11.1 · 11/12 | −2.7 (−2.3) / 8.8% · 2008: −8.0 | −8.1 (−6.7) / 16.3% · 2008: −25.3 |
| 2000 | +9.3 | +2.6 | +14.2 | +8.7 · 12/12 | −2.7 (−1.6) / 8.2% · 2008: −7.4 | −8.7 (−6.9) / 15.5% · 2008: −21.8 |

- **There is a trade-off between bear protection and normal years.**
  - A short slow MA (200–750) turns down early in a crash and stops buying: 2008 is about flat on the solid mix against −8%, and −1% to −3% on all 89 against −25%.
  - The same short MA blocks buys in ordinary pullbacks, so over full windows the solid mix trails B&H by 1.5–5 points a year.
- **On the solid mix (D1) only 1500 and 2000 work.** Both beat B&H in 8 of 8 runs, while 1000 and below lose to it. Part of the jump comes from the warm-up keeping younger instruments out.
- **2000 is about as good as 1500.** On D1 it gains 0.3 points on the solid mix and fixes all 89 (8 of 8 runs). On H1 it leads on the solid mix but trails overall. "Separate buy and sell MAs" reaches the same conclusion.
- **Neighbouring lengths jump by several points**, for example the solid mix at 500 and 750 on H1, so settings between 200 and 1000 read as noise.
- **1500 stays.**

### Separate buy and sell MAs

The buy and the sell both use SMA70. This test gives them separate lines:
- **Buy pair:** fast 50, 70 or 100, with slow 1500 or 2000.
- **Sell MA:** SMA 50, 70, 100 or 150 falling 2 bars, or a pair where SMA70 and SMA200 must both fall.

That is 30 combinations, run with 3/2 bars, 2.5% lots, rungs, no tax and both account setups. D1 has 8 runs per list, and H1 has 4. The table shows the leaders and the closest variants of the current setup. Each cell gives XIRR · gap · runs beating B&H · drawdown / worst; the H1 cells give XIRR · gap · runs beating B&H:

| Buy / sell | D1 solid mix | D1 half | D1 all 89 | D1 all three: gap · beats | H1 solid mix | H1 all three: gap · beats |
|---|---|---|---|---|---|---|
| 70/2000, sell 70 | 20.2 · +3.6 · 8/8 · 17.9% / 27% | 10.3 · +0.3 · 4/8 | 13.2 · +2.0 · 8/8 | +2.0 · 20/24 | 27.5 · +9.3 · 4/4 | +8.7 · 12/12 |
| 70/1500, sell 70 (current) | 20.5 · +3.3 · 8/8 · 17.8% / 28% | 11.0 · −0.2 · 3/8 | 13.1 · +0.5 · 5/8 | +1.2 · 16/24 | 24.5 · +5.3 · 3/4 | +11.1 · 11/12 |
| 50/2000, sell 70 | 17.3 · +0.7 · 7/8 · 24.0% / 33% | 10.2 · +0.1 · 6/8 | 14.6 · +3.4 · 8/8 · worst 60% | +1.4 · 21/24 | 25.3 · +7.0 · 4/4 | +4.5 · 12/12 |
| 100/2000, sell 70 and 200 | 17.2 · +0.5 · 5/8 · 33.3% / 75% | 10.4 · +0.4 · 6/8 | 14.8 · +3.6 · 8/8 · worst 91% | +1.5 · 19/24 | 15.0 · −3.2 · 0/4 | −2.0 · 2/12 |
| 70/1500, sell 70 and 200 | 17.2 · 0.0 · 3/8 · 28.7% / 65% | 11.3 · +0.1 · 3/8 | 12.7 · 0.0 · 4/8 | +0.1 · 10/24 | 18.2 · −1.0 · 1/4 | +2.5 · 9/12 |
| 70/1500, sell 100 | 15.3 · −2.0 · 1/8 · 17.0% / 27% | 9.0 · −2.2 · 0/8 | 14.5 · +1.9 · 6/8 | −0.8 · 7/24 | 16.6 · −2.6 · 1/4 | +2.6 · 8/12 |
| 70/1500, sell 50 | 13.5 · −3.7 · 0/8 · 15.5% / 22% | 8.1 · −3.1 · 0/8 | 13.7 · +1.0 · 6/8 | −1.9 · 6/24 | 19.5 · +0.3 · 2/4 | +3.0 · 7/12 |
| 70/1500, sell 150 | 11.7 · −5.5 · 0/8 · 27.9% / 46% | 10.2 · −1.0 · 2/8 | 14.6 · +1.9 · 7/8 | −1.5 · 9/24 | 17.5 · −1.7 · 2/4 | +2.5 · 10/12 |

- **The buy and sell work best on the same line.** Buying on SMA70's rise and selling on its fall catches one swing from start to end. No combination with a different sell MA beats the current setup on the solid mix.
  - **A shorter sell MA (50)** turns down in ordinary pullbacks soon after a buy and sells winners early, costing 7 points on the solid mix.
  - **A longer sell MA (100–150)** waits too long, and profitable lots slip back below entry. With 150, the solid mix's worst drawdowns reach 46–60%.
- **Requiring SMA200 to fall too holds through most pullbacks.** Worst drawdowns reach 65–91%.
- **All 89 has its own pattern.** Several splits give it gaps of +3.5 to +5.7, but with worst drawdowns of 50–91%.
- **Only 70/2000 beats the current setup, by changing the slow MA alone.**
  - On D1 it gains 0.3 points on the solid mix, and across the three lists it beats buy & hold in 20 of 24 runs against 16.
  - On H1 it leads on the solid mix but trails overall.
  - Its warm-up is about 8 years against 6, and it buys about 10% fewer lots.
  - The gain is small, so 70/1500 with a 70 sell stays.

### Own instrument list

The chosen setup was run on the pages' own list: 92 instruments from a personal trading list, each mapped to a EUR Yahoo listing, with CFDs mapped to EUR trackers of the same underlying. The list is broad: ETFs for regions, sectors and themes (defence, AI, mining), single stocks from the US, Europe and Japan, and a few commodities, Bitcoin and a 3× S&P 500 product. Many members are young: 24 have fewer than 1,500 daily bars and never signal on D1. Runs used 3/2 bars, 2.5% lots, rungs, no reserve and no tax, with €500 and €20,000 starts both topping up €500 a month.

Each cell gives XIRR · gap over buy & hold · runs beating B&H · drawdown / worst:

| List | D1, 8 runs | D1, 18 runs (2017–2025) | H1, 4 runs |
|---|---|---|---|
| Own (92) | 21.4 · +6.3 · 8/8 · 34.8% / 53% | 20.8 · +5.2 · 18/18 · 33.5% / 53% | 18.3 · +8.1 · 4/4 · 13.0% / 16% |
| Solid mix (20) | 20.5 · +3.3 · 8/8 · 17.8% / 28% | 20.2 · +2.4 · 18/18 · 17.6% / 28% | 24.5 · +5.3 · 3/4 · 14.0% / 22% |

Over the 8 D1 runs, buy & hold's average drawdown is 32.9% on the own list and 34.6% on the solid mix.

Bear windows on D1, averaged. Each cell gives XIRR (gap) / drawdown, then 2008's XIRR:

| List | Bear windows | 2008 |
|---|---|---|
| Own | −6.7 (−5.7) / 14.8% | −12.7 |
| Solid mix | −2.7 (−2.3) / 8.8% | −8.0 |
| All 89 | −8.1 (−6.7) / 16.3% | −25.3 |

Before 2015 only 6 members have data, so the early windows say little about the list.

- **The strategy beats buy & hold on the own list by more than on the solid mix:** +5.2 points a year over 18 D1 runs against +2.4, and +8.1 on H1 against +5.3. Absolute XIRR is about the same on D1 and lower on H1.
- **It does not cut drawdowns on this list.**
  - On the solid mix it roughly halves buy & hold's drawdown. On the own list it is slightly worse than buy & hold, with a 53% worst.
  - With 92 instruments it holds about 33 lots open against 19, so the account stays almost fully invested. XEON can't fund about two signals for every one taken.
  - The worst drawdowns fall in June–November 2026, after large gains.
- **Results lean on a few winners.** From 2017 and 2020 with €20,000, the largest gains come from the gold-miners ETF, ASML, silver, Murata, Advantest, Rheinmetall, Alphabet and Meta. The largest loss is Carrefour, at −€4.8k to −€5.6k.
- **Against the solid mix,** the own list gives a larger lead over buy & hold for about twice the drawdown, and loses more in bear windows.

### Volatility-scaled fast MA length

The fast length was set per instrument from its volatility, so calm ETFs get a longer line than volatile stocks, or the reverse. Fast length = 70 × (1.43% / ATR%)^α, rounded and clamped to 35–140:
- **ATR%:** the mean true range as a share of the close over the trailing 250 bars, recomputed at each month's first bar.
- **Reference:** 1.43% is the solid mix's median of that measure over 2010–2021.
- **Slope tests:** the buy edge and the fall test compare the line at the bar's own length, so a monthly length change cannot fake a rise or a fall.
- **Unchanged:** SMA1500, the 3/2 rule, and one line for both buy and sell (see "Separate buy and sell MAs").

On the last bar, α = +1 gives SXR8.DE 97 and AMD.DE 35, and α = −1 gives 51 and 140. α = 0 is the current setup.

α was chosen on runs that start in 2017–2019 and end on 2021-12-31, and judged on runs that start in 2022–2025, 8 per list, to 2026-12-18. It uses the D1 OHLC and tool of ADR 0013 (`tools/high_low_bands_backtest.mjs --mavol`), with 2.5% lots, rungs, no tax and both account setups. Gaps are averaged over the three lists:

| α | Train gap | Test gap · beats | Full grid gap · beats | Solid mix, 18 runs | Bear windows, solid mix / 2008 |
|---|---|---|---|---|---|
| −1 | +4.3 | −0.3 · 12/24 | 0.0 · 10/24 | 14.6 · −3.1 · 0/18 · 19.7% / 30% | −1.8 / −2.5 |
| −0.5 | +1.5 | −0.9 · 8/24 | −1.0 · 8/24 | 14.8 · −2.9 · 0/18 · 14.2% / 21% | 0.1 / −1.3 |
| 0 (current) | +1.6 | +1.5 · 16/24 | +1.2 · 17/24 | 20.2 · +2.4 · 18/18 · 17.6% / 28% | −2.8 / −8.0 |
| +0.5 | −0.2 | 0.0 · 11/24 | +0.2 · 12/24 | 17.2 · −0.6 · 7/18 · 21.9% / 31% | −3.8 / −6.4 |
| +1 | 0.0 | 0.0 · 12/24 | −0.3 · 9/24 | 17.7 · 0.0 · 13/18 · 24.1% / 37% | −1.3 / −7.9 |

- **A longer line on calm instruments and a shorter one on volatile ones (α > 0) loses the solid mix's edge.**
  - The solid mix falls from 20.2% to about 17.5%, beating buy & hold in 7–13 of 18 runs instead of 18. Average drawdown rises from 18% to 22–24%.
  - On a calm ETF the fast line's slope is already clean, so a longer line only adds lag. On a volatile stock a 35-bar line sells winners in ordinary pullbacks.
- **The reverse (α < 0) wins training only through all 89.** There it gains 10–15 points of gap at 43–59% drawdowns. Out of sample it trails, and on the solid mix it beats buy & hold in none of 18 runs.
- **α < 0 is gentler in bear windows** (2008: −1.3 and −2.5 against −8.0). The slow lines on volatile names skip failed rallies, but they cost about 5 points a year on the solid mix in full windows.
- **SMA70 for every instrument stays.** It is the only setting near the top in training, testing and the full grid. As in "SMA 70/1500 on daily closes", the length is a portfolio choice, not a per-instrument one.

### Risks and open questions

- **Losing lots are never sold.** On the volatile stocks run continuously from 2022 on D1, 42 lots costing €30.5k were still open at the end with a €10.5k loss (NKE, NESTE, 9MD, UNH) and the run trailed buy & hold by 28 points, although yearly runs beat it in 4 of 5 years. A stop or a time limit on losing lots is untested.
- **Lot sizing drifts with history.** The median open-lot count runs from the start of the data, so a crowded period keeps lots small later; on D1 from 2021 only 62–78% of the account was invested in 2024–2026. A rolling window for the median is untested.
- **One out-of-sample year.** The 2026 checks are a single trending year. Yahoo's 730-day H1 limit prevents testing H1 on earlier years.
- **Costs are simplified.** Spreads, FX and moving cash in and out of XEON are not modelled; income tax is charged per sale with no loss carry-forward, and the final year's CASS is charged on an incomplete year.
