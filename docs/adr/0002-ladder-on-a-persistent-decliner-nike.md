# ADR 0002: Ladder behaviour on a persistent decliner (Nike)

**Status:** proposed — Nike tests run for the four rule sets, the MA and MACD rung gates and P/L-trend sizing; decision pending.

## Rules for this ADR

- Test only Nike. No blue-chip, watchlist or other universe runs, and none of their results here, until
  asked. Wider tests come after a decision is taken.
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
| + MA20 | Rung gate on the 20-day average | Do not add to a ladder while the price is still falling | as the base | as the base | as the base | R2+ buys only after a close above SMA20 |
| + MA30 | Rung gate on the 30-day average | Same, slower | as the base | as the base | as the base | R2+ buys only after a close above SMA30 |
| + MA50 | Rung gate on the 50-day average | Same, slowest | as the base | as the base | as the base | R2+ buys only after a close above SMA50 |
| + MACD | Rung gate on the MACD histogram (13 / 34 / 9) | Do not add to a ladder while downward momentum is still building | as the base | as the base | as the base | R2+ buys only after a close with the histogram at or above zero |
| + PL20 | P/L-trend sizing, 20-day | Put less into an instrument that is losing money | each buy ×0.7 when the instrument's P/L is falling, ×1.1 when rising, never above the base | as the base | as the base | P/L against its 20-day average |
| + PL30 | P/L-trend sizing, 30-day | Same, slower | same | as the base | as the base | P/L against its 30-day average |

All of them use entry score ≥ 2 at the close, R2+ as resting limits at the re-anchored trigger, TP as a
resting limit, and 1%-per-30-days escalation, except R4 in C. The gates never apply to R1. P/L-trend
sizing applies to every buy, R1 included.

## Data

- Bars: `.orchestration/state/tune-bluechip-ladder.research/bluechips.db` (gitignored, local only),
  `NKE.US` D1 from 2021-01-04 to 2026-12-03, 1,487 bars. To rebuild it, run `fetch.py` from the same folder
  with an output path and a symbol CSV: `python fetch.py <out.db> <symbols.csv>`.
- Node 24 or later (`node:sqlite`).
- Symbol file: a CSV with a `symbol` header and `NKE.US` on the next line.

## Protocol

1. **Nike alone.** Capital €40k, starts 2023-12-01 (3y) and 2025-12-03 (1y), end 2026-12-03. Also
   start at the 2024 local high (2024-02-12, the highest 2024 close at 107.18), so a ladder opens near
   the top. With one instrument, seeds do not matter.
2. **Per ladder, record:** fill dates and prices for each rung, blended average, TP price and the bounce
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
- P/L-trend sizing: the copy tracks each instrument's daily P/L and scales each buy. The committed tool
  has no such option.

## Results

P/L is realized plus open at market. €40k, end 2026-12-03.

### Nike alone

| Start | Variant | Closes (net) | Open at the end | In | Total P/L | Max DD |
|---|---|---|---|---|---|---|
| 2023-12-01 | Ref | 0 | R3 | €1,600 | −€754 | 2.7% |
| | Ref + MA20 | 0 | R3 | €1,600 | −€757 | 2.7% |
| | Ref + MA30 | 0 | R3 | €1,600 | −€783 | 2.6% |
| | Ref + MA50 | 0 | R4 | €2,900 | −€780 | 2.8% |
| | Ref + MACD | 0 | R4 | €2,900 | −€585 | 2.6% |
| | Ref + PL20 | 0 | R3 | €1,042 | −€527 | 1.6% |
| | Ref + PL30 | 0 | R3 | €1,360 | −€668 | 2.2% |
| | A | 0 | R3 | €8,400 | −€3,962 | 13.8% |
| | A + MA20 | 0 | R3 | €8,400 | −€3,977 | 13.7% |
| | A + MA30 | 0 | R3 | €8,400 | −€4,112 | 13.4% |
| | A + MA50 | 0 | R3 | €8,400 | −€4,173 | 13.3% |
| | A + MACD | 0 | R3 | €8,400 | −€3,950 | 13.8% |
| | A + PL20 | 0 | R3 | €5,478 | −€2,776 | 8.6% |
| | A + PL30 | 0 | R3 | €7,140 | −€3,509 | 11.4% |
| | B | 0 | R3 | €16,800 | −€7,925 | 26.7% |
| | B + MA20 | 0 | R3 | €16,800 | −€7,955 | 26.6% |
| | B + MA30 | 0 | R3 | €16,800 | −€8,224 | 26.2% |
| | B + MA50 | 0 | R3 | €16,800 | −€8,347 | 26.0% |
| | B + MACD | 0 | R3 | €16,800 | −€7,900 | 26.7% |
| | B + PL20 | 0 | R3 | €10,956 | −€5,552 | 17.0% |
| | B + PL30 | 0 | R3 | €14,280 | −€7,017 | 22.4% |
| | C | 0 | R4 | €9,600 | −€3,198 | 10.9% |
| | C + MA20 | 0 | R4 | €9,600 | −€3,053 | 10.5% |
| | C + MA30 | 0 | R4 | €9,600 | −€3,018 | 10.1% |
| | C + MA50 | 0 | R4 | €9,600 | −€3,352 | 10.7% |
| | C + MACD | 0 | R4 | €9,600 | −€3,175 | 10.9% |
| | C + PL20 | 0 | R4 | €4,591 | −€1,805 | 5.7% |
| | C + PL30 | 0 | R4 | €6,216 | −€2,350 | 7.7% |
| 2024-02-12 | Ref | 2 (+€136) | R3 | €1,600 | −€352 | 1.5% |
| | Ref + MA20 | 2 (+€128) | R2 | €800 | −€124 | 0.8% |
| | Ref + MA30 | 2 (+€128) | R2 | €800 | −€115 | 0.8% |
| | Ref + MA50 | 2 (+€136) | R3 | €1,600 | −€140 | 1.0% |
| | Ref + MACD | 2 (+€130) | R3 | €1,600 | −€124 | 1.0% |
| | Ref + PL20 | 0 | R4 | €1,488 | −€468 | 1.7% |
| | Ref + PL30 | 2 (+€121) | R3 | €802 | −€165 | 0.9% |
| | A | 3 (+€799) | R3 | €8,568 | −€1,819 | 7.7% |
| | A + MA20 | 4 (+€855) | R2 | €4,290 | −€509 | 4.0% |
| | A + MA30 | 4 (+€855) | R2 | €4,290 | −€459 | 3.9% |
| | A + MA50 | 4 (+€897) | R3 | €8,588 | −€590 | 5.2% |
| | A + MACD | 4 (+€859) | R3 | €8,580 | −€508 | 4.9% |
| | A + PL20 | 0 | R3 | €5,478 | −€2,718 | 8.7% |
| | A + PL30 | 3 (+€701) | R3 | €4,721 | −€910 | 4.6% |
| | B | 3 (+€1,875) | R3 | €17,588 | −€1,083 | 10.3% |
| | B + MA20 | 2 (+€1,355) | R2 | €8,685 | −€1,400 | 8.4% |
| | B + MA30 | 2 (+€1,355) | R2 | €8,685 | −€1,299 | 8.2% |
| | B + MA50 | 2 (+€1,440) | R3 | €17,405 | −€1,578 | 10.8% |
| | B + MACD | 2 (+€1,364) | R3 | €17,373 | −€1,407 | 10.3% |
| | B + PL20 | 0 | R3 | €10,956 | −€5,436 | 17.2% |
| | B + PL30 | 2 (+€1,282) | R3 | €8,707 | −€1,828 | 9.1% |
| | C | 3 (+€398) | R4 | €9,696 | −€1,415 | 6.2% |
| | C + MA20 | 4 (+€426) | R2 | €2,122 | −€249 | 2.0% |
| | C + MA30 | 4 (+€426) | R2 | €2,122 | −€224 | 1.9% |
| | C + MA50 | 4 (+€447) | R3 | €4,247 | −€289 | 2.6% |
| | C + MACD | 4 (+€428) | R3 | €4,245 | −€248 | 2.5% |
| | C + PL20 | 0 | R4 | €4,591 | −€1,776 | 5.7% |
| | C + PL30 | 3 (+€350) | R4 | €3,923 | −€599 | 3.0% |
| 2025-12-03 | Ref | 1 (+€24) | R3 | €1,600 | −€244 | 1.0% |
| | Ref + MA20 | 1 (+€24) | R2 | €800 | −€206 | 0.7% |
| | Ref + MA30 | 1 (+€24) | R2 | €800 | −€197 | 0.7% |
| | Ref + MA50 | 1 (+€24) | R3 | €1,600 | −€260 | 1.0% |
| | Ref + MACD | 1 (+€24) | R3 | €1,600 | −€225 | 0.9% |
| | Ref + PL20 | 1 (+€24) | R3 | €1,042 | −€198 | 0.7% |
| | Ref + PL30 | 1 (+€24) | R3 | €1,042 | −€198 | 0.7% |
| | A | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% |
| | A + MA20 | 2 (+€160) | R2 | €4,217 | −€804 | 3.1% |
| | A + MA30 | 2 (+€160) | R2 | €4,217 | −€804 | 3.1% |
| | A + MA50 | 2 (+€160) | R2 | €4,217 | −€804 | 3.1% |
| | A + MACD | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% |
| | A + PL20 | 2 (+€160) | R3 | €5,500 | −€461 | 2.6% |
| | A + PL30 | 2 (+€160) | R3 | €5,500 | −€461 | 2.6% |
| | B | 1 (+€256) | R3 | €16,908 | −€2,588 | 10.3% |
| | B + MA20 | 1 (+€256) | R2 | €8,454 | −€2,187 | 7.5% |
| | B + MA30 | 1 (+€256) | R2 | €8,454 | −€2,088 | 7.3% |
| | B + MA50 | 1 (+€256) | R3 | €16,908 | −€2,755 | 10.6% |
| | B + MACD | 1 (+€256) | R3 | €16,908 | −€2,382 | 9.8% |
| | B + PL20 | 1 (+€256) | R3 | €11,026 | −€2,105 | 7.9% |
| | B + PL30 | 1 (+€256) | R3 | €11,026 | −€2,105 | 7.9% |
| | C | 2 (+€80) | R3 | €4,208 | −€173 | 2.1% |
| | C + MA20 | 2 (+€80) | R2 | €2,104 | −€401 | 1.6% |
| | C + MA30 | 2 (+€80) | R2 | €2,104 | −€401 | 1.6% |
| | C + MA50 | 2 (+€80) | R2 | €2,104 | −€401 | 1.6% |
| | C + MACD | 2 (+€80) | R3 | €4,208 | −€173 | 2.1% |
| | C + PL20 | 2 (+€80) | R3 | €2,744 | −€230 | 1.3% |
| | C + PL30 | 2 (+€80) | R3 | €2,744 | −€230 | 1.3% |

- Every run ends with a Nike ladder open.
- From 2023-12-01 the MA gates change the loss by −6% to +5%. Every rung still fills, only later.
- From 2024-02-12 the MA gates cut the loss by 60–85% for Ref, A and C. They make B worse.
- From 2025-12-03 the MA gates more than double the loss for A and C: the rung they skip is the cheapest one.
- The MACD gate is never worse than the base for Ref, A and C. It matches the MA gates from 2024-02-12
  (A −€508 against −€1,819) and, unlike them, still buys the cheapest rung from 2025-12-03. Over the full
  decline it changes nothing for A, B and C. B is worse from 2024-02-12.
- P/L-trend sizing cuts the loss over the full decline by 30–44% with PL20 and 11–27% with PL30, because
  the deep rungs are smaller.
- From 2024-02-12, PL20 is the worst result for every base: a smaller R2 lifts the TP out of reach of
  the September 2024 bounce, and the first ladder never closes. PL30 keeps that close and halves the loss
  for Ref, A and C.

### Where the money goes

The ladder opened on 2023-12-22 from the 2023-12-01 start, still open 1,077 days later at 36.07:

| Variant | Blended average | Loss on the ladder | Net TP now | TP price | Bounce needed from market | Average cash tied up |
|---|---|---|---|---|---|---|
| Ref | 68.23 | −47% | 36% | 95.52 | 165% | €1.1k |
| Ref + MA20 | 68.45 | −47% | 36% | 95.83 | 166% | €1.1k |
| Ref + MA30 | 70.60 | −49% | 36% | 98.84 | 174% | €1.1k |
| Ref + MA50 | 49.34 | −27% | 36% | 69.07 | 91% | €1.1k |
| Ref + MACD | 45.19 | −20% | 36% | 63.27 | 75% | €1.2k |
| Ref + PL20 | 73.03 | −51% | 36% | 102.24 | 183% | €0.8k |
| Ref + PL30 | 70.86 | −49% | 36% | 99.20 | 175% | €1.0k |
| A | 68.28 | −47% | 36% | 95.59 | 165% | €6.0k |
| A + MA20 | 68.51 | −47% | 36% | 95.91 | 166% | €5.8k |
| A + MA30 | 70.66 | −49% | 36% | 98.92 | 174% | €5.9k |
| A + MA50 | 71.68 | −50% | 36% | 100.36 | 178% | €5.8k |
| A + MACD | 68.08 | −47% | 36% | 95.32 | 164% | €5.9k |
| A + PL20 | 73.12 | −51% | 36% | 102.37 | 184% | €4.2k |
| A + PL30 | 70.92 | −49% | 36% | 99.29 | 175% | €5.3k |
| B | 68.28 | −47% | 36% | 95.59 | 165% | €12.0k |
| B + MA20 | 68.51 | −47% | 36% | 95.91 | 166% | €11.7k |
| B + MA30 | 70.66 | −49% | 36% | 98.92 | 174% | €11.7k |
| B + MA50 | 71.68 | −50% | 36% | 100.36 | 178% | €11.6k |
| B + MACD | 68.08 | −47% | 36% | 95.32 | 164% | €11.7k |
| B + PL20 | 73.12 | −51% | 36% | 102.37 | 184% | €8.4k |
| B + PL30 | 70.92 | −49% | 36% | 99.29 | 175% | €10.6k |
| C | 54.09 | −33% | 2% (fixed) | 55.29 | 53% | €4.2k |
| C + MA20 | 52.89 | −32% | 2% (fixed) | 54.06 | 50% | €4.0k |
| C + MA30 | 52.61 | −31% | 2% (fixed) | 53.78 | 49% | €3.9k |
| C + MA50 | 55.42 | −35% | 2% (fixed) | 56.65 | 57% | €3.8k |
| C + MACD | 53.90 | −33% | 2% (fixed) | 55.09 | 53% | €4.1k |
| C + PL20 | 59.44 | −39% | 2% (fixed) | 60.76 | 68% | €2.5k |
| C + PL30 | 58.00 | −38% | 2% (fixed) | 59.29 | 64% | €3.2k |

Ref, A and B buy at the same three prices and differ only in euros. C's R4 brings the TP much nearer,
but adds €5,400, so its euro loss is close to A's. The gates move the average by a few percent in
either direction. The one exception is Ref + MA50, where a late R4 fill at 35.67 lowers the average
and takes the ladder to €2,900. Ref + MACD does the same at 31.98, one cent above Nike's low. P/L-trend sizing puts less in but raises the average by 4–10%, so the
loss on the ladder is deeper and the TP further away.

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

### A: half rungs, max 20

- Same fills as Ref at 5.3 times the size: €1,600 / 2,600 / 4,200. In €8,400, 21% of the account.
- The 20-slot limit never binds with one instrument, so these runs say nothing about it.
- From 2024-02-12 the 5% R1 target closes one ladder in 10 days (+€81), then re-enters at 74.25 on
  2025-09-10 and rides to R3 at 44.90.
- From 2025-12-03: two R1 closes (+€80 each), then 55.70 / 42.55 / 32.55. R3 filled at the low, so the
  average is 38.38 and the ladder is only 6% under water. This is the best position any ungated run has.

### B: 8/13/21%, no limit

- Twice A: €3,200 / 5,200 / 8,400. In €16,800, 42% of the account in one name. From 2023-12-01:
  −€7,925, DD 26.7%.
- From 2024-02-12 the wider 8/5/3 targets hold the third ladder to R2 (150 days, +€435) where A and C
  closed at R1. It re-enters later and lower (64.22 on 2026-02-04, R3 at 37.18), ending with a loss of
  17% on the ladder and −€1,083 in total.
- From 2025-12-03 it is the worst (−€2,588): full size straight into a falling year.

### C: quarter rungs + R4 safety net

- R1–R3 are half of A: €800 / 1,300 / 2,100, €4,200 in total. R4 alone is €5,400.
- R4's trigger re-anchors from −45% to −54.6% (49.03). It filled at the open, 46.56, on 2026-04-01.
- Before R4 the ladder was €4,200 at an average of 68.28, worth −€1,981 at 36.07. The R4 lot is −€1,217
  on its own. R4 raised the loss from about €2.0k to €3.2k in exchange for a TP at 55.29 instead of 95.59.
- The 15% reserve and the 40 slots never bind with one instrument.
- From 2024-02-12: R4 at 39.85 on 2026-08-17, average 44.37, TP 45.35, 26% above market. This is the
  nearest TP of any run.
- From 2025-12-03: same fills as A at half size, R4 not reached.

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

### + MA30

- 2023-12-01. R2 is unchanged at 77.13: the close before the 2024-06-28 gap was above the 30-day
  average, so the limit was live. R3 fills at 59.69 (2025-05-08), 3.3 above the ungated fill. Ref, A and
  B lose 4% more: −€783, −€4,112, −€8,224. C's R4 fills at 43.89 (2026-05-21), the lowest R4 of the four,
  so C is at its best: −€3,018.
- 2024-02-12. Same shape as MA20 with R2 at 43.89 on 2026-05-21: Ref −€115, A −€459, C −€224,
  B −€1,299. These are the smallest losses from this start.
- 2025-12-03. A and C are identical to MA20 (−€804, −€401). Ref and B buy R2 at 43.89 and skip R3:
  −€197, −€2,088.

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

## Decision

Pending. Wider tests come after it is taken. What the Nike runs show so far:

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
- Ref + MACD and Ref + PL30 lose less than the base from all three starts. A + MACD and C + MACD are
  better or equal. Every other combination is worse than its base from at least one.
