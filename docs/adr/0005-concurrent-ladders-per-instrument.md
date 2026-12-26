# ADR 0005: Concurrent ladders on one instrument

**Status:** abandoned. On the solid mix (ADR 0007, "Every ADR on the solid mix"), cap 5 R2-gated trails buy & hold by 11.7 points a year on average and loses all 8 runs. Earlier status: proposed — tested on the 91-instrument list over three windows; cap 5 R2-gated needs far less capital than cap 5 and, at €40k with the smaller rungs, beats a single ladder in all three windows. Not adopted.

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

"Peak" is the largest cost basis held at any close; "max DD" is the largest fall of realized plus open P&L in euro. Net is realized profit after the 10% tax on gains, plus open ladders marked at the last close before tax; the tables split it into Realized and Unrealized (open ladders, before tax, negative when they are below cost). Percentages are of €40k.

| Window | Variant | Unlimited: net | Realized | Unrealized | Peak | Max DD | €40k: net | €40k realized | €40k unrealized | Return | Max DD |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | cap 1 | €10,831 | €12,318 | −€1,488 | €44,700 | €4,691 | €10,842 | €12,288 | −€1,446 | 27.1% | 11.5% |
| 2 years | cap 5 | €49,736 | €59,305 | −€9,569 | €216,000 | €20,938 | €13,357 | €14,285 | −€928 | 33.4% | 15.3% |
| 2 years | cap 5 R2-gated | €13,458 | €16,145 | −€2,687 | €61,300 | €4,998 | €10,619 | €14,449 | −€3,830 | 26.5% | 12.0% |
| 2nd year | cap 1 | €4,411 | €5,447 | −€1,035 | €37,300 | €2,650 | €4,411 | €5,447 | −€1,035 | 11.0% | 5.9% |
| 2nd year | cap 5 | €21,652 | €26,804 | −€5,152 | €174,400 | €12,508 | €10,196 | €12,212 | −€2,016 | 25.5% | 6.9% |
| 2nd year | cap 5 R2-gated | €5,143 | €6,170 | −€1,027 | €47,400 | €3,559 | €5,006 | €6,130 | −€1,124 | 12.5% | 7.9% |
| 1st year | cap 1 | €4,851 | €6,078 | −€1,227 | €42,900 | €4,691 | €4,939 | €6,076 | −€1,137 | 12.3% | 11.5% |
| 1st year | cap 5 | €21,949 | €28,489 | −€6,539 | €201,000 | €20,938 | €3,676 | €6,165 | −€2,488 | 9.2% | 15.3% |
| 1st year | cap 5 R2-gated | €6,127 | €7,731 | −€1,605 | €51,500 | €4,998 | €4,903 | €6,527 | −€1,624 | 12.3% | 12.0% |

## Results, rungs 200/300/500/800

| Window | Variant | Unlimited: net | Realized | Unrealized | Peak | Max DD | €40k: net | €40k realized | €40k unrealized | Return | Max DD |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | cap 1 | €7,007 | €7,975 | −€968 | €28,800 | €3,103 | €7,007 | €7,975 | −€968 | 17.5% | 7.6% |
| 2 years | cap 5 | €32,413 | €38,559 | −€6,147 | €140,600 | €13,879 | €12,274 | €12,645 | −€371 | 30.7% | 16.1% |
| 2 years | cap 5 R2-gated | €8,773 | €10,513 | −€1,740 | €39,400 | €3,308 | €8,773 | €10,513 | −€1,740 | 21.9% | 8.1% |
| 2nd year | cap 1 | €2,868 | €3,549 | −€680 | €24,200 | €1,697 | €2,868 | €3,549 | −€680 | 7.2% | 3.9% |
| 2nd year | cap 5 | €14,353 | €17,721 | −€3,368 | €113,200 | €8,026 | €9,039 | €11,520 | −€2,481 | 22.6% | 7.5% |
| 2nd year | cap 5 R2-gated | €3,386 | €4,074 | −€689 | €30,700 | €2,283 | €3,386 | €4,074 | −€689 | 8.5% | 5.3% |
| 1st year | cap 1 | €3,124 | €3,917 | −€793 | €27,600 | €3,103 | €3,124 | €3,917 | −€793 | 7.8% | 7.6% |
| 1st year | cap 5 | €14,116 | €18,203 | −€4,086 | €129,400 | €13,879 | €3,570 | €5,897 | −€2,328 | 8.9% | 16.1% |
| 1st year | cap 5 R2-gated | €3,919 | €4,963 | −€1,044 | €33,300 | €3,308 | €3,919 | €4,963 | −€1,044 | 9.8% | 8.1% |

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

Rungs 300/500/800/1300:

| Half | Window | Variant | Net | Realized | Unrealized | Funding | Max DD | Closed | Open | Max/inst | Net / peak |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Stocks (5) | 2 years | cap 1 | €760 | €859 | −€99 | €2,961 (init €600, +5) | €296 | 15 | 5 | 1 | 25.3% |
| Stocks (5) | 2 years | cap 5 | €3,826 | €4,153 | −€327 | €12,765 (init €600, +19) | €1,281 | 69 | 21 | 5 | 29.4% |
| Stocks (5) | 2 years | cap 5 R2-gated | €962 | €1,060 | −€97 | €3,861 (init €600, +7) | €394 | 20 | 7 | 3 | 24.7% |
| Stocks (5) | 2nd year | cap 1 | €304 | €498 | −€194 | €1,918 (init €300, +5) | €289 | 11 | 3 | 1 | 13.8% |
| Stocks (5) | 2nd year | cap 5 | €1,354 | €2,180 | −€827 | €8,684 (init €300, +18) | €1,274 | 50 | 12 | 5 | 13.4% |
| Stocks (5) | 2nd year | cap 5 R2-gated | €344 | €537 | −€193 | €2,802 (init €300, +8) | €432 | 12 | 5 | 3 | 10.4% |
| Stocks (5) | 1st year | cap 1 | €429 | €482 | −€53 | €2,961 (init €600, +5) | €296 | 7 | 4 | 1 | 14.3% |
| Stocks (5) | 1st year | cap 5 | €1,986 | €2,239 | −€252 | €12,765 (init €600, +19) | €1,281 | 32 | 19 | 5 | 15.3% |
| Stocks (5) | 1st year | cap 5 R2-gated | €552 | €605 | −€53 | €3,861 (init €600, +7) | €317 | 10 | 4 | 2 | 14.2% |
| ETFs (5) | 2 years | cap 1 | €717 | €594 | €123 | €1,500 (init €300, +4) | €163 | 13 | 5 | 1 | 35.9% |
| ETFs (5) | 2 years | cap 5 | €3,866 | €3,467 | €400 | €7,305 (init €300, +22) | €640 | 76 | 25 | 5 | 45.5% |
| ETFs (5) | 2 years | cap 5 R2-gated | €792 | €634 | €158 | €1,666 (init €300, +6) | €163 | 14 | 6 | 2 | 34.5% |
| ETFs (5) | 2nd year | cap 1 | €461 | €338 | €123 | €1,662 (init €600, +4) | €115 | 7 | 5 | 1 | 23.1% |
| ETFs (5) | 2nd year | cap 5 | €2,248 | €1,821 | €428 | €7,478 (init €600, +16) | €488 | 36 | 25 | 5 | 26.5% |
| ETFs (5) | 2nd year | cap 5 R2-gated | €536 | €378 | €158 | €1,922 (init €600, +5) | €115 | 8 | 6 | 2 | 23.3% |
| ETFs (5) | 1st year | cap 1 | €217 | €235 | −€18 | €1,500 (init €300, +4) | €163 | 6 | 4 | 1 | 14.5% |
| ETFs (5) | 1st year | cap 5 | €1,369 | €1,333 | €36 | €7,305 (init €300, +22) | €640 | 34 | 22 | 5 | 18.2% |
| ETFs (5) | 1st year | cap 5 R2-gated | €217 | €235 | −€18 | €1,500 (init €300, +4) | €163 | 6 | 4 | 1 | 14.5% |

Rungs 200/300/500/800:

| Half | Window | Variant | Net | Realized | Unrealized | Funding | Max DD | Closed | Open | Max/inst | Net / peak |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Stocks (5) | 2 years | cap 1 | €490 | €551 | −€61 | €1,874 (init €400, +5) | €196 | 15 | 5 | 1 | 25.8% |
| Stocks (5) | 2 years | cap 5 | €2,476 | €2,678 | −€202 | €8,143 (init €400, +19) | €849 | 69 | 21 | 5 | 28.5% |
| Stocks (5) | 2 years | cap 5 R2-gated | €622 | €685 | −€63 | €2,474 (init €400, +7) | €248 | 20 | 7 | 3 | 24.9% |
| Stocks (5) | 2nd year | cap 1 | €177 | €302 | −€125 | €1,245 (init €200, +5) | €180 | 10 | 3 | 1 | 12.6% |
| Stocks (5) | 2nd year | cap 5 | €875 | €1,411 | −€536 | €5,689 (init €200, +18) | €790 | 49 | 12 | 5 | 13.7% |
| Stocks (5) | 2nd year | cap 5 R2-gated | €227 | €354 | −€127 | €1,772 (init €200, +8) | €273 | 12 | 5 | 3 | 10.8% |
| Stocks (5) | 1st year | cap 1 | €269 | €304 | −€35 | €1,874 (init €400, +5) | €196 | 7 | 4 | 1 | 14.2% |
| Stocks (5) | 1st year | cap 5 | €1,258 | €1,426 | −€168 | €8,143 (init €400, +19) | €849 | 32 | 19 | 5 | 15.2% |
| Stocks (5) | 1st year | cap 5 R2-gated | €351 | €386 | −€35 | €2,474 (init €400, +7) | €210 | 10 | 4 | 2 | 14.0% |
| ETFs (5) | 2 years | cap 1 | €467 | €392 | €76 | €1,000 (init €200, +4) | €109 | 13 | 5 | 1 | 36.0% |
| ETFs (5) | 2 years | cap 5 | €2,538 | €2,285 | €253 | €4,870 (init €200, +22) | €426 | 76 | 25 | 5 | 45.3% |
| ETFs (5) | 2 years | cap 5 R2-gated | €518 | €418 | €99 | €1,082 (init €200, +6) | €109 | 14 | 6 | 2 | 34.5% |
| ETFs (5) | 2nd year | cap 1 | €297 | €221 | €76 | €1,079 (init €400, +4) | €77 | 7 | 5 | 1 | 22.8% |
| ETFs (5) | 2nd year | cap 5 | €1,460 | €1,188 | €272 | €4,936 (init €400, +16) | €325 | 36 | 25 | 5 | 26.1% |
| ETFs (5) | 2nd year | cap 5 R2-gated | €347 | €248 | €99 | €1,252 (init €400, +5) | €77 | 8 | 6 | 2 | 23.1% |
| ETFs (5) | 1st year | cap 1 | €145 | €157 | −€12 | €1,000 (init €200, +4) | €109 | 6 | 4 | 1 | 14.5% |
| ETFs (5) | 1st year | cap 5 | €912 | €889 | €24 | €4,870 (init €200, +22) | €426 | 34 | 22 | 5 | 18.2% |
| ETFs (5) | 1st year | cap 5 R2-gated | €145 | €157 | −€12 | €1,000 (init €200, +4) | €109 | 6 | 4 | 1 | 14.5% |

- Five instruments give few ladders: cap 1 closes 6 to 15 over a window, so single figures move by tens of euros on one trade.
- With so few instruments cap 5 does better per euro of peak capital than cap 1 (2 years, 300 rungs: stocks 29.4% against 25.3%, ETFs 45.5% against 35.9%), the reverse of the 91-instrument run, where it was a point or two lower. Cap 5 R2-gated is close to cap 1 (24.7% and 34.5%).
- The ETFs return more per euro than the stocks again, 34.5–45.5% against 24.7–29.4%.
- In the 1st year the ETFs' cap 5 R2-gated is identical to cap 1 (€217 on €1,500): the gate never let a second ladder open.

## Cap 10

Cap 10, ungated and R2-gated, over the 2 years and the 2nd year. Same rules, unlimited cash for net, funding and drawdown; the last three columns repeat the run with €40k.

91 instruments, rungs 300/500/800/1300:

| Window | Variant | Net | Realized | Unrealized | Funding | Max DD | Closed | Open | Max/inst | Net / peak | €40k net | €40k realized | €40k unrealized | €40k return | €40k max DD |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | cap 5 | €49,736 | €59,305 | −€9,569 | €195,749 (init €3,000, +56) | €20,938 | 1097 | 422 | 5 | 23.0% | €13,357 | €14,285 | −€928 | 33.4% | 15.3% |
| 2 years | cap 5 R2-gated | €13,458 | €16,145 | −€2,687 | €50,448 (init €3,000, +36) | €4,998 | 295 | 115 | 5 | 22.0% | €10,619 | €14,449 | −€3,830 | 26.5% | 12.0% |
| 2 years | cap 10 | €90,116 | €107,367 | −€17,251 | €358,571 (init €3,000, +69) | €36,547 | 1997 | 809 | 10 | 21.8% | €13,233 | €13,023 | €210 | 33.1% | 14.9% |
| 2 years | cap 10 R2-gated | €13,458 | €16,145 | −€2,687 | €50,448 (init €3,000, +36) | €4,998 | 295 | 115 | 5 | 22.0% | €10,619 | €14,449 | −€3,830 | 26.5% | 12.0% |
| 2nd year | cap 5 | €21,652 | €26,804 | −€5,152 | €147,869 (init €2,700, +63) | €12,508 | 598 | 398 | 5 | 12.4% | €10,196 | €12,212 | −€2,016 | 25.5% | 6.9% |
| 2nd year | cap 5 R2-gated | €5,143 | €6,170 | −€1,027 | €41,309 (init €2,700, +40) | €3,559 | 138 | 105 | 4 | 10.8% | €5,006 | €6,130 | −€1,124 | 12.5% | 7.9% |
| 2nd year | cap 10 | €38,474 | €45,854 | −€7,380 | €278,443 (init €2,700, +79) | €23,872 | 1023 | 749 | 10 | 11.9% | €11,139 | €12,783 | −€1,644 | 27.8% | 6.3% |
| 2nd year | cap 10 R2-gated | €5,143 | €6,170 | −€1,027 | €41,309 (init €2,700, +40) | €3,559 | 138 | 105 | 4 | 10.8% | €5,006 | €6,130 | −€1,124 | 12.5% | 7.9% |

91 instruments, rungs 200/300/500/800:

| Window | Variant | Net | Realized | Unrealized | Funding | Max DD | Closed | Open | Max/inst | Net / peak | €40k net | €40k realized | €40k unrealized | €40k return | €40k max DD |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | cap 5 | €32,413 | €38,559 | −€6,147 | €125,908 (init €2,000, +56) | €13,879 | 1092 | 422 | 5 | 23.1% | €12,274 | €12,645 | −€371 | 30.7% | 16.1% |
| 2 years | cap 5 R2-gated | €8,773 | €10,513 | −€1,740 | €32,599 (init €2,000, +36) | €3,308 | 295 | 115 | 5 | 22.3% | €8,773 | €10,513 | −€1,740 | 21.9% | 8.1% |
| 2 years | cap 10 | €58,800 | €69,833 | −€11,034 | €230,989 (init €2,000, +69) | €24,207 | 1991 | 811 | 10 | 21.9% | €11,763 | €12,764 | −€1,001 | 29.4% | 14.6% |
| 2 years | cap 10 R2-gated | €8,773 | €10,513 | −€1,740 | €32,599 (init €2,000, +36) | €3,308 | 295 | 115 | 5 | 22.3% | €8,773 | €10,513 | −€1,740 | 21.9% | 8.1% |
| 2nd year | cap 5 | €14,353 | €17,721 | −€3,368 | €95,661 (init €1,800, +62) | €8,026 | 596 | 398 | 5 | 12.7% | €9,039 | €11,520 | −€2,481 | 22.6% | 7.5% |
| 2nd year | cap 5 R2-gated | €3,386 | €4,074 | −€689 | €26,678 (init €1,800, +39) | €2,283 | 138 | 105 | 4 | 11.0% | €3,386 | €4,074 | −€689 | 8.5% | 5.3% |
| 2nd year | cap 10 | €25,079 | €30,190 | −€5,111 | €180,874 (init €1,800, +75) | €15,340 | 1021 | 749 | 10 | 11.9% | €10,304 | €12,241 | −€1,937 | 25.8% | 6.9% |
| 2nd year | cap 10 R2-gated | €3,386 | €4,074 | −€689 | €26,678 (init €1,800, +39) | €2,283 | 138 | 105 | 4 | 11.0% | €3,386 | €4,074 | −€689 | 8.5% | 5.3% |

Five stocks and five ETFs, rungs 300/500/800/1300:

| Window | Variant | Net | Realized | Unrealized | Funding | Max DD | Closed | Open | Max/inst | Net / peak | €40k net | €40k realized | €40k unrealized | €40k return | €40k max DD |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | cap 5 | €7,692 | €7,620 | €73 | €18,893 (init €300, +34) | €1,733 | 145 | 46 | 5 | 36.1% | €7,692 | €7,620 | €73 | 19.2% | 4.3% |
| 2 years | cap 5 R2-gated | €1,755 | €1,694 | €61 | €5,322 (init €300, +12) | €484 | 34 | 13 | 3 | 28.3% | €1,755 | €1,694 | €61 | 4.4% | 1.2% |
| 2 years | cap 10 | €13,624 | €13,210 | €414 | €34,282 (init €300, +48) | €3,248 | 256 | 88 | 10 | 33.2% | €13,624 | €13,210 | €414 | 34.1% | 7.9% |
| 2 years | cap 10 R2-gated | €1,755 | €1,694 | €61 | €5,322 (init €300, +12) | €484 | 34 | 13 | 3 | 28.3% | €1,755 | €1,694 | €61 | 4.4% | 1.2% |
| 2nd year | cap 5 | €3,602 | €4,001 | −€399 | €15,556 (init €900, +21) | €1,499 | 86 | 37 | 5 | 19.4% | €3,602 | €4,001 | −€399 | 9.0% | 3.5% |
| 2nd year | cap 5 R2-gated | €881 | €915 | −€35 | €4,685 (init €900, +10) | €487 | 20 | 11 | 3 | 15.7% | €881 | €915 | −€35 | 2.2% | 1.2% |
| 2nd year | cap 10 | €5,978 | €6,375 | −€397 | €29,303 (init €900, +43) | €2,638 | 145 | 70 | 10 | 16.8% | €5,978 | €6,375 | −€397 | 14.9% | 5.8% |
| 2nd year | cap 10 R2-gated | €881 | €915 | −€35 | €4,685 (init €900, +10) | €487 | 20 | 11 | 3 | 15.7% | €881 | €915 | −€35 | 2.2% | 1.2% |

Five stocks and five ETFs, rungs 200/300/500/800:

| Window | Variant | Net | Realized | Unrealized | Funding | Max DD | Closed | Open | Max/inst | Net / peak | €40k net | €40k realized | €40k unrealized | €40k return | €40k max DD |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | cap 5 | €5,014 | €4,963 | €51 | €12,229 (init €200, +34) | €1,150 | 145 | 46 | 5 | 35.1% | €5,014 | €4,963 | €51 | 12.5% | 2.8% |
| 2 years | cap 5 R2-gated | €1,140 | €1,104 | €36 | €3,448 (init €200, +12) | €309 | 34 | 13 | 3 | 28.5% | €1,140 | €1,104 | €36 | 2.8% | 0.8% |
| 2 years | cap 10 | €8,907 | €8,634 | €273 | €22,288 (init €200, +48) | €2,150 | 256 | 88 | 10 | 32.9% | €8,907 | €8,634 | €273 | 22.3% | 5.3% |
| 2 years | cap 10 R2-gated | €1,140 | €1,104 | €36 | €3,448 (init €200, +12) | €309 | 34 | 13 | 3 | 28.5% | €1,140 | €1,104 | €36 | 2.8% | 0.8% |
| 2nd year | cap 5 | €2,335 | €2,598 | −€264 | €10,137 (init €600, +21) | €959 | 85 | 37 | 5 | 19.5% | €2,335 | €2,598 | −€264 | 5.8% | 2.3% |
| 2nd year | cap 5 R2-gated | €574 | €602 | −€28 | €2,998 (init €600, +10) | €310 | 20 | 11 | 3 | 15.9% | €574 | €602 | −€28 | 1.4% | 0.8% |
| 2nd year | cap 10 | €3,914 | €4,181 | −€268 | €18,871 (init €600, +46) | €1,690 | 144 | 70 | 10 | 17.0% | €3,914 | €4,181 | −€268 | 9.8% | 3.9% |
| 2nd year | cap 10 R2-gated | €574 | €602 | −€28 | €2,998 (init €600, +10) | €310 | 20 | 11 | 3 | 15.9% | €574 | €602 | −€28 | 1.4% | 0.8% |

- **Cap 10 R2-gated is cap 5 R2-gated.** At most five ladders were ever open on one instrument (4 in the 2nd year of the 91, 3 on the ten). In the 91-instrument 2-year run cap 5 blocked one signal that cap 10 blocked by the gate instead, so the two runs trade identically. The gate is the limit, not the cap.
- **Ungated, doubling the cap roughly doubles everything and the per-euro return holds.** 91 instruments, 2 years, 300 rungs: net €49,736 to €90,116, funding €195,749 to €358,571, net over peak 23.0% to 21.8%. The funding for ten ladders per instrument is more than nine times the €40k.
- **At €40k cap 10 buys nothing over cap 5.** 33.1% against 33.4% over 2 years, 27.8% against 25.5% in the 2nd year; the cash runs out first, with the same two-fold funding order caveat as before.
- **On the ten instruments cap 10 earns less per euro than cap 5** (2 years, 300 rungs: 33.2% against 36.1% on peak capital) and needs €34,282 against €18,893.

## Total cap

The cap is also tested as a limit on open ladders across all instruments, with the R2 gate kept per instrument and no per-instrument cap. A signal that finds the total reached is dropped. Same-day signals take slots in alphabetical order of symbol, so the capped figures are one slot order, not a median. Net, funding and the open count are unlimited-cash runs; the last two columns repeat the run with €40k.

91 instruments:

| Window | Rungs | Total cap | Net | Realized | Unrealized | Funding | Open at end | Max/inst | Net / peak | €40k net | €40k realized | €40k unrealized | €40k return |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | 300/500/800/1300 | 10 | €879 | €1,864 | −€985 | €9,417 | 10 | 3 | 8.4% | €879 | €1,864 | −€985 | 2.2% |
| 2 years | 300/500/800/1300 | 20 | €1,453 | €3,147 | −€1,694 | €12,565 | 20 | 3 | 9.8% | €1,453 | €3,147 | −€1,694 | 3.6% |
| 2 years | 300/500/800/1300 | 50 | €5,433 | €7,925 | −€2,491 | €26,450 | 50 | 4 | 18.0% | €5,433 | €7,925 | −€2,491 | 13.6% |
| 2 years | 300/500/800/1300 | none | €13,458 | €16,145 | −€2,687 | €50,448 | 115 | 5 | 22.0% | €10,619 | €14,449 | −€3,830 | 26.5% |
| 2 years | 200/300/500/800 | 10 | €614 | €1,237 | −€623 | €5,870 | 10 | 3 | 9.3% | €614 | €1,237 | −€623 | 1.5% |
| 2 years | 200/300/500/800 | 20 | €1,054 | €1,960 | −€906 | €8,053 | 20 | 3 | 11.2% | €1,054 | €1,960 | −€906 | 2.6% |
| 2 years | 200/300/500/800 | 50 | €3,909 | €5,260 | −€1,351 | €16,867 | 50 | 4 | 20.3% | €3,909 | €5,260 | −€1,351 | 9.8% |
| 2 years | 200/300/500/800 | none | €8,773 | €10,513 | −€1,740 | €32,599 | 115 | 5 | 22.3% | €8,773 | €10,513 | −€1,740 | 21.9% |
| 2nd year | 300/500/800/1300 | 10 | €892 | €946 | −€54 | €4,878 | 10 | 2 | 16.8% | €892 | €946 | −€54 | 2.2% |
| 2nd year | 300/500/800/1300 | 20 | €1,579 | €1,708 | −€129 | €7,314 | 20 | 2 | 19.0% | €1,579 | €1,708 | −€129 | 3.9% |
| 2nd year | 300/500/800/1300 | 50 | €3,582 | €4,420 | −€838 | €18,296 | 50 | 3 | 16.7% | €3,582 | €4,420 | −€838 | 9.0% |
| 2nd year | 300/500/800/1300 | none | €5,143 | €6,170 | −€1,027 | €41,309 | 105 | 4 | 10.8% | €5,006 | €6,130 | −€1,124 | 12.5% |
| 2nd year | 200/300/500/800 | 10 | €522 | €609 | −€87 | €3,488 | 10 | 2 | 14.1% | €522 | €609 | −€87 | 1.3% |
| 2nd year | 200/300/500/800 | 20 | €1,026 | €1,117 | −€91 | €5,112 | 20 | 2 | 18.0% | €1,026 | €1,117 | −€91 | 2.6% |
| 2nd year | 200/300/500/800 | 50 | €2,344 | €2,889 | −€545 | €12,200 | 50 | 3 | 16.7% | €2,344 | €2,889 | −€545 | 5.9% |
| 2nd year | 200/300/500/800 | none | €3,386 | €4,074 | −€689 | €26,678 | 105 | 4 | 11.0% | €3,386 | €4,074 | −€689 | 8.5% |

50 stocks:

| Window | Rungs | Total cap | Net | Realized | Unrealized | Funding | Open at end | Max/inst | Net / peak | €40k net | €40k realized | €40k unrealized | €40k return |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | 300/500/800/1300 | 10 | €860 | €2,322 | −€1,463 | €10,483 | 10 | 2 | 7.3% | €860 | €2,322 | −€1,463 | 2.1% |
| 2 years | 300/500/800/1300 | 20 | €1,657 | €3,170 | −€1,513 | €13,714 | 20 | 2 | 10.5% | €1,657 | €3,170 | −€1,513 | 4.1% |
| 2 years | 300/500/800/1300 | 50 | €5,489 | €8,122 | −€2,633 | €29,378 | 50 | 4 | 15.8% | €5,489 | €8,122 | −€2,633 | 13.7% |
| 2 years | 300/500/800/1300 | none | €6,892 | €9,639 | −€2,746 | €36,022 | 65 | 5 | 16.3% | €6,892 | €9,639 | −€2,746 | 17.2% |
| 2 years | 200/300/500/800 | 10 | €528 | €1,437 | −€909 | €6,249 | 10 | 3 | 7.4% | €528 | €1,437 | −€909 | 1.3% |
| 2 years | 200/300/500/800 | 20 | €764 | €1,941 | −€1,177 | €8,388 | 20 | 3 | 7.9% | €764 | €1,941 | −€1,177 | 1.9% |
| 2 years | 200/300/500/800 | 50 | €3,289 | €4,980 | −€1,690 | €18,687 | 50 | 4 | 14.9% | €3,289 | €4,980 | −€1,690 | 8.2% |
| 2 years | 200/300/500/800 | none | €4,471 | €6,230 | −€1,759 | €23,105 | 65 | 5 | 16.4% | €4,471 | €6,230 | −€1,759 | 11.2% |
| 2nd year | 300/500/800/1300 | 10 | €473 | €832 | −€359 | €4,833 | 10 | 2 | 8.9% | €473 | €832 | −€359 | 1.2% |
| 2nd year | 300/500/800/1300 | 20 | €925 | €1,923 | −€999 | €8,789 | 20 | 3 | 9.2% | €925 | €1,923 | −€999 | 2.3% |
| 2nd year | 300/500/800/1300 | 50 | €2,471 | €3,507 | −€1,037 | €18,393 | 50 | 3 | 11.3% | €2,471 | €3,507 | −€1,037 | 6.2% |
| 2nd year | 300/500/800/1300 | none | €2,631 | €3,661 | −€1,030 | €20,239 | 55 | 3 | 11.0% | €2,631 | €3,661 | −€1,030 | 6.6% |
| 2nd year | 200/300/500/800 | 10 | €280 | €568 | −€288 | €3,458 | 10 | 2 | 7.6% | €280 | €568 | −€288 | 0.7% |
| 2nd year | 200/300/500/800 | 20 | €803 | €1,323 | −€520 | €5,946 | 20 | 3 | 12.2% | €803 | €1,323 | −€520 | 2.0% |
| 2nd year | 200/300/500/800 | 50 | €1,665 | €2,336 | −€672 | €12,234 | 50 | 3 | 12.0% | €1,665 | €2,336 | −€672 | 4.2% |
| 2nd year | 200/300/500/800 | none | €1,742 | €2,410 | −€669 | €13,208 | 55 | 3 | 11.2% | €1,742 | €2,410 | −€669 | 4.4% |

41 ETFs:

| Window | Rungs | Total cap | Net | Realized | Unrealized | Funding | Open at end | Max/inst | Net / peak | €40k net | €40k realized | €40k unrealized | €40k return |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | 300/500/800/1300 | 10 | €1,495 | €1,503 | −€8 | €4,422 | 10 | 1 | 33.2% | €1,495 | €1,503 | −€8 | 3.7% |
| 2 years | 300/500/800/1300 | 20 | €3,202 | €3,326 | −€125 | €9,759 | 20 | 2 | 32.0% | €3,202 | €3,326 | −€125 | 8.0% |
| 2 years | 300/500/800/1300 | 50 | €6,465 | €6,426 | €40 | €20,140 | 49 | 3 | 28.2% | €6,465 | €6,426 | €40 | 16.2% |
| 2 years | 300/500/800/1300 | none | €6,566 | €6,507 | €59 | €20,740 | 50 | 4 | 27.9% | €6,566 | €6,507 | €59 | 16.4% |
| 2 years | 200/300/500/800 | 10 | €961 | €962 | −€2 | €2,848 | 10 | 1 | 33.1% | €961 | €962 | −€2 | 2.4% |
| 2 years | 200/300/500/800 | 20 | €2,185 | €2,264 | −€80 | €6,239 | 20 | 2 | 34.1% | €2,185 | €2,264 | −€80 | 5.5% |
| 2 years | 200/300/500/800 | 50 | €4,235 | €4,228 | €6 | €13,060 | 49 | 3 | 28.6% | €4,235 | €4,228 | €6 | 10.6% |
| 2 years | 200/300/500/800 | none | €4,302 | €4,282 | €19 | €13,460 | 50 | 4 | 28.3% | €4,302 | €4,282 | €19 | 10.8% |
| 2nd year | 300/500/800/1300 | 10 | €862 | €793 | €69 | €3,000 | 10 | 1 | 28.7% | €862 | €793 | €69 | 2.2% |
| 2nd year | 300/500/800/1300 | 20 | €1,403 | €1,527 | −€124 | €7,312 | 20 | 1 | 15.9% | €1,403 | €1,527 | −€124 | 3.5% |
| 2nd year | 300/500/800/1300 | 50 | €2,453 | €2,470 | −€17 | €20,469 | 49 | 3 | 10.7% | €2,453 | €2,470 | −€17 | 6.1% |
| 2nd year | 300/500/800/1300 | none | €2,512 | €2,509 | €3 | €21,069 | 50 | 4 | 10.7% | €2,512 | €2,509 | €3 | 6.3% |
| 2nd year | 200/300/500/800 | 10 | €575 | €529 | €46 | €2,000 | 10 | 1 | 28.7% | €575 | €529 | €46 | 1.4% |
| 2nd year | 200/300/500/800 | 20 | €928 | €1,014 | −€86 | €4,712 | 20 | 1 | 16.3% | €928 | €1,014 | −€86 | 2.3% |
| 2nd year | 200/300/500/800 | 50 | €1,605 | €1,638 | −€33 | €13,188 | 49 | 3 | 10.8% | €1,605 | €1,638 | −€33 | 4.0% |
| 2nd year | 200/300/500/800 | none | €1,644 | €1,664 | −€20 | €13,588 | 50 | 4 | 10.8% | €1,644 | €1,664 | −€20 | 4.1% |

Five stocks and five ETFs:

| Window | Rungs | Total cap | Net | Realized | Unrealized | Funding | Open at end | Max/inst | Net / peak | €40k net | €40k realized | €40k unrealized | €40k return |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | 300/500/800/1300 | 10 | €1,728 | €1,610 | €118 | €4,422 | 10 | 2 | 38.4% | €1,728 | €1,610 | €118 | 4.3% |
| 2 years | 300/500/800/1300 | 20 | €1,755 | €1,694 | €61 | €5,322 | 13 | 3 | 28.3% | €1,755 | €1,694 | €61 | 4.4% |
| 2 years | 300/500/800/1300 | 50 | €1,755 | €1,694 | €61 | €5,322 | 13 | 3 | 28.3% | €1,755 | €1,694 | €61 | 4.4% |
| 2 years | 300/500/800/1300 | none | €1,755 | €1,694 | €61 | €5,322 | 13 | 3 | 28.3% | €1,755 | €1,694 | €61 | 4.4% |
| 2 years | 200/300/500/800 | 10 | €1,120 | €1,048 | €72 | €2,848 | 10 | 2 | 38.6% | €1,120 | €1,048 | €72 | 2.8% |
| 2 years | 200/300/500/800 | 20 | €1,140 | €1,104 | €36 | €3,448 | 13 | 3 | 28.5% | €1,140 | €1,104 | €36 | 2.8% |
| 2 years | 200/300/500/800 | 50 | €1,140 | €1,104 | €36 | €3,448 | 13 | 3 | 28.5% | €1,140 | €1,104 | €36 | 2.8% |
| 2 years | 200/300/500/800 | none | €1,140 | €1,104 | €36 | €3,448 | 13 | 3 | 28.5% | €1,140 | €1,104 | €36 | 2.8% |
| 2nd year | 300/500/800/1300 | 10 | €845 | €915 | −€70 | €4,385 | 10 | 3 | 16.0% | €845 | €915 | −€70 | 2.1% |
| 2nd year | 300/500/800/1300 | 20 | €881 | €915 | −€35 | €4,685 | 11 | 3 | 15.7% | €881 | €915 | −€35 | 2.2% |
| 2nd year | 300/500/800/1300 | 50 | €881 | €915 | −€35 | €4,685 | 11 | 3 | 15.7% | €881 | €915 | −€35 | 2.2% |
| 2nd year | 300/500/800/1300 | none | €881 | €915 | −€35 | €4,685 | 11 | 3 | 15.7% | €881 | €915 | −€35 | 2.2% |
| 2nd year | 200/300/500/800 | 10 | €640 | €602 | €38 | €2,467 | 10 | 2 | 24.6% | €640 | €602 | €38 | 1.6% |
| 2nd year | 200/300/500/800 | 20 | €574 | €602 | −€28 | €2,998 | 11 | 3 | 15.9% | €574 | €602 | −€28 | 1.4% |
| 2nd year | 200/300/500/800 | 50 | €574 | €602 | −€28 | €2,998 | 11 | 3 | 15.9% | €574 | €602 | −€28 | 1.4% |
| 2nd year | 200/300/500/800 | none | €574 | €602 | −€28 | €2,998 | 11 | 3 | 15.9% | €574 | €602 | −€28 | 1.4% |

- **A total cap trades return for capital.** On the 91 instruments (300 rungs, 2 years) caps of 10, 20 and 50 earn €879, €1,453 and €5,433 against €13,458 uncapped, on funding of €9,417, €12,565 and €26,450 against €50,448. Net over peak capital rises with the cap, from 8.4% to 22.0%.
- **At €40k a small cap strands the cash.** With caps of 10 and 20 the net equals the unlimited run and the return is 2–4%; uncapped it is 26.5%. The cap binds before the cash does, so the strategy cannot use the account.
- **A cap of 50 costs ETFs little and stocks more.** Over 2 years the 41 ETFs earn €6,465 at cap 50 against €6,566 uncapped, with 123 signals blocked. The 50 stocks hold 65 ladders uncapped at the end, and cap 50 earns €5,489 against €6,892.
- **Small caps favour ETFs.** At cap 10 the ETFs earn 33.2% on peak capital over 2 years against 7.3% for stocks.
- **On the ten instruments only cap 10 binds.** Caps of 20 and 50 blocked no signal, so they equal no cap.

## R3 gate

The gate is moved from R2 to R3: a new R1 opens only when every open ladder on the instrument has bought its third rung. Per-instrument cap 10, no total cap, so the gate is the only limit. "R4 closed + open" counts ladders that sold at R4 and ladders still at R4 at the end of the window. The R2 rows repeat the R2-gated runs above for comparison.

91 instruments:

| Window | Rungs | Gate | Net | Realized | Unrealized | Funding | Open at end | Max/inst | R4 closed + open | Net / peak | €40k net | €40k realized | €40k unrealized | €40k return |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | 300/500/800/1300 | R2 | €13,458 | €16,145 | −€2,687 | €50,448 | 115 | 5 | 1 + 1 | 22.0% | €10,619 | €14,449 | −€3,830 | 26.5% |
| 2 years | 300/500/800/1300 | R3 | €11,975 | €13,558 | −€1,583 | €42,526 | 96 | 3 | 1 + 1 | 25.1% | €11,540 | €13,195 | −€1,655 | 28.9% |
| 2 years | 200/300/500/800 | R2 | €8,773 | €10,513 | −€1,740 | €32,599 | 115 | 5 | 1 + 1 | 22.3% | €8,773 | €10,513 | −€1,740 | 21.9% |
| 2 years | 200/300/500/800 | R3 | €7,729 | €8,764 | −€1,035 | €27,351 | 96 | 3 | 1 + 1 | 25.1% | €7,729 | €8,764 | −€1,035 | 19.3% |
| 2nd year | 300/500/800/1300 | R2 | €5,143 | €6,170 | −€1,027 | €41,309 | 105 | 4 | 0 + 0 | 10.8% | €5,006 | €6,130 | −€1,124 | 12.5% |
| 2nd year | 300/500/800/1300 | R3 | €4,695 | €5,608 | −€913 | €33,731 | 90 | 2 | 0 + 0 | 11.9% | €4,695 | €5,608 | −€913 | 11.7% |
| 2nd year | 200/300/500/800 | R2 | €3,386 | €4,074 | −€689 | €26,678 | 105 | 4 | 0 + 0 | 11.0% | €3,386 | €4,074 | −€689 | 8.5% |
| 2nd year | 200/300/500/800 | R3 | €3,049 | €3,657 | −€607 | €21,869 | 90 | 2 | 0 + 0 | 12.0% | €3,049 | €3,657 | −€607 | 7.6% |

50 stocks:

| Window | Rungs | Gate | Net | Realized | Unrealized | Funding | Open at end | Max/inst | R4 closed + open | Net / peak | €40k net | €40k realized | €40k unrealized | €40k return |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | 300/500/800/1300 | R2 | €6,892 | €9,639 | −€2,746 | €36,022 | 65 | 5 | 1 + 1 | 16.3% | €6,892 | €9,639 | −€2,746 | 17.2% |
| 2 years | 300/500/800/1300 | R3 | €6,258 | €7,851 | −€1,593 | €28,663 | 54 | 3 | 1 + 1 | 18.5% | €6,258 | €7,851 | −€1,593 | 15.6% |
| 2 years | 200/300/500/800 | R2 | €4,471 | €6,230 | −€1,759 | €23,105 | 65 | 5 | 1 + 1 | 16.4% | €4,471 | €6,230 | −€1,759 | 11.2% |
| 2 years | 200/300/500/800 | R3 | €4,015 | €5,041 | −€1,026 | €18,287 | 54 | 3 | 1 + 1 | 18.6% | €4,015 | €5,041 | −€1,026 | 10.0% |
| 2nd year | 300/500/800/1300 | R2 | €2,631 | €3,661 | −€1,030 | €20,239 | 55 | 3 | 0 + 0 | 11.0% | €2,631 | €3,661 | −€1,030 | 6.6% |
| 2nd year | 300/500/800/1300 | R3 | €2,405 | €3,257 | −€852 | €17,565 | 48 | 2 | 0 + 0 | 11.8% | €2,405 | €3,257 | −€852 | 6.0% |
| 2nd year | 200/300/500/800 | R2 | €1,742 | €2,410 | −€669 | €13,208 | 55 | 3 | 0 + 0 | 11.2% | €1,742 | €2,410 | −€669 | 4.4% |
| 2nd year | 200/300/500/800 | R3 | €1,574 | €2,123 | −€549 | €11,813 | 48 | 2 | 0 + 0 | 11.9% | €1,574 | €2,123 | −€549 | 3.9% |

41 ETFs:

| Window | Rungs | Gate | Net | Realized | Unrealized | Funding | Open at end | Max/inst | R4 closed + open | Net / peak | €40k net | €40k realized | €40k unrealized | €40k return |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | 300/500/800/1300 | R2 | €6,566 | €6,507 | €59 | €20,740 | 50 | 4 | 0 + 0 | 27.9% | €6,566 | €6,507 | €59 | 16.4% |
| 2 years | 300/500/800/1300 | R3 | €5,717 | €5,707 | €10 | €17,440 | 42 | 2 | 0 + 0 | 30.1% | €5,717 | €5,707 | €10 | 14.3% |
| 2 years | 200/300/500/800 | R2 | €4,302 | €4,282 | €19 | €13,460 | 50 | 4 | 0 + 0 | 28.3% | €4,302 | €4,282 | €19 | 10.8% |
| 2 years | 200/300/500/800 | R3 | €3,714 | €3,723 | −€9 | €11,260 | 42 | 2 | 0 + 0 | 30.2% | €3,714 | €3,723 | −€9 | 9.3% |
| 2nd year | 300/500/800/1300 | R2 | €2,512 | €2,509 | €3 | €21,069 | 50 | 4 | 0 + 0 | 10.7% | €2,512 | €2,509 | €3 | 6.3% |
| 2nd year | 300/500/800/1300 | R3 | €2,290 | €2,352 | −€61 | €16,687 | 42 | 2 | 0 + 0 | 12.1% | €2,290 | €2,352 | −€61 | 5.7% |
| 2nd year | 200/300/500/800 | R2 | €1,644 | €1,664 | −€20 | €13,588 | 50 | 4 | 0 + 0 | 10.8% | €1,644 | €1,664 | −€20 | 4.1% |
| 2nd year | 200/300/500/800 | R3 | €1,475 | €1,533 | −€58 | €10,793 | 42 | 2 | 0 + 0 | 12.0% | €1,475 | €1,533 | −€58 | 3.7% |

Five stocks and five ETFs:

| Window | Rungs | Gate | Net | Realized | Unrealized | Funding | Open at end | Max/inst | R4 closed + open | Net / peak | €40k net | €40k realized | €40k unrealized | €40k return |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2 years | 300/500/800/1300 | R2 | €1,755 | €1,694 | €61 | €5,322 | 13 | 3 | 0 + 0 | 28.3% | €1,755 | €1,694 | €61 | 4.4% |
| 2 years | 300/500/800/1300 | R3 | €1,485 | €1,453 | €33 | €4,422 | 11 | 2 | 0 + 0 | 29.1% | €1,485 | €1,453 | €33 | 3.7% |
| 2 years | 200/300/500/800 | R2 | €1,140 | €1,104 | €36 | €3,448 | 13 | 3 | 0 + 0 | 28.5% | €1,140 | €1,104 | €36 | 2.8% |
| 2 years | 200/300/500/800 | R3 | €963 | €943 | €20 | €2,848 | 11 | 2 | 0 + 0 | 29.2% | €963 | €943 | €20 | 2.4% |
| 2nd year | 300/500/800/1300 | R2 | €881 | €915 | −€35 | €4,685 | 11 | 3 | 0 + 0 | 15.7% | €881 | €915 | −€35 | 2.2% |
| 2nd year | 300/500/800/1300 | R3 | €773 | €836 | −€63 | €3,664 | 9 | 2 | 0 + 0 | 17.2% | €773 | €836 | −€63 | 1.9% |
| 2nd year | 200/300/500/800 | R2 | €574 | €602 | −€28 | €2,998 | 11 | 3 | 0 + 0 | 15.9% | €574 | €602 | −€28 | 1.4% |
| 2nd year | 200/300/500/800 | R3 | €479 | €523 | −€44 | €2,377 | 9 | 2 | 0 + 0 | 16.5% | €479 | €523 | −€44 | 1.2% |

- **R3 keeps about 90% of the net on about 80–85% of the funding.** 91 instruments, 300 rungs: €11,975 against €13,458 over 2 years on €42,526 against €50,448, and €4,695 against €5,143 in the 2nd year on €33,731 against €41,309. Net over peak rises with it (25.1% against 22.0%, 11.9% against 10.8%), and the same holds for stocks, ETFs and the ten in both windows.
- **At most three ladders open on one instrument over 2 years** (two in the 2nd year), against five and four with the R2 gate. The extra ladders the R2 gate admitted were the ones opened while the earlier ladder had bought only R2.
- **The unrealized part is smaller.** Over 2 years on the 91 it is −€1,583 against −€2,687, since fewer ladders sit open below cost.
- **€40k favours R3 only with the 300 rungs over 2 years** (28.9% against 26.5%). In the 2nd year it returns 11.7% against 12.5%, and with the 200 rungs 19.3% against 21.9% over 2 years and 7.6% against 8.5% in the 2nd year, so the gate that frees capital does not help once cash is the limit.
- **R4 is rare under both gates.** Over 2 years one ladder sold at R4 and one was open at R4, on the 91 and on the stocks, the same under R2 and R3. No other group or window reached R4.

## A growing account with a year-to-date funding rank

A fresh account from 2025-12-08 (the first bar of the 2nd year): €20,000 at the start, then €1,667 on the first trading day of each month, €40,000 deposited by December 2026. The 2nd year was not a bad year for these markets: the 91 rose 18.5% equal-weighted, with 12 of 91 down (the 1st year: 9.3%, 34 down).

When several instruments want the same cash, an alphabetical or seeded order makes the result depend on luck. This test funds rung buys and new R1s from one list, best year-to-date instrument first: the instrument's last close before the bar against the last close of the prior year, and in a year's first 20 bars the prior year's full return. It reads closes before the bar only. Return is money-weighted (XIRR over the deposits), so it is not profit over €40,000. "Final value" is cash plus open ladders at the last close; the closed ladders' profit is after the 10% tax and the unrealized part, in parentheses, is before tax. Profit is Final value less the €40,000 deposited, so it includes the unrealized part.

Strategies: the ADR 0001 decision (8/13/21% of the account, TP 8/5/3), the same sizes with TP 5/3/2, its lower-risk variant (half the sizes, 4/6.5/10.5%, TP 5/3/2, at most 20 open ladders), and the ADR 0005 variants with fixed rungs (300/500/800/1300 unless stated, TP 13%). The 272-instrument list is `tools/universes/wide-eur-usd.csv`: the symbols with three years of daily bars in the local databases, classified by Yahoo Finance as EUR or USD stocks and ETFs, leveraged products dropped, one listing per underlying (a `.DE` listing is preferred).

91 instruments:

| Strategy | Return, YTD rank | Final value (unrealized) | Profit | Max DD | Return, random order (seed p10–p90) |
|---|---|---|---|---|---|
| cap 5 R2-gated | 16.9% | €44,868 (−€1,262) | €4,868 | 14.2% | 16.8% (16.6–16.8) |
| Half rungs, TP 5/3/2, max 20 open | 16.5% | €44,761 (−€1,261) | €4,761 | 13.4% | 16.9% (14.1–21.3) |
| cap 10 R3-gated | 16.3% | €44,695 (−€913) | €4,695 | 11.2% | 16.3% (16.3–16.3) |
| cap 1 | 15.3% | €44,411 (−€1,035) | €4,411 | 10.8% | 15.3% (15.3–15.3) |
| 8/13/21%, TP 5/3/2 | 14.3% | €44,126 (−€3,158) | €4,126 | 17.2% | 15.8% (6.7–25.1) |
| cap 5 | 13.9% | €44,010 (−€2,700) | €4,010 | 17.9% | 24.4% (20.8–28.9) |
| 8/13/21%, TP 8/5/3 | 13.2% | €43,802 (−€3,057) | €3,802 | 15.2% | 20.2% (7.6–33.7) |
| cap 5 R2-gated, total cap 50 | 12.6% | €43,635 (−€709) | €3,635 | 8.2% | 12.3% (10.9–13.7) |
| cap 5 R2-gated, 200 rungs | 11.7% | €43,386 (−€689) | €3,386 | 9.8% | 11.7% (11.7–11.7) |

272 instruments:

| Strategy | Return, YTD rank | Final value (unrealized) | Profit | Max DD | Return, random order (seed p10–p90) |
|---|---|---|---|---|---|
| Half rungs, TP 5/3/2, max 20 open | 19.5% | €45,619 (−€3,929) | €5,619 | 28.4% | 11.3% (2.7–18.5) |
| cap 5 R2-gated, 200 rungs | 17.0% | €44,912 (−€2,037) | €4,912 | 14.4% | 17.5% (16.0–19.1) |
| 8/13/21%, TP 8/5/3 | 16.8% | €44,853 (−€7,812) | €4,853 | 30.3% | 13.6% (−1.7–28.2) |
| cap 1 | 14.2% | €44,105 (−€2,900) | €4,105 | 17.0% | 18.6% (15.5–21.1) |
| cap 10 R3-gated | 14.1% | €44,083 (−€2,959) | €4,083 | 17.2% | 18.6% (15.1–21.1) |
| 8/13/21%, TP 5/3/2 | 13.7% | €43,967 (−€8,622) | €3,967 | 31.9% | 17.3% (5.6–26.0) |
| cap 5 R2-gated | 13.5% | €43,895 (−€3,104) | €3,895 | 18.9% | 18.6% (15.5–21.2) |
| cap 5 R2-gated, total cap 50 | 13.4% | €43,878 (−€1,537) | €3,878 | 12.6% | 10.4% (8.0–14.4) |
| cap 5 | 11.1% | €43,204 (−€6,388) | €3,204 | 29.9% | 18.0% (14.6–22.0) |

Five stocks and five ETFs (`tools/universes/top5-stocks-top5-etfs.csv`); the YTD rank gives the same figures as alphabetical funding, so there is no random-order column:

| Strategy | Return | Final value (unrealized) | Profit | Max DD | Lowest cash |
|---|---|---|---|---|---|
| 8/13/21%, TP 8/5/3 | 14.4% | €44,147 (−€1,426) | €4,147 | 14.1% | €3,156 |
| 8/13/21%, TP 5/3/2 | 12.6% | €43,646 (−€1,386) | €3,646 | 13.7% | €2,999 |
| cap 5 | 12.5% | €43,602 (−€399) | €3,602 | 6.4% | €9,444 |
| Half rungs, TP 5/3/2, max 20 open | 6.1% | €41,783 (−€662) | €1,783 | 7.1% | €14,130 |
| cap 5 R2-gated | 3.0% | €40,881 (−€35) | €881 | 2.3% | €17,600 |
| cap 5 R2-gated, total cap 50 | 3.0% | €40,881 (−€35) | €881 | 2.3% | €17,600 |
| cap 10 R3-gated | 2.7% | €40,773 (−€63) | €773 | 1.8% | €17,600 |
| cap 1 | 2.6% | €40,765 (−€71) | €765 | 1.7% | €17,600 |
| cap 5 R2-gated, 200 rungs | 2.0% | €40,574 (−€28) | €574 | 1.5% | €18,400 |

Cap 10 against cap 20 for the gated variants (300 rungs, YTD rank). The two caps give identical figures, so each row stands for both:

| List | Gate | Final value (unrealized) | Max DD | Open / closed | Max/inst | Signals blocked by gate |
|---|---|---|---|---|---|---|---|---|
| 91 | R2 | €44,868 (−€1,262) | 14.2% | 100 / 137 | 3 | 4,034 |
| 91 | R3 | €44,695 (−€913) | 11.2% | 90 / 127 | 2 | 4,071 |
| 272 | R2 | €43,895 (−€3,104) | 18.9% | 141 / 173 | 3 | 6,747 |
| 272 | R3 | €44,083 (−€2,959) | 17.2% | 144 / 174 | 2 | 6,836 |
| Ten | R2 | €40,881 (−€35) | 2.3% | 11 / 20 | 3 | 494 |
| Ten | R3 | €40,773 (−€63) | 1.8% | 9 / 18 | 2 | 498 |

Gate off (no R-gate), cap 10 and cap 20, 300 rungs. Here the cap is the only limit on ladders per instrument, so the two differ:

| List | Cap | Return, YTD rank | Final value (unrealized) | Max DD | Open / closed | Max/inst | Signals blocked by cap | Return, alphabetical |
|---|---|---|---|---|---|---|---|---|
| 91 | 10 | 12.5% | €43,617 (−€3,237) | 20.4% | 149 / 170 | 10 | 57 | 30.8% |
| 91 | 20 | 12.7% | €43,660 (−€3,195) | 20.2% | 149 / 170 | 11 | 0 | 22.4% |
| 272 | 10 | 13.1% | €43,799 (−€6,724) | 29.5% | 146 / 260 | 10 | 12 | 23.5% |
| 272 | 20 | 13.7% | €43,964 (−€6,519) | 28.9% | 147 / 259 | 14 | 0 | 16.5% |
| Ten | 10 | 20.8% | €45,978 (−€397) | 10.4% | 70 / 145 | 10 | 310 | 20.8% |
| Ten | 20 | 25.8% | €47,399 (−€687) | 13.5% | 104 / 193 | 20 | 116 | 25.0% |

- **The YTD rank hurts the cash-bound strategies on the 91.** Cap 5 falls from a 24.4% median over random funding orders to 13.9%, and the 8/13/21% decision from 20.2% to 13.2%. They run out of cash, so the order decides, and funding the year's leaders first is a worse order than a random one. For a ladder that buys dips this is the opposite of the intuition that strength should come first; the cause was not investigated.
- **Strategies that keep cash barely change.** Cap 1, cap 10 R3-gated and the 200-rung R2-gated run end with at least €196 free on the 91 and return the same under any order.
- **On the 91 the top three are a tie** (16.3–16.9%), and the YTD rank only matches the random-order median for them.
- **On the 272 every 300-rung strategy falls below its random-order median** (for example cap 1 14.2% against 18.6%), while the half-rung strategy gains (19.5% against 11.3%) and so does the 8/13/21% decision (16.8% against 13.6%). The random-order ranges are wide here, up to 30 points for the 8/13/21% strategies.
- **The YTD rank raises the drawdown on the 272:** 28–32% for the half-rung, both 8/13/21% runs and cap 5, against 13–19% for the rest. Drawdown is read net of deposits.
- **Every strategy ends with its open ladders below cost** (the parenthesised figure is negative in every row), and the 8/13/21% runs hold the largest open loss with only 15–16 ladders open (−€7,812 and −€8,622 on the 272).
- **On the ten instruments the rank changes nothing.** Free cash never falls below about €3,000 in any run, so no two instruments ever compete for it. The strategies that deploy the most (the 8/13/21% runs and cap 5) return 12.5–14.4%; the gated, one-ladder and 200-rung runs leave about €17,600 idle and return 2–3%.
- **A cap above 3 changes nothing under either gate in this window.** Cap 10 and cap 20 never block a signal; the R2 gate reaches 3 ladders on one instrument and the R3 gate 2. Over the 2 years of the earlier tables the R2 gate reached 5, so the cap matters only for longer windows.
- **With the gate off, cash decides on the 91 and the 272.** Cap 20 blocks no signal there and adds little over cap 10 (12.7% against 12.5%, 13.7% against 13.1%), and the YTD rank returns about half of the alphabetical order (12.5% against 30.8% on the 91 at cap 10). Drawdowns reach 20% on the 91 and 29% on the 272, against 11–19% with the R2 or R3 gate. On the ten instruments cash suffices and cap 20 beats cap 10 (25.8% against 20.8%), with 116 signals still blocked.
- **No ranking is stable between the two lists.** Only the half-rung strategy is in both top threes.

## Take-profit level, whole ladder and per rung

Same growing-account test as the section above (€20k at 2025-12-08 plus €20,000/12 each month, YTD funding rank, 300 rungs, money-weighted return), with the net TP changed from 13% to 8% and 21%, and with a second exit rule. **Whole ladder** is the rule used so far: one target on the average cost of every rung held, and the whole ladder sells together. **Per rung** treats each rung as its own position: it sells alone at its own fill price plus the gross move that gives the net TP after the 10% tax (8.89% for 8%, 23.3% for 21%), and the ladder stays open while any rung is held. Per rung 8/13/21/21 gives each rung its own TP: R1 8%, R2 13%, R3 and R4 21%. Rung triggers stay anchored to the ladder's R1 and a sold rung is not bought again. The 1%-per-30-days TP escalation of the whole-ladder runs is off in the per-rung runs. The cap and the gates count a ladder as open while it holds any rung, and "closed" in the per-rung runs counts rungs.

| List | Strategy | Whole 8% | Whole 13% | Whole 21% | Per rung 8% | Per rung 13% | Per rung 21% | Per rung 8/13/21/21 |
|---|---|---|---|---|---|---|---|---|
| 91 | Cap 1 | 14.3% | 15.3% | 17.4% | 13.8% | 15.4% | **18.3%** | 14.6% |
| 91 | Cap 5 | 17.2% | 13.9% | 15.1% | 15.6% | 15.0% | 15.5% | 14.9% |
| 91 | Cap 5 R2-gated | 16.0% | 16.9% | 18.8% | 14.9% | 17.3% | **19.9%** | 16.3% |
| 91 | Cap 10 R3-gated | 14.8% | 16.3% | 18.4% | 14.1% | 16.1% | **19.4%** | 14.9% |
| 272 | Cap 1 | 17.1% | 14.2% | 14.8% | 16.0% | 15.3% | 14.8% | 17.1% |
| 272 | Cap 5 | 17.1% | 11.1% | 15.5% | 14.0% | 11.2% | 15.0% | 14.3% |
| 272 | Cap 5 R2-gated | 17.5% | 13.5% | 14.9% | 16.3% | 15.8% | 14.7% | **17.2%** |
| 272 | Cap 10 R3-gated | 17.1% | 14.1% | 14.9% | 15.7% | 15.7% | 15.5% | **17.1%** |
| 10 | Cap 1 | 2.4% | 2.6% | 4.2% | 1.7% | 1.8% | 3.4% | 1.9% |
| 10 | Cap 5 | 9.7% | 12.5% | 16.0% | 7.5% | 9.3% | 13.6% | 8.4% |
| 10 | Cap 5 R2-gated | 2.7% | 3.0% | 4.9% | 2.3% | 2.7% | 4.4% | 2.5% |
| 10 | Cap 10 R3-gated | 2.5% | 2.7% | 4.2% | 1.8% | 1.8% | 3.4% | 1.9% |

- **On the 91 list a higher TP helps the gated strategies.** Cap 5 R2-gated goes 16.0%, 16.9%, 18.8% for 8%, 13%, 21% with the whole-ladder rule, and the unrealized loss at the end nearly disappears (−€265 at 21%, against −€1,441 at 8%): fewer ladders sit deep underwater because the gates admit few of them.
- **Per rung at 21% is the best 91-list result: 19.9% for cap 5 R2-gated**, a point above the whole-ladder rule, with a smaller drawdown for cap 1 (9.3% against 11.2%) and cap 10 R3-gated (9.8% against 11.6%). Few ladders reach 21%, so banking the rungs that bounced adds return without leaving more deep rungs behind.
- **Per rung at 8% is worse than whole ladder at 8% in every row.** Selling a shallow rung leaves the deep, expensive rungs held until each is above its own entry; the whole-ladder rule sells them together at the lowered average. Unrealized loss grows (272, cap 5: −€7,294 against −€6,239) and the drawdown is not lower on the 272 list.
- **The 272 list prefers 8%.** Every 300-rung strategy lands at 17.1–17.5% with the whole-ladder 8% and drawdown for cap 5 falls from 29.9% to 24.5%; per-rung 21% does not improve on it.
- **The ten instruments prefer the highest TP and the ungated cap 5** (16.0% at whole-ladder 21%): cash is never short there, so every signal gets a ladder and a larger target only adds per-trade profit. The gated strategies open few ladders and stay at 2–5%.
- **Per rung 13% sits between 8% and 21% on the 91 list** (cap 5 R2-gated 17.3%, cap 10 R3-gated 16.1%); it beats the whole-ladder 13% on the 91 and 272 lists except for cap 10 R3-gated on the 91, and trails it on the ten instruments.
- **The 8/13/21/21 schedule does not beat a single level on the 91 list or the ten** (cap 5 R2-gated 16.3% against 19.9% at per rung 21%; ten-instrument cap 5 8.4% against 13.6%): R1 sells at 8% while the deeper rungs wait for 13% and 21%, so it keeps the weakness of the low TP and the long wait of the high one.
- **On the 272 list the schedule is the best per-rung setting** (17.1–17.2% for cap 1, cap 5 R2-gated and cap 10 R3-gated, drawdown about 15.5%), level with the whole-ladder 8% (17.1–17.5%).
- **Alphabetical order, 91 list, whole ladder 21%:** 17.4%, 17.9%, 18.6%, 18.4% for the four strategies, against 18.3%, 19.8%, 20.0%, 19.4% per rung. At this TP the gated strategies come out the same under either funding order.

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
- The TP comparison is one account window (the 2nd year) and one rung set (300). The 200 rungs were not run at 21%, and the escalation is off in the per-rung runs only, so part of the per-rung difference may be the escalation rather than the exit rule.
- Spreads on thin Frankfurt listings, FX, and the cost of tying €216,000 of capital in the unlimited run.

## Harness

`tools/ladder_multi_backtest.mjs` (`cap` limits ladders per instrument, `totalCap` across all instruments, `perRungTp` sells each rung at its own TP, and `tpPct` may then be a list with one TP per rung; the ten-instrument list is `tools/universes/top5-stocks-top5-etfs.csv`), with tests in `tests/js/run_ladder_multi_backtest.mjs`. It is a separate script, not a flag on `ladder_portfolio_backtest.mjs`: that engine keys its open ladders by instrument in about thirty places, and changing it would risk the reproducibility of the ADR 0001 and 0004 figures. It reuses that tool's bar loading, cleaning and score signals, and `computeLadders` for TPs and rung triggers. Both tools take `topups` (deposits that land on the first bar on or after a date and size later ladders), and `fundingRank: "ytd"`; the multi-ladder tool also takes a `seed` for the funding order. The 272-instrument list is built by `tools/build_wide_universe.py` (Yahoo Finance metadata) and its bars merged into one database by `tools/build_wide_database.py`.

```bash
node tools/ladder_multi_backtest.mjs --db data/universe-100.db --symbols tools/universes/diversified-91.csv \
  --start 2024-12-06 --rungs 300/500/800/1300 --capital unlimited,40000
```

Options: `--end`, `--tp` (net TP, default 13), `--cap` (default `1,5`), `--gate none,r2plus`, `--json`. Output is split into all, stocks and ETFs.
