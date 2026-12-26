# ADR 0008: Weighted sleeve portfolio for the MA slope strategy

**Status:** added as two options on `docs/backtests/ma-slope-portfolio.html` ("weighted mix", metals traded or held). It cuts drawdown against the All portfolio but costs 2–6 points of return, and it trails buy & hold of the same mix in every lump-sum run unless both are sold at the end. All stays the reference portfolio.

## Context

The All portfolio (ADR 0007) gives every signal the same lot, so its exposure follows whichever instruments signal most. The question was whether a fixed allocation — mostly solid ETFs and large-cap stocks, a smaller volatile part and a little metal — keeps the MA slope edge with less risk.

## Decision

- **Sleeves, not counts.** Each group is a sleeve with a target share of equity, its own XEON, its own p50 and its own double-lot ramp-up. Equal lots in one pool can't hold a weight: volatile instruments signal more and would take over. A single portfolio is one sleeve with weight 1, so the page runs one code path and the existing portfolios give identical results.
- **Targets:** solid ETFs 38%, solid stocks 22%, volatile ETFs 20%, volatile stocks 15%, metals 5%. Metals started at 10%, but with two instruments each would have weighed 5% of the account, three to five times any other instrument; at 5% each metal weighs about as much as a solid ETF.
- **Staying on target:** a top-up goes to the sleeve furthest below target; on the first bar of each year free XEON moves from overweight to underweight sleeves. Positions are never sold to rebalance, so rebalancing never realises a gain.
- **Groups from data before the test.** Volatility is the annualised daily volatility of D1 closes in 2022–2024, split at the median within ETFs (19.1%) and within stocks (26.5%). The ADR 0007 halves were split on the backtest period itself. Solid stocks must also be large caps (judged by name, roughly €45bn and up).
- **Removals, also on 2022–2024:** a return under −40% or a drawdown past −60% removes S0LR, LI7U, NESTE, NMM, NKE, VODI, 9MD and VNA. EUNH is dropped because it is a bond fund. Judgement calls that would use later knowledge were left alone: ASWC stays solid though defence became volatile in 2025, and ETLX (gold miners) stays despite overlapping metals.
- **Metals:** gold (SGLD) and silver (PHAG); the other five WisdomTree metals have no data before 2024 to screen them. "Metals held" buys the two in equal parts and never sells them.
- **Buy & hold of the mix** uses the same targets, equal parts within a sleeve, with each top-up going to its most underweight sleeve and nothing sold.

81 instruments: 21 solid ETFs, 21 solid stocks, 20 volatile ETFs, 17 volatile stocks, 2 metals.

## Findings

70/1500, €20k, no top-ups, page tax (6%/3% income tax and CASS), to 2026-12-18 (return / max drawdown). "Closed" sells everything at the last close, buy & hold included:

| Portfolio | From 2025 | Closed | From 2026 | Closed |
|---|---|---|---|---|
| All (88) | +34.8% / −18.3% | +37.0% | +20.3% / −6.4% | +20.3% |
| Mix, metals traded | +31.6% / −15.5% | +33.8% | +14.8% / −6.1% | +17.0% |
| Mix, metals held | +33.0% / −15.6% | +32.9% | +15.4% / −6.3% | +17.6% |
| Buy & hold of the mix | +36.9% / −15.7% | +33.5% | +16.3% / −6.7% | +15.2% |
| Buy & hold of All | +36.4% / −16.8% | +32.9% | +15.7% / −6.8% | +14.6% |

Each sleeve run on its own (return / max drawdown, against its own buy & hold):

| Sleeve | From 2025 | Buy & hold | From 2026 | Buy & hold |
|---|---|---|---|---|
| Solid ETFs | +27.9% / −16.3% | +32.9% | +16.3% / −4.9% | +17.3% |
| Solid stocks | +33.3% / −9.4% | +25.4% | +22.4% / −4.4% | +19.2% |
| Volatile ETFs | +45.0% / −20.5% | +58.3% | +21.4% / −16.1% | +26.2% |
| Volatile stocks | +33.8% / −25.5% | +35.4% | +13.9% / −9.4% | +9.8% |
| Metals (traded) | −12.3% / −52.4% | +36.9% | −34.3% / −45.6% | −23.1% |

- **The mix lowers risk but not enough to pay for the return.** Drawdown falls by about 3 points from 2025, and the mix trails All by 3.2 points from 2025 and 5.5 in 2026. Before closing out it trails its own buy & hold every time.
- **Only solid stocks clearly beat holding**, in both periods and with half the drawdown. Solid and volatile ETFs give back trend, as in ADR 0007.
- **The volatile-stock edge in ADR 0007 depended on instruments the rules now remove.** NMM (+179% in 2025–2026) and NESTE (+98%) failed the 2022–2024 screen; without them volatile stocks trail holding slightly from 2025.
- **Metals should not be traded.** MA slope bought silver near its highs and held it through a −63% fall. Holding them is 1.4 points better from 2025.
- **Hindsight is worth about 3.5 points.** Also dropping the instruments that lost money in the All run (SAP, SHL, FLXC, HBC1, SRB, MC.PA, PHAG) lifts the mix to +35.1% (metals traded) and +36.8% (held) from 2025, and +17.7% / +17.9% in 2026, still below its own buy & hold (+39.2%, +18.4%). This is not a valid selection; it only sizes the bias.

### Without metals

The metals' 5% spread pro rata over the other sleeves (40.0 / 23.2 / 21.1 / 15.8%). Same settings as above:

| Portfolio | From 2025 | Closed | From 2026 | Closed |
|---|---|---|---|---|
| Mix, no metals | +33.1% / −16.1% | +35.3% | +17.5% / −5.8% | +19.7% |
| Buy & hold of it | +36.9% / −16.3% | +33.5% | +18.4% / −6.3% | +17.2% |

With €500 a month from €0 to 2026-12-03 it makes €2,490 / 21.0% XIRR / −10.3% / €753 from 2025 and €513 / 19.4% / −5.4% / €324 from 2026, against €2,641 / 22.3% / −15.8% / €883 and €585 / 22.2% / −6.2% / €375 for its DCA.

- **It is the best mix variant in 2026** (+2.7 points over metals traded, +2.1 over held) because gold and silver fell; from 2025, when they rose, it matches holding them.
- **Closed at the end it comes within 1.7 points of All from 2025 and 0.6 in 2026**, and beats its own buy & hold, with about 2 points less drawdown than All from 2025.
- **With monthly deposits from 2025 it has the smallest euro drawdown of every strategy tested.** The DCA of the same instruments still makes more, with a 5.5-point deeper drawdown.

### Against All, the ladder and DCA

To 2026-12-03, where the D1 data ends. MA slope and buy & hold use the page tax; the reports-page ladder (ADR 0007, "Against the reports-page ladder") uses its tool's flat 10% and runs as one pool on the mix's instruments without PHAG, which has no D1 data.

€20k lump sum (return / max drawdown):

| Strategy | From 2025 | From 2026 |
|---|---|---|
| All (88) | +37.0% / −18.3% | +22.3% / −6.4% |
| Mix, metals traded | +33.5% / −15.5% | +16.6% / −6.1% |
| Mix, metals held | +35.1% / −15.6% | +17.2% / −6.3% |
| Buy & hold of the mix | +39.3% / −15.7% | +18.1% / −6.7% |
| Ladder on the mix's instruments | +59.6% / −22.8% | +28.8% / −8.3% |

€0 start, €500 on the first Monday of each month (profit / XIRR / time-weighted max drawdown / largest fall in euros of equity minus deposits):

| Strategy | From 2025 (€11,500 in) | From 2026 (€5,500 in) |
|---|---|---|
| All (88) | €2,747 / 23.1% / −14.8% / €864 | €523 / 19.8% / −6.4% / €386 |
| Mix, metals traded | €2,404 / 20.3% / −10.3% / €781 | €525 / 19.8% / −4.9% / €292 |
| Mix, metals held | €2,445 / 20.7% / −10.3% / €839 | €440 / 16.5% / −6.0% / €358 |
| Buy & hold of the mix (DCA) | €2,520 / 21.3% / −15.8% / €933 | €524 / 19.8% / −6.8% / €409 |
| Ladder on the mix's instruments | €2,038 / 17.3% / −17.9% / €1,255 | €601 / 22.8% / −8.3% / €505 |

- **With monthly deposits the mix with metals traded has the smallest drawdowns of all five**, in percent and in euros, at roughly the DCA's profit. That is its best case.
- **The ladder's lump-sum lead is concentration.** On these instruments one ladder reached 35% of the account; with deposits it falls behind the mix from 2025 and has the deepest drawdowns.

### MA slope as a DCA filter

Instead of trading, each €500 deposit buys only the instruments MA slope flags, in equal parts, and nothing is ever sold. The flag is read on the last H1 bar before the deposit day and the buy fills at the first bar of that day: "trend on" means SMA 1500 rising with SMA 70 above it, "fresh signal" means a buy signal since the previous deposit. With nothing flagged the money waits in XEON for the next month. Plain DCA buys every instrument. €0 start to 2026-12-03 (profit / XIRR / time-weighted max drawdown / euro drawdown); the mix here is equal weight across its 79 non-metal instruments:

| Universe | From | Plain DCA | Trend on | Fresh signal |
|---|---|---|---|---|
| All (88) | 2025 | €2,465 / 20.8% / −16.3% / €980 | €2,190 / 18.6% / −17.9% / €1,167 | €2,429 / 20.5% / −19.0% / €1,205 |
| ETFs (44) | 2025 | €2,781 / 23.4% / −18.0% / €1,550 | €2,508 / 21.2% / −19.2% / €1,577 | €2,633 / 22.2% / −20.4% / €1,663 |
| Stocks (44) | 2025 | €2,149 / 18.2% / −15.9% / €835 | €1,830 / 15.6% / −16.6% / €855 | €2,041 / 17.3% / −15.6% / €861 |
| Mix, no metals (79) | 2025 | €2,679 / 22.6% / −16.1% / €926 | €2,307 / 19.5% / −17.9% / €1,081 | €2,474 / 20.9% / −19.1% / €1,097 |
| All (88) | 2026 | €435 / 16.3% / −6.5% / €386 | €346 / 12.9% / −7.9% / €446 | €327 / 12.2% / −12.8% / €409 |
| ETFs (44) | 2026 | €425 / 15.9% / −9.6% / €564 | €365 / 13.7% / −10.3% / €601 | €402 / 15.1% / −9.8% / €576 |
| Stocks (44) | 2026 | €445 / 16.7% / −7.0% / €346 | €321 / 12.0% / −7.8% / €371 | €339 / 12.7% / −12.9% / €363 |
| Mix, no metals (79) | 2026 | €544 / 20.6% / −6.3% / €377 | €409 / 15.3% / −7.0% / €408 | €370 / 13.8% / −13.2% / €394 |

Filtering loses to plain DCA in all 16 cases, by 0.3–4.9 XIRR points, and its drawdowns are deeper in all but one. Flagged instruments have already risen, so the filter buys what is expensive and skips the dips plain DCA picks up, and spreading each deposit over about half the instruments concentrates it. Something was flagged in almost every month, so the cost comes from the choice of instruments, not idle cash. This matches ADR 0006: on these instruments trend timing adds nothing to regular buying.

The ADR 0007 halves give the same result (profit / XIRR / time-weighted max drawdown):

| Portfolio | From | Plain DCA | Trend on | Fresh signal |
|---|---|---|---|---|
| Half (32) | 2025 | €2,324 / 19.7% / −14.5% | €2,167 / 18.4% / −16.7% | €2,291 / 19.4% / −18.1% |
| Half ETFs (19) | 2025 | €2,276 / 19.3% / −14.4% | €2,202 / 18.7% / −18.2% | €2,298 / 19.5% / −19.1% |
| Half stocks (13) | 2025 | €2,394 / 20.2% / −15.5% | €2,130 / 18.1% / −16.6% | €2,129 / 18.1% / −15.3% |
| Volatile half (32) | 2025 | €2,715 / 22.9% / −19.2% | €2,199 / 18.6% / −20.5% | €2,647 / 22.3% / −20.8% |
| Volatile half ETFs (19) | 2025 | €3,150 / 26.4% / −20.0% | €2,755 / 23.2% / −18.2% | €2,865 / 24.1% / −20.6% |
| Volatile half stocks (13) | 2025 | €2,072 / 17.6% / −20.2% | €867 / 7.5% / −26.2% | €1,759 / 15.0% / −23.0% |
| Half (32) | 2026 | €561 / 21.2% / −5.5% | €408 / 15.3% / −6.2% | €448 / 16.8% / −6.0% |
| Half ETFs (19) | 2026 | €484 / 18.2% / −5.5% | €453 / 17.0% / −5.9% | €476 / 17.9% / −6.0% |
| Half stocks (13) | 2026 | €673 / 25.6% / −6.3% | €339 / 12.7% / −7.9% | €394 / 14.7% / −7.5% |
| Volatile half (32) | 2026 | €204 / 7.6% / −14.0% | €172 / 6.4% / −15.3% | €174 / 6.4% / −12.6% |
| Volatile half ETFs (19) | 2026 | €242 / 9.0% / −18.2% | €150 / 5.5% / −18.6% | €195 / 7.2% / −17.7% |
| Volatile half stocks (13) | 2026 | €150 / 5.5% / −10.6% | €218 / 8.1% / −11.0% | €262 / 9.7% / −11.0% |

Filtering wins 3 of 24: half ETFs from 2025 by 0.2 points, and volatile-half stocks in 2026, a 13-instrument portfolio where "trend on" lost 10 points from 2025, its worst result anywhere. Across all 40 cases filtering beats plain DCA 3 times.

### Capped at five buys a month

The same comparison with each €500 deposit split into at most five €100 buys. Among the qualifying instruments the five with the smallest holdings are bought first, so capped plain DCA cycles through the whole list; for the filters, qualifying means flagged. Cash not spent waits in XEON and later buys stay at €100, so a backlog is never spent faster. All of the page's portfolios include Tesla; €0 start to 2026-12-18 (XIRR / time-weighted max drawdown):

| Portfolio | From | Plain DCA, all | Plain DCA, 5 | Trend on, 5 | Fresh signal, 5 |
|---|---|---|---|---|---|
| All (89) | 2025 | 18.2% / −16.5% | 19.3% / −17.7% | 18.4% / −18.7% | 20.6% / −17.4% |
| ETFs (44) | 2025 | 21.3% / −18.0% | 22.1% / −13.2% | 23.4% / −15.8% | 22.1% / −16.6% |
| Stocks (45) | 2025 | 15.2% / −16.1% | 15.1% / −16.0% | 14.6% / −19.6% | 17.1% / −10.7% |
| Mix, no metals (79) | 2025 | 19.8% / −16.1% | 18.6% / −14.7% | 18.9% / −16.4% | 18.9% / −18.0% |
| Half (32) | 2025 | 18.0% / −14.5% | 18.5% / −15.8% | 18.3% / −16.3% | 17.5% / −13.6% |
| Half ETFs (19) | 2025 | 17.3% / −14.4% | 17.7% / −13.7% | 17.1% / −17.5% | 15.5% / −13.5% |
| Half stocks (13) | 2025 | 19.1% / −15.5% | 20.2% / −15.4% | 18.1% / −15.1% | 19.0% / −9.9% |
| Volatile half (32) | 2025 | 19.5% / −19.2% | 19.5% / −19.2% | 17.5% / −20.7% | 18.8% / −18.2% |
| Volatile half ETFs (19) | 2025 | 23.9% / −20.0% | 25.7% / −19.6% | 23.9% / −19.8% | 23.0% / −17.9% |
| Volatile half stocks (13) | 2025 | 12.7% / −20.2% | 11.6% / −18.6% | 6.8% / −23.9% | 12.3% / −12.9% |
| All (89) | 2026 | 12.0% / −6.5% | 8.4% / −6.9% | 10.2% / −6.9% | 6.1% / −6.2% |
| ETFs (44) | 2026 | 12.9% / −9.6% | 10.1% / −9.5% | 11.9% / −10.0% | 6.5% / −9.0% |
| Stocks (45) | 2026 | 11.2% / −7.1% | 11.0% / −7.0% | 15.8% / −5.7% | 12.7% / −5.2% |
| Mix, no metals (79) | 2026 | 15.4% / −6.3% | 19.8% / −6.7% | 14.6% / −6.2% | 13.3% / −7.2% |
| Half (32) | 2026 | 17.8% / −5.5% | 18.7% / −5.8% | 17.3% / −6.7% | 15.6% / −4.2% |
| Half ETFs (19) | 2026 | 14.5% / −5.5% | 13.8% / −7.1% | 14.8% / −6.1% | 11.2% / −5.3% |
| Half stocks (13) | 2026 | 22.7% / −6.3% | 23.4% / −7.1% | 14.7% / −7.8% | 17.1% / −6.2% |
| Volatile half (32) | 2026 | 3.2% / −14.0% | −1.2% / −15.1% | 4.2% / −13.4% | 2.3% / −13.8% |
| Volatile half ETFs (19) | 2026 | 6.5% / −18.2% | 9.9% / −17.9% | 10.6% / −17.8% | 5.0% / −16.3% |
| Volatile half stocks (13) | 2026 | −1.6% / −10.6% | −0.5% / −11.3% | 2.2% / −10.4% | 3.2% / −9.4% |

- **The filter still adds nothing.** Against capped plain DCA, "trend on" wins 9 of 20 and "fresh signal" 7 of 20. Its wins (ETFs from 2025, stocks and volatile-half stocks in 2026) are matched by losses as large: half stocks in 2026 by 8.7 points with "trend on", volatile-half stocks from 2025 by 4.8.
- **Capping alone is noise.** Five buys a month against buying everything moves XIRR by −4.4 to +4.4 points with no consistent sign (11 of 20 higher), which is what concentrating each month in a few names does.
- **Cash stays invested.** "Trend on" averaged 4.6–5 buys a month and ended with at most €1,034 unspent, on the volatile-half stocks from 2025; "fresh signal" also averaged 4.6–5, with at most €1,037 unspent.
- **Drawdowns are similar.** "Fresh signal" was shallower on stocks from 2025 (−10.7% against −16.0%), not a pattern across portfolios.

### Lots sized from the target weight

A sleeve that has grown also buys bigger lots, since its lot is its own equity ÷ its p50. Sizing each lot from the target instead (target weight × total equity ÷ p50) should make overweight sleeves buy less and underweight ones more, pulling weights back through the normal signals and exits without forced sales. Weighted mix with the metals traded, 2025-01-02 to 2026-12-18, no income tax or CASS (return on money paid in / drawdown on money paid in):

| Setup | Sizing | H1 | D1 |
|---|---|---|---|
| €500 + €500 a month, equal lots | own equity | 20.8% / −6.6% | 15.8% / −5.1% |
| | target weight | 19.6% / −6.5% | 14.8% / −5.1% |
| €500 + €500 a month, rungs + reserve | own equity | 24.4% / −6.0% | 16.5% / −5.8% |
| | target weight | 25.2% / −6.2% | 16.4% / −5.2% |
| €20,000, equal lots | own equity | 37.1% / −15.9% | 40.4% / −12.0% |
| | target weight | 36.5% / −15.9% | 39.9% / −12.0% |
| Buy & hold, €500 a month | | 19.7% / −7.8% | 18.3% / −7.5% |

- **No effect.** Over 16 runs (metals traded or held, both timeframes, both fundings, equal lots or rungs with reserve) target sizing wins 7, by about a point either way. Weights end within 1–3 points of target with either sizing.
- **Cash flows already do the work.** Top-ups to the furthest-below sleeve and the yearly XEON move keep weights close. A bigger lot in an underweight sleeve is still paid from that sleeve's own XEON, so more of its signals are skipped (928 against 842 on H1 with equal lots) and it does not catch up faster.
- **Monthly deposits drift more early on.** With €500 a month the sleeves sit about 8% away from target on average, against 2–3% with a lump sum, because each deposit lands in one sleeve while the account is small.

## Risks and open questions

- **Groups are fixed.** Volatility was measured once on 2022–2024; instruments that changed character since (defence, gold miners) stay where they were. Re-grouping each year on the trailing three years is untested.
- **Large cap is judged by name.** There is no market-cap data in the repo.
- **Five WisdomTree metals and every 2024 listing can't be screened** on pre-2025 data, so the metals sleeve is gold and silver by choice.
- **The weights were not tuned**, and tuning them on 2025–2026 would repeat the hindsight the grouping rules avoid.
