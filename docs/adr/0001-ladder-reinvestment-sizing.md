# ADR 0001: Ladder reinvestment / rung-sizing strategy

**Status:** accepted — keep static EUR rung sizing for now; findings below guide a future reinvestment feature.

## Context

Rungs are sized with fixed EUR amounts from `settings.js`: `RUNG_AMOUNTS_EUR = [300, 500, 800, 1300]`,
Fibonacci triggers `-23.6/-38.2/-61.8`%, net TP `[8, 5, 3, 2]`%. These never grow with the account,
so each rung becomes a shrinking share of the portfolio as it compounds.

We backtested whether rung sizes should scale with account growth ("reinvestment") against the real
production code (`computeLadders`, `computeRankings`, `scoreInstrument`) on the 71-instrument XTB
universe and its top-10 / worst-10 subsets.

## Decision

Keep static EUR rung amounts. Do not ship dynamic sizing yet; record the findings for the next attempt.

## Findings

### Sizing basis
Use **initial balance + deposits + cumulative realized profit**, ignoring unrealized P/L. With no
stop-loss and no losing closes, this basis never decreases, so rung sizes never shrink mid-drawdown.
- Equity is wrong: it dips during exactly the drawdowns this strategy averages into.
- Cash-only is worse: it whipsaws with every buy and sell.

### Sizing scheme
**%-of-basis** (R1–R4 as fixed % of the basis when the ladder opens, frozen for its life) beats
**scale-factor-with-cap** (uncapped, 2x, 3x; recomputed monthly). %-of-basis is more conservative than
even cap=2, because it shrinks new entries when other positions are underwater.

Freezing sizes at ladder open is required: `inferActiveRung` derives the active rung from cumulative
rung amounts, so resizing mid-ladder would reinterpret money already invested.

### %-of-basis scales tested

| Scale | Result |
|---|---|
| `3/5/8/13%` | Baseline: safe, modest returns |
| `5/8/13/21%` | More profit, similar trade count |
| `8/13/21/34%` | Most profit of the 4-rung scales; 34% R4 too concentrated to use as-is |
| `8/12/18/27%` | Same with R4 pulled back |
| `8/13/21%` (3 rungs) | Recommended for narrow universes; loses nothing where R4 is never used |
| `13/21/34%` | Blocked entries jumped 10 → 307; the point where bigger bets stop being free |

Larger percentages raise profit at roughly the same trade count, until they start exhausting capital.

### Rung count depends on universe breadth
In the 3-year backtest R4 was used 0 times on top-10 and worst-10, and once (helpfully) on the full 71.
Broader universes hit deep drawdowns more often, so a narrow watchlist can drop R4; the full universe
should keep it.

### Concentration risk
Under %-of-basis, rung percentages draw on one shared pool, so their sum (e.g. `8+13+21+34 = 76%`) is
the worst-case share of the account tied up in one fully escalated ladder. Scale-factor sizing has no
equivalent risk.

### Ranking validation (side finding)
Worst-10 returned +17% vs +121% for top-10 over 3 years with identical sizing, so `scoreInstrument`
ranking adds real value on its own.

### Methodology notes
- To test rung count, hold R1–R3 fixed and add/remove R4 only. Comparing scales with different R1 sizes
  tests bet size instead: profit per trade scales roughly with R1.
- Always state the backtest window. A 2026-only run gives about 10%/year, which is not comparable to
  multi-year compounded figures.

## Consequences

- If reinvestment ships: use the realized-profit basis above, `8/13/21%` for a narrow watchlist and
  `8/12/18/27%` for the full universe, with sizes frozen at ladder open.
- Decide and enforce a cap on the sum of rung percentages before shipping.
- `web/reports/ladder.js` derives all bounds from `settings.rungAmountsEur.length`, so N rungs need only
  matching `rungTriggersPct`/`rungNetTpPct` slices; the engine change is computing `rungAmountsEur`
  dynamically.
- The multi-run harnesses (`tools/ladder_backtest_*.mjs`) were deleted; this ADR is their only record.
  The single-instrument harness `tools/ladder_backtest.mjs` remains and uses the production modules, but
  reads `RUNG_AMOUNTS_EUR` directly and must switch to `settings.rungAmountsEur` for dynamic sizing.
