## Why

ADR 0003 measured how far rises between the OB indicator's swings go, and ADR 0002 tested the swing structure as a gate on the score entry: it does not protect entries. Not yet tested: the structure as the entry trigger itself, buying the retracement of a rise that just made a higher high. The human settled the rules in grill (`.orchestration/state/swing-trigger-ladder.request.md`). The run options exist nowhere in the repo; ADR 0002's swing and priority runs came from an uncommitted local copy. This change lands them in `tools/ladder_portfolio_backtest.mjs` with checks, runs them on the 173 enabled catalog instruments with €40k, and records the result in ADR 0003.

## What Changes

- Swing triggers as entry modes: `swing-hh` (T1: the last confirmed swing high is a higher high and the close is under the midpoint of the rise into it) and `swing-hh-hl` (T2: T1 plus the rise starts at a higher low). Pivots from `computeSwingStructure` (`pivotBars` 3, `confirmPoints` 50) on the 420 bars up to each bar, confirmed pivots only, no lookahead. One fire per higher high, cancelled by a confirmed lower low.
- Next-open R1 fill (`--entry-fill next-open`): always for the swing modes, opt-in for the close-filled modes, so the Ref baseline enters the same way.
- Funding priority by classifier value (`--priority classifier`): a JS port of the raw value of `tools/classify_instrument.py` on database closes up to the decision bar, checked against Python through a generated fixture.
- Instrument eligibility (`--min-history 420`).
- Scaled ladder (`--ladder scaled`): R2 at the rise's low, R3 half a rise lower, net TP 50/30/20% of the rise.
- Lower-low exit (`--swing-exit lower-low`): the whole ladder sells at the next open after a newer confirmed lower low; the loss lowers the sizing basis.
- Recorded options, `Tuning` tokens and two report fields (ladders reaching R2 by asset class; money in stuck ladders at the end), all absent when no new option is set.
- Two corrections that apply to every run, found when the research runs were checked. (1) Rungs are counted by exact invested amount: the tool took the active rung from the report's ladder projection, which counts a rung as reached when its shortfall is under one share's price (a rule for whole-share buys). The tool buys fractional volumes, so a ladder holding only R1 of a high-priced instrument was labelled R2–R4, sold at the deeper rung's lower TP and skipped rungs. (2) Open ladders are valued at the last close; a ladder filled on the last bar was valued at its fill price. Default output therefore changes, and the figures of ADR 0001 and 0002 no longer reproduce exactly; each gets a one-line note and is not rerun here.
- Research: 2 variants × 2 triggers × 2 exits × 3 starts, the same cross with the scaled ladder, and the Ref baseline; a new ADR 0003 section "Tested as a ladder trigger" with the verdict. Its committed-tool open point is narrowed, not closed: the trigger results become reproducible from committed commands, the rise percentiles still have no committed tool.
- Readings that move the results, stated in the ADR protocol: (1) a pivot is read from the bar after its confirmation index, for the trigger and the lower-low exit; (2) the swing structure is computed on the 420 bars up to each bar; (3) no TP or rung fill is simulated on the R1 fill bar; (4) a missing classifier measure scores 0 points with its weight kept.

## Capabilities

### New Capabilities
None.

### Modified Capabilities
- `ladder-portfolio-backtest`: adds the options, report fields and classifier port above; modifies "Same-day entry ranking (`rank`)" so unranked, unseeded funding is alphabetical only without a priority, and "Tuning options are selectable, recorded and off by default" so the `Tuning` column and its token order cover the new options.

## Impact

- Code: `tools/ladder_portfolio_backtest.mjs`, new `tools/classifier.mjs`, `tests/js/run_ladder_portfolio_backtest.mjs`, new `tests/js/run_classifier_fixtures.mjs`, new `tools/generate_classifier_fixtures.py`, `tests/fixtures/classifier/measures.json` and `tests/test_classifier_fixture.py`.
- Docs: `docs/adr/0003-swing-rise-statistics-from-ob-structure.md` (new section, status line, open point), `docs/adr/0001-ladder-reinvestment-sizing.md` and `docs/adr/0002-ladder-on-a-persistent-decliner-nike.md` (one note each) and `README.md` (its dev-time test runner list gains `tests/js/run_classifier_fixtures.mjs`).
- `web/` modules are imported read-only. `data/market.db` already has the `bars` schema `loadSeries` reads (`symbol`, `timeframe`, `ts`, OHLC), so no reader change is needed.

## Classification

- Scope: seams (one dev tool, a small module beside it, their tests and fixture, one ADR section).
- Blast radius: none (dev-only, no app caller, every option defaults off).
- Novelty: new (no swing trigger, next-open fill, classifier priority, scaled ladder or lower-low exit exists in the repo).
- Dependencies: none (`node:sqlite`, Node 24, existing Python test setup).
- No reclassification: the code reads the same. Glossary terms: Ladder, Active rung, TP reached. No ADR exists under `openspec/adr/`; `docs/adr/0003` gains a section and is not superseded.

**Guardrails:** a run without the new options must differ from before only through the two corrections (rung counting, end valuation) and carry no new key. Do not edit anything under `web/`, `tools/classify_instrument.py` or `tools/instrument_scorecard.mjs`. Add no dependency or build step, no Python or network call from the tool, and no option read from the environment. No trigger, priority, eligibility check or exit may use a bar after the one it is decided on. Commit no market data. Leave ADR 0003's Decision untouched unless a variant passes the verdict rule, and change ADR 0001 and 0002 only by one note each saying their figures predate the two corrections.

## Verification plan

- `gate_quick` runs the new checks in `tests/js/run_ladder_portfolio_backtest.mjs` and `tests/js/run_classifier_fixtures.mjs`; `gate_full` adds `tests/test_classifier_fixture.py`, which regenerates the fixture from Python and compares.
- Default unchanged by the options: before any edit, the CLI's text and `--json` output on a copy of `data/market.db` are captured; after the option units both are compared with `cmp` (byte-identical). The two corrections land after that in their own unit, checked by a price-unit invariance test and a last-bar valuation test.
- No lookahead: readings, triggers and exits at bar `k` are equal with bars after `k` removed; a pivot is never read before the first bar whose structure confirms it.
- Research: `.orchestration/state/swing-trigger-ladder.research/check_adr.mjs` checks the ADR tables against the saved JSON results and the verdict rule; `git diff --stat ladder-portfolio-backtest` lists only the seam files.
- No format check found (no format script, Prettier, Biome or dprint config, no black or ruff config, no Go or Rust), so none is proposed.
