#!/usr/bin/env node
// High-Low Bands buy/exit rules against the MA slope setup (docs/adr/0013), on the D1 grid of docs/adr/0011.
// Closes, XEON and the lists come from docs/backtests/ma-slope-portfolio.html so the baseline matches that page;
// open/high/low come from a Yahoo D1 file written by tools/fetch_d1_ohlc.py.
// Usage: node tools/high_low_bands_backtest.mjs <ohlc.json> [--check | --atr | --mavol]
import fs from "node:fs";

const PAGE = new URL("../docs/backtests/ma-slope-portfolio.html", import.meta.url);
const [ohlcPath, ...flags] = process.argv.slice(2);
if (!ohlcPath) { console.error("usage: high_low_bands_backtest.mjs <ohlc.json> [--check]"); process.exit(2); }

const lines = fs.readFileSync(PAGE, "utf8").split("\n");
const json = l => JSON.parse(l.slice(l.indexOf("{"), l.lastIndexOf("}") + 1));
const H1 = json(lines.find(l => l.startsWith("const DATA = ")));
const D1 = json(lines.find(l => l.startsWith("const DATA_D1 = ")));
const constList = name => JSON.parse(lines.find(l => l.startsWith(`const ${name} = [`)).match(/(\[.*\])/)[1]);
const MC = constList("MC"), EXTRA = constList("EXTRA"), OWN_EXTRA = constList("OWN_EXTRA"), HALF = constList("HALF");
const SOLID = JSON.parse(lines.find(l => l.trim().startsWith("MIX: [")).match(/(\[.*\])/)[1]);
const CORE = Object.keys(H1.bars).filter(s => !MC.includes(s) && !EXTRA.includes(s) && !OWN_EXTRA.includes(s));
const LISTS = { "Solid 20": SOLID, "Half 32": HALF, "All 89": CORE };

// Page D1 bars are stamped at 12:00 UTC on their trading day, so the UTC date is the day.
const E0 = Date.UTC(2024, 0, 1);
const Y = JSON.parse(fs.readFileSync(ohlcPath, "utf8"));
const INST = {};
for (const [s, [dm, dc]] of Object.entries(D1.bars)) {
  const N = dm.length, D = new Array(N), C = new Float64Array(N), O = new Float64Array(N), Hh = new Float64Array(N), L = new Float64Array(N);
  const y = Y[s], yi = y ? new Map(y.d.map((d, i) => [d, i])) : new Map();
  for (let i = 0, m = 0, c = 0; i < N; i++) {
    m += dm[i]; c += dc[i]; D[i] = new Date(E0 + m * 6e4).toISOString().slice(0, 10); C[i] = c / 1e4;
    // Yahoo's OHLC is rescaled to the page close of the same day, which absorbs splits and quote-unit changes Yahoo left unadjusted.
    const j = yi.get(D[i]);
    if (j === undefined || !(y.c[j] > 0)) { O[i] = Hh[i] = L[i] = C[i]; continue; }
    const k = C[i] / y.c[j];
    O[i] = y.o[j] * k; Hh[i] = Math.max(y.h[j] * k, C[i]); L[i] = Math.min(y.l[j] * k, C[i]);
  }
  INST[s] = { D, C, O, H: Hh, L };
}
const XD = D1.xeon.map(x => x[0]), XP = D1.xeon.map(x => x[1]);
const xp = day => { if (day < XD[0]) return XP[0]; let lo = 0, hi = XD.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; XD[m] <= day ? lo = m : hi = m - 1; } return XP[lo]; };

const sma = (x, n) => { const out = new Float64Array(x.length).fill(NaN); let s = 0; for (let i = 0; i < x.length; i++) { s += x[i]; if (i >= n) s -= x[i - n]; if (i >= n - 1) out[i] = s / n; } return out; };
const smaOf = (x, n) => { const out = new Float64Array(x.length).fill(NaN); let s = 0, k = 0; for (let i = 0; i < x.length; i++) { if (Number.isNaN(x[i])) continue; s += x[i]; k++; if (k > n) s -= x[i - n]; if (k >= n) out[i] = s / n; } return out; };
// Triangular MA as ChartIQ builds it: an SMA of ceil(n/2) smoothed by an SMA of floor(n/2)+1, spanning n bars.
const tma = (x, n) => smaOf(sma(x, Math.ceil(n / 2)), Math.floor(n / 2) + 1);

const firstMonday = (y, mo) => { const d = new Date(Date.UTC(y, mo, 1)); d.setUTCDate(1 + (8 - d.getUTCDay()) % 7); return d.toISOString().slice(0, 10); };
const nextTopup = day => { const y = +day.slice(0, 4), mo = +day.slice(5, 7) - 1, f = firstMonday(y, mo); return f >= day ? f : firstMonday(mo === 11 ? y + 1 : y, (mo + 1) % 12); };

// MA slope 70/1500 with the 3/2 rule (docs/adr/0007): buy on the rising edge of both SMAs up 3 bars with fast > slow; sell profitable lots when the fast SMA has fallen 2 bars.
// "ma-vol:A" sets each instrument's fast length monthly to 70 × (ATR_REF / ATR%)^A, clamped to 35–140, from the trailing 250-bar mean true range as % of close.
const trPct = s => { const { H, L, C } = INST[s]; return Array.from(C, (c, i) => 100 * (i ? Math.max(H[i], C[i - 1]) - Math.min(L[i], C[i - 1]) : H[i] - L[i]) / c); };
const ATR_REF = (() => {
  // Median over the solid mix of each instrument's mean true range up to 2021, so the reference uses no test-period data.
  const v = SOLID.filter(s => INST[s]).map(s => { const t = trPct(s), D = INST[s].D, xs = t.filter((_, i) => D[i] >= "2010-01-01" && D[i] <= "2021-12-31"); return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN; }).filter(Number.isFinite).sort((a, b) => a - b);
  return v[v.length >> 1];
})();
const MA = new Map();
function maSlope(s, alpha = null) {
  const key = s + "|" + alpha; if (MA.has(key)) return MA.get(key);
  const { C, D } = INST[s], N = C.length, cs = [0];
  for (const v of C) cs.push(cs[cs.length - 1] + v);
  const sm = (n, i) => i + 1 - n < 0 ? NaN : (cs[i + 1] - cs[i + 1 - n]) / n;
  const run = (n, i, k, d) => { for (let j = 0; j < k; j++) if (!(d * (sm(n, i - j) - sm(n, i - j - 1)) > 0)) return false; return true; };
  const len = new Int16Array(N).fill(70);
  if (alpha !== null) {
    const t = trPct(s), ct = [0]; for (const v of t) ct.push(ct[ct.length - 1] + v);
    let n = 70;
    for (let i = 0; i < N; i++) {
      if (i === 0 || D[i].slice(0, 7) !== D[i - 1].slice(0, 7)) { const w = Math.min(250, i + 1), atr = (ct[i + 1] - ct[i + 1 - w]) / w; n = Math.max(35, Math.min(140, Math.round(70 * Math.pow(ATR_REF / atr, alpha)))); }
      len[i] = n;
    }
  }
  // Both the edge and the fall test use the current bar's length for every comparison, so a monthly length change cannot fake a rise or a fall.
  const both = (n, i) => run(1500, i, 3, 1) && run(n, i, 3, 1) && sm(n, i) > sm(1500, i);
  const edge = new Uint8Array(N), fall = new Uint8Array(N);
  for (let i = 1502; i < N; i++) { const n = len[i]; edge[i] = both(n, i) && !both(n, i - 1); fall[i] = run(n, i, 2, -1); }
  const out = { warm: 1502, edge, fall, len };
  MA.set(key, out);
  return out;
}

// Strategy ids: "hlb" (fixed 5% shift, +20% take-profit), "-notp" drops the take-profit, "-atr:K" sets the shift per bar to K × ATR(20) as % of close.
const parse = id => ({ tp: !id.includes("-notp"), k: id.includes("-atr:") ? +id.split("-atr:")[1] : null });
const BANDS = new Map();
function hlBands(s, k = null, period = 10, shift = 5) {
  const key = s + "|" + k; if (BANDS.has(key)) return BANDS.get(key);
  const { O, H, L, C } = INST[s], N = C.length;
  let pct = new Float64Array(N).fill(shift);
  if (k !== null) {
    const tr = Array.from(C, (c, i) => i ? Math.max(H[i], C[i - 1]) - Math.min(L[i], C[i - 1]) : H[i] - L[i]), atr = sma(tr, 20);
    pct = atr.map((a, i) => k * 100 * a / C[i]);
  }
  const tH = tma(H, period), mid = tma(C, period), tL = tma(L, period), m70 = sma(C, 70);
  const up = tH.map((v, i) => v * (1 + pct[i] / 100)), lo = tL.map((v, i) => v * (1 - pct[i] / 100));
  const sig = new Uint8Array(N);
  for (let i = 71; i < N; i++) sig[i] = C[i] > O[i] && L[i] < lo[i] && m70[i] > m70[i - 1];
  const out = { warm: 71, sig, up, mid, pct };
  BANDS.set(key, out);
  return out;
}

function run(strategy, syms, { start, end = "9999", cap, topup }) {
  syms = syms.filter(s => INST[s]);
  const isMa = strategy.startsWith("ma"), P = isMa ? null : parse(strategy), S = Object.fromEntries(syms.map(s => [s, P ? hlBands(s, P.k) : maSlope(s, strategy.startsWith("ma-vol:") ? +strategy.slice(7) : null)]));
  const first = syms.map(s => INST[s].D[S[s].warm]).filter(Boolean).sort()[0];
  if (first && start < first) start = first;
  const ev = [];
  syms.forEach((s, k) => { const { D } = INST[s]; for (let i = S[s].warm; i < D.length && D[i] <= end; i++) ev.push([D[i], k, s, i]); });
  ev.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1]);
  let started = false, xu = 0, X = 0, nextTop = null, dep = 0, taken = 0, skipped = 0, sells = 0, tpSells = 0, held = 0;
  const flows = [], days = [], last = {}, bhU = {}, bhCash = {}, lots = [], pend = {};
  syms.forEach(s => bhCash[s] = cap / syms.length);
  const eqNow = () => xu * X + lots.reduce((a, t) => a + t.u * last[t.s], 0);
  const buy = (s, i, price) => {
    const rk = lots.filter(t => t.s === s).length, lot = 0.025 * eqNow() * [1, 1.625, 2.625][Math.min(rk, 2)];
    if (started && xu * X >= lot - 1e-9) { xu -= lot / X; lots.push({ s, e: i, px: price, u: lot / price, arm: 0 }); taken++; } else if (started) skipped++;
  };
  const sell = (t, price, i) => { xu += t.u * price / X; sells++; held += i - t.e; if (price >= t.px * 1.2 - 1e-9) tpSells++; };
  for (let j = 0; j < ev.length; j++) {
    const [day, , s, i] = ev[j], I = INST[s], st = S[s];
    if (!started && day >= start) { started = true; X = xp(day); xu = cap / X; nextTop = nextTopup(day); flows.push([day, -cap]); }
    if (started) {
      X = xp(day);
      if (topup > 0 && day >= nextTop) {
        xu += topup / X; dep += topup; flows.push([day, -topup]); nextTop = nextTopup(day.slice(0, 8) + "28");
        for (const b of syms) if (b in bhU) bhU[b] += topup / syms.length / last[b]; else bhCash[b] += topup / syms.length;
      }
      if (!(s in bhU)) { bhU[s] = bhCash[s] / I.C[i]; delete bhCash[s]; }
    }
    if (isMa) {
      last[s] = I.C[i];
      if (st.fall[i]) for (let k = lots.length - 1; k >= 0; k--) { const t = lots[k]; if (t.s === s && I.C[i] > t.px) { sell(t, I.C[i], i); lots.splice(k, 1); } }
      if (st.edge[i]) buy(s, i, I.C[i]);
    } else {
      if (pend[s]) { pend[s] = false; last[s] = I.O[i]; buy(s, i, I.O[i]); }
      for (let k = lots.length - 1; k >= 0; k--) {
        const t = lots[k]; if (t.s !== s || t.e === i) continue;
        const tp = P.tp ? t.px * 1.2 : Infinity, mid = st.mid[i];
        let px = null;
        // A gap through either level fills at the open; when both levels trade inside one bar, the one nearer the open is taken as hit first.
        if (I.O[i] >= tp) px = I.O[i];
        else if (t.arm === 2 && I.O[i] <= mid) px = I.O[i];
        else {
          const hitTp = I.H[i] >= tp, hitMid = t.arm === 2 && I.L[i] <= mid;
          if (hitTp && hitMid) px = tp - I.O[i] <= I.O[i] - mid ? tp : mid; else if (hitTp) px = tp; else if (hitMid) px = mid;
        }
        if (px !== null && px > t.px) { sell(t, px, i); lots.splice(k, 1); continue; }
        if (px !== null) t.arm = 0;
        if (t.arm === 0 && I.C[i] > st.up[i]) t.arm = 1; else if (t.arm === 1 && I.C[i] < st.up[i]) t.arm = 2;
      }
      // The entry bar's close counts towards arming: the lot was bought at that bar's open.
      for (const t of lots) if (t.s === s && t.e === i) { if (I.C[i] > st.up[i]) t.arm = 1; }
      last[s] = I.C[i];
      if (st.sig[i]) pend[s] = true;
    }
    if (started && (j === ev.length - 1 || ev[j + 1][0] !== day)) {
      let bh = 0; for (const [b, u] of Object.entries(bhU)) bh += u * last[b]; for (const v of Object.values(bhCash)) bh += v;
      days.push({ day, eq: eqNow(), bh, dep, open: lots.length, inv: lots.reduce((a, t) => a + t.u * last[t.s], 0) }); dep = 0;
    }
  }
  if (!days.length) return null;
  const endRow = days[days.length - 1];
  const maxDD = key => { let paid = cap, peak = -Infinity, fall = 0, m = 0; for (const d of days) { paid += d.dep; const p = d[key] - paid; peak = Math.max(peak, p); if (peak - p > fall && paid > 0) { fall = peak - p; m = fall / paid; } } return m; };
  return {
    irr: xirr(flows.concat([[endRow.day, endRow.eq]])), bhIrr: xirr(flows.concat([[endRow.day, endRow.bh]])),
    dd: 100 * maxDD("eq"), bhDd: 100 * maxDD("bh"), taken, skipped, sells, tpShare: sells ? 100 * tpSells / sells : 0, hold: sells ? held / sells : 0, open: endRow.open,
    inv: 100 * days.reduce((a, d) => a + (d.eq > 0 ? d.inv / d.eq : 0), 0) / days.length, start: days[0].day, end: endRow.day,
  };
}

function xirr(flows) {
  const t0 = new Date(flows[0][0]), cf = flows.map(([d, v]) => [(new Date(d) - t0) / (365 * 864e5), v]);
  if (cf[cf.length - 1][0] <= 0) return NaN;
  const npv = r => cf.reduce((a, [t, v]) => a + v / Math.pow(1 + r, t), 0);
  let lo = -0.99, hi = 10; for (let k = 0; k < 200; k++) { const m = (lo + hi) / 2; npv(m) > 0 ? lo = m : hi = m; }
  return 100 * (lo + hi) / 2;
}

const ACCOUNTS = [{ cap: 500, topup: 500 }, { cap: 20000, topup: 500 }];
const BEAR = [["Oct 2007 – Mar 2009", "2007-10-01", "2009-03-31"], ["2008", "2008-01-01", "2008-12-31"], ["2011", "2011-01-01", "2011-12-31"], ["Aug 2015 – Feb 2016", "2015-08-01", "2016-02-29"], ["2018", "2018-01-01", "2018-12-31"], ["2020", "2020-01-01", "2020-12-31"], ["2022", "2022-01-01", "2022-12-31"]];
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
const f1 = v => (v < 0 ? "−" : "") + Math.abs(v).toFixed(1), sg = v => (v >= 0 ? "+" : "−") + Math.abs(v).toFixed(1);
function grid(strategy, syms, years) {
  const R = years.flatMap(y => ACCOUNTS.map(a => run(strategy, syms, { start: `${y}-01-01`, ...a }))).filter(Boolean);
  return { R, irr: avg(R.map(r => r.irr)), gap: avg(R.map(r => r.irr - r.bhIrr)), beats: R.filter(r => r.irr > r.bhIrr).length, n: R.length, dd: avg(R.map(r => r.dd)), worst: Math.max(...R.map(r => r.dd)), taken: avg(R.map(r => r.taken)), sells: avg(R.map(r => r.sells)), tpShare: avg(R.map(r => r.tpShare)), hold: avg(R.map(r => r.hold)), open: avg(R.map(r => r.open)), inv: avg(R.map(r => r.inv)), bhIrr: avg(R.map(r => r.bhIrr)), bhDd: avg(R.map(r => r.bhDd)) };
}
const cell = g => `${f1(g.irr)} · ${sg(g.gap)} · ${g.beats}/${g.n} · ${g.dd.toFixed(1)}% / ${Math.round(g.worst)}%`;

if (flags.includes("--mavol")) {
  const AS = [-1, -0.5, 0, 0.5, 1];
  console.log(`ATR_REF (solid mix median mean true range, 2010–2021) = ${ATR_REF.toFixed(2)}%`);
  const sum = R => ({ irr: avg(R.map(r => r.irr)), gap: avg(R.map(r => r.irr - r.bhIrr)), beats: R.filter(r => r.irr > r.bhIrr).length, n: R.length, dd: avg(R.map(r => r.dd)), worst: Math.max(...R.map(r => r.dd)) });
  console.log("Train: starts 2017–2019 to 2021-12-31. Test: starts 2022–2025 to 2026-12-18. Cells XIRR · gap · beats · drawdown / worst");
  for (const a of AS) {
    const id = `ma-vol:${a}`;
    const tr = Object.values(LISTS).map(sy => sum([2017, 2018, 2019].flatMap(y => ACCOUNTS.map(ac => run(id, sy, { start: `${y}-01-01`, end: "2021-12-31", ...ac }))).filter(Boolean)));
    const te = Object.values(LISTS).map(sy => grid(id, sy, [2022, 2023, 2024, 2025]));
    console.log(`| α=${a} | train ${sg(avg(tr.map(g => g.gap)))} | test ${sg(avg(te.map(g => g.gap)))} · ${te.reduce((x, g) => x + g.beats, 0)}/24 | ${te.map(cell).join(" | ")} |`);
    console.log(`    train per list: ${tr.map(cell).join(" | ")}`);
  }
  console.log("\nFull grid (2017/2020/2022/2025):");
  for (const a of AS) { const gs = Object.values(LISTS).map(sy => grid(`ma-vol:${a}`, sy, [2017, 2020, 2022, 2025])); console.log(`| α=${a} | ${gs.map(cell).join(" | ")} | ${sg(avg(gs.map(g => g.gap)))} · ${gs.reduce((x, g) => x + g.beats, 0)}/24 |`); }
  console.log("\nSolid mix 18 runs:");
  for (const a of AS) { const g = grid(`ma-vol:${a}`, SOLID, [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025]); console.log(`| α=${a} | ${cell(g)} |`); }
  console.log("\nBear windows:");
  for (const a of AS) {
    const cs = Object.entries(LISTS).map(([ln, sy]) => { const W = BEAR.map(([, x, y]) => ACCOUNTS.map(ac => run(`ma-vol:${a}`, sy, { start: x, end: y, ...ac })).filter(r => r && r.end > r.start)); const ok = W.flat(); return { irr: avg(ok.map(r => r.irr)), gap: avg(ok.map(r => r.irr - r.bhIrr)), dd: avg(ok.map(r => r.dd)), y8: ln === "Solid 20" ? avg(W[1].map(r => r.irr)) : null }; });
    console.log(`| α=${a} | ${cs.map(c => `${f1(c.irr)} (${sg(c.gap)}) / ${c.dd.toFixed(1)}%`).join(" | ")} | 2008: ${f1(cs[0].y8)} |`);
  }
  const lenAt = (s, a) => { const m = maSlope(s, a), D = INST[s].D; const i = D.length - 1; return m.len[i]; };
  console.log("\nFast length on the last bar, α=1 / α=−1: " + ["SXR8.DE", "VWCE.DE", "EXH9.DE", "MSF.DE", "ASML.AS", "AMD.DE", "NVD.DE", "S0LR.DE", "9MD.F"].filter(s => INST[s]).map(s => `${s} ${lenAt(s, 1)}/${lenAt(s, -1)}`).join(", "));
  process.exit(0);
}
if (flags.includes("--atr")) {
  // k is chosen on runs that end before 2022 and judged on runs that start in 2022 or later, so the reported test figures are out of sample.
  const KS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
  const train = (id, syms) => { const R = [2017, 2018, 2019].flatMap(y => ACCOUNTS.map(a => run(id, syms, { start: `${y}-01-01`, end: "2021-12-31", ...a }))).filter(Boolean); return R; };
  const summary = R => ({ irr: avg(R.map(r => r.irr)), gap: avg(R.map(r => r.irr - r.bhIrr)), beats: R.filter(r => r.irr > r.bhIrr).length, n: R.length, dd: avg(R.map(r => r.dd)), inv: avg(R.map(r => r.inv)), buys: avg(R.map(r => r.taken)) });
  const fmt = g => `${f1(g.irr)} · ${sg(g.gap)} · ${g.beats}/${g.n} · ${g.dd.toFixed(1)}% · inv ${g.inv.toFixed(0)}% · ${g.buys.toFixed(0)} buys`;
  for (const exit of ["", "-notp"]) {
    console.log(`\nExit: ${exit ? "median only" : "+20% take-profit or median"}. Train: starts 2017–2019 to 2021-12-31. Test: starts 2022–2025 to 2026-12-18. Gap averaged over the three lists.`);
    const ids = [["fixed 5%", "hlb" + exit], ...KS.map(k => [`k=${k}`, `hlb${exit}-atr:${k}`])];
    for (const [name, id] of ids) {
      const tr = Object.values(LISTS).map(sy => summary(train(id, sy))), te = Object.entries(LISTS).map(([, sy]) => grid(id, sy, [2022, 2023, 2024, 2025]));
      console.log(`| ${name} | train ${sg(avg(tr.map(g => g.gap)))} | test ${sg(avg(te.map(g => g.gap)))} | ${te.map(g => fmt({ ...g, buys: g.taken })).join(" | ")} |`);
    }
  }
  const ma = Object.values(LISTS).map(sy => grid("ma", sy, [2022, 2023, 2024, 2025]));
  console.log(`\n| MA slope, test | ${sg(avg(ma.map(g => g.gap)))} | ${ma.map(g => fmt({ ...g, buys: g.taken })).join(" | ")} |`);
  const typ = s => { const b = hlBands(s, 1), D = INST[s].D, xs = []; for (let i = 0; i < D.length; i++) if (D[i] >= "2025-06-18" && Number.isFinite(b.pct[i])) xs.push(b.pct[i]); return avg(xs); };
  console.log("\nATR(20) % of close, last 18 months: " + ["SXR8.DE", "VWCE.DE", "MSF.DE", "AMD.DE", "NVD.DE", "S0LR.DE"].filter(s => INST[s]).map(s => `${s} ${typ(s).toFixed(2)}`).join(", "));
  process.exit(0);
}
const STRATS = flags.includes("--check") ? [["MA slope", "ma"]] : [["MA slope (ADR 0007)", "ma"], ["High-Low Bands", "hlb"], ["High-Low Bands, no take-profit", "hlb-notp"]];
console.log("D1, start years 2017/2020/2022/2025 × two accounts. XIRR · gap · beats B&H · drawdown / worst; then buys, sells, open lots at end, avg invested");
for (const [name, k] of STRATS) {
  const gs = Object.entries(LISTS).map(([ln, syms]) => [ln, grid(k, syms, [2017, 2020, 2022, 2025])]);
  console.log(`| ${name} | ${gs.map(([, g]) => cell(g)).join(" | ")} | ${sg(avg(gs.map(([, g]) => g.gap)))} · ${gs.reduce((a, [, g]) => a + g.beats, 0)}/${gs.reduce((a, [, g]) => a + g.n, 0)} |`);
  for (const [ln, g] of gs) console.log(`    ${ln}: buys ${g.taken.toFixed(0)} sells ${g.sells.toFixed(0)} (${g.tpShare.toFixed(0)}% at +20% or more, ${g.hold.toFixed(0)} bars held) open ${g.open.toFixed(0)} invested ${g.inv.toFixed(0)}% · B&H ${f1(g.bhIrr)} / ${g.bhDd.toFixed(1)}%`);
}
console.log("\nSolid mix, 18 runs (2017–2025):");
for (const [name, k] of STRATS) { const g = grid(k, SOLID, [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025]); console.log(`| ${name} | ${f1(g.irr)} | ${sg(g.gap)} | ${g.beats}/${g.n} | ${g.dd.toFixed(1)}% / ${Math.round(g.worst)}% |`); }
console.log("\nBear windows, averaged over windows and both accounts. XIRR (gap) / drawdown; 2008 XIRR on the solid mix");
for (const [name, k] of STRATS) {
  const cells = Object.entries(LISTS).map(([ln, syms]) => {
    // A list whose warm-up ends after a window has no run there, so that window drops out of its average.
    const W = BEAR.map(([, a, b]) => ACCOUNTS.map(acc => run(k, syms, { start: a, end: b, ...acc })).filter(r => r && r.end > r.start));
    const ok = W.flat();
    return { ln, irr: avg(ok.map(r => r.irr)), gap: avg(ok.map(r => r.irr - r.bhIrr)), dd: avg(ok.map(r => r.dd)), y2008: ln === "Solid 20" ? avg(W[1].map(r => r.irr)) : null, starts: W.map(w => w[0]?.start) };
  });
  console.log(`| ${name} | ${cells.map(c => `${f1(c.irr)} (${sg(c.gap)}) / ${c.dd.toFixed(1)}%`).join(" | ")} | 2008: ${f1(cells[0].y2008)} |`);
  if (flags.includes("--check")) for (const c of cells) console.log("   ", c.ln, "window starts", c.starts.join(" "));
}
