"""Score instruments from 0 (worst) to 6 (best) on their D1 price path.

Five measures on daily closes, each banded to -2..+2 points and weighted so
the recent period counts most. The weighted points are scaled to a raw value
in -1..+1 and mapped to the score with fixed cut-offs, so an instrument is
scored on its own and not against the rest of a list. 3 is medium.

Prices come from Yahoo Finance through ``chartwatch.fetch.fetch_bars``.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "src"))

from chartwatch.config import TIMEFRAMES  # noqa: E402
from chartwatch.fetch import fetch_bars  # noqa: E402

BARS_6M, BARS_1Y, BARS_3Y = 126, 252, 756
MA_BARS, MA_SHIFT = 200, 21

# (weight, ascending band edges); a value scores -2 plus one point per edge it exceeds.
BANDS = {
    "ret_6m": (3, (-0.20, -0.05, 0.05, 0.20)),
    "ret_1y": (2, (-0.25, -0.08, 0.08, 0.25)),
    "ret_3y_per_year": (1, (-0.15, -0.05, 0.05, 0.15)),
    "from_1y_high": (1, (-0.35, -0.20, -0.10, -0.04)),
}
TREND_WEIGHT = 1
SCORE_CUTS = (-0.7, -0.4, -0.15, 0.15, 0.4, 0.7)

# Calendar days fetched: three years of sessions plus slack for holidays.
FETCH_DAYS = 1200


@dataclass
class Result:
    symbol: str
    score: int | None = None
    raw: float | None = None
    as_of: str | None = None
    bars: int = 0
    ret_6m: float | None = None
    ret_1y: float | None = None
    ret_3y_per_year: float | None = None
    from_1y_high: float | None = None
    trend: int | None = None
    note: str = ""


def band(value: float, edges: tuple[float, ...]) -> int:
    return sum(value > e for e in edges) - 2


def measures(closes: list[float]) -> dict[str, float | int]:
    n, last = len(closes), closes[-1]
    out: dict[str, float | int] = {}
    if n > BARS_6M:
        out["ret_6m"] = last / closes[-BARS_6M - 1] - 1
    if n > BARS_1Y:
        out["ret_1y"] = last / closes[-BARS_1Y - 1] - 1
        out["from_1y_high"] = last / max(closes[-BARS_1Y - 1 :]) - 1
    if n > BARS_3Y:
        out["ret_3y_per_year"] = (last / closes[-BARS_3Y - 1]) ** (1 / 3) - 1
    if n >= MA_BARS + MA_SHIFT:
        ma = sum(closes[-MA_BARS:]) / MA_BARS
        ma_before = sum(closes[-MA_BARS - MA_SHIFT : -MA_SHIFT]) / MA_BARS
        out["trend"] = (1 if last > ma else -1) + (1 if ma > ma_before else -1)
    return out


def classify(symbol: str, closes: list[float], as_of: str | None = None) -> Result:
    res = Result(symbol=symbol, as_of=as_of, bars=len(closes))
    if len(closes) <= BARS_6M:
        res.note = f"needs more than {BARS_6M} daily bars"
        return res
    m = measures(closes)
    points = weight_sum = 0
    for key, (weight, edges) in BANDS.items():
        if key in m:
            points += weight * band(m[key], edges)
            weight_sum += weight
    if "trend" in m:
        points += TREND_WEIGHT * m["trend"]
        weight_sum += TREND_WEIGHT
    res.raw = points / (2 * weight_sum)
    res.score = sum(res.raw >= c for c in SCORE_CUTS)
    for key, value in m.items():
        setattr(res, key, value)
    missing = [k for k in (*BANDS, "trend") if k not in m]
    if missing:
        res.note = "short history, scored without " + ", ".join(missing)
    return res


def yahoo_symbol(symbol: str) -> str:
    return symbol[:-3] if symbol.upper().endswith(".US") else symbol


def fetch_closes(symbol: str, end: datetime) -> tuple[list[float], str | None, str | None]:
    r = fetch_bars(yahoo_symbol(symbol), TIMEFRAMES["d1"], end - timedelta(days=FETCH_DAYS), end)
    if r.error or not r.bars:
        return [], None, r.error or "no bars"
    last_day = datetime.fromtimestamp(r.bars[-1].ts, UTC).date().isoformat()
    return [b.close for b in r.bars], last_day, None


def read_symbols(path: Path) -> list[str]:
    with path.open(newline="", encoding="utf-8") as fh:
        return [row["symbol"].strip() for row in csv.DictReader(fh) if row.get("symbol", "").strip()]


def pct(value: float | None) -> str:
    return "–" if value is None else f"{value:+.0%}"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("symbols", nargs="*", help="Yahoo tickers; a .US suffix is dropped")
    ap.add_argument("--file", type=Path, help="CSV with a 'symbol' column")
    ap.add_argument("--as-of", help="score as of this date (YYYY-MM-DD), default today")
    ap.add_argument("--json", action="store_true", help="print JSON")
    args = ap.parse_args()

    symbols = list(args.symbols) + (read_symbols(args.file) if args.file else [])
    if not symbols:
        ap.error("give at least one symbol or --file")
    if args.as_of:
        end = datetime.strptime(args.as_of, "%Y-%m-%d").replace(tzinfo=UTC) + timedelta(days=1)
    else:
        end = datetime.now(UTC)

    results = []
    for sym in dict.fromkeys(symbols):
        closes, last_day, error = fetch_closes(sym, end)
        res = classify(sym, closes, last_day) if not error else Result(symbol=sym, note=error)
        results.append(res)

    if args.json:
        print(json.dumps([asdict(r) for r in results], ensure_ascii=False, indent=1))
        return 0
    results.sort(key=lambda r: (r.raw is None, -(r.raw or 0)))
    print(f"{'symbol':<12}{'score':>5}{'raw':>7}{'6m':>7}{'1y':>7}{'3y/y':>7}{'hi1y':>7}{'trend':>6}  as of       note")
    for r in results:
        score = "–" if r.score is None else str(r.score)
        raw = "–" if r.raw is None else f"{r.raw:+.2f}"
        trend = "–" if r.trend is None else f"{r.trend:+d}"
        print(
            f"{r.symbol:<12}{score:>5}{raw:>7}{pct(r.ret_6m):>7}{pct(r.ret_1y):>7}"
            f"{pct(r.ret_3y_per_year):>7}{pct(r.from_1y_high):>7}{trend:>6}  {r.as_of or '–':<10}  {r.note}"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
