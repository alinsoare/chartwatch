# ADR 0012: MA slope lots on the reports page

**Status:** accepted. Project record of openspec ADR 0003, which adopts ADR 0007's setup for the reports page and supersedes openspec ADR 0001 (ladder % sizing, ATR exit) and openspec ADR 0002 (screener and scan-bars reads; the VWCE.DE candles are kept).

## Context

The reports page advised an averaging-down ladder with an ATR trailing exit. On the same instruments ADR 0007 found it trailed the MA slope setup, mostly on stocks, and that it concentrated the account in a few large bets.

## Decision

The page advises ADR 0007's D1 setup:

- A lot of 2.5% of account equity at every buy signal, scaled ×1 / 1.625 / 2.625 by the instrument's open-lot count.
- A lot is sold on the D1 sell condition only while it is in profit; losing lots are held.
- Idle cash sits in XEON, which the page counts as available cash.

Signal and sell facts come from the shared signal computation, published per instrument in `data/ma-slope-signals.json`. The page does no SMA maths of its own, so it cannot disagree with the chart sidebar. A fall of SMA 70 at a bar is decided as `close[t] < close[t−70]`, exactly equal to `SMA70[t] < SMA70[t−1]`. The sell condition holds when SMA 70 falls on two D1 bars running (the backtest's 3/2 rule).

This replaces the screener check and the `data/scan-bars.json` fetch. The benchmark still reads the published VWCE.DE candles.

## Consequences

- **One session of lag.** The newest stored bar is treated as forming, so a buy or sell state shows one session after the close, as the buy signal already did. Each row shows its signal date and latest close date, and marks a stale close.
- **"Cash short" is judged per row.** The page lists choices and does not pick an order among them, so two rows can each fit the cash but not both.
- **Non-EUR instruments** get a sell projection in their quote currency and no unit count; there is no FX rate to convert with.
- **The ladder engine survives only in `tools/ladder/`.** The backtest tools and their pinned outputs still import it; `web/` ships no ladder code.
- ADR 0007's edge comes from a solid mix chosen with hindsight and does not hold on every list.
