## Why

ADR 0007 (on the `backtests` branch) settled on an MA slope entry: on D1, SMA 70 and SMA 1500, buy on the first bar where both have risen three bars running and SMA 70 is above SMA 1500. The app cannot show that signal today, so using the ADR means rerunning a backtest page by hand. This change makes the app a simple adviser for that buy signal: it draws the signal on the chart and states, per instrument in the sidebar, when it last fired. The app never buys or sells, and this change issues buy signals only.

## What Changes

- Add one shared, pure MA slope signal computation (SMA 70, SMA 1500, 3 rising bars, SMA 70 > SMA 1500), with the parameters fixed at ADR 0007's values. Signals are judged on completed bars only. The warm-up is exact: 1,505 stored bars.
- Add an `MA slope` chart indicator. It draws SMA 70 and SMA 1500 over price and marks each buy signal with ▲, on whatever timeframe the chart shows. The indicator registry gains a third output kind, **overlay output**: line series drawn on the price pane. The registry has no such kind today.
- Add a static data artifact, `data/ma-slope-signals.json`. It holds the most recent D1 and H1 buy signal for every catalog instrument, computed from the full stored history when data files are built. The dev backend serves it and the exporter writes it, both from the same computation the chart uses.
- Each sidebar row gains a buy-signal line, e.g. `▲ buy · 2 d ago` or `▲ buy · 5 h ago`. Rows without a signal read `no buy signal`, `buy signal: insufficient history`, `buy signal: not screened` or `buy signal: unavailable`. The line follows a new sidebar control that offers D1 (the default) or H1. That control is separate from the chart's timeframe buttons.
- Add one sort order, `Most recent buy signal`. It sorts by signal time, newest first, and follows the D1/H1 control. Instruments without a signal come last in catalog order. Existing sorts are unchanged.
- Persist the D1/H1 choice with the other sidebar settings. The clear-filters control resets it to D1.
- Bring `docs/adr/0007-ma-slope-portfolio.md` over from `backtests` verbatim, plus one note line under its Status block. The note says that the backtest pages, the `tools/` universes and ADRs 0008–0011 it cites live on the `backtests` branch. Its links stay as written; nothing else from `backtests` comes over.
- Not in scope: sell signals of any kind, the portfolio simulation (lots, XEON, rungs), user-editable parameters, and changes to `data/screener-scores.json`.

Guardrails: the change must not emit or display any sell signal and must not fetch market data on page load or from the browser. It must not change `data/screener-scores.json`, the existing sort orders or the stored bars. It must not add a dependency or run third-party code in the release job.

Interpretation of grill decision 6: the sidebar state reaches the browser as one same-origin data file, read on page load the way `data/catalog.json` already is. It is never computed in the browser from candle files and never fetched from the market-data source. A separate artifact is used instead of a new field in `data/screener-scores.json`. That artifact's contract pins its entries to exactly what `scoreInstrument()` produces and forbids buy/sell language in it. The reports page also fetches it on every load, and `index.html` does not read it today, so a field there would still be a new fetch for this page.

## Capabilities

### New Capabilities

- `ma-slope-signal`: the MA slope buy-signal definition, its warm-up and forming-bar rules, and the `data/ma-slope-signals.json` artifact. The artifact is built from full stored history, served by the dev backend and exported identically.

### Modified Capabilities

- `indicators`: the registry gains overlay output, and the `MA slope` indicator is registered with it.
- `charting`: the symbol browser gains the buy-signal line, the D1/H1 signal control and the `Most recent buy signal` sort. Settings persistence covers the new control.
- `release-publishing`: the static data export includes `data/ma-slope-signals.json`.

## Impact

Pillars: scope=seams; blast=project; novelty=new; deps=none.

Seams:
- `signal`: `web/indicators/ma-slope-signal.js`, `tests/js/run_ma_slope_signal.mjs`
- `artifact`: `scripts/build-ma-slope-signals.mjs`, `src/chartwatch/ma_slope_signals.py`, `src/chartwatch/contract.py`, `src/chartwatch/api.py`, `src/chartwatch/export.py`, `tests/js/run_build_ma_slope_signals.mjs`, `tests/test_ma_slope_signals.py`, `README.md`
- `sidebar`: `web/symbol-list.js`, `web/settings.js`, `web/buy-signal-row.js`, `tests/js/run_symbol_list.mjs`, `tests/js/run_settings.mjs`, `tests/js/run_buy_signal_row.mjs`
- `chart-ui`: `web/indicators/registry.js`, `web/indicators/ma-slope.js`, `web/app.js`, `web/index.html`, `web/styles.css`, `tests/js/run_ma_slope_indicator.mjs`
- `adr`: `docs/adr/0007-ma-slope-portfolio.md`

No new dependency. Node is already required to build `data/screener-scores.json`. The new build adds no package, no network access and no store-schema change.

The four delta specs carry 15 requirement blocks, above the reviewability bound of 12: seven define the new `ma-slope-signal` capability, and eight are additive changes to three living specs, so the count reflects the seams the change touches rather than extra behaviour. The README edit overlaps textually with the ready-to-merge `reports-benchmark-and-pct-sizing` change, which also edits `README.md` in other sections; the later merge resolves it.

## Verification plan

- `orchestration.gate_quick` runs every `tests/js/run_*.mjs`, including the four new or extended JS suites above.
- `orchestration.gate_full` adds `uv run python -m pytest`, which covers `tests/test_ma_slope_signals.py` (dev and export parity, failure message, empty store), and `uvx vulture src --min-confidence 80`.
- Format check: none found. There is no `format:check` script, no Prettier, Biome or dprint config, no black or ruff configuration and no Go or Rust sources, so no `orchestration.format` step is proposed.
