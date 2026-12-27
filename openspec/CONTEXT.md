# Chartwatch

Charts, an accumulation screener and an XTB report dashboard for a buy-the-dip ladder strategy with no stop-loss.

## Language

### Signals

**MACD entry event**:
A D1 MACD histogram trough below zero: three consecutive bars all negative with the middle one lowest. One of the screener's entry triggers.
_Avoid_: MACD buy signal, red morning star

**MACD exit event**:
The mirror of the MACD entry event: three consecutive D1 histogram bars all positive with the middle one highest. Never contributes to the entry score and never drives a ladder exit; the exit comes from the **Trailing level**.
_Avoid_: MACD sell signal, inverse trough

**MA slope buy signal**:
The ADR 0007 buy rule: SMA 70 and SMA 1500 have each risen three bars running and SMA 70 is above SMA 1500, on the first bar of that run. Defined on D1 or H1; the newest stored bar is excluded as still forming. Distinct from the ladder's **Sell signal**; the app issues no sell output.

### Ladder

**Ladder**:
All open long legs of one ticker, treated as one staged position of up to N rungs.

**Active rung**:
The deepest rung the ladder's invested amount has reached.

**TP reached**:
The current price is at or above the active rung's exit price for its effective (escalated) net take-profit.
_Avoid_: profit above TP

**Sell signal**:
An armed ladder whose last completed daily close is below its trailing level. The only state in which the strategy closes a ladder.
_Avoid_: exit signal, TP hit

**Trailing level**:
max(exit price, highest completed daily close since armed − 2.5 × ATR14). A ladder is **armed** from its first completed daily close at or above the active exit price after its newest buy, and stays armed, even below the exit price, until the next buy.

**Holding for exit**:
An armed ladder whose last completed daily close is at or above its trailing level; it stays open to let profit run.

### Account

**Account equity**:
Free cash plus open position value, both as stated by the report at its as-of date. The basis rung amounts are sized against.

**Benchmark XIRR**:
The annual money-weighted return of the report's deposits and withdrawals had each been invested in, or taken from, VWCE.DE at that day's close, valued at the as-of date.

