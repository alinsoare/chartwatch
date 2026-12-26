# ADR 0002: Ladder behaviour on a persistent decliner (Nike)

**Status:** abandoned. On the solid mix (ADR 0007, "Every ADR on the solid mix"), Ref, A and C trail buy & hold by 5.8–13.6 points a year on average and lose all 8 runs; B is the ADR 0001 ladder. Earlier status: proposed — Nike tests run for the four rule sets, rung gates (MA, MACD, OB), OB-touch rungs, an MA entry gate, P/L-trend sizing, half-size deep rungs, a no-re-entry rule, swing-structure gates (ADR 0003), stop-losses, fewer rungs, other rung spacings and quarter-size A and C; all of them repeated on UnitedHealth, McDonald's, Prosus, Walmart and Siemens, and on all 80 stocks and the top 50 by score as one €40k portfolio, and over the last year with score gates; decision pending.

**Note (2026-12-06):** the figures in this ADR were produced before
`tools/ladder_portfolio_backtest.mjs` counted rungs by exact invested amount and valued open ladders
at the last close. Before that, a ladder holding only R1 of an instrument priced above a rung's
shortfall was counted as a deeper rung: it sold at that rung's lower TP and skipped rung buys. The
figures have not been rerun.

## Rules for this ADR

- Test only Nike, UnitedHealth, McDonald's, Prosus, Walmart and Siemens, each alone, and the 80 stocks
  of the database, and the 50 with the highest score, as one portfolio. No other universe runs, and none of their results here, until asked. Wider tests come after a decision is taken.
- A new variant goes into the existing tables as a row or column. Do not add a new table or chart for it.
- Tables and Results hold only the important numbers. Detail belongs in the variant's own chapter.
- There is one Decision, at the end. Update it in place; do not append a second one.
- Every variant has its own chapter under Variant notes with the detailed reasoning. Those chapters are
  written for the agent that continues this work.
- Do not change main. A bug found during this work gets its own branch and session, proposed first.

## Context

The ladder has no stop-loss. It relies on a falling instrument coming back to the blended TP. Nike
(`NKE.US`) is the clearest case where it does not. From 2023-12-01 to 2026-12-03 it fell from 113.48 to
36.07 (−68%), with a maximum fall of 73% and no recovery.

Three more stocks were added so the rules are not judged on one chart. Same window, closes:

- UnitedHealth (`UNH.US`): 547.16 to 362.97 (−34%), lowest close 62% under the highest. A second bad
  one, but a crash with a partial recovery, not a steady decline.
- McDonald's (`MCD.US`): 285.96 to 281.00 (−2%), range 32%. Medium and calm.
- Prosus (`PRX.AS`): 30.30 to 30.53 (+1%), range 59%. Medium and volatile: it doubled and came back.

Two good ones were added to see what each change costs where the ladder already works:

- Walmart (`WMT.US`): 51.45 to 126.04 (+145%).
- Siemens (`SIE.DE`): 156.00 to 269.25 (+73%).

The app ships static EUR rungs (`web/reports/settings.js`). They are the reference every variant is
measured against.

## Question

How much does each rule set lose on one instrument that never recovers? Where does the money go: rungs
filled, average cost, the bounce needed to reach TP, capital tied up and days stuck? Can a change
limited to the deep rungs cap that loss?

## Variants

The current main rules, the three strongest rule sets in ADR 0001, and two kinds of change applied on top
of each of the four: a rung gate and P/L-trend sizing.

| | Variant | Why it is in | Sizing (% of basis) | Triggers | Net TP | Other |
|---|---|---|---|---|---|---|
| Ref | Current main rules | What the app runs today | €300 / 500 / 800 / 1,300 fixed | −23.6 / −38.2 / −61.8 | 8 / 5 / 3 / 2 | no open limit, €2,900 per ladder |
| A | Half rungs, max 20 | ADR 0001 Decision: preferred for risk, turnover and automation | 4 / 6.5 / 10.5 | −23.6 / −38.2 | 5 / 3 / 2 | max 20 open |
| B | 8/13/21%, no limit | Highest return in the ADR 0001 Decision table | 8 / 13 / 21 | −23.6 / −38.2 | 8 / 5 / 3 | no open limit |
| C | Quarter rungs + R4 safety net | Fewest stuck ladders in ADR 0001 | 2 / 3.25 / 5.25 / 13.5 | −23.6 / −38.2 / −45 | 5 / 3 / 2 / 2, R4 without escalation | max 40 open, 15% cash reserve |
| + PL30 + MACD | P/L-trend sizing plus the MACD rung gate | Smaller deep rungs, bought later | as + PL30 | as the base | as the base | R2+ as + MACD |
| + DH30 | Half-size deep rungs | Cap the money added to a ladder that is already deep under water | R3 and deeper ×0.5 when the ladder is 30% or more under water at the fill | as the base | as the base | – |
| + NR10 | No re-entry near the last exit | Do not reopen a ladder at the price the last one was sold at | as the base | as the base | as the base | no new R1 until the close is at least 10% below the last exit price |
| + ST | Entry gate on the swing structure's trend | Open ladders only where the OB indicator's structure is up (ADR 0003) | as the base | as the base | as the base | R1 only when the structure trend is up; R2+ free |
| + HL | Entry gate on the last swing low | Do not open a ladder on a rise that started from a lower low | as the base | as the base | as the base | R1 only when the last swing low is a higher low; R2+ free |
| + RM50 | Entry gate on the room left in the rise | Open a ladder only where the instrument's usual rise still reaches the R1 target | as the base | as the base | as the base | R1 only when the last swing low plus the instrument's median past rise is at least the gross R1 target above the close; R2+ free |
| + RM33 | Same, on the 33rd percentile | Same, with a rise that two in three reached | as the base | as the base | as the base | as + RM50 with the 33rd percentile of past rises |
| + HH | Gate on the last swing high, every rung | Buy only while the structure's last high is a higher high | as the base | as the base | as the base | R1 only when the last swing high is a higher high at the signal close; R2+ as a rung gate on the same condition |
| + SA30 | Stop-loss 30% under the blended average | Cut a ladder that keeps falling | as the base | as the base | as the base | the whole ladder is sold when the price reaches 30% under its blended average. Ref and A only |
| + SA40 | Same, 40% under | Same, later | as the base | as the base | as the base | as + SA30 at 40% |
| + SA50 | Same, 50% under | Same, latest | as the base | as the base | as the base | as + SA30 at 50% |
| + SL10 | Stop-loss under the last rung | Give up only once the ladder has no rung left | as the base | as the base | as the base | once every rung is bought, the ladder is sold 10% under the last fill. Ref and A only |
| + SL20 | Same, 20% under | Same, later | as the base | as the base | as the base | as + SL10 at 20% |
| + 3R | Three rungs | Fewer rungs: less money in a ladder that keeps falling | Ref without R4 | as the base, without the last | as the base | Ref only; A already has three |
| + 2R | Two rungs | Same | R1 and R2 only | as the base, R2 only | as the base | Ref and A only |
| + 1R | One rung | Same: no averaging down at all | R1 only | none | as the base | Ref and A only |
| + T20 | Closer rungs | Compare with the wider spacings | as the base | −20 / −35 / −50 (A: −20 / −35) | as the base | Ref and A only |
| + T30 | Wider rungs | Buy the deep rungs lower | as the base | −30 / −50 / −70 (A: −30 / −50) | as the base | Ref and A only |
| + T35 | Wider rungs still | Same | as the base | −35 / −55 / −75 (A: −35 / −55) | as the base | Ref and A only |
| A/4 | A at a quarter of its size | Compare rule sets at Ref's scale, not at their own | 1 / 1.625 / 2.625 (€400 / 650 / 1,050 on €40k) | as A | as A | max 20 open |
| C/4 | C at a quarter of its size | Same | 0.5 / 0.8125 / 1.3125 / 3.375 (€200 / 325 / 525 / 1,350) | as C | as C | max 40 open, 15% cash reserve |
| + SG | Score gates | Do not open ladders on weak instruments and do not add deep rungs to bad ones; the small first rungs are kept | as the base | as the base | as the base | R1 only when the instrument's score is 4 or more; R3 and R4 only when it is 3 or more. Portfolio only, last year only |
| + SG6 | Score gates, best only | Open ladders only on the strongest instruments | as the base | as the base | as the base | R1 only when the score is 6; R3 and R4 as + SG. Portfolio only, last year only |
| + SG3 | Score gate on every rung | Keep out only the instruments that are below medium, at every rung | as the base | as the base | as the base | R1, R2, R3 and R4 only when the score is 3 or more. Portfolio only |
| + SG2 | Score gate on every rung, looser | Keep out only clearly weak instruments | as the base | as the base | as the base | every rung only when the score is 2 or more. Portfolio only |
| + SG1 | Score gate on every rung, loosest | Keep out only the worst instruments | as the base | as the base | as the base | every rung only when the score is 1 or more. Portfolio only |
| + MA20 | Rung gate on the 20-day average | Do not add to a ladder while the price is still falling | as the base | as the base | as the base | R2+ buys only after a close above SMA20 |
| + MA30 | Rung gate on the 30-day average | Same, slower | as the base | as the base | as the base | R2+ buys only after a close above SMA30 |
| + MA50 | Rung gate on the 50-day average | Same, slowest | as the base | as the base | as the base | R2+ buys only after a close above SMA50 |
| + MACD | Rung gate on the MACD histogram (13 / 34 / 9) | Do not add to a ladder while downward momentum is still building | as the base | as the base | as the base | R2+ buys only after a close with the histogram at or above zero |
| + OB | Rung gate on a valid demand Order Block | Add to a ladder only where the chart shows demand | as the base | as the base | as the base | R2+ buys only after a close at or below the upper limit of an open demand OB |
| + OBT | OB gate on R2, OB touch for R3 and deeper | Let the chart's demand zones place the deep rungs | as the base | R2 as the base; R3+ at the upper limit of the next valid demand OB below the last fill | as the base | R2 gated as in + OB |
| + M100 | Entry gate on the MA100 slope | Do not open a ladder in a rally inside a decline | as the base | as the base | as the base | R1 blocked while MA100 is above its value 10 bars earlier; R2+ free |
| + M100 + MACD | The entry gate plus the MACD rung gate | The two changes that did no harm, on different rungs | as the base | as the base | as the base | R1 as + M100, R2+ as + MACD |
| + PL20 | P/L-trend sizing, 20-day | Put less into an instrument that is losing money | each buy ×0.7 when the instrument's P/L is falling, ×1.1 when rising, never above the base | as the base | as the base | P/L against its 20-day average |
| + PL30 | P/L-trend sizing, 30-day | Same, slower | same | as the base | as the base | P/L against its 30-day average |

All of them use entry score ≥ 2 at the close, R2+ as resting limits at the re-anchored trigger, TP as a
resting limit, and 1%-per-30-days escalation, except R4 in C. The rung gates never apply to R1; + M100 and the swing gates + ST, + HL, + RM50 and + RM33 gate R1 only; + HH gates every rung. P/L-trend
sizing applies to every buy, R1 included.

## Data

- Bars: `.orchestration/state/tune-bluechip-ladder.research/bluechips.db` (gitignored, local only),
  `NKE.US` D1 from 2021-01-04 to 2026-12-03, 1,487 bars. To rebuild it, run `fetch.py` from the same folder
  with an output path and a symbol CSV: `python fetch.py <out.db> <symbols.csv>`.
- Node 24 or later (`node:sqlite`).
- Symbol file: a CSV with a `symbol` header and `NKE.US` on the next line.
- `UNH.US`, `MCD.US`, `PRX.AS`, `WMT.US` and `SIE.DE` come from the same database and are run the same way, one at a time.

## Protocol

1. **Nike alone.** Capital €40k, starts 2023-12-01 (3y) and 2025-12-03 (1y), end 2026-12-03. Also
   start at the 2024 local high (2024-02-12, the highest 2024 close at 107.18), so a ladder opens near
   the top. With one instrument, seeds do not matter. The other instruments use the same first
   and last start; their middle start is their own highest 2024 close: UnitedHealth 2024-11-11
   (625.25), McDonald's 2024-10-18 (316.56), Prosus 2024-10-07 (41.29), Walmart 2024-12-06 (95.70),
   Siemens 2024-12-11 (195.52).
2. **Portfolio.** All 80 stocks of the database share one €40k account, same three starts
   (2023-12-01, 2024-02-12, 2025-12-03). When several R1 signals compete on a day, the one with the
   highest classifier value (`tools/classify_instrument.py`, raw value from closes up to that day) is
   funded first. Before an instrument has three years of bars its 3-year measure is left out.
3. **Top 50.** The same portfolio run on the 50 stocks with the highest classifier value at the close
   before each start, so the selection uses no later data. The list differs per start; Nike is out of
   all three. Ties at the cut-off are broken alphabetically.
4. **Last year with score gates (+ SG).** All 80 stocks, start 2025-12-01, entries funded by score.
   Every variant is run without the gates, with them (+ SG), with R1 allowed only at
   score 6 (+ SG6), and with every rung gated at score 3 or more (+ SG3).
   + SG3 is also run from the three portfolio starts, and so is the same gate at score 2 or more
   (+ SG2) and 1 or more (+ SG1). The score is the classifier's 0–6 value: for R1
   from closes up to the signal day, for R3 and R4 from closes up to the day before the fill.
5. **Where the portfolio's money goes.** Every variant under every score rule (none, + SG, + SG6,
   + SG3, + SG2, + SG1), 80 stocks, three starts. At the end of each run: open ladders, money in, loss at
   market, bounce needed to the TP, ladders more than 50% from their TP, average cash tied up.
6. **Half-size deep rungs with the other changes.** + DH30 added to every other change (score rules
   left out), for all six rule sets: the six instruments alone, the 80-stock and the top-50 portfolio,
   three starts each.
7. **Swing-structure gates.** + ST, + HL, + RM50, + RM33 and + HH on Ref, A, B and C: the six
   instruments alone, the 80-stock and the top-50 portfolio, three starts each. Portfolio entries are
   funded by score. Not run on A/4 and C/4, with a score rule or from 2025-12-01.
8. **Stop-losses, rung count and rung spacing.** + SA30, + SA40, + SA50, + SL10, + SL20, + 3R, + 2R,
   + 1R, + T20, + T30 and + T35 on Ref and A: the six instruments alone, the 80-stock and the top-50
   portfolio, three starts each. A stop is a resting order: it fills when the bar's low reaches it, at
   the lower of the open and the stop, and is checked before that bar's rung buys. A stopped ladder's
   loss is booked in full, with no tax offset. The instrument can be bought again on its next signal.
9. **Closed out today.** For the variants of step 8, the 80-stock portfolio from 2023-12-01 (3y),
   2024-12-03 (2y) and 2025-12-03 (1y) with every open ladder sold at the last close: realized net plus
   each open ladder's result, a gain after 10% tax and a loss in full. It is at most €175 below the
   total P/L of the tables, which counts open ladders before tax.
10. **Per ladder, record:** fill dates and prices for each rung, blended average, TP price and the bounce
   needed from the last fill, cash tied up over time, days open, and P/L at the end.

Commands, from the repository root:

```bash
DB=.orchestration/state/tune-bluechip-ladder.research/bluechips.db
```

```bash
node tools/ladder_portfolio_backtest.mjs --db $DB --symbols nke.csv --capital 40000 --start 2023-12-01 --sizing static
```

```bash
node tools/ladder_portfolio_backtest.mjs --db $DB --symbols nke.csv --capital 40000 --start 2023-12-01 --sizing pct:4/6.5/10.5@5/3/2 --max-open 20
```

```bash
node tools/ladder_portfolio_backtest.mjs --db $DB --symbols nke.csv --capital 40000 --start 2023-12-01 --sizing pct:8/13/21@8/5/3
```

```bash
node tools/ladder_portfolio_backtest.mjs --db $DB --symbols nke.csv --capital 40000 --start 2023-12-01 --sizing pct:2/3.25/5.25/13.5@5/3/2/2 --triggers -23.6/-38.2/-45 --fixed-tp-from 4 --reserve 15 --max-open 40
```

Add `--json` for the per-ladder detail (`openAtEnd`, `closed`, `equityCurve`). Two things came from a
local copy of the tool, not from the committed one:

- Rung fills and TP prices: the copy also reports each ladder's legs and active level.
- The MA gates: the copy adds `sma20`, `sma30` and `sma50` to the trend modes, run as
  `--trend sma20 --protect gated-rungs`. The committed tool only has the 200-day modes.
- The MACD gate: the copy adds a `macd-hist` trend mode, run as `--trend macd-hist --protect gated-rungs`.
- The OB gate: the copy accepts a precomputed `ob` trend series, built per bar from `obZones`
  (`web/indicators/ob.js`) on the screener's 420-bar window.
- The MA100 entry gate: the copy adds an entry-only trend filter on the 100-day average's 10-bar slope.
- Half-size deep rungs and the no-re-entry rule: both are options of the copy only.
- OB-touch rungs: the copy can replace a rung's % trigger with a limit at a valid demand OB's upper
  limit.
- Entry priority: the copy can fund a day's R1 candidates in the order of a per-bar value. The
  committed tool funds them alphabetically or in a seeded shuffle.
- Score gates: the copy can block an R1 and the deep rungs on the classifier value.
- Swing gates: the copy accepts a per-bar R1 gate and a precomputed rung-gate series. Both are built
  from `computeSwingStructure` (`web/indicators/ob-structure.js`, pivot 3 bars, 50-point confirmation)
  recomputed for every bar: the structure on the 420 bars up to it, the past rises on all bars up to it.
- Stop-losses and static rung counts: both are options of the copy only. Rung spacing uses the
  committed `--triggers`.
- P/L-trend sizing: the copy tracks each instrument's daily P/L and scales each buy. The committed tool
  has no such option.

## Results

P/L is realized plus open at market. €40k, end 2026-12-03.

### Nike alone

The detail columns are Nike's. The next five columns give the total P/L of the same run on each of
the other instruments; in the 2024-02-12 block they start from that instrument's own 2024 high. The
last two columns are the 80-stock and the top-50 portfolio from the block's start date, with their
maximum drawdown. The four columns after them are the last-year run from 2025-12-01 without the
score gates, with them, with R1 at score 6 only, and with every rung at score 3 or more;
the last three columns are the 80-stock portfolio with + SG3, + SG2 and + SG1 from the block's start
date; they are filled in the 2025-12-03 block only.

| Start | Variant | Closes (net) | Open at the end | In | Total P/L | Max DD | UnitedHealth P/L | McDonald's P/L | Prosus P/L | Walmart P/L | Siemens P/L | 80-stock portfolio P/L (max DD) | Top-50 portfolio P/L (max DD) | 80 stocks from 2025-12-01 P/L (max DD) | Same + SG P/L (max DD) | Same + SG6 P/L (max DD) | Same + SG3 P/L (max DD) | 80-stock portfolio + SG3 P/L (max DD) | 80-stock portfolio + SG2 P/L (max DD) | 80-stock portfolio + SG1 P/L (max DD) |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2023-12-01 | Ref | 0 | R3 | €1,600 | −€754 | 2.7% | +€305 | −€13 | −€142 | +€236 | +€303 | +€11,899 (6.4%) | +€8,675 (4.1%) | – | – | – | – | +€8,316 (6.1%) | +€9,173 (7%) | +€10,917 (6.4%) |
| | Ref + MA20 | 0 | R3 | €1,600 | −€757 | 2.7% | −€15 | −€13 | −€63 | +€236 | +€173 | +€7,721 (7.2%) | +€6,133 (4.6%) | – | – | – | – | +€6,643 (6.3%) | +€7,106 (7.2%) | +€7,292 (6.8%) |
| | Ref + MA30 | 0 | R3 | €1,600 | −€783 | 2.6% | −€34 | −€13 | −€66 | +€236 | +€173 | +€7,447 (7.1%) | +€5,837 (4.3%) | – | – | – | – | +€6,731 (6.2%) | +€6,747 (7%) | +€7,020 (6.8%) |
| | Ref + MA50 | 0 | R4 | €2,900 | −€780 | 2.8% | −€47 | −€13 | −€69 | +€236 | +€173 | +€7,867 (7.1%) | +€5,887 (4.2%) | – | – | – | – | +€6,569 (6.2%) | +€6,847 (7%) | +€7,734 (6.7%) |
| | Ref + MACD | 0 | R4 | €2,900 | −€585 | 2.6% | €0 | −€13 | −€142 | +€236 | +€173 | +€8,088 (7.8%) | +€6,519 (4.6%) | – | – | – | – | +€6,900 (6.5%) | +€7,115 (7.5%) | +€7,617 (7.1%) |
| | Ref + OB | 0 | R4 | €2,900 | −€1,007 | 3.1% | −€98 | −€13 | −€156 | +€236 | +€303 | +€10,274 (7.3%) | +€7,577 (4.1%) | – | – | – | – | +€8,098 (6%) | +€8,274 (6.2%) | +€9,670 (6.5%) |
| | Ref + OBT | 0 | R4 | €2,900 | −€1,583 | 4.4% | −€312 | −€13 | −€368 | +€236 | +€303 | +€8,938 (10.4%) | +€6,354 (8.4%) | – | – | – | – | +€4,963 (9.2%) | +€5,219 (11.2%) | +€7,419 (10.7%) |
| | Ref + M100 | 0 | R3 | €1,600 | −€750 | 2.7% | +€141 | +€106 | +€83 | +€72 | +€137 | +€6,574 (5%) | +€4,611 (3.4%) | – | – | – | – | +€3,848 (3%) | +€3,905 (3.8%) | +€5,744 (5.1%) |
| | Ref + M100 + MACD | 2 (+€144) | R3 | €1,600 | −€110 | 1.0% | +€109 | +€1 | +€83 | +€72 | +€137 | +€6,134 (4.1%) | +€4,259 (2.9%) | – | – | – | – | +€3,765 (2.7%) | +€3,875 (3.7%) | +€4,576 (4.1%) |
| | Ref + PL20 | 0 | R3 | €1,042 | −€527 | 1.6% | +€158 | −€13 | −€63 | +€236 | +€257 | +€9,914 (6.8%) | +€7,156 (3.6%) | – | – | – | – | +€7,935 (6%) | +€8,711 (6.6%) | +€9,852 (6.4%) |
| | Ref + PL30 | 0 | R3 | €1,360 | −€668 | 2.2% | +€161 | −€13 | −€63 | +€236 | +€257 | +€9,698 (6.9%) | +€7,143 (3.6%) | – | – | – | – | +€7,876 (6%) | +€8,601 (6.6%) | +€9,585 (6.5%) |
| | Ref + PL30 + MACD | 0 | R4 | €1,488 | −€466 | 1.6% | −€52 | −€13 | −€63 | +€236 | +€173 | +€7,849 (7.3%) | +€6,054 (4.3%) | – | – | – | – | +€6,900 (6.4%) | +€7,092 (7.3%) | +€7,437 (7.1%) |
| | Ref + DH30 | 0 | R3 | €1,200 | −€610 | 1.9% | +€305 | −€13 | −€142 | +€236 | +€303 | +€12,162 (6.5%) | +€8,740 (4%) | – | – | – | – | +€8,499 (6.1%) | +€9,322 (7%) | +€11,144 (6.4%) |
| | Ref + NR10 | 0 | R3 | €1,600 | −€754 | 2.7% | +€134 | −€13 | +€24 | +€24 | +€48 | +€3,591 (2.4%) | +€2,371 (0.6%) | – | – | – | – | +€1,683 (2.7%) | +€1,777 (2.3%) | +€2,898 (2.1%) |
| | Ref + ST | 0 | R3 | €1,600 | −€754 | 2.7% | +€281 | −€12 | −€142 | +€212 | +€231 | +€9,564 (6.7%) | +€7,474 (4.1%) | – | – | – | – | – | – | – |
| | Ref + HL | 0 | R3 | €1,600 | −€754 | 2.7% | +€190 | +€98 | +€157 | +€212 | +€135 | +€7,829 (5.4%) | +€6,440 (3.4%) | – | – | – | – | – | – | – |
| | Ref + RM50 | 0 | R3 | €1,600 | −€753 | 2.7% | +€305 | −€12 | −€142 | +€196 | +€200 | +€10,845 (6.5%) | +€8,385 (4%) | – | – | – | – | – | – | – |
| | Ref + RM33 | 0 | R3 | €1,600 | −€753 | 2.7% | +€305 | −€12 | −€142 | +€196 | +€200 | +€10,721 (6.7%) | +€8,335 (4.1%) | – | – | – | – | – | – | – |
| | Ref + HH | 0 | R4 | €2,900 | −€960 | 3.0% | +€281 | −€13 | −€156 | +€236 | +€303 | +€10,289 (6.7%) | +€8,145 (4.1%) | – | – | – | – | – | – | – |
| | Ref + SA30 | 6 (−€412) | R1 | €300 | −€409 | 1.3% | +€244 | −€13 | −€142 | +€236 | +€170 | +€11,010 (6.6%) | +€7,657 (4.1%) | – | – | – | – | – | – | – |
| | Ref + SA40 | 1 (−€640) | R1 | €300 | −€679 | 2.4% | +€305 | −€13 | −€142 | +€236 | +€303 | +€11,643 (6.6%) | +€8,311 (4.1%) | – | – | – | – | – | – | – |
| | Ref + SA50 | 2 (−€813) | R1 | €300 | −€810 | 2.7% | +€305 | −€13 | −€142 | +€236 | +€303 | +€11,864 (6.4%) | +€8,696 (4%) | – | – | – | – | – | – | – |
| | Ref + SL10 | 0 | R3 | €1,600 | −€754 | 2.7% | +€305 | −€13 | −€142 | +€236 | +€303 | +€11,899 (6.4%) | +€8,675 (4.1%) | – | – | – | – | – | – | – |
| | Ref + SL20 | 0 | R3 | €1,600 | −€754 | 2.7% | +€305 | −€13 | −€142 | +€236 | +€303 | +€11,899 (6.4%) | +€8,675 (4.1%) | – | – | – | – | – | – | – |
| | Ref + 3R | 0 | R3 | €1,600 | −€754 | 2.7% | +€305 | −€13 | −€142 | +€236 | +€303 | +€11,791 (6.4%) | +€8,567 (4%) | – | – | – | – | – | – | – |
| | Ref + 2R | 0 | R2 | €800 | −€466 | 1.3% | +€217 | −€13 | −€69 | +€236 | +€303 | +€11,006 (6.9%) | +€8,114 (3.6%) | – | – | – | – | – | – | – |
| | Ref + 1R | 0 | R1 | €300 | −€200 | 0.5% | −€72 | −€13 | +€70 | +€236 | +€173 | +€7,887 (6%) | +€5,380 (3.6%) | – | – | – | – | – | – | – |
| | Ref + T20 | 0 | R4 | €2,900 | −€884 | 3.3% | +€277 | +€84 | −€143 | +€236 | +€275 | +€14,104 (7.7%) | +€10,710 (5%) | – | – | – | – | – | – | – |
| | Ref + T30 | 0 | R3 | €1,600 | −€719 | 2.8% | +€326 | −€13 | −€31 | +€236 | +€313 | +€9,817 (6.9%) | +€7,332 (4.1%) | – | – | – | – | – | – | – |
| | Ref + T35 | 0 | R3 | €1,600 | −€623 | 1.8% | +€326 | −€13 | −€6 | +€236 | +€173 | +€9,063 (6.8%) | +€6,551 (4.3%) | – | – | – | – | – | – | – |
| | A | 0 | R3 | €8,400 | −€3,962 | 13.8% | +€1,467 | −€71 | −€820 | +€1,277 | +€1,847 | +€21,786 (12.7%) | +€21,414 (11.6%) | – | – | – | – | +€13,318 (12.2%) | +€19,487 (12.9%) | +€21,177 (11.6%) |
| | A + MA20 | 0 | R3 | €8,400 | −€3,977 | 13.7% | −€80 | −€71 | −€395 | +€1,277 | +€1,220 | +€17,693 (12%) | +€20,915 (9.8%) | – | – | – | – | +€17,633 (10.1%) | +€12,981 (14.8%) | +€15,453 (14%) |
| | A + MA30 | 0 | R3 | €8,400 | −€4,112 | 13.4% | −€184 | −€71 | −€408 | +€1,277 | +€1,220 | +€16,443 (13%) | +€21,898 (9.8%) | – | – | – | – | +€17,633 (10.1%) | +€12,380 (16.2%) | +€14,945 (15.2%) |
| | A + MA50 | 0 | R3 | €8,400 | −€4,173 | 13.3% | −€250 | −€71 | −€428 | +€1,277 | +€1,220 | +€15,974 (15.2%) | +€16,219 (9.8%) | – | – | – | – | +€17,042 (10.1%) | +€13,078 (14.1%) | +€14,360 (17.3%) |
| | A + MACD | 0 | R3 | €8,400 | −€3,950 | 13.8% | €0 | −€71 | −€820 | +€1,277 | +€1,220 | +€23,127 (11.7%) | +€19,482 (11.7%) | – | – | – | – | +€13,784 (12.2%) | +€18,260 (11.4%) | +€20,501 (11.8%) |
| | A + OB | 0 | R3 | €8,400 | −€4,453 | 12.6% | −€520 | −€71 | −€894 | +€1,277 | +€1,847 | +€22,668 (10.8%) | +€20,874 (8.9%) | – | – | – | – | +€19,583 (8.6%) | +€12,009 (15.5%) | +€15,207 (13.3%) |
| | A + OBT | 0 | R3 | €8,400 | −€4,824 | 12.9% | −€675 | −€71 | −€1,209 | +€1,277 | +€1,847 | +€21,811 (11.4%) | +€25,533 (7.9%) | – | – | – | – | +€16,872 (9.1%) | +€11,664 (16.6%) | +€14,971 (14.7%) |
| | A + M100 | 0 | R3 | €8,400 | −€3,940 | 13.8% | +€725 | +€259 | +€453 | +€422 | +€598 | +€17,384 (13.2%) | +€18,443 (11.6%) | – | – | – | – | +€13,245 (9.9%) | +€11,332 (11.6%) | +€10,559 (12.1%) |
| | A + M100 + MACD | 0 | R3 | €8,400 | −€3,956 | 13.8% | +€657 | +€259 | +€453 | +€422 | +€598 | +€18,805 (13.6%) | +€13,127 (11.1%) | – | – | – | – | +€13,245 (9.2%) | +€11,332 (11.6%) | +€14,613 (12.6%) |
| | A + PL20 | 0 | R3 | €5,478 | −€2,776 | 8.6% | +€828 | −€71 | −€397 | +€1,277 | +€1,687 | +€20,390 (11.8%) | +€19,545 (11.2%) | – | – | – | – | +€14,463 (11.8%) | +€20,885 (11.7%) | +€20,821 (11.8%) |
| | A + PL30 | 0 | R3 | €7,140 | −€3,509 | 11.4% | +€843 | −€71 | −€397 | +€1,277 | +€1,687 | +€18,771 (11.7%) | +€20,061 (11.3%) | – | – | – | – | +€14,516 (11.8%) | +€20,979 (11.7%) | +€20,776 (12.3%) |
| | A + PL30 + MACD | 0 | R3 | €5,478 | −€2,756 | 8.6% | −€277 | −€71 | −€397 | +€1,277 | +€1,220 | +€17,954 (10.9%) | +€19,506 (11.7%) | – | – | – | – | +€13,984 (12.6%) | +€17,171 (12%) | +€20,184 (11.1%) |
| | A + DH30 | 0 | R3 | €6,300 | −€3,206 | 9.8% | +€1,467 | −€71 | −€820 | +€1,277 | +€1,847 | +€21,538 (12.7%) | +€19,782 (11.6%) | – | – | – | – | +€13,318 (12.2%) | +€19,400 (12.9%) | +€20,956 (11.6%) |
| | A + NR10 | 0 | R3 | €8,400 | −€3,962 | 13.8% | +€539 | −€71 | +€80 | +€80 | +€80 | +€9,254 (14.3%) | +€8,692 (1.6%) | – | – | – | – | +€5,241 (10.8%) | +€4,945 (14.9%) | +€7,366 (12.2%) |
| | A + ST | 0 | R3 | €8,400 | −€3,962 | 13.8% | +€1,384 | −€62 | −€820 | +€1,112 | +€1,184 | +€10,751 (15.5%) | +€20,107 (11%) | – | – | – | – | – | – | – |
| | A + HL | 0 | R3 | €8,400 | −€3,962 | 13.8% | +€956 | +€464 | +€807 | +€1,030 | +€739 | +€12,837 (18.4%) | +€19,039 (12.8%) | – | – | – | – | – | – | – |
| | A + RM50 | 0 | R3 | €8,400 | −€3,962 | 13.8% | +€1,423 | −€62 | −€820 | +€1,275 | +€1,248 | +€22,353 (14.2%) | +€28,356 (13%) | – | – | – | – | – | – | – |
| | A + RM33 | 0 | R3 | €8,400 | −€3,958 | 13.8% | +€1,423 | −€62 | −€820 | +€1,275 | +€1,261 | +€22,193 (13.4%) | +€24,705 (13%) | – | – | – | – | – | – | – |
| | A + HH | 0 | R3 | €8,400 | −€4,392 | 12.7% | +€1,384 | −€71 | −€894 | +€1,277 | +€1,847 | +€19,441 (13.3%) | +€18,660 (11.6%) | – | – | – | – | – | – | – |
| | A + SA30 | 7 (−€2,159) | R1 | €1,514 | −€2,146 | 6.6% | +€1,217 | −€71 | −€820 | +€1,277 | +€1,118 | +€16,849 (13.8%) | +€21,310 (12.2%) | – | – | – | – | – | – | – |
| | A + SA40 | 3 (−€3,161) | R1 | €1,474 | −€3,147 | 11.8% | +€1,467 | −€71 | −€820 | +€1,277 | +€1,847 | +€21,786 (12.7%) | +€18,944 (11.8%) | – | – | – | – | – | – | – |
| | A + SA50 | 2 (−€4,324) | R1 | €1,427 | −€4,312 | 13.9% | +€1,467 | −€71 | −€820 | +€1,277 | +€1,847 | +€21,786 (12.7%) | +€21,417 (11.6%) | – | – | – | – | – | – | – |
| | A + SL10 | 4 (−€2,364) | R1 | €1,505 | −€2,350 | 10.0% | +€1,467 | −€71 | −€861 | +€1,277 | +€1,847 | +€19,123 (12.7%) | +€21,414 (11.6%) | – | – | – | – | – | – | – |
| | A + SL20 | 4 (−€2,545) | R1 | €1,498 | −€2,532 | 10.5% | +€1,467 | −€71 | −€820 | +€1,277 | +€1,847 | +€21,786 (12.7%) | +€21,414 (11.6%) | – | – | – | – | – | – | – |
| | A + 2R | 0 | R2 | €4,200 | −€2,450 | 6.8% | +€1,298 | −€71 | −€428 | +€1,277 | +€1,847 | +€18,891 (12.7%) | +€19,753 (11.6%) | – | – | – | – | – | – | – |
| | A + 1R | 0 | R1 | €1,600 | −€1,066 | 2.8% | −€357 | −€71 | +€316 | +€1,277 | +€1,220 | +€17,207 (9%) | +€14,240 (9.6%) | – | – | – | – | – | – | – |
| | A + T20 | 0 | R3 | €8,400 | −€3,962 | 13.8% | +€1,225 | +€434 | −€719 | +€1,277 | +€1,749 | +€18,888 (13.8%) | +€20,339 (12.4%) | – | – | – | – | – | – | – |
| | A + T30 | 0 | R3 | €8,400 | −€3,779 | 14.2% | +€1,715 | −€71 | −€225 | +€1,277 | +€1,901 | +€22,875 (12.1%) | +€19,902 (10.7%) | – | – | – | – | – | – | – |
| | A + T35 | 0 | R3 | €8,400 | −€3,277 | 9.4% | +€1,715 | −€71 | −€90 | +€1,277 | +€1,220 | +€20,721 (11.7%) | +€16,860 (9.8%) | – | – | – | – | – | – | – |
| | A/4 | 0 | R3 | €2,100 | −€991 | 3.5% | +€363 | −€18 | −€198 | +€316 | +€455 | +€6,374 (2.8%) | +€5,348 (3.7%) | – | – | – | – | +€4,346 (3.2%) | +€5,603 (3%) | +€6,441 (2.8%) |
| | B | 0 | R3 | €16,800 | −€7,925 | 26.7% | +€3,230 | −€142 | −€1,617 | +€2,584 | +€3,333 | +€23,672 (15.6%) | +€19,820 (10.3%) | – | – | – | – | +€17,536 (12%) | +€21,817 (14.8%) | +€23,158 (12.8%) |
| | B + MA20 | 0 | R3 | €16,800 | −€7,955 | 26.6% | −€228 | −€142 | −€743 | +€2,584 | +€1,879 | +€22,842 (16.7%) | +€20,132 (10.7%) | – | – | – | – | +€17,536 (12%) | +€21,221 (14.8%) | +€27,276 (13.2%) |
| | B + MA30 | 0 | R3 | €16,800 | −€8,224 | 26.2% | −€437 | −€142 | −€771 | +€2,584 | +€1,879 | +€28,066 (13.2%) | +€20,132 (10.7%) | – | – | – | – | +€17,536 (12%) | +€21,221 (14.8%) | +€27,276 (13.2%) |
| | B + MA50 | 0 | R3 | €16,800 | −€8,347 | 26.0% | −€570 | −€142 | −€811 | +€2,584 | +€1,879 | +€28,066 (13.2%) | +€21,289 (11.5%) | – | – | – | – | +€17,536 (12%) | +€21,221 (14.8%) | +€27,276 (13.2%) |
| | B + MACD | 0 | R3 | €16,800 | −€7,900 | 26.7% | −€67 | −€142 | −€1,617 | +€2,584 | +€1,879 | +€24,676 (14.1%) | +€20,874 (10.3%) | – | – | – | – | +€17,536 (12%) | +€21,221 (14.8%) | +€27,584 (17.1%) |
| | B + OB | 0 | R3 | €16,800 | −€8,905 | 25.0% | −€1,112 | −€142 | −€1,770 | +€2,584 | +€3,333 | +€39,114 (12.3%) | +€22,889 (11.6%) | – | – | – | – | +€18,117 (12%) | +€27,062 (14.8%) | +€37,443 (12.3%) |
| | B + OBT | 0 | R3 | €16,800 | −€9,647 | 25.7% | −€1,424 | −€142 | −€2,417 | +€2,584 | +€3,333 | +€39,114 (12.3%) | +€22,889 (11.6%) | – | – | – | – | +€18,117 (12%) | +€27,062 (14.8%) | +€37,443 (12.3%) |
| | B + M100 | 0 | R3 | €16,800 | −€7,879 | 26.8% | +€1,816 | +€1,112 | +€876 | +€776 | +€1,486 | +€28,415 (13.9%) | +€24,429 (11.9%) | – | – | – | – | +€22,357 (10.9%) | +€19,460 (15.1%) | +€21,209 (16.3%) |
| | B + M100 + MACD | 0 | R3 | €16,800 | −€7,912 | 26.7% | +€1,464 | +€13 | +€876 | +€776 | +€1,486 | +€28,584 (14.2%) | +€25,415 (13.8%) | – | – | – | – | +€22,650 (10.9%) | +€19,460 (15.1%) | +€20,593 (15.2%) |
| | B + PL20 | 0 | R3 | €10,956 | −€5,552 | 17.0% | +€1,630 | −€142 | −€747 | +€2,584 | +€2,828 | +€22,923 (13.9%) | +€20,945 (14.3%) | – | – | – | – | +€16,127 (13.2%) | +€21,679 (15.3%) | +€23,074 (14.9%) |
| | B + PL30 | 0 | R3 | €14,280 | −€7,017 | 22.4% | +€1,659 | −€142 | −€747 | +€2,584 | +€2,828 | +€30,939 (12.4%) | +€21,645 (14%) | – | – | – | – | +€22,324 (10.7%) | +€26,405 (16.7%) | +€25,724 (11.3%) |
| | B + PL30 + MACD | 0 | R3 | €10,956 | −€5,512 | 17.0% | −€623 | −€142 | −€747 | +€2,584 | +€1,879 | +€26,764 (11.1%) | +€20,630 (11.5%) | – | – | – | – | +€24,465 (11.6%) | +€23,180 (16.7%) | +€28,023 (17%) |
| | B + DH30 | 0 | R3 | €12,600 | −€6,412 | 19.4% | +€3,230 | −€142 | −€1,617 | +€2,584 | +€3,333 | +€24,717 (15.8%) | +€21,474 (10.2%) | – | – | – | – | +€17,536 (12%) | +€21,817 (14.8%) | +€22,839 (12.8%) |
| | B + NR10 | 0 | R3 | €16,800 | −€7,925 | 26.7% | +€1,551 | −€142 | +€256 | +€256 | +€514 | +€24,887 (14%) | +€35,949 (9.7%) | – | – | – | – | +€11,734 (14.9%) | +€18,780 (14.1%) | +€23,359 (14.5%) |
| | B + ST | 0 | R3 | €16,800 | −€7,925 | 26.7% | +€2,955 | −€123 | −€1,617 | +€2,313 | +€2,511 | +€25,141 (12.2%) | +€19,874 (11.8%) | – | – | – | – | – | – | – |
| | B + HL | 0 | R3 | €16,800 | −€7,925 | 26.7% | +€1,958 | +€1,027 | +€1,700 | +€2,313 | +€1,436 | +€27,907 (10.7%) | +€26,626 (13.5%) | – | – | – | – | – | – | – |
| | B + RM50 | 0 | R3 | €16,800 | −€7,916 | 26.7% | +€3,230 | −€123 | −€1,617 | +€2,138 | +€2,156 | +€24,687 (10.8%) | +€21,950 (15%) | – | – | – | – | – | – | – |
| | B + RM33 | 0 | R3 | €16,800 | −€7,916 | 26.7% | +€3,230 | −€123 | −€1,617 | +€2,138 | +€2,156 | +€24,777 (10.8%) | +€20,594 (14.2%) | – | – | – | – | – | – | – |
| | B + HH | 0 | R3 | €16,800 | −€8,784 | 25.2% | +€2,955 | −€142 | −€1,770 | +€2,584 | +€3,333 | +€40,498 (11.6%) | +€22,747 (10.3%) | – | – | – | – | – | – | – |
| | C | 0 | R4 | €9,600 | −€3,198 | 10.9% | +€728 | −€36 | −€270 | +€634 | +€914 | +€16,532 (14.5%) | +€22,260 (10%) | – | – | – | – | +€12,584 (10.7%) | +€15,497 (12.5%) | +€12,841 (13.9%) |
| | C + MA20 | 0 | R4 | €9,600 | −€3,053 | 10.5% | −€40 | −€36 | −€191 | +€634 | +€606 | +€12,601 (12.2%) | +€14,085 (10.6%) | – | – | – | – | +€10,303 (10.6%) | +€10,367 (12.2%) | +€11,610 (12%) |
| | C + MA30 | 0 | R4 | €9,600 | −€3,018 | 10.1% | −€91 | −€36 | −€198 | +€634 | +€606 | +€11,983 (12.4%) | +€14,653 (10.3%) | – | – | – | – | +€10,307 (10.6%) | +€11,393 (12.2%) | +€12,751 (12.8%) |
| | C + MA50 | 0 | R4 | €9,600 | −€3,352 | 10.7% | −€124 | −€36 | −€208 | +€634 | +€606 | +€9,233 (11.9%) | +€14,849 (10.3%) | – | – | – | – | +€9,469 (10.1%) | +€9,723 (12.4%) | +€11,273 (13.4%) |
| | C + MACD | 0 | R4 | €9,600 | −€3,175 | 10.9% | €0 | −€36 | −€401 | +€634 | +€606 | +€16,798 (12.4%) | +€14,370 (10.8%) | – | – | – | – | +€11,796 (10.7%) | +€14,226 (12.9%) | +€12,170 (12.2%) |
| | C + OB | 3 (+€904) | R2 | €2,147 | +€268 | 4.0% | +€716 | −€36 | −€426 | +€634 | +€914 | +€20,818 (13.1%) | +€19,907 (9.2%) | – | – | – | – | +€11,284 (10.6%) | +€13,616 (10.9%) | +€14,948 (11.9%) |
| | C + OBT | 4 (+€482) | R2 | €2,125 | −€148 | 3.0% | +€382 | −€36 | −€1,238 | +€634 | +€914 | +€18,330 (12.7%) | +€13,487 (14.4%) | – | – | – | – | +€9,331 (11.1%) | +€12,873 (11.1%) | +€16,858 (13.3%) |
| | C + M100 | 0 | R4 | €9,600 | −€3,186 | 10.9% | +€361 | +€129 | +€226 | +€210 | +€298 | +€14,646 (10.6%) | +€10,881 (8.5%) | – | – | – | – | +€9,559 (7.8%) | +€8,563 (10.9%) | +€10,648 (11.7%) |
| | C + M100 + MACD | 0 | R4 | €9,600 | −€3,179 | 10.9% | +€328 | +€129 | +€226 | +€210 | +€298 | +€9,046 (12%) | +€11,013 (7.6%) | – | – | – | – | +€9,329 (7%) | +€8,626 (10.2%) | +€10,728 (11%) |
| | C + PL20 | 0 | R4 | €4,591 | −€1,805 | 5.7% | +€460 | −€36 | −€147 | +€634 | +€835 | +€17,884 (11.8%) | +€20,639 (9%) | – | – | – | – | +€11,370 (10.7%) | +€14,625 (11.5%) | +€14,745 (12.2%) |
| | C + PL30 | 0 | R4 | €6,216 | −€2,350 | 7.7% | +€460 | −€36 | −€147 | +€634 | +€835 | +€16,075 (12.4%) | +€21,277 (9%) | – | – | – | – | +€11,191 (10.8%) | +€15,071 (12.1%) | +€13,734 (12.5%) |
| | C + PL30 + MACD | 0 | R4 | €4,591 | −€1,790 | 5.7% | −€138 | −€36 | −€192 | +€634 | +€606 | +€12,391 (12.5%) | +€14,895 (10.5%) | – | – | – | – | +€10,393 (10.8%) | +€13,643 (12.6%) | +€11,461 (12.4%) |
| | C + DH30 | 0 | R4 | €5,850 | −€2,211 | 6.9% | +€728 | −€36 | −€270 | +€634 | +€914 | +€15,998 (13.3%) | +€20,569 (10%) | – | – | – | – | +€12,623 (10.7%) | +€15,497 (12.5%) | +€13,106 (13.9%) |
| | C + NR10 | 0 | R4 | €9,600 | −€3,198 | 10.9% | +€269 | −€36 | +€40 | +€40 | +€40 | +€3,145 (11.1%) | +€3,959 (0.9%) | – | – | – | – | +€1,706 (7%) | +€5,123 (4.4%) | +€2,756 (7.3%) |
| | C + ST | 0 | R4 | €9,600 | −€3,198 | 10.9% | +€687 | −€31 | −€270 | +€553 | +€588 | +€11,877 (12.2%) | +€22,245 (9%) | – | – | – | – | – | – | – |
| | C + HL | 0 | R4 | €9,600 | −€3,198 | 10.9% | +€476 | +€232 | +€402 | +€512 | +€368 | +€13,317 (13.1%) | +€17,959 (8.7%) | – | – | – | – | – | – | – |
| | C + RM50 | 0 | R4 | €9,600 | −€3,198 | 10.9% | +€707 | −€31 | −€270 | +€633 | +€620 | +€9,329 (14.9%) | +€23,232 (9.3%) | – | – | – | – | – | – | – |
| | C + RM33 | 0 | R4 | €9,600 | −€3,196 | 10.9% | +€707 | −€31 | −€270 | +€633 | +€626 | +€14,053 (13%) | +€22,716 (9.3%) | – | – | – | – | – | – | – |
| | C + HH | 4 (+€388) | R4 | €9,693 | −€1,359 | 6.1% | +€687 | −€36 | −€426 | +€634 | +€914 | +€14,483 (13%) | +€21,349 (9%) | – | – | – | – | – | – | – |
| | C/4 | 0 | R4 | €2,400 | −€799 | 2.8% | +€104 | −€9 | −€66 | +€158 | +€227 | +€4,764 (4.3%) | +€6,426 (2.7%) | – | – | – | – | +€2,670 (2.6%) | +€4,334 (3.2%) | +€4,040 (3.9%) |
| 2024-02-12 | Ref | 2 (+€136) | R3 | €1,600 | −€352 | 1.5% | +€251 | +€98 | −€196 | +€164 | +€231 | +€11,402 (6.6%) | +€8,044 (4.4%) | – | – | – | – | +€7,807 (5.9%) | +€8,508 (7%) | +€10,717 (6.3%) |
| | Ref + MA20 | 2 (+€128) | R2 | €800 | −€124 | 0.8% | −€69 | −€1 | −€117 | +€164 | +€101 | +€7,088 (7%) | +€5,258 (4.5%) | – | – | – | – | +€6,178 (6.1%) | +€6,426 (7.1%) | +€6,390 (7%) |
| | Ref + MA30 | 2 (+€128) | R2 | €800 | −€115 | 0.8% | −€88 | −€1 | −€119 | +€164 | +€101 | +€7,039 (6.8%) | +€5,175 (4.6%) | – | – | – | – | +€6,425 (6.1%) | +€6,217 (7.1%) | +€6,485 (6.7%) |
| | Ref + MA50 | 2 (+€136) | R3 | €1,600 | −€140 | 1.0% | −€101 | −€1 | −€123 | +€164 | +€101 | +€7,430 (7%) | +€5,114 (4.4%) | – | – | – | – | +€6,263 (6.1%) | +€6,349 (6.8%) | +€7,378 (6.7%) |
| | Ref + MACD | 2 (+€130) | R3 | €1,600 | −€124 | 1.0% | −€54 | +€98 | −€196 | +€164 | +€101 | +€7,752 (7.4%) | +€5,686 (4.8%) | – | – | – | – | +€6,391 (6.3%) | +€6,375 (7.5%) | +€7,025 (7.3%) |
| | Ref + OB | 0 | R3 | €1,600 | −€742 | 2.7% | −€152 | −€1 | −€209 | +€164 | +€231 | +€9,178 (6.8%) | +€6,698 (4.1%) | – | – | – | – | +€7,370 (5.8%) | +€7,490 (6.2%) | +€8,594 (6.6%) |
| | Ref + OBT | 0 | R4 | €2,900 | −€1,525 | 4.4% | −€549 | −€1 | −€421 | +€164 | +€231 | +€7,656 (10.6%) | +€5,481 (7.8%) | – | – | – | – | +€4,149 (9.5%) | +€4,349 (11.5%) | +€6,199 (11.1%) |
| | Ref + M100 | 2 (+€136) | R3 | €1,600 | −€352 | 1.5% | +€110 | +€82 | +€59 | +€48 | +€89 | +€6,430 (4.6%) | +€4,567 (3.3%) | – | – | – | – | +€3,511 (3%) | +€3,619 (3.8%) | +€5,870 (4.8%) |
| | Ref + M100 + MACD | 2 (+€129) | R3 | €1,600 | −€125 | 1.0% | +€78 | −€23 | +€59 | +€48 | +€89 | +€5,620 (4.2%) | +€3,769 (2.9%) | – | – | – | – | +€3,428 (2.7%) | +€3,540 (3.8%) | +€3,845 (4.6%) |
| | Ref + PL20 | 0 | R4 | €1,488 | −€468 | 1.7% | +€104 | +€68 | −€117 | +€164 | +€185 | +€9,116 (6.5%) | +€6,596 (3.5%) | – | – | – | – | +€7,450 (5.9%) | +€8,042 (6.7%) | +€9,151 (6.2%) |
| | Ref + PL30 | 2 (+€121) | R3 | €802 | −€165 | 0.9% | +€107 | +€68 | −€117 | +€164 | +€185 | +€9,338 (6.4%) | +€6,580 (3.6%) | – | – | – | – | +€7,444 (5.9%) | +€7,931 (6.7%) | +€9,292 (6%) |
| | Ref + PL30 + MACD | 2 (+€96) | R3 | €618 | −€38 | 0.5% | −€106 | +€68 | −€117 | +€164 | +€101 | +€7,484 (6.6%) | +€5,266 (4.2%) | – | – | – | – | +€6,468 (6.2%) | +€6,268 (7.3%) | +€6,841 (6.9%) |
| | Ref + DH30 | 2 (+€136) | R3 | €1,600 | −€352 | 1.5% | +€251 | +€98 | −€196 | +€164 | +€231 | +€11,521 (6.1%) | +€8,052 (4.3%) | – | – | – | – | +€7,990 (5.9%) | +€8,658 (7%) | +€10,944 (6.3%) |
| | Ref + NR10 | 4 (+€176) | R3 | €1,600 | +€81 | 0.8% | +€112 | +€18 | +€40 | +€48 | +€48 | +€3,491 (3.3%) | +€2,872 (0.9%) | – | – | – | – | +€1,892 (2.4%) | +€1,781 (3.3%) | +€2,757 (3.2%) |
| | Ref + ST | 3 (+€176) | – | €0 | +€176 | 0.5% | +€227 | +€98 | −€196 | +€164 | +€135 | +€9,579 (6.4%) | +€6,685 (4.4%) | – | – | – | – | – | – | – |
| | Ref + HL | 1 (+€80) | – | €0 | +€80 | 0.5% | +€136 | +€98 | +€127 | +€164 | +€87 | +€7,922 (4.7%) | +€5,895 (3.3%) | – | – | – | – | – | – | – |
| | Ref + RM50 | 2 (+€136) | R2 | €800 | +€8 | 0.5% | +€251 | +€106 | −€196 | +€124 | +€128 | +€10,762 (6.5%) | +€7,600 (4.4%) | – | – | – | – | – | – | – |
| | Ref + RM33 | 2 (+€136) | R2 | €800 | +€8 | 0.5% | +€251 | +€106 | −€196 | +€124 | +€128 | +€10,556 (6.7%) | +€7,575 (4.4%) | – | – | – | – | – | – | – |
| | Ref + HH | 0 | R3 | €1,600 | −€742 | 2.7% | +€227 | −€1 | −€209 | +€164 | +€231 | +€9,592 (6.7%) | +€7,615 (3.9%) | – | – | – | – | – | – | – |
| | Ref + SA30 | 4 (−€320) | R1 | €300 | −€317 | 1.3% | +€190 | +€98 | −€196 | +€164 | +€98 | +€10,346 (6.4%) | +€6,778 (4.3%) | – | – | – | – | – | – | – |
| | Ref + SA40 | 2 (+€136) | R3 | €1,600 | −€352 | 1.5% | +€251 | +€98 | −€196 | +€164 | +€231 | +€11,071 (6.3%) | +€7,487 (4.3%) | – | – | – | – | – | – | – |
| | Ref + SA50 | 2 (+€136) | R3 | €1,600 | −€352 | 1.5% | +€251 | +€98 | −€196 | +€164 | +€231 | +€11,423 (6.4%) | +€8,065 (4.3%) | – | – | – | – | – | – | – |
| | Ref + SL10 | 2 (+€136) | R3 | €1,600 | −€352 | 1.5% | +€251 | +€98 | −€196 | +€164 | +€231 | +€11,402 (6.6%) | +€8,044 (4.4%) | – | – | – | – | – | – | – |
| | Ref + SL20 | 2 (+€136) | R3 | €1,600 | −€352 | 1.5% | +€251 | +€98 | −€196 | +€164 | +€231 | +€11,402 (6.6%) | +€8,044 (4.4%) | – | – | – | – | – | – | – |
| | Ref + 3R | 2 (+€136) | R3 | €1,600 | −€352 | 1.5% | +€251 | +€98 | −€196 | +€164 | +€231 | +€11,294 (6.6%) | +€7,936 (4.3%) | – | – | – | – | – | – | – |
| | Ref + 2R | 2 (+€136) | R2 | €800 | −€194 | 1.0% | +€163 | +€98 | −€123 | +€164 | +€231 | +€10,527 (7%) | +€7,315 (4%) | – | – | – | – | – | – | – |
| | Ref + 1R | 0 | R1 | €300 | −€191 | 0.5% | −€120 | −€1 | +€16 | +€164 | +€101 | +€7,116 (6.2%) | +€4,571 (4%) | – | – | – | – | – | – | – |
| | Ref + T20 | 0 | R4 | €2,900 | −€914 | 3.4% | +€223 | +€71 | −€261 | +€164 | +€203 | +€12,768 (7.8%) | +€9,942 (4.7%) | – | – | – | – | – | – | – |
| | Ref + T30 | 0 | R3 | €1,600 | −€613 | 1.8% | +€272 | −€1 | −€85 | +€164 | +€241 | +€8,807 (6.7%) | +€6,433 (4.2%) | – | – | – | – | – | – | – |
| | Ref + T35 | 0 | R3 | €1,600 | −€568 | 1.8% | +€272 | −€1 | −€60 | +€164 | +€101 | +€8,110 (6.5%) | +€5,781 (4.3%) | – | – | – | – | – | – | – |
| | A | 3 (+€799) | R3 | €8,568 | −€1,819 | 7.7% | +€1,170 | +€464 | −€976 | +€965 | +€1,184 | +€22,369 (13.4%) | +€15,385 (14.2%) | – | – | – | – | +€15,464 (11.1%) | +€14,852 (14.6%) | +€21,424 (13.4%) |
| | A + MA20 | 4 (+€855) | R2 | €4,290 | −€509 | 4.0% | −€366 | −€55 | −€553 | +€965 | +€567 | +€15,568 (10.8%) | +€16,803 (16.4%) | – | – | – | – | +€17,584 (10.8%) | +€11,488 (12.2%) | +€10,613 (14.8%) |
| | A + MA30 | 4 (+€855) | R2 | €4,290 | −€459 | 3.9% | −€469 | −€55 | −€566 | +€965 | +€567 | +€15,285 (11.1%) | +€13,565 (15.7%) | – | – | – | – | +€17,514 (10.8%) | +€10,146 (12.9%) | +€15,305 (11.1%) |
| | A + MA50 | 4 (+€897) | R3 | €8,588 | −€590 | 5.2% | −€535 | −€55 | −€586 | +€965 | +€567 | +€15,761 (11.6%) | +€14,859 (14%) | – | – | – | – | +€15,600 (10.8%) | +€10,290 (13.9%) | +€14,577 (11.5%) |
| | A + MACD | 4 (+€859) | R3 | €8,580 | −€508 | 4.9% | −€286 | +€464 | −€976 | +€965 | +€567 | +€17,772 (12.6%) | +€19,837 (13%) | – | – | – | – | +€18,189 (11.7%) | +€9,845 (14.7%) | +€13,958 (13.6%) |
| | A + OB | 0 | R3 | €8,400 | −€3,900 | 13.9% | −€803 | −€55 | −€1,050 | +€965 | +€1,184 | +€10,074 (11.2%) | +€20,297 (15.3%) | – | – | – | – | +€18,942 (8.9%) | +€18,039 (11.6%) | +€14,375 (11%) |
| | A + OBT | 0 | R3 | €8,400 | −€4,535 | 13.0% | −€956 | −€55 | −€1,363 | +€965 | +€1,184 | +€12,259 (14.9%) | +€13,000 (14.7%) | – | – | – | – | +€18,942 (8.9%) | +€18,216 (11.6%) | +€10,767 (14.9%) |
| | A + M100 | 4 (+€880) | R3 | €8,585 | +€363 | 4.1% | +€556 | +€171 | +€372 | +€341 | +€436 | +€19,721 (12.3%) | +€16,619 (11.4%) | – | – | – | – | +€12,595 (8.3%) | +€9,020 (12%) | +€15,917 (12%) |
| | A + M100 + MACD | 5 (+€937) | R3 | €8,597 | +€419 | 4.1% | +€488 | +€171 | +€372 | +€341 | +€436 | +€17,919 (10.7%) | +€13,820 (9.8%) | – | – | – | – | +€12,595 (8.3%) | +€9,046 (12.1%) | +€13,471 (11.2%) |
| | A + PL20 | 0 | R3 | €5,478 | −€2,718 | 8.7% | +€536 | +€308 | −€555 | +€965 | +€1,026 | +€15,273 (12.2%) | +€14,577 (12.7%) | – | – | – | – | +€18,249 (10.7%) | +€13,559 (13%) | +€13,129 (12.1%) |
| | A + PL30 | 3 (+€701) | R3 | €4,721 | −€910 | 4.6% | +€551 | +€308 | −€555 | +€965 | +€1,026 | +€17,550 (11.5%) | +€15,800 (12.7%) | – | – | – | – | +€16,563 (11.2%) | +€11,772 (13%) | +€18,285 (11.5%) |
| | A + PL30 + MACD | 4 (+€615) | R3 | €3,990 | −€256 | 2.8% | −€561 | +€308 | −€555 | +€965 | +€567 | +€15,478 (12.5%) | +€16,142 (13.6%) | – | – | – | – | +€18,318 (11.4%) | +€10,924 (14%) | +€11,880 (13.5%) |
| | A + DH30 | 3 (+€799) | R3 | €8,568 | −€1,819 | 7.7% | +€1,170 | +€464 | −€976 | +€965 | +€1,184 | +€20,446 (13.4%) | +€16,358 (14.2%) | – | – | – | – | +€17,395 (10.1%) | +€14,852 (14.6%) | +€20,828 (13.4%) |
| | A + NR10 | 3 (+€765) | R3 | €8,561 | +€250 | 4.1% | +€488 | +€116 | +€74 | +€160 | +€193 | +€17,943 (5.2%) | +€12,528 (3.6%) | – | – | – | – | +€9,843 (8.5%) | +€10,445 (5.5%) | +€14,564 (5.3%) |
| | A + ST | 4 (+€971) | – | €0 | +€971 | 2.5% | +€1,087 | +€464 | −€976 | +€883 | +€693 | +€11,650 (14.8%) | +€16,680 (11.9%) | – | – | – | – | – | – | – |
| | A + HL | 1 (+€420) | – | €0 | +€420 | 2.5% | +€662 | +€464 | +€726 | +€801 | +€496 | +€14,266 (14.7%) | +€16,141 (12.2%) | – | – | – | – | – | – | – |
| | A + RM50 | 5 (+€1,100) | – | €0 | +€1,100 | 2.5% | +€1,127 | +€464 | −€976 | +€963 | +€594 | +€25,990 (12.8%) | +€19,478 (12.5%) | – | – | – | – | – | – | – |
| | A + RM33 | 2 (+€717) | R2 | €4,275 | +€27 | 2.6% | +€1,127 | +€428 | −€976 | +€963 | +€594 | +€22,001 (12.9%) | +€24,278 (11.7%) | – | – | – | – | – | – | – |
| | A + HH | 0 | R3 | €8,400 | −€3,900 | 13.9% | +€1,087 | −€55 | −€1,050 | +€965 | +€1,184 | +€10,743 (14.7%) | +€14,458 (13%) | – | – | – | – | – | – | – |
| | A + SA30 | 5 (−€1,695) | R1 | €1,532 | −€1,682 | 6.6% | +€922 | +€464 | −€976 | +€965 | +€466 | +€16,959 (12.9%) | +€18,706 (13%) | – | – | – | – | – | – | – |
| | A + SA40 | 3 (+€799) | R3 | €8,568 | −€1,819 | 7.7% | +€1,170 | +€464 | −€976 | +€965 | +€1,184 | +€22,369 (13.4%) | +€16,893 (14.2%) | – | – | – | – | – | – | – |
| | A + SA50 | 3 (+€799) | R3 | €8,568 | −€1,819 | 7.7% | +€1,170 | +€464 | −€976 | +€965 | +€1,184 | +€22,369 (13.4%) | +€15,385 (14.2%) | – | – | – | – | – | – | – |
| | A + SL10 | 6 (−€948) | R1 | €1,562 | −€934 | 5.2% | +€1,170 | +€464 | −€1,017 | +€965 | +€1,184 | +€20,861 (13.4%) | +€15,417 (14.2%) | – | – | – | – | – | – | – |
| | A + SL20 | 5 (−€1,767) | R1 | €1,529 | −€1,754 | 6.7% | +€1,170 | +€464 | −€976 | +€965 | +€1,184 | +€22,369 (13.4%) | +€17,833 (14.2%) | – | – | – | – | – | – | – |
| | A + 2R | 3 (+€799) | R2 | €4,284 | −€976 | 4.9% | +€1,002 | +€464 | −€586 | +€965 | +€1,184 | +€17,891 (13.4%) | +€17,312 (14.2%) | – | – | – | – | – | – | – |
| | A + 1R | 0 | R1 | €1,600 | −€1,020 | 2.7% | −€641 | −€55 | +€155 | +€965 | +€567 | +€10,534 (10%) | +€12,878 (10.6%) | – | – | – | – | – | – | – |
| | A + T20 | 0 | R3 | €8,400 | −€3,917 | 13.9% | +€929 | +€323 | −€1,119 | +€965 | +€1,087 | +€9,178 (18.3%) | +€11,836 (15.3%) | – | – | – | – | – | – | – |
| | A + T30 | 0 | R3 | €8,400 | −€3,221 | 9.6% | +€1,416 | −€55 | −€384 | +€965 | +€1,237 | +€15,803 (14.8%) | +€17,807 (11.6%) | – | – | – | – | – | – | – |
| | A + T35 | 0 | R3 | €8,400 | −€2,989 | 9.2% | +€1,416 | −€55 | −€249 | +€965 | +€567 | +€12,151 (14.1%) | +€19,271 (14.5%) | – | – | – | – | – | – | – |
| | A/4 | 3 (+€199) | R3 | €2,110 | −€446 | 1.9% | +€290 | +€116 | −€238 | +€239 | +€293 | +€5,870 (2.6%) | +€4,796 (3.9%) | – | – | – | – | +€4,554 (2.8%) | +€4,243 (3.1%) | +€6,179 (2.5%) |
| | B | 3 (+€1,875) | R3 | €17,588 | −€1,083 | 10.3% | +€2,682 | +€1,027 | −€2,161 | +€1,777 | +€2,511 | +€14,556 (17.1%) | +€22,189 (14.1%) | – | – | – | – | +€14,857 (13.6%) | +€14,753 (12.9%) | +€15,238 (17.1%) |
| | B + MA20 | 2 (+€1,355) | R2 | €8,685 | −€1,400 | 8.4% | −€732 | −€14 | −€1,299 | +€1,777 | +€1,085 | +€19,463 (13%) | +€21,246 (14%) | – | – | – | – | +€15,414 (13.6%) | +€15,803 (13.6%) | +€15,007 (16.7%) |
| | B + MA30 | 2 (+€1,355) | R2 | €8,685 | −€1,299 | 8.2% | −€938 | −€14 | −€1,326 | +€1,777 | +€1,085 | +€19,463 (13%) | +€21,246 (14%) | – | – | – | – | +€15,414 (13.6%) | +€15,803 (13.6%) | +€15,007 (16.7%) |
| | B + MA50 | 2 (+€1,440) | R3 | €17,405 | −€1,578 | 10.8% | −€1,070 | −€14 | −€1,365 | +€1,777 | +€1,085 | +€17,990 (12%) | +€19,350 (14.1%) | – | – | – | – | +€15,414 (13.6%) | +€15,759 (13.6%) | +€17,628 (15.1%) |
| | B + MACD | 2 (+€1,364) | R3 | €17,373 | −€1,407 | 10.3% | −€573 | +€1,027 | −€2,161 | +€1,777 | +€1,085 | +€21,620 (13%) | +€21,930 (14%) | – | – | – | – | +€16,048 (13.6%) | +€10,924 (13.7%) | +€15,007 (16.7%) |
| | B + OB | 0 | R3 | €16,800 | −€7,799 | 26.9% | −€1,605 | −€14 | −€2,311 | +€1,777 | +€2,511 | +€25,880 (13.8%) | +€22,510 (14.1%) | – | – | – | – | +€14,030 (13.6%) | +€15,927 (13.6%) | +€17,620 (13.8%) |
| | B + OBT | 0 | R3 | €16,800 | −€9,071 | 25.7% | −€1,913 | −€14 | −€2,949 | +€1,777 | +€2,511 | +€25,880 (13.8%) | +€22,510 (14.1%) | – | – | – | – | +€14,030 (13.6%) | +€15,927 (13.6%) | +€17,620 (13.8%) |
| | B + M100 | 3 (+€1,706) | R3 | €17,516 | −€1,241 | 10.3% | +€1,286 | +€851 | +€616 | +€517 | +€960 | +€18,594 (15.5%) | +€15,239 (12.3%) | – | – | – | – | +€31,467 (12%) | +€15,813 (14.8%) | +€9,322 (16.6%) |
| | B + M100 + MACD | 2 (+€1,355) | R3 | €17,369 | −€1,415 | 10.3% | +€939 | −€242 | +€616 | +€517 | +€960 | +€11,372 (17.9%) | +€15,239 (12.3%) | – | – | – | – | +€29,495 (12%) | +€15,813 (14.8%) | +€11,546 (16.3%) |
| | B + PL20 | 0 | R3 | €10,956 | −€5,436 | 17.2% | +€1,102 | +€715 | −€1,303 | +€1,777 | +€2,016 | +€14,939 (13.9%) | +€25,860 (15.3%) | – | – | – | – | +€17,260 (14.3%) | +€14,743 (12.5%) | +€18,823 (14.6%) |
| | B + PL30 | 2 (+€1,282) | R3 | €8,707 | −€1,828 | 9.1% | +€1,131 | +€715 | −€1,303 | +€1,777 | +€2,016 | +€15,690 (12.7%) | +€19,951 (15.3%) | – | – | – | – | +€13,506 (14.4%) | +€16,279 (13.9%) | +€14,489 (16.2%) |
| | B + PL30 + MACD | 2 (+€1,012) | R3 | €6,660 | −€442 | 5.0% | −€1,123 | +€715 | −€1,303 | +€1,777 | +€1,085 | +€14,057 (13.4%) | +€23,133 (14%) | – | – | – | – | +€15,477 (13.6%) | +€14,532 (13.6%) | +€14,919 (12%) |
| | B + DH30 | 3 (+€1,875) | R3 | €17,588 | −€1,083 | 10.3% | +€2,682 | +€1,027 | −€2,161 | +€1,777 | +€2,511 | +€16,621 (15.9%) | +€19,876 (14.1%) | – | – | – | – | +€14,857 (13.6%) | +€14,127 (13.2%) | +€14,543 (17.1%) |
| | B + NR10 | 4 (+€1,886) | R3 | €17,592 | +€827 | 8.1% | +€1,191 | +€193 | +€421 | +€514 | +€514 | +€9,148 (18.8%) | +€31,119 (13.5%) | – | – | – | – | +€10,001 (15%) | +€10,150 (15%) | +€9,148 (18.8%) |
| | B + ST | 3 (+€1,875) | – | €0 | +€1,875 | 5.0% | +€2,410 | +€1,027 | −€2,161 | +€1,777 | +€1,440 | +€21,037 (10.8%) | +€24,436 (14.8%) | – | – | – | – | – | – | – |
| | B + HL | 1 (+€840) | – | €0 | +€840 | 5.0% | +€1,426 | +€1,027 | +€1,373 | +€1,777 | +€910 | +€26,988 (14.4%) | +€31,881 (12.4%) | – | – | – | – | – | – | – |
| | B + RM50 | 2 (+€1,440) | R2 | €8,702 | +€35 | 5.2% | +€2,682 | +€1,112 | −€2,161 | +€1,340 | +€1,357 | +€21,556 (13.1%) | +€24,117 (11.1%) | – | – | – | – | – | – | – |
| | B + RM33 | 2 (+€1,440) | R2 | €8,702 | +€35 | 5.2% | +€2,682 | +€1,112 | −€2,161 | +€1,340 | +€1,357 | +€20,062 (12.8%) | +€24,815 (11.1%) | – | – | – | – | – | – | – |
| | B + HH | 0 | R3 | €16,800 | −€7,799 | 26.9% | +€2,410 | −€14 | −€2,311 | +€1,777 | +€2,511 | +€17,436 (14.8%) | +€22,843 (14.1%) | – | – | – | – | – | – | – |
| | C | 3 (+€398) | R4 | €9,696 | −€1,415 | 6.2% | +€582 | +€232 | −€350 | +€480 | +€588 | +€16,701 (13.2%) | +€18,355 (11%) | – | – | – | – | +€10,701 (11.6%) | +€12,659 (13.1%) | +€12,862 (12.1%) |
| | C + MA20 | 4 (+€426) | R2 | €2,122 | −€249 | 2.0% | −€183 | −€27 | −€271 | +€480 | +€283 | +€13,991 (11.5%) | +€11,572 (11.2%) | – | – | – | – | +€8,991 (10.8%) | +€10,961 (11.7%) | +€7,308 (12.4%) |
| | C + MA30 | 4 (+€426) | R2 | €2,122 | −€224 | 1.9% | −€235 | −€27 | −€277 | +€480 | +€283 | +€11,968 (11.4%) | +€12,032 (11.2%) | – | – | – | – | +€9,070 (10.8%) | +€11,435 (11.7%) | +€10,411 (11.4%) |
| | C + MA50 | 4 (+€447) | R3 | €4,247 | −€289 | 2.6% | −€267 | −€27 | −€287 | +€480 | +€283 | +€10,803 (11.5%) | +€11,936 (11.2%) | – | – | – | – | +€8,728 (10.8%) | +€10,198 (10.9%) | +€11,371 (11.4%) |
| | C + MACD | 4 (+€428) | R3 | €4,245 | −€248 | 2.5% | −€143 | +€232 | −€480 | +€480 | +€283 | +€16,127 (12.2%) | +€14,127 (11.9%) | – | – | – | – | +€10,028 (11.6%) | +€11,387 (13%) | +€9,602 (13.3%) |
| | C + OB | 0 | R4 | €9,600 | −€2,826 | 10.2% | +€570 | −€27 | −€505 | +€480 | +€588 | +€13,448 (11.9%) | +€17,170 (10.3%) | – | – | – | – | +€10,593 (10.9%) | +€12,798 (10.5%) | +€13,798 (11.6%) |
| | C + OBT | 3 (+€281) | R2 | €2,115 | −€346 | 7.5% | +€237 | −€27 | −€1,316 | +€480 | +€588 | +€16,703 (14.7%) | +€9,503 (16.1%) | – | – | – | – | +€8,824 (11.3%) | +€9,086 (10.6%) | +€16,040 (14.6%) |
| | C + M100 | 4 (+€439) | R3 | €4,246 | +€183 | 2.1% | +€277 | +€86 | +€186 | +€170 | +€218 | +€19,526 (9.8%) | +€11,024 (8.4%) | – | – | – | – | +€8,681 (7.8%) | +€7,502 (11%) | +€11,053 (11.4%) |
| | C + M100 + MACD | 5 (+€466) | R3 | €4,249 | +€210 | 2.1% | +€244 | +€86 | +€186 | +€170 | +€218 | +€15,327 (9.9%) | +€10,125 (7.3%) | – | – | – | – | +€8,455 (6.9%) | +€7,603 (10.2%) | +€8,474 (11.7%) |
| | C + PL20 | 0 | R4 | €4,591 | −€1,776 | 5.7% | +€314 | +€154 | −€227 | +€480 | +€510 | +€13,206 (13%) | +€17,629 (9.8%) | – | – | – | – | +€11,839 (11.2%) | +€11,585 (13.1%) | +€11,399 (12.8%) |
| | C + PL30 | 3 (+€350) | R4 | €3,923 | −€599 | 3.0% | +€314 | +€154 | −€227 | +€480 | +€510 | +€16,742 (12.3%) | +€15,359 (10%) | – | – | – | – | +€11,230 (11.3%) | +€11,985 (13.1%) | +€14,275 (12.2%) |
| | C + PL30 + MACD | 4 (+€307) | R3 | €1,980 | −€126 | 1.4% | −€281 | +€154 | −€272 | +€480 | +€283 | +€13,485 (11.9%) | +€11,696 (11.1%) | – | – | – | – | +€9,367 (11.3%) | +€10,367 (12.6%) | +€9,204 (12.8%) |
| | C + DH30 | 3 (+€398) | R4 | €9,696 | −€1,415 | 6.2% | +€582 | +€232 | −€350 | +€480 | +€588 | +€18,641 (13.2%) | +€16,917 (11%) | – | – | – | – | +€10,616 (11.6%) | +€12,773 (13.1%) | +€12,490 (12.1%) |
| | C + NR10 | 3 (+€382) | R3 | €4,240 | +€126 | 2.1% | +€244 | +€58 | +€37 | +€80 | +€96 | +€7,954 (4.9%) | +€5,501 (1.8%) | – | – | – | – | +€3,905 (3.8%) | +€2,759 (6.9%) | +€6,101 (5.4%) |
| | C + ST | 4 (+€484) | – | €0 | +€484 | 1.3% | +€541 | +€232 | −€350 | +€439 | +€345 | +€20,980 (12.3%) | +€17,212 (10%) | – | – | – | – | – | – | – |
| | C + HL | 1 (+€210) | – | €0 | +€210 | 1.3% | +€331 | +€232 | +€361 | +€399 | +€247 | +€16,591 (12.6%) | +€16,841 (8.8%) | – | – | – | – | – | – | – |
| | C + RM50 | 5 (+€547) | – | €0 | +€547 | 1.3% | +€561 | +€232 | −€350 | +€479 | +€296 | +€14,839 (13%) | +€19,387 (10.8%) | – | – | – | – | – | – | – |
| | C + RM33 | 2 (+€358) | R2 | €2,119 | +€16 | 1.3% | +€561 | +€214 | −€350 | +€479 | +€296 | +€18,971 (13.5%) | +€17,342 (10.8%) | – | – | – | – | – | – | – |
| | C + HH | 0 | R4 | €9,600 | −€2,973 | 10.5% | +€541 | −€27 | −€505 | +€480 | +€588 | +€10,642 (13.8%) | +€17,358 (10.6%) | – | – | – | – | – | – | – |
| | C/4 | 3 (+€99) | R4 | €2,406 | −€351 | 1.6% | +€72 | +€58 | −€86 | +€119 | +€146 | +€5,455 (3.4%) | +€6,065 (2.9%) | – | – | – | – | +€2,513 (2.7%) | +€3,119 (3.3%) | +€4,100 (3%) |
| 2025-12-03 | Ref | 1 (+€24) | R3 | €1,600 | −€244 | 1.0% | +€83 | +€46 | +€35 | +€68 | +€44 | +€2,221 (6.3%) | +€1,567 (4%) | +€2,142 (6.3%) | +€1,500 (4%) | +€620 (2.9%) | +€1,704 (4%) | +€1,662 (4%) | +€1,632 (4.6%) | +€2,105 (5.4%) |
| | Ref + MA20 | 1 (+€24) | R2 | €800 | −€206 | 0.7% | +€32 | +€61 | −€239 | +€68 | +€44 | +€856 (5.3%) | +€502 (3.9%) | +€882 (5.3%) | +€549 (4.8%) | +€261 (3.6%) | +€1,115 (4%) | +€1,074 (4%) | +€1,004 (4.4%) | +€836 (4.8%) |
| | Ref + MA30 | 1 (+€24) | R2 | €800 | −€197 | 0.7% | +€32 | +€63 | −€239 | +€68 | +€44 | +€878 (5.2%) | +€523 (3.8%) | +€904 (5.1%) | +€601 (4.6%) | +€328 (3.2%) | +€1,187 (4%) | +€1,146 (4%) | +€1,089 (4.4%) | +€620 (5.1%) |
| | Ref + MA50 | 1 (+€24) | R3 | €1,600 | −€260 | 1.0% | +€32 | +€46 | −€239 | +€68 | +€44 | +€617 (5.3%) | +€402 (4%) | +€643 (5.3%) | +€562 (4.6%) | +€329 (3.1%) | +€1,151 (4%) | +€1,110 (4%) | +€1,118 (4.4%) | +€796 (4.8%) |
| | Ref + MACD | 1 (+€24) | R3 | €1,600 | −€225 | 0.9% | +€32 | +€80 | +€35 | +€68 | +€44 | +€1,377 (5.7%) | +€864 (3.7%) | +€1,344 (5.6%) | +€1,028 (4.2%) | +€253 (3.8%) | +€1,214 (4%) | +€1,172 (4%) | +€964 (4.6%) | +€1,335 (5%) |
| | Ref + OB | 1 (+€24) | R2 | €800 | −€189 | 0.7% | +€83 | −€18 | −€278 | +€68 | +€44 | +€1,937 (5%) | +€1,342 (3.8%) | +€1,935 (5.1%) | +€1,251 (3.9%) | +€738 (2.8%) | +€1,327 (4%) | +€1,285 (4%) | +€1,385 (4.4%) | +€1,569 (4.8%) |
| | Ref + OBT | 1 (+€24) | R2 | €800 | −€189 | 0.7% | +€83 | −€18 | −€537 | +€68 | +€44 | −€537 (10.1%) | −€62 (6.9%) | −€480 (10.1%) | −€491 (7.7%) | −€971 (6.8%) | −€421 (7.2%) | −€479 (7.2%) | −€241 (7.2%) | −€976 (10.3%) |
| | Ref + M100 | 1 (+€24) | R3 | €1,600 | −€244 | 1.0% | €0 | −€13 | +€35 | +€24 | +€65 | +€1,492 (4.3%) | +€1,158 (2.6%) | +€1,548 (4.3%) | +€727 (1.8%) | +€65 (0.5%) | +€928 (2.2%) | +€869 (2.2%) | +€811 (2.7%) | +€1,150 (3.8%) |
| | Ref + M100 + MACD | 1 (+€24) | R3 | €1,600 | −€225 | 0.9% | €0 | −€13 | +€35 | +€24 | +€65 | +€941 (3.9%) | +€602 (2.3%) | +€998 (3.9%) | +€720 (1.8%) | −€13 (1%) | +€845 (2.1%) | +€787 (2%) | +€751 (2.2%) | +€865 (3.5%) |
| | Ref + PL20 | 1 (+€24) | R3 | €1,042 | −€198 | 0.7% | +€67 | +€27 | −€197 | +€68 | +€44 | +€1,381 (5.3%) | +€1,032 (3.4%) | +€1,367 (5.4%) | +€1,151 (4%) | +€650 (2.6%) | +€1,609 (4%) | +€1,567 (4%) | +€1,516 (4.5%) | +€1,505 (5%) |
| | Ref + PL30 | 1 (+€24) | R3 | €1,042 | −€198 | 0.7% | +€67 | +€27 | −€197 | +€68 | +€44 | +€1,375 (5.3%) | +€1,029 (3.4%) | +€1,360 (5.4%) | +€1,147 (4%) | +€655 (2.6%) | +€1,605 (4%) | +€1,563 (4%) | +€1,513 (4.5%) | +€1,448 (5%) |
| | Ref + PL30 + MACD | 1 (+€24) | R3 | €1,042 | −€188 | 0.7% | +€32 | +€50 | −€195 | +€68 | +€44 | +€930 (5.3%) | +€637 (3.7%) | +€952 (5.4%) | +€798 (4.2%) | +€338 (3.3%) | +€1,249 (4%) | +€1,208 (4%) | +€1,046 (4.5%) | +€995 (5%) |
| | Ref + DH30 | 1 (+€24) | R3 | €1,600 | −€244 | 1.0% | +€83 | +€46 | +€35 | +€68 | +€44 | +€2,040 (5.9%) | +€1,553 (3.8%) | +€1,961 (6%) | +€1,500 (4%) | +€620 (2.9%) | +€1,704 (4%) | +€1,662 (4%) | +€1,640 (4.6%) | +€2,195 (5.1%) |
| | Ref + NR10 | 1 (+€24) | R3 | €1,600 | −€71 | 0.8% | +€55 | +€11 | +€35 | +€48 | +€48 | +€1,618 (4.3%) | +€677 (2.9%) | +€1,788 (3.9%) | +€795 (2.8%) | +€402 (1.8%) | +€1,202 (2.8%) | +€1,095 (3.1%) | +€900 (3.7%) | +€1,218 (4%) |
| | Ref + ST | 1 (+€40) | – | €0 | +€40 | 0.2% | +€51 | +€45 | −€13 | +€68 | +€44 | +€2,259 (5.2%) | +€1,554 (3.6%) | – | – | – | – | – | – | – |
| | Ref + HL | 0 | – | €0 | €0 | 0.0% | +€48 | +€22 | €0 | +€68 | −€5 | +€1,699 (3.5%) | +€1,340 (2.4%) | – | – | – | – | – | – | – |
| | Ref + RM50 | 0 | R2 | €800 | −€128 | 0.5% | +€83 | +€46 | +€35 | +€28 | +€36 | +€1,990 (5.8%) | +€1,384 (3.8%) | – | – | – | – | – | – | – |
| | Ref + RM33 | 0 | R2 | €800 | −€128 | 0.5% | +€83 | +€46 | +€11 | +€28 | +€36 | +€1,840 (6.1%) | +€1,283 (3.9%) | – | – | – | – | – | – | – |
| | Ref + HH | 1 (+€24) | R2 | €800 | −€202 | 0.7% | +€83 | −€18 | −€278 | +€68 | +€44 | +€1,741 (5.4%) | +€1,155 (4.3%) | – | – | – | – | – | – | – |
| | Ref + SA30 | 4 (−€2) | R1 | €300 | +€1 | 0.3% | +€83 | +€46 | +€35 | +€68 | +€44 | +€1,935 (5.3%) | +€1,016 (3.6%) | – | – | – | – | – | – | – |
| | Ref + SA40 | 1 (+€24) | R3 | €1,600 | −€244 | 1.0% | +€83 | +€46 | +€35 | +€68 | +€44 | +€2,089 (6%) | +€1,527 (3.7%) | – | – | – | – | – | – | – |
| | Ref + SA50 | 1 (+€24) | R3 | €1,600 | −€244 | 1.0% | +€83 | +€46 | +€35 | +€68 | +€44 | +€2,221 (6.3%) | +€1,567 (4%) | – | – | – | – | – | – | – |
| | Ref + SL10 | 1 (+€24) | R3 | €1,600 | −€244 | 1.0% | +€83 | +€46 | +€35 | +€68 | +€44 | +€2,221 (6.3%) | +€1,567 (4%) | – | – | – | – | – | – | – |
| | Ref + SL20 | 1 (+€24) | R3 | €1,600 | −€244 | 1.0% | +€83 | +€46 | +€35 | +€68 | +€44 | +€2,221 (6.3%) | +€1,567 (4%) | – | – | – | – | – | – | – |
| | Ref + 3R | 1 (+€24) | R3 | €1,600 | −€244 | 1.0% | +€83 | +€46 | +€35 | +€68 | +€44 | +€2,113 (6.2%) | +€1,567 (4%) | – | – | – | – | – | – | – |
| | Ref + 2R | 1 (+€24) | R2 | €800 | −€220 | 0.7% | +€83 | +€46 | +€35 | +€68 | +€44 | +€1,689 (5.4%) | +€1,104 (3.5%) | – | – | – | – | – | – | – |
| | Ref + 1R | 1 (+€24) | R1 | €300 | −€108 | 0.4% | +€32 | −€18 | −€124 | +€68 | +€44 | +€1,092 (4.9%) | +€819 (3.1%) | – | – | – | – | – | – | – |
| | Ref + T20 | 1 (+€24) | R4 | €2,900 | −€205 | 1.4% | +€58 | +€20 | −€105 | +€68 | +€67 | +€2,386 (8%) | +€1,800 (4.4%) | – | – | – | – | – | – | – |
| | Ref + T30 | 1 (+€24) | R3 | €1,600 | −€108 | 0.8% | +€32 | −€18 | −€203 | +€68 | +€44 | +€1,121 (5.3%) | +€760 (3.5%) | – | – | – | – | – | – | – |
| | Ref + T35 | 1 (+€24) | R2 | €800 | −€175 | 0.6% | +€32 | −€18 | −€169 | +€68 | +€44 | +€1,452 (5%) | +€1,058 (3.1%) | – | – | – | – | – | – | – |
| | A | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% | +€537 | +€187 | +€372 | +€396 | +€275 | −€4,093 (15.1%) | −€1,931 (12.1%) | −€1,567 (11%) | −€268 (11.3%) | −€2,719 (16.3%) | −€1,264 (12.4%) | −€1,190 (12.8%) | −€1,941 (12.3%) | −€2,716 (13%) |
| | A + MA20 | 2 (+€160) | R2 | €4,217 | −€804 | 3.1% | +€269 | +€267 | −€1,081 | +€396 | +€275 | −€3,922 (17.3%) | −€2,186 (11.6%) | −€3,502 (14.2%) | −€3,451 (14.7%) | −€2,434 (13.8%) | −€2,235 (13.6%) | −€2,163 (13.4%) | −€2,997 (13.8%) | −€3,795 (16.7%) |
| | A + MA30 | 2 (+€160) | R2 | €4,217 | −€804 | 3.1% | +€269 | +€280 | −€1,081 | +€396 | +€275 | −€3,816 (17.1%) | −€2,301 (11.7%) | −€3,627 (14.8%) | −€3,592 (14.7%) | −€2,147 (14.1%) | −€2,113 (13.1%) | −€2,041 (12.9%) | −€1,828 (10.9%) | −€3,270 (15.8%) |
| | A + MA50 | 2 (+€160) | R2 | €4,217 | −€804 | 3.1% | +€269 | +€187 | −€1,081 | +€396 | +€275 | −€3,165 (14.7%) | −€2,029 (11.4%) | −€2,489 (12.2%) | −€3,673 (14.6%) | −€1,811 (14%) | −€2,342 (13%) | −€2,271 (12.8%) | −€1,475 (10.9%) | −€2,869 (14.1%) |
| | A + MACD | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% | +€269 | +€364 | +€372 | +€396 | +€275 | −€2,060 (11.6%) | −€2,094 (12.1%) | −€1,547 (11%) | −€2,230 (11.1%) | −€1,597 (12%) | −€1,067 (11.2%) | −€989 (9.9%) | −€2,294 (12%) | −€3,146 (14.4%) |
| | A + OB | 2 (+€160) | R2 | €4,217 | −€795 | 3.1% | +€537 | −€143 | +€372 | +€396 | +€275 | −€1,049 (10.9%) | −€1,734 (12.8%) | −€539 (11.1%) | −€1,931 (11.6%) | −€2,074 (14.6%) | −€1,205 (10.9%) | −€1,128 (10.4%) | −€1,426 (11.3%) | −€351 (10.9%) |
| | A + OBT | 2 (+€160) | R2 | €4,217 | −€795 | 3.1% | +€537 | −€143 | +€372 | +€396 | +€275 | −€2,100 (11.9%) | −€797 (11.4%) | −€1,375 (11.1%) | −€1,931 (11.6%) | −€2,074 (14.6%) | −€2,346 (13.9%) | −€2,275 (13.7%) | −€1,426 (11.3%) | −€1,118 (11.1%) |
| | A + M100 | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% | +€116 | −€69 | +€292 | +€261 | +€270 | +€1,277 (10.6%) | +€4,229 (10%) | +€1,568 (14.2%) | +€3,494 (7.6%) | +€519 (1.6%) | +€3,578 (8.8%) | +€3,387 (8.1%) | +€294 (8.6%) | +€3,068 (9.3%) |
| | A + M100 + MACD | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% | +€116 | −€69 | +€292 | +€261 | +€270 | +€1,563 (11.9%) | +€3,206 (8.1%) | +€2,861 (11.4%) | +€2,870 (8.2%) | −€33 (3%) | +€3,868 (6.8%) | +€3,675 (6.8%) | +€294 (8.6%) | +€3,554 (9.3%) |
| | A + PL20 | 2 (+€160) | R3 | €5,500 | −€461 | 2.6% | +€457 | +€88 | +€282 | +€396 | +€275 | −€751 (11.4%) | −€382 (11.6%) | −€422 (11.7%) | −€1,773 (12.2%) | −€2,600 (16.1%) | −€882 (11.3%) | −€798 (11.9%) | −€2,580 (12.8%) | −€3,333 (17.3%) |
| | A + PL30 | 2 (+€160) | R3 | €5,500 | −€461 | 2.6% | +€457 | +€88 | +€308 | +€396 | +€275 | −€628 (11.4%) | −€382 (11.6%) | −€422 (11.7%) | −€1,773 (12.2%) | −€2,600 (16.1%) | −€882 (11.3%) | −€798 (11.9%) | −€2,939 (14.6%) | −€2,256 (14.2%) |
| | A + PL30 + MACD | 2 (+€160) | R3 | €5,500 | −€461 | 2.6% | +€269 | +€212 | +€308 | +€396 | +€275 | −€3,212 (15.7%) | −€2,042 (12.2%) | −€2,828 (13.1%) | −€3,073 (14.5%) | −€2,036 (14.7%) | −€1,938 (12.4%) | −€1,865 (12.2%) | −€3,769 (16.2%) | −€1,885 (12.8%) |
| | A + DH30 | 2 (+€160) | R3 | €6,325 | −€576 | 3.2% | +€537 | +€187 | +€372 | +€396 | +€275 | −€1,405 (11.9%) | −€2,615 (12.2%) | −€1,795 (11.4%) | −€268 (11.3%) | −€2,890 (15.8%) | −€1,264 (12.4%) | −€1,190 (12.8%) | −€2,267 (12.3%) | −€2,731 (14.1%) |
| | A + NR10 | 1 (+€80) | R3 | €8,417 | −€427 | 4.1% | +€160 | +€48 | −€801 | +€160 | +€80 | −€800 (12.4%) | −€148 (11.6%) | +€36 (11%) | −€1,562 (12%) | −€190 (8.3%) | +€2,952 (9.8%) | +€2,632 (10%) | +€2,530 (10.2%) | +€60 (10%) |
| | A + ST | 2 (+€250) | – | €0 | +€250 | 0.9% | +€251 | +€184 | −€579 | +€315 | +€275 | −€2,615 (15.5%) | +€631 (11.1%) | – | – | – | – | – | – | – |
| | A + HL | 0 | – | €0 | €0 | 0.0% | +€240 | +€106 | €0 | +€315 | +€80 | +€806 (15.1%) | +€4,152 (8.5%) | – | – | – | – | – | – | – |
| | A + RM50 | 3 (+€377) | – | €0 | +€377 | 1.0% | +€537 | +€187 | +€372 | +€394 | +€177 | −€743 (10.4%) | −€1,417 (12.1%) | – | – | – | – | – | – | – |
| | A + RM33 | 0 | R2 | €4,200 | −€678 | 2.6% | +€537 | +€187 | +€386 | +€394 | +€177 | −€27 (9.8%) | −€699 (11.1%) | – | – | – | – | – | – | – |
| | A + HH | 2 (+€160) | R2 | €4,217 | −€795 | 3.1% | +€331 | −€143 | +€211 | +€396 | +€275 | −€1,495 (10.1%) | −€2,375 (13.8%) | – | – | – | – | – | – | – |
| | A + SA30 | 4 (−€1,043) | R1 | €1,558 | −€1,030 | 3.4% | +€537 | +€187 | +€372 | +€396 | +€275 | −€3,748 (14.9%) | −€1,164 (12.1%) | – | – | – | – | – | – | – |
| | A + SA40 | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% | +€537 | +€187 | +€372 | +€396 | +€275 | −€3,798 (14.7%) | −€2,153 (12.1%) | – | – | – | – | – | – | – |
| | A + SA50 | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% | +€537 | +€187 | +€372 | +€396 | +€275 | −€4,056 (15.6%) | −€1,931 (12.1%) | – | – | – | – | – | – | – |
| | A + SL10 | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% | +€537 | +€187 | +€372 | +€396 | +€275 | −€5,282 (19.2%) | −€3,075 (13.9%) | – | – | – | – | – | – | – |
| | A + SL20 | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% | +€537 | +€187 | +€372 | +€396 | +€275 | −€5,504 (21.4%) | −€3,261 (14.5%) | – | – | – | – | – | – | – |
| | A + 2R | 2 (+€160) | R2 | €4,217 | −€804 | 3.2% | +€537 | +€187 | +€372 | +€396 | +€275 | −€1,165 (11.9%) | −€1,456 (12.1%) | – | – | – | – | – | – | – |
| | A + 1R | 2 (+€160) | R1 | €1,606 | −€406 | 1.6% | +€269 | −€143 | −€549 | +€396 | +€275 | −€1,710 (10.5%) | −€997 (10.7%) | – | – | – | – | – | – | – |
| | A + T20 | 2 (+€160) | R3 | €8,434 | −€786 | 4.0% | +€406 | +€55 | +€372 | +€396 | +€436 | −€1,997 (12.6%) | −€2,930 (13.3%) | – | – | – | – | – | – | – |
| | A + T30 | 2 (+€160) | R2 | €4,217 | −€601 | 2.6% | +€269 | −€143 | −€892 | +€396 | +€275 | −€1,492 (11.4%) | −€693 (11.2%) | – | – | – | – | – | – | – |
| | A + T35 | 2 (+€160) | R2 | €4,217 | −€416 | 2.2% | +€269 | −€143 | −€718 | +€396 | +€275 | −€2,072 (12.5%) | −€1,387 (10.9%) | – | – | – | – | – | – | – |
| | A/4 | 2 (+€40) | R3 | €2,102 | −€87 | 1.0% | +€134 | +€47 | +€93 | +€99 | +€69 | −€726 (4.3%) | −€137 (3.3%) | −€529 (4.2%) | +€69 (3.4%) | −€241 (3.3%) | +€164 (3%) | +€472 (2.9%) | −€325 (2.9%) | −€491 (3.5%) |
| | B | 1 (+€256) | R3 | €16,908 | −€2,588 | 10.3% | +€874 | +€470 | +€358 | +€724 | +€468 | +€53 (13.7%) | −€4,302 (18.3%) | −€1,104 (13.7%) | −€4,923 (19.1%) | −€3,403 (17.8%) | −€693 (13.1%) | −€4,414 (20.2%) | −€2,390 (15.3%) | −€2,607 (15.3%) |
| | B + MA20 | 1 (+€256) | R2 | €8,454 | −€2,187 | 7.5% | +€335 | +€632 | −€2,519 | +€724 | +€468 | −€2,607 (15.3%) | −€3,517 (17%) | −€1,551 (15%) | −€3,891 (16%) | −€4,406 (19.2%) | −€693 (13.1%) | −€4,414 (20.2%) | −€2,390 (15.3%) | −€2,607 (15.3%) |
| | B + MA30 | 1 (+€256) | R2 | €8,454 | −€2,088 | 7.3% | +€335 | +€657 | −€2,519 | +€724 | +€468 | −€2,607 (15.3%) | −€5,256 (21.6%) | −€1,551 (15%) | −€2,780 (14.7%) | −€4,132 (18.5%) | −€693 (13.1%) | −€4,414 (20.2%) | −€2,390 (15.3%) | −€2,607 (15.3%) |
| | B + MA50 | 1 (+€256) | R3 | €16,908 | −€2,755 | 10.6% | +€335 | +€470 | −€2,519 | +€724 | +€468 | −€2,607 (15.3%) | −€5,256 (21.6%) | −€1,551 (15%) | −€2,723 (14.9%) | −€3,170 (17.8%) | −€693 (13.1%) | −€4,414 (20.2%) | −€2,390 (15.3%) | −€2,607 (15.3%) |
| | B + MACD | 1 (+€256) | R3 | €16,908 | −€2,382 | 9.8% | +€335 | +€826 | +€358 | +€724 | +€468 | −€617 (13.7%) | −€4,646 (19.5%) | −€1,551 (15%) | −€4,165 (17.6%) | −€4,406 (19.2%) | −€693 (13.1%) | −€4,414 (20.2%) | −€2,390 (15.3%) | −€2,607 (15.3%) |
| | B + OB | 1 (+€256) | R2 | €8,454 | −€2,005 | 7.1% | +€874 | −€192 | −€2,929 | +€724 | +€468 | −€2,390 (15.3%) | −€4,426 (20.6%) | −€693 (13.1%) | −€2,569 (15.5%) | −€3,170 (17.8%) | −€693 (13.1%) | −€4,414 (20.2%) | −€2,390 (15.3%) | −€2,390 (15.3%) |
| | B + OBT | 1 (+€256) | R2 | €8,454 | −€2,005 | 7.1% | +€874 | −€192 | −€4,040 | +€724 | +€468 | −€2,390 (15.3%) | −€4,426 (20.6%) | −€693 (13.1%) | −€2,569 (15.5%) | −€3,170 (17.8%) | −€693 (13.1%) | −€4,414 (20.2%) | −€2,390 (15.3%) | −€2,390 (15.3%) |
| | B + M100 | 1 (+€256) | R3 | €16,908 | −€2,588 | 10.3% | −€1 | −€137 | +€358 | +€259 | +€699 | +€1,780 (11.2%) | +€866 (13.8%) | −€946 (13.8%) | −€3,759 (18%) | +€1,259 (4.8%) | +€3,903 (10.8%) | +€3,404 (10.8%) | +€4,771 (9.2%) | +€2,266 (11.6%) |
| | B + M100 + MACD | 1 (+€256) | R3 | €16,908 | −€2,382 | 9.8% | −€1 | −€137 | +€358 | +€259 | +€699 | +€3,270 (10.2%) | +€2,006 (12.6%) | +€79 (13.9%) | −€2,185 (15.9%) | −€169 (10.6%) | +€3,903 (10.8%) | +€3,404 (10.8%) | +€4,771 (9.2%) | +€1,983 (10.2%) |
| | B + PL20 | 1 (+€256) | R3 | €11,026 | −€2,105 | 7.9% | +€713 | +€271 | −€2,081 | +€724 | +€468 | −€1,918 (15.1%) | −€4,931 (20.6%) | +€694 (11.9%) | −€1,801 (12.6%) | −€4,156 (18.7%) | +€89 (14.1%) | −€4,626 (21.6%) | −€1,078 (15.5%) | −€1,854 (15.3%) |
| | B + PL30 | 1 (+€256) | R3 | €11,026 | −€2,105 | 7.9% | +€713 | +€271 | −€2,081 | +€724 | +€468 | −€1,918 (15.1%) | −€4,123 (18%) | +€694 (11.9%) | −€1,801 (12.6%) | −€3,374 (17%) | +€89 (14.1%) | −€5,072 (23.8%) | −€1,078 (15.5%) | −€1,854 (15.3%) |
| | B + PL30 + MACD | 1 (+€256) | R3 | €11,026 | −€2,001 | 7.7% | +€335 | +€520 | −€2,057 | +€724 | +€468 | −€2,034 (15.8%) | −€4,014 (17.3%) | +€200 (12.5%) | −€2,865 (13.9%) | −€2,849 (17.1%) | −€693 (13.1%) | −€5,280 (22.8%) | −€1,659 (15.3%) | −€2,607 (15.3%) |
| | B + DH30 | 1 (+€256) | R3 | €16,908 | −€2,588 | 10.3% | +€874 | +€470 | +€358 | +€724 | +€468 | +€53 (13.7%) | −€4,264 (18.2%) | −€1,104 (13.7%) | −€4,923 (19.1%) | −€3,403 (17.8%) | −€693 (13.1%) | −€4,414 (20.2%) | −€2,390 (15.3%) | −€2,607 (15.3%) |
| | B + NR10 | 1 (+€256) | R3 | €16,908 | −€762 | 8.1% | +€593 | +€118 | +€358 | +€514 | +€514 | −€4,318 (18.4%) | −€5,067 (19.4%) | +€1,009 (12%) | −€1,146 (13.3%) | −€4,869 (19.1%) | +€4,030 (12%) | −€5,319 (21.3%) | −€4,512 (18.7%) | −€5,343 (20.6%) |
| | B + ST | 1 (+€420) | – | €0 | +€420 | 2.0% | +€535 | +€465 | −€154 | +€724 | +€468 | −€2,236 (13.9%) | −€2,142 (15.7%) | – | – | – | – | – | – | – |
| | B + HL | 0 | – | €0 | €0 | 0.0% | +€514 | +€213 | €0 | +€724 | −€49 | +€3,108 (14.1%) | +€2,294 (14.1%) | – | – | – | – | – | – | – |
| | B + RM50 | 0 | R2 | €8,400 | −€1,356 | 5.2% | +€874 | +€470 | +€358 | +€298 | +€386 | −€1,671 (14%) | −€4,587 (18.9%) | – | – | – | – | – | – | – |
| | B + RM33 | 0 | R2 | €8,400 | −€1,356 | 5.2% | +€874 | +€470 | +€101 | +€298 | +€386 | −€2,970 (15.5%) | −€4,809 (19.7%) | – | – | – | – | – | – | – |
| | B + HH | 1 (+€256) | R2 | €8,454 | −€2,147 | 7.4% | +€874 | −€192 | −€2,929 | +€724 | +€468 | −€802 (10.9%) | −€4,000 (17.6%) | – | – | – | – | – | – | – |
| | C | 2 (+€80) | R3 | €4,208 | −€173 | 2.1% | +€268 | +€93 | +€186 | +€197 | +€138 | +€2,917 (9.2%) | +€3,268 (8.6%) | +€356 (9.7%) | +€540 (11%) | +€808 (8.7%) | +€893 (9.7%) | +€751 (9.6%) | +€376 (10%) | −€773 (10.7%) |
| | C + MA20 | 2 (+€80) | R2 | €2,104 | −€401 | 1.6% | +€135 | +€133 | −€540 | +€197 | +€138 | −€1,132 (12.3%) | +€729 (8.8%) | −€1,482 (12.8%) | −€1,553 (14%) | +€52 (10.1%) | −€150 (10.7%) | −€410 (11%) | −€868 (11.2%) | −€1,607 (12%) |
| | C + MA30 | 2 (+€80) | R2 | €2,104 | −€401 | 1.6% | +€135 | +€140 | −€540 | +€197 | +€138 | −€940 (11%) | +€423 (9.7%) | −€1,662 (11.6%) | −€1,559 (13.9%) | +€274 (9.1%) | +€37 (9.4%) | −€147 (9.5%) | −€913 (11.1%) | −€1,561 (12.7%) |
| | C + MA50 | 2 (+€80) | R2 | €2,104 | −€401 | 1.6% | +€135 | +€93 | −€540 | +€197 | +€138 | −€556 (10.7%) | +€422 (10.2%) | −€1,678 (11.8%) | −€897 (12.7%) | +€47 (9.2%) | −€54 (9.4%) | −€238 (9.4%) | −€939 (10.8%) | −€936 (11.8%) |
| | C + MACD | 2 (+€80) | R3 | €4,208 | −€173 | 2.1% | +€135 | +€182 | +€186 | +€197 | +€138 | −€39 (9.7%) | +€3,257 (8.8%) | −€66 (10.1%) | +€17 (12.6%) | −€217 (11%) | +€103 (10.8%) | +€15 (10.5%) | −€678 (11.1%) | −€1,715 (12.9%) |
| | C + OB | 2 (+€80) | R2 | €2,104 | −€397 | 1.5% | +€268 | −€72 | +€186 | +€197 | +€138 | +€2,183 (8.8%) | +€3,792 (7.8%) | +€593 (9.8%) | +€1,648 (9.7%) | +€1,383 (7.5%) | +€197 (9.3%) | +€235 (8.7%) | +€271 (8.9%) | +€687 (9.2%) |
| | C + OBT | 2 (+€80) | R2 | €2,104 | −€397 | 1.5% | +€268 | −€72 | +€186 | +€197 | +€138 | +€2,977 (8.3%) | +€2,573 (7.8%) | +€1,351 (8.9%) | +€1,660 (9.7%) | +€437 (11.7%) | +€359 (11.7%) | +€239 (11.6%) | −€443 (12.1%) | −€140 (11.4%) |
| | C + M100 | 2 (+€80) | R3 | €4,208 | −€173 | 2.1% | +€58 | −€34 | +€146 | +€130 | +€135 | +€4,677 (8.6%) | +€3,331 (6.1%) | +€4,834 (8.7%) | +€1,684 (3.8%) | +€259 (0.8%) | +€2,199 (5.7%) | +€2,080 (5.7%) | +€2,069 (7.1%) | +€2,185 (9.9%) |
| | C + M100 + MACD | 2 (+€80) | R3 | €4,208 | −€173 | 2.1% | +€58 | −€34 | +€146 | +€130 | +€135 | +€2,970 (8.3%) | +€1,496 (5.1%) | +€2,746 (8.5%) | +€1,367 (4.1%) | −€16 (1.5%) | +€1,897 (5%) | +€1,779 (4.9%) | +€1,823 (5.6%) | +€1,051 (10%) |
| | C + PL20 | 2 (+€80) | R3 | €2,744 | −€230 | 1.3% | +€228 | +€44 | +€141 | +€197 | +€138 | +€2,784 (9.2%) | +€2,367 (8.1%) | +€1,907 (10.1%) | +€328 (10.8%) | +€738 (8.7%) | +€905 (8.6%) | +€662 (8.6%) | +€380 (9.2%) | −€105 (10.7%) |
| | C + PL30 | 2 (+€80) | R3 | €2,744 | −€230 | 1.3% | +€228 | +€44 | +€154 | +€197 | +€138 | +€2,761 (9.2%) | +€2,398 (8.1%) | +€2,209 (10.1%) | +€328 (10.8%) | +€718 (8.7%) | +€905 (8.6%) | +€662 (8.6%) | +€385 (9.2%) | −€427 (11.1%) |
| | C + PL30 + MACD | 2 (+€80) | R3 | €2,744 | −€230 | 1.3% | +€135 | +€106 | +€154 | +€197 | +€138 | +€1,229 (9.2%) | +€1,416 (8.2%) | +€506 (10.1%) | −€238 (11.4%) | +€238 (9.1%) | +€156 (9.6%) | +€69 (9.4%) | −€676 (10.9%) | −€911 (12%) |
| | C + DH30 | 2 (+€80) | R3 | €3,156 | −€287 | 1.6% | +€268 | +€93 | +€186 | +€197 | +€138 | +€2,832 (9.2%) | +€3,268 (8.6%) | +€261 (9.7%) | +€540 (11%) | +€808 (8.7%) | +€893 (9.7%) | +€751 (9.6%) | +€376 (10%) | −€856 (11.5%) |
| | C + NR10 | 1 (+€40) | R3 | €4,204 | −€213 | 2.1% | +€80 | +€24 | −€400 | +€80 | +€40 | +€1,827 (9.8%) | +€926 (8.8%) | +€3,489 (8.6%) | +€922 (5.3%) | −€64 (4.1%) | +€2,049 (6.2%) | +€1,677 (6.8%) | +€826 (8%) | +€983 (9%) |
| | C + ST | 2 (+€125) | – | €0 | +€125 | 0.4% | +€125 | +€92 | −€289 | +€157 | +€138 | +€5,373 (9%) | +€3,510 (8.3%) | – | – | – | – | – | – | – |
| | C + HL | 0 | – | €0 | €0 | 0.0% | +€120 | +€53 | €0 | +€157 | +€40 | +€3,764 (7%) | +€3,366 (5.5%) | – | – | – | – | – | – | – |
| | C + RM50 | 3 (+€188) | – | €0 | +€188 | 0.5% | +€268 | +€93 | +€186 | +€196 | +€89 | +€3,542 (9.2%) | +€4,067 (8.4%) | – | – | – | – | – | – | – |
| | C + RM33 | 0 | R2 | €2,100 | −€339 | 1.3% | +€268 | +€93 | +€193 | +€196 | +€89 | +€4,092 (9.3%) | +€3,357 (8.4%) | – | – | – | – | – | – | – |
| | C + HH | 2 (+€80) | R2 | €2,104 | −€397 | 1.5% | +€165 | −€72 | +€106 | +€197 | +€138 | −€484 (10.9%) | +€3,050 (7.6%) | – | – | – | – | – | – | – |
| | C/4 | 2 (+€20) | R3 | €1,051 | −€43 | 0.5% | +€22 | +€23 | +€46 | +€49 | +€34 | +€966 (2.8%) | +€1,193 (2.3%) | +€1,150 (2.6%) | +€411 (2.7%) | +€267 (1.9%) | +€351 (2.1%) | +€342 (2.1%) | +€315 (2.2%) | −€129 (4.4%) |

- The swing-structure entry gates (+ ST, + HL, + RM50, + RM33) change nothing over the full decline:
  the 2023-12-22 entry was made in an up structure on a higher low. From the two later starts they
  block the entries of the decline, and + ST and + HL end every base in profit or flat, the first
  runs in this ADR with no Nike ladder open at the end.
- + HH never blocks a Nike R1 and acts as a rung gate only. It is worse than the base for Ref, A and
  B over the full decline and from 2024-02-12, where it equals + OB.
- A stop under the blended average cuts Nike's loss only at 30% (Ref −€409 / −€317 / +€1 against
  −€754 / −€352 / −€244). At 40% and 50% the first ladder is sold in June and October 2026, near the
  low, and the loss over the full decline is about the same (−€679, −€810).
- Fewer rungs lower Nike's loss in step with the money not bought: Ref −€466 with two rungs and −€200
  with one, over the full decline. Wider rungs change it little (−€719, −€623); closer rungs add R4 and
  raise it (−€884).
- Every other run ends with a Nike ladder open. Nine of them end in profit: C + OB from 2023-12-01, and from
  2024-02-12 A and C with + M100 or + M100 + MACD and all four bases with + NR10.
- From 2023-12-01 the MA gates change the loss by −6% to +5%. Every rung still fills, only later.
- From 2024-02-12 the MA gates cut the loss by 60–85% for Ref, A and C. They make B worse.
- From 2025-12-03 the MA gates more than double the loss for A and C: the rung they skip is the cheapest one.
- The MACD gate is never worse than the base for Ref, A and C. It matches the MA gates from 2024-02-12
  (A −€508 against −€1,819) and, unlike them, still buys the cheapest rung from 2025-12-03. Over the full
  decline it changes nothing for A, B and C. B is worse from 2024-02-12.
- The OB gate is open on about one bar in eight, and mostly near the top of a bounce. It buys rungs
  higher than the base, so A and B lose 12% more over the full decline, and from 2024-02-12 every base
  loses two to seven times as much.
- OB-touch rungs fill the deep rungs within weeks of R2 and only 3–10% below it. Ref, A and B have the
  whole ladder in near the top and post the largest losses in this ADR. C closes its early, high ladders
  on the fixed 2% target and ends between −€148 and −€397.
- The MA100 entry gate changes nothing over the full decline or from 2025-12-03. From 2024-02-12 it
  blocks the entries of the autumn 2025 rally and A and C end in profit.
- With the MACD rung gate added, Ref is close to break-even from the two early starts (−€110, −€125),
  and A and C keep their profit from 2024-02-12. A, B and C are unchanged over the full decline.
- P/L-trend sizing with the MACD gate is better than the base in 10 of 12 runs: 30–44% less over the
  full decline, 59–91% less from 2024-02-12. It is worse for A and C from 2025-12-03.
- Half-size deep rungs cut the full-decline loss by 19–31% and do nothing else: the 30% condition is met
  only there, and for A and C at the low of the 2025-12-03 run, where it hurts.
- The no-re-entry rule turns all four bases profitable from 2024-02-12 and changes nothing over the full
  decline, where the first ladder never closes. Its result swings with the distance: 5% is much worse
  for B, 20% is better again.
- At a quarter of their size, A and C lose about what Ref does. Summed over the three starts: Ref
  −€1,350, A/4 −€1,524, C/4 −€1,193. A/4 still puts 31% more than Ref into its first three rungs.
- P/L-trend sizing cuts the loss over the full decline by 30–44% with PL20 and 11–27% with PL30, because
  the deep rungs are smaller.
- From 2024-02-12, PL20 is the worst result for every base: a smaller R2 lifts the TP out of reach of
  the September 2024 bounce, and the first ladder never closes. PL30 keeps that close and halves the loss
  for Ref, A and C.

- On the other three instruments no change is better than its base from all three starts. Total P/L
  over the three starts, Nike / UnitedHealth / McDonald's / Prosus: Ref −€1,350 / +€639 / +€131 / −€303;
  A −€6,129 / +€3,174 / +€580 / −€1,424; B −€11,596 / +€6,786 / +€1,355 / −€3,420; C −€4,786 / +€1,578 /
  +€289 / −€434.
- Walmart / Siemens, three starts summed: Ref +€468 / +€578; A +€2,638 / +€3,306; B +€5,085 / +€6,312;
  C +€1,311 / +€1,640. On Walmart no ladder reached R2, so every rung change equals its base.
- Summed over the six instruments: Ref +€163, A +€2,145, B +€4,522, C −€402, A/4 +€536, C/4 −€296.
- The only change that is never worse than its base on the six-instrument sum is + DH30 (Ref +€307,
  A +€2,673, B +€6,035, C +€471). + M100 and + NR10, which were ahead on the four bad and medium
  instruments, fall behind once the good ones are counted: A + M100 +€1,278, A + NR10 −€2,753.
- Every MA, MACD and OB rung gate is worse than its base for Ref, A and B.
- + DH30 added to another change, six-instrument sum without → with it: on + M100, + PL20, + PL30 and
  + NR10 it gains for every rule set and is worse on no instrument (Ref + M100 −€308 → −€164, A + PL20
  +€1,147 → +€1,776, B + M100 −€234 → +€1,278, C + PL30 +€559 → +€1,065). On a rung gate it loses on
  one or two instruments for Ref, A and B, and their sum falls on six of the eight gate combinations.

- Portfolio, three starts: Ref +€11,899 / +€11,402 / +€2,221 (drawdown 6.3–6.6%); A +€21,786 / +€22,369 /
  −€4,093 (12.7–15.1%); B +€23,672 / +€14,556 / +€53 (13.7–17.1%); C +€16,532 / +€16,701 / +€2,917
  (9.2–14.5%).
- Ref is never short of cash in the portfolio, so its comparisons are clean: every change except
  + DH30 earns less than the base from all three starts.
- A, B and C are full all the time (8,000 to 10,000 blocked entries), so which ladder gets the cash
  decides the result. Funding by score against alphabetical order moves A by +€2,966 / +€502 / −€2,855
  and B by −€136 / −€6,049 / −€252. Differences between changes smaller than that are noise.

- Top 50, three starts: Ref +€8,675 / +€8,044 / +€1,567 (drawdown 4.0–4.4%); A +€21,414 / +€15,385 / −€1,931; B +€19,820 / +€22,189 / −€4,302;
  C +€22,260 / +€18,355 / +€3,268. Ref earns 27–30% less than on 80 stocks with a third less drawdown and half the
  account idle. C is better than on 80 stocks from all three starts; A and B are not.

- Last year with score gates, without → with: Ref +€2,142 → +€1,500 (drawdown 6.3% → 4.0%);
  A −€1,567 → −€268; B −€1,104 → −€4,923 (13.7% → 19.1%); C +€356 → +€540.
  The gates lower Ref's drawdown and its profit, and do not make the last year a good one for A, B or C.

- R1 at score 6 only (no gates → + SG → + SG6): Ref +€2,142 → +€1,500 → +€620 (drawdown 6.3% → 4.0% → 2.9%);
  A −€1,567 → −€268 → −€2,719; B −€1,104 → −€4,923 → −€3,403; C +€356 → +€540 → +€808. A stricter entry score lowers Ref's
  profit and drawdown together and does not turn A or B positive.

- Every rung at score 3 or more (no gates → + SG3): Ref +€2,142 → +€1,704 (drawdown 6.3% → 4.0%, most
  deployed 89% → 57%); A −€1,567 → −€1,264; B −€1,104 → −€693; C +€356 → +€893. It is the first score rule that
  is not worse for A, B and C, and for Ref it gives up less profit than + SG for the same drawdown.

- + SG3 from the three portfolio starts (no gate → gate): Ref +€11,899 → +€8,316 / +€11,402 → +€7,807 / +€2,221 → +€1,662, with the
  drawdown at 6.4% → 6.1% from 2023-12-01. Over three years the gate costs Ref 30% of its profit and
  does not lower the drawdown. A +€21,786 → +€13,318 / +€22,369 → +€15,464 / −€4,093 → −€1,190; C +€16,532 → +€12,584 / +€16,701 → +€10,701 / +€2,917 → +€751.

- Every rung gated at 3+, 2+ and 1+ (no gate → SG3 → SG2 → SG1), Ref: +€11,899 → +€8,316 → +€9,173 → +€10,917 from
  2023-12-01, +€11,402 → +€7,807 → +€8,508 → +€10,717 from 2024-02-12, +€2,221 → +€1,662 → +€1,632 → +€2,105 from 2025-12-03. Drawdown
  from 2023-12-01: 6.4% → 6.1% → 7% → 6.4%. A looser gate costs less. At no threshold does Ref earn more
  than without a gate, and the three-year drawdown falls only at 3+, by 0.3 points.

### Where the money goes

The first ladder from the 2023-12-01 start (opened 2023-12-22, or 2024-01-08 with + M100, or 2023-12-27 where + RM50 or + RM33 blocks the first signal), still open 1,077 days later at 36.07
in every run except C + OB, C + OBT, C + HH, Ref + M100 + MACD and the runs where a stop sold it. The C + HH row is its last ladder, opened 2025-09-10; the stopped runs have no ladder columns.

The last five columns are the 80-stock portfolio from 2023-12-01 at its end: open ladders and the
money in them, their loss at market, the bounce needed to reach the TP (weighted by money in), the
ladders that need more than 50%, and the average cash tied up over the run. The rows with a score
rule (+ SG, + SG6, + SG3, + SG2, + SG1) exist for the portfolio only:

| Variant | Blended average | Loss on the ladder | Net TP now | TP price | Bounce needed from market | Average cash tied up | 80 stocks: open ladders (in) | 80 stocks: loss on open ladders | 80 stocks: bounce needed | 80 stocks: ladders over 50% from TP (in) | 80 stocks: average cash tied up |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Ref | 68.23 | −47% | 36% | 95.52 | 165% | €1.1k | 73 (€43.4k) | −9.5% | 35% | 5 (€7.8k) | €26.5k |
| Ref + MA20 | 68.45 | −47% | 36% | 95.83 | 166% | €1.1k | 76 (€42.7k) | −10.7% | 40% | 9 (€10.8k) | €26.0k |
| Ref + MA30 | 70.60 | −49% | 36% | 98.84 | 174% | €1.1k | 76 (€42.2k) | −11.3% | 41% | 10 (€11.9k) | €25.3k |
| Ref + MA50 | 49.34 | −27% | 36% | 69.07 | 91% | €1.1k | 76 (€40.6k) | −11.2% | 40% | 10 (€11.6k) | €24.8k |
| Ref + MACD | 45.19 | −20% | 36% | 63.27 | 75% | €1.2k | 76 (€48.1k) | −9.4% | 36% | 7 (€11.8k) | €26.5k |
| Ref + OB | 55.24 | −35% | 36% | 77.34 | 114% | €1.3k | 75 (€40.1k) | −9.5% | 39% | 10 (€11.1k) | €25.8k |
| Ref + OBT | 79.44 | −55% | 36% | 111.22 | 208% | €2.0k | 69 (€57.1k) | −14.4% | 47% | 9 (€18.1k) | €33.8k |
| Ref + M100 | 67.88 | −47% | 36% | 95.04 | 163% | €1.1k | 50 (€24.3k) | −7.4% | 31% | 3 (€4.3k) | €13.1k |
| Ref + M100 + MACD | 82.30 | closed 2024-09-26, +€72 | 9% | 90.52 | reached | – | 51 (€25.3k) | −6.3% | 23% | 2 (€2.7k) | €11.9k |
| Ref + PL20 | 73.03 | −51% | 36% | 102.24 | 183% | €0.8k | 73 (€34.3k) | −10% | 37% | 9 (€8.5k) | €23.8k |
| Ref + PL30 | 70.86 | −49% | 36% | 99.20 | 175% | €1.0k | 73 (€35.1k) | −10.6% | 38% | 9 (€9.1k) | €24.1k |
| Ref + PL30 + MACD | 52.54 | −31% | 36% | 73.56 | 104% | €0.8k | 76 (€38.3k) | −10.7% | 38% | 10 (€10.4k) | €24.3k |
| Ref + DH30 | 73.37 | −51% | 36% | 102.72 | 185% | €0.9k | 73 (€39.8k) | −9.5% | 35% | 6 (€6.7k) | €25.8k |
| Ref + NR10 | 68.23 | −47% | 36% | 95.52 | 165% | €1.1k | 9 (€4.5k) | −13.4% | 73% | 1 (€1.6k) | €6.8k |
| Ref + ST | 68.23 | −47% | 36% | 95.52 | 165% | €1.1k | 67 (€41.1k) | −9.7% | 36% | 5 (€7.8k) | €24.5k |
| Ref + HL | 68.23 | −47% | 36% | 95.52 | 165% | €1.1k | 57 (€31.6k) | −7.6% | 35% | 5 (€7.8k) | €18.7k |
| Ref + RM50 | 68.16 | −47% | 36% | 95.42 | 165% | €1.1k | 70 (€42.0k) | −9.3% | 35% | 5 (€7.8k) | €25.1k |
| Ref + RM33 | 68.16 | −47% | 36% | 95.42 | 165% | €1.1k | 71 (€42.3k) | −9.3% | 35% | 5 (€7.8k) | €25.0k |
| Ref + HH | 53.91 | −33% | 36% | 75.47 | 109% | €1.2k | 75 (€41.6k) | −10.2% | 38% | 8 (€11.3k) | €25.8k |
| Ref + SA30 | – | – | – | – | – | – | 72 (€33.6k) | −4.9% | 22% | 1 (€1.6k) | €24.2k |
| Ref + SA40 | – | – | – | – | – | – | 72 (€36.2k) | −6% | 25% | 1 (€1.6k) | €25.4k |
| Ref + SA50 | – | – | – | – | – | – | 73 (€41.3k) | −7.7% | 29% | 4 (€6.2k) | €26.4k |
| Ref + SL10 | 68.23 | −47% | 36% | 95.52 | 165% | €1.1k | 73 (€43.4k) | −9.5% | 35% | 5 (€7.8k) | €26.5k |
| Ref + SL20 | 68.23 | −47% | 36% | 95.52 | 165% | €1.1k | 73 (€43.4k) | −9.5% | 35% | 5 (€7.8k) | €26.5k |
| Ref + 3R | 68.23 | −47% | 36% | 95.52 | 165% | €1.1k | 73 (€42.1k) | −10% | 36% | 6 (€8.9k) | €26.5k |
| Ref + 2R | 86.40 | −58% | 36% | 120.96 | 235% | €0.7k | 74 (€33.2k) | −10.8% | 41% | 13 (€8.4k) | €24.4k |
| Ref + 1R | 108.04 | −67% | 36% | 151.26 | 319% | €0.3k | 77 (€23.1k) | −12.5% | 47% | 22 (€6.6k) | €19.7k |
| Ref + T20 | 51.88 | −30% | 36% | 72.64 | 101% | €1.3k | 72 (€50.0k) | −9.1% | 34% | 7 (€15.7k) | €29.5k |
| Ref + T30 | 65.52 | −45% | 36% | 91.73 | 154% | €1.1k | 76 (€37.7k) | −8.6% | 35% | 7 (€7.8k) | €24.2k |
| Ref + T35 | 59.09 | −39% | 36% | 82.72 | 129% | €0.8k | 77 (€32.3k) | −9.5% | 37% | 10 (€6.3k) | €22.8k |
| A | 68.28 | −47% | 36% | 95.59 | 165% | €6.0k | 15 (€65.8k) | −6.2% | 30% | 2 (€15.9k) | €49.7k |
| A + MA20 | 68.51 | −47% | 36% | 95.91 | 166% | €5.8k | 19 (€65.6k) | −13.2% | 41% | 3 (€16.8k) | €49.9k |
| A + MA30 | 70.66 | −49% | 36% | 98.92 | 174% | €5.9k | 17 (€63.1k) | −12.1% | 44% | 3 (€21.5k) | €49.1k |
| A + MA50 | 71.68 | −50% | 36% | 100.36 | 178% | €5.8k | 15 (€64.2k) | −13.4% | 46% | 3 (€21.5k) | €49.1k |
| A + MACD | 68.08 | −47% | 36% | 95.32 | 164% | €5.9k | 19 (€68.4k) | −9% | 29% | 1 (€9.6k) | €48.9k |
| A + OB | 76.76 | −53% | 36% | 107.46 | 198% | €5.8k | 19 (€68.8k) | −9.6% | 32% | 2 (€11.2k) | €50.1k |
| A + OBT | 84.72 | −57% | 36% | 118.60 | 229% | €6.4k | 20 (€67.0k) | −8.6% | 36% | 3 (€9.5k) | €50.0k |
| A + M100 | 67.93 | −47% | 36% | 95.10 | 164% | €6.0k | 17 (€65.2k) | −13.1% | 43% | 3 (€17.3k) | €46.7k |
| A + M100 + MACD | 68.18 | −47% | 36% | 95.46 | 165% | €5.8k | 19 (€66.9k) | −13% | 41% | 2 (€14.8k) | €45.8k |
| A + PL20 | 73.12 | −51% | 36% | 102.37 | 184% | €4.2k | 17 (€68.2k) | −11.8% | 34% | 2 (€14.0k) | €48.3k |
| A + PL30 | 70.92 | −49% | 36% | 99.29 | 175% | €5.3k | 19 (€67.2k) | −14.4% | 38% | 3 (€16.5k) | €48.3k |
| A + PL30 + MACD | 72.59 | −50% | 36% | 101.63 | 182% | €4.1k | 18 (€64.5k) | −11% | 36% | 4 (€24.4k) | €47.4k |
| A + DH30 | 73.45 | −51% | 36% | 102.83 | 185% | €4.8k | 16 (€65.1k) | −6.9% | 32% | 2 (€12.2k) | €49.7k |
| A + NR10 | 68.28 | −47% | 36% | 95.59 | 165% | €6.0k | 7 (€30.9k) | −20.9% | 83% | 2 (€18.5k) | €32.2k |
| A + ST | 68.28 | −47% | 36% | 95.59 | 165% | €6.0k | 13 (€61.0k) | −20% | 65% | 4 (€34.6k) | €49.0k |
| A + HL | 68.28 | −47% | 36% | 95.59 | 165% | €6.0k | 13 (€62.3k) | −15.6% | 55% | 3 (€22.9k) | €47.3k |
| A + RM50 | 68.28 | −47% | 36% | 95.59 | 165% | €6.0k | 15 (€66.7k) | −8.6% | 32% | 1 (€9.5k) | €50.3k |
| A + RM33 | 68.21 | −47% | 36% | 95.49 | 165% | €6.0k | 17 (€66.0k) | −7.3% | 33% | 2 (€15.2k) | €49.7k |
| A + HH | 75.59 | −52% | 36% | 105.83 | 193% | €5.9k | 16 (€65.5k) | −13.2% | 40% | 2 (€15.2k) | €48.6k |
| A + SA30 | – | – | – | – | – | – | 17 (€56.7k) | −3.9% | 24% | 1 (€9.5k) | €47.6k |
| A + SA40 | – | – | – | – | – | – | 15 (€65.8k) | −6.2% | 30% | 2 (€15.9k) | €49.7k |
| A + SA50 | – | – | – | – | – | – | 15 (€65.8k) | −6.2% | 30% | 2 (€15.9k) | €49.7k |
| A + SL10 | – | – | – | – | – | – | 16 (€61.9k) | −5.3% | 22% | 0 | €49.1k |
| A + SL20 | – | – | – | – | – | – | 15 (€65.8k) | −6.2% | 30% | 2 (€15.9k) | €49.7k |
| A + 2R | 86.56 | −58% | 36% | 121.19 | 236% | €3.7k | 19 (€66.3k) | −13.3% | 38% | 2 (€11.1k) | €49.8k |
| A + 1R | 108.04 | −67% | 36% | 151.26 | 319% | €1.6k | 20 (€45.3k) | −15.5% | 45% | 6 (€12.9k) | €39.6k |
| A + T20 | 68.28 | −47% | 36% | 95.59 | 165% | €6.0k | 17 (€65.4k) | −11% | 45% | 4 (€19.4k) | €52.7k |
| A + T30 | 65.57 | −45% | 36% | 91.80 | 155% | €6.0k | 20 (€68.8k) | −10.6% | 28% | 2 (€7.5k) | €49.0k |
| A + T35 | 59.14 | −39% | 36% | 82.79 | 130% | €4.1k | 20 (€63.1k) | −11.8% | 32% | 2 (€12.2k) | €47.5k |
| A/4 | 68.28 | −47% | 36% | 95.59 | 165% | €1.5k | 20 (€15.0k) | −7.4% | 28% | 1 (€2.2k) | €10.8k |
| B | 68.28 | −47% | 36% | 95.59 | 165% | €12.0k | 8 (€69.7k) | −10.9% | 40% | 1 (€12.3k) | €57.3k |
| B + MA20 | 68.51 | −47% | 36% | 95.91 | 166% | €11.7k | 10 (€73.4k) | −15% | 47% | 4 (€36.2k) | €57.9k |
| B + MA30 | 70.66 | −49% | 36% | 98.92 | 174% | €11.7k | 11 (€73.8k) | −11.5% | 38% | 2 (€18.0k) | €58.6k |
| B + MA50 | 71.68 | −50% | 36% | 100.36 | 178% | €11.6k | 11 (€73.8k) | −11.5% | 38% | 2 (€18.0k) | €58.6k |
| B + MACD | 68.08 | −47% | 36% | 95.32 | 164% | €11.7k | 8 (€69.3k) | −10.5% | 40% | 2 (€17.1k) | €57.0k |
| B + OB | 76.76 | −53% | 36% | 107.46 | 198% | €11.6k | 11 (€83.4k) | −9.4% | 28% | 2 (€12.3k) | €59.6k |
| B + OBT | 84.72 | −57% | 36% | 118.60 | 229% | €12.8k | 11 (€83.4k) | −9.4% | 28% | 2 (€12.3k) | €59.6k |
| B + M100 | 67.93 | −47% | 36% | 95.10 | 164% | €12.0k | 10 (€73.7k) | −15.7% | 40% | 2 (€18.6k) | €57.7k |
| B + M100 + MACD | 68.18 | −47% | 36% | 95.46 | 165% | €11.7k | 12 (€76.5k) | −13.1% | 40% | 3 (€16.7k) | €58.3k |
| B + PL20 | 73.12 | −51% | 36% | 102.37 | 184% | €8.4k | 9 (€69.7k) | −11.6% | 40% | 3 (€31.0k) | €57.6k |
| B + PL30 | 70.92 | −49% | 36% | 99.29 | 175% | €10.6k | 8 (€74.2k) | −8.8% | 32% | 1 (€16.0k) | €58.6k |
| B + PL30 + MACD | 72.59 | −50% | 36% | 101.63 | 182% | €8.2k | 10 (€73.5k) | −9.4% | 34% | 1 (€16.1k) | €57.9k |
| B + DH30 | 73.45 | −51% | 36% | 102.83 | 185% | €9.7k | 9 (€69.8k) | −9.4% | 39% | 2 (€17.7k) | €57.6k |
| B + NR10 | 68.28 | −47% | 36% | 95.59 | 165% | €12.0k | 10 (€70.8k) | −8.6% | 37% | 3 (€22.2k) | €56.6k |
| B + ST | 68.28 | −47% | 36% | 95.59 | 165% | €12.0k | 10 (€62.5k) | −0.9% | 23% | 0 | €51.3k |
| B + HL | 68.28 | −47% | 36% | 95.59 | 165% | €12.0k | 13 (€68.8k) | −4.3% | 26% | 2 (€10.8k) | €52.6k |
| B + RM50 | 68.21 | −47% | 36% | 95.49 | 165% | €12.0k | 10 (€68.8k) | −9.3% | 32% | 2 (€17.4k) | €53.8k |
| B + RM33 | 68.21 | −47% | 36% | 95.49 | 165% | €12.0k | 10 (€68.0k) | −7.4% | 29% | 2 (€17.4k) | €53.6k |
| B + HH | 75.59 | −52% | 36% | 105.83 | 193% | €11.8k | 11 (€79.5k) | +0.6% | 20% | 0 | €60.2k |
| C | 54.09 | −33% | 2% (fixed) | 55.29 | 53% | €4.2k | 27 (€60.8k) | −9.2% | 23% | 2 (€12.7k) | €44.3k |
| C + MA20 | 52.89 | −32% | 2% (fixed) | 54.06 | 50% | €4.0k | 20 (€58.0k) | −11.9% | 31% | 2 (€5.7k) | €42.2k |
| C + MA30 | 52.61 | −31% | 2% (fixed) | 53.78 | 49% | €3.9k | 19 (€56.1k) | −12.5% | 35% | 3 (€10.1k) | €42.1k |
| C + MA50 | 55.42 | −35% | 2% (fixed) | 56.65 | 57% | €3.8k | 16 (€54.4k) | −15.2% | 41% | 5 (€23.2k) | €41.5k |
| C + MACD | 53.90 | −33% | 2% (fixed) | 55.09 | 53% | €4.1k | 29 (€55.4k) | −9.9% | 28% | 1 (€4.6k) | €43.1k |
| C + OB | 63.78 | closed 2025-06-27, +€814 | 2% (fixed) | 65.20 | reached | – | 34 (€59.6k) | −4.1% | 21% | 2 (€7.6k) | €43.5k |
| C + OBT | 78.23 | closed 2025-02-24, +€192 | 2% (fixed) | 79.97 | reached | – | 22 (€58.8k) | −6.2% | 22% | 2 (€4.2k) | €43.8k |
| C + M100 | 53.99 | −33% | 2% (fixed) | 55.19 | 53% | €4.2k | 21 (€53.2k) | −8.5% | 20% | 0 (€0.0k) | €33.1k |
| C + M100 + MACD | 53.92 | −33% | 2% (fixed) | 55.12 | 53% | €4.1k | 17 (€53.3k) | −15.8% | 34% | 3 (€16.7k) | €32.7k |
| C + PL20 | 59.44 | −39% | 2% (fixed) | 60.76 | 68% | €2.5k | 29 (€52.5k) | −9.8% | 23% | 1 (€4.6k) | €43.2k |
| C + PL30 | 58.00 | −38% | 2% (fixed) | 59.29 | 64% | €3.2k | 24 (€54.8k) | −12.2% | 27% | 1 (€6.3k) | €43.2k |
| C + PL30 + MACD | 59.11 | −39% | 2% (fixed) | 60.43 | 68% | €2.4k | 23 (€50.6k) | −13.2% | 36% | 3 (€9.9k) | €42.3k |
| C + DH30 | 57.99 | −38% | 2% (fixed) | 59.28 | 64% | €3.0k | 20 (€59.8k) | −11% | 27% | 2 (€9.0k) | €44.1k |
| C + NR10 | 54.09 | −33% | 2% (fixed) | 55.29 | 53% | €4.2k | 6 (€23.4k) | −21.8% | 36% | 1 (€9.7k) | €16.8k |
| C + ST | 54.09 | −33% | 2% (fixed) | 55.29 | 53% | €4.2k | 15 (€58.3k) | −13.2% | 31% | 1 (€3.6k) | €42.9k |
| C + HL | 54.09 | −33% | 2% (fixed) | 55.29 | 53% | €4.2k | 21 (€49.7k) | −10.8% | 25% | 1 (€9.6k) | €38.8k |
| C + RM50 | 54.09 | −33% | 2% (fixed) | 55.29 | 53% | €4.2k | 16 (€58.1k) | −15.2% | 44% | 4 (€18.7k) | €43.2k |
| C + RM33 | 54.07 | −33% | 2% (fixed) | 55.27 | 53% | €4.2k | 18 (€56.9k) | −12.6% | 25% | 1 (€9.6k) | €43.1k |
| C + HH | 44.00 | −18% | 2% (fixed) | 44.98 | 25% | €2.8k | 24 (€59.5k) | −9.2% | 32% | 4 (€13.3k) | €42.9k |
| C/4 | 54.09 | −33% | 2% (fixed) | 55.29 | 53% | €1.1k | 40 (€18.2k) | −8.6% | 21% | 1 (€2.4k) | €12.2k |
| Ref + SG | – | – | – | – | – | – | 71 (€34.5k) | −9.7% | 36% | 11 (€9.2k) | €22.4k |
| Ref + SG6 | – | – | – | – | – | – | 50 (€23.1k) | −12.7% | 36% | 9 (€6.5k) | €13.1k |
| Ref + SG3 | – | – | – | – | – | – | 74 (€32.7k) | −12.6% | 45% | 13 (€8.3k) | €21.7k |
| Ref + SG2 | – | – | – | – | – | – | 73 (€36.8k) | −11.4% | 42% | 10 (€8.7k) | €23.6k |
| Ref + SG1 | – | – | – | – | – | – | 73 (€41.8k) | −10.1% | 38% | 8 (€10.8k) | €25.6k |
| A + SG | – | – | – | – | – | – | 19 (€62.3k) | −12.2% | 41% | 3 (€15.5k) | €48.7k |
| A + SG6 | – | – | – | – | – | – | 16 (€64.3k) | −17.9% | 48% | 4 (€28.1k) | €44.7k |
| A + SG3 | – | – | – | – | – | – | 20 (€61.3k) | −16.9% | 54% | 5 (€21.0k) | €45.7k |
| A + SG2 | – | – | – | – | – | – | 20 (€67.8k) | −14.3% | 36% | 3 (€17.9k) | €46.9k |
| A + SG1 | – | – | – | – | – | – | 18 (€68.7k) | −11% | 34% | 2 (€11.1k) | €49.3k |
| B + SG | – | – | – | – | – | – | 10 (€68.4k) | −5.1% | 31% | 1 (€12.6k) | €54.5k |
| B + SG6 | – | – | – | – | – | – | 11 (€77.4k) | −9.5% | 29% | 1 (€5.4k) | €55.7k |
| B + SG3 | – | – | – | – | – | – | 13 (€67.6k) | −16.8% | 50% | 6 (€37.6k) | €54.9k |
| B + SG2 | – | – | – | – | – | – | 13 (€72.8k) | −16% | 47% | 4 (€20.1k) | €57.5k |
| B + SG1 | – | – | – | – | – | – | 10 (€72.4k) | −13.7% | 46% | 4 (€28.2k) | €57.7k |
| C + SG | – | – | – | – | – | – | 30 (€55.9k) | −12.1% | 38% | 5 (€14.6k) | €41.9k |
| C + SG6 | – | – | – | – | – | – | 24 (€56.3k) | −17.6% | 44% | 7 (€20.8k) | €34.1k |
| C + SG3 | – | – | – | – | – | – | 33 (€55.5k) | −11.7% | 48% | 7 (€17.0k) | €41.0k |
| C + SG2 | – | – | – | – | – | – | 32 (€56.3k) | −10.3% | 37% | 4 (€10.9k) | €42.0k |
| C + SG1 | – | – | – | – | – | – | 21 (€58.4k) | −15.4% | 44% | 3 (€14.8k) | €43.2k |
| A/4 + SG | – | – | – | – | – | – | 20 (€14.1k) | −13.8% | 48% | 4 (€4.9k) | €11.0k |
| A/4 + SG6 | – | – | – | – | – | – | 20 (€15.1k) | −12.9% | 36% | 4 (€5.0k) | €9.6k |
| A/4 + SG3 | – | – | – | – | – | – | 20 (€13.4k) | −12% | 43% | 3 (€3.7k) | €9.9k |
| A/4 + SG2 | – | – | – | – | – | – | 20 (€15.7k) | −7.7% | 26% | 1 (€1.1k) | €9.9k |
| A/4 + SG1 | – | – | – | – | – | – | 20 (€15.6k) | −5.3% | 25% | 1 (€2.2k) | €10.6k |
| C/4 + SG | – | – | – | – | – | – | 40 (€14.2k) | −11.3% | 37% | 8 (€3.6k) | €10.3k |
| C/4 + SG6 | – | – | – | – | – | – | 39 (€13.1k) | −13.9% | 36% | 8 (€3.4k) | €7.8k |
| C/4 + SG3 | – | – | – | – | – | – | 40 (€13.5k) | −13.2% | 47% | 9 (€4.0k) | €9.2k |
| C/4 + SG2 | – | – | – | – | – | – | 40 (€12.5k) | −9% | 32% | 5 (€1.9k) | €9.8k |
| C/4 + SG1 | – | – | – | – | – | – | 40 (€17.5k) | −11.1% | 39% | 5 (€4.2k) | €11.3k |

Ref, A and B buy at the same three prices and differ only in euros. C's R4 brings the TP much nearer,
but adds €5,400, so its euro loss is close to A's. The gates move the average by a few percent in
either direction. The one exception is Ref + MA50, where a late R4 fill at 35.67 lowers the average
and takes the ladder to €2,900. Ref + MACD does the same at 31.98, one cent above Nike's low. P/L-trend sizing puts less in but raises the average by 4–10%, so the
loss on the ladder is deeper and the TP further away.

Portfolio, Ref from 2023-12-01: 73 ladders open with €43.4k in, 9.5% under water, 35% from their TP on
average. Five ladders (€7.8k) need more than 50%, and 25 are older than a year. A holds 15 ladders
with €65.8k, two of which (€15.9k) need more than 50%.

- The swing-structure entry gates do not reduce the stuck part either. With Ref the same five ladders
  (€7.8k) stay more than 50% from their TP under + ST, + HL, + RM50 and + RM33; + HH raises them to 8
  (€11.3k). + HL lowers the money in the open ladders to €31.6k and the cash tied up to €18.7k.
- A stop under the blended average is the only change that removes stuck ladders: with Ref one
  ladder (€1.6k) is left more than 50% from its TP under + SA30 and + SA40, and the open loss falls
  from 9.5% to 4.9% and 6%. Fewer or wider rungs do the opposite: 13 far ladders with two rungs, 22
  with one, 7 and 10 with + T30 and + T35.
- No score rule reduces the stuck part. With Ref the ladders more than 50% from their TP go from 5 to
  11 (+ SG), 9 (+ SG6), 13 (+ SG3), 10 (+ SG2) and 8 (+ SG1), and the average bounce needed from 35% to
  36–45%. The rules lower the cash tied up (€26.5k to €13.1k–€25.6k) and nothing else.
- Across the 14 Ref variants no score rule improves the P/L from either early start, with one
  exception (one variant under + SG1 from 2024-02-12).
  Across the 42 A, B and C variants a score rule is better in 4 to 16 of them per start, with no rule
  ahead from all three starts for more than two variants.
- + SG and + SG6 from the three starts (they had been run for the last year only): Ref +€9,784 / +€9,238 / +€1,495
  and +€6,027 / +€5,662 / +€601, against +€11,899 / +€11,402 / +€2,221 without a rule.

## Variant notes

Detailed reasoning per variant, for whoever continues the tests. Shared mechanics, read from
`web/reports/ladder.js`:

- **Re-anchored triggers.** After a rung fills, the next trigger is the lower of its configured value and
  the actual fill's drawdown minus the configured spacing. A gap-down fill pushes every later trigger down.
- **Gap fills.** A rung fills at the lower of the open and the trigger. Nike's rungs filled at the open on
  earnings gaps: 77.13 on 2024-06-28 (trigger 82.54), 56.37 on 2025-04-03 (trigger 61.36), 46.56 on
  2026-04-01.
- **Escalation.** Net TP is the higher of the configured value and 1% per 30-day period held. After 36
  periods it is 36% for every rung, and the gross move is net / 0.9 (10% tax), so the TP sits 40% above
  the blended average.
- **Sizing basis.** %-of-basis amounts are frozen at ladder open from capital plus realized profit, so
  later ladders are slightly larger.
- **Rung gate.** An R2+ buy limit is live on a bar only when the previous close is above the average.
  A fall to a trigger is almost always below it, so the rung waits. It then fills on the first bar after
  a close above the average whose low is at or below the trigger, at the lower of the open and the
  trigger. That is usually the next open, after a bounce. If no such bar comes, the rung is never bought.
  A gated fill re-anchors the later triggers like any other fill.

### Ref: current main rules

- With one instrument and €40k, cash never blocks a buy.
- 3y ladder: R1 108.04 (2023-12-22), R2 77.13, R3 56.37. In €1,600, 4% of the account.
- R4 never fills. Its trigger re-anchors from −61.8% to −71.4%, a price of 30.87. Nike's low was 31.97
  on 2026-10-02, 3% above it. A slightly deeper fall adds €1,300 and takes the ladder to €2,900.
- From 2024-02-12: closes of +€56 and +€80 at R2 after 206 and 278 days, then a ladder opened
  2025-07-21 at 74.02, R3 at 44.93, blended average 51.90 and a TP at 61.71 (71% above market).
- From 2025-12-03: one R1 close (+€24), then 64.22 / 46.56 / 37.18, average 43.33.
- Its safety is the fixed euro amount, not the exit. It loses the same 47% of the ladder as A and B.
- **Other instruments.** Three starts summed: UnitedHealth +€639, McDonald's +€131, Prosus −€303. UnitedHealth
  from 2023-12-01 closes 8 ladders (+€302) and ends at R2 near break-even. McDonald's from 2023-12-01 buys
  one R1 on 2024-01-10 at 294.09 and nothing else: it never falls to R2 and never reaches the TP, which
  escalation has moved to 411.73, 47% above the market, after 1,058 days. Prosus closes 8 (+€205), then
  the ladder opened 2025-11-26 at 55.40 goes to R3 and ends 22% under water, 46% below its TP.
- **Good instruments.** Walmart +€468 (10 closes from 2023-12-01, never past R1), Siemens +€578 (12 closes).
  Six-instrument sum +€163: €300 rungs earn little on a stock that rose 145%.
- **Portfolio.** +€11,899 / +€11,402 / +€2,221 from the three starts, drawdown 6.3–6.6%, 87% of the
  account deployed at most, no entry or add ever blocked. From 2023-12-01: 542 closes (+€16,006) and 73
  ladders open at the end, €43,400 in, −€4,107 at market. The largest losers are Nike (−€754), Mercedes
  (−€447) and Salesforce (−€323). With nothing blocked, the entry priority has no effect.
- **Top 50.** +€8,675 / +€8,044 / +€1,567, drawdown 4.0–4.4%, at most 54% of the account deployed. From 2023-12-01:
  342 closes, 47 open ladders, €24,400 in, −€1,142 at market, against −€4,107 on 80 stocks. Per stock
  it earns €174 against €149: dropping the 30 lowest-scored stocks removes more loss than profit, but
  with fixed €300 rungs fewer stocks mean less total profit.
- **Where the money goes (80 stocks, from 2023-12-01).** 73 ladders open with €43.4k in,
  −9.5% at market, 35% from their TP on average; 5 (€7.8k) need more than 50%; 25 are older
  than a year; €26.5k tied up on average; a closed ladder took 83 days on average.

### A: half rungs, max 20

- Same fills as Ref at 5.3 times the size: €1,600 / 2,600 / 4,200. In €8,400, 21% of the account.
- The 20-slot limit never binds with one instrument, so these runs say nothing about it.
- From 2024-02-12 the 5% R1 target closes one ladder in 10 days (+€81), then re-enters at 74.25 on
  2025-09-10 and rides to R3 at 44.90.
- From 2025-12-03: two R1 closes (+€80 each), then 55.70 / 42.55 / 32.55. R3 filled at the low, so the
  average is 38.38 and the ladder is only 6% under water. This is the best position any ungated run has.
- **Other instruments.** +€3,174 / +€580 / −€1,424 (UnitedHealth / McDonald's / Prosus, three starts
  summed). The same ladders as Ref at about five times the size. Prosus from 2023-12-01: 13 closes
  (+€1,053) against −€1,872 on the open R3.
- **Good instruments.** Walmart +€2,638, Siemens +€3,306. Six-instrument sum +€2,145.
- **Portfolio.** +€21,786 / +€22,369 / −€4,093, drawdown 12.7–15.1%. Twenty ladders fill the
  account; 8,241 entries are blocked from 2023-12-01. With alphabetical funding: +€18,820 / +€21,867 /
  −€1,238. The priority favours the stocks with the strongest recent path, which paid from the two
  early starts and lost over the last year. The largest loser is BMW (−€1,854).
- **Top 50.** +€21,414 / +€15,385 / −€1,931, against +€21,786 / +€22,369 / −€4,093 on 80 stocks. With alphabetical
  funding +€27,086 / +€25,900 / −€897. Blocked entries fall from about 8,000 to about 3,700; the account
  is still full, so the result still depends on which ladders are funded.
- **Where the money goes (80 stocks, from 2023-12-01).** 15 ladders open with €65.8k in,
  −6.2% at market, 30% from their TP on average; 2 (€15.9k) need more than 50%; 8 are older
  than a year; €49.7k tied up on average; a closed ladder took 66 days on average.

### B: 8/13/21%, no limit

- Twice A: €3,200 / 5,200 / 8,400. In €16,800, 42% of the account in one name. From 2023-12-01:
  −€7,925, DD 26.7%.
- From 2024-02-12 the wider 8/5/3 targets hold the third ladder to R2 (150 days, +€435) where A and C
  closed at R1. It re-enters later and lower (64.22 on 2026-02-04, R3 at 37.18), ending with a loss of
  17% on the ladder and −€1,083 in total.
- From 2025-12-03 it is the worst (−€2,588): full size straight into a falling year.
- **Other instruments.** +€6,786 / +€1,355 / −€3,420. Twice A in both directions; Prosus from
  2023-12-01 ends with €17,739 in one R3 ladder and a 10.5% drawdown.
- **Good instruments.** Walmart +€5,085, Siemens +€6,312. Six-instrument sum +€4,522, the highest, with
  the largest single loss (Nike −€11,596).
- **Portfolio.** +€23,672 / +€14,556 / +€53, drawdown 13.7–17.1%, 8 to 10 ladders open. Alphabetical:
  +€23,808 / +€20,605 / +€305. With so few ladders the result is the most sensitive to which ones are
  funded.
- **Top 50.** +€19,820 / +€22,189 / −€4,302, drawdown 10.3–18.3%. Its worst last-year result of all universes.
- **Where the money goes (80 stocks, from 2023-12-01).** 8 ladders open with €69.7k in,
  −10.9% at market, 40% from their TP on average; 1 (€12.3k) need more than 50%; 5 are older
  than a year; €57.3k tied up on average; a closed ladder took 102 days on average.

### C: quarter rungs + R4 safety net

- R1–R3 are half of A: €800 / 1,300 / 2,100, €4,200 in total. R4 alone is €5,400.
- R4's trigger re-anchors from −45% to −54.6% (49.03). It filled at the open, 46.56, on 2026-04-01.
- Before R4 the ladder was €4,200 at an average of 68.28, worth −€1,981 at 36.07. The R4 lot is −€1,217
  on its own. R4 raised the loss from about €2.0k to €3.2k in exchange for a TP at 55.29 instead of 95.59.
- The 15% reserve and the 40 slots never bind with one instrument.
- From 2024-02-12: R4 at 39.85 on 2026-08-17, average 44.37, TP 45.35, 26% above market. This is the
  nearest TP of any run.
- From 2025-12-03: same fills as A at half size, R4 not reached.
- **Other instruments.** +€1,578 / +€289 / −€434. On Prosus the R4 was bought on 2026-11-25 at
  29.82 and brings the bounce needed down to 11%, against 46% for Ref, A and B. Summed over the four
  instruments C loses €3,353, A €3,799.
- **Good instruments.** Walmart +€1,311, Siemens +€1,640. Six-instrument sum −€402: its small R1 earns
  half of A's on the good ones, while its R4 keeps the Nike loss near A's.
- **Portfolio.** +€16,532 / +€16,701 / +€2,917, drawdown 9.2–14.5%. Alphabetical: +€13,048 /
  +€17,050 / +€3,796.
- **Top 50.** +€22,260 / +€18,355 / +€3,268, drawdown 8.6–11.0%, better than on 80 stocks from all three starts
  (by €5,728 / €1,654 / €351). Blocked entries fall from about 5,800 to about 1,100: with 40 ladders
  allowed, 50 stocks nearly fit, so little is left to the funding order.
- **Where the money goes (80 stocks, from 2023-12-01).** 27 ladders open with €60.8k in,
  −9.2% at market, 23% from their TP on average; 2 (€12.7k) need more than 50%; 11 are older
  than a year; €44.3k tied up on average; a closed ladder took 75 days on average.

### A/4

- A's rules with every rung at a quarter: 1 / 1.625 / 2.625% of the basis, €400 / 650 / 1,050 on €40k,
  €2,100 for a full ladder against Ref's €1,600 for its first three rungs.
- Fills, averages and targets are A's. Every euro figure is A's divided by four, within rounding of the
  sizing basis.
- 2023-12-01: −€991 against Ref's −€754. The whole difference is the 31% larger ladder; both are 47%
  under water.
- 2024-02-12: −€446 against −€352. A makes more on the way (three closes, +€199 against two, +€136) but
  the last ladder is larger.
- 2025-12-03: −€87 against −€244. This is a rule difference, not a size one. A's 5% R1 target closes the
  2026-02-04 ladder in 16 days, where Ref's 8% target misses and that ladder becomes the stuck one. A
  re-enters at 55.70 and buys R3 at 32.55.
- At Ref's own €1,600 the three results would be about −€755, −€340 and −€66. Size for size, A is equal
  over the full decline and better from the two later starts.
- **Other instruments.** +€787 / +€145 / −€343 against Ref's +€639 / +€131 / −€303. Over the four
  instruments A/4 sums to −€935 and Ref to −€883: the same result at the same size.
- **Good instruments.** Walmart +€654, Siemens +€817, against Ref's +€468 and +€578. Six-instrument sum
  +€536 against Ref's +€163: at equal size A's 5% R1 target turns over faster (15 closes on Walmart
  against 10).
- **Portfolio.** +€6,374 / +€5,870 / −€726, drawdown 2.6–4.3%. Its limit of 20 open ladders keeps it at
  36–39% of the account, while Ref holds 70 or more ladders and earns twice as much. In a portfolio the
  open limit, not the rung size, sets A's scale.
- **Top 50.** +€5,348 / +€4,796 / −€137. Still below Ref, capped by its 20 ladders.

### C/4

- C's rules at a quarter: €200 / 325 / 525 / 1,350, €2,400 for a full ladder. R1–R3 total €1,050, less
  than Ref's €1,600; R4 is larger than Ref's whole three-rung ladder.
- 2023-12-01: −€799 against Ref's −€754, with €2,400 in at an average of 54.09 and a TP at 55.29. Ref
  has €1,600 in at 68.23 and a TP at 95.52. About the same euros lost, but C/4 needs a 53% bounce to
  get out and Ref needs 165%.
- 2024-02-12: −€351, equal to Ref.
- 2025-12-03: −€43 against −€244, the smallest loss of the three. Same reason as A/4, at half its
  R1–R3 size.
- C/4 is never meaningfully worse than Ref on Nike and is better from one start. Its extra exposure is
  the R4 rung: Ref's R4 was not reached here, C/4's was, in two of three starts.
- **Other instruments.** +€198 / +€72 / −€106, four-instrument sum −€1,029. It earns less than Ref where
  the instrument recovers and loses less on Prosus.
- **Good instruments.** Walmart +€326, Siemens +€407. Six-instrument sum −€296.
- **Portfolio.** +€4,764 / +€5,455 / +€966, drawdown 2.8–4.3%, always at its 40-ladder limit.
- **Top 50.** +€6,426 / +€6,065 / +€1,193, drawdown 2.3–2.9%. With 40 ladders on 50 stocks it earns three quarters of
  Ref's +€8,675 / +€8,044 / +€1,567 at two thirds of its drawdown.

### + SG

- **Rule.** A new R1 needs a score of 4 or more (raw value at or above +0.15) at the signal's close.
  R3 and R4 fill only while the score is 3 or more (raw at or above −0.15) at the previous close. R2 is
  never gated, and a ladder is never closed by the score.
- **Scope.** 80 stocks, one €40k account, 2025-12-01 to 2026-12-03, entries funded by score. Each
  variant is compared with the same run without the gates.
- **Ref.** +€2,142 → +€1,500, drawdown 6.3% → 4.0%, most deployed 89% → 64%. 769 entry signals are
  blocked; closes fall from 194 to 155 and realized profit with them. Six deep rungs are withheld: the
  open ladders end with 1 at R3 instead of 7 at R3 and 1 at R4, €26,700 in instead of €36,700, and
  −€2,208 at market instead of −€2,796.
- **Why it is not a gain.** The gate keeps Nike out, but the largest losers with it are still EssilorLuxottica
  (−€275), BMW (−€224), Mercedes (−€206) and LVMH (−€196): each had a score of 4 or more on the day it was
  bought and fell afterwards. A score of 4 says the last six months were good, not that the next six
  will be.
- **A.** −€1,567 → −€268 with the same drawdown (11.0% → 11.3%). Blocked entries fall from 3,073 to
  1,839, so the account is still full; the change is within the funding-order noise.
- **B.** −€1,104 → −€4,923, drawdown 13.7% → 19.1%: worse with the gates for every B variant. With
  8% first rungs and 10 ladders, the gate concentrates the account in the stocks that had just risen
  most, in a year when those fell.
- **C.** +€356 → +€540, drawdown 9.7% → 11.0%; blocked entries 2,530 → 1,006.
- **With the other changes.** For Ref every combination earns less with the gates than without. The
  gates add most to + M100 on A (+€1,568 → +€3,494, drawdown 14.2% → 7.6%), where the two entry filters
  together empty the queue (3 blocked entries). On C they halve what + M100 and + NR10 earn
  (+€4,834 → +€1,684; +€3,489 → +€922) because the account is left half empty.
- **Quarter sizes.** A/4 −€529 → +€69; C/4 +€1,150 → +€411.
- **Deep-rung gate alone.** It acted on 6 ladder rungs for Ref and at most 7 for any variant. In one
  year few ladders reach R3, so nearly all of the effect comes from the R1 gate.
- **Three starts.** Ref +€9,784 / +€9,238 / +€1,495 against +€11,899 / +€11,402 / +€2,221: 18–33% less, with the drawdown at
  6.0% against 6.4% from 2023-12-01. B is higher from the two early starts (+€26,638 / +€22,116 / −€2,644), on 10
  ladders.
- **Where the money goes (Ref, 80 stocks, from 2023-12-01).** 71 ladders open with €34.5k in,
  −9.7% at market, 36% from their TP on average; 11 ladders (€9.2k) need more than 50% and
  26 are older than a year; €22.4k tied up on average. Without the rule: 73 ladders, €43.4k, −9.5%, 35%,
  5 ladders (€7.8k), 25 older than a year, €26.5k.

### + SG6

- **Rule.** As + SG, but a new R1 needs a score of 6 (raw value at or above +0.7). R3 and R4 still need
  3 or more. Same scope: 80 stocks, 2025-12-01 to 2026-12-03.
- **Ref.** +€2,142 → +€1,500 → +€620 (no gates → + SG → + SG6), drawdown 6.3% → 4.0% → 2.9%, most deployed
  89% → 64% → 40%. 2,109 entry signals are blocked and closes fall from 194 to 98. The gate
  shrinks the book, and at score 6 the return on the money deployed falls as well: about 6%, 6% and 4%
  of the peak amount deployed.
- **The best-scored stocks still lose.** The largest losers are EssilorLuxottica (−€275), BMW (−€224),
  Infineon (−€183), Rheinmetall (−€176) and Nvidia (−€135), all bought at score 6. A score of 6 means a
  stock is at or near its one-year high after a strong six months, so the ladder buys close to the top.
- **A.** −€1,567 → −€268 → −€2,719, drawdown 11.0% → 11.3% → 16.3%. The worst of the three. Blocked entries fall
  to 486, but the 15 ladders it holds are all recent highs: −€9,028 at market on €45,543.
- **B.** −€1,104 → −€4,923 → −€3,403, drawdown 17.8%. Rheinmetall (−€3,905) and EssilorLuxottica (−€2,896) are
  most of the loss.
- **C.** +€356 → +€540 → +€808, drawdown 9.7% → 11.0% → 8.7%. The only rule set that improves at each
  step, by a few hundred euros; only 40 entries are still blocked.
- **With + M100.** The two entry filters together leave almost nothing to buy: Ref closes 3 ladders
  (+€65), A 6 (+€519), with 6–21% of the account used. B + M100 (+€1,259, drawdown 4.8%) is 3 closed
  ladders and 5 open ones.
- **Reading.** Raising the entry score from 4 to 6 moves along the same line as + SG: less money in,
  less drawdown, less profit. It does not select better ladders.
- **Three starts.** Ref +€6,027 / +€5,662 / +€601 against +€11,899 / +€11,402 / +€2,221: about half from the early starts and a quarter over
  the last year, drawdown 4.1% against 6.4% from 2023-12-01, with 334 closes against 542.
- **Where the money goes (Ref, 80 stocks, from 2023-12-01).** 50 ladders open with €23.1k in,
  −12.7% at market, 36% from their TP on average; 9 ladders (€6.5k) need more than 50% and
  12 are older than a year; €13.1k tied up on average. Without the rule: 73 ladders, €43.4k, −9.5%, 35%,
  5 ladders (€7.8k), 25 older than a year, €26.5k.

### + SG3

- **Rule.** Every buy, R1 to R4, needs a score of 3 or more (raw value at or above −0.15): at the
  signal's close for R1, at the previous close for the resting rungs. Same scope as + SG.
- **Ref.** +€2,142 → +€1,704, drawdown 6.3% → 4.0%, most deployed 89% → 57%. Only 386 entry signals are
  blocked (769 with + SG) and 20 rungs are withheld (6 with + SG, which gates R3 and R4 only). The open ladders end with 58 at R1,
  8 at R2 and 1 at R3, against 47, 15, 7 and 1 at R4: €22,900 in instead of €36,700, −€2,242 at market
  instead of −€2,796. Profit per euro of peak deployment rises from about 6% to about 7.5%.
- **Against + SG.** + SG ends at +€1,500 with the same 4.0% drawdown. Lowering the entry bar from 4 to 3
  lets more ladders in; gating R2 as well keeps money out of the ones that turned bad. The second
  effect is the likely source of the saving, since the R3 and R4 gate alone withheld only 6 rungs.
- **Cost.** A withheld R2 leaves the R1 with a far TP. More ladders sit at R1 at the end (58 against 47)
  and 28 fewer close. The rule trades fewer closes for less money in falling stocks.
- **A, B, C.** A −€1,567 → −€1,264, B −€1,104 → −€693, C +€356 → +€893, with drawdowns of 12.4%, 13.1%
  and 9.7%. Small gains, and the first score rule that is not worse for any of them. They still hold
  full accounts (2,220 and 2,642 blocked entries for A and B).
- **With the entry filters.** The largest results of the last year come from this gate combined with
  + M100 or + NR10: A + M100 +€3,578 (drawdown 8.8%), A + M100 + MACD +€3,868 (6.8%), B + M100
  +€3,903 (10.8%), B + NR10 +€4,030, C + M100 +€2,199 (5.7%), A + NR10 +€2,952. B's ladders
  are all at R1 in nearly every B run, so its result is a few trades.
- **With the rung gates.** For Ref the MA gates earn more than without the score gate, the MACD and OB
  gates less (Ref + MA20 +€882 → +€1,115); all stay below Ref + SG3.
- **Three years.** The last-year result does not hold. Ref +€11,899 → +€8,316 / +€11,402 → +€7,807 / +€2,221 → +€1,662 from the
  three starts; drawdown 6.4% → 6.1%, 6.6% → 5.9%, 6.3% → 4.0%. From 2023-12-01 closes fall from 542 to
  470 and realized profit from €16,006 to €12,425, while the open ladders end at the same loss (−€4,107
  → −€4,108) on less money (€43,400 → €32,700). 50 rungs are withheld.
- **Why.** The numbers fit one explanation: most stocks that fell below a score of 3 came back. The
  base bought their R2 and R3 cheaply and sold; the gate left the R1 waiting with a far TP. It is the same failure as
  the MA and MACD rung gates: a rung not bought is a ladder not closed.
- **Nike with the gate.** Still the largest loser, −€463 against −€754. The saving on the stock the rule
  was written for is €291; the cost on the rest is about €3,900.
- **A, B, C over three years.** A +€21,786 → +€13,318 / +€22,369 → +€15,464 / −€4,093 → −€1,190; B +€23,672 → +€17,536 / +€14,556 → +€14,857 / +€53 → −€4,414; C +€16,532 → +€12,584 / +€16,701 → +€10,701 / +€2,917 → +€751.
  Worse from 2023-12-01 for all three. The single large gain (B + M100 from 2024-02-12, +€31,467)
  rests on 13 ladders.
- **Reading.** The gate helps in a year when falling stocks keep falling and costs in the years when
  they recover. The last year was the first kind.
- **Where the money goes (Ref, 80 stocks, from 2023-12-01).** 74 ladders open with €32.7k in,
  −12.6% at market, 45% from their TP on average; 13 ladders (€8.3k) need more than 50% and
  33 are older than a year; €21.7k tied up on average. Without the rule: 73 ladders, €43.4k, −9.5%, 35%,
  5 ladders (€7.8k), 25 older than a year, €26.5k.

### + SG2

- **Rule.** As + SG3 with the threshold at 2 (raw value at or above −0.4) for every rung.
- **Ref.** +€9,173 from 2023-12-01 (no gate +€11,899, + SG3 +€8,316), drawdown 7.0% against 6.4%. 98 entry
  signals blocked, 46 rungs withheld, 487 closes against 542. From 2025-12-03 +€1,632 against +€2,221,
  drawdown 4.6% against 6.3%.
- **Nike gets worse.** −€849 against −€754 without a gate. The likely cause, not checked fill by fill: the gate
  skips rungs while the score is low and buys them later, once it has recovered, at a higher price.
- **A, B, C from 2023-12-01.** A +€19,487, B +€21,817, C +€15,497: each below its ungated run, within
  the funding-order noise for A and B.
- **Reading.** Between + SG3 and no gate on profit, and worse than both on drawdown from the two early
  starts. No reason to prefer it.
- **Where the money goes (Ref, 80 stocks, from 2023-12-01).** 73 ladders open with €36.8k in,
  −11.4% at market, 42% from their TP on average; 10 ladders (€8.7k) need more than 50% and
  30 are older than a year; €23.6k tied up on average. Without the rule: 73 ladders, €43.4k, −9.5%, 35%,
  5 ladders (€7.8k), 25 older than a year, €26.5k.

### + SG1

- **Rule.** As + SG3 with the threshold at 1 (raw value at or above −0.7): only score-0 instruments are
  kept out.
- **Ref.** +€10,917 from 2023-12-01, drawdown 6.4%, the same as without a gate. 79 entry signals blocked,
  19 rungs withheld, 525 closes against 542. From 2025-12-03 +€2,105 against +€2,221, drawdown 5.4%
  against 6.3%.
- **Nike.** −€796 against −€754: still not a saving.
- **A, B, C from 2023-12-01.** A +€21,177, B +€23,158, C +€12,841.
- **Reading.** Almost the base. It removes €1,000 of profit over three years for a drawdown gain that
  appears only in the last year.
- **Where the money goes (Ref, 80 stocks, from 2023-12-01).** 73 ladders open with €41.8k in,
  −10.1% at market, 38% from their TP on average; 8 ladders (€10.8k) need more than 50% and
  27 are older than a year; €25.6k tied up on average. Without the rule: 73 ladders, €43.4k, −9.5%, 35%,
  5 ladders (€7.8k), 25 older than a year, €26.5k.

### + MA20

- 2023-12-01. R2 moves from 77.13 (2024-06-28) to 73.69 (2024-07-30), lower. R3 moves from 56.37
  (2025-04-03) to 57.92 (2025-04-25), higher. The two cancel out: Ref −€757, A −€3,977, B −€7,955.
  C's R4 moves from 46.56 to 44.92 (2026-04-29), so C improves slightly to −€3,053.
- 2024-02-12. The last ladder's R2 waits from 55.74 (2026-03-09) to 44.92 (2026-04-29). That fill
  re-anchors R3 to 34.08. Nike traded at or below it on 9 bars from 2026-10-02 to 2026-11-24, each after
  a close below the average, so R3 (and C's R4) are never bought. Ref, A and C end at R2 with half the
  money or less: −€124, −€509, −€249.
- The gain there comes from the rungs not bought. The average is no better: 52.88 against 51.94 for A.
- B gets worse from 2024-02-12 (−€1,400 against −€1,083). Its second ladder closes a month earlier, so
  it re-enters on 2025-07-21 at 74.02. The 8% R1 target is missed, the gate holds R2 until 44.92, and
  the ungated run's third close (+€435) never happens.
- 2025-12-03. A and C: R2 fills at the same 42.55 three months later, and R3 at 32.55, the low of the
  whole decline, is skipped. Average 46.76 instead of 38.38; the loss goes from −€348 to −€804 (A) and
  from −€173 to −€401 (C). Ref and B: R2 at 44.92 instead of 46.56, R3 at 37.18 skipped; slightly
  better (−€206, −€2,187) with half the money in.
- **Other instruments.** Ref −€52 / +€47 / −€419, A −€177 / +€141 / −€2,029. UnitedHealth is where every
  rung gate fails. The ladder opened 2024-11-13 at 605.87 got its R2 on 2025-02-21 at 439.55 in the base and
  closed a month later; the base then closed four more ladders. With a gate the R2 comes later and higher,
  the TP is not reached, and the ladder is still open two years later. On Prosus the gate skips the R3 at
  33.59 (smaller loss from the two early starts) and from 2025-12-03 delays an R2 past the April 2026
  exit (A −€1,081 against +€372). On McDonald's it never buys the R2 from the 2024 high.
- **Good instruments.** Walmart equal to the base. Siemens Ref +€318 (base +€578), A +€2,062 (+€3,306): the
  gate skipped the R2 at 167.06 on 2025-04-07, which the base sold three days later; the R1 from
  2025-03-17 then stayed open until 2026-01-13, and A ends with seven fewer closes. MA30, MA50 and MACD give the
  same result. Six-instrument sum: Ref −€725, A −€2,655.
- **Portfolio.** Ref +€7,721 / +€7,088 / +€856: a third less than the base from the early starts
  and 60% less over the last year, with 77 fewer closes. A +€17,693 / +€15,568 / −€3,922.
- **Top 50.** Ref +€6,133 / +€5,258 / +€502, 29–68% below the base.

### + MA30

- 2023-12-01. R2 is unchanged at 77.13: the close before the 2024-06-28 gap was above the 30-day
  average, so the limit was live. R3 fills at 59.69 (2025-05-08), 3.3 above the ungated fill. Ref, A and
  B lose 4% more: −€783, −€4,112, −€8,224. C's R4 fills at 43.89 (2026-05-21), the lowest R4 of the four,
  so C is at its best: −€3,018.
- 2024-02-12. Same shape as MA20 with R2 at 43.89 on 2026-05-21: Ref −€115, A −€459, C −€224,
  B −€1,299. These are the smallest losses from this start.
- 2025-12-03. A and C are identical to MA20 (−€804, −€401). Ref and B buy R2 at 43.89 and skip R3:
  −€197, −€2,088.
- **Other instruments.** Ref −€90 / +€49 / −€424, A −€384 / +€154 / −€2,055. Same mechanism as + MA20.
- **Good instruments.** As + MA20. Six-instrument sum: Ref −€774, A −€2,960.
- **Portfolio.** Ref +€7,447 / +€7,039 / +€878. A +€16,443 / +€15,285 / −€3,816.
- **Top 50.** Ref +€5,837 / +€5,175 / +€523.

### + MA50

- 2023-12-01. R3 fills at 61.17 (2025-05-21), the highest R3 of any run, so A and B are at their worst:
  −€4,173, −€8,347. C's R4 fills at 47.11 (2026-05-29), also its worst: −€3,352.
- Ref is the special case. The high R3 fill re-anchors R4 to −67%, a price of 35.67, and it fills on
  2026-11-17. The ladder reaches €2,900, the average drops to 49.34 and the loss is 27% of the ladder,
  but in euros it is unchanged (−€780). This is the R4 the ungated Ref missed by 3%.
- 2024-02-12. R2 at 47.11 (2026-05-29) and R3 at about 36.3 (2026-11-17). Unlike MA20 and MA30 the
  whole ladder is bought again, but much lower: average 43.6 against 51.9. A −€590 with €8,588 in,
  Ref −€140, C −€289. B −€1,578, its worst.
- 2025-12-03. Ref and B buy R2 at 47.11 and R3 at 37.73 (2026-10-21), about the same as ungated
  (−€260, −€2,755). A and C are identical to MA20.
- The slower the average, the later and higher the gated fill after a bounce. On Nike that hurts R3 in
  the 3y run and helps only when it delays a rung into a later, lower leg.
- **Other instruments.** Ref −€116 / +€32 / −€431, A −€516 / +€61 / −€2,095. Same mechanism as + MA20.
- **Good instruments.** As + MA20. Six-instrument sum: Ref −€909, A −€3,417.
- **Portfolio.** Ref +€7,867 / +€7,430 / +€617. A +€15,974 / +€15,761 / −€3,165.
- **Top 50.** Ref +€5,887 / +€5,114 / +€402.

### + MACD

- **Rule.** Same gate mechanics as the MA gates, with a different condition: an R2+ buy limit is live on
  a bar only when the MACD histogram at the previous close is zero or above. MACD is the app's own
  (`web/indicators/macd.js`): 13 / 34 / 9 on the typical price, SMA-seeded.
- The histogram measures whether the fall is speeding up or slowing down, not where the price is. It
  turns positive while the price is still under its averages, so this gate reopens earlier in a bounce
  than the MA gates and also during a slow grind lower.
- 2023-12-01. R2 moves from 77.13 to 73.25 (2024-07-24) and R3 from 56.37 to 57.48 (2025-04-23). The two
  cancel out: A −€3,950, B −€7,900. C's R4 fills at 46.38 (2026-04-17): −€3,175.
- Ref is the special case again. The R3 fill re-anchors R4 to −70.4%, a price of 31.98. Nike's low on
  2026-10-02 was 31.97, so R4 filled by one cent, with the gate open. The ladder reaches €2,900 at an
  average of 45.19, and the loss falls to −€585. A slightly shallower low and this row equals Ref.
- 2024-02-12. The first two ladders close earlier than the base (2024-09-20 and 2025-06-27), for about
  the same profit.
  The last ladder's R2 waits from 55.74 to 46.38 (2026-04-17) and R3 from 44.90 to about 35.5
  (2026-09-30). All rungs are bought, at an average of 42.9 against 51.9, so the ladder is 16% under
  water instead of 31%: Ref −€124, A −€508.
- C ends at R3 there with €4,245 in. The low R3 fill re-anchors R4 to about 30.5, under Nike's low, so
  the €5,454 safety-net rung is never bought: −€248 against −€1,415.
- B is worse from 2024-02-12 (−€1,407 against −€1,083), for the same reason as under MA20: it re-enters
  on 2025-07-21 at 74.02, misses the 8% R1 target, and loses the base's third close (+€435).
- 2025-12-03. A and C: R2 fills at the same 42.55 a month later (2026-05-11), and R3 at 32.55 on
  2026-10-02 is still bought, because the histogram was not negative the day before. Result identical
  to the base. This is the run where the MA gates skipped that rung and doubled the loss.
- Ref and B from 2025-12-03: R2 at 46.38 and R3 at 36.34 (2026-09-29), slightly better than the base
  (−€225, −€2,382).
- Against the MA gates: the same gain from 2024-02-12 with the whole ladder bought lower, and no penalty
  from 2025-12-03. Against the base over the full decline: no change, since every rung is still bought.
- **Other instruments.** Ref −€22 / +€165 / −€303, A −€17 / +€757 / −€1,424. "Never worse than the base"
  does not hold outside Nike. On UnitedHealth A falls from +€1,467 to €0 from 2023-12-01: R2 of the
  2024-11-13 ladder moves from 2025-02-21 at 439.55 to 2025-04-17 at 462.88, R3 follows at 297.97, and the
  ladder (€8,461) is still open, 32% below its TP. On McDonald's it is equal or better (a lower R2 from
  2025-12-03). On Prosus it changes nothing for Ref, A and B and costs C its R4.
- **Good instruments.** Walmart equal; Siemens as + MA20. Six-instrument sum: Ref −€308, A −€790,
  B −€5,186, each worse than its base.
- **Portfolio.** Ref +€8,088 / +€7,752 / +€1,377, a third below the base, with a higher drawdown
  (7.8%). A +€23,127 / +€17,772 / −€2,060 and B +€24,676 / +€21,620 / −€617 are within the funding-order
  noise.
- **Top 50.** Ref +€6,519 / +€5,686 / +€864, 25–45% below the base. C +€14,370 / +€14,127 / +€3,257, below its base from the two early starts.

### + OB

- **Rule.** Same gate mechanics as the MA gates. An R2+ buy limit is live on a bar only when the
  previous close is at or below the upper limit of at least one valid demand Order Block. Valid means
  the zone is still open: no close has broken the swing that produced it. A close under the zone's own
  low still counts while the zone is open. R1 is not gated: it opens on the entry score alone, on the
  same dates and prices as the base.
- Zones come from the app's `obZones` (pivot 3 bars, 50-point confirmation), recomputed for every bar
  from the 420 bars up to it, the window the screener uses. Nothing later than the bar is read.
- The gate is rarely open: 93 of 754 bars from 2023-12-01, 81 of 706 from 2024-02-12, 9 of 252 from
  2025-12-03. In a decline, demand zones form in a bounce and are broken on the next leg down, so the
  open windows sit just under bounce highs: 80.47–83.12 in October 2024, 75.86–77.99 in March–April
  2025, 41.81–43.20 in June 2026.
- 2023-12-01. R2 fills at 82.40 (2024-10-03) instead of 77.13, and R3 at 66.59 (2025-03-21) instead of
  56.37. The average is 76.76 against 68.28. A −€4,453 and B −€8,905, the worst full-decline result of
  any variant.
- Ref also buys R4, at 41.09 on 2026-06-25, taking the ladder to €2,900: −€1,007 against −€754.
- C is the exception and the only profitable run in this ADR. With R3 already bought at 66.59, R4
  (€5,400) fills at 56.37 on the 2025-04-03 gap, while the March–April zone is open. The average is
  63.78 and the fixed 2% TP is 65.20. The June 2025 earnings jump reaches it: the ladder closes on
  2025-06-27 for +€814. Two R1 closes follow, then a ladder from 74.25 that ends at R2. Total +€268.
- That profit depends on one sequence: a gate window that happened to span the April 2025 gap, and a
  bounce two months later that reached the fixed 2% target.
- 2024-02-12. The gate does the opposite. The first ladder's R2 waits from 2024-06-28 until 2024-10-31
  (same 76.05), so the ladder is still at R1 during the September 2024 bounce and its TP is not reached.
  It never closes. All four bases hold one ladder for the whole period: Ref −€742, A −€3,900,
  B −€7,799, C −€2,826, against −€352, −€1,819, −€1,083, −€1,415.
- 2025-12-03. R2 fills in June 2026 near 43 and R3 is never bought. Ref and B lose a little less
  (−€189, −€2,005); A and C lose more than twice as much (−€795, −€397), as with the MA gates.
- A demand zone on a persistent decliner marks where the last bounce started, not where the fall ends.
  Gating on it moves the rung buys up toward the bounce highs.
- **Other instruments.** Ref −€167 / −€32 / −€643, A −€786 / −€269 / −€1,572. Worse than the base on all
  three for Ref, A and B. C stays close to its base on UnitedHealth (+€1,554) because the R4 gets it out.
- **Good instruments.** Equal to the base on both. Six-instrument sum: Ref −€1,734, A −€5,831; C +€670.
- **Portfolio.** Ref +€10,274 / +€9,178 / +€1,937, 13–20% below the base. B +€39,114 / +€25,880 /
  −€2,390 is the highest portfolio result from the two early starts and negative from the last; with 11
  ladders it rests on a few of them.
- **Top 50.** Ref +€7,577 / +€6,698 / +€1,342, 13–17% below the base. B + OB's lead on 80 stocks is gone
  (+€22,889 / +€22,510 / −€4,426), which confirms it was a funding-order effect.

### + OBT

- **Rule.** R1 and R2 as in + OB. R3 and deeper ignore the % trigger and the gate. Each rests as a buy
  limit at the upper limit of a valid demand OB that lies below the previous rung's fill, using the
  zones known at the previous close. It fills when a bar trades into that zone, at the lower of the
  open and the zone's upper limit. With several such zones the highest one is used.
- The condition "below the previous fill" is needed. Without it the rung fills the next day in the zone
  the previous rung was bought in.
- 2023-12-01. After R2 at 82.40 (2024-10-03), R3 fills at 79.56 on 2024-10-24 (zone 77.55–79.56) and
  R4 at 73.84 on 2025-01-02 (zone 72.71–73.84). The ladder is complete in three months, between 108 and
  74.
- Ref: €2,900 in at an average of 79.44, 55% under water: −€1,583, twice the base. A and B (three rungs):
  average 84.72, −€4,824 and −€9,647. These are the worst results of any variant.
- C: the same four fills put €9,600 in at 78.23. The fixed 2% TP is 79.97, and the February 2025 bounce
  reaches it: closed 2025-02-24 for +€192. A second ladder (78.41, then R2 at 56.37 on the April gap)
  closes on 2025-06-27 for +€200. After two R1 closes the last ladder ends at R2. Total −€148, max DD
  3.0%.
- 2024-02-12. Ref −€1,525, A −€4,535, B −€9,071: one ladder from 99.54, complete by March 2025 above
  73. C closes that ladder at R4 on 2025-07-07 (+€192) and ends −€346, with a max DD of 7.5% while it
  held €9,600 through the April 2025 low.
- 2025-12-03. Identical to + OB for all four bases. After R2 near 43 no lower valid zone is touched, so
  R3 is never bought.
- Each half on its own, Ref from 2023-12-01: R3 on touch alone −€1,082 (R3 at 79.56, R4 at 41.27 on its
  % trigger); R4 on touch alone −€1,062 (R4 at 43.20 instead of 41.09). Both are worse than + OB
  (−€1,007).
- A stricter reading was also run: the rung needs its % trigger and an OB touch on the same bar. For Ref
  from 2023-12-01 it equals + OB. From 2024-02-12 it is better than + OB (Ref −€586, A −€3,080,
  B −€6,160, C −€1,540) but still worse than every base. It has no rows.
- Valid demand zones on a decliner are stacked a few percent apart under the last bounce. As rung
  triggers they remove the spacing that the % triggers give. Only a ladder with a small fixed target
  (C) gets out, and it does so while carrying its full size.
- **Other instruments.** Ref −€778 / −€32 / −€1,326, B −€2,463 / −€348 / −€9,406. The worst change on
  every instrument. B on Prosus from 2025-12-03: −€4,040 against +€358.
- **Good instruments.** Equal to the base on both. Six-instrument sum: Ref −€4,387, A −€7,773; C +€444.
- **Portfolio.** Ref +€8,938 / +€7,656 / −€537 with a 10% drawdown: the deep rungs fill early, the
  account runs out of cash and 85 to 98 entries are blocked. It is the only change that makes Ref lose
  money over the last year.
- **Top 50.** Ref +€6,354 / +€5,481 / −€62 with twice the base drawdown (8.4%).

### + M100

- **Rule.** A new ladder (R1) is not opened on a bar where the 100-day average of closes is above its
  value 10 bars earlier. R2 and deeper are not gated. This reads "MA100 > MA100 shifted by 10" as a
  rising average, and blocks on it.
- The opposite reading (block while the average is falling) was run on all rungs and is clearly worse:
  no trades at all from 2025-12-03, and −€784 to −€8,239 from 2024-02-12. It has no rows.
- Gating all rungs on the rising average gives the same 12 results as gating R1 only. The effect is
  entirely in R1.
- Nike's MA100 was rising on 162 of 754 bars: until 2024-01-04, 2024-01-22 to 2024-03-13, December 2024,
  a few days in July 2025, and 2025-08-07 to 2025-11-18.
- 2023-12-01. The 2023-12-22 entry at 108.04 is blocked; R1 opens on 2024-01-08 at 103.62. R2 and R3 are
  unchanged (77.13, 56.37). Losses within 1% of the base.
- 2024-02-12. The first entry moves from 2024-03-04 to 2024-03-19 (99.96); the first two ladders close
  as in the base. Then the gate blocks 16 entry signals between August and November 2025, including the
  ones at 74.90 and 74.25 that became the base's stuck ladder. The next ladders open at 60.00 and 64.22
  (two R1 closes) and at 55.70, bought down to 32.55 and only 6% under water at the end.
  A +€363, C +€183.
- Ref and B do not get this. Ref's second ladder closes on 2025-07-07 and it re-enters on 2025-07-21 at
  74.02, during a short window when the average was falling again; that ladder is the stuck one. B loses a
  winner: the base made +€435 on the ladder it opened in August 2025, and the gate replaces it with one
  R1 close of +€265. B ends −€1,241 against −€1,083.
- 2025-12-03. The average fell all year, the gate never closes, and the results equal the base.
- The gain is one episode: a three-month rally that the base bought into. Whether a rule set benefits
  depends on whether it happened to be flat when that rally began.
- **Sensitivity.** The gate was rerun with averages of 50, 100 and 200 days and shifts of 5, 10 and 20
  bars: nine settings, of which MA100 / 10 is the one in the tables. The result does not survive.
- A from 2024-02-12 (base −€1,819): MA100 with shift 5 / 10 / 20 gives −€3,926 / +€363 / +€522. With
  shift 5 the first entry moves to 2024-03-11 at 101.08 and that ladder never closes. MA50 gives
  −€1,372 / −€1,556 / −€1,294. MA200 equals the base at every shift.
- B from 2024-02-12 (base −€1,083): −€3,880 to −€2,888 with MA50, −€7,851 / −€1,241 / −€931 with MA100,
  +€816 to +€929 with MA200.
- From 2023-12-01 the outcome depends on whether the setting blocks the December 2023 entry and the
  ones that follow. MA100 / 20 and MA50 / 5 or 20 do, the first ladder starts lower and later, and A
  ends between −€1,294 and +€522 instead of −€3,962. The other settings change nothing.
- From 2025-12-03 MA100 never blocks. MA50 / 10, MA50 / 20 and the MA200 settings change the entries:
  Ref goes from −€244 to between −€47 and −€71 and B from −€2,588 to between −€511 and −€762. A and C
  are unchanged or slightly worse, except with MA200 / 20 (+€472 and +€235).
- Across the nine settings A's full-decline result runs from −€3,965 to +€522 and B's from −€7,930 to
  −€931. The gate is a way of changing which entries are taken. On one instrument that is the same as
  changing the start date, and the start date is what decides the result.
- **Other instruments.** Ref +€251 / +€175 / +€177, A +€1,397 / +€361 / +€1,117, B +€3,101 / +€1,826 /
  +€1,850, C +€696 / +€181 / +€558. Better than the base on McDonald's (it skips the 2024-01-10 entry
  that never closes) and on Prosus (it skips the 2025-11-26 entry at 55.40). On UnitedHealth it keeps
  less than half the profit: it blocks 94 signals, among them ladders that closed. Four-instrument sum:
  Ref −€743 (base −€883), A −€1,050 (−€3,799), B −€4,931 (−€6,875), C −€1,741 (−€3,353). The sensitivity
  to the average and the shift was measured on Nike only.
- **Good instruments.** A rising MA100 is the normal state of a good stock, so the gate blocks most
  entries (98 to 112 on Walmart from 2023-12-01). Walmart: Ref +€144 (base +€468), A +€1,024 (+€2,638).
  Siemens: Ref +€291, A +€1,304. Six-instrument sum: Ref −€308, A +€1,278, B −€234, C −€580, each worse
  than its base.
- **Portfolio.** Ref +€6,574 / +€6,430 / +€1,492: about half the closes (269 against 542) and
  45% less profit, at a lower drawdown (5.0%). For A, B and C it cuts blocked entries from about 8,000 to
  about 1,600 and, with + M100 + MACD, is the only change that turns A's last year positive (+€1,277). B +€28,415 / +€18,594 /
  +€1,780 is above its base from all three starts.
- **Top 50.** Ref +€4,611 / +€4,567 / +€1,158, about half the base from the early starts. A +€18,443 / +€16,619 / +€4,229:
  again, with + M100 + MACD, the only positive last year for A.

### + M100 + MACD

- **Rule.** R1 as in + M100. R2 and deeper as in + MACD: the buy limit is live only after a close with
  the MACD histogram at zero or above.
- 2023-12-01, Ref. R1 at 103.62 and R2 at 73.25 give an average of 82.30 and, after nine periods, a
  TP of 90.52. The September 2024 bounce peaked at 90.62: the ladder closes on 2024-09-26 for +€72. A
  second ladder (83.10 / 59.00) closes on 2025-06-27 for +€72. The third (74.02 / 46.38 / 35.57) is open
  at −16%. Total −€110 against −€754.
- That close was made by 10 cents. A has the same two fills but slightly different rung proportions, so
  its TP is 90.70; it misses by 8 cents, the ladder stays open and rides to R3: −€3,956. B and C likewise
  (−€7,912, −€3,179). Over the full decline the combination is a real change only for Ref, and a
  fragile one.
- 2024-02-12. Ref −€125 (as + MACD). A +€419 and C +€210: the MACD gate closes the second ladder a month
  earlier, which lets in one more R1 close in July 2025 before the entry gate shuts, and the last ladder
  is the same low one as in + M100. B −€1,415 (as + MACD).
- 2025-12-03. Equal to + MACD: Ref −€225, A −€348, B −€2,382, C −€173.
- Against the base: Ref is better from all three starts; A and C are better or equal; B is worse from
  2024-02-12. It still leaves A, B and C with the full loss when the ladder is opened near the top.
- **Sensitivity.** With the same nine settings of the entry gate, the full-decline result for A runs
  from −€3,956 to +€578 and for B from −€7,912 to −€1,264. Every MA50 setting and MA100 / 20 block the
  December 2023 entry and give Ref about −€110 to −€130, A −€540 to −€710 or better, C −€270 to −€350
  or better. MA100 / 5 and all MA200 settings leave the full loss in place. The setting in the tables
  (MA100 / 10) is in the middle: it helps Ref and nothing else.
- From 2024-02-12 the combination is stable for Ref (−€112 to −€135 in the six MA50 and MA100 settings)
  and not for A (−€789 to +€578).
- **Other instruments.** Ref +€187 / −€35 / +€177, A +€1,261 / +€361 / +€1,117, B +€2,402 / −€366 /
  +€1,850. Four-instrument sum: Ref −€131, the best Ref result; A −€1,146; B −€7,823, worse than its
  base; C −€1,773. On McDonald's the MACD gate keeps Ref and B from buying an R2 at 232.20 that the entry
  gate alone bought.
- **Good instruments.** Same as + M100 on both. Six-instrument sum: Ref +€304, better than its base
  only through Nike; A +€1,182, B −€3,126, C −€612.
- **Portfolio.** Ref +€6,134 / +€5,620 / +€941, about half the base. A +€18,805 / +€17,919 /
  +€1,563.
- **Top 50.** Ref +€4,259 / +€3,769 / +€602. A +€13,127 / +€13,820 / +€3,206.

### + PL20

- **Rule.** Each instrument has a size factor that starts at 1. At every buy (R1 or a rung) the
  instrument's P/L up to the previous close is compared with its own 20-day average. Below it, the
  factor is multiplied by 0.7; above it, by 1.1, never past 1. The buy is the base amount times the
  factor. P/L is realized profit plus the open ladder at market.
- **P/L or equity.** On Nike alone the two give the same signal: account equity is €40k plus Nike's P/L.
  Instrument P/L is the one to keep, because account equity would mix in every other name.
- A rung fills while the price is falling, so the P/L is almost always in a downtrend at a rung buy. In
  practice the rule is R2 ×0.7, R3 ×0.49, R4 ×0.34. The +10% step only acts at an R1 that follows a
  profitable close.
- 2023-12-01. Factors 1 / 0.7 / 0.49 (C: also 0.34 on R4). Same fill prices as the base. Money in falls
  from €1,600 to €1,042 (Ref), €8,400 to €5,478 (A), €16,800 to €10,956 (B), €9,600 to €4,591 (C). Loss:
  −€527, −€2,776, −€5,552, −€1,805.
- The cost is the average: 73.1 against 68.3, because less is bought low. The ladder is 51% under water
  instead of 47%, and the TP moves from 95.6 to 102.4.
- 2024-02-12. That higher TP is decisive. The base closes its first ladder (99.54 / 76.05) at about 90
  on 2024-09-26. With R2 at ×0.7 the TP is above that bounce, the ladder stays open for the whole
  period and rides to R3 (Ref to R4 at 32.55, C to R4). No closes, and −€468 / −€2,718 / −€5,436 /
  −€1,776: worse than the base for all four, five times worse for B.
- 2025-12-03. The R1 closes are unchanged; the last ladder is 1 / 0.7 / 0.49. Ref and B lose less
  (−€198, −€2,105). A and C lose more (−€461, −€230): their R3 at 32.55 was the best buy of the decline
  and it is halved.
- **Other instruments.** Ref +€329 / +€82 / −€377, A +€1,821 / +€325 / −€670. About half the base profit
  on UnitedHealth and McDonald's, because the buys are smaller. On Prosus A and C lose less; Ref and B
  lose more, because a smaller R2 misses the April 2026 close.
- **Good instruments.** Walmart equal. Siemens slightly lower (Ref +€486, A +€2,988). Six-instrument sum:
  Ref −€205, A +€1,147.
- **Portfolio.** Ref +€9,914 / +€9,116 / +€1,381, 17–38% below the base. A +€20,390 / +€15,273 / −€751.
- **Top 50.** Ref +€7,156 / +€6,596 / +€1,032, 18–34% below the base.

### + PL30

- Same rule as PL20 with a 30-day average. PL50 was also run and gives the same result as PL30 in all
  12 runs, so it has no rows.
- 2023-12-01. Factors 1 / 1 / 0.7 (C: 0.49 on R4). At the close before the 2024-06-28 earnings gap,
  Nike's P/L was below its 20-day average but not below its 30-day one, so R2 stays full size. Money in:
  €1,360, €7,140, €14,280, €6,216. Loss: −€668, −€3,509, −€7,017, −€2,350. Average 70.9.
- 2024-02-12. Because R2 is full size, the first ladder closes on 2024-09-26 as in the base. The second
  ladder's R2 is ×0.7 and still closes, on 2025-07-28. The factor then climbs 0.7 → 0.77 → 0.85 at the
  next two R1 buys and falls again on the way down. The last ladder is about half the base size:
  A −€910 with €4,721 in, Ref −€165, C −€599.
- B −€1,828 is worse than its base (−€1,083). Its third ladder's smaller R2 lifts the TP above the
  January 2026 bounce where the base closed for +€435.
- 2025-12-03. Identical to PL20.
- The 20- and 30-day versions differ by one reading on one day, and that decides whether the first
  ladder closes or stays stuck for two years. The rule is sensitive to the window in a way the results
  for a single start do not show.
- Ref + PL30 loses less than its base from all three starts (−€668 / −€165 / −€198 against
  −€754 / −€352 / −€244). The only other combination that does is Ref + MACD.
- **Other instruments.** Ref +€335 / +€82 / −€377, A +€1,851 / +€325 / −€644. As + PL20.
- **Good instruments.** As + PL20 on both. Six-instrument sum: Ref −€37, A +€2,278, B −€337, C +€559. It
  is ahead of the base for A and C and behind for Ref and B.
- **Portfolio.** Ref +€9,698 / +€9,338 / +€1,375. A +€18,771 / +€17,550 / −€628.
- **Top 50.** Ref +€7,143 / +€6,580 / +€1,029. C +€21,277 / +€15,359 / +€2,398, close to its base.

### + PL30 + MACD

- **Rule.** Both changes at once: the size factor of + PL30 on every buy, and the MACD histogram gate
  on R2 and deeper.
- The two interact. The MACD gate moves R2 from the 2024-06-28 gap to 2024-07-24, and by then Nike's
  P/L is under its 30-day average, so R2 is ×0.7 where + PL30 alone left it full. From 2023-12-01 the
  factors are 1 / 0.7 / 0.49 (0.34 on R4), as in + PL20.
- 2023-12-01. Ref −€466 with €1,488 in: R4 fills at 31.98 as in + MACD, at ×0.34 (€446). A −€2,756,
  B −€5,512, C −€1,790. The loss is 30–44% under the base. The average is higher (72.6 against 68.3).
- 2024-02-12. Unlike + PL20, the first ladder still closes: the gated R2 at 73.25 is low enough that
  the TP stays under the September 2024 bounce even at ×0.7. Later ladders shrink (the factor is 0.77
  on the second ladder and 0.59 on the third) and their rungs are bought low. Ref −€38, A −€256,
  B −€442, C −€126: all four better than the base.
- B is better than its base here (−€442 against −€1,083). Apart from + NR10 it is the only change that
  improves B from this start. Its last ladder holds €6,660 instead of €17,588.
- 2025-12-03. Ref −€188 and B −€2,001, better than the base. A −€461 and C −€230, worse: the R3 at
  32.55 is bought at ×0.49.
- It trades less money for a higher average everywhere. On Nike that is the right trade in 10 of 12
  runs. The two losses are the runs where the deep rung was the bargain.
- **Other instruments.** Ref −€126 / +€105 / −€375, A −€569 / +€449 / −€644. It inherits the MACD
  gate's stuck ladder on UnitedHealth. "Better in 10 of 12 runs" was a Nike result.
- **Good instruments.** Walmart equal; Siemens as + MACD. Six-instrument sum: Ref −€302, A +€463.
- **Portfolio.** Ref +€7,849 / +€7,484 / +€930. A +€17,954 / +€15,478 / −€3,212.
- **Top 50.** Ref +€6,054 / +€5,266 / +€637.

### + DH30

- **Rule.** R3 and deeper are bought at half size when the ladder, valued at the rung's fill price, is
  30% or more under water. R1 and R2 are never changed.
- A 40% threshold was run first and never triggers on Nike: at every deep-rung fill the ladder is
  23–35% under water. It equals the base in all 12 runs and has no rows.
- At 30% the condition is met four times. From 2023-12-01: R3 on 2025-04-03 (ladder −35%) for all four
  bases, and C's R4 on 2026-04-01 (−37% after the halved R3). From 2025-12-03: A's and C's R3 at 32.55
  (−30.4%).
- 2023-12-01. Ref −€610 (€1,200 in), A −€3,206, B −€6,412, C −€2,211 with R3 and R4 both halved. The
  average rises from 68.3 to 73.4.
- 2024-02-12. Never triggers; the deep rungs fill with the ladder 23–29% under water. Equal to the base.
- 2025-12-03. A −€576 and C −€287, worse than the base: the halved rung is the one at the low. Ref and
  B miss the threshold by under 2 points and equal the base.
- The rule only acts when the ladder is already a disaster, which on Nike is one ladder, and it is
  blind to whether the rung is cheap.
- **Other instruments.** Identical to the base on all three. No ladder was 30% under water at an R3
  fill, so the rule never acted. It costs nothing where it is not needed.
- **Good instruments.** Equal to the base on both. Six-instrument sum: Ref +€307, A +€2,673, B +€6,035,
  C +€471. The whole difference to the base is Nike.
- **Portfolio.** Ref +€12,162 / +€11,521 / +€2,040, against +€11,899 / +€11,402 / +€2,221: the
  only change that is not clearly worse than Ref. It puts €3,650 less into the open ladders from
  2023-12-01. B +€24,717 / +€16,621 / +€53 is at or above its base from all three starts.
- **Top 50.** Ref +€8,740 / +€8,052 / +€1,553, level with the base (+€8,675 / +€8,044 / +€1,567). Few ladders in the
  top 50 go deep enough for it to act.
- **Combined with the other changes.** + DH30 was added to each of the 12 other changes for all six
  rule sets (A/4 and C/4 were given every change for this). The combinations have no rows; the numbers
  below are the six-instrument sum over three starts, without → with + DH30.
- On the base, + M100, + PL20, + PL30 and + NR10 it is worse on none of the six instruments, for every
  rule set. Ref: + M100 −€308 → −€164, + PL20 −€205 → −€83, + PL30 −€37 → +€70, + NR10 −€64 → −€8.
  A: + M100 +€1,278 → +€1,575, + PL20 +€1,147 → +€1,776, + PL30 +€2,278 → +€2,696, + NR10 −€2,753 →
  −€2,456. B: + M100 −€234 → +€1,278, + PL20 −€2,538 → −€994, + PL30 −€337 → +€783, + NR10 −€495 → +€85.
  C: + M100 −€580 → +€177, + PL20 −€86 → +€646, + PL30 +€559 → +€1,065, + NR10 −€2,593 → −€1,834. The
  whole gain is Nike.
- On a rung gate (+ MA20/30/50, + MACD, + OB, + OBT, and the two MACD pairs) it is worse on one or two
  instruments for Ref, A, B and A/4, and their sum falls on six of the eight (only + MA30 and + OB gain):
  Ref + MACD −€308 → −€421, Ref + M100 + MACD +€304 → +€294, A + MACD −€790 → −€1,188, A + M100 + MACD
  +€1,182 → +€721, A + PL30 + MACD +€463 → +€79, B + MA50 −€9,849 → −€11,165. Likely cause, not checked
  per ladder: a gate delays the deep rung to a lower fill, and halving it gives up the cheapest buy.
  For C and C/4 only + OBT falls (C + OB +€670 → +€1,254, C + MACD −€1,583 → −€1,180).
- Best six-instrument sum per rule set with + DH30: Ref base +€307, A + PL30 +€2,696 (base +€2,673),
  B base +€6,035, C + OB +€1,254 (base +€471), A/4 + PL30 +€672 (base +€669), C/4 + PL30 + MACD +€467
  (base −€79).
- 80-stock portfolio, Ref, without → with + DH30. From the two early starts it adds up to €304 to every
  change except + OB (+€10,274 → +€10,220 from 2023-12-01), + OBT (+€8,938 → +€8,217 / +€7,656 → +€7,058)
  and + M100 + MACD (−€66 twice). Over the last year it costs up to €343 (base −€181, + NR10 −€309, + OBT −€343) and
  gains only on + PL20, + PL30 and + PL30 + MACD (+€78 to +€97).
- No Ref combination with + DH30 reaches Ref + DH30 alone (+€12,162 / +€11,521 / +€2,040). The nearest
  are + OB (+€10,220 / +€9,189 / +€1,688) and + PL20 (+€10,076 / +€9,254 / +€1,459). Ref + M100 + DH30
  earns +€6,823 / +€6,535 / +€1,385 at a 4.1–4.8% drawdown.
- Top 50, Ref: every combination moves by under €120, except + OB (−€258 / −€155 / 0) and + OBT (−€620 /
  −€620 / 0).
- A, B and C on the portfolios: no pattern. Adding + DH30 moves a result by up to about €9,100 in either
  direction (top 50: A + OB +€20,297 → +€11,226, B + NR10 +€31,119 → +€21,972; 80 stocks: C + M100 + MACD
  +€9,046 → +€12,486), which is the funding-order noise, not the rule.

### + NR10

- **Rule.** After a ladder on the instrument closes, no new R1 is opened until a signal comes with the
  close at least 10% below that exit price. The reference is always the most recent exit. Rungs are not
  affected.
- 2023-12-01. No effect: the only ladder never closes, so there is no exit to measure from.
- 2024-02-12. All four bases end in profit: Ref +€81, A +€250, B +€827, C +€126. After the first
  ladder closes at about 90, the re-entry moves from 83.10 to 80.83. After the second closes at about
  70, every entry in the 74–75 area is blocked, which removes the base's stuck ladder. The next entries
  are at 61.89 (and 60.00 for Ref and B), closed at R1, then 55.70 with rungs at 42.55 and 32.55, ending 6% under water.
- 2025-12-03. After the R1 close at 63–65, the 2026-02-04 entry at 64.22 is blocked. Ref and B gain
  (−€71, −€762 against −€244, −€2,588), because that ladder was their stuck one. A and C lose a little
  (−€427, −€213), because for them it was a quick +€80 and +€40 close.
- Distance matters. At 5%: from 2024-02-12 Ref −€349, A −€1,351, B −€3,843, C −€832. Fewer entries
  are blocked, and B is far worse than its base (−€1,083). At 20%: Ref −€24,
  A +€617, B −€285, C +€308, and A and C hold nothing at the end.
- The rule has no expiry. On an instrument that recovers after an exit and never falls 10% below it,
  the ladder would never reopen. That cannot show on Nike and has to be settled before a wider test.
- **Other instruments.** Ref +€301 / +€16 / +€99, A +€1,187 / +€93 / −€647, B +€3,335 / +€169 /
  +€1,035, C +€593 / +€46 / −€323. It blocks most re-entries (144 on Prosus from 2023-12-01), so it takes
  less than half the profit on UnitedHealth and little on McDonald's, and it avoids the stuck Prosus
  ladder for Ref and B. Four-instrument sum: Ref −€328, A −€3,506, B −€3,321, C −€2,969, each better than
  its base.
- **Good instruments.** On a rising stock the price rarely falls 10% below the last exit, so almost
  nothing is bought again: 1 or 2 closes per run and 145 signals blocked on Walmart. Walmart: Ref +€120,
  A +€400. Siemens: Ref +€144, A +€353. Six-instrument sum: Ref −€64, A −€2,753, B −€495, C −€2,593, each
  worse than its base.
- **Portfolio.** Ref +€3,591 / +€3,491 / +€1,618: 137 closes against 542 and 70% less profit, with
  39–47% of the account used at most. C +€3,145 / +€7,954 / +€1,827. It leaves most of the account idle.
- **Top 50.** Ref +€2,371 / +€2,872 / +€677 with a drawdown under 3% and at most 31% of the account
  used. B + NR10 +€35,949 / +€31,119 / −€5,067 is the highest result from the two early starts and among the lowest
  from the last; with 4 to 10 ladders it is a few trades.

### + ST

- **Rule.** A new ladder (R1) opens only on a bar where the swing structure's trend is up. R2 and
  deeper are not gated. The structure is the OB indicator's (`computeSwingStructure`, pivot 3 bars,
  50-point confirmation), recomputed for every bar from the 420 bars up to it. An unknown trend reads
  as allowed. ADR 0003 holds the measurements that prompted the test.
- 2023-12-01. Identical to the base. The 2023-12-22 entry at 108.04 was made with the structure up, on
  a higher low and a higher high, so no swing gate sees it.
- 2024-02-12. 33 or 34 signals blocked. Ref closes 3 ladders (+€176) and holds none at the end;
  A +€971, B +€1,875, C +€484, against −€352, −€1,819, −€1,083 and −€1,415.
- 2025-12-03. 17 signals blocked, no ladder open at the end: Ref +€40, A +€250, B +€420, C +€125.
- **Other instruments.** Three starts summed, Ref: UnitedHealth +€559 (base +€639), McDonald's +€131
  (+€131), Prosus −€351 (−€303).
- **Good instruments.** Walmart +€444 (+€468), Siemens +€410 (+€578). Six-instrument sum: Ref +€655,
  A +€2,654, B +€6,940, C +€368, each above its base. The gain is Nike's: without it Ref is +€1,193
  against +€1,513.
- **Portfolio.** Ref +€9,564 / +€9,579 / +€2,259, drawdown 6.7% / 6.4% / 5.2%: 867 signals blocked and
  450 closes against 542 from 2023-12-01. A +€10,751 / +€11,650 / −€2,615, B +€25,141 / +€21,037 /
  −€2,236, C +€11,877 / +€20,980 / +€5,373: no pattern against their bases.
- **Top 50.** Ref +€7,474 / +€6,685 / +€1,554, below the base from all three starts.

### + HL

- **Rule.** R1 opens only when the last confirmed swing low is a higher low, that is, not below the
  swing low before it. Same structure and window as + ST. R2 and deeper are not gated.
- Also requiring the last swing high to be a higher high gives almost the same runs (Ref on 80 stocks
  +€7,925 / +€8,018 / +€1,699). It has no rows.
- It blocks far more than + ST: 3,779 signals in the 80-stock Ref run from 2023-12-01 against 867.
- 2023-12-01. Identical to the base, as with + ST.
- 2024-02-12. 77 or 78 signals blocked, one ladder closed and none open: Ref +€80, A +€420, B +€840,
  C +€210.
- 2025-12-03. Every signal is blocked (46). No trades.
- **Other instruments.** Three starts summed, Ref: UnitedHealth +€374 (base +€639), McDonald's +€218
  (+€131), Prosus +€284 (−€303). It skips the Prosus entry of 2025-11-26 at 55.40.
- **Good instruments.** Walmart +€444 (+€468), Siemens +€217 (+€578). Six-instrument sum: Ref +€863,
  A +€4,344, B +€9,264, C +€942, the highest of the swing gates for Ref and B. Nike and Prosus carry
  it; UnitedHealth and Siemens lose 40–60% of their profit.
- **Portfolio.** Ref +€7,829 / +€7,922 / +€1,699, drawdown 5.4% / 4.7% / 3.5%, 363 closes against 542.
  At the end 57 ladders hold €31.6k, 7.6% under water, against 73 with €43.4k at 9.5%. It is a size
  cut: a third less profit on a quarter less money. A +€12,837 / +€14,266 / +€806 and C +€13,317 /
  +€16,591 / +€3,764 are below their bases from the early starts. B +€27,907 / +€26,988 / +€3,108 is
  above its base from all three.
- **Top 50.** Ref +€6,440 / +€5,895 / +€1,340. B +€26,626 / +€31,881 / +€2,294, again above its base
  from all three. With thousands of entries blocked for cash in the B runs, this is a change in
  which entries are funded, as with B + OB and B + NR10.
- **The state at R1 does not sort the ladders.** The 615 ladders of the ungated Ref run on 80 stocks
  from 2023-12-01, grouped by the structure at their R1 bar: trend up 481 ladders, 88% closed, 65%
  closed at R1, 8% reached R3 or deeper, €17.8 per ladder; trend down 134, 89%, 67%, 7%, €24.9; last
  low a higher low 375, 88%, 66%, 8%, €17.8; last low a lower low 240, 88%, 65%, 8%, €21.7. The ladders
  the gates block did slightly better. From 2025-12-03 (263 ladders) the order is the other way
  round: higher low €10.6 per ladder, lower low €6.0.
- All five ladders that end more than 50% from their TP were opened with the trend up on a higher low.

### + RM50

- **Rule.** R1 opens only when the instrument's usual rise still reaches the target. The expected
  high is the last confirmed swing low times one plus the median of the instrument's past rises (swing
  low to next swing high, from all bars up to the signal bar, at least five rises). R1 is allowed when
  that high is at least the gross R1 target above the close: 8.9% for Ref and B, 5.6% for A and C. The
  test applies only while the last pivot is a low. After a swing high with no confirmed low yet, the
  entry is allowed.
- The test applies to few entries. Of the 615 ungated Ref ladders on 80 stocks from 2023-12-01, 457
  were opened in a fall, after a swing high. Of the other 158 the gate blocks 131, which earned €18.0
  per ladder, and keeps 27, which earned €12.4.
- 2023-12-01. For Ref and B the first signal is blocked and the ladder opens on 2023-12-27 at 107.13.
  Nothing else changes.
- 2024-02-12. 25 or 26 signals blocked: Ref +€8, A +€1,100, B +€35, C +€547. A and C close five
  ladders and hold none.
- 2025-12-03. Ref −€128 and B −€1,356, half the base loss on half the money; A +€377, C +€188.
- **Other instruments.** Equal to the base on UnitedHealth and Prosus for Ref and B, McDonald's +€140
  (+€131).
- **Good instruments.** Walmart +€348 (+€468), Siemens +€364 (+€578) for Ref. Six-instrument sum:
  Ref +€315, A +€4,418, B +€3,263 (below its base of +€4,522), C +€1,246.
- **Portfolio.** Ref +€10,845 / +€10,762 / +€1,990, 6–10% below the base at the same drawdown.
  A +€22,353 / +€25,990 / −€743 is above its base from all three starts; C +€9,329 / +€14,839 / +€3,542
  is below from the two early ones.
- **Top 50.** Ref +€8,385 / +€7,600 / +€1,384. A +€28,356 / +€19,478 / −€1,417, above its base from
  all three. A is full all the time, so this too is a funding effect until shown otherwise.

### + RM33

- **Rule.** As + RM50 with the 33rd percentile of past rises, a rise that two in three reached. It
  blocks slightly more (598 signals against 569 for Ref on 80 stocks from 2023-12-01).
- 2023-12-01. The first ladder opens on 2023-12-27 at 107.13 for all four bases. Nothing else changes.
- 2024-02-12. Ref +€8, A +€27, B +€35, C +€16. A and C lose the closes they had with + RM50.
- 2025-12-03. Ref −€128, A −€678, B −€1,356, C −€339. A and C are worse than the base.
- Six-instrument sum: Ref +€291, A +€2,285, B +€3,006, C +€185.
- **Portfolio.** Ref +€10,721 / +€10,556 / +€1,840. A +€22,193 / +€22,001 / −€27, C +€14,053 /
  +€18,971 / +€4,092.
- **Top 50.** Ref +€8,335 / +€7,575 / +€1,283.
- A's results move by thousands of euros between the median and the 33rd percentile (+€25,990 against
  +€22,001 from 2024-02-12 on 80 stocks, +€19,478 against +€24,278 on the top 50). The percentile is
  not what decides them.

### + HH

- **Rule.** Every rung is gated on the last confirmed swing high being a higher high, that is, above
  the swing high before it. R1 is read at the signal bar's close. R2 and deeper use the rung-gate
  mechanics: the buy limit is live on a bar only when the previous close reads a higher high. Same
  structure and window as + ST.
- The condition is true most of the time: on 482 of Nike's 762 bars from 2023-11-20. The structure
  accepts a new swing high below the previous one only after a break, so a lower high is recorded late
  (ADR 0003).
- It never blocks a Nike R1. The effect on Nike is in the rungs alone.
- 2023-12-01. R2 fills at 81.13 (2024-09-05) instead of 77.13 and R3 at 65.36 (2025-03-21) instead of
  56.37. Ref also buys R4 at 39.86 (2026-08-17): €2,900 in, −€960. A −€4,392 and B −€8,784 at an average
  of 75.59 against 68.28. C closes four ladders (+€388) and ends in one opened 2025-09-10 at 74.25 and
  bought down to 39.45: −€1,359 against −€3,198.
- 2024-02-12. The same fills as + OB (99.54, 76.05 on 2024-10-31, 56.37): R2 waits through the
  September 2024 bounce and the ladder never closes. Ref −€742, A −€3,900, B −€7,799, C −€2,973.
- 2025-12-03. R2 at 44.50 (2026-06-04) instead of 46.56, R3 never bought: Ref −€202, B −€2,147, A −€795,
  C −€397.
- **Other instruments.** Three starts summed, Ref: UnitedHealth +€591 (base +€639), McDonald's −€32
  (+€131), Prosus −€643 (−€303).
- **Good instruments.** Equal to the base on both. Six-instrument sum: Ref −€942, A −€2,343,
  B −€8,452, C −€1,345, each well below its base.
- Gating R1 alone on the same condition was also run. It blocks 12 to 14 signals across the six
  instruments and stays near the base: Ref +€91, A +€1,612, B +€3,718, C −€667. It has no rows.
- **Portfolio.** Ref +€10,289 / +€9,592 / +€1,741 at the base's drawdown, with 8 ladders (€11.3k) more
  than 50% from their TP against 5 (€7.8k). A +€19,441 / +€10,743 / −€1,495, C +€14,483 / +€10,642 /
  −€484. B +€40,498 / +€17,436 / −€802: the first figure is the highest portfolio result in this ADR,
  and the R1-only version gives +€37,652, so it comes from which entries are funded.
- **Top 50.** Ref +€8,145 / +€7,615 / +€1,155. B +€22,747 / +€22,843 / −€4,000, close to its base: the
  lead on 80 stocks is gone.
- It behaves like the other rung gates. A swing-high condition delays a rung until after a bounce, so
  the rung is bought higher or not at all.

### + SA30

- **Rule.** The whole ladder is sold when the price reaches 30% under its blended average. The stop
  rests in the market: it fills when the bar's low reaches it, at the lower of the open and the stop,
  and is checked before that bar's rung buys. The loss is booked in full. The instrument can be bought
  again on its next signal. Run on Ref and A.
- At 30% the stop sits close to the rungs. With R1 alone it is 30% under the entry, between R2
  (−23.6%) and R3 (−38.2%); on a gap it can fire before R2 fills.
- 2023-12-01. That happens on Nike: the 2024-06-28 gap sells R1 for −€90 before R2 is bought. Four
  ladders then close at their TP, one opened 2025-07-21 is stopped at R3 on 2026-09-15 (−€480), and
  Ref ends −€409 against −€754. A −€2,146 against −€3,962.
- 2024-02-12 and 2025-12-03. Ref −€317 and +€1, against −€352 and −€244.
- **Other instruments.** UnitedHealth +€517 (base +€639) and Siemens +€312 (+€578) for Ref: it sells
  ladders that recovered. 8 stops across the six instruments. Six-instrument sum: Ref +€400,
  A +€1,471 (base +€2,145).
- **Portfolio.** Ref +€11,010 / +€10,346 / +€1,935, 7–13% below the base, with 22, 20 and 10 stops
  (−€3,703, −€3,517, −€1,448). One ladder is left more than 50% from its TP against five, and the open
  loss is €1,646 against €4,107. A +€16,849 / +€16,959 / −€3,748: 11 stops cost about €10,500 from
  each early start.
- **Top 50.** Ref +€7,657 / +€6,778 / +€1,016.
- **Closed out today, 80 stocks, 3y / 2y / 1y.** Ref +€10,929 / +€6,496 / +€1,905 (base +€11,818 /
  +€7,346 / +€2,192). A +€16,674 / +€2,050 / −€3,753 (base +€21,651 / +€6,956 / −€4,093).

### + SA40

- **Rule.** As + SA30 at 40% under the blended average.
- 2023-12-01. Nike's first ladder is held to R3 and sold on 2026-06-25 for −€640. Ref −€679 against
  −€754; A −€3,147 against −€3,962. From the two later starts the stop is never reached and Ref equals
  the base.
- **Other instruments.** Equal to the base on all five for Ref. Six-instrument sum: Ref +€238,
  A +€2,960.
- **Portfolio.** Ref +€11,643 / +€11,071 / +€2,089, 2–6% below the base, with 8, 7 and 2 stops
  (−€2,323, −€1,683, −€560). One ladder (€1.6k) is left more than 50% from its TP and the open loss is
  €2,174 against €4,107. It trades an open loss for a realized one of about the same size. A equals
  its base from the two early starts (no stop reached) and is −€3,798 from 2025-12-03.
- **Top 50.** Ref +€8,311 / +€7,487 / +€1,527.
- **Closed out today, 3y / 2y / 1y.** Ref +€11,562 / +€7,194 / +€2,060. A +€21,651 / +€4,225 / −€3,798.

### + SA50

- **Rule.** As + SA30 at 50% under the blended average.
- It rarely fires: 2, 1 and 0 stops for Ref on 80 stocks. On Nike it sells the first ladder on
  2026-10-02, the day of the low, for −€837: Ref −€810 against −€754.
- Six-instrument sum: Ref +€107, A +€1,795.
- **Portfolio.** Ref +€11,864 / +€11,423 / +€2,221, level with the base. Four ladders stay more than
  50% from their TP.
- **Top 50.** Ref +€8,696 / +€8,065 / +€1,567.
- **Closed out today, 3y / 2y / 1y.** Ref +€11,783 / +€7,366 / +€2,192. A +€21,651 / +€6,956 / −€4,056.

### + SL10

- **Rule.** Once every rung of the ladder is bought, it is sold when the price reaches 10% under the
  last fill. Until then there is no stop. Same fill mechanics as + SA30.
- For Ref it never fires, alone or in a portfolio: no Ref ladder reaches R4 in any run, so every Ref
  figure equals the base.
- A has three rungs and does reach the last one. On Nike the first ladder is sold on 2026-04-01 for
  −€2,672, three ladders then close, and A ends −€2,350 against −€3,962. Six-instrument sum: A +€4,560
  against +€2,145, almost all of it Nike.
- **Portfolio.** A +€19,123 / +€20,861 / −€5,282, below its base from all three starts: one or two
  stops cost €2,065 to €4,712.
- **Closed out today, 3y / 2y / 1y.** A +€18,989 / +€3,666 / −€5,282.

### + SL20

- **Rule.** As + SL10 at 20% under the last fill.
- Ref equals the base everywhere, as with + SL10.
- A on Nike −€2,532 over the full decline. Six-instrument sum: A +€3,640.
- **Portfolio.** A +€21,786 / +€22,369 / −€5,504: no stop from the early starts, two from 2025-12-03
  (−€5,631) and a drawdown of 21.4% against 15.1%.
- **Closed out today, 3y / 2y / 1y.** A +€21,651 / +€8,331 / −€5,510.

### + 3R

- **Rule.** Ref without R4: €300 / 500 / 800 at −23.6% / −38.2%, net TP 8 / 5 / 3.
- R4 is rarely bought. All six single-instrument results equal the base, and the portfolio is within
  €110 of it: +€11,791 / +€11,294 / +€2,113. Top 50 +€8,567 / +€7,936 / +€1,567.
- **Closed out today, 3y / 2y / 1y.** +€11,710 / +€7,238 / +€2,084.

### + 2R

- **Rule.** R1 and R2 only. Ref €300 / 500; A 4% / 6.5% with net TP 5 / 3.
- Nike: Ref −€466 / −€194 / −€220, with €800 in instead of €1,600. Six-instrument sum: Ref +€603,
  A +€4,489, both above the base; the gain is Nike and Prosus, and UnitedHealth gives up a quarter.
- **Portfolio.** Ref +€11,006 / +€10,527 / +€1,689, 7–24% below the base. 13 ladders are more than 50%
  from their TP against 5: without R3 the average stays high and the TP out of reach.
  A +€18,891 / +€17,891 / −€1,165.
- **Top 50.** Ref +€8,114 / +€7,315 / +€1,104.
- **Closed out today, 3y / 2y / 1y.** Ref +€10,926 / +€6,978 / +€1,660. A +€18,757 / +€5,901 / −€1,192.

### + 1R

- **Rule.** R1 only, with its TP and escalation. No averaging down.
- Nike: Ref −€200 / −€191 / −€108. UnitedHealth turns negative (−€160 against +€639): its ladders
  needed the deeper rungs to close. Six-instrument sum: Ref +€57, A +€1,132.
- **Portfolio.** Ref +€7,887 / +€7,116 / +€1,092, 34–51% below the base at about the same drawdown,
  with 22 ladders more than 50% from their TP. A +€17,207 / +€10,534 / −€1,710.
- **Top 50.** Ref +€5,380 / +€4,571 / +€819.
- **Closed out today, 3y / 2y / 1y.** Ref +€7,828 / +€4,780 / +€1,075. A +€17,166 / +€4,508 / −€1,711.
- The deeper rungs are what close a ladder. Removing them leaves more ladders stuck, not fewer.

### + T20

- **Rule.** Rung triggers at −20% / −35% / −50% (A: −20% / −35%) in place of −23.6% / −38.2% / −61.8%.
  It is in as the contrast to the wider spacings.
- Nike: Ref −€884 / −€914 / −€205. R4 is bought at 40.07 and the ladder holds €2,900. Six-instrument
  sum: Ref −€766, A −€849, both well below the base.
- **Portfolio.** Ref +€14,104 / +€12,768 / +€2,386, 7–19% above the base and the only change in this
  ADR that earns more than Ref from all three starts. The drawdown is 7.7–8.0% against 6.3–6.6%, up
  to 97% of the account is used, and the money in ladders more than 50% from their TP doubles (€15.7k
  against €7.8k). A +€18,888 / +€9,178 / −€1,997.
- **Top 50.** Ref +€10,710 / +€9,942 / +€1,800, drawdown 4.4–5.0%.
- **Closed out today, 3y / 2y / 1y.** Ref +€14,020 / +€9,964 / +€2,355. A +€18,726 / +€6,280 / −€1,997.
- The extra profit is extra exposure. The period had few deep declines among the 80 stocks; on the
  one that did not recover it loses half as much again.

### + T30

- **Rule.** Rung triggers at −30% / −50% / −70% (A: −30% / −50%).
- Nike: Ref −€719 / −€613 / −€108. R2 at 75.63 and R3 at 53.22 over the full decline. McDonald's turns
  negative (−€32). Six-instrument sum: Ref −€95, A +€80.
- **Portfolio.** Ref +€9,817 / +€8,807 / +€1,121, 18–50% below the base, with 7 ladders more than 50%
  from their TP. A +€22,875 / +€15,803 / −€1,492.
- **Top 50.** Ref +€7,332 / +€6,433 / +€760.
- **Closed out today, 3y / 2y / 1y.** Ref +€9,739 / +€6,706 / +€1,106. A +€22,867 / +€13,749 / −€1,492.

### + T35

- **Rule.** Rung triggers at −35% / −55% / −75% (A: −35% / −55%).
- Nike: Ref −€623 / −€568 / −€175. Six-instrument sum: Ref −€217, A +€92.
- **Portfolio.** Ref +€9,063 / +€8,110 / +€1,452, 24–35% below the base, with 10 ladders more than
  50% from their TP. A +€20,721 / +€12,151 / −€2,072.
- **Top 50.** Ref +€6,551 / +€5,781 / +€1,058.
- **Closed out today, 3y / 2y / 1y.** Ref +€8,998 / +€5,897 / +€1,437. A +€20,664 / +€5,601 / −€2,072.
- A rung bought lower is bought less often. Fewer ladders average down, so fewer close.

## Decision

Pending. Wider tests come after it is taken. What the six instruments show together:

- No change is better than its base on all six instruments. What helps on Nike costs profit on an
  instrument that recovers or rises.
- Half-size deep rungs is the only change that is never worse than its base. It acts on Nike and
  nowhere else.
- It can be added to the MA100 entry gate, P/L-trend sizing and the no-re-entry rule without loss on
  any of the six instruments, for every rule set. It should not be added to a rung gate: there the sum falls on six of eight gate
  combinations for Ref, A and B.
- The rung gates (MA, MACD, OB, OB-touch) are worse than no change for Ref, A and B. On UnitedHealth
  and Siemens a delayed or skipped R2 turned a ladder that closed within a month into one open for
  months or years. They should be dropped.
- The MA100 entry gate and the no-re-entry rule looked best on the bad and medium instruments. On the
  good ones they block most entries and give up 50–90% of the profit, and on the six-instrument sum
  they are worse than the base for every rule set, except Ref + M100 + MACD.
- P/L-trend sizing (PL30) is ahead of the base for A and C and behind for Ref and B.
- Six-instrument sums: Ref +€163, A +€2,145, B +€4,522, C −€402. At Ref's size: A/4 +€536, C/4 −€296.
  A's rules earn more than Ref's at the same size; C's earn less.
- A ladder can also be stuck without falling. McDonald's never reached R2 and never reached the TP;
  escalation moved the TP to 47% above the market.

What the 80-stock portfolio shows:

- The single-stock findings hold. With Ref, which is never short of cash, every rung gate, the entry
  gate, P/L-trend sizing and the no-re-entry rule earn less than no change from all three starts.
  Half-size deep rungs is level with it. Adding it to another change does not close the gap: no Ref
  combination reaches Ref with half-size deep rungs alone.
- Ref earns +€11,899 over three years (30%) with a 6.4% drawdown. A, B and C earn up to twice that at
  two to three times the drawdown, and A loses €4,093 over the last year, where Ref makes €2,221.
- A, B and C keep the account full, and the order in which entries are funded moves their result by
  up to €6,000. Funding the highest-scored stocks first is not a consistent gain: better for A and C
  from 2023-12-01, worse for B from 2024-02-12 and for A over the last year.
- The swing-structure gates follow the same pattern. With Ref, + ST earns 20% and 16% less from the
  two early starts and + HL 34% and 31% less; + RM50, + RM33 and + HH earn 6–16% less. Only + ST from
  2025-12-03 is level with the base (+€2,259 against +€2,221).
- No stop-loss, lower rung count or wider spacing earns more than Ref from any start. A 40% stop
  costs 2–6%, a 30% stop 7–13%, two rungs 7–24%, one rung 34–51%, wider rungs 18–50%. Closer rungs
  (+ T20) earn 7–19% more with a drawdown of 7.7–8.0% and up to 97% of the account used.
- Closed out on 2026-12-03, Ref on 80 stocks over 3y / 2y / 1y: +€11,818 / +€7,346 / +€2,192. With
  + SA40 +€11,562 / +€7,194 / +€2,060; + 2R +€10,926 / +€6,978 / +€1,660; + T30 +€9,739 / +€6,706 /
  +€1,106; + T20 +€14,020 / +€9,964 / +€2,355. A: +€21,651 / +€6,956 / −€4,093.
- At a quarter size A and C earn half of what Ref does or less, because their open limit caps them at 20 and
  40 ladders. The limit, not the rung size, is what sets their scale in a portfolio.

What the top-50 portfolio adds:

- Choosing the 50 highest-scored stocks at the start removes most of the stuck ladders: Ref ends
  €1,142 under water on its open ladders instead of €4,107, with a 4% drawdown instead of 6%.
- It also removes ladders that made money. Ref earns 27–30% less in total, because its rungs are fixed
  and half the account stays idle. The score filter improves the quality of the ladders, not the
  return on the account, unless the rungs are made larger.
- C is the rule set that gains: with 40 ladders on 50 stocks it is rarely blocked and is better than on
  80 stocks from all three starts. A and B stay full and stay dependent on the funding order.
- The ranking of the changes does not move. With Ref every change but half-size deep rungs still earns
  less than no change from all three starts.

What the last year with score gates shows:

- Gating R1 on a score of 4 or more and R3/R4 on 3 or more lowers Ref's drawdown from 6.3% to 4.0% and
  its profit from €2,142 to €1,500. It is a risk reduction of the same kind as holding fewer stocks,
  not a better result.
- It does not rescue the last year for A, B or C. B gets worse with it in every variant.
- The stocks that hurt were bought with a good score and fell afterwards. The score describes the
  recent past; it does not screen out a stock that is about to turn.
- Raising the R1 threshold to score 6 continues the same trade: Ref falls to €620 with a 2.9% drawdown
  and 40% of the account used, and A gets worse (−€2,719, drawdown 16.3%). The top-scored stocks are
  the ones nearest their highs, and they are among the largest losers.
- Gating every rung at score 3 or more is the best of the score rules: Ref keeps €1,704 of €2,142 at
  a 4.0% drawdown with a third less money in, and A, B and C are slightly better with it, not worse.
  Combined with the MA100 entry gate it gives the best last-year results for A and B at lower drawdown.
- Over three years the same gate fails: Ref earns 30% less (€8,316 against €11,899) with the drawdown
  almost unchanged (6.1% against 6.4%), and A, B and C are all worse from 2023-12-01. It saves €291 on
  Nike and costs about €3,900 elsewhere. A rule tuned on the worst year does not carry to the others.
- Loosening the gate to score 2+ or 1+ only moves the result back toward no gate: Ref earns €9,173 and
  €10,917 from 2023-12-01 against €11,899, with a drawdown of 7.0% and 6.4% against 6.4%. No threshold
  beats no gate over three years, and Nike's loss is not reduced at 2+ or 1+.
- The deep-rung gate rarely acts within one year (6 or 7 rungs). Its value would show over a longer
  window, where ladders have time to reach R3.

Where the portfolio's money goes:

- With Ref on 80 stocks, three years leave 73 ladders open, 9.5% under water and 35% from their TP on
  average. The stuck part is small: 5 ladders with €7.8k need more than 50%.
- Every score rule leaves more ladders far from their TP, not fewer (8 to 13 against 5). A gated rung
  is a ladder that cannot average down. The rules reduce the cash in use and nothing else.
- No score rule improves the P/L of a Ref variant from either early start, bar one variant under
  + SG1. For A, B and C the
  score rules win and lose in about equal numbers, with no pattern.
- Half-size deep rungs lowers the money in the open ladders (€39.8k against €43.4k) and in the far ones
  (€6.7k against €7.8k) at the same loss and the same bounce needed.

What the swing-structure gates show (ADR 0003):

- The structure at the R1 bar does not tell a good entry from a bad one. Ladders opened in a down
  structure or on a lower low closed as often, went deep as rarely and earned slightly more per ladder
  over three years than the ones opened in an up structure or on a higher low. Over the last year it
  was the other way round.
- The entry gates therefore work like the score gates: fewer ladders, less money in, less profit. With
  Ref none of them beats no gate from either early start, and the five ladders furthest from their TP
  pass every one of them.
- They help on Nike from the two later starts and do nothing over the full decline. The entry that
  rides it all the way down was made in an up structure on a higher low.
- Gating on room in the rise (+ RM50, + RM33) costs the least, 6–17% of Ref's profit, because it
  applies to about a quarter of the entries. The entries it blocks earned more per ladder than the
  ones it keeps.
- Gating every rung on a higher high is a rung gate and fails like the others: six-instrument sums of
  −€942 for Ref and −€8,452 for B.
- B + HL and A + RM50 are ahead of their bases in all six portfolio runs. Both rule sets are short of
  cash all the time, and neighbouring settings (A + RM33) do not repeat it. They are not evidence for
  the gate.

What stop-losses, rung count and rung spacing show:

- None of them raises the profit. With Ref, a stop under the blended average, fewer rungs and wider
  rungs all earn less than no change from every start, on 80 stocks and on the top 50.
- A stop exchanges an open loss for a realized one. At 40% under the average it costs 2–6% of Ref's
  profit and leaves one stuck ladder instead of five; at 30% it costs 7–13% because it sells ladders
  that recover. It is the only change tested that clears the stuck ladders.
- A stop placed under the last rung never acts for Ref, whose ladders do not reach R4.
- Fewer or wider rungs leave more ladders stuck. The deep rungs are what bring the average down far
  enough for the ladder to close.
- Closer rungs earn 7–19% more with Ref, by putting more money in sooner: higher drawdown, nearly the
  whole account in use, and twice the money in ladders far from their TP. On the six instruments
  alone it is the worst of these changes.
- Closed out on 2026-12-03, Ref on 80 stocks made +€11,818 over three years, +€7,346 over two and
  +€2,192 over one. A made +€21,651 and +€6,956 and lost €4,093.

What the Nike runs show:

- The loss on an instrument that never recovers is set by how much the rungs put in. Ref, A and B lose
  the same 47% of the ladder; the euro loss follows the rung size.
- The R4 safety net in C lowers the loss as a share of the ladder but puts more in, so its euro loss
  stays close to A's.
- The MA and MACD rung gates do not cap the loss either. Over the full decline every rung still fills,
  and the loss moves by −6% to +5%, apart from Ref + MACD (−22%, on an R4 fill one cent above the low).
- Where an MA gate helps, it is because a rung was never bought, which halves the money in. Where it
  hurts, the rung it skipped was the cheapest one. Which of the two happens depends on the start date,
  not on the average's length.
- The MACD gate is the only change that is never worse than the base for Ref, A and C. From 2024-02-12
  it buys the whole ladder lower; from 2025-12-03 it still buys the cheapest rung. B is worse from
  2024-02-12.
- P/L-trend sizing does limit the euros added below R1: over the full decline the loss falls by 30–44%
  (PL20) or 11–27% (PL30). It is not a cap, since every rung is still bought.
- Its price is a higher average and a further TP. From 2024-02-12 that turns a ladder that closed into
  one that never does, and PL20 ends worse than no change for every rule set. The outcome flips between
  a 20- and a 30-day window.
- The OB gate is the worst of the gates on Nike. It buys the rungs higher, loses more over the full
  decline for Ref, A and B, and from 2024-02-12 it keeps a ladder from closing. Its one profit (C from
  2023-12-01) comes from a single well-timed R4 fill.
- OB-touch rungs make it worse for Ref, A and B: the deep rungs fill within weeks, a few percent under
  R2. C comes out near break-even from the two early starts, because its fixed 2% target is reached
  while the price is still high, but it carries its full €9,600 to get there.
- Two changes reduce the money below R2 and with it the full-decline loss: P/L-trend sizing with the
  MACD gate (−30% to −44%) and half-size deep rungs (−19% to −31%). Both cost A and C a little when the
  deep rung is bought at the low. The first is better in 10 of 12 runs; the second acts in one ladder.
- No re-entry within 10% of the last exit is the only change that makes every rule set profitable from
  2024-02-12. It cannot help a ladder that never closes, it depends on the distance chosen, and it has
  no expiry.
- Ref's small loss is a matter of size. At a quarter of their size, A and C lose about the same as Ref
  over the full decline and less from the latest start, where their 5% R1 target gets them out of a
  ladder that traps Ref. Rules and size are separate choices.
- An MA100 entry gate (no new ladder while the average is rising) plus the MACD rung gate leaves Ref
  better from all three starts, A and C better or equal, B worse from one. Its gains come from two
  events: a rally it did not buy in autumn 2025, and one TP reached by 10 cents.
- The entry gate is not robust. Across averages of 50, 100 and 200 days and shifts of 5, 10 and 20 bars,
  A's full-decline result runs from −€3,965 to +€522. The gate only changes which entries are taken,
  and on a single decliner that is what decides the result. It is not evidence for an MA entry rule.
- Over the full decline it still does nothing for A, B and C. A ladder opened near the top is bought
  all the way down under every rule tested.
- Ref + MACD and Ref + PL30 lose less than the base from all three starts. A + MACD and C + MACD are
  better or equal. Every other combination is worse than its base from at least one.
