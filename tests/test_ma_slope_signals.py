"""MA slope signals artifact: dev endpoint and export build the same file from full history."""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from chartwatch import api, contract, ma_slope_signals, store
from chartwatch.export import export_site
from chartwatch.store import Bar

D1_START = 1_500_000_000
D1_STEP = 86_400
FLAT_BARS = 1600
TAIL_BARS = 600
D1_FIELDS = {"status", "time", "bars", "close", "close_time", "sell", "recent_buys"}
NULL_FACTS = {"bars": None, "close": None, "close_time": None, "sell": None, "recent_buys": []}


def _bars(closes, start=D1_START, step=D1_STEP):
    return [
        Bar(ts=start + i * step, open=c, high=c, low=c, close=c, volume=1.0)
        for i, c in enumerate(closes)
    ]


def _long_series():
    return [100.0] * FLAT_BARS + [101.0, 102.0, 103.0, 104.0, 105.0] + [105.0] * TAIL_BARS


@pytest.fixture
def db(monkeypatch, tmp_path, fixture_catalog):
    path = tmp_path / "market.db"
    monkeypatch.setattr(store, "DB_PATH", path)
    store.init_db(path)
    return path


@pytest.fixture
def seeded(db):
    with store.connect() as conn:
        store.upsert_bars(conn, "ABEA.DE", "d1", _bars(_long_series()))
        store.upsert_bars(conn, "ABEA.DE", "h1", _bars([1.0] * 10, step=3600))
    return db


@pytest.fixture
def client(db):
    with TestClient(api.app) as test_client:
        yield test_client


def _failing_script(tmp_path, body):
    script = tmp_path / "fake.mjs"
    script.write_text(body, encoding="utf-8")
    return script


def test_closes_hold_full_history_for_enabled_only(seeded):
    from chartwatch.catalog import load_catalog

    instruments = load_catalog()
    with store.connect() as conn:
        closes = contract.build_ma_slope_closes(conn, instruments)
    enabled = {i.ticker for i in instruments if i.enabled}
    assert set(closes["symbols"]) == enabled
    d1 = closes["symbols"]["ABEA.DE"]["d1"]
    assert len(d1) == len(_long_series()) > contract.SCAN_BAR_CAP
    assert d1[0] == {"t": D1_START, "c": 100.0}
    assert len(closes["symbols"]["ABEA.DE"]["h1"]) == 10


def test_dev_and_export_match_and_use_full_history(seeded, client, tmp_path):
    out = tmp_path / "dist"
    export_site(out)
    exported = json.loads((out / "data" / "ma-slope-signals.json").read_text())
    dev = client.get("/data/ma-slope-signals.json").json()
    catalog = json.loads((out / "data" / "catalog.json").read_text())

    assert exported["generated_utc"] == catalog["generated_utc"]
    assert exported["signal_model_version"] == 2
    assert (exported["buy_min_bars"], exported["sell_min_bars"], exported["recent_buy_bars"]) == (
        1505,
        73,
        20,
    )
    exported.pop("generated_utc")
    dev.pop("generated_utc")
    assert exported == dev

    entry = exported["symbols"]["ABEA.DE"]
    assert entry["d1"]["status"] == "buy"
    cutoff = D1_START + (len(_long_series()) - contract.SCAN_BAR_CAP) * D1_STEP
    assert D1_START + FLAT_BARS * D1_STEP <= entry["d1"]["time"] < cutoff
    assert set(entry["d1"]) == D1_FIELDS
    n = len(_long_series())
    assert entry["d1"]["bars"] == n
    assert entry["d1"]["close"] == 105.0
    assert entry["d1"]["close_time"] == D1_START + (n - 2) * D1_STEP
    assert entry["d1"]["sell"] is False
    assert entry["d1"]["recent_buys"] == []
    assert entry["h1"] == {"status": "insufficient-history", "time": None}
    assert exported["symbols"]["GLD"]["d1"] == {
        "status": "not-screened",
        "time": None,
        **NULL_FACTS,
    }


def test_empty_store_exports(db, tmp_path):
    out = tmp_path / "dist"
    export_site(out)
    data = json.loads((out / "data" / "ma-slope-signals.json").read_text())
    catalog = json.loads((out / "data" / "catalog.json").read_text())
    assert set(data["symbols"]) == {s["ticker"] for s in catalog["symbols"]}
    for entry in catalog["symbols"]:
        want = "insufficient-history" if entry["enabled"] else "not-screened"
        got = data["symbols"][entry["ticker"]]
        assert got["h1"] == {"status": want, "time": None}
        facts = {**NULL_FACTS, "bars": 0} if entry["enabled"] else NULL_FACTS
        assert got["d1"] == {"status": want, "time": None, **facts}


def test_export_leaves_store_unchanged(seeded, tmp_path):
    with store.connect() as conn:
        before = (store.bar_counts(conn), store.get_sync_state(conn))
    export_site(tmp_path / "dist")
    with store.connect() as conn:
        after = (store.bar_counts(conn), store.get_sync_state(conn))
    assert before == after


def test_missing_node_names_script_and_writes_nothing(db, tmp_path, monkeypatch):
    from chartwatch import screener_scores

    monkeypatch.setattr(screener_scores, "build_screener_scores", lambda c, s: {"symbols": {}})
    monkeypatch.setenv("PATH", "")
    out = tmp_path / "dist"
    with pytest.raises(RuntimeError, match=r"build-ma-slope-signals\.mjs") as err:
        export_site(out)
    assert "node" in str(err.value)
    assert not (out / "data" / "ma-slope-signals.json").exists()
    assert not (out / "data" / "candles").exists()


def test_missing_node_error_text(monkeypatch):
    monkeypatch.setenv("PATH", "")
    with pytest.raises(RuntimeError, match=r"build-ma-slope-signals\.mjs.*not found on PATH|node is required .*build-ma-slope-signals\.mjs.*not found"):
        ma_slope_signals.build_ma_slope_signals({"symbols": []}, {"symbols": {}})


def test_failing_script_error_and_no_file(db, tmp_path, monkeypatch):
    script = _failing_script(tmp_path, 'console.error("boom"); process.exit(1);\n')
    monkeypatch.setattr(ma_slope_signals, "BUILD_SCRIPT", script)
    out = tmp_path / "dist"
    with pytest.raises(RuntimeError) as err:
        export_site(out)
    message = str(err.value)
    assert "fake.mjs" in message or "build-ma-slope-signals.mjs" in message
    assert "exit 1" in message and "boom" in message
    assert not (out / "data" / "ma-slope-signals.json").exists()
    assert not (out / "data" / "candles").exists()
    assert (out / "data" / "screener-scores.json").is_file()


def test_script_name_in_failure_messages(monkeypatch, tmp_path):
    real = ma_slope_signals.BUILD_SCRIPT
    assert real.name == "build-ma-slope-signals.mjs"
    # Failure messages name the real script regardless of the path executed.
    monkeypatch.setattr(
        ma_slope_signals, "BUILD_SCRIPT", _failing_script(tmp_path, "process.exit(1);\n")
    )
    with pytest.raises(RuntimeError, match=r"build-ma-slope-signals\.mjs failed \(exit 1\)"):
        ma_slope_signals.build_ma_slope_signals({"symbols": []}, {"symbols": {}})


def test_invalid_json_output(monkeypatch, tmp_path):
    monkeypatch.setattr(
        ma_slope_signals, "BUILD_SCRIPT", _failing_script(tmp_path, 'console.log("nope");\n')
    )
    with pytest.raises(RuntimeError, match=r"build-ma-slope-signals\.mjs returned invalid JSON"):
        ma_slope_signals.build_ma_slope_signals({"symbols": []}, {"symbols": {}})


def test_rerun_after_failed_export_is_complete(seeded, tmp_path, monkeypatch):
    out = tmp_path / "dist"
    real = ma_slope_signals.BUILD_SCRIPT
    monkeypatch.setattr(
        ma_slope_signals, "BUILD_SCRIPT", _failing_script(tmp_path, "process.exit(1);\n")
    )
    with pytest.raises(RuntimeError):
        export_site(out)
    monkeypatch.setattr(ma_slope_signals, "BUILD_SCRIPT", real)
    export_site(out)
    assert (out / "data" / "ma-slope-signals.json").is_file()
    assert (out / "data" / "candles" / "ABEA.DE" / "d1.json").is_file()


def test_dev_failure_is_500_naming_script_others_load(seeded, client, tmp_path, monkeypatch):
    monkeypatch.setattr(
        ma_slope_signals, "BUILD_SCRIPT", _failing_script(tmp_path, "process.exit(1);\n")
    )
    response = client.get("/data/ma-slope-signals.json")
    assert response.status_code == 500
    assert "build-ma-slope-signals.mjs" in response.json()["detail"]
    assert client.get("/data/catalog.json").status_code == 200
    assert client.get("/data/candles/ABEA.DE/d1.json").status_code == 200


@pytest.fixture(autouse=True)
def _fresh_cache():
    api.reset_ma_slope_cache()
    yield
    api.reset_ma_slope_cache()


@pytest.fixture
def counted(seeded, client, monkeypatch):
    calls = {"closes": 0, "build": 0, "fail": False}
    real_closes = contract.build_ma_slope_closes

    def closes(conn, instruments):
        calls["closes"] += 1
        return real_closes(conn, instruments)

    def build(catalog, closes_):
        calls["build"] += 1
        if calls["fail"]:
            raise RuntimeError("build-ma-slope-signals.mjs failed")
        return {"generated_utc": catalog["generated_utc"], "n": calls["build"]}

    monkeypatch.setattr(contract, "build_ma_slope_closes", closes)
    monkeypatch.setattr(ma_slope_signals, "build_ma_slope_signals", build)
    return calls


def _complete_sync(monkeypatch, stamp="2026-01-01T00:00:00"):
    from chartwatch.sync import SyncProgress, runner

    monkeypatch.setattr(runner, "_completed_runs", runner.completed_runs + 1)
    monkeypatch.setattr(runner, "_progress", SyncProgress(started_utc=stamp, finished_utc=stamp))


def test_dev_artifact_computed_once_without_sync(counted, client):
    first = client.get("/data/ma-slope-signals.json")
    second = client.get("/data/ma-slope-signals.json")
    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    assert counted["build"] == 1
    assert counted["closes"] == 1


def test_completed_sync_between_requests_recomputes(counted, client, monkeypatch):
    first = client.get("/data/ma-slope-signals.json")
    _complete_sync(monkeypatch, "2026-01-01T00:00:0")
    second = client.get("/data/ma-slope-signals.json")
    assert (first.json()["n"], second.json()["n"]) == (1, 2)
    third = client.get("/data/ma-slope-signals.json")
    assert third.json()["n"] == 2
    assert counted["build"] == 2


def test_failed_build_is_not_cached(counted, client):
    counted["fail"] = True
    assert client.get("/data/ma-slope-signals.json").status_code == 500
    assert client.get("/data/ma-slope-signals.json").status_code == 500
    assert counted["build"] == 2
    counted["fail"] = False
    ok = client.get("/data/ma-slope-signals.json")
    assert ok.status_code == 200
    assert client.get("/data/ma-slope-signals.json").json() == ok.json()
    assert counted["build"] == 3


def test_sync_completing_during_build_recomputes_next_request(counted, client, monkeypatch):
    real = ma_slope_signals.build_ma_slope_signals

    def build_then_sync(catalog, closes_):
        result = real(catalog, closes_)
        _complete_sync(monkeypatch, "2026-02-01T00:00:0")
        return result

    monkeypatch.setattr(ma_slope_signals, "build_ma_slope_signals", build_then_sync)
    client.get("/data/ma-slope-signals.json")
    monkeypatch.setattr(ma_slope_signals, "build_ma_slope_signals", real)
    client.get("/data/ma-slope-signals.json")
    assert counted["build"] == 2
    client.get("/data/ma-slope-signals.json")
    assert counted["build"] == 2


def test_started_but_unfinished_sync_keeps_cache_until_it_completes(counted, client, monkeypatch):
    from chartwatch.sync import SyncProgress, runner

    client.get("/data/ma-slope-signals.json")
    monkeypatch.setattr(
        runner, "_progress", SyncProgress(running=True, started_utc="2026-03-01T00:00:00")
    )
    client.get("/data/ma-slope-signals.json")
    assert (counted["build"], counted["closes"]) == (1, 1)
    _complete_sync(monkeypatch, "2026-03-01T00:00:0")
    client.get("/data/ma-slope-signals.json")
    assert (counted["build"], counted["closes"]) == (2, 2)


def test_new_bars_after_completed_sync_reach_the_second_build(seeded, client, monkeypatch):
    seen = []

    def build(catalog, closes_):
        seen.append(closes_)
        return {"generated_utc": catalog["generated_utc"]}

    monkeypatch.setattr(ma_slope_signals, "build_ma_slope_signals", build)
    client.get("/data/ma-slope-signals.json")
    last = D1_START + len(_long_series()) * D1_STEP
    with store.connect() as conn:
        store.upsert_bars(conn, "ABEA.DE", "d1", _bars([777.0], start=last))
    _complete_sync(monkeypatch, "2026-04-01T00:00:0")
    client.get("/data/ma-slope-signals.json")
    assert len(seen) == 2
    assert "777.0" not in json.dumps(seen[0])
    assert "777.0" in json.dumps(seen[1])


def test_run_completing_then_next_run_starting_still_recomputes(counted, client, monkeypatch):
    from chartwatch.sync import SyncProgress, runner

    client.get("/data/ma-slope-signals.json")
    _complete_sync(monkeypatch, "2026-05-01T00:00:00")
    client.get("/data/ma-slope-signals.json")
    _complete_sync(monkeypatch, "2026-05-01T00:00:01")
    monkeypatch.setattr(
        runner, "_progress", SyncProgress(running=True, started_utc="2026-05-01T00:00:02")
    )
    client.get("/data/ma-slope-signals.json")
    assert counted["closes"] == 3


def test_two_completions_in_the_same_second_recompute(counted, client, monkeypatch):
    client.get("/data/ma-slope-signals.json")
    _complete_sync(monkeypatch, "2026-06-01T00:00:00")
    client.get("/data/ma-slope-signals.json")
    _complete_sync(monkeypatch, "2026-06-01T00:00:00")
    client.get("/data/ma-slope-signals.json")
    assert counted["closes"] == 3


def test_runner_counts_completed_runs(db):
    from chartwatch.sync import SyncRunner

    r = SyncRunner()
    seen = []
    r._sync_symbol = lambda instrument, *, full, result: seen.append(r.completed_runs)
    assert r.completed_runs == 0
    r.run(symbols=["ABEA.DE"])
    assert seen == [0]
    assert r.completed_runs == 1
    r.run(symbols=["ABEA.DE"])
    assert seen == [0, 1]
    assert r.completed_runs == 2
    assert "completed_runs" not in r.snapshot()


def test_real_run_invalidates_only_when_it_finishes(counted, client, monkeypatch):
    from chartwatch.sync import runner

    mid_run = []

    def sync_symbol(instrument, *, full, result):
        mid_run.append(client.get("/data/ma-slope-signals.json").json()["n"])

    monkeypatch.setattr(runner, "_sync_symbol", sync_symbol)
    client.get("/data/ma-slope-signals.json")
    runner.run(symbols=["ABEA.DE"])
    assert mid_run == [1]
    assert counted["build"] == 1
    assert client.get("/data/ma-slope-signals.json").json()["n"] == 2
    assert counted["build"] == 2
