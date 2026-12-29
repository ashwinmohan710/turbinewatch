import pandas as pd
from fastapi.testclient import TestClient

from turbinewatch import model, store
from turbinewatch.build import score
from turbinewatch.server import app

client = TestClient(app)


def excess(values):
    days = pd.date_range("2020-03-01", periods=len(values), freq="1D", tz="UTC")
    return pd.DataFrame({"gear_oil": values}, index=days)


MODELS = {"gear_oil": {"spread": 1.0}}


def test_an_alert_needs_three_high_days_running():
    assert model.alerts(excess([6, 6, 0, 6, 6]), MODELS) == []
    [alert] = model.alerts(excess([0, 6, 7, 8, 5, 0]), MODELS)
    assert alert["raised"] == pd.Timestamp("2020-03-04", tz="UTC")
    assert alert["last"] == pd.Timestamp("2020-03-05", tz="UTC")
    assert alert["peak"] == 8


def test_only_a_later_forced_outage_on_the_same_part_counts():
    found = model.alerts(excess([6, 6, 6]), MODELS)
    found[0]["turbine"] = 2
    log = pd.DataFrame(
        {
            "turbine": [2, 3, 2, 2],
            "Message": ["High temp. gear bearing 1", "Gear fault", "Gear heating enabled", "Gear oil leak"],
            "IEC category": ["Forced outage", "Forced outage", "Technical Standby", "Forced outage"],
            "start": pd.to_datetime(["2020-03-01", "2020-03-10", "2020-03-10", "2020-06-01"], utc=True),
        }
    )
    assert score(found, log)[0]["logged"] is None
    log.loc[0, "start"] = pd.Timestamp("2020-03-12", tz="UTC")
    assert score(found, log)[0]["logged"]["message"] == "High temp. gear bearing 1"


def test_the_models_learn_load_and_weather():
    index = pd.date_range("2019-01-01", periods=144 * 120, freq="10min", tz="UTC")
    power = pd.Series(range(len(index)), index=index) % 2000 + 100.0
    frame = pd.DataFrame({"power": power, "wind": 8.0, "rotor_rpm": 12.0, "outside_temp": 10.0})
    frame["gear_oil"] = 40 + frame["power"] / 200
    models = model.fit(frame)
    hot = frame.assign(gear_oil=frame["gear_oil"] + 8)
    over = model.daily_excess(hot, model.predict(models, hot))["gear_oil"].dropna()
    assert 7 < over.mean() < 9


def test_the_api_serves_the_recorded_replay():
    farm = client.get("/api/farm").json()
    assert len(farm["turbines"]) == 6 and farm["source"] == "files"
    frames = client.get("/api/frames").json()
    assert len(frames["turbines"]["1"]["power"]) == len(frames["times"]) > 1000
    assert set(store.TEMPERATURES.values()) <= set(client.get("/api/daily/1").json()["excess"])
    assert client.get("/api/daily/9").status_code == 404
