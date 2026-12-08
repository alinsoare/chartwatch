/**
 * Year-end rule for the open ladders of a run: on the last trading day of the tested year every open ladder in profit is
 * sold at the close (tax on each winning leg's gain), every ladder at a loss gets its take-profit moved to its blended
 * entry price and waits; ladders marked perLeg (one position per rung) are judged rung by rung. The wait is counted in
 * calendar days from the year end to the first later bar whose high touches that price; the fill is at max(open, price).
 */
import { dayKey } from "./ladder_portfolio_backtest.mjs";

const DAY = 864e5;

const netAt = (legs, price, taxRate) => {
  const gains = legs.map((l) => price * l.volume - l.amount);
  return gains.reduce((a, g) => a + g, 0) - taxRate * gains.reduce((a, g) => a + Math.max(0, g), 0);
};

export function yearEnd(openAtEnd, series, endDay, taxRate) {
  let sold = 0;
  let marked = 0;
  let afterWait = 0;
  let neverHit = 0;
  let winners = 0;
  const waits = [];
  for (const l of openAtEnd) {
    const s = series.get(l.symbol);
    const lastIndex = s.bars.findLastIndex((b) => dayKey(b.time) <= endDay);
    const last = s.bars[lastIndex].close;
    const from = lastIndex + 1;
    for (const legs of l.perLeg ? l.legs.map((g) => [g]) : [l.legs]) {
      const volume = legs.reduce((a, g) => a + g.volume, 0);
      const cost = legs.reduce((a, g) => a + g.amount, 0);
      const gross = last * volume - cost;
      if (gross >= 0) {
        winners += 1;
        sold += netAt(legs, last, taxRate);
        continue;
      }
      marked += gross;
      const average = cost / volume;
      const hit = from >= s.bars.length ? -1 : s.bars.findIndex((b, i) => i >= from && b.high >= average);
      if (hit < 0) {
        neverHit += 1;
        afterWait += netAt(legs, s.bars[s.bars.length - 1].close, taxRate);
        continue;
      }
      afterWait += netAt(legs, Math.max(s.bars[hit].open, average), taxRate);
      waits.push((Date.parse(`${dayKey(s.bars[hit].time)}T00:00:00Z`) - Date.parse(`${endDay}T00:00:00Z`)) / DAY);
    }
  }
  return { sold, marked, afterWait, neverHit, winners, waits, losers: waits.length + neverHit };
}
