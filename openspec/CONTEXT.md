# Chartwatch

Charts, an accumulation screener and an XTB report dashboard for a buy-the-dip ladder strategy with no stop-loss.

## Language

### Signals

**MACD entry event**:
A D1 MACD histogram trough below zero: three consecutive bars all negative with the middle one lowest. One of the screener's entry triggers.
_Avoid_: MACD buy signal, red morning star

**MACD exit event**:
The mirror of the MACD entry event: three consecutive D1 histogram bars all positive with the middle one highest. Never contributes to the entry score.
_Avoid_: MACD sell signal, inverse trough

### Ladder

**Ladder**:
All open long legs of one ticker, treated as one staged position of up to N rungs.

**Active rung**:
The deepest rung the ladder's invested amount has reached.

**TP reached**:
The current price is at or above the active rung's exit price for its effective (escalated) net take-profit.
_Avoid_: profit above TP

**Sell signal**:
A ladder whose active rung is TP reached and whose instrument shows a MACD exit event. The only state in which the strategy closes a ladder.
_Avoid_: exit signal, TP hit

**Holding for exit**:
A ladder that is TP reached but has no MACD exit event yet; it stays open to let profit run.
