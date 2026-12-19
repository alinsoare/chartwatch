#!/usr/bin/env node
/** Renders lump_rules_backtest.mjs output into one static HTML.
 *  Usage: node tools/lump_rules_report.mjs --out report.html lump.json */
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const out = argv[argv.indexOf("--out") + 1];
const file = argv.find((a, i) => a.endsWith(".json") && argv[i - 1] !== "--out");
const data = JSON.parse(fs.readFileSync(file, "utf8"));
const METRICS = {
  xirrEndPct: ["Annual return, withdrawn money kept as cash to the end", "%"],
  xirrPct: ["XIRR as paid out (flatters early take-profits)", "%"],
  maxDdPct: ["Max drawdown", "%"],
  multiple: ["Money multiple", "x"],
  idlePct: ["Average idle cash share", "%"],
  closed: ["Closed lots", ""],
  open: ["Open lots at the end", ""],
  winPct: ["Lots in profit", "%"],
  avgHeldDays: ["Average days held", "d"],
};
const windows = Object.entries(data.windows).map(([start, w]) => {
  const agg = {};
  for (const r of w.rows) agg[`${r.gate ?? "none"}|${r.reinvest ? 1 : 0}|${r.entry}|${r.tp ?? "hold"}`] = Object.fromEntries(Object.keys(METRICS).map((k) => [k, r[k]]));
  return { start, agg, held: w.held };
});
const gates = [...new Set(Object.values(data.windows)[0].rows.map((r) => r.gate ?? "none"))];
const entries = [...new Set(Object.values(data.windows)[0].rows.map((r) => r.entry))];
const payload = JSON.stringify({ windows, gates, entries, tps: ["10", "15", "25", "40", "60", "hold"], METRICS, symbols: data.symbols, each: data.each, tranche: data.tranche });
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ADR 6 rules on a €40k lump sum, SXR8 and EUNL</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1c1c1c;--muted:#5c5c5c;--line:#e3e3e3;--head:#f6f6f6}
@media (prefers-color-scheme:dark){:root{--bg:#161618;--fg:#e8e8e8;--muted:#a0a0a0;--line:#333;--head:#222226}}
body{font:14px/1.45 system-ui,sans-serif;max-width:1000px;margin:24px auto;padding:0 16px;color:var(--fg);background:var(--bg)}
h1{font-size:22px}h2{margin-top:28px;border-bottom:1px solid var(--line);padding-bottom:4px;font-size:17px}
.note,.note li{color:var(--muted)}ul{margin:6px 0 6px 18px;padding:0}li{margin:3px 0}
select{font:inherit;padding:3px 6px;background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:4px}
table{border-collapse:collapse;margin:8px 0}th,td{padding:5px 12px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}
th{font-weight:600;background:var(--head)}td:first-child,th:first-child{text-align:left}td{font-variant-numeric:tabular-nums}
</style></head><body>
<h1>ADR 6 rules on a €40k lump sum, SXR8 and EUNL</h1>
<p class="note">€20,000 in cash for each of SXR8.DE (S&amp;P 500) and EUNL.DE (MSCI World), no later deposits. At most once a month an instrument buys €${data.tranche.toLocaleString("en-US")} (or what is left) at the first close where its entry signal and gate hold; the blind entry buys on the first trading day. Each lot sells at its own net take-profit. Fee 0.1% per side, 10% tax on gains, idle cash earns 0, open lots are liquidated at the last close. Reference rows hold the same money from day one.</p>
<p><label>Metric <select id="metric"></select></label> <label>Sold money <select id="mode"><option value="0">leaves the account</option><option value="1">returns to that ETF's cash</option></select></label> <label>Entry gate <select id="gate"></select></label></p>
<div id="tables"></div>
<h2>Reading</h2>
<ul class="note">
<li>With the whole €20,000 bought at the first signal, each ETF makes one entry decision. The blind entry is the held reference itself, so it matches it (the first row of the Hold column).</li>
<li>2015–2026: none of the 924 combinations beats holding both ETFs from day one. The signals (macd, score, confirm) fired 5–16% above the day-one price, so waiting cost return.</li>
<li>2020–2026: 70 combinations beat it by more than 0.05 points (best 13.8% against 12.7%). All are macd or confirm with no take-profit or TP 40/60 with sold money returned to cash, plus three score:2 runs. They did so because those signals fired between 24 February and 3 March 2020, 7% below to 1.5% above the January price, during the first Covid fall. That is one lucky date, not a repeatable edge.</li>
<li>A take-profit with sold money leaving the account ends the position early, so the money earns nothing afterwards; use the "kept as cash to the end" metric, not the paid-out XIRR, which shows 88% for a 10% gain realised in days.</li>
<li>Drawdown is lower only while the money waits in cash or has been sold.</li>
<li>Two index ETFs that both ended up strongly, today's instruments, EUR Xetra listings, no FX or spread beyond the fee. The entries are the ones from ADR 6.</li>
</ul>
<script>
const {windows, gates, entries, tps, METRICS, symbols, each} = ${payload};
const sel = document.getElementById("metric"), modeSel = document.getElementById("mode"), gateSel = document.getElementById("gate");
for (const [k, [label]] of Object.entries(METRICS)) sel.add(new Option(label, k));
for (const g of gates) gateSel.add(new Option(g === "none" ? "none" : g, g));
const good = {xirrEndPct: 1, xirrPct: 1, multiple: 1, winPct: 1, maxDdPct: -1, idlePct: -1};
function render() {
  const m = sel.value, [label, unit] = METRICS[m];
  document.getElementById("tables").innerHTML = windows.map((w) => {
    const key = (e, t) => gateSel.value + "|" + modeSel.value + "|" + e + "|" + t;
    const vals = entries.flatMap((e) => tps.map((t) => w.agg[key(e, t)][m]));
    const lo = Math.min(...vals), hi = Math.max(...vals);
    const shade = (v) => { if (!(m in good) || hi === lo) return ""; let t = (v - lo) / (hi - lo); if (good[m] < 0) t = 1 - t; return "background:rgba(30,110,190," + (t * 0.45).toFixed(2) + ")"; };
    const fmt = (v) => (unit === "x" ? v.toFixed(2) + "x" : Math.abs(v) >= 100 ? Math.round(v) + unit : v.toFixed(1) + unit);
    const head = "<tr><th>Entry</th>" + tps.map((t) => "<th>" + (t === "hold" ? "Hold" : "TP " + t + "%") + "</th>").join("") + "</tr>";
    const body = entries.map((e) => "<tr><td>" + e + "</td>" + tps.map((t) => "<td style=\\"" + shade(w.agg[key(e, t)][m]) + "\\">" + fmt(w.agg[key(e, t)][m]) + "</td>").join("") + "</tr>").join("");
    const refMap = {xirrPct: 1, maxDdPct: 1, multiple: 1};
    const heldKey = m === "xirrEndPct" ? "xirrPct" : m;
    const ref = (m in refMap || m === "xirrEndPct") ? [["total", "Both ETFs held 50/50 from day one"], ...symbols.map((s) => [s, s + " held, all €" + (each * symbols.length).toLocaleString("en-US")])].map(([k, name]) => "<tr><td>" + name + "</td>" + tps.map((t) => "<td>" + (t === "hold" ? fmt(w.held[k][heldKey]) : "–") + "</td>").join("") + "</tr>").join("") : "";
    return "<h2>" + w.start.slice(0, 4) + "–2026 — " + label + "</h2><table>" + head + body + ref + "</table>";
  }).join("");
}
sel.onchange = modeSel.onchange = gateSel.onchange = render; render();
</script></body></html>`;
fs.writeFileSync(path.resolve(out), html);
console.log(path.resolve(out), html.length);
