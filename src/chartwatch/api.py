"""The dev HTTP surface: the data contract served from SQLite, sync endpoints,
and the static frontend.

Only the sync endpoints can cause network traffic to Yahoo, and only because
the user posted to them. Every ``data/*`` endpoint reads local storage.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict

from . import contract, ma_slope_signals, screener_scores, store
from .catalog import load_catalog, resolve
from .config import TIMEFRAME_ORDER, TIMEFRAMES, WEB_DIR
from .sync import runner


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    store.init_db()
    yield


app = FastAPI(title="chartwatch", version="0.1.0", lifespan=lifespan)


class SyncRequest(BaseModel):
    # Unknown fields are refused rather than dropped: a caller still sending the
    # removed `targets` is working from a contract that no longer exists, and
    # should hear so instead of silently syncing at a depth it did not ask for.
    model_config = ConfigDict(extra="forbid")

    symbols: list[str] | None = None
    full: bool = False


@app.get("/data/meta.json")
def meta() -> dict:
    with store.connect() as conn:
        return contract.build_meta(conn, mode="dev")


@app.get("/data/catalog.json")
def catalog_payload() -> dict:
    instruments = load_catalog()
    with store.connect() as conn:
        return contract.build_catalog(conn, instruments)


@app.get("/data/scan-bars.json")
def scan_bars() -> dict:
    instruments = load_catalog()
    with store.connect() as conn:
        return contract.build_scan_bars(conn, instruments)


@app.get("/data/screener-scores.json")
def screener_scores_payload() -> dict:
    instruments = load_catalog()
    with store.connect() as conn:
        catalog = contract.build_catalog(conn, instruments)
        scan_bars = contract.build_scan_bars(conn, instruments)
        return screener_scores.build_screener_scores(catalog, scan_bars)


_ma_slope_lock = threading.Lock()
_ma_slope_cache: tuple[str | None, dict] | None = None
_last_finished: str | None = None


def reset_ma_slope_cache() -> None:
    global _ma_slope_cache, _last_finished
    with _ma_slope_lock:
        _ma_slope_cache = None
        _last_finished = None


def _sync_epoch() -> str | None:
    # The runner resets finished_utc to None when a run starts, so the last
    # non-None value is kept: only a completed run changes the epoch.
    global _last_finished
    finished = runner.snapshot()["finished_utc"]
    if finished is not None:
        _last_finished = finished
    return _last_finished


@app.get("/data/ma-slope-signals.json")
def ma_slope_signals_payload() -> dict:
    global _ma_slope_cache
    # Held across the build so concurrent requests share one 50 MB computation.
    with _ma_slope_lock:
        epoch = _sync_epoch()
        if _ma_slope_cache is not None and _ma_slope_cache[0] == epoch:
            return _ma_slope_cache[1]
        instruments = load_catalog()
        with store.connect() as conn:
            catalog = contract.build_catalog(conn, instruments)
            closes = contract.build_ma_slope_closes(conn, instruments)
        try:
            payload = ma_slope_signals.build_ma_slope_signals(catalog, closes)
        except RuntimeError as exc:
            raise HTTPException(status_code=500, detail=str(exc)) from exc
        _ma_slope_cache = (epoch, payload)
        return payload


@app.get("/data/candles/{symbol}/{timeframe}.json")
def candles(symbol: str, timeframe: str) -> dict:
    if timeframe not in TIMEFRAMES:
        raise HTTPException(
            status_code=400,
            detail=f"unknown timeframe {timeframe!r}, expected one of {TIMEFRAME_ORDER}",
        )
    instrument = resolve(load_catalog(), symbol)
    if instrument is None:
        raise HTTPException(status_code=404, detail=f"unknown symbol {symbol!r}")
    with store.connect() as conn:
        return contract.build_candles(conn, instrument.ticker, timeframe)


@app.post("/api/sync")
def start_sync(request: SyncRequest) -> dict:
    started = runner.try_start(symbols=request.symbols, full=request.full)
    if not started:
        raise HTTPException(status_code=409, detail="a sync is already running")
    return {"started": True, "status": runner.snapshot()}


@app.get("/api/sync/status")
def sync_status() -> dict:
    return runner.snapshot()


# Mounted last: real routes above always win, so this only serves the frontend
# files (index.html at "/", app.js, styles, indicator modules).
app.mount("/", StaticFiles(directory=WEB_DIR, html=True), name="frontend")
