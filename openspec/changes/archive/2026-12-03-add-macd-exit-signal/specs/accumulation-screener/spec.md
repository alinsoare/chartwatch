## ADDED Requirements

### Requirement: Detect the MACD exit event and report it apart from the score

The screener SHALL detect a **MACD exit event**, the mirror of the MACD entry event, on the D1 MACD histogram computed with the same parameters as the entry (fast 13, slow 34, signal 9): three consecutive histogram values where the middle value SHALL be strictly above both of its neighbours and all three values SHALL be strictly above zero, so a flat pair fails and a value of exactly zero is not a positive bar.

The shape SHALL be checked on the same two windows as the MACD entry event — the last three completed bars, and that window shifted one bar forward to end on the newest (forming) bar — and fires when either window matches. A window with a missing or NaN value SHALL be skipped. A D1 series shorter than the entry event's minimum (`MACD_MIN_BARS`, slow + signal) SHALL be reported as insufficient history, not as a non-event.

`scoreInstrument()` SHALL report the event as a separate `macdExit` field: `true` or `false` on every result whose `status` is `screened`, and `null` on every other result (`not-screened`, `insufficient-history`). The event SHALL be evaluated for every screened instrument whether or not any entry trigger fired. It SHALL NOT contribute to `score`, SHALL NOT change `marks`, and SHALL NOT add an entry to `reasons`.

#### Scenario: Positive peak is an exit event

- **WHEN** the shape test is given the histogram values 0.35, 0.61, 0.42 (oldest first)
- **THEN** it reports an exit event

#### Scenario: Exit event fires on the forming-bar window

- **WHEN** the two-window check is given a histogram whose last three completed values are rising (0.1, 0.2, 0.3) and whose forming-bar value is 0.25
- **THEN** it reports an exit event, because the window ending on the forming bar (0.2, 0.3, 0.25) matches

#### Scenario: Exit event leaves the entry score untouched

- **WHEN** an instrument is scored twice on the same bars, once with the exit detector overridden to fire and once overridden not to fire
- **THEN** both results carry the same `score`, `marks` and `reasons`, and only `macdExit` differs (`true` versus `false`)

#### Scenario: Failure — zero, flat and negative bars are not an exit event

- **WHEN** the shape test is given 0.2, 0.4, 0 (a zero bar), or 0.3, 0.3, 0.2 (a flat pair), or −0.35, −0.61, −0.42 (a negative trough)
- **THEN** none of them reports an exit event

#### Scenario: Failure — short history is insufficient, and non-screened results carry null

- **WHEN** the exit detector is given a D1 series of 10 bars, and `scoreInstrument()` is called with `enabled: false`
- **THEN** the detector reports insufficient history rather than "no event", and the not-screened result carries `macdExit: null`

## MODIFIED Requirements

### Requirement: Scores are cached against sync freshness

Computed scores SHALL be cached locally in the browser and reused on the next load when every
instrument's last sync time is unchanged from when the cache was written. When nothing has
synced since the previous visit, the screening payload SHALL NOT be requested at all.

A cache SHALL be invalidated when any instrument's last sync time differs from the cached one,
and the cache SHALL be local to the browser: it SHALL NOT travel with the exported data and
SHALL NOT be shared between browsers. Where the browser denies persistent storage, screening
SHALL still work, simply recomputing on every load.

A cached result SHALL NOT be displayed when it predates a change to what a result reports: a
result written before the headroom figure existed SHALL be recomputed before it is shown, rather
than rendered with that figure missing, and this SHALL NOT require the user to sync. A result
written before results reported the MACD exit event (`macdExit`) SHALL likewise be recomputed, so
the cache version (`SCAN_CACHE_VERSION`) SHALL increase from 9 to 10 with this change.

A cached result SHALL likewise NOT be displayed when it predates a change to **how a result is
computed**. A result written under a superseded scoring model SHALL be recomputed before it is shown,
rather than rendered as a score, a mark count or a set of sources the current model would never
produce, and this SHALL NOT require the user to sync.

A change to **which timeframes a result was computed from** SHALL count as a change to how a result is
computed, whether or not any trigger, weight or band changed. A result written while a retired
timeframe could supply the current price SHALL be recomputed before it is shown, because the price
underneath its figures and its distance component may differ from what the current set of screened
timeframes yields, and this SHALL NOT require the user to sync.

#### Scenario: Nothing synced since last visit

- **WHEN** the user reloads the page and no instrument has synced since the previous load
- **THEN** the marks render from the cache and the screening payload is not requested

#### Scenario: A sync invalidates the cache

- **WHEN** one instrument has synced since the cache was written
- **THEN** the payload is fetched and the catalog is re-screened

#### Scenario: Storage unavailable

- **WHEN** the browser blocks persistent storage
- **THEN** screening runs normally on every load, with no error state

#### Scenario: A cache written before the headroom figure is not reused

- **WHEN** the user opens the list with a cache written before results reported headroom, and no
  instrument has synced since
- **THEN** the catalog is re-screened and every screened row shows a headroom figure, with no row
  showing range and position alone

#### Scenario: A cache written under the previous scoring model is not reused

- **WHEN** the user opens the list with a cache written under the superseded scoring model, and no
  instrument has synced since
- **THEN** the catalog is re-screened under the current model, and no row shows a score, a mark count
  or a source the current model cannot produce

#### Scenario: A cache written while M15 was screened is not reused

- **WHEN** the user opens the list with a cache written while M15 was one of the screened timeframes,
  and no instrument has synced since
- **THEN** the payload is fetched, the catalog is re-screened over the current timeframes, and no row
  shows a figure or a distance score derived from an M15 price

#### Scenario: Failure — a version-9 cache written before the exit field is not reused

- **WHEN** the stored cache carries `version: 9` and no instrument has synced since
- **THEN** the cache read returns nothing, `SCAN_CACHE_VERSION` is 10, and every recomputed screened result carries a boolean `macdExit`
