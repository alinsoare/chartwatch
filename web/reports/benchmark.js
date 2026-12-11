const DAY_MS = 86400000;
const RATE_LO = -0.9999;
const RATE_HI = 100;
const RATE_TOL = 1e-9;

const REASON_NO_DEPOSITS = "no deposits in the report";
const REASON_BAD_ROW = "deposit or withdrawal row without a date or amount";
const REASON_LATE_START = "report does not start at the account's first deposit";
const REASON_NO_ELAPSED = "less than one day between the first deposit and the as-of date";
const REASON_NO_RATE = "no rate solves the flows";
const REASON_NO_CLOSES = "benchmark closes unavailable";
const REASON_NO_STAMP = "benchmark snapshot time unknown";
const REASON_NO_AS_OF = "report has no as-of date";
const REASON_NO_SETTINGS = "benchmark settings missing";

function toDate(value) {
  if (value == null) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function utcDay(value) {
  const d = toDate(value);
  return d ? d.toISOString().slice(0, 10) : null;
}

function dayIndex(day) {
  return Date.parse(`${day}T00:00:00Z`) / DAY_MS;
}

function isDepositType(type) {
  return String(type ?? "").toLowerCase().includes("deposit");
}

function isExternalType(type) {
  return isDepositType(type) || String(type ?? "").toLowerCase().includes("withdraw");
}

export function externalFlows(cashFlows) {
  const rows = Array.isArray(cashFlows) ? cashFlows : [];
  const external = rows.filter((r) => isExternalType(r?.type));
  if (!external.some((r) => isDepositType(r.type))) return { flows: null, reason: REASON_NO_DEPOSITS };

  const flows = [];
  for (const r of external) {
    const date = utcDay(r.time);
    if (!date || typeof r.amount !== "number" || !Number.isFinite(r.amount)) {
      return { flows: null, reason: REASON_BAD_ROW };
    }
    flows.push({ date, amount: r.amount, deposit: isDepositType(r.type) });
  }

  const earliest = flows.reduce((m, f) => (f.deposit && f.date < m ? f.date : m), "9999-12-31");
  for (const r of rows) {
    const day = utcDay(r?.time);
    if (day && day < earliest) return { flows: null, reason: REASON_LATE_START };
  }

  flows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { flows: flows.map(({ date, amount }) => ({ date, amount })), reason: null };
}

// Investor signs: money paid in is negative. Returns the annual rate in percent.
export function xirr(cashflows) {
  const valid = (cashflows ?? []).filter((c) => c && Number.isFinite(c.amount) && c.date);
  if (valid.length === 0) return { xirr: null, reason: REASON_NO_RATE };
  const start = Math.min(...valid.map((c) => dayIndex(c.date)));
  const terms = valid.map((c) => ({ years: (dayIndex(c.date) - start) / 365, amount: c.amount }));
  const npv = (r) => terms.reduce((s, t) => s + t.amount * (1 + r) ** -t.years, 0);

  let lo = RATE_LO;
  let hi = RATE_HI;
  let fLo = npv(lo);
  const fHi = npv(hi);
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi)) return { xirr: null, reason: REASON_NO_RATE };
  if (fLo === 0) return { xirr: lo * 100, reason: null };
  if (fHi === 0) return { xirr: hi * 100, reason: null };
  if (Math.sign(fLo) === Math.sign(fHi)) return { xirr: null, reason: REASON_NO_RATE };

  if (npv(0) === 0) return { xirr: 0, reason: null };
  while (hi - lo >= RATE_TOL) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (fMid === 0) {
      lo = hi = mid;
      break;
    }
    if (Math.sign(fMid) === Math.sign(fLo)) {
      lo = mid;
      fLo = fMid;
    } else {
      hi = mid;
    }
  }
  const rate = (lo + hi) / 2;
  return { xirr: Math.abs(rate) < RATE_TOL ? 0 : rate * 100, reason: null };
}

function solveWithTerminal(flows, asOfDay, terminalValue) {
  if (flows[0].date >= asOfDay) return { xirr: null, reason: REASON_NO_ELAPSED };
  const cashflows = flows.map((f) => ({ date: f.date, amount: -f.amount }));
  cashflows.push({ date: asOfDay, amount: terminalValue });
  return xirr(cashflows);
}

function completedCloses(candlesPayload, stampDay) {
  const list = candlesPayload?.candles;
  if (!Array.isArray(list) || list.length === 0) return null;
  const closes = [];
  for (const c of list) {
    const close = c?.close;
    if (!Number.isFinite(c?.time) || typeof close !== "number" || !Number.isFinite(close) || close <= 0) return null;
    const day = utcDay(new Date(c.time * 1000));
    if (!day) return null;
    if (day < stampDay) closes.push({ day, close });
  }
  closes.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
  return closes.length ? closes : null;
}

function closeOn(closes, day, ticker, maxGapDays) {
  let found = null;
  for (const c of closes) {
    if (c.day > day) break;
    found = c;
  }
  if (!found) return { close: null, reason: `${ticker} closes start ${closes[0].day}` };
  if (dayIndex(day) - dayIndex(found.day) > maxGapDays) {
    return { close: null, reason: `no ${ticker} close within ${maxGapDays} days before ${day}` };
  }
  return { close: found.close, reason: null };
}

function netByDate(flows) {
  const out = [];
  for (const f of flows) {
    const last = out[out.length - 1];
    if (last && last.date === f.date) last.amount += f.amount;
    else out.push({ date: f.date, amount: f.amount });
  }
  return out;
}

function benchmarkResult(flows, asOfDay, candlesPayload, snapshotUtc, settings) {
  const undeterminable = (reason) => ({ xirr: null, value: null, reason });
  const ticker = settings?.benchmarkTicker;
  const maxGap = settings?.benchmarkMaxCloseGapDays;
  if (typeof ticker !== "string" || !ticker || typeof maxGap !== "number" || !Number.isFinite(maxGap) || maxGap < 0) {
    return undeterminable(REASON_NO_SETTINGS);
  }
  const stampDay = utcDay(snapshotUtc);
  const closes = completedCloses(candlesPayload, stampDay ?? "9999-12-31");
  if (!closes) return undeterminable(REASON_NO_CLOSES);
  if (!stampDay) return undeterminable(REASON_NO_STAMP);
  let units = 0;
  for (const f of netByDate(flows)) {
    const { close, reason } = closeOn(closes, f.date, ticker, maxGap);
    if (reason) return undeterminable(reason);
    const delta = f.amount / close;
    if (delta < 0 && -delta > units * (1 + 1e-12)) {
      return undeterminable(`benchmark holding cannot cover the withdrawal on ${f.date}`);
    }
    units = Math.max(0, units + delta);
  }
  const terminal = closeOn(closes, asOfDay, ticker, maxGap);
  if (terminal.reason) return undeterminable(terminal.reason);
  const value = units * terminal.close;
  const solved = solveWithTerminal(flows, asOfDay, value);
  if (solved.reason) return undeterminable(solved.reason);
  return { xirr: solved.xirr, value, reason: null };
}

// externalFlows already rejects cash rows before the first deposit, so flows[0] is it.
function positionsPrecede(parsed, firstDay) {
  const positions = [...(parsed?.openLegs ?? []), ...(parsed?.closedTrades ?? [])];
  return positions.some((p) => {
    const day = utcDay(p?.openAt);
    return day != null && day < firstDay;
  });
}

export function computeBenchmark(parsed, candlesPayload, snapshotUtc, settings) {
  const external = externalFlows(parsed?.cashFlows);
  const { flows } = external;
  let flowsReason = external.reason;
  if (!flowsReason && positionsPrecede(parsed, flows[0].date)) flowsReason = REASON_LATE_START;
  const meta = parsed?.metadata ?? {};
  const asOfDay = utcDay(meta.asOf);
  const equityOk = typeof meta.equity === "number" && Number.isFinite(meta.equity) && !meta.equityUndeterminable;
  const parserReason = meta.equityUndeterminable;
  const equityReason = equityOk
    ? null
    : typeof parserReason === "string" && parserReason
      ? parserReason
      : "account equity is undeterminable";

  let account;
  if (flowsReason) account = { xirr: null, reason: flowsReason };
  else if (!asOfDay) account = { xirr: null, reason: REASON_NO_AS_OF };
  else if (!equityOk) account = { xirr: null, reason: equityReason };
  else account = solveWithTerminal(flows, asOfDay, meta.equity);

  let benchmark;
  if (flowsReason) benchmark = { xirr: null, value: null, reason: flowsReason };
  else if (!asOfDay) benchmark = { xirr: null, value: null, reason: REASON_NO_AS_OF };
  else benchmark = benchmarkResult(flows, asOfDay, candlesPayload, snapshotUtc, settings);

  let gapEur = null;
  let gapReason = null;
  if (benchmark.reason) gapReason = benchmark.reason;
  else if (!equityOk) gapReason = equityReason;
  else gapEur = meta.equity - benchmark.value;

  return { account, benchmark, gapEur, gapReason };
}
