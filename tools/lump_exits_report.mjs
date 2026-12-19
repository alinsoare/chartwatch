#!/usr/bin/env node
/** Renders lump_exits_backtest.mjs output into one static HTML. Usage: node tools/lump_exits_report.mjs --out report.html lumpx.json */
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const out = argv[argv.indexOf("--out") + 1];
const file = argv.find((a, i) => a.endsWith(".json") && argv[i - 1] !== "--out");
const d = JSON.parse(fs.readFileSync(file, "utf8"));
const METRICS = {
  xirrEndPct: ["Annual return, sold money kept as cash to the end", "%"],
  maxDdPct: ["Max drawdown", "%"],
  multiple: ["Money multiple", "x"],
  idlePct: ["Average idle cash share", "%"],
  closed: ["Closed lots", ""],
  open: ["Open lots at the end", ""],
  winPct: ["Closed or open lots in profit", "%"],
  avgHeldDays: ["Average days held", "d"],
};
const agg = {};
for (const r of d.rows) agg[`${r.gate ?? "none"}|${r.reinvest ? 1 : 0}|${r.entry}|${r.exit}`] = Object.fromEntries(Object.keys(METRICS).map((k) => [k, r[k]]));
const payload = JSON.stringify({ agg, exits: d.exits.map(([k, l]) => [k, l ?? "Hold, no exit"]), entries: d.entries, METRICS, held: d.held, symbols: d.symbols, each: d.each });
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Exit rules on SXR8 and EUNL, 2020–2026</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1c1c1c;--muted:#5c5c5c;--line:#e3e3e3;--head:#f6f6f6}
@media (prefers-color-scheme:dark){:root{--bg:#161618;--fg:#e8e8e8;--muted:#a0a0a0;--line:#333;--head:#222226}}
body{font:14px/1.45 system-ui,sans-serif;max-width:1100px;margin:24px auto;padding:0 16px;color:var(--fg);background:var(--bg)}
h1{font-size:22px}h2{margin-top:28px;border-bottom:1px solid var(--line);padding-bottom:4px;font-size:17px}
.note,.note li{color:var(--muted)}ul{margin:6px 0 6px 18px;padding:0}li{margin:3px 0}
select{font:inherit;padding:3px 6px;background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:4px}
table{border-collapse:collapse;margin:8px 0}th,td{padding:5px 10px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}
th{font-weight:600;background:var(--head)}td:first-child,th:first-child{text-align:left}td{font-variant-numeric:tabular-nums}
</style></head><body>
<h1>Exit rules on SXR8 and EUNL, 2020–2026</h1>
<p class="note">€${d.each.toLocaleString("en-US")} in cash for each of SXR8.DE and EUNL.DE from ${d.start}. At most once a month an instrument buys with all its cash at the first close where the entry signal and gate hold (blind: the first trading day). Each lot then leaves by the exit rule in the row. Fee 0.1% per side, 10% tax on gains, idle cash earns 0, open lots are liquidated at the last close. Rows are exits, columns are entries.</p>
<p><label>Metric <select id="metric"></select></label> <label>Sold money <select id="mode"><option value="1">returns to that ETF's cash</option><option value="0">leaves the account</option></select></label> <label>Entry gate <select id="gate"><option value="none">none</option><option value="ma50-200">SMA 50 above SMA 200</option></select></label></p>
<div id="tables"></div>
<h2>Exit rules</h2>
<ul class="note">
<li><b>tp:P</b> sells when the lot's net profit reaches P% of cost. <b>atr:k</b> sells when the close falls k ATR(14) below the highest close since the buy; <b>atr-arm</b> only after the lot is 25% up. <b>psar</b> sells when the Parabolic SAR moves above price. <b>sma:N</b> sells when the close drops below its N-day average; <b>cross:A:B</b> when SMA A falls below SMA B. <b>trail:P</b> sells P% below the highest close; <b>stop:P</b> P% below the buy price. Rules joined with "or" sell on whichever fires first. A lot is never sold on its buy day.</li>
</ul>
<h2>Reading</h2>
<ul class="note">
<li>Exits that fire often (ATR trails of 2–3, Parabolic SAR, the close-below-SMA exits) cut drawdown to 13–20% against 33% for holding but cost 6–11 points of annual return with the blind entry (the SMA 20/50 cross exit keeps 25%, the death cross 33%). They sell in dips, pay fee and 10% tax each time and wait in cash for the next entry; average idle cash is 22–93% for them across entries.</li>
<li>Exits that rarely fire (a 30% trailing stop, a 20% stop-loss, TP 40) end near the held result, because they rarely do anything. 28 of the 616 combinations (entries × exits × gate × funding) beat holding by more than 0.05 points: 8 are holds with the macd or confirm entry, 8 a 30% trailing stop, and 12 are TP 40, 10% stops or tight trails with a few entries.</li>
<li>The few highest cells (a 10% stop-loss on the psar-flip entry: 15.1%) rest on two closed lots in one market; treat them as luck, like the entry dates in the entry report.</li>
<li>With sold money leaving the account (second option) every exit ends the position, so the returns are low by construction; it is shown for completeness.</li>
<li>Two index ETFs that rose strongly over the period, today's instruments, EUR Xetra listings, no FX or spread beyond the fee. No investment advice.</li>
</ul>
<script>
const {agg, exits, entries, METRICS, held, symbols, each} = ${payload};
const sel = document.getElementById("metric"), modeSel = document.getElementById("mode"), gateSel = document.getElementById("gate");
for (const [k, [label]] of Object.entries(METRICS)) sel.add(new Option(label, k));
const good = {xirrEndPct: 1, multiple: 1, winPct: 1, maxDdPct: -1, idlePct: -1};
function render() {
  const m = sel.value, [label, unit] = METRICS[m];
  const key = (e, x) => gateSel.value + "|" + modeSel.value + "|" + e + "|" + x;
  const vals = exits.flatMap(([x]) => entries.map((e) => agg[key(e, x)][m]));
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const shade = (v) => { if (!(m in good) || hi === lo) return ""; let t = (v - lo) / (hi - lo); if (good[m] < 0) t = 1 - t; return "background:rgba(30,110,190," + (t * 0.45).toFixed(2) + ")"; };
  const fmt = (v) => (unit === "x" ? v.toFixed(2) + "x" : Math.abs(v) >= 100 ? Math.round(v) + unit : v.toFixed(1) + unit);
  const head = "<tr><th>Exit</th>" + entries.map((e) => "<th>" + e + "</th>").join("") + "</tr>";
  const body = exits.map(([x, l]) => "<tr><td>" + l + (x === "hold" ? "" : " <span class=note>(" + x + ")</span>") + "</td>" + entries.map((e) => "<td style=\\"" + shade(agg[key(e, x)][m]) + "\\">" + fmt(agg[key(e, x)][m]) + "</td>").join("") + "</tr>").join("");
  const hk = m === "xirrEndPct" ? "xirrPct" : m;
  const ref = ["total", ...symbols].filter(() => hk in held.total).map((k) => "<tr><td>" + (k === "total" ? "Both ETFs held 50/50 from day one" : k + " held, all €" + (each * symbols.length).toLocaleString("en-US")) + "</td>" + entries.map((e, i) => "<td>" + (i === 0 ? fmt(held[k][hk]) : "") + "</td>").join("") + "</tr>").join("");
  document.getElementById("tables").innerHTML = "<h2>" + label + "</h2><table>" + head + body + ref + "</table>";
}
sel.onchange = modeSel.onchange = gateSel.onchange = render; render();
</script></body></html>`;
fs.writeFileSync(path.resolve(out), html);
console.log(path.resolve(out), html.length);
