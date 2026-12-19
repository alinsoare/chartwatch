import json, statistics, sys
from strategies import *
SY=["SXR8.DE","EUNL.DE","SXRV.DE","4GLD.DE","EUNH.DE","SXRT.DE","IS3N.DE","QDVE.DE","ZPRV.DE"]
days, px = load(SY)
add_synthetic(days, px, "SXR8.DE", 2, 0.02, "SXR8x2")
add_synthetic(days, px, "SXRV.DE", 2, 0.02, "SXRVx2")
B={"SXR8.DE":.5,"EUNL.DE":.5}
G="4GLD.DE"
cfg = {
 "BASE hold SXR8+EUNL": (hold(B),"month"),
 "hold SXR8": (hold({"SXR8.DE":1}),"month"),
 "hold SXRV (Nasdaq100)": (hold({"SXRV.DE":1}),"month"),
 "hold SXR8+SXRV": (hold({"SXR8.DE":.5,"SXRV.DE":.5}),"month"),
 "yearly-rebal SXR8+EUNL": (yearly(B),"month"),
 "yearly SXR8/EUNL/gold 40/40/20": (yearly({"SXR8.DE":.4,"EUNL.DE":.4,G:.2}),"month"),
 "yearly SXR8/gold 75/25": (yearly({"SXR8.DE":.75,G:.25}),"month"),
 "yearly SXRV/gold 70/30": (yearly({"SXRV.DE":.7,G:.3}),"month"),
 "yearly SXR8/SXRV/gold 40/30/30": (yearly({"SXR8.DE":.4,"SXRV.DE":.3,G:.3}),"month"),
 "yearly SXR8/SXRV/gold 35/35/30": (yearly({"SXR8.DE":.35,"SXRV.DE":.35,G:.3}),"month"),
 "yearly SXR8/bonds 60/40": (yearly({"SXR8.DE":.6,"EUNH.DE":.4}),"month"),
 "yearly SXR8/SXRV/gold/bonds 30/30/20/20": (yearly({"SXR8.DE":.3,"SXRV.DE":.3,G:.2,"EUNH.DE":.2}),"month"),
 "trend200 m BASE->cash": (trend(B,200),"month"),
 "trend200 m BASE->gold": (trend(B,200,G),"month"),
 "trend200 d+3% BASE->cash": (trend(B,200,None,.03),"day"),
 "trend200 m SXR8->cash": (trend({"SXR8.DE":1},200),"month"),
 "trend200 m SXRV->cash": (trend({"SXRV.DE":1},200),"month"),
 "trend200 m SXRV->gold": (trend({"SXRV.DE":1},200,G),"month"),
 "trend200 m SXR8+SXRV->gold": (trend({"SXR8.DE":.5,"SXRV.DE":.5},200,G),"month"),
 "trend200 m SXR8/SXRV/gold 35/35/30": (trend({"SXR8.DE":.35,"SXRV.DE":.35,G:.3},200),"month"),
 "trend100 m BASE->cash": (trend(B,100),"month"),
 "dualmom12 EQ->gold": (dual_mom(EQ,(252,),1,G),"month"),
 "dualmom12 EQ->cash": (dual_mom(EQ,(252,),1,None),"month"),
 "dualmom 3/6/12 EQ top2->gold": (dual_mom(EQ,(63,126,252),2,G),"month"),
 "dualmom 3/6/12 EQ+gold top2->cash": (dual_mom(EQ+[G],(63,126,252),2,None),"month"),
 "dualmom 3/6/12 EQ+gold top3->cash": (dual_mom(EQ+[G],(63,126,252),3,None),"month"),
 "dualmom 6/12 SXR8/SXRV/gold top1": (dual_mom(["SXR8.DE","SXRV.DE",G],(126,252),1,None),"month"),
 "dualmom 6/12 SXR8/SXRV/gold top2": (dual_mom(["SXR8.DE","SXRV.DE",G],(126,252),2,None),"month"),
 "momtrend 3/6/12 EQ+gold top2": (mom_trend(EQ+[G],(63,126,252),2,200),"month"),
 "momtrend 3/6/12 EQ+gold top3": (mom_trend(EQ+[G],(63,126,252),3,200),"month"),
 "voltarget15 BASE": (voltarget(B,.15),"month"),
 "voltarget12 BASE": (voltarget(B,.12),"month"),
 "voltarget18 SXR8+SXRV": (voltarget({"SXR8.DE":.5,"SXRV.DE":.5},.18),"month"),
 "trend200+vt15 BASE": (combo_trend_vol(B,200,.15),"month"),
 "dip-reserve 20%@-15% BASE": (dip_reserve(B,.2,.15),"day"),
 "dip-reserve 30%@-10% BASE": (dip_reserve(B,.3,.10),"day"),
 "SYN 2x SXR8 hold": (hold({"SXR8x2":1}),"month"),
 "SYN 2x SXR8 trend200 m": (trend({"SXR8x2":1},200),"month"),
 "SYN 2x SXR8 trend200 on SXR8": (None,"month"),
 "SYN 2x SXR8 50 + gold 50 yearly": (yearly({"SXR8x2":.5,G:.5}),"month"),
 "SYN 2x SXRV/gold 50/50 yearly": (yearly({"SXRVx2":.5,G:.5}),"month"),
 "SYN 2x SXR8/gold 60/40 yearly": (yearly({"SXR8x2":.6,G:.4}),"month"),
}
# trend on underlying, hold 2x
def lev_on_base(c, st):
    m=c.sma("SXR8.DE",200); return {"SXR8x2":1} if m is None or c.close("SXR8.DE")>m else {}
cfg["SYN 2x SXR8 trend200 on SXR8"]=(lev_on_base,"month")
starts=[f"{y}-01-01" for y in range(2015,2024)]
out={}
for name,(f,freq) in cfg.items():
    r={}
    for st in starts:
        # fresh closure state per run
        r[st]=run(days,px,f,st,freq=freq)
    out[name]=r
json.dump(out,open(sys.argv[1] if len(sys.argv)>1 else "grid.json","w"))
print("done",len(out))
