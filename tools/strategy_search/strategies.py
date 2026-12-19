from engine import *

EQ = ["SXR8.DE", "EUNL.DE", "SXRV.DE", "SXRT.DE", "IS3N.DE"]


def hold(w):
    def f(c, st):
        if st.get("done"):
            return None
        st["done"] = True
        return dict(w)
    return f


def rebal(w):
    def f(c, st):
        return dict(w)
    return f


def yearly(w):
    def f(c, st):
        y = c.days[c.i][:4]
        if st.get("y") == y:
            return None
        st["y"] = y
        return dict(w)
    return f


def trend(w, n=200, off=None, buffer=0.0):
    """Each sleeve held while its close is above SMA n (with a hysteresis buffer), else moved to `off`."""
    def f(c, st):
        out = {}
        for s, x in w.items():
            m = c.sma(s, n)
            on = st.get(s, True)
            if m is not None:
                p = c.close(s)
                if on and p < m * (1 - buffer):
                    on = False
                elif not on and p > m * (1 + buffer):
                    on = True
            st[s] = on
            k = s if on else off
            if k:
                out[k] = out.get(k, 0) + x
        return out
    return f


def dual_mom(universe, lookbacks=(252,), top=1, safe=None, absolute=True):
    """Pick the top assets by average return over lookbacks; if the pick's return is below 0, go to `safe`."""
    def f(c, st):
        sc = {}
        for s in universe:
            rs = [c.ret(s, n) for n in lookbacks]
            if None in rs:
                continue
            sc[s] = sum(rs) / len(rs)
        if not sc:
            return {}
        best = sorted(sc, key=sc.get, reverse=True)[:top]
        out = {}
        for s in best:
            k = s if (not absolute or sc[s] > 0) else safe
            if k:
                out[k] = out.get(k, 0) + 1 / top
        return out
    return f


def voltarget(w, target=0.15, n=60, cap=1.0):
    def f(c, st):
        out = {}
        for s, x in w.items():
            v = c.vol(s, n)
            scale = 1.0 if v is None else min(cap, target / v)
            out[s] = x * scale
        return out
    return f


def combo_trend_vol(w, n=200, target=0.15, off=None):
    t, v = trend(w, n, off), voltarget(w, target)
    def f(c, st):
        a = t(c, st.setdefault("t", {}))
        b = v(c, st.setdefault("v", {}))
        return {s: (b.get(s, x) if s in w else x) for s, x in a.items()}
    return f


def dip_reserve(w, reserve=0.2, trigger=0.15, ref="SXR8.DE"):
    """Invest 1-reserve at start; deploy the reserve once the reference is `trigger` below its 1-year high;
    rebuild the reserve after a new all-time 1-year high."""
    def f(c, st):
        mode = st.get("m", "wait")
        d = c.dd(ref)
        if mode == "wait" and d <= -trigger:
            mode = "in"
        elif mode == "in" and d >= -0.001:
            mode = "wait"
        changed = st.get("m") != mode
        st["m"] = mode
        if not changed and "init" in st:
            return None
        st["init"] = 1
        k = 1.0 if mode == "in" else 1 - reserve
        return {s: x * k for s, x in w.items()}
    return f


def mom_trend(universe, lookbacks=(63, 126, 252), top=2, n=200, safe=None):
    """Top-N by blended momentum, each pick kept only while above its SMA n."""
    def f(c, st):
        sc = {}
        for s in universe:
            rs = [c.ret(s, k) for k in lookbacks]
            if None in rs or c.sma(s, n) is None:
                continue
            sc[s] = sum(rs) / len(rs)
        best = sorted(sc, key=sc.get, reverse=True)[:top]
        out = {}
        for s in best:
            k = s if c.close(s) > c.sma(s, n) and sc[s] > 0 else safe
            if k:
                out[k] = out.get(k, 0) + 1 / top
        return out
    return f
