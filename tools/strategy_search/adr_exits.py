"""Exit rules from ADRs 1-6 applied to the equity sleeve of the equity + gold mixes.

The sleeve is one lot from its fill. When its exit fires the sleeve is sold (signal at close t, sale at
close t+1) and the money waits in cash, or moves to gold, until the re-entry rule buys the sleeve back.
Gold is rebalanced to its target each January; risk parity re-sets the target from 6-month volatility.

ADR-armed exits (atr, psar, tp-candle, tp-macd, tp-peak) use ADR 0001's R1 target: 8% net, raised to
1% per 30 days held. Limit exits fill at the next close, not intraday."""
import json, sys, statistics as S
from concurrent.futures import ProcessPoolExecutor
from engine import load, run, Ctx, FEE, TAX

G = "4GLD.DE"
SIG = None
DAYS = PX = None


def init(sig_path):
    global SIG, DAYS, PX
    raw = json.load(open(sig_path))
    SIG = {s: {r["d"]: r for r in rows} for s, rows in raw.items()}
    DAYS, PX = load(["SXR8.DE", "EUNL.DE", "SXRV.DE", "QDVE.DE", G])


def net_pct(p0, c):
    g = c * (1 - FEE) / p0 - 1
    return g * (1 - TAX) if g > 0 else g


def tp_target(base, esc, held_days):
    return max(base, float(held_days // 30)) if esc else base


def tp_price(p0, tp):
    return p0 * (1 + tp / 100 / (1 - TAX)) / (1 - FEE)


class SleeveExit:
    def __init__(self, eq, mix, exit_spec, reentry, park):
        self.eq, self.mix, self.reentry, self.park = eq, mix, reentry, park
        self.rules = [] if exit_spec == "hold" else exit_spec.split("+")

    def gold_w(self, c, st):
        if self.mix == "rp":
            a, b = 1 / (c.vol(self.eq, 126) or 0.2), 1 / (c.vol(G, 126) or 0.2)
            return b / (a + b)
        return self.mix

    def fires(self, c, st, i):
        d = c.days[i]
        r = SIG[self.eq].get(d)
        if r is None:
            return False
        p0, close = st["p0"], r["c"]
        held = (DAYS_ORD[d] - DAYS_ORD[st["fill_day"]])
        st["hi"] = max(st.get("hi", p0), close)
        npct = net_pct(p0, close) * 100
        for rule in self.rules:
            k, *a = rule.split(":")
            x = [float(v) for v in a if v not in ("esc",)]
            if k == "tp":
                if npct >= tp_target(x[0], "esc" in a, held):
                    return True
                continue
            tp = tp_target(8, True, held)
            reached = npct >= tp
            tpx = tp_price(p0, tp)
            if k == "atr":
                if not st.get("armed") and not reached:
                    continue
                if not st.get("armed"):
                    st["armed"], st["trail"] = True, close
                st["trail"] = max(st["trail"], close)
                if r["atr"] is not None and close < max(tpx, st["trail"] - x[0] * r["atr"]):
                    return True
            elif k == "atr-only":
                if r["atr"] is not None and close < st["hi"] - x[0] * r["atr"]:
                    return True
            elif k == "atr-arm":
                if npct >= x[0]:
                    st["armed"] = True
                if st.get("armed") and r["atr"] is not None and close < st["hi"] - x[1] * r["atr"]:
                    return True
            elif k == "psar":
                if reached:
                    st["armed"] = True
                if st.get("armed") and (close < tpx or r["psar"]):
                    return True
            elif k == "psar-raw":
                if r["psar"]:
                    return True
            elif k == "tp-candle":
                if reached and r["bear"]:
                    return True
            elif k == "tp-macd":
                if reached and r["mx"]:
                    return True
            elif k == "tp-peak":
                if r["mx"] and r["pk"] is not None:
                    st["peak"] = max(st.get("peak", 0), r["pk"])
                elif "peak" in st and r["h"] >= max(tpx, st["peak"]):
                    return True
            elif k in ("sa", "stop"):
                if close < p0 * (1 - x[0] / 100):
                    return True
            elif k == "trail":
                if close < st["hi"] * (1 - x[0] / 100):
                    return True
            elif k == "ll":
                if r["ll"] is not None and r["ll"] > (st.get("ll0") or -1):
                    return True
            else:
                raise ValueError(rule)
        return False

    def can_reenter(self, c, st, i):
        d = c.days[i]
        r = SIG[self.eq].get(d)
        if r is None or i <= st["exit_i"]:
            return False
        if self.reentry == "month":
            return d[:7] > st["exit_day"][:7]
        if self.reentry == "score":
            return r["sc"] >= 2
        if self.reentry == "nr10":
            return r["sc"] >= 2 and r["c"] <= st["exit_px"] * 0.9
        raise ValueError(self.reentry)

    def enter(self, c, st, i, gw):
        nxt = c.days[i + 1]
        st.update(on=True, p0=PX[self.eq][i + 1], fill_day=nxt, hi=PX[self.eq][i + 1], armed=False)
        st.pop("trail", None), st.pop("peak", None)
        r = SIG[self.eq].get(c.days[i])
        st["ll0"] = r["ll"] if r else None
        return {self.eq: 1 - gw, G: gw}

    def __call__(self, c, st):
        i = c.i
        y = c.days[i][:4]
        if "on" not in st:
            st["y"] = y
            st["gw"] = self.gold_w(c, st)
            return self.enter(c, st, i, st["gw"])
        if st["y"] != y:
            st["y"] = y
            st["gw"] = self.gold_w(c, st)
            if st["on"]:
                return {self.eq: 1 - st["gw"], G: st["gw"]}
            return {G: 1.0} if self.park == "gold" else {G: st["gw"]}
        if st["on"]:
            if c.days[i] > st["fill_day"] and self.rules and self.fires(c, st, i):
                st.update(on=False, exit_i=i, exit_day=c.days[i], exit_px=SIG[self.eq][c.days[i]]["c"])
                gw = st["_w"].get(G, 0)
                return {G: 1.0} if self.park == "gold" else {G: gw}
            return None
        if self.can_reenter(c, st, i):
            return self.enter(c, st, i, st["gw"])
        return None


EXITS = ["hold", "tp:8:esc", "tp:10", "tp:25", "tp:60", "atr:2.5", "atr-only:2", "atr-only:3", "atr-only:4",
         "atr-arm:25:3", "psar", "psar-raw", "tp-candle", "tp-macd", "tp-peak", "sa:30", "sa:40", "sa:50", "ll",
         "trail:10", "trail:20", "trail:30", "stop:10", "stop:20"]
MIXES = [("SXRV.DE", 0.4, "SXRV/gold 60/40"), ("SXRV.DE", "rp", "SXRV/gold risk parity"), ("QDVE.DE", 0.4, "QDVE/gold 60/40")]
DAYS_ORD = {}


def job(args):
    eq, mix, label, ex, re, park = args
    starts = [f"{y}-01-01" for y in range(2011 if eq == "SXRV.DE" else 2017, 2024)]
    res = {}
    for st in starts:
        res[st] = run(DAYS, PX, SleeveExit(eq, mix, ex, re, park), st, freq="day", band=0)
    return (label, ex, re, park), res


def _init(p):
    init(p)
    from datetime import date
    DAYS_ORD.update({d: date.fromisoformat(d).toordinal() for d in DAYS})


if __name__ == "__main__":
    sig_path, out_path = sys.argv[1], sys.argv[2]
    jobs = []
    for eq, mix, label in MIXES:
        for ex in EXITS:
            for re in (["-"] if ex == "hold" else ["month", "score", "nr10"]):
                for park in (["cash"] if ex == "hold" else ["cash", "gold"]):
                    jobs.append((eq, mix, label, ex, re, park))
    with ProcessPoolExecutor(initializer=_init, initargs=(sig_path,)) as pool:
        results = list(pool.map(job, jobs, chunksize=4))
    json.dump([{"mix": k[0], "exit": k[1], "reentry": k[2], "park": k[3], "runs": v} for k, v in results], open(out_path, "w"))
    print(len(results), "configs")
