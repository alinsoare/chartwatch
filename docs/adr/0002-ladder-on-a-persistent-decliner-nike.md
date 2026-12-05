# ADR 0002: Ladder behaviour on a persistent decliner (Nike)

**Status:** proposed — tests not run yet.

## Context

The ladder has no stop-loss. It relies on a falling instrument coming back to the blended TP. Nike
(`NKE.US`) is the clearest case where it does not. From 2023-12-01 to 2026-12-03 it fell from 113.48 to
36.07 (−68%), with a maximum fall of 73% and no recovery.

It is the worst instrument on the Dow 30 + Euro Stoxx 50 list in the ADR 0001 portfolio runs (€40k,
seeds 1–50, start 2023-12-01). The P/L below is realized plus open at market at the end, as an average
per run:

| Setup | NKE P/L per run | Open at the end | Closes per run |
|---|---|---|---|
| Half rungs, max 20 | −€3,322 | 44 of 50 runs, mostly R3 | 0.3 |
| Quarter + R4 safety net | −€3,018 | 50 of 50 runs, at R4 | 0.0 |

The next worst are BMW.DE (−€1,184) and MBG.DE (−€1,062). In the half-rung runs, Nike's
−€3.3k is about 29% of the median 3y profit from that start (€11.6k).

## Question

How much does each of the three strongest ADR 0001 rule sets lose on one instrument that never
recovers? Where does the money go: rungs filled, average cost, the bounce needed to reach TP, capital
tied up and days stuck? Can a change limited to the deep rungs cap that loss without hurting the
universes where ladders recover?

## Variants

The three strongest rule sets in ADR 0001, each best on a different criterion:

| | Variant | Why it is in | Sizing (% of basis) | Triggers | Net TP | Other |
|---|---|---|---|---|---|---|
| A | Half rungs, max 20 | ADR 0001 Decision: preferred for risk, turnover and automation (watchlist 25.1%/yr, worst DD 20.2%) | 4 / 6.5 / 10.5 | −23.6 / −38.2 | 5 / 3 / 2 | max 20 open |
| B | 8/13/21%, no limit | Highest watchlist return in the Decision table (28.7%/yr, worst DD 16.6%) | 8 / 13 / 21 | −23.6 / −38.2 | 8 / 5 / 3 | no open limit |
| C | Quarter rungs + R4 safety net | Only rule set with a positive last year on the blue chips (+7.3%, stuck ladders halved) | 2 / 3.25 / 5.25 / 13.5 | −23.6 / −38.2 / −45 | 5 / 3 / 2 / 2, R4 without escalation | max 40 open, 15% cash reserve |

All three use entry score ≥ 2 at the close, R2+ as resting limits at the re-anchored trigger, TP as a
resting limit, and 1%-per-30-days escalation, except R4 in C.

## Data

- Bars: `.orchestration/state/tune-bluechip-ladder.research/bluechips.db` (gitignored, local only),
  `NKE.US` D1 from 2021-01-04 to 2026-12-03, 1,487 bars. To rebuild it, run `fetch.py` from the same folder
  with an output path and a symbol CSV: `python fetch.py <out.db> <symbols.csv>`.
- Node 24 or later (`node:sqlite`). The shell default here is v18.
- Symbol file: a CSV with a `symbol` header and `NKE.US` on the next line.

## Protocol

1. **Nike alone.** Capital €40k, starts 2023-12-01 (3y) and 2025-12-03 (1y), end 2026-12-03. Also
   start at the 2024 local high, so a ladder opens near the top. With one instrument, seeds do not matter.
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

Add `--json` for the per-ladder detail (`openAtEnd`, `closed`, `equityCurve`).

## Decision

Pending the tests.
