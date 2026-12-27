/* Pure sidebar buy-signal line — no DOM, testable in Node. */

const UNAVAILABLE = "buy signal: unavailable";
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

const STATUS_TEXT = {
  "no-signal": "no buy signal",
  "insufficient-history": "buy signal: insufficient history",
  "not-screened": "buy signal: not screened",
};

function utcMidnightMs(ms) {
  return Math.floor(ms / DAY_MS) * DAY_MS;
}

export function buySignalLine(entry, timeframe, nowMs) {
  if (timeframe !== "d1" && timeframe !== "h1") return UNAVAILABLE;
  if (!entry || typeof entry !== "object") return UNAVAILABLE;
  const tf = entry[timeframe];
  if (!tf || typeof tf !== "object") return UNAVAILABLE;
  if (Object.hasOwn(STATUS_TEXT, tf.status)) return STATUS_TEXT[tf.status];
  if (tf.status !== "buy" || !Number.isInteger(tf.time)) return UNAVAILABLE;

  const signalMs = tf.time * 1000;
  if (timeframe === "d1") {
    const days = Math.round((utcMidnightMs(nowMs) - utcMidnightMs(signalMs)) / DAY_MS);
    return `▲ buy · ${Math.max(0, days)} d ago`;
  }
  const hours = Math.floor((nowMs - signalMs) / HOUR_MS);
  return `▲ buy · ${Math.max(0, hours)} h ago`;
}
