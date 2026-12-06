"""Generate golden fixtures for the JS classifier port from classify_instrument.py.

Dev-time only. Each entry holds seeded random-walk closes, the Python measures,
band points, total weighted points, ``classify().raw`` and points / 16. The
JS raw divides by 16 with a missing measure scoring 0, whereas ``classify()``
drops the missing weight, so both values are recorded.

Run:  uv run python tools/generate_classifier_fixtures.py
"""

from __future__ import annotations

import json
import math
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parent
OUT = REPO / "tests" / "fixtures" / "classifier" / "measures.json"

sys.path.insert(0, str(HERE))
from classify_instrument import BANDS, TREND_WEIGHT, band, classify, measures  # noqa: E402

LENGTHS = (126, 127, 220, 221, 252, 253, 756, 757, 900)
TOTAL_WEIGHT_X2 = 16


def walk(seed: int, count: int) -> list[float]:
    rng = random.Random(seed)
    price, closes = 100.0, []
    for _ in range(count):
        price *= math.exp(rng.gauss(0.0003, 0.02))
        closes.append(price)
    return closes


def entry(length: int) -> dict:
    closes = walk(length, length)
    m = measures(closes) if closes else {}
    band_points = {k: band(m[k], edges) for k, (_, edges) in BANDS.items() if k in m}
    points = sum(BANDS[k][0] * p for k, p in band_points.items())
    if "trend" in m:
        points += TREND_WEIGHT * m["trend"]
    return {
        "length": length,
        "closes": closes,
        "measures": m,
        "bandPoints": band_points,
        "points": points,
        "classifyRaw": classify("X", closes).raw,
        "raw": points / TOTAL_WEIGHT_X2,
    }


def build() -> list[dict]:
    return [entry(n) for n in LENGTHS]


def render(entries: list[dict]) -> str:
    return json.dumps(entries, ensure_ascii=False, indent=1) + "\n"


def main() -> int:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(render(build()), encoding="utf-8")
    print(f"wrote {OUT.relative_to(REPO)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
