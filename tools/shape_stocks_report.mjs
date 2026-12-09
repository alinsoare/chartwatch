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
const LABELS = { flat: "Flat  –", v: "V  \\/", inverted: "Inverted V  /\\", declining: "Declining  \\", ascending: "Ascending  /" };

const stocks = Object.entries(picks).map(([shape, symbol]) => {
  const run = JSON.parse(fs.readFileSync(path.join(dir, `run-${shape}.json`), "utf8"));
  const name = fs.readFileSync(path.join(dir, `shape-${shape}.csv`), "utf8").split("\n")[1].replace(/^[^,]*,/, "").replace(/^"([^"]*)".*/, "$1").split(",")[0];
  const t0 = Date.parse(`${year}-01-01T00:00:00Z`) / 1000, t1 = Date.parse(`${year}-12-31T23:59:59Z`) / 1000;
  const base = db.prepare("select close from bars where symbol = ? and timeframe = 'd1' and ts < ? order by ts desc limit 1").get(symbol, t0).close;
  const closes = db.prepare("select close from bars where symbol = ? and timeframe = 'd1' and ts between ? and ? order by ts").all(symbol, t0, t1).map((r) => r.close / base);
  const step = Math.max(1, Math.floor(closes.length / 120));
  return { shape, symbol, name, bench: run.years[0].bench, path: closes.filter((_, i) => i % step === 0 || i === closes.length - 1).map((v) => +v.toFixed(4)), run };
});
const variants = stocks[0].run.variants;
const rows = variants.map((v, i) => ({
  group: v.group, label: v.label, adr: v.adr,
  by: Object.fromEntries(stocks.map((s) => { const r = s.run.runs.find((x) => x.v === i); return [s.shape, r.error ? null : [r.ret, r.dd, r.closed + r.open, r.net]]; })),
}));
const data = { year, capital: stocks[0].run.capital, stocks: stocks.map(({ shape, symbol, name, bench, path: p }) => ({ shape, symbol, name, bench, path: p, label: LABELS[shape] })), rows };

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Strategies on five price shapes, ${year}</title>
<style>
body{font:14px/1.4 system-ui,sans-serif;margin:24px;color:#1c2330;background:#fafbfc}
h1{font-size:20px;margin:0 0 4px}.note{color:#566;max-width:980px}
.cards{display:flex;gap:10px;flex-wrap:wrap;margin:16px 0}
.card{border:1px solid #d5dbe3;border-radius:8px;padding:8px 10px;background:#fff;width:190px}
.card.off{opacity:.4}.card b{display:block}.card small{color:#566}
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
<p class="note">One stock per shape, picked from the 91-instrument list for ${year}. Each strategy trades that single stock in a fresh €${data.capital.toLocaleString("en-US")} account for the year (positions open at the last bar are valued at that close). One instrument means most of the account stays in cash, so returns are small next to the stock's own move. Tick the shapes to include; mean and worst year are recomputed over the ticked ones. Return is net, in % of the account; drawdown is the worst peak-to-trough in the year; ladders counts opened ladders.</p>
<div class="cards" id="cards"></div>
<div class="bar">
<label>Search<input id="q" placeholder="macd, psar, 8/13/21"></label>
<label>Group<select id="g"><option value="">All</option></select></label>
<label>Min mean return %<input id="minMean" type="number" step="0.5" style="width:90px"></label>
<label>Min worst return %<input id="minWorst" type="number" step="0.5" style="width:90px"></label>
<label>Max drawdown %<input id="maxDd" type="number" step="0.5" style="width:90px"></label>
<label>Max ladders per stock<input id="maxN" type="number" step="1" style="width:90px"></label>
<label><span>&nbsp;</span><span><input id="beat" type="checkbox"> beats buy-and-hold on every ticked stock</span></label>
</div>
<div id="count"></div>
<table><thead><tr id="head"></tr></thead><tbody id="body"></tbody></table>
<script>
const D=${JSON.stringify(data)};
const on=new Set(D.stocks.map(s=>s.shape));let sort={k:"mean",d:-1};
const f=(x)=>x==null?"–":(x>=0?"+":"")+x.toFixed(1)+"%";
const cls=(x)=>x==null?"":x>=0?"pos":"neg";
const spark=(p)=>{const lo=Math.min(...p),hi=Math.max(...p),w=170,h=44;return '<svg viewBox="0 0 '+w+' '+h+'"><polyline fill="none" stroke="#2b5fd9" stroke-width="1.6" points="'+p.map((v,i)=>(i/(p.length-1)*w).toFixed(1)+","+(h-2-(v-lo)/((hi-lo)||1)*(h-4)).toFixed(1)).join(" ")+'"/></svg>'};
document.getElementById("cards").innerHTML=D.stocks.map(s=>'<div class="card" data-s="'+s.shape+'"><b>'+s.label+'</b>'+s.symbol+' <small>'+s.name+'</small><br><small>buy &amp; hold '+f(s.bench)+'</small>'+spark(s.path)+'</div>').join("");
document.querySelectorAll(".card").forEach(c=>c.onclick=()=>{const s=c.dataset.s;on.has(s)?on.delete(s):on.add(s);c.classList.toggle("off",!on.has(s));render()});
const gs=[...new Set(D.rows.map(r=>r.group))];document.getElementById("g").innerHTML+=gs.map(g=>'<option>'+g+'</option>').join("");
const cols=[["label","Strategy",1],["mean","Mean",0],["worst","Worst",0],["dd","Max DD",0],["n","Ladders",0]].concat(D.stocks.map(s=>[s.shape,s.symbol+'<div class="sub">'+s.label+'</div>',0]));
document.getElementById("head").innerHTML=cols.map(c=>'<th class="'+(c[2]?"t":"")+'" data-k="'+c[0]+'">'+c[1]+'</th>').join("");
document.querySelectorAll("th").forEach(th=>th.onclick=()=>{const k=th.dataset.k;sort={k,d:sort.k===k?-sort.d:-1};render()});
["q","g","minMean","minWorst","maxDd","maxN","beat"].forEach(id=>document.getElementById(id).oninput=render);
function render(){
 const v=(id)=>document.getElementById(id).value;const q=v("q").toLowerCase();
 const shapes=D.stocks.filter(s=>on.has(s.shape));
 let rows=D.rows.map(r=>{const rs=shapes.map(s=>r.by[s.shape]).filter(Boolean);
  return{r,rets:rs.map(x=>x[0]),mean:rs.length?rs.reduce((a,x)=>a+x[0],0)/rs.length:null,worst:rs.length?Math.min(...rs.map(x=>x[0])):null,dd:rs.length?Math.max(...rs.map(x=>x[1])):null,n:rs.length?Math.max(...rs.map(x=>x[2])):null}})
 .filter(x=>x.mean!=null&&(!q||(x.r.label+" "+x.r.group).toLowerCase().includes(q))&&(!v("g")||x.r.group===v("g"))&&(v("minMean")===""||x.mean>=+v("minMean"))&&(v("minWorst")===""||x.worst>=+v("minWorst"))&&(v("maxDd")===""||x.dd<=+v("maxDd"))&&(v("maxN")===""||x.n<=+v("maxN"))&&(!document.getElementById("beat").checked||shapes.every(s=>x.r.by[s.shape]&&x.r.by[s.shape][0]>s.bench)));
 const key=(x)=>sort.k==="label"?x.r.label:["mean","worst","dd","n"].includes(sort.k)?x[sort.k]:(x.r.by[sort.k]||[null])[0];
 rows.sort((a,b)=>{const ka=key(a),kb=key(b);return (ka<kb?-1:ka>kb?1:0)*sort.d*(sort.k==="label"?-1:1)});
 document.getElementById("count").textContent=rows.length+" of "+D.rows.length+" strategies, "+shapes.length+" stock"+(shapes.length===1?"":"s")+" ticked";
 document.getElementById("body").innerHTML=rows.map(x=>'<tr><td class="t">'+x.r.label+'<div class="sub">'+x.r.group+'</div></td><td class="'+cls(x.mean)+'">'+f(x.mean)+'</td><td class="'+cls(x.worst)+'">'+f(x.worst)+'</td><td>'+x.dd.toFixed(1)+'%</td><td>'+x.n+'</td>'+D.stocks.map(s=>{const c=x.r.by[s.shape];return '<td class="'+(c?cls(c[0]):"")+'">'+(c?f(c[0])+'<div class="sub">dd '+c[1].toFixed(1)+'% · '+c[2]+'</div>':"–")+'</td>'}).join("")+'</tr>').join("");
}
render();
</script></body></html>
`;
fs.writeFileSync(out, html);
console.log(JSON.stringify({ out, strategies: rows.length, stocks: stocks.map((s) => `${s.shape}:${s.symbol}`) }));
