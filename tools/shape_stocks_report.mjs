#!/usr/bin/env node
/**
 * Renders the filterable report for the five price-shape stocks: every strategy on every stock, one year, one account.
 *
 * Usage: node tools/shape_stocks_report.mjs --dir <dir with shapes.json, shape-*.csv, run-*.json> --db data/universe-100.db
 *   --out docs/backtests/shape-stocks-2024.html
 * The run-<shape>.json files come from tools/adr_prior_year_campaign.mjs (--list shape-<shape>.csv --years Y --mixed).
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const arg = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
const dir = path.resolve(arg("--dir", "."));
const db = new DatabaseSync(path.resolve(arg("--db", "data/universe-100.db")), { readOnly: true });
const out = path.resolve(arg("--out", "docs/backtests/shape-stocks.html"));
const { year, picks } = JSON.parse(fs.readFileSync(path.join(dir, "shapes.json"), "utf8"));
const MODES = [["original", ""], ["ladder", "-ladder"], ["allin", "-allin"]];
const MODE_LABELS = { original: "As tested (fixed € or % rungs, with caps)", ladder: "Full ladder: rungs scaled to 100% of the account, no caps", allin: "All-in: first rung is the whole account, no caps" };
const LABELS = { flat: "Flat  –", v: "V  \\/", inverted: "Inverted V  /\\", declining: "Declining  \\", ascending: "Ascending  /" };

const stocks = Object.entries(picks).map(([shape, symbol]) => {
  const runs = Object.fromEntries(MODES.map(([id, suffix]) => [id, JSON.parse(fs.readFileSync(path.join(dir, `run-${shape}${suffix}.json`), "utf8"))]));
  const run = runs.original;
  const name = fs.readFileSync(path.join(dir, `shape-${shape}.csv`), "utf8").split("\n")[1].replace(/^[^,]*,/, "").replace(/^"([^"]*)".*/, "$1").split(",")[0];
  const t0 = Date.parse(`${year}-01-01T00:00:00Z`) / 1000, t1 = Date.parse(`${year}-12-31T23:59:59Z`) / 1000;
  const base = db.prepare("select close from bars where symbol = ? and timeframe = 'd1' and ts < ? order by ts desc limit 1").get(symbol, t0).close;
  const closes = db.prepare("select close from bars where symbol = ? and timeframe = 'd1' and ts between ? and ? order by ts").all(symbol, t0, t1).map((r) => r.close / base);
  const step = Math.max(1, Math.floor(closes.length / 120));
  return { shape, symbol, name, bench: run.years[0].bench, runs, path: closes.filter((_, i) => i % step === 0 || i === closes.length - 1).map((v) => +v.toFixed(4)), run };
});
const variants = stocks[0].run.variants;
const rows = MODES.flatMap(([mode]) => variants.map((v, i) => ({ v, i })).filter(({ v }) => mode === "original" || !v.group.startsWith("Buy and hold at signals")).map(({ v, i }) => ({
  mode, group: v.group, label: v.label, adr: v.adr,
  by: Object.fromEntries(stocks.map((s) => { const r = s.runs[mode].runs.find((x) => x.v === i); return [s.shape, !r || r.error ? null : [r.ret, r.dd, r.closed + r.open, r.net]]; })),
})));
const data = { modes: MODE_LABELS, year, capital: stocks[0].run.capital, stocks: stocks.map(({ shape, symbol, name, bench, path: p }) => ({ shape, symbol, name, bench, path: p, label: LABELS[shape] })), rows };

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Strategies on five price shapes, ${year}</title>
<style>
body{font:14px/1.4 system-ui,sans-serif;margin:24px;color:#1c2330;background:#fafbfc}
h1{font-size:20px;margin:0 0 4px}.note{color:#566;max-width:980px}
.cards{display:flex;gap:10px;flex-wrap:wrap;margin:16px 0}
.card{border:2px solid #d5dbe3;border-radius:8px;padding:8px 10px;background:#fff;width:190px;cursor:pointer}
.card.sel{border-color:#2b5fd9;box-shadow:0 0 0 2px #2b5fd933}.card b{display:block}.card small{color:#566}
.card svg{width:100%;height:46px;display:block;margin-top:4px}
.bar{display:flex;gap:14px;flex-wrap:wrap;align-items:end;margin:8px 0 14px}
.bar label{display:flex;flex-direction:column;font-size:12px;color:#566;gap:2px}
.bar input,.bar select{font:inherit;padding:3px 5px}
table{border-collapse:collapse;width:100%;background:#fff}
th,td{border-bottom:1px solid #e6eaf0;padding:4px 8px;text-align:right;white-space:nowrap}
th{position:sticky;top:0;background:#eef2f7;cursor:pointer;user-select:none}
td.t,th.t{text-align:left;white-space:normal}
.pos{color:#0a7a3d}.neg{color:#b3261e}.sub{color:#8a94a3;font-size:11px}
#count{color:#566;margin:6px 0}
</style></head><body>
<h1>Strategies on five price shapes, ${year}</h1>
<p class="note">One stock per shape, picked from the 91-instrument list for ${year}. Choose a stock: the table lists every strategy tested on that stock alone, in a fresh €${data.capital.toLocaleString("en-US")} account for the year (positions open at the last bar are valued at that close). Three sizing modes: as tested, full ladder (rungs scaled so a complete ladder is 100% of the account) and all-in (the first rung is the whole account); the last two drop concurrent-ladder, open-ladder and cash-reserve limits and keep each strategy's own entry and exit rules. A full ladder only reaches 100% if the price dips through every rung; all-in is the only mode fully invested on a steady riser. Strategies that need more than one rung are not run in all-in and are hidden. Return is net, in % of the account; drawdown is the worst peak-to-trough in the year; ladders counts opened ladders; "vs hold" is the return minus the stock's own buy-and-hold.</p>
<div class="cards" id="cards"></div>
<div class="bar">
<label>Search<input id="q" placeholder="macd, psar, 8/13/21"></label>
<label>Sizing<select id="m"></select></label>
<label>Group<select id="g"><option value="">All</option></select></label>
<label>Min return %<input id="minRet" type="number" step="0.5" style="width:90px"></label>
<label>Max drawdown %<input id="maxDd" type="number" step="0.5" style="width:90px"></label>
<label>Max ladders<input id="maxN" type="number" step="1" style="width:90px"></label>
<label><span>&nbsp;</span><span><input id="beat" type="checkbox"> beats buy-and-hold</span></label>
</div>
<div id="count"></div>
<table><thead><tr id="head"></tr></thead><tbody id="body"></tbody></table>
<script>
const D=${JSON.stringify(data)};
let cur=D.stocks[0].shape,sort={k:"ret",d:-1};
const f=(x)=>x==null?"–":(x>=0?"+":"")+x.toFixed(1)+"%";
const cls=(x)=>x==null?"":x>=0?"pos":"neg";
const spark=(p)=>{const lo=Math.min(...p),hi=Math.max(...p),w=170,h=44;return '<svg viewBox="0 0 '+w+' '+h+'"><polyline fill="none" stroke="#2b5fd9" stroke-width="1.6" points="'+p.map((v,i)=>(i/(p.length-1)*w).toFixed(1)+","+(h-2-(v-lo)/((hi-lo)||1)*(h-4)).toFixed(1)).join(" ")+'"/></svg>'};
document.getElementById("cards").innerHTML=D.stocks.map(s=>'<div class="card" data-s="'+s.shape+'"><b>'+s.label+'</b>'+s.symbol+' <small>'+s.name+'</small><br><small>buy &amp; hold '+f(s.bench)+'</small>'+spark(s.path)+'</div>').join("");
document.querySelectorAll(".card").forEach(c=>c.onclick=()=>{cur=c.dataset.s;render()});
const gs=[...new Set(D.rows.map(r=>r.group))];document.getElementById("g").innerHTML+=gs.map(g=>'<option>'+g+'</option>').join("");
const cols=[["label","Strategy",1],["ret","Return",0],["vs","vs hold",0],["net","Net €",0],["dd","Max DD",0],["n","Ladders",0]];
document.getElementById("head").innerHTML=cols.map(c=>'<th class="'+(c[2]?"t":"")+'" data-k="'+c[0]+'">'+c[1]+'</th>').join("");
document.querySelectorAll("th").forEach(th=>th.onclick=()=>{const k=th.dataset.k;sort={k,d:sort.k===k?-sort.d:-1};render()});
document.getElementById("m").innerHTML=Object.entries(D.modes).map(([k,l])=>'<option value="'+k+'">'+l+'</option>').join("");
["q","m","g","minRet","maxDd","maxN","beat"].forEach(id=>document.getElementById(id).oninput=render);
function render(){
 document.querySelectorAll(".card").forEach(c=>c.classList.toggle("sel",c.dataset.s===cur));
 const v=(id)=>document.getElementById(id).value;const q=v("q").toLowerCase();const st=D.stocks.find(s=>s.shape===cur);
 let rows=D.rows.filter(r=>r.mode===v("m")).map(r=>{const c=r.by[cur];return c?{r,ret:c[0],dd:c[1],n:c[2],net:c[3],vs:c[0]-st.bench}:null}).filter(Boolean)
 .filter(x=>(!q||(x.r.label+" "+x.r.group).toLowerCase().includes(q))&&(!v("g")||x.r.group===v("g"))&&(v("minRet")===""||x.ret>=+v("minRet"))&&(v("maxDd")===""||x.dd<=+v("maxDd"))&&(v("maxN")===""||x.n<=+v("maxN"))&&(!document.getElementById("beat").checked||x.ret>st.bench));
 rows.sort((a,b)=>{const ka=sort.k==="label"?a.r.label:a[sort.k],kb=sort.k==="label"?b.r.label:b[sort.k];return (ka<kb?-1:ka>kb?1:0)*sort.d*(sort.k==="label"?-1:1)});
 document.getElementById("count").textContent=st.label+" "+st.symbol+" "+st.name+": "+rows.length+" of "+D.rows.filter(r=>r.mode===v("m")).length+" strategies, buy and hold "+f(st.bench);
 document.getElementById("body").innerHTML=rows.map(x=>'<tr><td class="t">'+x.r.label+'<div class="sub">'+x.r.group+'</div></td><td class="'+cls(x.ret)+'">'+f(x.ret)+'</td><td class="'+cls(x.vs)+'">'+f(x.vs)+'</td><td class="'+cls(x.net)+'">'+(x.net>=0?"+":"")+Math.round(x.net).toLocaleString("en-US")+'</td><td>'+x.dd.toFixed(1)+'%</td><td>'+x.n+'</td></tr>').join("");
}
render();
</script></body></html>
`;
fs.writeFileSync(out, html);
console.log(JSON.stringify({ out, strategies: rows.length, stocks: stocks.map((s) => `${s.shape}:${s.symbol}`) }));
