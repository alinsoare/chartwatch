"""Yearly rebalance that waits until the asset to be bought stops falling.

At the January month-end check the target weights are set (fixed, or inverse 126-day volatility for risk
parity). The asset below its target is the one to buy. If the stop-falling test already holds for it, the
rebalance trades at the next close as before; otherwise it waits for the test, for at most TIMEOUT trading
days, then trades anyway. Mode A keeps both positions untouched while waiting; mode B sells the overweight
asset at once and holds that cash at 0% until the buy."""
import json, sys, statistics as S
from concurrent.futures import ProcessPoolExecutor
from engine import load, run, month_end

G = "4GLD.DE"
TIMEOUT = 126
SIG = DAYS = PX = None


def _init(sig_path):
    global SIG, DAYS, PX
    SIG = {s: {r["d"]: r for r in rows} for s, rows in json.load(open(sig_path)).items()}
    DAYS, PX = load(["SXR8.DE", "EUNL.DE", "SXRV.DE", "QDVE.DE", G])


def stopped(rule, c, s):
    """True when `s` is not falling under `rule` at the close of day c.i."""
    i = c.i
    r = SIG[s].get(c.days[i])
    if rule == "sma20":
        m = c.sma(s, 20)
        return m is None or c.close(s) > m
    if rule == "nolow10":
        win = PX[s][i - 19: i + 1]
        return len(win) == 20 and (19 - win.index(min(win))) >= 10
    if rule.startswith("bounce"):
        x = float(rule[6:]) / 100
        win = PX[s][i - 19: i + 1]
        return c.close(s) >= min(win) * (1 + x)
    if r is None:
        return False
    if rule == "score2":
        return r["sc"] >= 2
    if rule == "macd":
        return r["sc"] >= 2 and r["mt"]
    if rule == "candle":
        return r["bull"]
    raise ValueError(rule)


class WaitRebalance:
    def __init__(self, eq, mix, rule, mode):
        self.eq, self.mix, self.rule, self.mode = eq, mix, rule, mode
        self.waits, self.timeouts, self.delayed = [], 0, 0

    def target(self, c):
        gw = self.mix
        if gw == "rp":
            a, b = 1 / (c.vol(self.eq, 126) or 0.2), 1 / (c.vol(G, 126) or 0.2)
            gw = b / (a + b)
        return {self.eq: 1 - gw, G: gw}

    def __call__(self, c, st):
        i = c.i
        if "init" not in st:
            st["init"] = True
            return self.target(c)
        p = st.get("pending")
        if p:
            if stopped(self.rule, c, p["buy"]) or i - p["start"] >= TIMEOUT:
                if i - p["start"] >= TIMEOUT and not stopped(self.rule, c, p["buy"]):
                    self.timeouts += 1
                self.waits.append(i - p["start"])
                st["pending"] = None
                return p["tw"]
            return None
        if not (month_end(c.days, i) and c.days[i][5:7] == "01"):
            return None
        tw = self.target(c)
        cur = st["_w"]
        short = {s: tw[s] - cur.get(s, 0) for s in tw}
        buy = max(short, key=short.get)
        if short[buy] < 0.002 or self.rule == "none" or stopped(self.rule, c, buy):
            return tw
        self.delayed += 1
        st["pending"] = {"tw": tw, "buy": buy, "start": i}
        if self.mode == "B":
            sell = min(short, key=short.get)
            return {sell: tw[sell], buy: cur.get(buy, 0)}
        return None


MIXES = [("SXRV.DE", 0.4, "SXRV/gold 60/40"), ("SXRV.DE", 0.3, "SXRV/gold 70/30"), ("SXRV.DE", "rp", "SXRV/gold risk parity"),
         ("QDVE.DE", 0.4, "QDVE/gold 60/40"), ("SXR8.DE", 0.4, "SXR8/gold 60/40")]
RULES = ["sma20", "nolow10", "bounce3", "bounce5", "score2", "macd", "candle"]


def job(a):
    eq, mix, label, rule, mode = a
    starts = [f"{y}-01-01" for y in range(2011 if eq != "QDVE.DE" else 2017, 2024)]
    res, waits, timeouts, delayed = {}, [], 0, 0
    for st in starts:
        f = WaitRebalance(eq, mix, rule, mode)
        res[st] = run(DAYS, PX, f, st, freq="day", band=0)
        waits += f.waits
        timeouts += f.timeouts
        delayed += f.delayed
    return {"mix": label, "rule": rule, "mode": mode, "runs": res, "waits": waits, "timeouts": timeouts, "delayed": delayed}


if __name__ == "__main__":
    jobs = [(eq, mix, label, "none", "-") for eq, mix, label in MIXES]
    jobs += [(eq, mix, label, r, m) for eq, mix, label in MIXES for r in RULES for m in ("A", "B")]
    with ProcessPoolExecutor(initializer=_init, initargs=(sys.argv[1],)) as pool:
        out = list(pool.map(job, jobs))
    json.dump(out, open(sys.argv[2], "w"))
    print(len(out), "configs")
