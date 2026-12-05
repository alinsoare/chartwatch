# ADR 0002: Ladder behaviour on a persistent decliner (Nike)

**Status:** accepted — tests run; no rule change. No tested rule set caps the loss on an instrument that never recovers.

## Rules for this ADR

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

It is the worst instrument on the Dow 30 + Euro Stoxx 50 list in the ADR 0001 portfolio runs (€40k,
seeds 1–50, start 2023-12-01). The next worst are BMW.DE and MBG.DE, at about a third of Nike's loss.

The app ships static EUR rungs (`web/reports/settings.js`). They are the reference every variant is
measured against.

## Question

How much does each of the three strongest ADR 0001 rule sets lose on one instrument that never
recovers? Where does the money go: rungs filled, average cost, the bounce needed to reach TP, capital
tied up and days stuck? Can a change limited to the deep rungs cap that loss without hurting the
universes where ladders recover?

## Variants

The three strongest rule sets in ADR 0001, each best on a different criterion, measured against the
current main rules:

| | Variant | Why it is in | Sizing (% of basis) | Triggers | Net TP | Other |
|---|---|---|---|---|---|---|
| Ref | Current main rules | What the app runs today | €300 / 500 / 800 / 1,300 fixed | −23.6 / −38.2 / −61.8 | 8 / 5 / 3 / 2 | no open limit, €2,900 per ladder |
| A | Half rungs, max 20 | ADR 0001 Decision: preferred for risk, turnover and automation (watchlist 25.1%/yr, worst DD 20.2%) | 4 / 6.5 / 10.5 | −23.6 / −38.2 | 5 / 3 / 2 | max 20 open |
| B | 8/13/21%, no limit | Highest watchlist return in the Decision table (28.7%/yr, worst DD 16.6%) | 8 / 13 / 21 | −23.6 / −38.2 | 8 / 5 / 3 | no open limit |
| C | Quarter rungs + R4 safety net | Only rule set with a positive last year on the blue chips (+7.3%, stuck ladders halved) | 2 / 3.25 / 5.25 / 13.5 | −23.6 / −38.2 / −45 | 5 / 3 / 2 / 2, R4 without escalation | max 40 open, 15% cash reserve |

All of them use entry score ≥ 2 at the close, R2+ as resting limits at the re-anchored trigger, TP as a
resting limit, and 1%-per-30-days escalation, except R4 in C.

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
2. **Nike inside the portfolio.** Run the bluechip protocol from ADR 0001 (80 names, seeds 1–50, the four
   3y starts plus the 1y start). Report NKE's own P/L per run next to the portfolio totals, to show what
   one decliner costs the account.
3. **Per ladder, record:** fill dates and prices for each rung, blended average, TP price and the bounce
   needed from the last fill, cash tied up over time, days open, and P/L at the end.
4. **If a deep-rung change is tried,** it must be rerun on the watchlist and the large caps with the
   ADR 0001 qualify rule before it counts.

Commands, from the repository root:

```bash
DB=.orchestration/state/tune-bluechip-ladder.research/bluechips.db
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

```bash
node tools/ladder_portfolio_backtest.mjs --db $DB --symbols nke.csv --capital 40000 --start 2023-12-01 --sizing static
```

Add `--json` for the per-ladder detail (`openAtEnd`, `closed`, `equityCurve`). It does not include rung
fills or TP prices. Those came from a local copy of the tool that also reports each ladder's legs and
active level.

## Results

P/L is realized plus open at market. €40k, end 2026-12-03.

### Nike alone

| Start | Variant | Closes (net) | Open at the end | In | Total P/L | Max DD |
|---|---|---|---|---|---|---|
| 2023-12-01 | Ref | 0 | R3 | €1,600 | −€754 | 2.7% |
| | A | 0 | R3 | €8,400 | −€3,962 | 13.8% |
| | B | 0 | R3 | €16,800 | −€7,925 | 26.7% |
| | C | 0 | R4 | €9,600 | −€3,198 | 10.9% |
| 2024-02-12 | Ref | 2 (+€136) | R3 | €1,600 | −€352 | 1.5% |
| | A | 3 (+€799) | R3 | €8,568 | −€1,819 | 7.7% |
| | B | 3 (+€1,875) | R3 | €17,588 | −€1,083 | 10.3% |
| | C | 3 (+€398) | R4 | €9,696 | −€1,415 | 6.2% |
| 2025-12-03 | Ref | 1 (+€24) | R3 | €1,600 | −€244 | 1.0% |
| | A | 2 (+€160) | R3 | €8,434 | −€348 | 4.1% |
| | B | 1 (+€256) | R3 | €16,908 | −€2,588 | 10.3% |
| | C | 2 (+€80) | R3 | €4,208 | −€173 | 2.1% |

Every run ends with a Nike ladder open at its deepest or second-deepest rung.

### Where the money goes

The ladder opened on 2023-12-22 from the 2023-12-01 start, still open 1,077 days later at 36.07:

| Variant | Blended average | Loss on the ladder | Net TP now | TP price | Bounce needed from market | Average cash tied up |
|---|---|---|---|---|---|---|
| Ref | 68.23 | −47% | 36% | 95.52 | 165% | €1.1k |
| A | 68.28 | −47% | 36% | 95.59 | 165% | €6.0k |
| B | 68.28 | −47% | 36% | 95.59 | 165% | €12.0k |
| C | 54.09 | −33% | 2% (fixed) | 55.29 | 53% | €4.2k |

Ref, A and B buy at the same three prices and differ only in euros. C's R4 brings the TP much nearer,
but adds €5,400, so its euro loss is close to A's.

### Nike inside the portfolio

80 names, seeds 1–50. NKE P/L per run, with its share of that start's median profit:

| Start | Ref | A | B | C |
|---|---|---|---|---|
| 2023-12-01 | −€754 (6%) | −€3,322 (29%) | −€2,697 (17%) | −€3,018 (25%) |
| 2023-12-03 | −€754 (6%) | −€2,942 (20%) | −€2,651 (19%) | −€3,033 (23%) |
| 2024-01-02 | −€753 (7%) | −€3,950 (35%) | −€5,318 (48%) | −€3,010 (26%) |
| 2024-03-01 | −€352 (3%) | +€334 | −€3,035 (22%) | −€276 (2%) |
| 2025-12-03 | −€244 (11%) | −€20 | −€53 | +€78 |
| Worst single run | −€754 | −€4,460 | −€8,863 | −€3,265 |
| Median profit, 3y starts | €10.9–11.9k | €11.4–15.9k | €11.2–16.3k | €11.6–13.4k |
| Median profit, 1y start | +€2.2k | −€1.5k | −€1.0k | +€2.9k |
| Worst DD across starts | 6.3–6.7% | 17.9–24.6% | 22.7–29.0% | 11.1–21.2% |

Nike is the worst instrument in most 3y starts for every variant. Entry timing matters as much as the
rules: from 2024-03-01 the ladders skip the first leg down and most variants end near zero on Nike.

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

### Ref: current main rules

- Seed-invariant. There is no open limit and cash never blocks a buy (0 blocked entries and adds), so
  each start is one run.
- 3y ladder: R1 108.04 (2023-12-22), R2 77.13, R3 56.37. In €1,600, 4% of the account.
- R4 never fills. Its trigger re-anchors from −61.8% to −71.4%, a price of 30.87. Nike's low was 31.97
  on 2026-10-02, 3% above it. A slightly deeper fall adds €1,300 and takes the ladder to €2,900.
- The first three 3y starts hold the same ladder, hence the same −€754. From 2024-03-01 the December
  2023 entry is skipped: 2 closes, then a ladder opened 2025-07-21 at 74.02, ending −€352.
- From 2024-02-12 alone: closes of +€56 and +€80 at R2 after 206 and 278 days, then R3 at 44.93 with a
  blended average of 51.90 and a TP at 61.71 (71% above market).
- Its safety is the fixed euro amount, not the exit. It loses the same 47% of the ladder as A and B.

### A: half rungs, max 20

- Same fills as Ref at 5.3 times the size: €1,600 / 2,600 / 4,200. In €8,400, 21% of the account.
- In the portfolio the 20 slots decide whether Nike is held. Open at the end in 44, 40, 50, 11 and 16 of
  50 runs for the five starts. When held from a 3y start it is almost always at R3.
- Cash is tight (390–540 blocked adds per run on 3y), but Nike's R3 still filled in nearly every run
  that held it, so cash does not protect against the decliner.
- 2024-03-01: +€334 per run. The ladders trade in and out (2.7 closes per run) and the slot then goes to
  another name; worst run −€2,791.
- 1y start: Nike is held in 16 of 50 runs, only at R1 (−€20). The account's negative median comes from
  EL.PA, BMW.DE and MC.PA, not Nike.
- From 2024-02-12 alone the 5% R1 target closes one ladder in 10 days (+€81), then re-enters at 74.25
  on 2025-09-10 and rides to R3.

### B: 8/13/21%, no limit

- Twice A: €3,200 / 5,200 / 8,400. In €16,800, 42% of the account in one name. Alone: −€7,925, DD 26.7%.
- With no open limit the portfolio runs out of cash (490–700 blocked adds per run). Nike ends at R2 in
  15–25 of 50 runs, which lowers the average loss below A's in two starts.
- The average hides the tail. When all three rungs fill, the loss is €8.2–8.9k in every 3y start.
- From 2024-02-12 alone the wider 8/5/3 targets hold the third ladder to R2 (150 days, +€435) where A
  and C closed at R1. It re-enters later and lower (64.22 on 2026-02-04, R3 at 37.18), ending with the
  smallest loss on the ladder (−17%) and −€1,083 in total.
- 1y alone it is the worst (−€2,588): full size straight into a falling year.
- 1y portfolio: Nike is held in only 2 of 50 runs, so −€53 says nothing about the rules.

### C: quarter rungs + R4 safety net

- R1–R3 are half of A: €800 / 1,300 / 2,100, €4,200 in total. R4 alone is €5,400.
- R4's trigger re-anchors from −45% to −54.6% (49.03). It filled at the open, 46.56, on 2026-04-01.
- Before R4 the ladder was €4,200 at an average of 68.28, worth −€1,981 at 36.07. The R4 lot is −€1,217
  on its own. R4 raised the loss from about €2.0k to €3.2k in exchange for a TP at 55.29 instead of 95.59.
- The cash reserve and the 40 slots do not keep Nike out: R4 is reached in 49–50 of 50 runs from the
  first three starts, and the loss barely moves with the seed (worst −€3,265).
- 2024-03-01: 3.2 closes per run, −€276; R4 in 13 of 50 runs.
- From 2024-02-12 alone: R4 at 39.85 on 2026-08-17, average 44.37, TP 45.35, 26% above market. This is
  the nearest TP of any run.
- 1y: +€78 on Nike and the only %-of-basis variant with a positive median (+€2.9k), as in ADR 0001.

## Decision

No rule change.

- The loss on an instrument that never recovers is set by how much the rungs put in. Ref, A and B lose
  the same 47% of the ladder; the euro loss follows the rung size.
- None of the three ADR 0001 rule sets caps it. The R4 safety net in C lowers the loss as a share of the
  ladder but puts more in, so its euro loss stays close to A's.
- The current main rules stay as shipped. Their fixed €2,900 per ladder keeps one decliner at 3–11% of
  the median profit, against 17–48% for the %-of-basis rule sets on the worst starts.
- No deep-rung change was tried, so nothing was rerun on the watchlist or the large caps. Whether such a
  change can cap the loss stays open. It would have to limit the euros added below R2, since a nearer TP
  alone did not help.
