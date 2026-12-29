"""Normal behaviour models: what each temperature should be, given the weather and the load."""

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor

from .signals import TEMPERATURES

PRODUCING_KW = 50
MIN_SAMPLES_PER_DAY = 36  # six hours of production
SIGMAS = 3.0
MIN_EXCESS = 4.0  # degrees C
DAYS_IN_A_ROW = 3


def features(frame: pd.DataFrame) -> pd.DataFrame:
    """Load, wind and air temperature, now and averaged over the last hours, to allow for thermal lag."""
    out = frame[["power", "wind", "rotor_rpm", "outside_temp"]].copy()
    for name in ("power", "outside_temp"):
        out[f"{name}_1h"] = frame[name].rolling("1h").mean()
        out[f"{name}_6h"] = frame[name].rolling("6h").mean()
    return out


def fit(train: pd.DataFrame) -> dict:
    """Fit one model per temperature on producing samples, keeping every fifth week to size the noise."""
    inputs = features(train)
    held_out = (train.index.isocalendar().week % 5 == 0).to_numpy()
    producing = (train["power"] > PRODUCING_KW).fillna(False).to_numpy()
    models = {}
    for signal in TEMPERATURES.values():
        if signal not in train:
            continue
        usable = producing & train[signal].notna().to_numpy()
        if (usable & ~held_out).sum() < 1000:
            continue
        model = HistGradientBoostingRegressor(max_iter=150, learning_rate=0.08, random_state=0)
        model.fit(inputs[usable & ~held_out], train[signal][usable & ~held_out])
        check = usable & held_out
        error = pd.Series(train[signal][check] - model.predict(inputs[check]), index=train.index[check])
        daily = error.resample("1D").mean()[error.resample("1D").count() >= MIN_SAMPLES_PER_DAY]
        models[signal] = {"model": model, "bias": float(daily.mean()), "spread": float(daily.std())}
    return models


def predict(models: dict, frame: pd.DataFrame) -> pd.DataFrame:
    inputs = features(frame)
    return pd.DataFrame(
        {name: m["model"].predict(inputs) + m["bias"] for name, m in models.items()}, index=frame.index
    )


def daily_excess(frame: pd.DataFrame, expected: pd.DataFrame) -> pd.DataFrame:
    """Average degrees above expectation per day, only for days with enough production."""
    producing = frame["power"] > PRODUCING_KW
    error = (frame[expected.columns] - expected).astype("float64")[producing.fillna(False).astype(bool)]
    daily = error.resample("1D")
    return daily.mean().where(daily.count() >= MIN_SAMPLES_PER_DAY)


def threshold(spread: float) -> float:
    return max(SIGMAS * spread, MIN_EXCESS)


def alerts(excess: pd.DataFrame, models: dict) -> list[dict]:
    """A component is flagged after several running days above its threshold. Quiet days end the alert."""
    found = []
    for signal in excess.columns:
        limit = threshold(models[signal]["spread"])
        series = excess[signal].dropna()
        run, open_alert = [], None
        for day, value in series.items():
            if value > limit:
                run.append((day, value))
                if len(run) >= DAYS_IN_A_ROW:
                    if open_alert is None:
                        open_alert = {
                            "signal": signal,
                            "first_high": run[0][0],
                            "raised": day,
                            "limit": limit,
                        }
                        found.append(open_alert)
                    open_alert["last"] = day
                    open_alert["peak"] = float(np.max([v for _, v in run]))
            else:
                run, open_alert = [], None
    return found
