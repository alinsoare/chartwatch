import json, statistics as S, sys
from strategies import *
SY=["SXR8.DE","EUNL.DE","SXRV.DE","4GLD.DE","XAD6.DE","QDVE.DE","IS3N.DE","SXRT.DE","EUNH.DE"]
days, px = load(SY)
add_synthetic(days, px, "SXRV.DE", 2, 0.02, "SXRVx2")
G="4GLD.DE"; V="SXRV.DE"

def every(w, months=12):
    def f(c, st):
        k=(int(c.days[c.i][:4])*12+int(c.days[c.i][5:7])-1)//months
        if st.get("k")==k: return None
        st["k"]=k; return dict(w)
    return f

def adaptive(hi, lo, sig=V, n=200, months=1):
    """Risk-on weights while `sig` closes above SMA n at month end, risk-off weights otherwise."""
    def f(c, st):
        m=c.sma(sig,n); on = m is None or c.close(sig)>m
        k=(int(c.days[c.i][:4])*12+int(c.days[c.i][5:7])-1)//months
        if st.get("on")==on and st.get("k")==k: return None
        st["on"],st["k"]=on,k
        return dict(hi if on else lo)
    return f

def adaptive_mom(hi, lo, sig=V, n=252):
    def f(c, st):
        r=c.ret(sig,n); on = r is None or r>0
        y=c.days[c.i][:4]
        if st.get("on")==on and st.get("y")==y: return None
        st["on"],st["y"]=on,y
        return dict(hi if on else lo)
    return f

def riskparity(assets, n=126, months=12, cap=None):
    def f(c, st):
        k=(int(c.days[c.i][:4])*12+int(c.days[c.i][5:7])-1)//months
        if st.get("k")==k: return None
        st["k"]=k
        iv={a:1/(c.vol(a,n) or 0.2) for a in assets}
        t=sum(iv.values()); return {a:v/t for a,v in iv.items()}
    return f

def opportunistic(w, trig=0.10):
    """Rebalance yearly, and also whenever a sleeve drifts trig away from target (checked daily)."""
    def f(c, st):
        y=c.days[c.i][:4]
        if st.get("y")!=y:
            st["y"]=y; return dict(w)
        return dict(w)
    return f

cfg={
 "BASE hold SXR8+EUNL":(hold({"SXR8.DE":.5,"EUNL.DE":.5}),"month",.05),
 "REF SXRV/gold 60/40 yearly":(every({V:.6,G:.4}),"month",0),
 "REF SXRV/gold 70/30 yearly":(every({V:.7,G:.3}),"month",0),
 "adaptive SMA200 80/20 <-> 40/60":(adaptive({V:.8,G:.2},{V:.4,G:.6}),"month",0),
 "adaptive SMA200 90/10 <-> 50/50":(adaptive({V:.9,G:.1},{V:.5,G:.5}),"month",0),
 "adaptive SMA200 80/20 <-> 20/80":(adaptive({V:.8,G:.2},{V:.2,G:.8}),"month",0),
 "adaptive SMA200 70/30 <-> 30/70":(adaptive({V:.7,G:.3},{V:.3,G:.7}),"month",0),
 "adaptive SMA200 100/0 <-> 50/50":(adaptive({V:1},{V:.5,G:.5}),"month",0),
 "adaptive SMA200 yearly-rebal 80/20<->40/60":(adaptive({V:.8,G:.2},{V:.4,G:.6},months=12),"month",0),
 "adaptive 12m-mom 80/20 <-> 40/60":(adaptive_mom({V:.8,G:.2},{V:.4,G:.6}),"month",0),
 "adaptive SMA200 daily+buf? 80/20<->40/60":(adaptive({V:.8,G:.2},{V:.4,G:.6},months=12),"day",0),
 "riskparity SXRV/gold 6m-vol yearly":(riskparity([V,G]),"month",0),
 "riskparity SXRV/gold/SXR8 yearly":(riskparity([V,G,"SXR8.DE"]),"month",0),
 "SXRV/gold 70/30 + 10% drift band daily":(opportunistic({V:.7,G:.3}),"day",.10),
 "SXRV/gold 60/40 + 8% drift band daily":(opportunistic({V:.6,G:.4}),"day",.08),
 "SXRV/gold/silver 60/30/10 yearly":(every({V:.6,G:.3,"XAD6.DE":.1}),"month",0),
 "SXRV/gold/EM 55/35/10 yearly":(every({V:.55,G:.35,"IS3N.DE":.1}),"month",0),
 "SXRV/gold/EuroStoxx 55/35/10 yearly":(every({V:.55,G:.35,"SXRT.DE":.1}),"month",0),
 "QDVE/gold 60/40 yearly":(every({"QDVE.DE":.6,G:.4}),"month",0),
 "SXRV/QDVE/gold 35/30/35 yearly":(every({V:.35,"QDVE.DE":.3,G:.35}),"month",0),
 "SYN 2x SXRV/gold 40/60 yearly":(every({"SXRVx2":.4,G:.6}),"month",0),
 "SYN adaptive 2x SXRV 50/50 <-> 0/100 gold":(adaptive({"SXRVx2":.5,G:.5},{V:.2,G:.8},sig=V),"month",0),
 "SYN SXRV/2xSXRV/gold 30/20/50 yearly":(every({V:.3,"SXRVx2":.2,G:.5}),"month",0),
}
starts=[f"{y}-01-01" for y in range(2011,2024)]
out={}
for n,(f,freq,bd) in cfg.items():
    out[n]={}
    for st in starts:
        try: out[n][st]=run(days,px,f,st,freq=freq,band=bd)
        except TypeError: pass  # an asset has no price yet at this start
json.dump(out,open(sys.argv[1] if len(sys.argv)>1 else "improve.json","w"))
print(f"{'strategy':44}|2015 X/DD/%up |2020 X/DD/%up |median starts X/DD/cal| worstX worstDD")
for n,r in sorted(out.items(), key=lambda kv:-S.median(v['xirr'] for v in kv[1].values())/S.median(v['dd'] for v in kv[1].values())):
    a=r.get("2015-01-01") or r["2017-01-01"]; ns=len(r); b=r["2020-01-01"]
    mx=S.median(v["xirr"] for v in r.values()); md=S.median(v["dd"] for v in r.values())
    print(f"{n:44}|{a['xirr']:5.1f} {a['dd']:4.1f} {a['pct_above']:3.0f}%|{b['xirr']:5.1f} {b['dd']:4.1f} {b['pct_above']:3.0f}%|{mx:5.1f} {md:4.1f} {mx/md:.2f} n{ns:2d}| {min(v['xirr'] for v in r.values()):5.1f} {max(v['dd'] for v in r.values()):4.1f}")
