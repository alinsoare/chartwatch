"""The committed classifier fixture must equal a fresh run of the Python classifier."""

from __future__ import annotations

import importlib.util
import json
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
FIXTURE = REPO / "tests" / "fixtures" / "classifier" / "measures.json"


def _generator():
    spec = importlib.util.spec_from_file_location(
        "generate_classifier_fixtures", REPO / "tools" / "generate_classifier_fixtures.py"
    )
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_fixture_matches_regeneration():
    gen = _generator()
    assert json.loads(FIXTURE.read_text(encoding="utf-8")) == json.loads(gen.render(gen.build()))


def test_fixture_covers_every_history_boundary():
    data = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert [e["length"] for e in data] == [126, 127, 220, 221, 252, 253, 756, 757, 900]
