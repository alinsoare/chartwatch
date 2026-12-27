## MODIFIED Requirements

### Requirement: Pluggable indicator registry

Indicators SHALL be registered in a client-side registry. Each registration declares an identifier, a display label, the minimum number of bars it needs, and how its output is rendered on the chart. The UI SHALL derive its indicator controls from the registry, so adding a new indicator requires only registering it — no changes to the chart UI or any server component.

Rendering SHALL be declared by one of exactly three output kinds, and an indicator SHALL use exactly one of them:

- **Zone output** — shapes positioned by price and time, drawn over the candles on the price pane. This is what the FVG and OB indicators produce.
- **Pane output** — one value per bar on a scale unrelated to price, drawn in the indicator's own pane below the price pane. This is what the MACD indicator produces.
- **Overlay output** — one or more per-bar line series on the price pane, against the price scale, optionally with zone-style shapes. This is what the MA slope indicator produces.

Everything the registry provides around rendering — the toolbar toggle, the persisted enabled state, and the insufficient-history warning — SHALL behave identically for all three kinds, so which kind an indicator uses is invisible to the user except in where its output appears. A registration that declares any other kind, or whose result does not match its declared kind, SHALL be refused with an error naming the indicator.

#### Scenario: New indicator appears automatically

- **WHEN** a developer registers a second indicator in the registry
- **THEN** the UI shows a toggle for it alongside existing indicators without further UI changes

#### Scenario: Either output kind is registered the same way

- **WHEN** a developer registers a pane-output indicator
- **THEN** it gains a toolbar toggle, persisted enabled state and insufficient-history warning exactly as a zone-output indicator does, with no chart UI change beyond the registration

#### Scenario: An overlay indicator is registered the same way

- **WHEN** a developer registers an overlay-output indicator
- **THEN** it gains a toolbar toggle, persisted enabled state and insufficient-history warning exactly as a zone-output indicator does, with no chart UI change beyond the registration

#### Scenario: Failure — an unknown or mismatched output kind is refused

- **WHEN** a registration declares an output kind other than zone, pane or overlay, or an overlay indicator returns pane series instead of line series
- **THEN** the registry throws an error naming the indicator, rather than drawing nothing

## ADDED Requirements

### Requirement: Overlay-rendered indicator output

An indicator that declares overlay output SHALL draw its line series on the price pane, on the price scale, sharing the chart's time scale with the candles. Each line SHALL cover the same displayed slice of bars as the candles. A value the indicator leaves undefined SHALL produce a gap, not a zero and not a line joined across the undefined region. Shapes the indicator returns beside its lines SHALL render as zone shapes do.

Overlay lines SHALL NOT change the price pane's vertical range. With an overlay indicator enabled or disabled, the automatic vertical scale and the manual scale frame the same range as from the candles alone. A line value outside that range is clipped at the pane's edge.

Disabling the indicator SHALL remove its lines and shapes and leave nothing behind on the price pane.

#### Scenario: Lines appear over the candles and leave with the toggle

- **WHEN** the user enables an overlay indicator and then disables it
- **THEN** its lines are drawn over the candles on the price pane while it is enabled and are gone afterwards, and no new pane is created

#### Scenario: Warm-up region is a gap

- **WHEN** an overlay line's values are undefined over the first bars of the displayed slice
- **THEN** nothing is drawn over those bars rather than zeros or a line joined across them

#### Scenario: Failure — a line far from price does not rescale the chart

- **WHEN** an overlay line's visible values lie well outside the visible candles' price range
- **THEN** the price pane frames the same range it frames with the indicator disabled, and the line is clipped at the edge

### Requirement: MA slope indicator

A registered indicator with registry id `ma-slope` and toolbar label `MA slope` SHALL use overlay output to show the MA slope buy signal defined by the `ma-slope-signal` capability. It SHALL use that capability's shared computation and fixed parameters (70, 1500, 3).

- It SHALL draw SMA 70 and SMA 1500 of the displayed bars' closes as two lines in two distinct colours. Each line is defined from its own warm-up on (index 69 and 1499 of the displayed slice), and each line covers the newest displayed bar like any other bar.
- It SHALL mark every reported buy signal in the displayed slice with a ▲ below that bar's low, in the chart's bullish colour. It SHALL draw no other marker.
- It SHALL compute on whatever timeframe the chart displays (H1, D1 or W1), over the slice the display limit admits, like every other indicator.
- It SHALL declare a minimum of 1,505 bars. Below that, the standard insufficient-history warning names 1,505 required against the number displayed, and neither lines nor markers are drawn.

Because a signal at a bar depends only on the 1,504 bars ending at it (`t−1503 … t`), every ▲ the indicator draws is a signal that the full stored history also reports at that bar.

#### Scenario: Lines and signals on a D1 chart

- **WHEN** the user enables `MA slope` on a D1 chart displaying 5,000 bars that contain three reported buy signals
- **THEN** SMA 70 and SMA 1500 are drawn over the candles, and a ▲ sits below each of the three signal bars

#### Scenario: The indicator follows the chart's timeframe

- **WHEN** the user switches the chart from D1 to H1 with `MA slope` enabled
- **THEN** the lines and markers are recomputed from the H1 bars, independently of the sidebar's D1/H1 signal choice

#### Scenario: The newest bar carries line values but no marker

- **WHEN** the condition first holds on the newest displayed bar
- **THEN** both lines have a value at that bar and no ▲ is drawn there

#### Scenario: Failure — too few bars

- **WHEN** `MA slope` is enabled on a displayed series of 1,504 bars, or the display limit is set to 1,000
- **THEN** the standard warning names 1,505 required against the displayed count, and no line or marker is drawn

#### Scenario: Failure — a slice start does not invent a signal

- **WHEN** the display limit cuts the series inside a run of bars where the condition holds
- **THEN** no ▲ is drawn at the first evaluable bar of the slice, and every ▲ drawn matches a signal the full stored series reports at the same bar
