"""Where the replay comes from: TimescaleDB when DATABASE_URL is set, otherwise the files in recordings/."""

import csv
import json
import os
from pathlib import Path

import pandas as pd

from .signals import COLUMNS, TEMPERATURES

RECORDINGS = Path(__file__).resolve().parent.parent / "recordings"
CHANNELS = [*COLUMNS.values(), *(f"expected_{name}" for name in TEMPERATURES.values())]


def turbines() -> list[dict]:
    with (RECORDINGS / "turbines.csv").open(encoding="utf-8-sig") as handle:
        return [
            {
                "id": number,
                "name": row["Title"],
                "latitude": float(row["Latitude"]),
                "longitude": float(row["Longitude"]),
                "elevation": float(row["Elevation (m)"]),
                "hub_height": float(row["Hub Height (m)"]),
                "rotor_diameter": float(row["Rotor Diameter (m)"]),
                "rated_kw": float(row["Rated power (kW)"]),
            }
            for number, row in enumerate(csv.DictReader(handle), start=1)
        ]


def summary() -> dict:
    return json.loads((RECORDINGS / "summary.json").read_text())


def replay_frame() -> pd.DataFrame:
    frame = pd.read_csv(RECORDINGS / "replay.csv.gz", parse_dates=["time"])
    return frame.reindex(columns=["time", "turbine", *CHANNELS])


class Files:
    name = "files"

    def frame(self) -> pd.DataFrame:
        return replay_frame()


class Timescale:
    name = "timescaledb"

    def __init__(self, url: str):
        self.url = url

    def frame(self) -> pd.DataFrame:
        import psycopg

        columns = ", ".join(["time", "turbine", *CHANNELS])
        with psycopg.connect(self.url) as connection:
            rows = connection.execute(f"select {columns} from scada order by turbine, time").fetchall()
        return pd.DataFrame(rows, columns=["time", "turbine", *CHANNELS])


def choose():
    url = os.environ.get("DATABASE_URL")
    return Timescale(url) if url else Files()


def series(frame: pd.DataFrame) -> dict:
    """Columns per turbine on one shared clock, with gaps as null."""
    clock = sorted(frame["time"].unique())
    out = {}
    for turbine, part in frame.groupby("turbine"):
        part = part.set_index("time").reindex(clock)
        out[int(turbine)] = {
            name: [None if pd.isna(v) else round(float(v), 1) for v in part[name]] for name in CHANNELS
        }
    return {"times": [pd.Timestamp(t).strftime("%Y-%m-%dT%H:%M:%SZ") for t in clock], "turbines": out}
