# ADR 0005: Concurrent ladders on one instrument

**Status:** proposed — tested on the 91-instrument list over three windows; cap 5 R2-gated needs far less capital than cap 5 and, at €40k with the smaller rungs, beats a single ladder in all three windows. Not adopted.

## Context

The shipped strategy and every backtest so far (ADRs 0001 and 0004) hold one ladder per instrument: a new R1 waits until the open ladder sells. When the price keeps falling the ladder reaches R3–R4 and sits there for months while new score ≥ 2 signals pass unused.

This ADR tests opening further ladders on the same instrument, with a gate meant to stop it from stacking R1s into a falling price.

## Strategy tested

- Rungs `RUNG_AMOUNTS_EUR = [300, 500, 800, 1300]` (and, as a second test, `[200, 300, 500, 800]`), Fibonacci triggers −23.6/−38.2/−61.8% from the ladder's own R1, net TP 13% on every rung (`[13, 13, 13, 13]`), no stop-loss. Each ladder computes its TP from its own average and invested amount; ladders are never pooled. The production 1%-per-30-days escalation stays on.
- R1 at score ≥ 2, bought at the close.
- Up to 5 ladders per instrument. With the gate, ladder N+1 opens only if every open ladder on the instrument has bought R2 or deeper. The gate is read at the close, after the bar's TP and rung fills: a ladder whose R2 fills that day counts, one that sold that day does not.
- A signal that finds the cap reached, the gate closed or too little cash is dropped, not queued. A signal on a bar where one of the instrument's ladders sold is also dropped.

Variants: **cap 1** (the baseline: one ladder, as before), **cap 5** (a control: no gate, every signal opens a ladder while fewer than five are open) and **cap 5 R2-gated** (the strategy). Cap 1 has no gate because it never has a second ladder to gate. Each runs with unlimited cash, which measures the strategy and reports the capital it would have needed, and with €40k as in ADR 0004, where an R1 or rung is skipped when cash is short.

## Universe and windows

`tools/universes/diversified-91.csv` (50 stocks, 41 ETFs, ADR 0004), daily bars from `data/universe-100.db` up to 2026-12-04. Three windows, each a fresh account: **2 years** from 2024-12-06, the **2nd year** from 2025-12-06 (first bar 2025-12-08), and the **1st year** 2024-12-06 to 2025-12-03. They are the windows of ADR 0004, where the 2nd year is the holdout and the 1st year the design window. Frankfurt spreads and FX are not modelled.

## Results, rungs 300/500/800/1300

"Peak" is the largest cost basis held at any close; "max DD" is the largest fall of realized plus open P&L in euro. Net is realized profit after the 10% tax on gains, plus open ladders marked at the last close before tax. Percentages are of €40k.

| Window | Variant | Unlimited: net | Peak | Max DD | €40k: net | Return | Max DD |
|---|---|---|---|---|---|---|---|
| 2 years | cap 1 | €10,831 | €44,700 | €4,691 | €10,842 | 27.1% | 11.5% |
| 2 years | cap 5 | €49,736 | €216,000 | €20,938 | €13,357 | 33.4% | 15.3% |
| 2 years | cap 5 R2-gated | €13,458 | €61,300 | €4,998 | €10,619 | 26.5% | 12.0% |
| 2nd year | cap 1 | €4,411 | €37,300 | €2,650 | €4,411 | 11.0% | 5.9% |
| 2nd year | cap 5 | €21,652 | €174,400 | €12,508 | €10,196 | 25.5% | 6.9% |
| 2nd year | cap 5 R2-gated | €5,143 | €47,400 | €3,559 | €5,006 | 12.5% | 7.9% |
| 1st year | cap 1 | €4,851 | €42,900 | €4,691 | €4,939 | 12.3% | 11.5% |
| 1st year | cap 5 | €21,949 | €201,000 | €20,938 | €3,676 | 9.2% | 15.3% |
| 1st year | cap 5 R2-gated | €6,127 | €51,500 | €4,998 | €4,903 | 12.3% | 12.0% |

## Results, rungs 200/300/500/800

| Window | Variant | Unlimited: net | Peak | Max DD | €40k: net | Return | Max DD |
|---|---|---|---|---|---|---|---|
| 2 years | cap 1 | €7,007 | €28,800 | €3,103 | €7,007 | 17.5% | 7.6% |
| 2 years | cap 5 | €32,413 | €140,600 | €13,879 | €12,274 | 30.7% | 16.1% |
| 2 years | cap 5 R2-gated | €8,773 | €39,400 | €3,308 | €8,773 | 21.9% | 8.1% |
| 2nd year | cap 1 | €2,868 | €24,200 | €1,697 | €2,868 | 7.2% | 3.9% |
| 2nd year | cap 5 | €14,353 | €113,200 | €8,026 | €9,039 | 22.6% | 7.5% |
| 2nd year | cap 5 R2-gated | €3,386 | €30,700 | €2,283 | €3,386 | 8.5% | 5.3% |
| 1st year | cap 1 | €3,124 | €27,600 | €3,103 | €3,124 | 7.8% | 7.6% |
| 1st year | cap 5 | €14,116 | €129,400 | €13,879 | €3,570 | 8.9% | 16.1% |
| 1st year | cap 5 R2-gated | €3,919 | €33,300 | €3,308 | €3,919 | 9.8% | 8.1% |

## Funding the unlimited runs

Peak cost basis overstates what an account must put in, because cash from closed ladders is reused. The charts count the funding instead: on each day the cost basis held less the profit realized so far, and the account is funded whenever that exceeds what it has put in. The **initial investment** is the first day's requirement (ten R1s signalled on the first day, so €3,000 with the 300 rungs); every later rise is a **top-up**. The totals sit under the peak cost basis (2 years, cap 1, 300 rungs: €41,926 against €44,700). The 1st year shows the same funding as the 2 years because the requirement peaks early in 2025.

![Unlimited-cash runs, rungs 300/500/800/1300](0005-unlimited-rungs-300.svg)

![Unlimited-cash runs, rungs 200/300/500/800](0005-unlimited-rungs-200.svg)

The same charts for each half of the universe, each run on its own pool:

![Stocks, rungs 300/500/800/1300](0005-unlimited-rungs-300-stocks.svg)

![Stocks, rungs 200/300/500/800](0005-unlimited-rungs-200-stocks.svg)

![ETFs, rungs 300/500/800/1300](0005-unlimited-rungs-300-etfs.svg)

![ETFs, rungs 200/300/500/800](0005-unlimited-rungs-200-etfs.svg)

## Stocks against ETFs

2 years, rungs 300/500/800/1300, each half run on its own pool. "Net / peak" is the unlimited-cash net over its peak capital.

| Half | Variant | Net / peak | €40k return | €40k max DD |
|---|---|---|---|---|
| Stocks (50) | cap 1 | 18.6% | 13.2% | 6.0% |
| Stocks (50) | cap 5 | 16.4% | 27.1% | 14.2% |
| Stocks (50) | cap 5 R2-gated | 16.3% | 17.2% | 6.4% |
| ETFs (41) | cap 1 | 31.1% | 13.9% | 5.8% |
| ETFs (41) | cap 5 | 30.0% | 40.1% | 19.2% |
| ETFs (41) | cap 5 R2-gated | 27.9% | 16.4% | 6.2% |

## Five stocks and five ETFs

The universe has no volume or market-cap data, so "top" is my judgement of size from the names: the largest well-known name in each sector, with no sector repeated across the ten. Stocks: Microsoft (technology), Eli Lilly (healthcare), Berkshire Hathaway B (financials), Costco (consumer staples), Caterpillar (industrials). ETFs: Vanguard FTSE All-World (global equity), Xtrackers MSCI USA Energy (energy), iShares STOXX Europe 600 Utilities (utilities), iShares MSCI India (one country) and L&G Gold Mining (materials). ETF fund sizes were not checked. The list is `tools/universes/top5-stocks-top5-etfs.csv`.

Unlimited cash; €40k gives the same figures because the funding never exceeds €13k. Funding is the total with the initial investment and the number of top-ups. "Net / peak" is net over the peak cost basis.

- Five instruments give few ladders: cap 1 closes 6 to 15 over a window, so single figures move by tens of euros on one trade.
- With so few instruments cap 5 does better per euro of peak capital than cap 1 (2 years, 300 rungs: stocks 29.4% against 25.3%, ETFs 45.5% against 35.9%), the reverse of the 91-instrument run, where it was a point or two lower. Cap 5 R2-gated is close to cap 1 (24.7% and 34.5%).
- The ETFs return more per euro than the stocks again, 34.5–45.5% against 24.7–29.4%.
- In the 1st year the ETFs' cap 5 R2-gated is identical to cap 1 (€217 on €1,500): the gate never let a second ladder open.

## Cap 10

Cap 10, ungated and R2-gated, over the 2 years and the 2nd year. Same rules, unlimited cash for net, funding and drawdown; the last three columns repeat the run with €40k.

91 instruments, rungs 300/500/800/1300:

| Window | Variant | Net | Funding | Max DD | Closed | Open | Max/inst | Net / peak | €40k net | €40k return | €40k max DD |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | cap 5 | €49,736 | €195,749 (init €3,000, +56) | €20,938 | 1097 | 422 | 5 | 23.0% | €13,357 | 33.4% | 15.3% |
| 2 years | cap 5 R2-gated | €13,458 | €50,448 (init €3,000, +36) | €4,998 | 295 | 115 | 5 | 22.0% | €10,619 | 26.5% | 12.0% |
| 2 years | cap 10 | €90,116 | €358,571 (init €3,000, +69) | €36,547 | 1997 | 809 | 10 | 21.8% | €13,233 | 33.1% | 14.9% |
| 2 years | cap 10 R2-gated | €13,458 | €50,448 (init €3,000, +36) | €4,998 | 295 | 115 | 5 | 22.0% | €10,619 | 26.5% | 12.0% |
| 2nd year | cap 5 | €21,652 | €147,869 (init €2,700, +63) | €12,508 | 598 | 398 | 5 | 12.4% | €10,196 | 25.5% | 6.9% |
| 2nd year | cap 5 R2-gated | €5,143 | €41,309 (init €2,700, +40) | €3,559 | 138 | 105 | 4 | 10.8% | €5,006 | 12.5% | 7.9% |
| 2nd year | cap 10 | €38,474 | €278,443 (init €2,700, +79) | €23,872 | 1023 | 749 | 10 | 11.9% | €11,139 | 27.8% | 6.3% |
| 2nd year | cap 10 R2-gated | €5,143 | €41,309 (init €2,700, +40) | €3,559 | 138 | 105 | 4 | 10.8% | €5,006 | 12.5% | 7.9% |

91 instruments, rungs 200/300/500/800:

| Window | Variant | Net | Funding | Max DD | Closed | Open | Max/inst | Net / peak | €40k net | €40k return | €40k max DD |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | cap 5 | €32,413 | €125,908 (init €2,000, +56) | €13,879 | 1092 | 422 | 5 | 23.1% | €12,274 | 30.7% | 16.1% |
| 2 years | cap 5 R2-gated | €8,773 | €32,599 (init €2,000, +36) | €3,308 | 295 | 115 | 5 | 22.3% | €8,773 | 21.9% | 8.1% |
| 2 years | cap 10 | €58,800 | €230,989 (init €2,000, +69) | €24,207 | 1991 | 811 | 10 | 21.9% | €11,763 | 29.4% | 14.6% |
| 2 years | cap 10 R2-gated | €8,773 | €32,599 (init €2,000, +36) | €3,308 | 295 | 115 | 5 | 22.3% | €8,773 | 21.9% | 8.1% |
| 2nd year | cap 5 | €14,353 | €95,661 (init €1,800, +62) | €8,026 | 596 | 398 | 5 | 12.7% | €9,039 | 22.6% | 7.5% |
| 2nd year | cap 5 R2-gated | €3,386 | €26,678 (init €1,800, +39) | €2,283 | 138 | 105 | 4 | 11.0% | €3,386 | 8.5% | 5.3% |
| 2nd year | cap 10 | €25,079 | €180,874 (init €1,800, +75) | €15,340 | 1021 | 749 | 10 | 11.9% | €10,304 | 25.8% | 6.9% |
| 2nd year | cap 10 R2-gated | €3,386 | €26,678 (init €1,800, +39) | €2,283 | 138 | 105 | 4 | 11.0% | €3,386 | 8.5% | 5.3% |

Five stocks and five ETFs, rungs 300/500/800/1300:

| Window | Variant | Net | Funding | Max DD | Closed | Open | Max/inst | Net / peak | €40k net | €40k return | €40k max DD |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | cap 5 | €7,692 | €18,893 (init €300, +34) | €1,733 | 145 | 46 | 5 | 36.1% | €7,692 | 19.2% | 4.3% |
| 2 years | cap 5 R2-gated | €1,755 | €5,322 (init €300, +12) | €484 | 34 | 13 | 3 | 28.3% | €1,755 | 4.4% | 1.2% |
| 2 years | cap 10 | €13,624 | €34,282 (init €300, +48) | €3,248 | 256 | 88 | 10 | 33.2% | €13,624 | 34.1% | 7.9% |
| 2 years | cap 10 R2-gated | €1,755 | €5,322 (init €300, +12) | €484 | 34 | 13 | 3 | 28.3% | €1,755 | 4.4% | 1.2% |
| 2nd year | cap 5 | €3,602 | €15,556 (init €900, +21) | €1,499 | 86 | 37 | 5 | 19.4% | €3,602 | 9.0% | 3.5% |
| 2nd year | cap 5 R2-gated | €881 | €4,685 (init €900, +10) | €487 | 20 | 11 | 3 | 15.7% | €881 | 2.2% | 1.2% |
| 2nd year | cap 10 | €5,978 | €29,303 (init €900, +43) | €2,638 | 145 | 70 | 10 | 16.8% | €5,978 | 14.9% | 5.8% |
| 2nd year | cap 10 R2-gated | €881 | €4,685 (init €900, +10) | €487 | 20 | 11 | 3 | 15.7% | €881 | 2.2% | 1.2% |

Five stocks and five ETFs, rungs 200/300/500/800:

| Window | Variant | Net | Funding | Max DD | Closed | Open | Max/inst | Net / peak | €40k net | €40k return | €40k max DD |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | cap 5 | €5,014 | €12,229 (init €200, +34) | €1,150 | 145 | 46 | 5 | 35.1% | €5,014 | 12.5% | 2.8% |
| 2 years | cap 5 R2-gated | €1,140 | €3,448 (init €200, +12) | €309 | 34 | 13 | 3 | 28.5% | €1,140 | 2.8% | 0.8% |
| 2 years | cap 10 | €8,907 | €22,288 (init €200, +48) | €2,150 | 256 | 88 | 10 | 32.9% | €8,907 | 22.3% | 5.3% |
| 2 years | cap 10 R2-gated | €1,140 | €3,448 (init €200, +12) | €309 | 34 | 13 | 3 | 28.5% | €1,140 | 2.8% | 0.8% |
| 2nd year | cap 5 | €2,335 | €10,137 (init €600, +21) | €959 | 85 | 37 | 5 | 19.5% | €2,335 | 5.8% | 2.3% |
| 2nd year | cap 5 R2-gated | €574 | €2,998 (init €600, +10) | €310 | 20 | 11 | 3 | 15.9% | €574 | 1.4% | 0.8% |
| 2nd year | cap 10 | €3,914 | €18,871 (init €600, +46) | €1,690 | 144 | 70 | 10 | 17.0% | €3,914 | 9.8% | 3.9% |
| 2nd year | cap 10 R2-gated | €574 | €2,998 (init €600, +10) | €310 | 20 | 11 | 3 | 15.9% | €574 | 1.4% | 0.8% |

- **Cap 10 R2-gated is cap 5 R2-gated.** At most five ladders were ever open on one instrument (4 in the 2nd year of the 91, 3 on the ten). In the 91-instrument 2-year run cap 5 blocked one signal that cap 10 blocked by the gate instead, so the two runs trade identically. The gate is the limit, not the cap.
- **Ungated, doubling the cap roughly doubles everything and the per-euro return holds.** 91 instruments, 2 years, 300 rungs: net €49,736 to €90,116, funding €195,749 to €358,571, net over peak 23.0% to 21.8%. The funding for ten ladders per instrument is more than nine times the €40k.
- **At €40k cap 10 buys nothing over cap 5.** 33.1% against 33.4% over 2 years, 27.8% against 25.5% in the 2nd year; the cash runs out first, with the same two-fold funding order caveat as before.
- **On the ten instruments cap 10 earns less per euro than cap 5** (2 years, 300 rungs: 33.2% against 36.1% on peak capital) and needs €34,282 against €18,893.

## Total cap

The cap is also tested as a limit on open ladders across all instruments, with the R2 gate kept per instrument and no per-instrument cap. A signal that finds the total reached is dropped. Same-day signals take slots in alphabetical order of symbol, so the capped figures are one slot order, not a median. Net, funding and the open count are unlimited-cash runs; the last two columns repeat the run with €40k.

91 instruments:

| Window | Rungs | Total cap | Net | Funding | Open at end | Max/inst | Net / peak | €40k net | €40k return |
|---|---|---|---|---|---|---|---|---|---|
| 2 years | 300/500/800/1300 | 10 | €879 | €9,417 | 10 | 3 | 8.4% | €879 | 2.2% |
| 2 years | 300/500/800/1300 | 20 | €1,453 | €12,565 | 20 | 3 | 9.8% | €1,453 | 3.6% |
| 2 years | 300/500/800/1300 | 50 | €5,433 | €26,450 | 50 | 4 | 18.0% | €5,433 | 13.6% |
| 2 years | 300/500/800/1300 | none | €13,458 | €50,448 | 115 | 5 | 22.0% | €10,619 | 26.5% |
| 2 years | 200/300/500/800 | 10 | €614 | €5,870 | 10 | 3 | 9.3% | €614 | 1.5% |
| 2 years | 200/300/500/800 | 20 | €1,054 | €8,053 | 20 | 3 | 11.2% | €1,054 | 2.6% |
| 2 years | 200/300/500/800 | 50 | €3,909 | €16,867 | 50 | 4 | 20.3% | €3,909 | 9.8% |
| 2 years | 200/300/500/800 | none | €8,773 | €32,599 | 115 | 5 | 22.3% | €8,773 | 21.9% |
| 2nd year | 300/500/800/1300 | 10 | €892 | €4,878 | 10 | 2 | 16.8% | €892 | 2.2% |
| 2nd year | 300/500/800/1300 | 20 | €1,579 | €7,314 | 20 | 2 | 19.0% | €1,579 | 3.9% |
| 2nd year | 300/500/800/1300 | 50 | €3,582 | €18,296 | 50 | 3 | 16.7% | €3,582 | 9.0% |
| 2nd year | 300/500/800/1300 | none | €5,143 | €41,309 | 105 | 4 | 10.8% | €5,006 | 12.5% |
| 2nd year | 200/300/500/800 | 10 | €522 | €3,488 | 10 | 2 | 14.1% | €522 | 1.3% |
| 2nd year | 200/300/500/800 | 20 | €1,026 | €5,112 | 20 | 2 | 18.0% | €1,026 | 2.6% |
| 2nd year | 200/300/500/800 | 50 | €2,344 | €12,200 | 50 | 3 | 16.7% | €2,344 | 5.9% |
| 2nd year | 200/300/500/800 | none | €3,386 | €26,678 | 105 | 4 | 11.0% | €3,386 | 8.5% |

50 stocks:

| Window | Rungs | Total cap | Net | Funding | Open at end | Max/inst | Net / peak | €40k net | €40k return |
|---|---|---|---|---|---|---|---|---|---|
| 2 years | 300/500/800/1300 | 10 | €860 | €10,483 | 10 | 2 | 7.3% | €860 | 2.1% |
| 2 years | 300/500/800/1300 | 20 | €1,657 | €13,714 | 20 | 2 | 10.5% | €1,657 | 4.1% |
| 2 years | 300/500/800/1300 | 50 | €5,489 | €29,378 | 50 | 4 | 15.8% | €5,489 | 13.7% |
| 2 years | 300/500/800/1300 | none | €6,892 | €36,022 | 65 | 5 | 16.3% | €6,892 | 17.2% |
| 2 years | 200/300/500/800 | 10 | €528 | €6,249 | 10 | 3 | 7.4% | €528 | 1.3% |
| 2 years | 200/300/500/800 | 20 | €764 | €8,388 | 20 | 3 | 7.9% | €764 | 1.9% |
| 2 years | 200/300/500/800 | 50 | €3,289 | €18,687 | 50 | 4 | 14.9% | €3,289 | 8.2% |
| 2 years | 200/300/500/800 | none | €4,471 | €23,105 | 65 | 5 | 16.4% | €4,471 | 11.2% |
| 2nd year | 300/500/800/1300 | 10 | €473 | €4,833 | 10 | 2 | 8.9% | €473 | 1.2% |
| 2nd year | 300/500/800/1300 | 20 | €925 | €8,789 | 20 | 3 | 9.2% | €925 | 2.3% |
| 2nd year | 300/500/800/1300 | 50 | €2,471 | €18,393 | 50 | 3 | 11.3% | €2,471 | 6.2% |
| 2nd year | 300/500/800/1300 | none | €2,631 | €20,239 | 55 | 3 | 11.0% | €2,631 | 6.6% |
| 2nd year | 200/300/500/800 | 10 | €280 | €3,458 | 10 | 2 | 7.6% | €280 | 0.7% |
| 2nd year | 200/300/500/800 | 20 | €803 | €5,946 | 20 | 3 | 12.2% | €803 | 2.0% |
| 2nd year | 200/300/500/800 | 50 | €1,665 | €12,234 | 50 | 3 | 12.0% | €1,665 | 4.2% |
| 2nd year | 200/300/500/800 | none | €1,742 | €13,208 | 55 | 3 | 11.2% | €1,742 | 4.4% |

41 ETFs:

| Window | Rungs | Total cap | Net | Funding | Open at end | Max/inst | Net / peak | €40k net | €40k return |
|---|---|---|---|---|---|---|---|---|---|
| 2 years | 300/500/800/1300 | 10 | €1,495 | €4,422 | 10 | 1 | 33.2% | €1,495 | 3.7% |
| 2 years | 300/500/800/1300 | 20 | €3,202 | €9,759 | 20 | 2 | 32.0% | €3,202 | 8.0% |
| 2 years | 300/500/800/1300 | 50 | €6,465 | €20,140 | 49 | 3 | 28.2% | €6,465 | 16.2% |
| 2 years | 300/500/800/1300 | none | €6,566 | €20,740 | 50 | 4 | 27.9% | €6,566 | 16.4% |
| 2 years | 200/300/500/800 | 10 | €961 | €2,848 | 10 | 1 | 33.1% | €961 | 2.4% |
| 2 years | 200/300/500/800 | 20 | €2,185 | €6,239 | 20 | 2 | 34.1% | €2,185 | 5.5% |
| 2 years | 200/300/500/800 | 50 | €4,235 | €13,060 | 49 | 3 | 28.6% | €4,235 | 10.6% |
| 2 years | 200/300/500/800 | none | €4,302 | €13,460 | 50 | 4 | 28.3% | €4,302 | 10.8% |
| 2nd year | 300/500/800/1300 | 10 | €862 | €3,000 | 10 | 1 | 28.7% | €862 | 2.2% |
| 2nd year | 300/500/800/1300 | 20 | €1,403 | €7,312 | 20 | 1 | 15.9% | €1,403 | 3.5% |
| 2nd year | 300/500/800/1300 | 50 | €2,453 | €20,469 | 49 | 3 | 10.7% | €2,453 | 6.1% |
| 2nd year | 300/500/800/1300 | none | €2,512 | €21,069 | 50 | 4 | 10.7% | €2,512 | 6.3% |
| 2nd year | 200/300/500/800 | 10 | €575 | €2,000 | 10 | 1 | 28.7% | €575 | 1.4% |
| 2nd year | 200/300/500/800 | 20 | €928 | €4,712 | 20 | 1 | 16.3% | €928 | 2.3% |
| 2nd year | 200/300/500/800 | 50 | €1,605 | €13,188 | 49 | 3 | 10.8% | €1,605 | 4.0% |
| 2nd year | 200/300/500/800 | none | €1,644 | €13,588 | 50 | 4 | 10.8% | €1,644 | 4.1% |

Five stocks and five ETFs:

| Window | Rungs | Total cap | Net | Funding | Open at end | Max/inst | Net / peak | €40k net | €40k return |
|---|---|---|---|---|---|---|---|---|---|
| 2 years | 300/500/800/1300 | 10 | €1,728 | €4,422 | 10 | 2 | 38.4% | €1,728 | 4.3% |
| 2 years | 300/500/800/1300 | 20 | €1,755 | €5,322 | 13 | 3 | 28.3% | €1,755 | 4.4% |
| 2 years | 300/500/800/1300 | 50 | €1,755 | €5,322 | 13 | 3 | 28.3% | €1,755 | 4.4% |
| 2 years | 300/500/800/1300 | none | €1,755 | €5,322 | 13 | 3 | 28.3% | €1,755 | 4.4% |
| 2 years | 200/300/500/800 | 10 | €1,120 | €2,848 | 10 | 2 | 38.6% | €1,120 | 2.8% |
| 2 years | 200/300/500/800 | 20 | €1,140 | €3,448 | 13 | 3 | 28.5% | €1,140 | 2.8% |
| 2 years | 200/300/500/800 | 50 | €1,140 | €3,448 | 13 | 3 | 28.5% | €1,140 | 2.8% |
| 2 years | 200/300/500/800 | none | €1,140 | €3,448 | 13 | 3 | 28.5% | €1,140 | 2.8% |
| 2nd year | 300/500/800/1300 | 10 | €845 | €4,385 | 10 | 3 | 16.0% | €845 | 2.1% |
| 2nd year | 300/500/800/1300 | 20 | €881 | €4,685 | 11 | 3 | 15.7% | €881 | 2.2% |
| 2nd year | 300/500/800/1300 | 50 | €881 | €4,685 | 11 | 3 | 15.7% | €881 | 2.2% |
| 2nd year | 300/500/800/1300 | none | €881 | €4,685 | 11 | 3 | 15.7% | €881 | 2.2% |
| 2nd year | 200/300/500/800 | 10 | €640 | €2,467 | 10 | 2 | 24.6% | €640 | 1.6% |
| 2nd year | 200/300/500/800 | 20 | €574 | €2,998 | 11 | 3 | 15.9% | €574 | 1.4% |
| 2nd year | 200/300/500/800 | 50 | €574 | €2,998 | 11 | 3 | 15.9% | €574 | 1.4% |
| 2nd year | 200/300/500/800 | none | €574 | €2,998 | 11 | 3 | 15.9% | €574 | 1.4% |

- **A total cap trades return for capital.** On the 91 instruments (300 rungs, 2 years) caps of 10, 20 and 50 earn €879, €1,453 and €5,433 against €13,458 uncapped, on funding of €9,417, €12,565 and €26,450 against €50,448. Net over peak capital rises with the cap, from 8.4% to 22.0%.
- **At €40k a small cap strands the cash.** With caps of 10 and 20 the net equals the unlimited run and the return is 2–4%; uncapped it is 26.5%. The cap binds before the cash does, so the strategy cannot use the account.
- **A cap of 50 costs ETFs little and stocks more.** Over 2 years the 41 ETFs earn €6,465 at cap 50 against €6,566 uncapped, with 123 signals blocked. The 50 stocks hold 65 ladders uncapped at the end, and cap 50 earns €5,489 against €6,892.
- **Small caps favour ETFs.** At cap 10 the ETFs earn 33.2% on peak capital over 2 years against 7.3% for stocks.
- **On the ten instruments only cap 10 binds.** Caps of 20 and 50 blocked no signal, so they equal no cap.

## Reading

- **More ladders earn more, because they deploy more.** Net divided by peak capital barely moves between variants (2 years: 24.2%, 23.0% and 22.0% for cap 1, cap 5 and cap 5 R2-gated; the 200-rung set gives 24.3%, 23.1%, 22.3%). The extra euros come from holding five times the capital, not from better trades. With unlimited cash cap 5 peaks at €216,000 and a €20,938 drawdown.
- **The gate cuts the capital need by about 3.5× and the drawdown by 4×** (peak €61,300 against €216,000; drawdown €4,998 against €20,938) and keeps most of the per-capital return. Even R2-gated, the peak is above the baseline's (€61,300 against €44,700), and at most five ladders were open on one instrument.
- **At €40k cap 5 is cash-bound and window-dependent.** It returns 33.4% over 2 years but 9.2% in the 1st year, below the single-ladder 12.3%, with 2,618 R1 signals and 1,016 rung fills skipped for cash. Skips go to whichever instrument comes first alphabetically that day, so the figure is one funding order, not a median.
- **Cap 5 R2-gated roughly matches the baseline with the 300 rungs and beats it with the 200 rungs.** Over 2 years it returns 26.5% against 27.1% (300) and 21.9% against 17.5% (200); in the 1st year 12.3% against 12.3% and 9.8% against 7.8%; in the 2nd year 12.5% against 11.0% and 8.5% against 7.2%. The 300 baseline already uses most of the €40k, so there is little cash left for a second ladder; the smaller rungs leave room. The 200 set returns less in absolute terms than the 300 set, so the better result is relative to its own baseline.
- **ETFs carry the return**, as in ADR 0004: 27.9–31.1% on peak capital against 16.3–18.6% for stocks over 2 years.

## Not checked

- Cap 5's €40k figures use one funding order. ADR 0004 showed that order moves a run by tens of points; a seeded median would be needed before comparing it with anything.
- Whether the gate's benefit at €40k holds outside these two years, which favoured ETFs, and whether it is the gate or simply the free cash that helps the 200-rung set. A cap of 2 or 3 with the gate was not run.
- The gate counts R2+ by legs bought. A ladder stuck at R4 for months still counts as "in action" and keeps the gate open, which is what lets an R2-gated instrument reach five ladders (`max/inst` 5 in the 91-instrument run).
- Blocked counts are signal bars, not distinct signals: a score ≥ 2 that persists for several days counts each day.
- Spreads on thin Frankfurt listings, FX, and the cost of tying €216,000 of capital in the unlimited run.

## Harness

`tools/ladder_multi_backtest.mjs` (`cap` limits ladders per instrument, `totalCap` across all instruments; the ten-instrument list is `tools/universes/top5-stocks-top5-etfs.csv`), with tests in `tests/js/run_ladder_multi_backtest.mjs`. It is a separate script, not a flag on `ladder_portfolio_backtest.mjs`: that engine keys its open ladders by instrument in about thirty places, and changing it would risk the reproducibility of the ADR 0001 and 0004 figures. It reuses that tool's bar loading, cleaning and score signals, and `computeLadders` for TPs and rung triggers.

```bash
node tools/ladder_multi_backtest.mjs --db data/universe-100.db --symbols tools/universes/diversified-91.csv \
  --start 2024-12-06 --rungs 300/500/800/1300 --capital unlimited,40000
```

Options: `--end`, `--tp` (net TP, default 13), `--cap` (default `1,5`), `--gate none,r2plus`, `--json`. Output is split into all, stocks and ETFs.
