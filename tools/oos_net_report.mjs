#!/usr/bin/env node
/** Renders the files written by tools/oos_net_comparison.mjs into one static HTML comparison.
 *  Usage: node tools/oos_net_report.mjs --dir <folder of json files> --out docs/backtests/oos-net-comparison.html */
import fs from "node:fs";
import path from "node:path";

const opt = (n) => {
  const k = process.argv.indexOf(n);
  return k >= 0 ? process.argv[k + 1] : null;
};
const dir = path.resolve(opt("--dir"));
const title = opt("--title") ?? "Out-of-sample and net-of-cost comparison";
const parts = fs.readdirSync(dir).filter((f) => /_\d{4}\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
const labels = { benchmark: "Equal-weight buy-and-hold from the first bar of the year", baseline: "Equal-split baseline: one buy at the first score ≥ 2, held" };
const rows = [];
for (const p of parts) {
  for (const s of p.strategies) labels[s.id] = s.label;
  for (const r of p.rows) rows.push({ ...r, u: p.uid });
}
const baselinePath = opt("--baseline");
if (baselinePath) {
  const b = JSON.parse(fs.readFileSync(baselinePath, "utf8")).symbols;
  const names = { "SXR8.DE": "SXR8.DE iShares S&P 500, bought and held", "EUNL.DE": "EUNL.DE iShares MSCI World, bought and held" };
  for (const [sym, v] of Object.entries(b)) {
    labels[sym] = names[sym] ?? `${sym}, bought and held`;
    for (const p of parts) for (const y of v.years) rows.push({ y: y.y, id: sym, u: p.uid, gross: y.gross, net0: y.net, netC: y.net, dd: y.ddPct });
  }
}
const universes = [...new Set(parts.map((p) => p.uid))].sort();
const uLabel = { "diversified-91": "Diversified 91", "main-etfs-all": "Main ETFs 54 (rebuilt)", "main-etfs-5": "Main ETFs 5 (rebuilt)", "my-lists": "My lists 36", top10: "Top 10 ETF + top 10 stock, re-ranked yearly" };
const ids = [...new Set(rows.map((r) => r.id))];
const fee = parts[0].fee;
const cash = parts[0].cash;
const mean = (x) => x.reduce((a, b) => a + b, 0) / x.length;
const pct = (x) => (x == null || !Number.isFinite(x) ? "–" : `${x < 0 ? "−" : ""}${Math.abs(x).toFixed(1)}%`);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const inYears = (period) => (period === "oos" ? (y) => y >= 2015 && y <= 2021 : (y) => y >= 2022 && y <= 2026);
const val = (id, u, period, k) => {
  const xs = rows.filter((r) => r.id === id && (u === null || r.u === u) && inYears(period)(r.y) && Number.isFinite(r[k])).map((r) => r[k]);
  return xs.length ? mean(xs) : null;
};
const worst = (id, period) => {
  const xs = rows.filter((r) => r.id === id && inYears(period)(r.y) && Number.isFinite(r.dd)).map((r) => r.dd);
  return xs.length ? Math.max(...xs) : null;
};
const heat = (v) => (v == null ? "" : `background:rgba(${v < 0 ? "190,45,45" : "30,110,190"},${(Math.min(1, Math.abs(v) / 20) * 0.5).toFixed(2)})`);
const cell = (v) => `<td class="num" style="${heat(v)}">${pct(v)}</td>`;

const summary = (period) => {
  const order = [...ids].sort((a, b) => (val(b, null, period, "net0") ?? -99) - (val(a, null, period, "net0") ?? -99));
  const body = order
    .map((id, k) => `<tr><td>${k + 1}</td><td class="text">${esc(labels[id])}</td>${cell(val(id, null, period, "gross"))}${cell(val(id, null, period, "net0"))}${cell(val(id, null, period, "netC"))}<td class="num">${pct((val(id, null, period, "gross") ?? NaN) - (val(id, null, period, "net0") ?? NaN))}</td><td class="num">${pct(val(id, null, period, "dd"))}</td><td class="num">${pct(worst(id, period))}</td></tr>`)
    .join("");
  return `<table><thead><tr><th>#</th><th class="text">Strategy</th><th>Gross</th><th>Net of fee and tax</th><th>Net, ${cash}% cash return</th><th>Cost of fee and tax</th><th>Avg max drawdown</th><th>Worst year drawdown</th></tr></thead><tbody>${body}</tbody></table>`;
};
const byUniverse = (period) => {
  const order = [...ids].sort((a, b) => (val(b, null, period, "net0") ?? -99) - (val(a, null, period, "net0") ?? -99));
  const body = order.map((id) => `<tr><td class="text">${esc(labels[id])}</td>${universes.map((u) => cell(val(id, u, period, "net0"))).join("")}</tr>`).join("");
  return `<table><thead><tr><th class="text">Strategy</th>${universes.map((u) => `<th>${esc(uLabel[u] ?? u)}</th>`).join("")}</tr></thead><tbody>${body}</tbody></table>`;
};
const years = [...new Set(rows.map((r) => r.y))].sort();
const focus = ["benchmark", "baseline", "favorite", "cand853"].filter((i) => ids.includes(i));
const short = { benchmark: "Equal-weight buy-and-hold", baseline: "Equal-split baseline", favorite: "Favorite (8/13/21)", cand853: "score+candle:2, TP 8/5/3" };
const byYear = `<table><thead><tr><th>Year</th>${focus.map((i) => `<th>${esc(short[i])}</th>`).join("")}</tr></thead><tbody>${years
  .map((y) => `<tr><td>${y}</td>${focus.map((i) => cell(mean(rows.filter((r) => r.id === i && r.y === y && Number.isFinite(r.net0)).map((r) => r.net0)))).join("")}</tr>`)
  .join("")}</tbody></table>`;
const cov = universes.map((u) => {
  const r = (y) => rows.find((x) => x.id === "baseline" && x.u === u && x.y === y);
  return `<tr><td class="text">${esc(uLabel[u] ?? u)}</td><td>${r(2015)?.trading ?? "–"} of ${r(2015)?.instruments ?? "–"}</td><td>${r(2018)?.trading ?? "–"}</td><td>${r(2021)?.trading ?? "–"}</td><td>${r(2026)?.trading ?? "–"}</td></tr>`;
}).join("");

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1c1c1c;--muted:#5c5c5c;--line:#e3e3e3;--head:#f6f6f6}
@media (prefers-color-scheme:dark){:root{--bg:#161618;--fg:#e8e8e8;--muted:#a0a0a0;--line:#333;--head:#222226}}
body{font:14px/1.45 system-ui,sans-serif;max-width:1100px;margin:24px auto;padding:0 16px;color:var(--fg);background:var(--bg)}
h1{font-size:22px}h2{margin-top:32px;border-bottom:1px solid var(--line);padding-bottom:4px;font-size:17px}
.note{color:var(--muted)}ul{margin:6px 0 6px 18px;padding:0}li{margin:3px 0}
table{border-collapse:collapse;margin:8px 0}th,td{padding:4px 10px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}
th{font-weight:600;background:var(--head)}td.text,th.text{text-align:left;white-space:normal}td.num{font-variant-numeric:tabular-nums}
</style></head><body>
<h1>${esc(title)}</h1>
<p class="note">Nine ladder strategies picked from the 2022–2026 ranking, the equal-split baseline and the day-one equal-weight benchmark, on fresh €${parts[0].capital.toLocaleString("en-US")} accounts per calendar year, in ${universes.length === 1 ? `the universe “${uLabel[universes[0]] ?? universes[0]}”` : `${universes.length} universes`}. 2015–2021 was not used to choose the strategies. Every figure is the mean return per year, averaged over the years and universes shown.</p>
<h2>2015–2021, not used to choose the strategies</h2>
${summary("oos")}
<h2>2022–2026, the window the strategies were chosen on</h2>
${summary("in")}
<h2>2015–2021 by universe, net of fee and tax</h2>
${byUniverse("oos")}
<h2>Year by year, net of fee and tax, all universes</h2>
${byYear}
<h2>Instruments trading in the year</h2>
<table><thead><tr><th class="text">Universe</th><th>2015 (of list)</th><th>2018</th><th>2021</th><th>2026</th></tr></thead><tbody>${cov}</tbody></table>
<h2>Method and assumptions</h2>
<ul class="note">
<li><b>Gross:</b> the campaign's figure. No fee, no interest, open ladders valued at the last close of the year before tax; realized gains taxed at 10% per winning leg.</li>
<li><b>Net of fee and tax:</b> a ${fee}% fee on every buy and every sale, and every ladder still open at the year's last close sold there, paying the sale fee and 10% tax on each winning leg's gain. The baseline and the benchmark are sold the same way, so they pay the tax they otherwise defer.</li>
${baselinePath ? '<li><b>ETF baselines:</b> one instrument, all €40,000 bought at the first close of the year and sold at the last close, with the same fee and tax. They are fully invested from day one, so the cash return changes nothing. The same value is repeated under every universe.</li>' : ""}
<li><b>Max drawdown:</b> the deepest fall from a peak of the account value within the year, from the daily path with no fee, tax or cash interest (the ladders\u2019 figure counts open positions at the close). The baseline and benchmark use the held positions\u2019 closes, with unbought slots at cost. Averaged over years and universes; the last column is the worst single universe-year.</li>
<li><b>Cash return:</b> ${cash}% a year on idle cash, taxed at 10%, applied to the net figure. A flat ${cash}% is an assumption for illustration; euro deposit rates were near or below zero for most of 2015–2021, so the "0% cash" column is closer to that period.</li>
<li><b>Fee and path:</b> fees reduce cash, which changes which entries and rungs are funded, so a single universe-year can come out slightly higher with fees than without. Averages over many years remove most of this.</li>
<li><b>Equal-split baseline:</b> the account is divided among the instruments that trade in the year; each gets one buy at its first score ≥ 2 close and is held. Cash waiting for a signal earns the cash return.</li>
${universes.includes("top10") ? `<li><b>Universe:</b> each year the 10 ETFs and 10 stocks with the highest median daily traded value (close × volume) in the previous year, among wide-eur-usd instruments with bars before 2015-02-01, one listing per company. Traded value is the only size measure in the data, not market cap or fund assets, so money-market and index-futures-style ETFs can rank high and US stocks quoted in USD are compared with EUR ones unconverted.</li>` : ""}
<li><b>Funding order:</b> alphabetical. The earlier report also had YTD funding, which is not repeated here.</li>
<li><b>Instruments:</b> the lists are today's, so delisted or merged instruments are missing (survivorship), and many instruments (mostly ETFs) did not exist in the early years, so early-year results rest on a smaller set (see the table above). Prices are in each instrument's quote currency with no FX conversion.</li>
<li>Generated by <code>tools/oos_net_comparison.mjs</code> and <code>tools/oos_net_report.mjs</code>.</li>
</ul>
</body></html>`;
fs.writeFileSync(path.resolve(opt("--out")), html);
console.log(JSON.stringify({ out: path.resolve(opt("--out")), rows: rows.length, strategies: ids.length }));
