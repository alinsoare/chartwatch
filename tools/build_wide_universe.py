#!/usr/bin/env python3
"""Build tools/universes/wide-eur-usd.csv from every symbol with daily bars in the local databases.

Currency, type and name come from Yahoo Finance only (history metadata, ISIN). Run with the project venv:
  .venv/bin/python tools/build_wide_universe.py [--cache path.json]
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sqlite3
import time
from pathlib import Path

import yfinance as yf

ROOT = Path(__file__).resolve().parent.parent
DBS = [ROOT / "data" / "universe-100.db", ROOT / "data" / "market.db"]
OUT = ROOT / "tools" / "universes" / "wide-eur-usd.csv"
MIN_BARS = 750
CURRENCIES = {"EUR", "USD"}
TYPES = {"EQUITY": "STOCK", "ETF": "ETF"}
LEVERAGED = re.compile(r"leveraged|inverse|\bshort\b|\b[2-9]x\b|ultra", re.I)
# The local databases use country suffixes Yahoo does not know.
YAHOO_SUFFIX = {"US": "", "UK": "L", "FR": "PA", "BE": "BR", "ES": "MC", "NL": "AS", "FI": "HE", "SE": "ST", "NO": "OL"}
# Same underlying listed on several venues: keep the first of these suffixes.
VENUE_ORDER = [".DE", ".F", ".PA", ".AS", ".MI", ".MC", ".L", ""]


def local_symbols() -> list[str]:
    seen: dict[str, int] = {}
    for db in DBS:
        con = sqlite3.connect(db)
        for sym, n in con.execute("select symbol, count(*) from bars where timeframe = 'd1' group by symbol"):
            seen[sym] = max(seen.get(sym, 0), n)
    return sorted(s for s, n in seen.items() if n >= MIN_BARS)


def yahoo_symbol(symbol: str) -> str:
    base, _, suffix = symbol.rpartition(".")
    if base and suffix in YAHOO_SUFFIX:
        return base + ("." + YAHOO_SUFFIX[suffix] if YAHOO_SUFFIX[suffix] else "")
    return symbol


def lookup(symbol: str) -> dict:
    for attempt in range(4):
        try:
            t = yf.Ticker(yahoo_symbol(symbol))
            meta = t.get_history_metadata() or {}
            isin = None
            try:
                isin = t.isin
            except Exception:
                pass
            return {
                "currency": meta.get("currency"),
                "type": meta.get("instrumentType"),
                "exchange": meta.get("fullExchangeName") or meta.get("exchangeName"),
                "name": meta.get("longName") or meta.get("shortName"),
                "isin": isin if isin and isin != "-" else None,
            }
        except Exception as exc:  # Yahoo rate limits and delistings both surface as exceptions
            if attempt == 3:
                return {"error": f"{type(exc).__name__}: {exc}"}
            time.sleep(2 * 2**attempt)
    return {"error": "unreachable"}


def venue_rank(symbol: str) -> int:
    suffix = "." + symbol.rsplit(".", 1)[1] if "." in symbol else ""
    return VENUE_ORDER.index(suffix) if suffix in VENUE_ORDER else len(VENUE_ORDER)


def name_key(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", re.sub(r"\b(inc|corp|corporation|ltd|plc|sa|se|ag|nv|class [a-z]|ucits|etf|acc|dist)\b", "", name.lower()))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=str(ROOT / "data" / "wide_universe_yahoo.json"))
    args = ap.parse_args()
    cache_path = Path(args.cache)
    cache = json.loads(cache_path.read_text()) if cache_path.exists() else {}

    symbols = local_symbols()
    for i, sym in enumerate(symbols):
        if sym in cache and "error" not in cache[sym]:
            continue
        cache[sym] = lookup(sym)
        if i % 25 == 0:
            cache_path.write_text(json.dumps(cache, indent=1, ensure_ascii=False))
            time.sleep(1)
    cache_path.write_text(json.dumps(cache, indent=1, ensure_ascii=False))

    stats = {"symbols": len(symbols), "lookup failed": 0, "other currency": 0, "other type": 0, "leveraged": 0, "duplicates": 0}
    candidates: list[tuple[str, dict]] = []
    for sym in symbols:
        info = cache[sym]
        if "error" in info or not info.get("currency"):
            stats["lookup failed"] += 1
            continue
        if info["currency"] not in CURRENCIES:
            stats["other currency"] += 1
            continue
        if info["type"] not in TYPES:
            stats["other type"] += 1
            continue
        if LEVERAGED.search(info.get("name") or ""):
            stats["leveraged"] += 1
            continue
        candidates.append((sym, info))

    seen: set[str] = set()
    kept: list[tuple[str, dict]] = []
    for sym, info in sorted(candidates, key=lambda c: (venue_rank(c[0]), c[0])):
        keys = {"name:" + name_key(info.get("name") or sym)} | ({info["isin"]} if info["isin"] else set())
        if keys & seen:
            stats["duplicates"] += 1
            continue
        seen |= keys
        kept.append((sym, info))

    rows = sorted(kept, key=lambda r: r[0])
    with OUT.open("w", newline="") as fh:
        w = csv.writer(fh, lineterminator="\n")
        w.writerow(["symbol", "name", "type", "exchange", "currency", "source"])
        for sym, info in rows:
            w.writerow([sym, info["name"], TYPES[info["type"]], info["exchange"], info["currency"], "yfinance"])
    stats["written"] = len(rows)
    print(json.dumps(stats))


if __name__ == "__main__":
    main()
