## Context

The MACD entry event lives in `web/screener/signals.js` (`isMacdRedMorningStarTrough`, `macdNegativeTrough`) and feeds `scoreInstrument()` in `web/screener/score.js`. `scripts/build-screener-scores.mjs` serializes every `scoreInstrument()` result into `data/screener-scores.json`; `src/chartwatch/screener_scores.py` shells out to that script and passes its JSON through untouched, and `contract.py` only documents the shape ("mirrors `scoreInstrument()`", consumers ignore unknown fields). The reports page already fetches that snapshot on load/import (`web/reports/screener.js`) and attaches a confirmation status to ladders that carry a recommendation. `computeLadders()` (`web/reports/ladder.js`) already marks the active level `reached` against the effective, escalated net take-profit. `tools/ladder_backtest.mjs` drives the real modules day by day and closes on `activeLevel.reached`.

## Goals / Non-Goals

**Goals:** a mirrored MACD exit event reported beside (never inside) the entry score; a Sell signal / Holding for exit status on TP-reached ladders from the existing snapshot; an opt-in exit-confirmed backtest mode.

**Non-Goals:** changing entry scoring, marks or reasons; changing `computeLadders()` output; changing the recommendation callout; any new fetch, schedule or dependency; any Python change; drawing the exit event on the chart.

## Decisions

1. **Detector mirrors the entry without touching it.** Add `isMacdPositivePeak(h2, h1, h0)` (strict: `h2 < h1 && h1 > h0`, all `> MACD_HISTOGRAM_ZERO`), `macdPositivePeakInHistogram(histogram, k)` (the two windows `k-2..k` and `k-1..k+1`, skipping undefined/NaN), and `macdPositivePeak(bars)` (`MACD_MIN_BARS` guard → `{ ok: false, insufficient: true }`, else `macdArrays(bars).histogram` with `k = lastCompletedIndex(bars)`). The histogram-level helper is exported so the forming-bar window is testable from plain arrays. `macdNegativeTrough` is not refactored, so the entry event cannot regress.
   - Alternative rejected: a shared parameterized shape helper used by both — smaller code, but rewrites the entry path the Guardrails freeze.
2. **`macdExit` field on every result.** `emptyResult()` adds `macdExit: null`; the screened return adds `macdExit: exit.ok` where `exit = signalOverrides.macdExit ?? macdPositivePeak(bars.d1)`, evaluated after the existing insufficient-history checks and independent of `triggerFired`. Because the length guard in `scoreInstrument()` already exceeds `MACD_MIN_BARS`, `exit.insufficient` cannot occur on the screened path; it is still mapped to `null` defensively. The `catch` fallback in `build-screener-scores.mjs` adds `macdExit: null`. Boolean on screened, `null` elsewhere, keeps "no data" distinct from "no event" for consumers.
3. **Version bump 9 → 10.** The screener-export spec ties `scoring_model_version` to the set of fields an entry carries, and the browser scan cache would otherwise serve results without `macdExit`. `tests/js/run_scan_cache.mjs` expects 10; `tests/test_export.py` already reads the constant from `scan.js`. No Python code changes.
4. **Exit status in `web/reports/screener.js`.** New exported pure `exitStatusForLadder(lad, catalog, screenerPayload, settings)` returns `null` unless `lad.levels?.[lad.activeRung - 1]?.reached === true`; else stale (same `screenerStaleHours` age test as `screenerStatusForTicker`) → `{ status: "stale", generatedUtc }`; else `resolveTicker()` → unresolved `{ status: "unconfirmed", reason }`; entry missing → `no-data`; `entry.status !== "screened"` → that status as reason; `typeof entry.macdExit !== "boolean"` → `no-exit-data`; else `sell` / `holding` with `screenerKey`, `matchedName`, `generatedUtc`. `attachScreenerToLadders()` adds `exit: exitStatusForLadder(...)` to every ladder on both of its branches and changes nothing else it returns.
   - It reads `entry.status`, not `entry.reason`. `screenerStatusForTicker` tests `entry.reason` for insufficient-history/not-screened, a field the payload never carries; that existing behavior is out of scope here and left unchanged (Guardrails), noted for a follow-up.
   - `app.js` only calls `attachScreenerToLadders()` when a bundle exists, so a ladder may have no `exit` key; the renderer treats `exit === undefined` on a TP-reached ladder as "screener not checked".
5. **Rendering.** New exported `renderExitCallout(lad)` in `render.js`, emitted after `renderRecommendationCallout(lad)` in the detail row; returns `""` unless the active level is reached. Badges `badge-sell` / `badge-holding` and notes reuse `callout-note`; tooltip reuses `screenerTooltipAttrs`. CSS adds the two badge colors only.
6. **Backtest exit mode.** Seventh positional arg (the harness is positional throughout). `VALID_EXIT_MODES = ["tp", "tp-macd"]`; omitted → `tp`; anything else → usage to stderr and `process.exit(1)` before reading bars. In the open-position branch, `if (activeLevel.reached && (EXIT_MODE === "tp" || scoreAsOf(i).macdExit === true))` closes; otherwise fall through to the existing rung-add logic. `exitMode` is added to `result` right after `closeAtEnd`. Under `tp`, `scoreAsOf` is not called on open days, so default runs do the same work as before.
   - Regression baseline: the golden default output is captured from the pre-change harness (commit `d1d5ba3`) on a deterministic synthetic fixture before the tool is edited, and committed as a test fixture.

## Risks / Trade-offs

- [External consumers of `screener-scores.json` see a new field and a version bump] → additive field, contract already says ignore unknown fields.
- [A snapshot built before this change lacks `macdExit`] → resolves to `unconfirmed: no-exit-data`, never Sell.
- [Snapshot is up to 18 h old, so a Sell signal can lag the market] → inherent to the offline-first snapshot; stale beyond the threshold is withheld.
- [`tp-macd` backtest calls `scoreAsOf` on TP-reached days only] → bounded cost, no effect on `tp` runs.

## Open Questions

None; the grill settled detector shape, windows, payload placement, dashboard states and backtest mode.
