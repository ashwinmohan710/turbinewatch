"""Run every dashboard query through Grafana and fail if any returns nothing."""

import json
import urllib.request
from pathlib import Path

dashboard = json.loads((Path(__file__).parent.parent / "grafana/dashboards/farm.json").read_text())
window = {"from": "1577836800000", "to": "1609459200000"}  # all of 2020

for panel in dashboard["panels"]:
    query = {**panel["targets"][0], "intervalMs": 3_600_000, "maxDataPoints": 2000}
    request = urllib.request.Request(
        "http://localhost:3000/api/ds/query",
        data=json.dumps({**window, "queries": [query]}).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        frames = json.load(response)["results"]["A"]["frames"]
    rows = sum(len(frame["data"]["values"][0]) for frame in frames if frame["data"]["values"])
    print(f"{panel['title']}: {len(frames)} series, {rows} rows")
    assert rows > 0, panel["title"]
