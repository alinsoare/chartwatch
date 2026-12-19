import json, statistics as S
from strategies import *
SY=["SXR8.DE","EUNL.DE","SXRV.DE","4GLD.DE","EUNH.DE","QDVE.DE"]
days, px = load(SY)
add_synthetic(days, px, "SXRV.DE", 2, 0.02, "SXRVx2")
add_synthetic(days, px, "SXR8.DE", 2, 0.02, "SXR8x2")
G="4GLD.DE"
def every(w, months):
    def f(c, st):
        k=(int(c.days[c.i][:4])*12+int(c.days[c.i][5:7])-1)//months
        if st.get("k")==k: return None
        st["k"]=k; return dict(w)
    return f
def band(w):  # rebalance only on drift > band, checked monthly
    return rebal(w)
cfg={"BASE hold SXR8+EUNL":(hold({"SXR8.DE":.5,"EUNL.DE":.5}),"month",.05)}
for eq in (50,60,70,80,90):
    cfg[f"SXRV/gold {eq}/{100-eq} yearly"]=(every({"SXRV.DE":eq/100,G:1-eq/100},12),"month",0)
for eq in (60,70,80):
    cfg[f"SXR8/gold {eq}/{100-eq} yearly"]=(every({"SXR8.DE":eq/100,G:1-eq/100},12),"month",0)
    cfg[f"SXR8+EUNL/gold {eq}/{100-eq} yearly"]=(every({"SXR8.DE":eq/200,"EUNL.DE":eq/200,G:1-eq/100},12),"month",0)
    cfg[f"SXR8+SXRV/gold {eq}/{100-eq} yearly"]=(every({"SXR8.DE":eq/200,"SXRV.DE":eq/200,G:1-eq/100},12),"month",0)
cfg["SXRV/gold 70/30 hold (never rebal)"]=(hold({"SXRV.DE":.7,G:.3}),"month",9)
cfg["SXRV/gold 70/30 6-monthly"]=(every({"SXRV.DE":.7,G:.3},6),"month",0)
cfg["SXRV/gold 70/30 quarterly"]=(every({"SXRV.DE":.7,G:.3},3),"month",0)
cfg["SXRV/gold 70/30 band 5%"]=(band({"SXRV.DE":.7,G:.3}),"month",.05)
cfg["SXRV/gold 70/30 band 10%"]=(band({"SXRV.DE":.7,G:.3}),"month",.10)
cfg["SXRV/gold/bonds 60/25/15 yearly"]=(every({"SXRV.DE":.6,G:.25,"EUNH.DE":.15},12),"month",0)
cfg["SYN 2x SXRV/gold 40/60 yearly"]=(every({"SXRVx2":.4,G:.6},12),"month",0)
cfg["SYN 2x SXRV/gold 50/50 yearly"]=(every({"SXRVx2":.5,G:.5},12),"month",0)
cfg["SYN 2x SXRV/gold 50/50 band 10%"]=(band({"SXRVx2":.5,G:.5}),"month",.10)
cfg["SYN 2x SXR8/gold 50/50 band 10%"]=(band({"SXR8x2":.5,G:.5}),"month",.10)
starts=[f"{y}-01-01" for y in range(2011,2024)]
out={}
for n,(f,freq,bd) in cfg.items():
    out[n]={st:run(days,px,f,st,freq=freq,band=bd) for st in starts}
json.dump(out,open("robust.json","w"))
print(f"{'strategy':36}|2015 X/DD/%up |2020 X/DD/%up |med11-23 X/DD/cal | worst-start X, worstDD | 2011 X/DD")
for n,r in sorted(out.items(), key=lambda kv:-S.median(v['xirr'] for v in kv[1].values())/S.median(v['dd'] for v in kv[1].values())):
    a,b,c=r["2015-01-01"],r["2020-01-01"],r["2011-01-01"]
    mx=S.median(v["xirr"] for v in r.values()); md=S.median(v["dd"] for v in r.values())
    print(f"{n:36}|{a['xirr']:5.1f} {a['dd']:4.1f} {a['pct_above']:3.0f}%|{b['xirr']:5.1f} {b['dd']:4.1f} {b['pct_above']:3.0f}%|{mx:5.1f} {md:4.1f} {mx/md:.2f}| {min(v['xirr'] for v in r.values()):5.1f} {max(v['dd'] for v in r.values()):4.1f} | {c['xirr']:5.1f} {c['dd']:4.1f}")
