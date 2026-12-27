# Design

## Context

See proposal.md for motivation. The current state this design builds on:

- **Indicators.** They live in `web/indicators/` and register through `registry.js` with `render: "zones" | "pane"`. `app.js` routes their results: zone drawables are painted by `IndicatorPrimitive`, and pane series go into their own lightweight-charts v5 panes. Nothing draws a line on the price pane.
- **Sidebar.** The page computes screening in the browser from `data/scan-bars.json`. The scan is capped at 420 bars (`SCAN_BAR_CAP`), far short of SMA 1500. `web/symbol-list.js` holds the pure filter and sort logic, and `web/settings.js` the persisted settings (version 1, additive keys).
- **Existing server-side precedent.** `data/screener-scores.json` is built by `scripts/build-screener-scores.mjs`. That script imports the browser's own `web/screener/score.js`, and `src/chartwatch/screener_scores.py` runs it as a `node` subprocess for both `api.py` and `export.py`. This is the existing pattern for one shared JS computation serving the dev backend and the export.
- **Stored history.** D1 holds each instrument's full history, up to about 9,000 bars. H1 holds about 730 days at first and then grows, which is roughly 3,500 bars or more on a European session. Both are enough for SMA 1500 on most instruments. W1 often is not.
- **Behavioural reference.** The backtest page `docs/backtests/ma-slope-portfolio.html` on `backtests` defines the signal in `run()` and `signals()`. It compares rolling sums of integer-scaled closes and fires on `both[i] && !both[i-1]` from bar `slow + 2`.

## Goals / Non-Goals

**Goals:**
- One implementation of the signal, imported by the chart indicator, the Node build script and the tests.
- The sidebar's D1 and H1 states come from the full stored history, are computed when data files are built, and reach the page as one same-origin JSON file.
- Every ▲ on the chart agrees with the full-history signal at the same bar.

**Non-Goals:**
- Sell or exit signals, the ADR's portfolio rules, and parameter controls.
- A crosshair legend readout of the SMA values.

## Decisions

### A separate artifact, not a field in `screener-scores.json`

The grill suggested `screener-scores.json` as one option. `data/ma-slope-signals.json` is used instead, for three reasons:

- The screener-export spec pins each entry to exactly `scoreInstrument()`'s fields and forbids buy/sell language there.
- The reports page fetches that file on every load and after every import, so it would carry a full-history computation it never reads.
- `index.html` does not read `screener-scores.json` today, so using it would still add a fetch.

The alternative, a field in `catalog.json`, would need no new fetch. It was rejected because `build_catalog` runs on every catalog request, including after each sync and on the reports page, and would then spawn `node` over the full history each time.

### Shared JS module plus a Node build, mirroring the screener

- `web/indicators/ma-slope-signal.js` is pure and imports nothing. It holds the fixed parameters (`fast` 70, `slow` 1500, `rise` 3, `minBars` 1505), the SMA series, the per-bar condition, the reported signal indices and the latest signal of a series.
- `web/indicators/ma-slope.js` registers the chart indicator on top of it.
- `scripts/build-ma-slope-signals.mjs <catalog.json> <closes.json>` imports only the pure module and `node:` built-ins, and prints the artifact.
- `contract.build_ma_slope_closes(conn, instruments)` reads each enabled instrument's full D1 and H1 series with one `store.get_bars` call per series. It passes only timestamps and closes (`{t, c}`) to keep the temporary file small.
- `src/chartwatch/ma_slope_signals.py` mirrors `screener_scores.py`. It writes the temporary files, runs `node`, and raises `RuntimeError` naming the script for a missing `node`, a non-zero exit or invalid JSON.
- `api.py` adds `GET /data/ma-slope-signals.json`, which turns that error into an `HTTPException(500, detail=…)`. It computes the artifact once and keeps it in memory until a sync run completes. A failed build is not cached.
- Payload size, measured on the local store: about 799k D1 and 943k H1 bars across roughly 215 symbols, so about 1.74 M `{t, c}` rows and 50 MB of JSON per computation. That is why the dev backend caches it. A per-request rebuild would repeat that cost on every page load.
- `export.py` writes the artifact after `screener-scores.json` and before the candle files.

A Python port of the signal was rejected because it would be the second, drifting implementation the spec forbids.

`screener_scores.py` is left untouched rather than refactored into a shared runner. The duplication is about 30 lines, and touching the screener path is outside the guardrails.

### Exact signal arithmetic

"SMA rises" is decided as `c[t] > c[t−n]`, which is algebraically the same as `SMA[t] > SMA[t−1]`. A floating-point rolling sum over a flat series drifts by about 1e-15 and would read as rising. The reference page avoided this with integer-scaled closes; comparing closes avoids it without scaling. `SMA_70 > SMA_1500` compares the two means, each computed from its own window's closes, and a tie is not above. A running sum carried from earlier bars would give the same bar a different last-ulp value in a display-limited slice than in the full history, so a near tie could flip between the two. Recomputing each window keeps the verdict a function of the window alone.

### A defined previous condition and the forming bar

The reference can fire on the first evaluable bar, because the previous bar's undefined condition counts as false there. In the chart, the first evaluable bar of a display-limited slice is usually mid-run in the full history, so the reference rule would draw a ▲ the sidebar never reports. Requiring the previous condition to be defined makes every drawn ▲ a full-history signal, because a signal depends only on the 1,504 bars ending at it (`t−1503 … t`, 1,503 before it and the bar itself).

The newest stored bar is withheld, following the screener's forming-bar convention, because a forming D1 or H1 close can still change and remove the signal. Together these give `minBars = 1500 + 3 + 1 + 1 = 1505`. The chart's insufficient-history warning and the artifact's `insufficient-history` status use that same number.

### "N d ago" and "N h ago" are calendar time at render

The count runs from the signal bar's timestamp to the browser clock when the list renders, not in bars. A bar count would read "1 d ago" on a Monday for a Friday signal, and "1 h ago" for an H1 signal from the previous evening's session. That would hide how stale the advice is.

D1 uses UTC calendar days, because D1 bars are pinned to UTC midnight of the session date. H1 uses floor hours from the bar's open instant. Both are clamped at 0 against clock skew.

### Overlay output in the registry and `app.js`

`registerIndicator` accepts `render: "overlay"`, with a result of `{ lines: [{ title, color, data: [{time, value?}] }], drawables?: Drawable[] }`. A pane result (`paneSeries`) is refused.

`app.js` draws each line as a `LineSeries` on pane 0. The series sets `autoscaleInfoProvider: () => null`, so neither the library's own autoscale nor the app's AUTO framing (which reads candle highs and lows only) moves. It also sets `lastValueVisible` and `priceLineVisible` to `false`. Undefined values become whitespace points (`{time}`) so the line shows a gap.

The ▲ markers are `label` drawables painted by the existing `IndicatorPrimitive` at `(time, low)` with `baseline: "top"` in the bullish colour. Reusing that path keeps markers glued to bars through pan and zoom with no new rendering code. `createSeriesMarkers` was rejected because it would add a second marker mechanism.

### Sidebar control and sort

`index.html` gains `<select id="signal-timeframe">` with D1 and H1 options, and the `buy-signal` sort option labelled `Most recent buy signal`.

`web/buy-signal-row.js` is pure. Given an entry, a timeframe and `nowMs`, it returns the line text, or `unavailable` after validating the entry.

`symbol-list.js` gains a `buy-signal` comparator that reads `{ signals, signalTimeframe }` passed beside `screenerScores`. Its stable index tiebreak is unchanged.

`settings.js` adds `signalTimeframe` (default `d1`, valid `d1`/`h1`) and `buy-signal` to `VALID_SORT_ORDERS`. `SETTINGS_VERSION` stays 1, because absent keys already default.

`app.js` loads the artifact after the catalog in `boot()` and again wherever a completed sync reloads the catalog. A request counter, like `candleRequestSeq`, drops late responses.

### ADR 0007 on `main`

The file is copied verbatim from `backtests`. One line is added after the Status block's bullet list:

> Note: the backtest pages and `tools/` universes this record cites, and ADRs 0008–0011, are kept on the `backtests` branch and are not part of `main`.

Links stay as written so the record matches its source. Copying the pages over instead was ruled out by grill decision 1.

## Lens reasoning

### Trust

The release job runs `uv run chartwatch export` after `actions/checkout@v4` has persisted the repository token, which has `contents: write`. The token is reachable by everything the export runs.

The export runs two kinds of code. The first is this repository's code at the `release` ref, which only maintainers can move. The second is the runner image's preinstalled `node`, which the job already relies on for `screener-scores.json`.

The new build adds no package and no fetch. The import allowlist answers the trust question: the build can load only modules inside the repository or one of three named built-ins (`node:fs`, `node:path`, `node:url`), so no package, URL or network-capable module such as `node:https`, `node:net` or `node:child_process` is reachable, and nothing can carry the token out. The gate (spec: "The signals build runs only this repository's code") enforces that list and nothing else.

### Checker

The gate reads import statements and checks each specifier against the allowlist. The forms it must catch:

- multi-line imports
- dynamic `import()` and `require()`
- unprefixed built-ins
- URL specifiers
- paths that escape the repository

An unreadable specifier fails closed. Only the build script and its transitive relative imports are checked; the browser-only `ma-slope.js` and `registry.js` are not in the build's graph.

### Data invariants

- An entry exists for every catalog ticker, with `d1` and `h1`. `status === "buy"` holds if and only if `time` is an integer, and that integer is the timestamp of a stored bar older than the newest stored bar of that series.
- **Old frontend with new data:** the frontend never requests the file. Safe.
- **New frontend with old data:** a 404 makes every row read `unavailable`. Safe.
- **Rollback of the app after settings were written:** the old `restoreSettings` treats `buy-signal` as an unknown sort and ignores `signalTimeframe`. Safe.
- No stored bar, table or sync state is written. The artifact is rebuilt whole on every export, so nothing is destructive.

### Time

- **Double read in the dev endpoint.** The catalog is built first, then the closes. A sync between the two can make the artifact's `generated_utc` slightly older than its bars. Each series still comes from one `SELECT` and is internally consistent. This is accepted, as for `screener-scores.json`.
- **Concurrent page reads.** The browser's request counter drops late responses.
- **First run ever.** An empty store yields `insufficient-history` everywhere, and the export exits zero.
- **At merge.** The release workflow checks out `ref: release`, so merging to `main` changes nothing published until `release` is moved.
- **Branches cut earlier.** Only the `charting` and `indicators` specs and `app.js`, `index.html`, `settings.js` and `symbol-list.js` are touched. A branch that also edits them conflicts textually, not silently.

### Recovery (export and release)

| Step | State left if it fails | Recovery |
|---|---|---|
| 1. `rmtree(out)` and copy `web/` | Output directory missing or partial | Rerun `chartwatch export`. The first step clears the directory. |
| 2. Write `meta`, `catalog`, `scan-bars` and `screener-scores` | Web assets plus some data files | Rerun. The screener error names `build-screener-scores.mjs` (unchanged). |
| 3. Read closes, then run `build-ma-slope-signals.mjs` (new) | Web assets plus four data files. No signals file, no candles. | The error names the script and the cause (missing `node`, exit status with stderr, or invalid JSON). Fix it and rerun; step 1 clears the partial output. |
| 4. Write the candle files | Every file except some candles | Rerun. |
| 5. (release) Upload and deploy | Data-branch snapshot already pushed; Pages unchanged | Re-dispatch the workflow. The snapshot restore is incremental, and the previous site stays live until a deploy succeeds. |
| Dev request | 500 with a detail naming the script; rows read `buy signal: unavailable`, and the error display names the file | Fix the cause and reload the page. |

Each step is safe to rerun from the start. No step needs a skip or an undo.

### Evidence

The fixtures make minimal breaks visible:

- a 2-bar rise must not fire
- 1,504 bars must read as insufficient history
- a run already under way at bar 1502 must not fire
- a flat 0.1 series must not fire
- the newest bar must not fire

Each matches a spec scenario, so an off-by-one in `minBars`, `rise` or the previous-bar rule turns a test red. The dev and export parity test runs both paths against one temporary store in the same pytest process.

## Risks / Trade-offs

- [The dev endpoint's first computation passes about 50 MB of `{t, c}` JSON to `node`] → The dev backend caches the artifact until a sync run completes, and rows render without the line until it arrives. A catalog edit that changes an instrument's enabled flag outside a sync is not picked up until the next sync run.
- [Withholding the newest bar delays a D1 signal until the next session's bar is stored] → This matches the screener's forming-bar convention. It departs from the ADR's "signals form at the daily close" by one trading session: a Friday signal shows once Monday's bar is stored, not at the next sync. The departure is sanctioned in the `ma-slope-signal` spec.
- [The stricter previous-bar rule differs from the backtest page at the warm-up] → It only affects a series' first evaluable bar, which on D1 is about six years before today. The spec records it as a sanctioned departure.
- [W1 rarely has 1,505 bars] → The chart shows the standard insufficient-history warning. The sidebar offers no W1.
- [Displaying "buy" invites reading it as an instruction] → The app only states the signal; it never trades. Sell advice is left to a later reports-page change.

## Migration Plan

There is no data migration. Deploying means merging to `main`, then moving `release` when publishing. The next export writes the new file.

Rollback means reverting the commit. The stale `data/ma-slope-signals.json` in an old `dist/` is unread, and persisted settings fall back as described under Data invariants.
