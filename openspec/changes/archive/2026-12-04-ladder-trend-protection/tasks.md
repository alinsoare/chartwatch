# Tasks

## 1. Baseline

- [x] 1.1 Before any edit, from the worktree root, save `node tools/ladder_portfolio_backtest.mjs --db ../../../data/market.db --sizing pct:8/13/21@8/5/3 --start 2025-12-03 --end 2026-12-03 --entry score,macd-limit,monthly --exit tp` to `/Users/827006/personal/gh/chartwatch/.orchestration/state/ladder-trend-protection.baseline/before.txt` and the same run with `--json` to `before.json` in that directory. Verify that both files are non-empty and that the JSON parses.

## 2. Trend measures

- [x] 2.1 Add the exported `trendSeries(bars, mode)` for `sma200`, `sma200-slope`, `ema50-200` and `mom126`, importing `smaSeededEma` from `web/indicators/series-math.js` (design 1–2). Verify with new checks in `tests/js/run_ladder_portfolio_backtest.mjs`: the rising-series values; EMA parity with `smaSeededEma`; truncation invariance at several indices; unknown one index before each known index; equal closes read not OK; a zero reference close is unknown.

## 3. Options and entry trend

- [x] 3.1 Add the exported parsers for measure, protection combination (`+`, or `none`) and reserve, plus the `runPortfolio` parameters `trendMode`, `protect` and `reservePct` with off defaults. Validate them and record them on every result. Verify with checks: a default call deep-equals the explicit-off call; `trendMode` set with empty `protect` equals the unprotected run apart from `trendMode`; unknown measure or protection, a reserve outside `[0, 100)` and a non-empty `protect` with null `trendMode` all throw; the result fields are recorded.
- [x] 3.2 Add the entry trend index (close fill → entry bar, `monthly` → previous bar, `macd-limit` → order signal bar, stored on the order) and store the entry reading on the ladder (design 3). Verified by the entry-trend checks in 4.2.

## 4. Protections

- [x] 4.1 Collect the day's entry candidates and fund them in order, sorted by the rank key when `rank` is on (design 4). Verify with checks for the A/B/C ordering with rank on and off, unknown between OK and not OK, an equal-strength tie going alphabetical, and no cash → all blocked.
- [x] 4.2 Add `no-rungs` and `gated-rungs` in the add loop (design 5). Verify with checks: a bad entry suppresses R2 for life with blocked adds 0; an OK or unknown entry keeps R2 at 76.4; gated with the previous bar OK fills at 76.4; the same-bar reading does not arm; arming below the trigger fills at the open (72); an unknown previous bar arms. Also verify the entry-trend index (task 3.2) through `no-rungs`: a `score` entry reads its own bar; `monthly` and `macd-limit` read the earlier bar; a `macd-limit` fill on `s + 2` reads `s`, not `s + 1`; a `monthly` fill on the first bar is unknown and keeps R2.
- [x] 4.3 Add the reserve check on R1 entries only (design 6). Verify with checks: reserve 30 blocks B, A's R2 fills into the reserve, and without the reserve the add is blocked; reserve 20 funds B exactly at the bound; reserve 0 equals the default run.
- [x] 4.4 Add the combined-options accounting check: a multi-instrument fixture under `rank+no-rungs+gated-rungs` and reserve 20 never has negative cash, and end equity equals capital plus realized plus unrealized.
- [x] 4.5 Add the end-to-end computed-path check: a 221-bar series with no injected `trend`, an entry at bar 219 and bar 220's low reaching the R2 trigger. With `trendMode` `sma200` and `no-rungs`, R2 is never bought; with `trendMode` `sma200` alone, R2 is bought (design 1, spec "Computed reading drives runPortfolio").

## 5. CLI and docs

- [x] 5.1 Add `--trend`, `--protect` and `--reserve` to `parseArgs` and the run cross product. Export `parseArgs`. Add the `Protect` table column only when an option is in use, and update the header comment's usage and rules (design 7–8). Add checks to `tests/js/run_ladder_portfolio_backtest.mjs` (so `gate_quick` runs them) that every invalid case in the spec makes `parseArgs` throw naming the option, and that the `--trend`/`--protect` pairing rule holds. Verify by the text run `--trend sma200 --protect none,rank+gated-rungs --sizing pct:8/13/21@8/5/3 --start 2025-12-03` (a `Protect` column, `sma200 none r0` on the first row) and the JSON run `--trend sma200,mom126 --protect rank+gated-rungs --reserve 0,20 --sizing pct:8/13/21@8/5/3 --start 2025-12-03 --json` printing four results with the recorded options.

## 6. Verification

- [x] 6.1 Rerun the task 1.1 commands. Verify that the text output is byte-identical to `before.txt` and that the JSON equals `before.json` once `trendMode`, `protect` and `reservePct` are removed from each result.
- [x] 6.2 Run `gate_quick` from `openspec/config.yaml` and confirm it passes. Confirm that `git diff ladder-portfolio-backtest -- web/` is empty and that `git diff --stat ladder-portfolio-backtest` lists only the two seam files outside `openspec/`.
