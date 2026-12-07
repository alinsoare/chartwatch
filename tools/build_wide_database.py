#!/usr/bin/env python3
"""Merge the daily bars of tools/universes/wide-eur-usd.csv into one database, data/wide-eur-usd.db.

The symbols are split across data/universe-100.db and data/market.db and the backtest tools read a single
--db. universe-100.db goes first, so it wins on a shared timestamp; market.db only fills missing days and
symbols. Run: python3 tools/build_wide_database.py [--out path.db]
"""

from __future__ import annotations

import argparse
import csv
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCES = [ROOT / "data" / "universe-100.db", ROOT / "data" / "market.db"]
LIST = ROOT / "tools" / "universes" / "wide-eur-usd.csv"

SCHEMA = """CREATE TABLE bars (
    symbol    TEXT NOT NULL,
    timeframe TEXT NOT NULL,
    ts        INTEGER NOT NULL,
    open      REAL NOT NULL,
    high      REAL NOT NULL,
    low       REAL NOT NULL,
    close     REAL NOT NULL,
    volume    REAL,
    PRIMARY KEY (symbol, timeframe, ts)
) WITHOUT ROWID"""


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "data" / "wide-eur-usd.db"))
    out = Path(ap.parse_args().out)
    symbols = [row["symbol"] for row in csv.DictReader(LIST.open())]
    out.unlink(missing_ok=True)
    dest = sqlite3.connect(out)
    dest.execute(SCHEMA)
    for source in SOURCES:
        src = sqlite3.connect(source)
        added = 0
        for symbol in symbols:
            rows = src.execute(
                "select symbol, timeframe, ts, open, high, low, close, volume from bars where timeframe = 'd1' and symbol = ?",
                (symbol,),
            ).fetchall()
            before = dest.total_changes
            dest.executemany("insert or ignore into bars values (?, ?, ?, ?, ?, ?, ?, ?)", rows)
            added += dest.total_changes - before
        print(f"{source.name}: {added} bars added")
    dest.commit()
    n, rows = dest.execute("select count(distinct symbol), count(*) from bars").fetchone()
    print(f"{out}: {n} symbols, {rows} bars")
    missing = set(symbols) - {s for (s,) in dest.execute("select distinct symbol from bars")}
    if missing:
        raise SystemExit(f"no bars for {sorted(missing)}")


if __name__ == "__main__":
    main()
