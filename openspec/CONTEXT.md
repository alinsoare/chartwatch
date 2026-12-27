# Chartwatch

Charts, an accumulation screener and a broker report dashboard that advises the MA slope strategy; the buy-the-dip ladder survives only in the backtest tools.

## Language

### Signals

**MACD entry event**:
A D1 MACD histogram trough below zero: three consecutive bars all negative with the middle one lowest. One of the screener's entry triggers.
_Avoid_: MACD buy signal, red morning star

**MACD exit event**:
The mirror of the MACD entry event: three consecutive D1 histogram bars all positive with the middle one highest. Never contributes to the entry score and never drives a ladder exit; the exit comes from the **Trailing level**.
_Avoid_: MACD sell signal, inverse trough

**MA slope buy signal**:
The ADR 0007 buy rule: SMA 70 and SMA 1500 have each risen three bars running and SMA 70 is above SMA 1500, on the first bar of that run. Defined on D1 or H1; the newest stored bar is excluded as still forming.

**MA slope sell condition**:
SMA 70 has fallen two D1 bars running, judged on the newest complete bar. A lot is sold on it only while in profit. Distinct from the ladder's **Sell signal**.
_Avoid_: MA slope sell signal, exit signal

### Lots

**Lot**:
One opening order of an instrument, as shown in the broker report; legs opened at the same time and price are one lot.
_Avoid_: leg, position

**Rung**:
A lot's place among the instrument's open lots in opening order (R1, R2, R3+), which scales its size ×1, ×1.625, then ×2.625.

**Cash parking**:
A money-market holding (XEON) counted as cash, never as a lot.

**Available cash**:
Free cash plus the market value of cash parking: what a new lot can be funded from.

### Ladder (backtest tools only)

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

