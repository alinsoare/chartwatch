# Design

## Context

See proposal.md for the motivation and the request file for the settled rules. `runPortfolio` walks the days. Each day it closes ladders first (`exitFill`), then adds rungs as resting limits on `computeLadders`' re-anchored triggers, then funds R1 candidates from `entersOn(s, i)`, alphabetically, by `rank` or by a seeded shuffle, using the `claimed` set. `loadSeries` cleans the bars (`cleanBars`) and precomputes per-bar signals (`screenSignals`) from the first bar on or after `--start`. `computeSwingStructure` (`web/indicators/ob-structure.js`) treats the newest bar of its input as still forming: confirmation scans stop at `n − 2`. Its first two pivots are base pivots with `isConfirmed` false. On a 420-bar window it costs about 0.05 ms per bar (measured on `S0LR.DE`), so a reading per bar over the full history of 173 instruments takes seconds.

`data/market.db` has `bars(symbol, timeframe, ts, open, high, low, close, volume)` with D1 timestamps at 00:00 UTC, which is exactly what `loadSeries` queries. 151 of the 173 enabled instruments have 420 raw D1 bars before 2023-12-01. The other 22 (for example `ASWC.DE`, `CD91.DE`, `VUAA.DE`) are listed later or have short histories, so the eligibility rule admits them later. Task 1.2 records the exact list from cleaned bars.

## Goals / Non-Goals

**Goals:**
- The settled trigger, fill, priority, eligibility, scaled-ladder and exit rules as options that are causal and unit-checkable.
- A classifier value the Node tool computes itself on the same cleaned closes it trades, provably equal to Python's measures.
- Byte-identical output for every run that uses none of them.

**Non-Goals:**
- A committed sweep driver. The ADR section lists the exact CLI commands, and the check scripts live in the git-ignored research folder, as in earlier changes.
- A committed tool for ADR 0003's rise percentiles. This change commits the trigger, not the measurement (see Risks).
- FX conversion, fees or slippage. They are unchanged from the tool.

## Decisions

1. **Readings on the 420-bar window, from bars up to `i`.** It is the chart's and the screener's window (`SCAN_BAR_CAP`), the window ADR 0002's swing gates used, and with `minHistory` 420 it is always full when a signal counts. The alternative, full history as in ADR 0003's measurements, makes the structure depend on bars decades old that no chart shows. Passing bars up to `i`, never `i + 1`, keeps it causal. The cost is that the indicator's own "forming bar" rule reads a pivot one bar after its `confirmationBarIndex`, which is also what the chart shows at the close. "May fire on the bar that confirms it" therefore means the first bar whose reading contains the pivot. Readings are computed from bar 0 of the history so that fire and cancel state never depends on `--start`.
2. **Compact readings, pure trigger function.** A reading per bar holds H, H′, L, L′ and the latest lower-low time, not the pivot list. The trigger state machine (`swingTriggers(bars, readings, mode)`) is a pure function over readings and closes. Fire and cancel sets are keyed by H's bar time. Tests inject readings for exact trigger cases and use real `computeSwingStructure` output for the lookahead and confirmation cases. Strict comparisons follow the grill's wording ("above", "below"): an equal low is neither a higher low nor a lower low.
3. **Signals precomputed per instrument, independent of the portfolio.** This matches how `score` entries work. A fired trigger that cannot be funded is dropped, not kept armed. An armed trigger would fill later at a price that no longer reflects the trigger bar, and it would break "once per higher high". A taken instrument is not counted as blocked, as today; a cash or cap block is.
4. **Next-open fill in the entries step of the fill day.** At `(symbol, i)` the loop asks whether bar `i − 1` signalled, fills at `bars[i].open`, and keeps `decision = i − 1`, the same field `rank` and `no-rungs` already read. As with `monthly`, the new ladder is first evaluated on the next bar, so an intraday TP or rung after the open on the fill bar is not simulated. It is conservative and keeps one rule for both open fills. The swing modes always fill this way, so `entryFill` only matters for close-filled modes, which is how the Ref baseline gets its next-open entry.
5. **Classifier ported to JS, not called in Python.** The tool is Node with no build step, and the classifier fetches from Yahoo. Calling Python per decision bar would mix runtimes, be slow, and read other prices than the trade. `tools/classifier.mjs` mirrors `measures()` and `band()`, sums in the same order, and reads the tool's cleaned closes, so a split that `cleanBars` back-adjusts cannot show as a crash in the 1y return. The grill's "missing measure scores neutral" is implemented as 0 points with the weight kept (divide by 16). That differs from `classify()`, which drops the weight, on histories under 757 closes. The fixture checks both forms, so the difference is explicit. `tests/test_classifier_fixture.py` regenerates the fixture from Python under `gate_full`, so a change to the Python constants fails a gate. It does not drift silently.
6. **Scaled limits bypass re-anchoring; TP stays in `computeLadders`.** The grill fixes R2 and R3 at absolute prices. `computeLadders`' re-anchoring would move R3 after a gap-down R2. So the rung loop reads `lad.levels[k]` instead of `basePrice × (1 + effectiveTrigger)` for scaled ladders. The per-ladder settings still carry `rungNetTpPct = [50r, 30r, 20r]`, so the tax gross-up, escalation and sale accounting remain production code. A gap under L is taken literally: R2 still rests at L.
7. **Lower-low exit as "newer than at decision".** Comparing the latest lower-low time with the one stored at the decision bar works for every entry mode. For swing entries it matches the cancellation rule, because a trigger only fires while no lower low after H exists. The sale is a pending order executed at the next open, before that bar's `exitFill`. Losses go through `computeLadders`, whose `netProfitFromGross` already returns a loss in full, and `capital + realized` already lowers the basis.
8. **New keys only when set.** Earlier options recorded `null` when unset, which changed the JSON of default runs. Here the human asked for byte-identical default runs. So the five option keys, `rungReach` and `stuckAtEnd` are written only when used, and the check is a plain `cmp` of pre- and post-change output.
9. **Stuck money as in ADR 0002.** "Ladders over 50% from their TP (in)" is the stuck measure the ADRs already report: the active rung's exit price more than 50% above the last close. P/L is end equity minus capital ("P/L is realized plus open at market").
10. **Exact rung count through the price unit, not a second rung model.** `computeLadders` stays the single source of exit prices, triggers and sell-now figures and may not be edited. Its whole-share rule compares a rung's euro shortfall with one share's price, and every figure the tool reads from it is invariant when prices are divided and volumes multiplied by the same factor. So the tool evaluates each ladder with prices divided by a large power of two and volumes multiplied by it, and scales price-valued outputs back. A power of two keeps the arithmetic bit-exact, so a ladder the rule never touched gives the same numbers as before. Rejected: re-deriving the rung and its exit price in the tool (two models of one ladder), and a tool-only option (the default would keep modelling a whole-share constraint the tool's own fills do not have). The same pass sets every leg's current price to the instrument's last close before the end-of-run valuation.

## Research protocol

`$DB` is the main checkout's `data/market.db`. From the worktree root, `R=../../state/swing-trigger-ladder.research`. `$R/symbols173.csv` has a `symbol` header and the 173 `ticker` values of the enabled rows of `data/symbols.csv`. Common flags: `--db $DB --symbols $R/symbols173.csv --capital 40000 --min-history 420 --priority classifier --json`. For each start S in 2023-12-01, 2024-02-12 and 2025-12-03, with no `--end`, five commands are run, and each output is saved as `$R/results/<S>_<name>.json`:

| name | flags | runs |
|---|---|---|
| `A` | `--sizing pct:8/13/21@8/5/3 --entry swing-hh,swing-hh-hl --swing-exit none,lower-low` | 4 |
| `B` | `--sizing pct:4/6.5/10.5@5/3/2 --max-open 20 --entry swing-hh,swing-hh-hl --swing-exit none,lower-low` | 4 |
| `A-scaled` | `--sizing pct:8/13/21 --ladder scaled --entry swing-hh,swing-hh-hl --swing-exit none,lower-low` | 4 |
| `B-scaled` | `--sizing pct:4/6.5/10.5 --max-open 20 --ladder scaled --entry swing-hh,swing-hh-hl --swing-exit none,lower-low` | 4 |
| `Ref` | `--sizing static --entry score --entry-fill next-open` | 1 |

That gives 51 runs. The scaled ladder is run with both variants' rung sizes and caps, both triggers, both exits and all starts, because the verdict compares every configuration from both early starts. Ref is funded by the same classifier priority and eligibility, so it differs from the swing runs only in trigger and ladder. `check_runs.mjs` confirms 17 results per start, 173 instruments, an empty `missing`, a last bar of 2026-12-03, and the accounting identity in each run. `verdict.mjs` applies the verdict rule of task 4.3 on unrounded values and writes `$R/verdict.json`. `check_adr.mjs` parses the ADR tables against the results and the verdict.

ADR section, in ADR 0003's terse table style: the protocol and commands, the eligible-late list from task 1.2, a P/L and stuck-money table (rows: Ref and the 16 configurations; cells `+€a / +€b / +€c` from the three starts, stuck as `n (€x)`; last column the verdict: `adopt`, or the failed criteria), a table of ladders reaching R2 (`reached/ladders` for stocks, ETFs and others, per start), and short findings. The status line names the trigger test. The open point "needs a committed tool" is rewritten to name the committed commands for the trigger results and to say the rise percentiles still have none. Decision gains one bullet only when a configuration is adopted.

## Risks / Trade-offs

- [The request says to close ADR 0003's committed-tool open point, but that point is about the rise percentiles, which this change does not reproduce] → The open point is narrowed truthfully rather than closed. This is reported to the human; a measurement mode would be a separate change.
- [The 420-bar window and the forming-bar lag are readings of "computed from bars up to the current bar"] → Decision 1 states both, and the lookahead checks prove causality whichever window is chosen.
- [Repainting: a window shift can change older pivots] → Fire and cancel state is monotone and keyed by bar time, so a repainted pivot cannot fire twice or revive a cancelled high.
- [Mixed quote currencies in one EUR account] → Unchanged tool behaviour, stated in the ADR protocol.
- [Live `data/market.db` changing between runs] → `check_runs.mjs` asserts the last bar of 2026-12-03 for every run, and a sync before the research is visible as a changed last bar.

## Migration Plan

None. Dev-only options that default off. Rolling back is reverting the seam files.
