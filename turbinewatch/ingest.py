"""Read the yearly Kelmarsh zip files (Zenodo 16807551) into tidy tables."""

import io
import re
import zipfile
from pathlib import Path

import pandas as pd

from .signals import COLUMNS, TIME


def header_line(archive: zipfile.ZipFile, name: str, start: str) -> int:
    with archive.open(name) as handle:
        for number, line in enumerate(io.TextIOWrapper(handle, "utf-8")):
            if line.startswith(start):
                return number
    raise ValueError(f"no header in {name}")


def turbine_number(name: str) -> int:
    return int(re.search(r"Kelmarsh_(\d)_", name).group(1))


def readings(path: Path, turbine: int) -> pd.DataFrame:
    """Ten minute readings for one turbine."""
    with zipfile.ZipFile(path) as archive:
        name = next(
            n for n in archive.namelist() if n.startswith("Turbine_Data") and turbine_number(n) == turbine
        )
        skip = header_line(archive, name, TIME)
        with archive.open(name) as handle:
            frame = pd.read_csv(
                handle, skiprows=skip, usecols=[TIME, *COLUMNS], dtype_backend="numpy_nullable"
            )
    frame = frame.rename(columns={TIME: "time", **COLUMNS})
    frame["time"] = pd.to_datetime(frame["time"], utc=True)
    return frame.set_index("time").astype("float32")


def events(path: Path) -> pd.DataFrame:
    """The status log of every turbine."""
    tables = []
    with zipfile.ZipFile(path) as archive:
        for name in sorted(n for n in archive.namelist() if n.startswith("Status")):
            skip = header_line(archive, name, "Timestamp start")
            with archive.open(name) as handle:
                table = pd.read_csv(handle, skiprows=skip)
            table["turbine"] = turbine_number(name)
            tables.append(table)
    log = pd.concat(tables, ignore_index=True)
    log["start"] = pd.to_datetime(log["Timestamp start"], utc=True, errors="coerce")
    log["end"] = pd.to_datetime(log["Timestamp end"], utc=True, errors="coerce")
    return log.dropna(subset=["start"])
