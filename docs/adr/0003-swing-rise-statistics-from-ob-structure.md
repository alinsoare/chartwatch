# ADR 0003: How far a rise goes, measured on the OB indicator's swings

**Status:** abandoned. On the solid mix (ADR 0007, "Every ADR on the solid mix"), the scaled swing-trigger ladder trails buy & hold by 4.6 points a year on average and loses all 8 runs. Earlier status: proposed — measurements, plus two tests of the swing structure: as a ladder gate (ADR 0002) it does not protect entries, and as the ladder trigger no configuration beat the Ref baseline on both P/L and stuck money from both early starts. Not tested as a TP or rung-distance rule.

## Context

ADR 0001 and 0002 size the ladder's rungs and targets as fixed percentages and test them by running
the ladder. This ADR takes a different route: it measures the instrument itself. The OB indicator
(`web/indicators/ob.js`) already finds swing lows and highs on every chart. The size of the rises
between them says how far a bounce usually goes, which is what a take-profit has to be reachable
within.

## Question

From a swing low to the next swing high, how large is the rise, as a percentage? Does it depend on
whether the swing made a higher high or started from a lower low? How many watchlist instruments are in
an uptrend by the same structure? How much do the answers depend on the indicator's `pivotBars`
setting?

## Method

- **Swings.** The confirmed pivots of `computeSwingStructure` (`web/indicators/ob-structure.js`), with
  the indicator's defaults: `pivotBars` 3, `confirmPoints` 50. Daily bars.
- **Rise.** High of the high pivot divided by the low of the preceding low pivot, minus one. Wicks, not
  closes. Falls (high → low) are not measured.
- **Situation.** A high is a higher high (HH) when it is above the previous high pivot, otherwise a
  lower high (LH). A low is a lower low (LL) when it is below the previous low pivot, otherwise a higher
  low (HL). Each rise is labelled by its low and its high, which gives three groups that do not overlap:
  HL → HH (continuation), LL → LH (failed bounce), LL → HH (reversal). HL → LH hardly occurs.
- **Percentiles.** Linear interpolation on the sorted rises: position `f × (n − 1)`. p33 means two
  rises in three went further; p90 means one in ten did.
- **Period.** Rises whose low falls on or after 2024-12-03, to the last bar, 2026-12-03. Pivots are
  computed on the full daily history, because the chart's 420-bar window does not reach back two years.
- **Uptrend count.** On the 420-bar chart window: the structure's own `currentTrend`, and separately
  the last high being an HH together with the last low being an HL.

## Data

- Bars: `data/market.db`, timeframe `d1`, last bar 2026-12-03.
- Instruments: the 173 enabled rows of `data/symbols.csv` (37 stocks, 122 ETFs, 14 others). Eleven have
  less than two years of bars.
- The measurements were made with local scripts that import the two indicator files unchanged. No
  committed tool produces them yet.

## Results

### Invesco Solar Energy (`S0LR.DE`), two years

| Rises (low → high) | Swings | p33 | Median | p90 |
|---|---|---|---|---|
| All | 12 | 12.9% | 15.8% | 40.1% |
| HL → HH | 3 | 14.8% | 16.1% | 19.4% |
| LL → LH | 5 | 6.4% | 6.6% | 14.6% |
| LL → HH | 4 | 23.7% | 32.8% | 55.0% |

### Watchlist, two years

| Group | Rises | Swings | p33 | Median | p90 |
|---|---|---|---|---|---|
| All | All | 2,202 | 5.9% | 8.4% | 29.3% |
| All | HL → HH | 1,133 | 5.6% | 7.5% | 24.5% |
| All | LL → LH | 452 | 4.2% | 5.7% | 17.0% |
| All | LL → HH | 613 | 11.2% | 16.7% | 42.3% |
| Stocks | All | 489 | 10.2% | 15.0% | 43.5% |
| Stocks | HL → HH | 218 | 11.3% | 15.7% | 40.0% |
| Stocks | LL → LH | 131 | 5.5% | 8.1% | 19.2% |
| Stocks | LL → HH | 139 | 17.2% | 22.6% | 56.3% |
| ETFs | All | 1,511 | 5.4% | 7.2% | 25.6% |
| ETFs | HL → HH | 824 | 5.0% | 6.6% | 18.7% |
| ETFs | LL → LH | 275 | 4.0% | 5.4% | 11.6% |
| ETFs | LL → HH | 410 | 9.5% | 15.0% | 34.8% |

- A rise from a lower low either fails small or runs far. On the watchlist the failed bounce has a
  median of 5.7% and the reversal 16.7%. At the low the two cannot be told apart.
- Stocks swing 1.5 to 2.4 times as far as ETFs at the median, in every group.
- ETFs are 69% of the swings, so the all-instrument rows mostly describe ETFs.

### Uptrend count, 2026-12-03

| Measure | `pivotBars` 3 | `pivotBars` 2 |
|---|---|---|
| Structure trend is up | 53 of 173 | 89 |
| Last high HH and last low HL | 30 | 25 |
| Last high HH, low ignored | 131 | 102 |

- "Last high is an HH" overstates an uptrend. A new high pivot is only accepted above the previous one
  unless structure breaks, so most instruments show one by construction; for 101 of the 131 the last
  low is a lower low.

### `pivotBars` 3 against 2

| Group | Rises | Swings | p33 | p90 |
|---|---|---|---|---|
| `S0LR.DE` | HL → HH | 3 → 5 | 14.8% → 17.5% | 19.4% → 22.5% |
| `S0LR.DE` | LL → LH | 5 → 8 | 6.4% → 5.4% | 14.6% → 14.0% |
| Stocks | HL → HH | 218 → 281 | 11.3% → 9.1% | 40.0% → 31.6% |
| Stocks | LL → LH | 131 → 182 | 5.5% → 4.3% | 19.2% → 17.6% |
| ETFs | HL → HH | 824 → 958 | 5.0% → 4.5% | 18.7% → 17.5% |
| ETFs | LL → LH | 275 → 391 | 4.0% → 2.6% | 11.6% → 10.4% |

- At 2 the watchlist has about 20% more swings, and they are smaller.
- The case that prompted the comparison: on `S0LR.DE` the high of 2026-05-18 (29.18) is not a pivot at
  3. A high is confirmed by a bar at least `pivotBars` bars later whose typical price is 0.50 under the
  candidate's, with no higher high in between. The dip lasted two bars and 2026-05-22 made a higher
  high, so the rise from 23.79 (2026-04-07) to 33.77 (2026-05-29) counts as one 42% swing. At 2 the
  high is accepted and that rise splits into smaller legs.
- At 2 the low after that high lands on 2026-05-21 (28.00), not on the bottom of the dip, 2026-05-19
  (27.00). Not traced.

## What the OB indicator draws

A demand zone is only drawn on a rise that ends in an HH, a supply zone only on a fall that ends in an
LL (`ob.js`, the `isFromImpulse` filter). Both HL → HH and LL → HH rises can carry a demand zone; an
LL → LH rise never does. So "how far does a rise go when a demand zone is drawn" is the HH rows
together, and "how far does a continuation go" is HL → HH alone.

## Tested as a ladder gate

Five gates built from this structure were run on ADR 0002's protocol (six stocks alone, 80 stocks and
the top 50 as one €40k portfolio, three starts, four rule sets). The numbers and the per-variant
detail are in ADR 0002 under + ST, + HL, + RM50, + RM33 and + HH.

| Gate | Rule | Ref on 80 stocks, P/L from the three starts | Six-stock sum, Ref |
|---|---|---|---|
| None | – | +€11,899 / +€11,402 / +€2,221 | +€163 |
| + ST | R1 only when the structure trend is up | +€9,564 / +€9,579 / +€2,259 | +€655 |
| + HL | R1 only when the last swing low is a higher low | +€7,829 / +€7,922 / +€1,699 | +€863 |
| + RM50 | R1 only when the last swing low plus the instrument's median rise still reaches the R1 target | +€10,845 / +€10,762 / +€1,990 | +€315 |
| + RM33 | Same with the 33rd percentile | +€10,721 / +€10,556 / +€1,840 | +€291 |
| + HH | Every rung only while the last swing high is a higher high | +€10,289 / +€9,592 / +€1,741 | −€942 |

- No gate beats no gate on the portfolio from either early start. The six-stock sums improve only
  because the entry gates keep Nike's later ladders out.
- The structure at the entry bar does not sort the ladders. Of the 615 ungated ladders from
  2023-12-01, those opened on a lower low closed as often as those opened on a higher low (88%) and
  earned €21.7 per ladder against €17.8.
- The five ladders left furthest from their TP were all opened with the trend up on a higher low.
- The room test applies to a quarter of the entries. Most ladders open in a fall, after a swing high
  and before the next low is confirmed, where there is no low to measure from.
- "Last high is an HH" is true on most bars, as the uptrend count above shows, so + HH hardly gates
  R1. On the deeper rungs it delays the buy until after a bounce, like the rung gates of ADR 0002.

## Tested as a ladder trigger

The swing structure as the entry itself: open a ladder on the retracement of a rise that has just made a
higher high. Instruments: the 173 enabled rows of `data/symbols.csv` (37 stocks, 122 ETFs, 14 others),
one €40k portfolio, ranked on each day by the classifier value of `tools/classify_instrument.py` (ported
to `tools/classifier.mjs`, ties alphabetical). An instrument may open a ladder only once its decision
bar is its 420th daily bar or later (`--min-history 420`); rung buys and exits are not affected. From
2023-12-01, 22 instruments have fewer than 420 bars: 8 never reach 420 (`A1P0.DE`, `C8PX.DE`, `DFNC.DE`,
`DRON.DE`, `ED3F.DE`, `S5SD.DE`, `C7A0.DU`, `EVSD.DE`) and 14 reach it later (the date is the 420th
bar): `4MMR.DE` (2026-05-20), `AAKI.DE` (2025-12-11), `ASWC.DE` (2025-02-25), `CD91.DE` (2025-08-07),
`FTGA.DE` (2026-08-26), `LHTC.DE` (2025-12-17), `BNK.PA` (2025-12-05), `F500.DE` (2025-06-17), `NADQ.DE`
(2025-06-25), `VUAA.DE` (2026-08-28), `EGAS.L` (2026-05-14), `IART.DE` (2026-09-16), `IVCS.DE`
(2026-07-01), `URNU.DE` (2023-12-06). The 2024-02-12 start has the same list without `URNU.DE`.
`SMSEUR.MI`'s last bar is 2026-12-02, earlier than the others' 2026-12-03, so its open ladder is valued
at its own last close. Starts: 2023-12-01 and 2024-02-12 as in ADR 0002, and 2025-12-03 (one year);
every run ends 2026-12-03. The verdict uses the two early starts. Fifteen instruments are not quoted
in EUR (12 USD, 1 GBP, 1 NOK, 1 SEK); as in ADR 0001, prices are used in the quote currency with no
FX conversion.

A ladder opens at the next open after a trigger. T1 (`swing-hh`): the last confirmed swing high is a
higher high than the one before, and the close is under the midpoint of the rise into it. T2
(`swing-hh-hl`): T1, and the rise started from a higher low. A trigger fires once per higher high, is
cancelled for good by a confirmed lower low, and is dropped when it cannot be funded. The exit is the
take profit alone (TP), or the take profit plus the lower-low exit (LL): the whole ladder is sold at the
next open after a confirmed lower low newer than the one known when it opened. Two variants carry ADR
0002's letters: A is 4 / 6.5 / 10.5% rungs, net TP 5 / 3 / 2%, at most 20 open; B is 8 / 13 / 21% rungs,
net TP 8 / 5 / 3%, no limit. Each runs with the plain ladder (ADR 0002's triggers) and with the scaled
ladder: R2 rests at the rise's low, R3 half a rise lower, and the net TPs are 50 / 30 / 20% of the rise.
Ref is ADR 0002's Ref (the app's static rungs, score entry) with the same eligibility and priority, and
with R1 filled at the next open instead of the close, so it enters the way the swing runs do.

Four readings move the results. (1) A pivot is read from the bar after its confirmation index, for the
trigger and for the lower-low exit, because the indicator treats the newest bar as still forming. (2)
The swing structure is computed on the 420 bars up to each bar, the chart's window, so it never depends
on bars no chart shows. (3) No TP or rung fill is simulated on the R1 fill bar; the ladder is first
evaluated on the next bar. (4) A missing classifier measure scores 0 points with its weight kept; the
Python classifier drops the weight, so they differ on histories under 757 closes. The tool now counts
rungs by exact invested amount and values open ladders at the last close. ADR 0001 and 0002's figures
predate both and have not been rerun, so their Ref figures are not comparable with this section's Ref.

Swing readings before a split use the price scale current on that bar, because the confirmation
distance is a fixed price amount. Known limit: Ref's score entry is still computed on split-adjusted
bars for the three instruments with a split inside the tested period (`P500.DE`, `6AQQ.DE`,
`BNKE.PA`); this predates the test and was not changed.

Verdict: a configuration is adopted only if, from both 2023-12-01 and 2024-02-12, its P/L (end equity
minus capital) is above Ref's and its stuck money (the money in ladders more than 50% from their TP at
the end) is below Ref's, on unrounded values. The 2025-12-03 start is shown, not judged.

Commands, from the repository root, once per start (`S=2023-12-01`, `2024-02-12`, `2025-12-03`). `DB` is
the market database and `symbols173.csv` has a `symbol` header and the 173 tickers:

```bash
COMMON="--db $DB --symbols symbols173.csv --capital 40000 --min-history 420 --priority classifier --start $S --json"
SW="--entry swing-hh,swing-hh-hl --swing-exit none,lower-low"
node tools/ladder_portfolio_backtest.mjs $COMMON --sizing pct:4/6.5/10.5@5/3/2 --max-open 20 $SW
node tools/ladder_portfolio_backtest.mjs $COMMON --sizing pct:8/13/21@8/5/3 $SW
node tools/ladder_portfolio_backtest.mjs $COMMON --sizing pct:4/6.5/10.5 --max-open 20 --ladder scaled $SW
node tools/ladder_portfolio_backtest.mjs $COMMON --sizing pct:8/13/21 --ladder scaled $SW
node tools/ladder_portfolio_backtest.mjs --db $DB --symbols symbols173.csv --capital 40000 --min-history 420 --priority classifier --start $S --json --sizing static --entry score --entry-fill next-open
```

P/L (end equity minus capital) and stuck money at the end (number and invested money), from 2023-12-01 /
2024-02-12 / 2025-12-03:

| Configuration | P/L | Stuck at the end | Verdict |
|---|---|---|---|
| Ref | +€25,870 / +€23,958 / +€5,643 | 3 (€6,100) / 3 (€6,100) / 2 (€1,900) | – |
| A plain T1 TP | +€28,137 / +€13,909 / +€6,187 | 1 (€2,795) / 2 (€14,630) / 0 (€0) | fails P/L (2024-02-12), stuck money (2024-02-12) |
| A plain T1 LL | +€10,554 / +€9,515 / +€3,368 | 0 (€0) / 0 (€0) / 0 (€0) | fails P/L (both starts) |
| A plain T2 TP | +€23,138 / +€13,487 / +€4,246 | 2 (€12,316) / 2 (€19,728) / 0 (€0) | fails P/L (both starts), stuck money (both starts) |
| A plain T2 LL | +€11,362 / +€9,801 / +€3,300 | 0 (€0) / 0 (€0) / 0 (€0) | fails P/L (both starts) |
| B plain T1 TP | +€23,809 / +€16,368 / +€8,828 | 0 (€0) / 1 (€9,667) / 0 (€0) | fails P/L (both starts), stuck money (2024-02-12) |
| B plain T1 LL | +€19,467 / +€16,497 / +€5,094 | 0 (€0) / 0 (€0) / 0 (€0) | fails P/L (both starts) |
| B plain T2 TP | +€10,783 / +€14,984 / +€6,546 | 1 (€21,110) / 1 (€18,908) / 0 (€0) | fails P/L (both starts), stuck money (both starts) |
| B plain T2 LL | +€11,472 / +€8,996 / +€4,419 | 0 (€0) / 0 (€0) / 0 (€0) | fails P/L (both starts) |
| A scaled T1 TP | +€24,704 / +€17,413 / +€13,512 | 1 (€11,750) / 2 (€19,684) / 1 (€1,671) | fails P/L (both starts), stuck money (both starts) |
| A scaled T1 LL | +€20,024 / +€16,639 / +€5,273 | 0 (€0) / 0 (€0) / 0 (€0) | fails P/L (both starts) |
| A scaled T2 TP | +€28,137 / +€28,976 / +€5,318 | 1 (€9,274) / 1 (€8,795) / 1 (€1,642) | fails stuck money (both starts) |
| A scaled T2 LL | +€16,825 / +€15,332 / +€6,572 | 0 (€0) / 0 (€0) / 0 (€0) | fails P/L (both starts) |
| B scaled T1 TP | +€17,152 / −€14,682 / +€9,714 | 2 (€47,065) / 3 (€48,287) / 0 (€0) | fails P/L (both starts), stuck money (both starts) |
| B scaled T1 LL | +€23,182 / +€19,803 / +€6,027 | 0 (€0) / 0 (€0) / 0 (€0) | fails P/L (both starts) |
| B scaled T2 TP | +€14,459 / +€3,351 / +€15,412 | 1 (€19,237) / 2 (€39,007) / 1 (€3,356) | fails P/L (both starts), stuck money (both starts) |
| B scaled T2 LL | +€23,270 / +€20,276 / +€8,530 | 0 (€0) / 0 (€0) / 0 (€0) | fails P/L (both starts) |

Ladders that reached R2 out of all ladders opened, for stocks, ETFs and others:

| Configuration | 2023-12-01 | 2024-02-12 | 2025-12-03 |
|---|---|---|---|
| Ref | 52/365, 23/599, 20/133 | 49/339, 22/568, 18/125 | 18/152, 10/278, 9/53 |
| A plain T1 TP | 12/76, 2/92, 1/26 | 5/73, 3/95, 2/21 | 4/40, 1/60, 2/10 |
| A plain T1 LL | 6/243, 2/380, 1/75 | 5/231, 2/357, 1/70 | 2/84, 1/158, 0/20 |
| A plain T2 TP | 8/73, 1/94, 2/19 | 7/54, 2/98, 1/18 | 1/28, 1/62, 2/8 |
| A plain T2 LL | 3/193, 2/403, 0/63 | 3/179, 2/384, 0/61 | 1/60, 2/157, 0/20 |
| B plain T1 TP | 5/24, 1/27, 0/12 | 3/27, 1/30, 0/6 | 1/19, 0/28, 0/2 |
| B plain T1 LL | 1/153, 0/204, 1/41 | 1/142, 0/193, 1/36 | 1/55, 0/83, 0/10 |
| B plain T2 TP | 3/25, 0/30, 0/10 | 3/26, 1/31, 0/6 | 0/17, 0/25, 0/5 |
| B plain T2 LL | 0/131, 0/227, 0/38 | 0/120, 0/211, 0/36 | 0/38, 0/96, 0/8 |
| A scaled T1 TP | 38/64, 27/87, 6/15 | 25/59, 25/86, 4/10 | 18/38, 25/73, 5/7 |
| A scaled T1 LL | 110/199, 121/309, 30/66 | 102/189, 116/300, 29/61 | 32/58, 61/132, 11/19 |
| A scaled T2 TP | 32/62, 38/105, 3/11 | 25/54, 41/108, 5/14 | 11/24, 20/65, 6/8 |
| A scaled T2 LL | 82/154, 152/346, 27/57 | 74/144, 147/330, 26/55 | 23/43, 74/137, 9/16 |
| B scaled T1 TP | 22/48, 14/65, 4/18 | 13/28, 4/27, 0/5 | 8/22, 5/26, 2/3 |
| B scaled T1 LL | 68/135, 45/178, 15/35 | 56/131, 43/171, 15/34 | 19/43, 22/80, 5/10 |
| B scaled T2 TP | 17/32, 10/38, 0/8 | 12/28, 8/37, 0/3 | 8/19, 15/47, 2/3 |
| B scaled T2 LL | 52/112, 85/224, 17/43 | 47/105, 82/212, 16/41 | 13/31, 35/89, 4/9 |

- Nothing is adopted. A scaled T2 TP is the only configuration that beats Ref's P/L from both early
  starts (+€28,137 and +€28,976 against +€25,870 and +€23,958); it fails only on stuck money (€9,274
  and €8,795 against €6,100). A plain T1 TP beats Ref on both criteria from 2023-12-01 (+€28,137,
  €2,795 stuck) and fails both from 2024-02-12.
- The lower-low exit removes the stuck money: all 24 runs with it end with none, against 18 of 24 TP
  runs that end with some and Ref's 3, 3 and 2 ladders. It costs profit: P/L is lower than the same
  configuration without it in 17 of 24 pairs. In B scaled T1 from 2023-12-01 it makes 155 sales at a
  total of −€30,271 against 189 TP sales at +€53,308.
- It pays in 7 pairs, mostly where the TP run ended with a large stuck ladder (€19k to €48k): B scaled
  T1 TP from 2024-02-12 (+€34,485), B scaled T2 TP from 2024-02-12 (+€16,925), B scaled T2 TP from
  2023-12-01 (+€8,810), B scaled T1 TP from 2023-12-01 (+€6,030) and B plain T2 TP from 2023-12-01
  (+€689). The other two are small, with €1,642 and €9,667 stuck: A scaled T2 TP from 2025-12-03
  (+€1,254) and B plain T1 TP from 2024-02-12 (+€128).
- Swing ladders reach R2 far less often than Ref's with the plain ladder (1.9%, 1.7% and 1.7% of the
  ladders of the eight plain configurations, from the three starts, against Ref's 8.7%, 8.6% and
  7.7%) and far more often with the scaled ladder (42.1%, 41.0% and 43.2%). The scaled R2 sits at the
  rise's low, the plain R2 23.6% under R1.
- Swing runs hold few ladders: 47 to 194 with TP only, 129 to 698 with the lower-low exit, against
  Ref's 1,097, 1,032, 483.
- B scaled T1 TP from 2024-02-12 is the loss: −€14,682, against +€17,152 from 2023-12-01. It ends with 4
  open ladders, 3 of them stuck: €48,287 in all (more than the €40k start, as the basis grew with
  realized profit); `MC.PA` at R3 (€17,959 invested, −€8,955, opened 2024-03-21), `NOV.DE` at R3
  (€19,542 invested, −€12,669, opened 2024-09-24) and `RHM.DE` at R2 (€10,786 invested, −€6,415, opened
  2025-10-07). Open loss −€28,240 on €52,571, realized +€13,558. The 8 / 13 / 21% rungs have no limit
  and no stop, and three ladders had not recovered by 2026-12-03. The lower-low exit turns the same
  run into +€19,803.
- T2 is not better than T1: its P/L is lower in 14 of 24 pairs.
- From 2025-12-03, which is not judged, 9 of 16 configurations beat Ref's +€5,643. One year is too short
  to read the stuck ladders.

### Against the score entry with rungs that grow

Ref's rungs are fixed euro amounts; every swing run sizes its rungs from the basis. Two more baselines
on the same protocol, both with the score entry: Ref's rungs as a share of the basis (€300 / 500 / 800 /
1,300 on €40k is 0.75 / 1.25 / 2 / 3.25%), and the B rungs (8 / 13 / 21%, net TP 8 / 5 / 3%, no limit),
bought at the close as ADR 0001 tests them and at the next open as the swing runs enter. Not part of the
verdict.

```bash
node tools/ladder_portfolio_backtest.mjs $COMMON --sizing pct:0.75/1.25/2/3.25@8/5/3/2 --entry score --entry-fill next-open
node tools/ladder_portfolio_backtest.mjs $COMMON --sizing pct:8/13/21@8/5/3 --entry score
node tools/ladder_portfolio_backtest.mjs $COMMON --sizing pct:8/13/21@8/5/3 --entry score --entry-fill next-open
```

| Configuration | P/L | Stuck at the end | Max drawdown | Ladders |
|---|---|---|---|---|
| Ref | +€25,870 / +€23,958 / +€5,643 | 3 (€6,100) / 3 (€6,100) / 2 (€1,900) | 20.0% / 19.8% / 11.6% | 1,097 / 1,032 / 483 |
| Ref, rungs as % of basis | +€26,406 / +€23,689 / +€5,907 | 5 (€9,508) / 7 (€9,335) / 2 (€2,014) | 20.3% / 20.2% / 11.2% | 939 / 860 / 456 |
| B rungs, score entry, at the close | +€56,919 / +€28,646 / +€6,155 | 0 (€0) / 1 (€23,607) / 0 (€0) | 23.1% / 20.5% / 13.3% | 148 / 100 / 51 |
| B rungs, score entry, next open | +€48,427 / +€30,836 / +€4,200 | 2 (€34,428) / 2 (€58,699) / 0 (€0) | 20.3% / 23.8% / 13.0% | 140 / 119 / 45 |
| A scaled T2 TP | +€28,137 / +€28,976 / +€5,318 | 1 (€9,274) / 1 (€8,795) / 1 (€1,642) | 25.0% / 23.7% / 14.4% | 178 / 176 / 97 |
| B plain T1 TP | +€23,809 / +€16,368 / +€8,828 | 0 (€0) / 1 (€9,667) / 0 (€0) | 33.7% / 24.4% / 14.0% | 63 / 63 / 49 |

- Growing Ref's rungs changes little. They stay under 4% of the basis, so P/L moves by a few hundred
  euros and the stuck money rises to about €9,400.
- With the same B rungs, the score entry earns more than the swing trigger from both early starts
  (+€48,427 and +€30,836 at the next open against B plain T1's +€23,809 and +€16,368). The swing trigger
  is ahead only from 2025-12-03.
- The B rungs with the score entry beat every swing configuration on P/L from both early starts and
  leave the largest stuck ladders after the B scaled runs: €23,607 to €58,699 in one or two ladders.
- That run depends on its start. Bought at the close it makes +€56,919 from 2023-12-01 and +€28,646
  from ten weeks later. About 17,000 entry signals are blocked for cash from the early starts, against
  Ref's 285 and 318, so which signals are funded decides the result.
- Against Ref with growing rungs, A scaled T2 TP has more P/L and less stuck money from both early
  starts (€9,274 and €8,795 against €9,508 and €9,335). The margin on stuck money is a few hundred
  euros of one ladder; against Ref as agreed it fails.

### The stuck ladders

Ladders more than 25% under their average cost at the end, in Ref, the two B score-entry runs and the
two scaled runs with the most stuck money. Prices in the quote currency.

| Instrument | Ladder | Average cost | Low since opening | Best since that low | Last close | Against cost |
|---|---|---|---|---|---|---|
| `MC.PA` | Ref, R3, opened 2024-04-02 | 588.80 | 375.65 (2026-10-13) | 431.15 | 400.05 | −32% |
| `MC.PA` | A scaled T2 TP from 2023-12-01, R3, opened 2024-03-21 | 807.91 | 375.65 (2026-10-13) | 431.15 | 400.05 | −50% |
| `MC.PA` | B scaled T1 TP from 2024-02-12, R3, opened 2024-03-21 | 797.97 | 375.65 (2026-10-13) | 431.15 | 400.05 | −50% |
| `NOV.DE` | Ref, R4, opened 2024-07-09 | 61.98 | 30.24 (2026-03-27) | 45.32 (2026-07-29) | 38.74 | −38% |
| `NOV.DE` | B scaled T1 TP from 2024-02-12, R3, opened 2024-09-24 | 110.15 | 30.24 (2026-03-27) | 45.32 (2026-07-29) | 38.74 | −65% |
| `BTCE.DE` | Ref, R3, opened 2025-08-11 | 66.73 | 41.22 (2026-12-03) | 45.68 | 43.89 | −34% |
| `BTCE.DE` | B score entry at the close from 2024-02-12, R3, opened 2025-01-31 | 59.99 | 41.22 (2026-12-03) | 45.68 | 43.89 | −27% |
| `BTCE.DE` | B score entry at next open from 2024-02-12, R3, opened 2025-01-30 | 59.55 | 41.22 (2026-12-03) | 45.68 | 43.89 | −26% |
| `RHM.DE` | B score entry at next open from 2024-02-12, R3, opened 2026-01-28 | 1,170.11 | 692.30 (2026-11-20) | 814.00 | 769.60 | −34% |
| `RHM.DE` | B scaled T1 TP from 2024-02-12, R2, opened 2025-10-07 | 1,899.03 | 692.30 (2026-11-20) | 814.00 | 769.60 | −59% |
| `MIH.F` | B score entry at next open from 2023-12-01, R1, opened 2026-03-02 | 28.52 | 14.36 (2026-11-25) | 18.20 | 18.04 | −37% |
| `ALI=F` | B score entry at next open from 2023-12-01, R1, opened 2026-05-20 | 3,910.75 | 2,726.50 (2026-11-26) | 2,871.25 | 2,847.00 | −27% |

- None recovered. Each instrument fell to a low inside the last year of the data, most inside the last
  two months, and stands 4 to 28% above it. Back to the average cost needs 30 to 190%.
- The closest was `NOV.DE`: 50% off its low by 2026-07-29 and still 27% under Ref's average cost.
- The same four instruments carry nearly all the stuck money in every configuration: `MC.PA`,
  `NOV.DE`, `RHM.DE` and `BTCE.DE`.
- The scaled ladder makes a stuck ladder deeper. Its R2 and R3 sit at the rise's low and half a rise
  under it, close to R1, so the average cost stays high: about 800 on `MC.PA` against Ref's 588.80, and
  −50% against −32% for the same fall.
- `RHM.DE`, `MIH.F`, `ALI=F` and `BTCE.DE` made their low in the last two weeks of the data. For them
  "not recovered" means still falling when the test ended.

### The 91 list in 2026: other buy levels and a top-YTD entry filter

A different protocol from the runs above, so the figures do not compare with them: the 91 instruments of `diversified-91.csv` (50 stocks, 41 ETFs), one fresh €40k account trading only in 2026 (2026-01-01 to 2026-12-04), `swing-hh-hl` entry with 8/13/21% rungs, and tax charged on each winning rung's gain instead of the ladder total. 2025 bars are used for the rank only. Return is net (realized after tax plus open ladders at the last close) over €40k.

Four ladders. **Current scaled:** R1 at the next open, R2 at L, R3 at L − (H − L) / 2, net TP 50r / 30r / 20r with r = H / L − 1. The others rest R1 as a buy limit for 20 bars after the signal: **1** at the midpoint of the rise, R2 at L, R3 at L − (H − L); **2** at L, R2 at L − (H − L), no R3 (8/13% rungs); **3** at L, R2 at the previous swing low Lp, R3 at the nearest earlier low under Lp, with no R3 when there is none. Their TPs are the current scaled ones. The funding order is alphabetical, the previous calendar year's return ("2025 rank") or the return so far this year ("YTD"), and the p-columns allow a new R1 only for instruments at or above that percentile of the day's YTD returns (p100 is the single best, p66 the best third); rungs of open ladders are not filtered.

Return (max drawdown, ladders closed):

| Variant | Alphabetical | 2025 rank | 2025 rank, p90 | YTD | YTD p100 | YTD p95 | YTD p90 | YTD p66 | YTD p50 | YTD p33 |
|---|---|---|---|---|---|---|---|---|---|---|
| Current scaled | 29.8% (9%, 62) | 34.3% (8%, 58) | 26.5% (7%, 20) | 27.4% (8%, 59) | 5.1% (4%, 3) | −7.5% (22%, 7) | 0.4% (22%, 13) | 14.6% (15%, 35) | 30.6% (8%, 52) | 30.8% (8%, 56) |
| 1: R1 limit at the midpoint | 26.8% (6%, 47) | 35.0% (8%, 65) | 23.7% (7%, 20) | 37.5% (6%, 63) | 4.6% (4%, 3) | −0.8% (20%, 9) | 16.9% (8%, 20) | 14.9% (12%, 29) | 31.5% (8%, 54) | 36.3% (11%, 62) |
| 2: R1 limit at L, no R3 | 20.2% (6%, 52) | 15.1% (9%, 47) | 6.4% (5%, 11) | 21.1% (7%, 51) | −0.3% (3%, 0) | 0.2% (7%, 4) | 2.0% (7%, 8) | 11.7% (7%, 32) | 18.4% (7%, 47) | 19.6% (9%, 52) |
| 3: R2 at Lp, R3 at Lpp | 29.7% (4%, 57) | 20.6% (6%, 47) | 12.9% (9%, 12) | 18.4% (14%, 48) | 3.4% (7%, 2) | 8.0% (7%, 7) | 10.3% (7%, 11) | 19.6% (10%, 32) | 28.4% (4%, 47) | 31.0% (6%, 51) |

- **The filter lowers the return at every cut that keeps fewer than half the instruments.** At p100 to p90 only 0 to 20 ladders close, against 47 to 65 unfiltered, and the return is −7.5% to 17%. At p66 it is 12% to 20%. Only p50 and p33 (about half to two thirds of the names allowed) come back to the unfiltered or alphabetical level, without beating it clearly.
- **Why the tight cuts fail.** The unfiltered profit comes from many short R1 wins that recycle the same cash. With few signals the cash sits in a handful of large ladders: for the current scaled ladder at YTD p90, V9N.DE at R3 holds €18,079 and FLXK.DE and VVSM.DE hold €9,040 each, all bought in June as the top YTD names and under cost at the end, and realized profit is €4,166 against €14,563 unfiltered. The swing entry buys a retracement, and the best recent performers are the ones that most often keep retracing.
- **The 2025 rank filtered at p90 is also lower than unfiltered** (26.5% against 34.3% for the current scaled ladder, and 6% to 24% for the rest), so the filter does not depend on which rank is used.
- **The funding order moves a variant by 2 to 12 points in either direction.** The YTD rank helps variant 1 (26.8% to 37.5% from alphabetical) and hurts variant 3 (29.7% to 18.4%), so no variant is ranked from one order.
- **R1 at L or at the midpoint does not beat the next-open R1 clearly.** Variant 1's midpoint limit fills at the next open in practice, because the signal bar already closed under the midpoint. Variants 2 and 3 wait for a fall back to L, open fewer ladders (47 against 58 in the 2025-rank run) and lose the ladders that never retrace, in a year that rose.
- **One year, one list, 0 to 65 closed ladders per cell.** The cells with fewer than 15 closed ladders are one or two ladders' outcome.

**Four years, bottom cuts.** The percentile test above was repeated for the 91 list over four separate trading years (2023, 2024, 2025, 2026), each a fresh €40k account, with 86 strategies from ADRs 0001, 0003, 0004 and 0005 and nine funding orders: alphabetical, YTD, prior-year, and YTD with a bottom cut, where pN keeps the weakest N% of the day's instruments by YTD return (p95, p90, p66, p50, p33; p100 is no filter) and funding among them is best YTD first. The top cuts above were not repeated. All 3,096 runs are in `docs/backtests/adr-prior-year-ytd-2026.html`, which can be filtered and sorted.

Strategies (of 86) where alphabetical is at or above the cut:

| Cut | 2023 | 2024 | 2025 | 2026 |
|---|---|---|---|---|
| Bottom 100% | 38 | 37 | 48 | 75 |
| Bottom 95% | 27 | 53 | 56 | 70 |
| Bottom 90% | 31 | 38 | 69 | 56 |
| Bottom 66% | 37 | 72 | 66 | 69 |
| Bottom 50% | 48 | 69 | 55 | 71 |
| Bottom 33% | 20 | 75 | 62 | 72 |

- **No order wins in every year.** The best median is bottom 33% in 2023 (4.0%), prior-year in 2024 (14.3%), bottom 95% in 2025 (9.3%) and alphabetical in 2026 (19.7%). Over all cells alphabetical averages 9.66%, bottom 95% 9.65% and bottom 66%, 50% and 33% 7.3% to 7.8%: the tighter bottom cuts are lower on average.
- **Alphabetical funding is not systematically best.** The 2026 gap in its favour (75 of 86 against bottom 100%) is 37 to 48 of 86 in the other years, which is close to even.
- **The median run is below the equal-weight buy-and-hold of the list in every year** (6.2%, 15.9%, 13.1%, 18.2%), except alphabetical in 2026.
- **Best on the average over the four years:** swing `scaled-mid` 13.7% (0.6% in 2025), `exit psar` 12.5% (best average rank), `entry macd-limit` 12.3% and swing `scaled-prev` 12.1%.
- Bottom 100% equals the plain YTD order in every cell. Several strategies give identical results within a year (favorite = max 20 open = max 25 open = TP cap 5); the R4 safety net never triggers within one year.

Harness: `ladder_portfolio_backtest.mjs --ladder scaled-mid|scaled-low|scaled-prev` for the buy levels. The funding rank and the percentile filters are `runPortfolio` and `runMulti` options (`fundingRank: "ytd" | "prior-year"`, `topPct` for the top cut, `bottomPct` for the bottom cut) with no command-line flag. The four-year runs are `tools/adr_prior_year_campaign.mjs`; the 2026-only top-cut table above was run from scratch scripts.

## Decision

Pending. What is settled so far:

- Do not use the swing structure as an R1 gate or a rung gate. It lowers the number of ladders and
  the profit together and leaves the stuck ladders in.

- Keep `pivotBars` at 3. It is the setting the port was verified at against the source indicator, it
  needs three bars of retreat before a swing counts, and it calls fewer uptrends (53 against 89). At 2
  nothing is verified and one swing low already looks wrong.
- Read rises in the three groups, not as one distribution. The reversal group is what makes the upper
  percentiles large, and it is the one that cannot be recognised at the low.
- Use the stock rows for the ladder stocks. The all-instrument figures are ETF figures.

## Open points

- The percentiles are untested as a TP or rung distance. The next step would be a ladder run with
  either taken from an instrument's own percentiles, against the fixed percentages of ADR 0001 and 0002.
- Single-instrument samples are small (3 to 8 swings per group on `S0LR.DE`). A percentile from so few
  swings is one or two moves.
- A rise is measured after the fact, wick to wick. A ladder buys after the low and sells before the
  high, so the tradable part is smaller.
- The trigger results reproduce from the committed commands in "Tested as a ladder trigger"
  (`tools/ladder_portfolio_backtest.mjs`, `tools/classifier.mjs`). The rise percentiles still have no
  committed tool: they need one before anyone else can reproduce them.
