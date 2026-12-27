const DAY_MS = 86400000;
const RATE_LO = -0.9999;
const RATE_HI = 100;
const RATE_TOL = 1e-9;

const REASON_NO_DEPOSITS = "no deposits in the report";
const REASON_BAD_ROW = "deposit or withdrawal row without a date or amount";
const REASON_LATE_START = "report does not start at the account's first deposit";
const REASON_NO_ELAPSED = "less than one day between the first deposit and the as-of date";
const REASON_NO_RATE = "no rate solves the flows";
const REASON_NO_AS_OF = "report has no as-of date";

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

// externalFlows already rejects cash rows before the first deposit, so flows[0] is it.
function positionsPrecede(parsed, firstDay) {
  const positions = [...(parsed?.openLegs ?? []), ...(parsed?.closedTrades ?? [])];
  return positions.some((p) => {
    const day = utcDay(p?.openAt);
    return day != null && day < firstDay;
  });
}

/** The account's money-weighted return from its deposits and withdrawals to Account equity. */
export function computeAccountXirr(parsed) {
  const external = externalFlows(parsed?.cashFlows);
  const { flows } = external;
  if (external.reason) return { xirr: null, reason: external.reason };
  if (positionsPrecede(parsed, flows[0].date)) return { xirr: null, reason: REASON_LATE_START };
  const meta = parsed?.metadata ?? {};
  const asOfDay = utcDay(meta.asOf);
  if (!asOfDay) return { xirr: null, reason: REASON_NO_AS_OF };
  const equityOk = typeof meta.equity === "number" && Number.isFinite(meta.equity) && !meta.equityUndeterminable;
  if (!equityOk) {
    const parserReason = meta.equityUndeterminable;
    return {
      xirr: null,
      reason: typeof parserReason === "string" && parserReason ? parserReason : "account equity is undeterminable",
    };
  }
  return solveWithTerminal(flows, asOfDay, meta.equity);
}
