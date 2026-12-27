"""Fetch Yahoo D1 OHLC for the instruments of tools/high_low_bands_backtest.mjs.

Usage: uv run --with yfinance python tools/fetch_d1_ohlc.py <out.json> <end-exclusive YYYY-MM-DD> SYMBOL...
"""

import json
import sys

import yfinance as yf


def main() -> None:
    out_path, end, *symbols = sys.argv[1:]
    out = {}
    for symbol in symbols:
        # Unadjusted closes, matching the closes embedded in docs/backtests/ma-slope-portfolio.html.
        df = yf.download(symbol, start="1990-01-01", end=end, interval="1d", auto_adjust=False, progress=False, actions=False)
        if df.empty:
            print("no data", symbol, file=sys.stderr)
            continue
        if hasattr(df.columns, "levels"):
            df.columns = df.columns.get_level_values(0)
        df = df.dropna(subset=["Open", "High", "Low", "Close"])
        out[symbol] = {
            "d": [i.strftime("%Y-%m-%d") for i in df.index],
            **{k: df[col].round(6).tolist() for k, col in (("o", "Open"), ("h", "High"), ("l", "Low"), ("c", "Close"))},
        }
        print(symbol, len(df), out[symbol]["d"][0], out[symbol]["d"][-1])
    with open(out_path, "w") as f:
        json.dump(out, f)


if __name__ == "__main__":
    main()
