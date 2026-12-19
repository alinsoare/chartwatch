## Context

See proposal.md (Why) and specs/ladder-portfolio-backtest/spec.md. Today `runPortfolio` handles each day in order: exits first, then rung adds (one `states` loop, buy limit at `basePrice × (1 + effectiveTrigger)`, filled at `min(open, trigger)`), then new entries. Entries are funded alphabetically from `todays`, and each one checks `amount ≤ cash`. Series are plain objects, and tests inject precomputed arrays (`atr`, `psarAbove`, `resistance`, `score`), which `runPortfolio` reads with `s.x?.[i]`.

## Goals / Non-Goals

**Goals:** causal trend readings; three protections and a reserve that combine freely; default runs unchanged down to the byte.

**Non-Goals:** running the experiment, writing the ADR, changing `loadSeries` or `screenSignals`, counters for suppressed rungs, any change under `web/`.

## Decisions

1. **`trendSeries(bars, mode)` is exported and returns `{ ok: (boolean|null)[], strength: (number|null)[] }`.** `runPortfolio` builds it once per series for the run's `trendMode`, unless the series supplies `s.trend[mode]`. That injection point matches how tests already pass `atr` and `resistance`, so protection tests can set readings per bar without 200-bar fixtures. One end-to-end test also exercises the computed path. Computing it in `loadSeries` was rejected: hand-built series passed straight to `runPortfolio` would then lack it. The cost per run is O(bars) per measure, so it needs no cache.
2. **SMA200 is a rolling sum over closes. EMAs come from `smaSeededEma` imported from `web/indicators/series-math.js`.** Its NaN warm-up maps to unknown. Reusing the chart's EMA keeps the readings identical to what the chart shows. Nothing in `web/` is edited.
3. **Entry trend index.** A helper returns the decision bar for an entry. For a close fill it is the entry bar, for `monthly` it is `i − 1`, and for `macd-limit` it is the order's `signalIndex` (the pending order gains that field), even when the order fills on `s + 2`. The ladder stores `entryTrendOk` at open. `no-rungs` reads it in the add loop, and `rank` uses the same index. Reading the bar before the fill for `macd-limit` was rejected. The request ties the entry trend to the signal bar's close, and that is the close on which the order was placed. Every decision bar is at or before the fill, so no decision reads a close that is not yet known.
4. **Entries are collected, then funded.** The entry loop first gathers that day's fillable candidates (the `macd-limit` order bookkeeping stays where it is). With `rank`, it sorts them on the key (group: OK=0, unknown=1, not OK=2; strength descending; symbol). It then funds them in that order. Sorting `todays` before the loop was rejected: a `macd-limit` candidate is fillable only inside the loop (its low must reach the limit), so the sort would run before fillability is known. Without `rank` the list is already alphabetical, so the order and the results are unchanged.
5. **Gating lives in the add loop.** `gated-rungs` skips the add when the reading at `lad.indexToday − 1` is `false`. `no-rungs` skips it when `entryTrendOk === false`. Neither counts as `blocked.adds`, because blocked means short of cash, and keeping that meaning keeps blocked counts comparable across runs.
6. **Reserve check:** `cash − amount < reservePct / 100 × (capital + realized) − 1e-9` blocks the entry. The basis is the same one sizing uses (ADR 0001). The add rule is untouched.
7. **CLI separators: a comma means alternatives (one run each) and `+` means a combination within one run.** This matches the existing lists and `score+candle`, and lets one invocation compare several measures, protections and reserves. `none` is the no-protection item, so a baseline and protected runs share one table. Rejected: one protection combination per invocation, which would need separate invocations whose baseline and protected runs cannot share a table. `--trend` without `--protect`, or the reverse, is refused, because a measure with nothing consulting it would emit duplicate runs that look different.
8. **Output.** Each result always carries `trendMode`, `protect` and `reservePct`. The text table adds a last `Protect` column (`<measure or -> <p+p or none> r<pct>`), shown only when some run uses an option, so the default text output stays byte-identical. The header comment gains the usage line and one rules bullet per option.

## Risks / Trade-offs

- [The "unknown ranks after known" wording could mean after all known readings, not-OK ones included] → The spec follows "unknown counts as OK" and places unknown between the two groups. It matters only for instruments with fewer than 200–220 bars, and one ranking test pins it.
- [Reordering the entry loop could change default results] → Covered by the byte-identical baseline comparison, captured before the first edit, and by the existing checks passing unmodified.
- [Injected readings could disagree with computed ones] → Production runs never inject. The computed path has its own tests, including EMA parity and truncation invariance.
