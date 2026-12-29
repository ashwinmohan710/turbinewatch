"""Train on one year, watch the next, and write what the app replays.

python -m turbinewatch.build path/to/Kelmarsh_SCADA_2019_3085.zip path/to/Kelmarsh_SCADA_2020_3086.zip
"""

import json
import re
import sys
from pathlib import Path

import pandas as pd

from . import model
from .ingest import events, readings
from .signals import TEMPERATURES

OUT = Path(__file__).resolve().parent.parent / "recordings"
PARTS = {
    "main_bearing_front": r"rotor bearing|axle bearing|main bearing",
    "main_bearing_rear": r"rotor bearing|axle bearing|main bearing",
    "gear_oil": r"gear",
    "gear_oil_inlet": r"gear",
    "generator_bearing_front": r"generator",
    "generator_bearing_rear": r"generator",
    "stator": r"generator|stator",
    "transformer": r"transformer",
}
FOLLOW_UP_DAYS = 30


def related_stops(log: pd.DataFrame, turbine: int, signal: str) -> pd.DataFrame:
    """Log entries the operator marked as forced outage that name the same part."""
    match = log["Message"].str.contains(PARTS[signal], case=False, na=False, regex=True)
    forced = log["IEC category"] == "Forced outage"
    return log[(log["turbine"] == turbine) & match & forced].sort_values("start")


def score(found: list[dict], log: pd.DataFrame) -> list[dict]:
    for alert in found:
        later = related_stops(log, alert["turbine"], alert["signal"])
        window = later[
            (later["start"] >= alert["raised"])
            & (later["start"] <= alert["last"] + pd.Timedelta(days=FOLLOW_UP_DAYS))
        ]
        alert["logged"] = (
            None if window.empty else {"at": window.iloc[0]["start"], "message": window.iloc[0]["Message"]}
        )
    return found


def replay_window(found: list[dict], start: pd.Timestamp, end: pd.Timestamp, days: int = 28):
    """The stretch that shows the strongest alert being raised."""
    if not found:
        return start, start + pd.Timedelta(days=days)
    best = max(found, key=lambda a: (a["logged"] is not None, a["peak"] / a["limit"]))
    begin = max(start, min(best["raised"] - pd.Timedelta(days=10), end - pd.Timedelta(days=days)))
    return begin, begin + pd.Timedelta(days=days)


def stamp(value):
    return value.isoformat() if isinstance(value, pd.Timestamp) else value


def main(train_zip: Path, watch_zip: Path):
    log = events(watch_zip)
    frames, expectations, excesses, found, spreads = {}, {}, {}, [], {}
    for turbine in range(1, 7):
        train = readings(train_zip, turbine)
        models = model.fit(train)
        frame = readings(watch_zip, turbine)
        expected = model.predict(models, frame)
        excess = model.daily_excess(frame, expected)
        for alert in model.alerts(excess, models):
            found.append({"turbine": turbine, **alert})
        frames[turbine], expectations[turbine], excesses[turbine] = frame, expected, excess
        spreads[turbine] = {name: round(m["spread"], 3) for name, m in models.items()}
        limits = {name: round(model.threshold(m["spread"]), 1) for name, m in models.items()}
        print(f"turbine {turbine}: limits {limits}", flush=True)
    score(found, log)
    year_start, year_end = frames[1].index.min(), frames[1].index.max()
    begin, end = replay_window(found, year_start, year_end)

    OUT.mkdir(exist_ok=True)
    rows = []
    for turbine, frame in frames.items():
        part = frame.loc[begin:end].copy()
        for signal in expectations[turbine].columns:
            part[f"expected_{signal}"] = expectations[turbine].loc[begin:end, signal]
        part.insert(0, "turbine", turbine)
        rows.append(part)
    pd.concat(rows).round(1).to_csv(OUT / "replay.csv.gz", float_format="%.1f")

    daily = pd.concat([table.assign(turbine=turbine) for turbine, table in excesses.items()]).round(2)
    daily.to_csv(OUT / "daily_excess.csv.gz")

    in_window = log[(log["start"] >= begin) & (log["start"] <= end)]
    stops = in_window[(in_window["Status"] == "Stop") | (in_window["IEC category"] == "Forced outage")]
    forced = log[(log["IEC category"] == "Forced outage")]
    part_events = forced[
        forced["Message"].str.contains("|".join(set(PARTS.values())), case=False, na=False, regex=True)
    ]
    summary = {
        "trained_on": train_zip.name,
        "watched": watch_zip.name,
        "replay": {"from": stamp(begin), "to": stamp(end)},
        "limits": {
            str(t): {name: round(model.threshold(s), 2) for name, s in per.items()}
            for t, per in spreads.items()
        },
        "signals": list(TEMPERATURES.values()),
        "alerts": [
            {k: stamp(v) if k != "logged" else v and {**v, "at": stamp(v["at"])} for k, v in a.items()}
            for a in found
        ],
        "stops": [
            {
                "turbine": int(r["turbine"]),
                "at": stamp(r["start"]),
                "message": str(r["Message"]),
                "category": str(r["IEC category"]),
            }
            for _, r in stops.iterrows()
        ],
        "logged_part_faults": {
            re.sub(r"\s+", " ", message): int(n)
            for message, n in part_events["Message"].value_counts().items()
        },
    }
    (OUT / "summary.json").write_text(json.dumps(summary, indent=1))
    hit = sum(a["logged"] is not None for a in found)
    print(f"{len(found)} alerts, {hit} followed by a logged fault on the same part")
    for a in summary["alerts"]:
        print(
            a["turbine"],
            a["signal"],
            a["raised"][:10],
            a["last"][:10],
            round(a["peak"], 1),
            round(a["limit"], 1),
            a["logged"],
        )
    print("logged part faults", summary["logged_part_faults"])
    print("replay", summary["replay"])


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
