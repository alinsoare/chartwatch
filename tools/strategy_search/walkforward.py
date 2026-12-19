"""Hindsight check: each January the equity sleeve is chosen from a menu by trailing data only, then mixed with gold."""
import json, statistics as S, sys
from strategies import *
MENU=["SXR8.DE","EUNL.DE","SXRV.DE","SXRT.DE","IS3N.DE","QDVE.DE","ZPRV.DE","IUSQ.DE"]
G="4GLD.DE"
days, px = load(MENU+[G])

def pick(c, look, metric):
    sc={}
    for s in MENU:
        r=c.ret(s,look)
        if r is None: continue
        if metric=="ret": sc[s]=r
        else:
            lo=max(0,c.i-look); h=px[s][lo:c.i+1]; peak=h[0]; dd=0
            for p in h: peak=max(peak,p); dd=max(dd,1-p/peak)
            cagr=(1+r)**(252/look)-1; sc[s]=cagr/max(dd,0.05)
    return sc

def wf(look=756, top=1, gold=0.4, metric="ret", rp=False):
    def f(c, st):
        y=c.days[c.i][:4]
        if st.get("y")==y: return None
        st["y"]=y
        sc=pick(c,look,metric); best=sorted(sc,key=sc.get,reverse=True)[:top]
        st.setdefault("picks",[]).append((y,best))
        if rp:
            iv={a:1/(c.vol(a,126) or .2) for a in best+[G]}; t=sum(iv.values()); return {a:v/t for a,v in iv.items()}
        w={s:(1-gold)/len(best) for s in best}; w[G]=gold; return w
    return f

cfg={
 "WF best 3y return, 60/40 gold":wf(756,1,.4),
 "WF best 3y return, 70/30 gold":wf(756,1,.3),
 "WF top2 3y return, 60/40 gold":wf(756,2,.4),
 "WF best 1y return, 60/40 gold":wf(252,1,.4),
 "WF best 5y return, 60/40 gold":wf(1260,1,.4),
 "WF best 3y calmar, 60/40 gold":wf(756,1,.4,"calmar"),
 "WF best 3y return, risk parity w/ gold":wf(756,1,0,"ret",True),
 "WF top2 3y return, risk parity w/ gold":wf(756,2,0,"ret",True),
}
starts=[f"{y}-01-01" for y in range(2013,2024)]
picks={}
print(f"{'strategy':40}|2015 X/DD/%up |2020 X/DD/%up |median X/DD/cal | worstX")
for n,f in cfg.items():
    r={st:run(days,px,f,st,freq="month",band=0) for st in starts}
    st={}; 
    mx=S.median(v["xirr"] for v in r.values()); md=S.median(v["dd"] for v in r.values())
    a,b=r["2015-01-01"],r["2020-01-01"]
    print(f"{n:40}|{a['xirr']:5.1f} {a['dd']:4.1f} {a['pct_above']:3.0f}%|{b['xirr']:5.1f} {b['dd']:4.1f} {b['pct_above']:3.0f}%|{mx:5.1f} {md:4.1f} {mx/md:.2f} | {min(v['xirr'] for v in r.values()):5.1f}")
# show picks for one rule from 2015
st={}; f=wf(756,1,.4)
from engine import Ctx
import bisect
for y in range(2015,2027):
    i=bisect.bisect_left(days,f"{y}-01-01")-1
    print(y, sorted(pick(Ctx(days,px,i),756,"ret").items(), key=lambda t:-t[1])[0][0], end="; ")
print()
