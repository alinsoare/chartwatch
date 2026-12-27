"""Build ``data/ma-slope-signals.json`` by invoking the Node signals script.

The script imports the same shared computation the MA slope indicator uses, so
the sidebar signal and the chart marker cannot drift.
"""

from __future__ import annotations

import json
import subprocess
import tempfile
from pathlib import Path

from .config import ROOT

BUILD_SCRIPT = ROOT / "scripts" / "build-ma-slope-signals.mjs"
SCRIPT_NAME = "build-ma-slope-signals.mjs"


def build_ma_slope_signals(catalog: dict, closes: dict) -> dict:
    """Return the signals payload for the given catalog and full-history closes dicts."""
    if not BUILD_SCRIPT.is_file():
        raise RuntimeError(f"{SCRIPT_NAME} not found: {BUILD_SCRIPT}")

    with tempfile.TemporaryDirectory() as tmpdir:
        catalog_path = Path(tmpdir) / "catalog.json"
        closes_path = Path(tmpdir) / "closes.json"
        catalog_path.write_text(json.dumps(catalog, separators=(",", ":")), encoding="utf-8")
        closes_path.write_text(json.dumps(closes, separators=(",", ":")), encoding="utf-8")

        try:
            result = subprocess.run(
                ["node", str(BUILD_SCRIPT), str(catalog_path), str(closes_path)],
                capture_output=True,
                text=True,
                check=False,
            )
        except FileNotFoundError:
            raise RuntimeError(
                f"node is required to build the signals artifact ({SCRIPT_NAME}) "
                "but was not found on PATH"
            ) from None

        if result.returncode != 0:
            detail = (result.stderr or result.stdout or "").strip()
            raise RuntimeError(
                f"{SCRIPT_NAME} failed (exit {result.returncode})"
                + (f": {detail}" if detail else "")
            )

        try:
            return json.loads(result.stdout)
        except json.JSONDecodeError as exc:
            raise RuntimeError(f"{SCRIPT_NAME} returned invalid JSON: {exc}") from exc
