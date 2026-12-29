"""Load the replay into TimescaleDB: python -m turbinewatch.db"""

import os
import time

import pandas as pd
import psycopg

from .store import CHANNELS, replay_frame, summary


def connect(url: str, attempts: int = 30):
    for _ in range(attempts - 1):
        try:
            return psycopg.connect(url)
        except psycopg.OperationalError:
            time.sleep(2)
    return psycopg.connect(url)


def load(url: str) -> int:
    frame = replay_frame()
    channels = ", ".join(f"{name} real" for name in CHANNELS)
    columns = ", ".join(["time", "turbine", *CHANNELS])
    with connect(url) as connection:
        connection.execute("create extension if not exists timescaledb")
        connection.execute("drop table if exists scada, alert")
        connection.execute(
            f"create table scada (time timestamptz not null, turbine int not null, {channels})"
        )
        connection.execute("select create_hypertable('scada', 'time')")
        with connection.cursor().copy(f"copy scada ({columns}) from stdin") as copy:
            for row in frame.itertuples(index=False):
                copy.write_row([None if pd.isna(v) else v for v in row])
        connection.execute(
            "create table alert "
            "(time timestamptz not null, turbine int, component text, peak real, logged text)"
        )
        for alert in summary()["alerts"]:
            connection.execute(
                "insert into alert values (%s, %s, %s, %s, %s)",
                (
                    alert["raised"],
                    alert["turbine"],
                    alert["signal"],
                    alert["peak"],
                    (alert["logged"] or {}).get("message"),
                ),
            )
    return len(frame)


if __name__ == "__main__":
    print("loaded", load(os.environ["DATABASE_URL"]), "readings")
