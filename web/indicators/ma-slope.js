/* MA slope overlay: SMA 70 / SMA 1500 lines and a ▲ below each reported buy
 * signal bar. Signals come from the shared computation, so a display slice
 * never reports a signal the full history would not. */

import { MA_SLOPE, signalIndices, smaSeries } from "./ma-slope-signal.js";
import { registerIndicator } from "./registry.js";

const FAST_COLOR = "#f6c744";
const SLOW_COLOR = "#4fc3f7";
const BULLISH = "#26a69a";

function lineData(bars, values) {
  return bars.map((bar, i) =>
    Number.isNaN(values[i]) ? { time: bar.time } : { time: bar.time, value: values[i] },
  );
}

registerIndicator({
  id: "ma-slope",
  label: "MA slope",
  render: "overlay",
  minBars: MA_SLOPE.minBars,
  compute(bars) {
    if (bars.length < MA_SLOPE.minBars) {
      return {
        lines: [],
        drawables: [],
        warning: `needs at least ${MA_SLOPE.minBars} bars, ${bars.length} displayed`,
      };
    }
    const closes = bars.map((bar) => bar.close);
    return {
      lines: [
        { title: "SMA 70", color: FAST_COLOR, data: lineData(bars, smaSeries(closes, MA_SLOPE.fast)) },
        { title: "SMA 1500", color: SLOW_COLOR, data: lineData(bars, smaSeries(closes, MA_SLOPE.slow)) },
      ],
      drawables: signalIndices(closes).map((i) => ({
        type: "label",
        time: bars[i].time,
        price: bars[i].low,
        text: "▲",
        color: BULLISH,
        baseline: "top",
        align: "center",
        emphasis: true,
      })),
    };
  },
});
