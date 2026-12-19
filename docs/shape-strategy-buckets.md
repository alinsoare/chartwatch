# Dedicated strategies per price shape

Candidate strategies for one bucket per price shape, with the bucket cap as a share of a €100k account. Caps come from [shape-frequencies.md](shape-frequencies.md): the ETF and stock shape shares, each halved so that all ten caps add up to 100%.

## Caps

| Type | Ascending | Declining | Flat | Inverted V | V | Row sum |
|---|---|---|---|---|---|---|
| ETFs | 24% (€24k) | 9% (€9k) | 9% (€9k) | 5% (€5k) | 3% (€3k) | 50% |
| Stocks | 18% (€18k) | 14% (€14k) | 6% (€6k) | 7% (€7k) | 5% (€5k) | 50% |
| **Total** | 42% | 23% | 15% | 12% | 8% | **100%** |

## Selection

Source: the 2024 runs behind [shape-stocks-2024.html](backtests/shape-stocks-2024.html), one stock per shape (flat JNJ.DE, V SRB.DE, inverted V GS71.DE, declining LSU2.F, ascending BRYN.DE), €20k account, each strategy run as tested, with a full ladder, and all-in.

Per shape, the 6 best runs by return, counting a strategy once per sizing mode. Excluded: the "Buy and hold at signals" groups (including the uptrend-only one) and runs that opened no ladder. Ties are broken by the lower drawdown. Return is on the whole €20k account; DD is the maximum drawdown.

### Declining

Only six runs are above zero; the rest are about −0.1%.

| # | Mode | Strategy | Return | DD |
|---|---|---|---|---|
| 1 | all-in | swing-hh, swing exit lower-low, favorite 8/13/21@8/5/3 | +3.04% | 5.7% |
| 2 | all-in | swing-hh-hl, swing exit lower-low, favorite 8/13/21@8/5/3 | +3.04% | 5.7% |
| 3 | full ladder | swing-hh, swing exit lower-low, favorite 8/13/21@8/5/3 | +0.58% | 1.1% |
| 4 | full ladder | swing-hh-hl, swing exit lower-low, favorite 8/13/21@8/5/3 | +0.58% | 1.1% |
| 5 | as tested | swing-hh, swing exit lower-low, favorite 8/13/21@8/5/3 | +0.24% | 0.5% |
| 6 | as tested | swing-hh-hl, swing exit lower-low, favorite 8/13/21@8/5/3 | +0.24% | 0.5% |

### Flat

| # | Mode | Strategy | Return | DD |
|---|---|---|---|---|
| 1 | full ladder | swing-hh, scaled ladder, 8/13/21 | +8.03% | 7.1% |
| 2 | full ladder | swing-hh-hl, scaled ladder, 8/13/21 | +6.86% | 7.1% |
| 3 | full ladder | swing-hh-hl, scaled: R1 next open, R2 at L, R3 at L − h/2, 8/13/21 | +6.86% | 7.1% |
| 4 | all-in | confirm entry + tp-candle exit | +3.98% | 9.1% |
| 5 | all-in | entry score:3 | +3.93% | 9.1% |
| 6 | all-in | entry confirm | +3.42% | 9.1% |

### V

| # | Mode | Strategy | Return | DD |
|---|---|---|---|---|
| 1 | all-in | entry candle | +14.28% | 25.6% |
| 2 | all-in | candle entry + psar exit | +13.85% | 25.6% |
| 3 | all-in | entry macd-limit | +9.00% | 21.1% |
| 4 | all-in | macd entry + tp-macd exit | +8.98% | 21.1% |
| 5 | all-in | macd entry + tp-candle exit | +8.31% | 21.1% |
| 6 | full ladder | cap 5 R2-gated, whole-ladder TP 21% | +8.21% | 4.8% |

### Inverted V

| # | Mode | Strategy | Return | DD |
|---|---|---|---|---|
| 1 | full ladder | swing-hh-hl, scaled-low: R1 limit at L, R2 at L − h, 8/13 | +2.86% | 1.7% |
| 2 | full ladder | swing-hh, scaled ladder, 8/13/21 | +2.41% | 2.9% |
| 3 | full ladder | swing-hh-hl, scaled ladder, 8/13/21 | +2.41% | 2.9% |
| 4 | full ladder | swing-hh-hl, scaled: R1 next open, R2 at L, R3 at L − h/2, 8/13/21 | +2.41% | 2.9% |
| 5 | full ladder | swing-hh-hl, scaled-mid: R1 limit at mid-rise, R2 at L, R3 at L − h, 8/13/21 | +2.41% | 2.9% |
| 6 | all-in | entry monthly | +1.61% | 20.9% |

### Ascending

All six are all-in. Ranks 4 to 6 tie at +26.09%, as do more strategies below the top 6.

| # | Mode | Strategy | Return | DD |
|---|---|---|---|---|
| 1 | all-in | entry monthly | +37.41% | 7.4% |
| 2 | all-in | exit tp-macd | +29.99% | 6.1% |
| 3 | all-in | macd entry + tp-macd exit | +27.31% | 6.1% |
| 4 | all-in | 8/13/21, TP 5/3/2 | +26.09% | 7.7% |
| 5 | all-in | half 4/6.5/10.5, TP 5/3/2, max 20 | +26.09% | 7.7% |
| 6 | all-in | half 4/6.5/10.5, TP 5/3/2, max 25 | +26.09% | 7.7% |

## Limits

- Each shape is one stock in one year, so the rankings are thin evidence. Ties are common, and the declining and inverted V lists are mostly the same few swing strategies repeated across sizing modes.
- All-in rows carry drawdowns of 20-26% on V and inverted V; full-ladder rows of the same shapes stay under 7%. The ranking mixes both.
- The strategies were tested on stocks only. Applying a stock-tested list to the ETF buckets is an assumption.
- A shape is known only after the window ends, so a live account cannot pick the bucket in advance; the caps are base-rate sizes, not a forecast.
