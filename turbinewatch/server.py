"""API for the hillside view."""

from functools import lru_cache
from pathlib import Path

import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles

from . import store

app = FastAPI(title="TurbineWatch")
app.add_middleware(GZipMiddleware, minimum_size=2000)


@app.get("/api/farm")
def farm() -> dict:
    return {**store.summary(), "turbines": store.turbines(), "source": store.choose().name}


@lru_cache(maxsize=1)
def frames_payload() -> dict:
    return store.series(store.choose().frame())


@app.get("/api/frames")
def frames() -> dict:
    return frames_payload()


@lru_cache(maxsize=1)
def daily_table() -> pd.DataFrame:
    return pd.read_csv(store.RECORDINGS / "daily_excess.csv.gz")


@app.get("/api/daily/{turbine}")
def daily(turbine: int) -> dict:
    """A year of daily degrees above expectation for one turbine."""
    part = daily_table()
    part = part[part["turbine"] == turbine]
    if part.empty:
        raise HTTPException(404, "unknown turbine")
    return {
        "days": [day[:10] for day in part["time"]],
        "excess": {
            name: [None if pd.isna(v) else float(v) for v in part[name]]
            for name in store.TEMPERATURES.values()
            if name in part
        },
    }


WEB = Path(__file__).resolve().parent.parent / "web" / "dist"
if WEB.exists():
    app.mount("/", StaticFiles(directory=WEB, html=True), name="web")
