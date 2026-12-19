"""Lump-sum portfolio backtester: target-weight strategies, signal at close t, trade at close t+1.
Costs match ADR 6: 0.1% fee per side, 10% tax on each realized gain (average cost, no loss offset),
value is net liquidation (open positions after fee and tax). Idle cash earns 0."""
import sqlite3, math, bisect
from datetime import date, datetime, timezone

DB = str(__import__("pathlib").Path(__file__).resolve().parents[2] / "data" / "market.db")
FEE, TAX = 0.001, 0.10
HURDLE = 0.12


def load(symbols):
    con = sqlite3.connect(DB)
    raw = {}
    for s in symbols:
        rows = con.execute("select ts, close from bars where symbol=? and timeframe='d1' order by ts", (s,)).fetchall()
        raw[s] = {datetime.fromtimestamp(ts, timezone.utc).date().isoformat(): c for ts, c in rows if c and c > 0}
    days = sorted(set().union(*[set(raw[s]) for s in ("SXR8.DE", "EUNL.DE")]))
    px = {}
    for s in symbols:
        last, col = None, []
        for d in days:
            last = raw[s].get(d, last)
            col.append(last)
        px[s] = col
    return days, px


def add_synthetic(days, px, base, lev, cost_pa, name):
    col = [None] * len(days)
    for i, p in enumerate(px[base]):
        if p is None:
            continue
        if col[i - 1] is None if i else True:
            col[i] = 100.0
            continue
        r = p / px[base][i - 1] - 1
        col[i] = col[i - 1] * max(0.0, 1 + lev * r - cost_pa / 252)
    px[name] = col


class Ctx:
    """History view handed to a strategy at day index i (closes up to and including i)."""

    def __init__(self, days, px, i):
        self.days, self.px, self.i = days, px, i

    def ok(self, s, n):
        return self.i - n >= 0 and self.px[s][self.i - n] is not None

    def close(self, s, back=0):
        return self.px[s][self.i - back]

    def sma(self, s, n):
        if not self.ok(s, n):
            return None
        return sum(self.px[s][self.i - n + 1: self.i + 1]) / n

    def ret(self, s, n):
        if not self.ok(s, n):
            return None
        return self.px[s][self.i] / self.px[s][self.i - n] - 1

    def vol(self, s, n):
        if not self.ok(s, n + 1):
            return None
        rs = [math.log(self.px[s][k] / self.px[s][k - 1]) for k in range(self.i - n + 1, self.i + 1)]
        m = sum(rs) / n
        return math.sqrt(sum((r - m) ** 2 for r in rs) / (n - 1) * 252)

    def dd(self, s, n=252):
        lo = max(0, self.i - n)
        hist = [p for p in self.px[s][lo: self.i + 1] if p is not None]
        return self.px[s][self.i] / max(hist) - 1


def month_end(days, i):
    return i + 1 >= len(days) or days[i + 1][:7] != days[i][:7]


def run(days, px, strategy, start, end="9999", capital=40000.0, freq="month", band=0.05):
    """strategy(ctx, state) -> {symbol: weight}; called at each decision day; weights sum <= 1."""
    i0 = bisect.bisect_left(days, start)
    i1 = bisect.bisect_right(days, end) - 1
    units, cost = {}, {}
    cash = capital
    state = {}
    pending = strategy(Ctx(days, px, i0 - 1), state) if i0 > 0 else None
    pending_from_start = True
    vals, trades, invested_days = [], 0, 0.0

    def liq(i):
        v = cash
        for s, u in units.items():
            g = u * px[s][i]
            v += g - FEE * g - TAX * max(0.0, g - FEE * g - cost[s])
        return v

    for i in range(i0, i1 + 1):
        if pending is not None:
            total = cash + sum(u * px[s][i] for s, u in units.items())
            cur = {s: u * px[s][i] / total for s, u in units.items()}
            tgt = {s: w for s, w in pending.items() if w > 1e-9}
            syms = set(cur) | set(tgt)
            drift = max(abs(tgt.get(s, 0) - cur.get(s, 0)) for s in syms) if syms else 0
            flip = set(k for k in cur if cur[k] > 1e-6) != set(tgt)
            if flip or drift > band or pending_from_start:
                for s in list(units):
                    want = tgt.get(s, 0) * total
                    have = units[s] * px[s][i]
                    if have > want + 1e-6:
                        frac = (have - want) / have
                        g = have - want
                        basis = cost[s] * frac
                        cash += g - FEE * g - TAX * max(0.0, g - FEE * g - basis)
                        units[s] *= 1 - frac
                        cost[s] -= basis
                        trades += 1
                        if units[s] * px[s][i] < 1e-6:
                            del units[s], cost[s]
                for s, w in tgt.items():
                    have = units.get(s, 0) * px[s][i]
                    want = w * total
                    spend = min(cash, want - have)
                    if spend > 1e-6 and (want - have) / total > 0.002:
                        net = spend / (1 + FEE)
                        units[s] = units.get(s, 0) + net / px[s][i]
                        cost[s] = cost.get(s, 0) + spend
                        cash -= spend
                        trades += 1
            pending, pending_from_start = None, False
        v = liq(i)
        vals.append(v)
        gross = sum(u * px[s][i] for s, u in units.items())
        invested_days += gross / (gross + cash) if gross + cash > 0 else 0
        decide = freq == "day" or (freq == "month" and month_end(days, i)) or (freq == "week" and (i + 1 >= len(days) or date.fromisoformat(days[i + 1]).isocalendar()[1] != date.fromisoformat(days[i]).isocalendar()[1]))
        if decide and i < i1:
            state["_w"] = {s: u * px[s][i] / (gross + cash) for s, u in units.items()}
            pending = strategy(Ctx(days, px, i), state)
    return metrics(days[i0: i1 + 1], vals, capital, trades, invested_days / len(vals))


def metrics(ds, vals, capital, trades, exposure):
    d0 = date.fromisoformat(ds[0])
    yrs = (date.fromisoformat(ds[-1]) - d0).days / 365.25
    cagr = (vals[-1] / capital) ** (1 / yrs) - 1
    peak, mdd = capital, 0.0
    above = 0
    roll_ok = roll_n = 0
    for k, (d, v) in enumerate(zip(ds, vals)):
        peak = max(peak, v)
        mdd = max(mdd, 1 - v / peak)
        t = (date.fromisoformat(d) - d0).days / 365.25
        if v >= capital * (1 + HURDLE) ** t:
            above += 1
        if k >= 252:
            roll_n += 1
            if v / vals[k - 252] - 1 >= HURDLE:
                roll_ok += 1
    worst12 = min((vals[k] / vals[k - 252] - 1 for k in range(252, len(vals))), default=None)
    return {
        "xirr": cagr * 100, "dd": mdd * 100, "calmar": cagr / mdd if mdd else float("inf"),
        "days_above": above, "days": len(vals), "pct_above": above / len(vals) * 100,
        "roll12_hit": roll_ok / roll_n * 100 if roll_n else None, "worst12": worst12 * 100 if worst12 is not None else None,
        "trades": trades, "exposure": exposure * 100, "multiple": vals[-1] / capital,
    }
