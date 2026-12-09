#!/usr/bin/env python3
"""Build data/my-lists.db and tools/universes/my-lists.csv from docs/my-etfs.txt and docs/my-stocks.txt.

Each list entry has candidate Yahoo listings (EUR venues; ISIN lookups on Yahoo return other currencies). A
candidate is kept only if Yahoo returns daily bars, the quote currency is EUR,
there are at least MIN_BARS bars starting before HISTORY_BEFORE, the last bar is current, there is no calendar gap
over MAX_GAP_DAYS since GAP_FROM, no more than MAX_ZERO_VOLUME of the days since GAP_FROM have zero volume (when volume
is reported at all) and no more than MAX_JUMPS one-day moves above JUMP. Of the kept candidates the longest history
wins. Run with the project venv: .venv/bin/python tools/build_my_lists_database.py
"""

from __future__ import annotations

import csv
import re
import sqlite3
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))

from chartwatch.config import timeframe  # noqa: E402
from chartwatch.fetch import fetch_bars  # noqa: E402

DB = ROOT / "data" / "my-lists.db"
OUT = ROOT / "tools" / "universes" / "my-lists.csv"
MIN_BARS = 750
HISTORY_BEFORE = datetime(2021, 7, 1, tzinfo=UTC).timestamp()
GAP_FROM = datetime(2021, 1, 1, tzinfo=UTC).timestamp()
MAX_GAP_DAYS = 14
MAX_ZERO_VOLUME = 0.25
JUMP = 0.35
MAX_JUMPS = 2
STALE_DAYS = 7
RETRIES = 5

# ISIN -> Yahoo listings, tried in this order. Tickers from the lists are the home or Xetra ones; the rest are the
# EUR listings Yahoo returns for the ISIN or the name.
CANDIDATES = {
    "IE00B5BMR087": ["SXR8.DE", "CSPX.AS", "SXR8.F"],
    "IE00B4L5Y983": ["EUNL.DE", "IWDA.AS", "EUNL.F"],
    "IE00BK5BQT80": ["VWCE.DE", "VWCE.MI", "VWCE.F"],
    "IE00BFMXXD54": ["VUAA.DE", "VUAA.MI", "VUAA.F"],
    "LU0908500753": ["MEUD.PA", "LYP6.DE", "MEUD.MI"],
    "IE00B3WJKG14": ["QDVE.DE", "QDVE.F"],
    "IE0032077012": ["EQQQ.PA", "EQQQ.MI", "EQQQ.F"],
    "IE00BM67HT60": ["XDWT.DE", "XDWT.MI", "XDWT.F"],
    "IE000G0E83X3": ["IART.DE", "IART.PA", "IART.MI"],
    "IE00BDVPNG13": ["WTAI.MI", "WTAI.PA", "INTL.DE"],
    "IE00B4ND3602": ["PPFB.DE"],
    "IE00B579F325": ["8PSG.DE", "SGLD.MI", "SGLD.AS"],
    "IE00B6R52036": ["IS0E.DE", "ISOE.AS"],
    "IE00B42NKQ00": ["QDVF.DE"],
    "IE00BMW42637": ["ESIE.DE", "ESIE.F"],
    "IE00BM67HK77": ["XDWH.DE", "XDWH.MI", "XDWH.F"],
    "IE00B43HR379": ["QDVG.DE"],
    "IE00BCHWNW54": ["XUHC.DE", "XUHC.F"],
    "IE00BYXG2H39": ["2B70.DE"],
    "IE00B4JNQZ49": ["QDVH.DE"],
    "IE00BYTRR970": ["WFIN.MI", "WFIN.DE"],
    "IE00BJ5JP097": ["WFNS.AS", "WFNS.DE"],
    "IE00B5L01S80": ["HPRD.MI", "HPRD.DE"],
    "IE00B1FZS350": ["IQQ6.DE", "IWDP.AS"],
    "NL0010273215": ["ASML.AS"],
    "FR0000120321": ["OR.PA"],
    "DE0007164600": ["SAP.DE"],
    "DE0007236101": ["SIE.DE"],
    "FR0000121014": ["MC.PA"],
    "FR0000120271": ["TTE.PA"],
    "DE0008404005": ["ALV.DE"],
    "NL0000235190": ["AIR.PA", "AIR.DE"],
    "ES0113900J37": ["SAN.MC"],
    "FR0000121972": ["SU.PA"],
    "FR0000120073": ["AI.PA"],
    "FR0000120578": ["SAN.PA"],
    "ES0144580Y14": ["IBE.MC"],
    "FR0000131104": ["BNP.PA", "BNP.DE"],
    "IT0003128367": ["ENEL.MI"],
    "NL0010832176": ["ARGX.BR"],
    "DE000SHL1006": ["SHL.DE"],
    "DE000A1ML7J1": ["VNA.DE"],
    "FR0013326246": ["URW.PA"],
}

def parse_lists() -> list[dict]:
    items = []
    for line in (ROOT / "docs" / "my-etfs.txt").read_text(encoding="utf-8").splitlines():
        m = re.match(r"•\s*(.+?) – (.+?) \| ISIN: (\S+) \| TER: ([\d.]+)%", line.strip())
        if m:
            items.append({"type": "ETF", "name": m.group(1), "isin": m.group(3)})
    for line in (ROOT / "docs" / "my-stocks.txt").read_text(encoding="utf-8").splitlines():
        m = re.match(r"•\s*(.+?) – (\S+) \((.+?)\) \| ISIN: (\S+)", line.strip())
        if m:
            items.append({"type": "STOCK", "name": m.group(1), "isin": m.group(4)})
    return items


def fetch(symbol: str):
    for attempt in range(RETRIES):
        res = fetch_bars(symbol, timeframe("d1"), datetime(1995, 1, 1, tzinfo=UTC))
        if res.ok and res.bars:
            return res
        time.sleep(1.5 * (attempt + 1))
    return None


def verdict(item: dict, symbol: str, res, newest: float | None) -> list[str]:
    """Reasons the candidate is unreliable; empty when it passes."""
    bars = res.bars
    why = []
    if res.currency != "EUR":
        why.append(f"currency {res.currency}")
    if len(bars) < MIN_BARS:
        why.append(f"{len(bars)} bars")
    if bars[0].ts > HISTORY_BEFORE:
        why.append(f"history starts {datetime.fromtimestamp(bars[0].ts, UTC).date()}")
    if newest is not None and newest - bars[-1].ts > STALE_DAYS * 86400:
        why.append("stale")
    recent = [b for b in bars if b.ts >= GAP_FROM]
    gaps = max((b.ts - a.ts for a, b in zip(recent, recent[1:])), default=0) / 86400
    if gaps > MAX_GAP_DAYS:
        why.append(f"gap {gaps:.0f} days")
    vols = [b.volume for b in recent if b.volume is not None]
    if vols and sum(1 for v in vols if v == 0) / len(vols) > MAX_ZERO_VOLUME:
        why.append("zero volume on over 25% of days")
    if any(b.high < b.low or b.close <= 0 or b.open <= 0 for b in bars):
        why.append("invalid prices")
    jumps = sum(1 for a, b in zip(recent, recent[1:]) if abs(b.close / a.close - 1) > JUMP)
    if jumps > MAX_JUMPS:
        why.append(f"{jumps} one-day moves over {JUMP:.0%}")
    return why


def main() -> None:
    items = parse_lists()
    fetched: dict[str, object] = {}
    for item in items:
        for symbol in CANDIDATES.get(item["isin"], []):
            if symbol not in fetched:
                fetched[symbol] = fetch(symbol)
                time.sleep(0.4)
    newest = max((r.bars[-1].ts for r in fetched.values() if r), default=None)

    rows, dropped = [], []
    DB.unlink(missing_ok=True)
    con = sqlite3.connect(DB)
    con.execute(
        "CREATE TABLE bars (symbol TEXT NOT NULL, timeframe TEXT NOT NULL, ts INTEGER NOT NULL, open REAL NOT NULL, high REAL NOT NULL, low REAL NOT NULL, close REAL NOT NULL, volume REAL, PRIMARY KEY (symbol, timeframe, ts)) WITHOUT ROWID"
    )
    for item in items:
        options = []
        reasons = []
        for symbol in CANDIDATES.get(item["isin"], []):
            res = fetched.get(symbol)
            if not res:
                reasons.append(f"{symbol}: not found")
                continue
            why = verdict(item, symbol, res, newest)
            if why:
                reasons.append(f"{symbol}: {', '.join(why)}")
            else:
                options.append((len(res.bars), symbol, res))
        if not options:
            dropped.append((item, reasons))
            continue
        _, symbol, res = max(options, key=lambda o: o[0])
        con.executemany(
            "INSERT INTO bars VALUES (?, 'd1', ?, ?, ?, ?, ?, ?)",
            [(symbol, b.ts, b.open, b.high, b.low, b.close, b.volume) for b in res.bars],
        )
        rows.append((symbol, item["name"], item["type"], symbol.rsplit(".", 1)[1], "EUR", item["isin"], len(res.bars)))
    con.commit()
    with OUT.open("w", newline="") as fh:
        w = csv.writer(fh, lineterminator="\n")
        w.writerow(["symbol", "name", "type", "exchange", "currency", "source"])
        for symbol, name, typ, ex, cur, isin, _ in sorted(rows):
            w.writerow([symbol, name, typ, ex, cur, isin])
    for symbol, name, typ, _, _, isin, n in sorted(rows):
        print(f"kept    {typ:5} {symbol:9} {n:5} bars  {name}")
    for item, reasons in dropped:
        print(f"dropped {item['type']:5} {item['isin']} {item['name']}: {'; '.join(reasons) or 'no candidates'}")
    print(f"{len(rows)} kept, {len(dropped)} dropped -> {DB.name}, {OUT.name}")


if __name__ == "__main__":
    main()
