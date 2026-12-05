# ADR 0002: Ladder behaviour on a persistent decliner (Nike)

**Status:** proposed — Nike tests run for the four rule sets, rung gates (MA, MACD, OB), OB-touch rungs, an MA100 entry gate, P/L-trend sizing, half-size deep rungs, a no-re-entry rule and quarter-size A and C; decision pending.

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
| + PL30 + MACD | P/L-trend sizing plus the MACD rung gate | Smaller deep rungs, bought later | as + PL30 | as the base | as the base | R2+ as + MACD |
| + DH30 | Half-size deep rungs | Cap the money added to a ladder that is already deep under water | R3 and deeper ×0.5 when the ladder is 30% or more under water at the fill | as the base | as the base | – |
| + NR10 | No re-entry near the last exit | Do not reopen a ladder at the price the last one was sold at | as the base | as the base | as the base | no new R1 until the close is at least 10% below the last exit price |
| A/4 | A at a quarter of its size | Compare rule sets at Ref's scale, not at their own | 1 / 1.625 / 2.625 (€400 / 650 / 1,050 on €40k) | as A | as A | max 20 open |
| C/4 | C at a quarter of its size | Same | 0.5 / 0.8125 / 1.3125 / 3.375 (€200 / 325 / 525 / 1,350) | as C | as C | max 40 open, 15% cash reserve |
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
resting limit, and 1%-per-30-days escalation, except R4 in C. The rung gates never apply to R1; + M100 gates R1 only. P/L-trend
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
- The OB gate: the copy accepts a precomputed `ob` trend series, built per bar from `obZones`
  (`web/indicators/ob.js`) on the screener's 420-bar window.
- The MA100 entry gate: the copy adds an entry-only trend filter on the 100-day average's 10-bar slope.
- Half-size deep rungs and the no-re-entry rule: both are options of the copy only.
- OB-touch rungs: the copy can replace a rung's % trigger with a limit at a valid demand OB's upper
  limit.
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
| | Ref + OB | 0 | R4 | €2,900 | −€1,007 | 3.1% |
| | Ref + OBT | 0 | R4 | €2,900 | −€1,583 | 4.4% |
| | Ref + M100 | 0 | R3 | €1,600 | −€750 | 2.7% |
| | Ref + M100 + MACD | 2 (+€144) | R3 | €1,600 | −€110 | 1.0% |
| | Ref + PL20 | 0 | R3 | €1,042 | −€527 | 1.6% |
| | Ref + PL30 | 0 | R3 | €1,360 | −€668 | 2.2% |
| | Ref + PL30 + MACD | 0 | R4 | €1,488 | −€466 | 1.6% |
| | Ref + DH30 | 0 | R3 | €1,200 | −€610 | 1.9% |
| | Ref + NR10 | 0 | R3 | €1,600 | −€754 | 2.7% |
| | A | 0 | R3 | €8,400 | −€3,962 | 13.8% |
| | A + MA20 | 0 | R3 | €8,400 | −€3,977 | 13.7% |
| | A + MA30 | 0 | R3 | €8,400 | −€4,112 | 13.4% |
| | A + MA50 | 0 | R3 | €8,400 | −€4,173 | 13.3% |
| | A + MACD | 0 | R3 | €8,400 | −€3,950 | 13.8% |
| | A + OB | 0 | R3 | €8,400 | −€4,453 | 12.6% |
| | A + OBT | 0 | R3 | €8,400 | −€4,824 | 12.9% |
| | A + M100 | 0 | R3 | €8,400 | −€3,940 | 13.8% |
| | A + M100 + MACD | 0 | R3 | €8,400 | −€3,956 | 13.8% |
| | A + PL20 | 0 | R3 | €5,478 | −€2,776 | 8.6% |
| | A + PL30 | 0 | R3 | €7,140 | −€3,509 | 11.4% |
| | A + PL30 + MACD | 0 | R3 | €5,478 | −€2,756 | 8.6% |
| | A + DH30 | 0 | R3 | €6,300 | −€3,206 | 9.8% |
| | A + NR10 | 0 | R3 | €8,400 | −€3,962 | 13.8% |
| | A/4 | 0 | R3 | €2,100 | −€991 | 3.5% |
| | B | 0 | R3 | €16,800 | −€7,925 | 26.7% |
| | B + MA20 | 0 | R3 | €16,800 | −€7,955 | 26.6% |
| | B + MA30 | 0 | R3 | €16,800 | −€8,224 | 26.2% |
| | B + MA50 | 0 | R3 | €16,800 | −€8,347 | 26.0% |
| | B + MACD | 0 | R3 | €16,800 | −€7,900 | 26.7% |
| | B + OB | 0 | R3 | €16,800 | −€8,905 | 25.0% |
| | B + OBT | 0 | R3 | €16,800 | −€9,647 | 25.7% |
| | B + M100 | 0 | R3 | €16,800 | −€7,879 | 26.8% |
| | B + M100 + MACD | 0 | R3 | €16,800 | −€7,912 | 26.7% |
| | B + PL20 | 0 | R3 | €10,956 | −€5,552 | 17.0% |
| | B + PL30 | 0 | R3 | €14,280 | −€7,017 | 22.4% |
| | B + PL30 + MACD | 0 | R3 | €10,956 | −€5,512 | 17.0% |
| | B + DH30 | 0 | R3 | €12,600 | −€6,412 | 19.4% |
| | B + NR10 | 0 | R3 | €16,800 | −€7,925 | 26.7% |
| | C | 0 | R4 | €9,600 | −€3,198 | 10.9% |
| | C + MA20 | 0 | R4 | €9,600 | −€3,053 | 10.5% |
| | C + MA30 | 0 | R4 | €9,600 | −€3,018 | 10.1% |
| | C + MA50 | 0 | R4 | €9,600 | −€3,352 | 10.7% |
| | C + MACD | 0 | R4 | €9,600 | −€3,175 | 10.9% |
| | C + OB | 3 (+€904) | R2 | €2,147 | +€268 | 4.0% |
| | C + OBT | 4 (+€482) | R2 | €2,125 | −€148 | 3.0% |
| | C + M100 | 0 | R4 | €9,600 | −€3,186 | 10.9% |
| | C + M100 + MACD | 0 | R4 | €9,600 | −€3,179 | 10.9% |
| | C + PL20 | 0 | R4 | €4,591 | −€1,805 | 5.7% |
| | C + PL30 | 0 | R4 | €6,216 | −€2,350 | 7.7% |
| | C + PL30 + MACD | 0 | R4 | €4,591 | −€1,790 | 5.7% |
| | C + DH30 | 0 | R4 | €5,850 | −€2,211 | 6.9% |
| | C + NR10 | 0 | R4 | €9,600 | −€3,198 | 10.9% |
| | C/4 | 0 | R4 | €2,400 | −€799 | 2.8% |
| 2024-02-12 | Ref | 2 (+€136) | R3 | €1,600 | −€352 | 1.5% |
| | Ref + MA20 | 2 (+€128) | R2 | €800 | −€124 | 0.8% |
| | Ref + MA30 | 2 (+€128) | R2 | €800 | −€115 | 0.8% |
| | Ref + MA50 | 2 (+€136) | R3 | €1,600 | −€140 | 1.0% |
| | Ref + MACD | 2 (+€130) | R3 | €1,600 | −€124 | 1.0% |
| | Ref + OB | 0 | R3 | €1,600 | −€742 | 2.7% |
| | Ref + OBT | 0 | R4 | €2,900 | −€1,525 | 4.4% |
| | Ref + M100 | 2 (+€136) | R3 | €1,600 | −€352 | 1.5% |
| | Ref + M100 + MACD | 2 (+€129) | R3 | €1,600 | −€125 | 1.0% |
| | Ref + PL20 | 0 | R4 | €1,488 | −€468 | 1.7% |
| | Ref + PL30 | 2 (+€121) | R3 | €802 | −€165 | 0.9% |
| | Ref + PL30 + MACD | 2 (+€96) | R3 | €618 | −€38 | 0.5% |
| | Ref + DH30 | 2 (+€136) | R3 | €1,600 | −€352 | 1.5% |
| | Ref + NR10 | 4 (+€176) | R3 | €1,600 | +€81 | 0.8% |
| | A | 3 (+€799) | R3 | €8,568 | −€1,819 | 7.7% |
| | A + MA20 | 4 (+€855) | R2 | €4,290 | −€509 | 4.0% |
| | A + MA30 | 4 (+€855) | R2 | €4,290 | −€459 | 3.9% |
| | A + MA50 | 4 (+€897) | R3 | €8,588 | −€590 | 5.2% |
| | A + MACD | 4 (+€859) | R3 | €8,580 | −€508 | 4.9% |
| | A + OB | 0 | R3 | €8,400 | −€3,900 | 13.9% |
| | A + OBT | 0 | R3 | €8,400 | −€4,535 | 13.0% |
| | A + M100 | 4 (+€880) | R3 | €8,585 | +€363 | 4.1% |
| | A + M100 + MACD | 5 (+€937) | R3 | €8,597 | +€419 | 4.1% |
| | A + PL20 | 0 | R3 | €5,478 | −€2,718 | 8.7% |
| | A + PL30 | 3 (+€701) | R3 | €4,721 | −€910 | 4.6% |
| | A + PL30 + MACD | 4 (+€615) | R3 | €3,990 | −€256 | 2.8% |
| | A + DH30 | 3 (+€799) | R3 | €8,568 | −€1,819 | 7.7% |
| | A + NR10 | 3 (+€765) | R3 | €8,561 | +€250 | 4.1% |
| | A/4 | 3 (+€199) | R3 | €2,110 | −€446 | 1.9% |
| | B | 3 (+€1,875) | R3 | €17,588 | −€1,083 | 10.3% |
| | B + MA20 | 2 (+€1,355) | R2 | €8,685 | −€1,400 | 8.4% |
| | B + MA30 | 2 (+€1,355) | R2 | €8,685 | −€1,299 | 8.2% |
| | B + MA50 | 2 (+€1,440) | R3 | €17,405 | −€1,578 | 10.8% |
| | B + MACD | 2 (+€1,364) | R3 | €17,373 | −€1,407 | 10.3% |
| | B + OB | 0 | R3 | €16,800 | −€7,799 | 26.9% |
| | B + OBT | 0 | R3 | €16,800 | −€9,071 | 25.7% |
| | B + M100 | 3 (+€1,706) | R3 | €17,516 | −€1,241 | 10.3% |
| | B + M100 + MACD | 2 (+€1,355) | R3 | €17,369 | −€1,415 | 10.3% |
| | B + PL20 | 0 | R3 | €10,956 | −€5,436 | 17.2% |
| | B + PL30 | 2 (+€1,282) | R3 | €8,707 | −€1,828 | 9.1% |
| | B + PL30 + MACD | 2 (+€1,012) | R3 | €6,660 | −€442 | 5.0% |
| | B + DH30 | 3 (+€1,875) | R3 | €17,588 | −€1,083 | 10.3% |
| | B + NR10 | 4 (+€1,886) | R3 | €17,592 | +€827 | 8.1% |
| | C | 3 (+€398) | R4 | €9,696 | −€1,415 | 6.2% |
| | C + MA20 | 4 (+€426) | R2 | €2,122 | −€249 | 2.0% |
| | C + MA30 | 4 (+€426) | R2 | €2,122 | −€224 | 1.9% |
| | C + MA50 | 4 (+€447) | R3 | €4,247 | −€289 | 2.6% |
| | C + MACD | 4 (+€428) | R3 | €4,245 | −€248 | 2.5% |
| | C + OB | 0 | R4 | €9,600 | −€2,826 | 10.2% |
| | C + OBT | 3 (+€281) | R2 | €2,115 | −€346 | 7.5% |
| | C + M100 | 4 (+€439) | R3 | €4,246 | +€183 | 2.1% |
| | C + M100 + MACD | 5 (+€466) | R3 | €4,249 | +€210 | 2.1% |
| | C + PL20 | 0 | R4 | €4,591 | −€1,776 | 5.7% |
| | C + PL30 | 3 (+€350) | R4 | €3,923 | −€599 | 3.0% |
| | C + PL30 + MACD | 4 (+€307) | R3 | €1,980 | −€126 | 1.4% |
| | C + DH30 | 3 (+€398) | R4 | €9,696 | −€1,415 | 6.2% |
| | C + NR10 | 3 (+€382) | R3 | €4,240 | +€126 | 2.1% |
| | C/4 | 3 (+€99) | R4 | €2,406 | −€351 | 1.6% |
| 2025-12-03 | Ref | 1 (+€24) | R3 | €1,600 | −€244 | 1.0% |
| | Ref + MA20 | 1 (+€24) | R2 | €800 | −€206 | 0.7% |
| | Ref + MA30 | 1 (+€24) | R2 | €800 | −€197 | 0.7% |
| | Ref + MA50 | 1 (+€24) | R3 | €1,600 | −€260 | 1.0% |
| | Ref + MACD | 1 (+€24) | R3 | €1,600 | −€225 | 0.9% |
| | Ref + OB | 1 (+€24) | R2 | €800 | −€189 | 0.7% |
| | Ref + OBT | 1 (+€24) | R2 | €800 | −€189 | 0.7% |
| | Ref + M100 | 1 (+€24) | R3 | €1,600 | −€244 | 1.0% |
| | Ref + M100 + MACD | 1 (+€24) | R3 | €1,600 | −€225 | 0.9% |
| | Ref + PL20 | 1 (+€24) | R3 | €1,042 | −€198 | 0.7% |
| | Ref + PL30 | 1 (+€24) | R3 | €1,042 | −€198 | 0.7% |
| | Ref + PL30 + MACD | 1 (+€24) | R3 | €1,042 | −€188 | 0.7% |
| | Ref + DH30 | 1 (+€24) | R3 | €1,600 | −€244 | 1.0% |
| | Ref + NR10 | 1 (+€24) | R3 | €1,600 | −€71 | 0.8% |
| | A | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% |
| | A + MA20 | 2 (+€160) | R2 | €4,217 | −€804 | 3.1% |
| | A + MA30 | 2 (+€160) | R2 | €4,217 | −€804 | 3.1% |
| | A + MA50 | 2 (+€160) | R2 | €4,217 | −€804 | 3.1% |
| | A + MACD | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% |
| | A + OB | 2 (+€160) | R2 | €4,217 | −€795 | 3.1% |
| | A + OBT | 2 (+€160) | R2 | €4,217 | −€795 | 3.1% |
| | A + M100 | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% |
| | A + M100 + MACD | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% |
| | A + PL20 | 2 (+€160) | R3 | €5,500 | −€461 | 2.6% |
| | A + PL30 | 2 (+€160) | R3 | €5,500 | −€461 | 2.6% |
| | A + PL30 + MACD | 2 (+€160) | R3 | €5,500 | −€461 | 2.6% |
| | A + DH30 | 2 (+€160) | R3 | €6,325 | −€576 | 3.2% |
| | A + NR10 | 1 (+€80) | R3 | €8,417 | −€427 | 4.1% |
| | A/4 | 2 (+€40) | R3 | €2,102 | −€87 | 1.0% |
| | B | 1 (+€256) | R3 | €16,908 | −€2,588 | 10.3% |
| | B + MA20 | 1 (+€256) | R2 | €8,454 | −€2,187 | 7.5% |
| | B + MA30 | 1 (+€256) | R2 | €8,454 | −€2,088 | 7.3% |
| | B + MA50 | 1 (+€256) | R3 | €16,908 | −€2,755 | 10.6% |
| | B + MACD | 1 (+€256) | R3 | €16,908 | −€2,382 | 9.8% |
| | B + OB | 1 (+€256) | R2 | €8,454 | −€2,005 | 7.1% |
| | B + OBT | 1 (+€256) | R2 | €8,454 | −€2,005 | 7.1% |
| | B + M100 | 1 (+€256) | R3 | €16,908 | −€2,588 | 10.3% |
| | B + M100 + MACD | 1 (+€256) | R3 | €16,908 | −€2,382 | 9.8% |
| | B + PL20 | 1 (+€256) | R3 | €11,026 | −€2,105 | 7.9% |
| | B + PL30 | 1 (+€256) | R3 | €11,026 | −€2,105 | 7.9% |
| | B + PL30 + MACD | 1 (+€256) | R3 | €11,026 | −€2,001 | 7.7% |
| | B + DH30 | 1 (+€256) | R3 | €16,908 | −€2,588 | 10.3% |
| | B + NR10 | 1 (+€256) | R3 | €16,908 | −€762 | 8.1% |
| | C | 2 (+€80) | R3 | €4,208 | −€173 | 2.1% |
| | C + MA20 | 2 (+€80) | R2 | €2,104 | −€401 | 1.6% |
| | C + MA30 | 2 (+€80) | R2 | €2,104 | −€401 | 1.6% |
| | C + MA50 | 2 (+€80) | R2 | €2,104 | −€401 | 1.6% |
| | C + MACD | 2 (+€80) | R3 | €4,208 | −€173 | 2.1% |
| | C + OB | 2 (+€80) | R2 | €2,104 | −€397 | 1.5% |
| | C + OBT | 2 (+€80) | R2 | €2,104 | −€397 | 1.5% |
| | C + M100 | 2 (+€80) | R3 | €4,208 | −€173 | 2.1% |
| | C + M100 + MACD | 2 (+€80) | R3 | €4,208 | −€173 | 2.1% |
| | C + PL20 | 2 (+€80) | R3 | €2,744 | −€230 | 1.3% |
| | C + PL30 | 2 (+€80) | R3 | €2,744 | −€230 | 1.3% |
| | C + PL30 + MACD | 2 (+€80) | R3 | €2,744 | −€230 | 1.3% |
| | C + DH30 | 2 (+€80) | R3 | €3,156 | −€287 | 1.6% |
| | C + NR10 | 1 (+€40) | R3 | €4,204 | −€213 | 2.1% |
| | C/4 | 2 (+€20) | R3 | €1,051 | −€43 | 0.5% |

- Every run ends with a Nike ladder open. Nine runs end in profit: C + OB from 2023-12-01, and from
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

### Where the money goes

The first ladder from the 2023-12-01 start (opened 2023-12-22, or 2024-01-08 with + M100), still open 1,077 days later at 36.07
in every run except C + OB, C + OBT and Ref + M100 + MACD:

| Variant | Blended average | Loss on the ladder | Net TP now | TP price | Bounce needed from market | Average cash tied up |
|---|---|---|---|---|---|---|
| Ref | 68.23 | −47% | 36% | 95.52 | 165% | €1.1k |
| Ref + MA20 | 68.45 | −47% | 36% | 95.83 | 166% | €1.1k |
| Ref + MA30 | 70.60 | −49% | 36% | 98.84 | 174% | €1.1k |
| Ref + MA50 | 49.34 | −27% | 36% | 69.07 | 91% | €1.1k |
| Ref + MACD | 45.19 | −20% | 36% | 63.27 | 75% | €1.2k |
| Ref + OB | 55.24 | −35% | 36% | 77.34 | 114% | €1.3k |
| Ref + OBT | 79.44 | −55% | 36% | 111.22 | 208% | €2.0k |
| Ref + M100 | 67.88 | −47% | 36% | 95.04 | 163% | €1.1k |
| Ref + M100 + MACD | 82.30 | closed 2024-09-26, +€72 | 9% | 90.52 | reached | – |
| Ref + PL20 | 73.03 | −51% | 36% | 102.24 | 183% | €0.8k |
| Ref + PL30 | 70.86 | −49% | 36% | 99.20 | 175% | €1.0k |
| Ref + PL30 + MACD | 52.54 | −31% | 36% | 73.56 | 104% | €0.8k |
| Ref + DH30 | 73.37 | −51% | 36% | 102.72 | 185% | €0.9k |
| Ref + NR10 | 68.23 | −47% | 36% | 95.52 | 165% | €1.1k |
| A | 68.28 | −47% | 36% | 95.59 | 165% | €6.0k |
| A + MA20 | 68.51 | −47% | 36% | 95.91 | 166% | €5.8k |
| A + MA30 | 70.66 | −49% | 36% | 98.92 | 174% | €5.9k |
| A + MA50 | 71.68 | −50% | 36% | 100.36 | 178% | €5.8k |
| A + MACD | 68.08 | −47% | 36% | 95.32 | 164% | €5.9k |
| A + OB | 76.76 | −53% | 36% | 107.46 | 198% | €5.8k |
| A + OBT | 84.72 | −57% | 36% | 118.60 | 229% | €6.4k |
| A + M100 | 67.93 | −47% | 36% | 95.10 | 164% | €6.0k |
| A + M100 + MACD | 68.18 | −47% | 36% | 95.46 | 165% | €5.8k |
| A + PL20 | 73.12 | −51% | 36% | 102.37 | 184% | €4.2k |
| A + PL30 | 70.92 | −49% | 36% | 99.29 | 175% | €5.3k |
| A + PL30 + MACD | 72.59 | −50% | 36% | 101.63 | 182% | €4.1k |
| A + DH30 | 73.45 | −51% | 36% | 102.83 | 185% | €4.8k |
| A + NR10 | 68.28 | −47% | 36% | 95.59 | 165% | €6.0k |
| A/4 | 68.28 | −47% | 36% | 95.59 | 165% | €1.5k |
| B | 68.28 | −47% | 36% | 95.59 | 165% | €12.0k |
| B + MA20 | 68.51 | −47% | 36% | 95.91 | 166% | €11.7k |
| B + MA30 | 70.66 | −49% | 36% | 98.92 | 174% | €11.7k |
| B + MA50 | 71.68 | −50% | 36% | 100.36 | 178% | €11.6k |
| B + MACD | 68.08 | −47% | 36% | 95.32 | 164% | €11.7k |
| B + OB | 76.76 | −53% | 36% | 107.46 | 198% | €11.6k |
| B + OBT | 84.72 | −57% | 36% | 118.60 | 229% | €12.8k |
| B + M100 | 67.93 | −47% | 36% | 95.10 | 164% | €12.0k |
| B + M100 + MACD | 68.18 | −47% | 36% | 95.46 | 165% | €11.7k |
| B + PL20 | 73.12 | −51% | 36% | 102.37 | 184% | €8.4k |
| B + PL30 | 70.92 | −49% | 36% | 99.29 | 175% | €10.6k |
| B + PL30 + MACD | 72.59 | −50% | 36% | 101.63 | 182% | €8.2k |
| B + DH30 | 73.45 | −51% | 36% | 102.83 | 185% | €9.7k |
| B + NR10 | 68.28 | −47% | 36% | 95.59 | 165% | €12.0k |
| C | 54.09 | −33% | 2% (fixed) | 55.29 | 53% | €4.2k |
| C + MA20 | 52.89 | −32% | 2% (fixed) | 54.06 | 50% | €4.0k |
| C + MA30 | 52.61 | −31% | 2% (fixed) | 53.78 | 49% | €3.9k |
| C + MA50 | 55.42 | −35% | 2% (fixed) | 56.65 | 57% | €3.8k |
| C + MACD | 53.90 | −33% | 2% (fixed) | 55.09 | 53% | €4.1k |
| C + OB | 63.78 | closed 2025-06-27, +€814 | 2% (fixed) | 65.20 | reached | – |
| C + OBT | 78.23 | closed 2025-02-24, +€192 | 2% (fixed) | 79.97 | reached | – |
| C + M100 | 53.99 | −33% | 2% (fixed) | 55.19 | 53% | €4.2k |
| C + M100 + MACD | 53.92 | −33% | 2% (fixed) | 55.12 | 53% | €4.1k |
| C + PL20 | 59.44 | −39% | 2% (fixed) | 60.76 | 68% | €2.5k |
| C + PL30 | 58.00 | −38% | 2% (fixed) | 59.29 | 64% | €3.2k |
| C + PL30 + MACD | 59.11 | −39% | 2% (fixed) | 60.43 | 68% | €2.4k |
| C + DH30 | 57.99 | −38% | 2% (fixed) | 59.28 | 64% | €3.0k |
| C + NR10 | 54.09 | −33% | 2% (fixed) | 55.29 | 53% | €4.2k |
| C/4 | 54.09 | −33% | 2% (fixed) | 55.29 | 53% | €1.1k |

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
  2024-02-12. This is the best combination tested, and it still leaves A, B and C with the full loss
  when the ladder is opened near the top.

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
- An MA100 entry gate (no new ladder while the average is rising) plus the MACD rung gate is the best
  combination tested. Ref is better from all three starts, A and C better or equal, B worse from one.
  Its gains come from two events: a rally it did not buy in autumn 2025, and one TP reached by 10 cents.
- Over the full decline it still does nothing for A, B and C. A ladder opened near the top is bought
  all the way down under every rule tested.
- Ref + MACD and Ref + PL30 lose less than the base from all three starts. A + MACD and C + MACD are
  better or equal. Every other combination is worse than its base from at least one.
