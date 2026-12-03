## 1. MACD exit event and score field (seam: screener-signal)

- [x] 1.1 Extend `tests/js/run_screener.mjs`: `isMacdPositivePeak` true for (0.35, 0.61, 0.42), false for (0.2, 0.4, 0), (0.3, 0.3, 0.2), (−0.35, −0.61, −0.42); `macdPositivePeakInHistogram([..., 0.1, 0.2, 0.3, 0.25], k)` with `k` at the 0.3 index is true and with 0.25 replaced by 0.35 is false; `macdPositivePeak(makeBars(10)).insufficient === true`; `scoreInstrument` with `signalOverrides.macdExit` `{ ok: true }` vs `{ ok: false }` on the same bars gives equal `score`/`marks`/`reasons` and `macdExit` true/false; `enabled: false` gives `macdExit: null`; an insufficient-history result gives `macdExit: null`. Confirm it fails on current code.
- [x] 1.2 In `web/screener/signals.js` add and export `isMacdPositivePeak`, `macdPositivePeakInHistogram`, `macdPositivePeak` (design decision 1); do not edit `macdNegativeTrough` or `isMacdRedMorningStarTrough`.
- [x] 1.3 In `web/screener/score.js` add `macdExit: null` to `emptyResult()` and `macdExit` to the screened result (design decision 2); no other change to score, marks or reasons.

## 2. Payload and cache version (seam: screener-export)

- [x] 2.1 Update `tests/js/run_scan_cache.mjs` to expect `SCAN_CACHE_VERSION` 10 and a version-9 cache to be rejected; extend `tests/js/run_build_screener_scores.mjs` so a screened entry carries a boolean `macdExit` equal to `scoreInstrument()`'s, a disabled and a missing-series enabled symbol carry `macdExit: null`, and `scoring_model_version` is 10.
- [x] 2.2 Bump `SCAN_CACHE_VERSION` to 10 in `web/screener/scan.js`; add `macdExit: null` to the `catch` fallback in `scripts/build-screener-scores.mjs`.

## 3. Ladder exit status (seam: reports-exit-status)

- [x] 3.1 Add `tests/js/run_reports_screener_exit.mjs` covering every scenario of "Classify a TP-reached ladder's exit status": sell (with `score: 0`), holding, not reached → `null`, stale (19 h old) → `stale`, absent / `insufficient-history` / missing `macdExit` → `unconfirmed` with matching reason; and that `attachScreenerToLadders` leaves `screener`, `recommendedBadge` and `recommendation` deep-equal to the pre-change values for a recommended ladder and a non-recommended one.
- [x] 3.2 Implement `exitStatusForLadder` and wire it into both branches of `attachScreenerToLadders` in `web/reports/screener.js` (design decision 4).

## 4. Exit callout (seam: reports-exit-render)

- [x] 4.1 Extend `tests/js/run_reports_render.mjs` for every scenario of "Show a TP-reached ladder's exit status": `renderExitCallout` sell / holding / not reached → `""` / stale / unconfirmed `absent` / `exit` undefined → the exact note texts (holding: "No MACD exit event yet."), no `SELL SIGNAL` or `HOLDING FOR EXIT` in withheld notes, and a stale `generated_utc` of `"><b>X</b>` rendered escaped with no unescaped `<b>`.
- [x] 4.2 Add exported `renderExitCallout(lad)` to `web/reports/render.js`, render it after the recommendation callout in the ladder detail row, and add `badge-sell` / `badge-holding` styles to `web/reports/reports.css` (design decision 5).

## 5. Backtest exit mode (seam: backtest-exit-mode)

- [x] 5.1 Before editing the tool, add `tests/js/run_ladder_backtest.mjs` with a deterministic synthetic daily-bar generator (≥ 300 bars, oscillating so at least one ladder reaches TP and the histogram peaks above zero) written to a temp file; run the **unmodified** harness with the golden argument tuple (ticker `SYNTH`, maxEntries `10`, signal `monday`, closeAtEnd `0`, startDate `2026-01-01`; the generator's bars must cover that startDate) and commit its output as `tests/fixtures/ladder_backtest/default.json`. The test defines that tuple once as a constant and passes the same constant to the default, `tp-macd` and `macd-only` runs.
- [x] 5.2 In the same test: default run (no `exitMode`) → `exitMode: "tp"` and, with that key deleted, deep-equal to the golden; `tp-macd` run → `exitMode: "tp-macd"`, at least one `success`, and every `success` close date has `scoreInstrument(bars up to that day).macdExit === true` and a TP-reached active rung; `macd-only` → non-zero exit, stderr names `tp` and `tp-macd`, empty stdout. Confirm the non-golden checks fail on current code.
- [x] 5.3 Implement the `exitMode` argument, validation, close condition and output field in `tools/ladder_backtest.mjs` and document it in its header comment (design decision 6).

## 6. Verify

- [x] 6.1 Run `gate_full` (`uv run python -m pytest`, every `tests/js/run_*.mjs`, `uvx vulture src --min-confidence 80`) and confirm all pass with no change under `src/`.
