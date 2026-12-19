#!/usr/bin/env node
/** Renders monthly_dca_lots_backtest.mjs outputs into one static HTML (docs/adr/0006).
 *  Usage: node tools/monthly_dca_lots_report.mjs --out report.html file1.json [file2.json ...] */
import fs from "node:fs";
import path from "node:path";

const argv = process.argv.slice(2);
const out = argv[argv.indexOf("--out") + 1];
const baselinePath = argv.includes("--baseline") ? argv[argv.indexOf("--baseline") + 1] : null;
const files = argv.filter((a, i) => a.endsWith(".json") && argv[i - 1] !== "--out" && argv[i - 1] !== "--baseline");
const baseline = baselinePath ? JSON.parse(fs.readFileSync(baselinePath, "utf8")).symbols : {};
const sorted = (a) => [...a].sort((x, y) => x - y);
const med = (a) => sorted(a)[a.length >> 1];
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const q = (a, p) => sorted(a)[Math.min(a.length - 1, Math.floor(p * a.length))];
const METRICS = {
  xirrPct: ["XIRR, median", "%"],
  p10: ["XIRR, 10th percentile", "%"],
  p90: ["XIRR, 90th percentile", "%"],
  maxDdPct: ["Max drawdown, median", "%"],
  multiple: ["Money multiple, mean", "x"],
  idlePct: ["Idle cash share, mean", "%"],
  closed: ["Closed lots, mean", ""],
  open: ["Open lots at the end, mean", ""],
  winPct: ["Lots in profit, mean", "%"],
  avgHeldDays: ["Average days held, mean", "d"],
};
const data = files.map((f) => {
  const o = JSON.parse(fs.readFileSync(f, "utf8"));
  const cells = {};
  for (const r of o.rows) (cells[`${r.entry}|${r.tp ?? "hold"}`] ??= []).push(r);
  const agg = {};
  for (const [k, v] of Object.entries(cells)) {
    const x = v.map((r) => r.xirrPct);
    agg[k] = { xirrPct: med(x), p10: q(x, 0.1), p90: q(x, 0.9), maxDdPct: med(v.map((r) => r.maxDdPct)), multiple: mean(v.map((r) => r.multiple)), idlePct: mean(v.map((r) => r.idlePct)), closed: mean(v.map((r) => r.closed)), open: mean(v.map((r) => r.open)), winPct: mean(v.map((r) => r.winPct)), avgHeldDays: mean(v.map((r) => r.avgHeldDays)) };
  }
  return { mode: o.pooled ? 2 : o.reinvest ? 1 : 0, gate: o.gate ? 1 : 0, start: o.start, end: o.end, pool: o.pool, seeds: o.seeds, agg };
}).sort((a, b) => a.start.localeCompare(b.start) || a.gate - b.gate || a.mode - b.mode);
const entries = [...new Set(JSON.parse(fs.readFileSync(files[0], "utf8")).rows.map((r) => r.entry))];
const tps = ["10", "15", "25", "40", "60", "hold"];
const ref = Object.fromEntries(Object.entries(baseline).map(([sym, v]) => [sym, Object.fromEntries(Object.entries(v.windows).map(([st, w]) => [st, { xirrPct: w.dca.xirrPct, maxDdPct: w.dca.maxDdPct, multiple: w.dca.multiple, lump: w.lump }]))]));
const payload = JSON.stringify({ data, entries, tps, METRICS, ref });

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Monthly DCA with a take-profit per entry</title>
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
<h1>Monthly DCA with a take-profit per entry</h1>
<p class="note">Each month every one of 20 random instruments (10 ETFs, 10 stocks) accrues €100; the accrued amount buys one lot at the first close where the entry signal holds, and each lot sells at its own net take-profit. Medians over ${data[0].seeds} random draws. Details and caveats: docs/adr/0006.</p>
<p><label>Metric <select id="metric"></select></label> <label>Sold money <select id="mode"><option value="0">leaves the account</option><option value="1">reinvested at the next signal</option><option value="2">one cash pool, reinvested</option></select></label> <label>Entry gate <select id="gate"><option value="0">none</option><option value="1">MA50 above MA200</option></select></label></p>
<div id="tables"></div>
<h2>Reading</h2>
<ul class="note">
<li>When sold money leaves the account, return rises with every take-profit step up to holding: a low TP stops the money compounding. When it is reinvested at the instrument's next signal, the gap shrinks to 0–2 points but holding is still best or tied.</li>
<li>One cash pool (the third option) puts every euro to work: idle cash falls to under 3%, holding is still best, and a signal beats the blind entry by 0.2–0.8 points at hold, which is small next to the draw-to-draw spread.</li>
<li>The MA50 above MA200 gate lowers return by 0.2–1.1 points when each instrument has its own budget (in every draw) and leaves 6–8 points more cash idle; it cuts drawdown by 1–5 points. With one cash pool it makes no clear difference.</li>
<li>A take-profit lowers drawdown in 2015–2026 (41% held, 20% at TP 25) but barely in 2020–2026 above 10%.</li>
<li>The blind entry (first day of the month, no signal) is best or tied at every level. Signals leave 5–22% of deposits idle and do not buy cheaper.</li>
<li>Draw-to-draw spread is 2–5 XIRR points; differences under about 0.5 points are noise.</li>
<li>Today's instruments only (survivorship), 0.1% fee per side, 10% tax on gains, open lots liquidated at the last close, 0% on idle cash.</li>
</ul>
<script>
const {data, entries, tps, METRICS, ref} = ${payload};
const sel = document.getElementById("metric"), modeSel = document.getElementById("mode"), gateSel = document.getElementById("gate");
if (!data.some((d) => d.gate)) gateSel.parentElement.hidden = true;
if (!data.some((d) => d.mode)) modeSel.parentElement.hidden = true;
for (const [k, [label]] of Object.entries(METRICS)) sel.add(new Option(label, k));
const good = {xirrPct: 1, p10: 1, p90: 1, multiple: 1, winPct: 1, maxDdPct: -1, idlePct: -1};
function render() {
  const m = sel.value, [label, unit] = METRICS[m];
  document.getElementById("tables").innerHTML = data.filter((d) => d.mode === Number(modeSel.value) && d.gate === Number(gateSel.value)).map((d) => {
    const vals = entries.flatMap((e) => tps.map((t) => d.agg[e + "|" + t][m]));
    const lo = Math.min(...vals), hi = Math.max(...vals);
    const shade = (v) => { if (!(m in good) || hi === lo) return ""; let t = (v - lo) / (hi - lo); if (good[m] < 0) t = 1 - t; return "background:rgba(30,110,190," + (t * 0.45).toFixed(2) + ")"; };
    const fmt = (v) => (unit === "x" ? v.toFixed(2) + "x" : Math.abs(v) >= 100 ? Math.round(v) + unit : v.toFixed(1) + unit);
    const head = "<tr><th>Entry</th>" + tps.map((t) => "<th>" + (t === "hold" ? "Hold" : "TP " + t + "%") + "</th>").join("") + "</tr>";
    const body = entries.map((e) => "<tr><td>" + e + "</td>" + tps.map((t) => { const v = d.agg[e + "|" + t][m]; return '<td style="' + shade(v) + '">' + fmt(v) + "</td>"; }).join("") + "</tr>").join("");
    const refRows = Object.entries(ref).map(([sym, w]) => { const r = w[d.start]; const v = r ? r[m] : undefined; return "<tr><td>" + sym + " bought and held</td>" + tps.map((t) => "<td>" + (t === "hold" && v !== undefined ? fmt(v) : "–") + "</td>").join("") + "</tr>"; }).join("");
    return "<h2>" + d.start.slice(0, 4) + "–2026, pool of " + d.pool.etfs + " ETFs and " + d.pool.stocks + " stocks — " + label + "</h2><table>" + head + body + refRows + "</table>";
  }).join("");
}
sel.onchange = modeSel.onchange = gateSel.onchange = render; render();
</script></body></html>`;
fs.writeFileSync(path.resolve(out), html);
console.log(path.resolve(out), html.length);
