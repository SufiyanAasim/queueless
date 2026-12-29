"""
Offline predictive-model trainer for QueueLess.

Reads the queue event log (data/queue_events.csv) and exports one compact JSON
file (models/predictions.json) that the Node backend (prediction.service.js)
blends with live figures. The backend works without it.

What it learns:
  * Service time   — typical seconds per visit, by service and local hour.
  * Arrivals       — tokens per hour on a normal day, by hour and by weekday.
  * Anomaly bounds — upper limits on wait and service durations.

How it is kept steady:
  * Hours are local hours, the same clock the backend uses.
  * Nothing is exported for an hour nobody visited. A tree model asked about an
    unseen hour just repeats its nearest edge, however odd that edge is.
  * Hours with few visits are pulled towards the service's own typical visit.
  * Gradient boosting is used only if it beats the plain typical visit on the
    most recent fifth of the data, which it has not been trained on.
  * Arrivals are averaged over every open day, counting quiet hours as zero.

Run:
    cd analytics
    python models/train_predictor.py
    python models/train_predictor.py --source simulated
"""
from __future__ import annotations
import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
ANALYTICS = HERE.parent
sys.path.insert(0, str(ANALYTICS))

from localtime import local_datetimes  # noqa: E402

RAW_CSV = ANALYTICS / "data" / "queue_events.csv"
ARTEFACT = HERE / "predictions.json"

# Must match MODEL_SCHEMA in backend/src/services/prediction.service.js.
SCHEMA_VERSION = 2

DEFAULT_MIN_SAMPLES = 100
MIN_HOUR_VISITS = 3          # fewer visits than this in an hour: say nothing
SHRINK_VISITS = 15           # visits needed before an hour counts half for itself
MAX_VISIT_SECONDS = 2 * 60 * 60
HOUR_RANGE = (0.67, 1.5)     # an hour may differ from the typical visit by this much


def load_events(csv_path: Path) -> pd.DataFrame:
    if not csv_path.exists():
        return pd.DataFrame()
    df = pd.read_csv(csv_path)
    if df.empty or "event_type" not in df.columns:
        return pd.DataFrame()
    df["timestamp"] = pd.to_numeric(df["timestamp"], errors="coerce")
    df = df.dropna(subset=["timestamp"]).copy()
    local = local_datetimes(df["timestamp"])
    df["hour"] = local.dt.hour
    df["weekday"] = local.dt.day_of_week
    df["date"] = local.dt.date
    df["service"] = df["service"].fillna("general")
    return df


def clean_visits(df: pd.DataFrame) -> pd.DataFrame:
    """Finished visits with a believable length, oldest first."""
    visits = df[df["event_type"] == "token_served"].copy()
    visits["seconds"] = pd.to_numeric(visits["service_duration_seconds"], errors="coerce")
    visits = visits[visits["seconds"].between(1, MAX_VISIT_SECONDS)]
    # Long tails are normal here, so only the far end is trimmed, per service.
    if len(visits):
        q1 = visits.groupby("service")["seconds"].transform(lambda s: s.quantile(0.25))
        q3 = visits.groupby("service")["seconds"].transform(lambda s: s.quantile(0.75))
        visits["seconds"] = visits["seconds"].clip(upper=q3 + 3 * (q3 - q1))
    return visits.sort_values("timestamp")


def _boosted():
    from sklearn.compose import ColumnTransformer
    from sklearn.ensemble import GradientBoostingRegressor
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import OneHotEncoder
    return Pipeline([
        ("pre", ColumnTransformer(
            [("svc", OneHotEncoder(handle_unknown="ignore"), ["service"])], remainder="passthrough")),
        # Absolute error targets the median, so a few slow visits do not lift it.
        ("gbr", GradientBoostingRegressor(
            loss="absolute_error", n_estimators=80, max_depth=2, learning_rate=0.05,
            min_samples_leaf=15, subsample=0.8, random_state=42)),
    ])


def _hour_medians(visits: pd.DataFrame) -> dict:
    return visits.groupby(["service", "hour"])["seconds"].median().to_dict()


def train_service_time(visits: pd.DataFrame, min_samples: int) -> dict:
    out = {"byService": {}, "byServiceHour": {}, "model": "typical-visit",
           "samples": int(len(visits)), "validation": None}
    if visits.empty:
        return out

    typical = visits.groupby("service")["seconds"].median()
    for svc, g in visits.groupby("service"):
        out["byService"][str(svc)] = {
            "typicalSeconds": round(float(typical[svc]), 1),
            "samples": int(len(g)),
        }

    predict = None
    if len(visits) >= min_samples:
        cut = int(len(visits) * 0.8)
        train, test = visits.iloc[:cut], visits.iloc[cut:]
        base = train.groupby("service")["seconds"].median()
        overall = float(train["seconds"].median())
        base_mae = float((test["seconds"] - test["service"].map(base).fillna(overall)).abs().mean())
        trial = _boosted().fit(train[["service", "hour"]], train["seconds"])
        model_mae = float(np.abs(test["seconds"].values - trial.predict(test[["service", "hour"]])).mean())
        out["validation"] = {
            "trainedOn": int(len(train)), "testedOn": int(len(test)),
            "typicalVisitErrorSeconds": round(base_mae, 1),
            "boostedErrorSeconds": round(model_mae, 1),
        }
        # A tie goes to the simpler one.
        if model_mae < base_mae * 0.99:
            final = _boosted().fit(visits[["service", "hour"]], visits["seconds"])
            out["model"] = "GradientBoostingRegressor"
            predict = lambda svc, h: float(final.predict(pd.DataFrame([{"service": svc, "hour": h}]))[0])

    medians = _hour_medians(visits)
    counts = visits.groupby(["service", "hour"]).size()
    for (svc, hour), n in counts.items():
        if n < MIN_HOUR_VISITS:
            continue
        centre = float(typical[svc])
        raw = predict(svc, hour) if predict else medians[(svc, hour)]
        weight = n / (n + SHRINK_VISITS)
        value = weight * raw + (1 - weight) * centre
        value = float(np.clip(value, centre * HOUR_RANGE[0], centre * HOUR_RANGE[1]))
        out["byServiceHour"].setdefault(str(svc), {})[str(int(hour))] = round(value, 1)
    return out


def train_arrivals(df: pd.DataFrame) -> dict:
    issued = df[df["event_type"] == "token_issued"]
    if issued.empty:
        return {"byHour": {}, "byWeekdayHour": {}, "avgPerHour": 0.0, "days": 0}

    # Two branches on one day are two days of one branch.
    place = issued["branch"].fillna("main") if "branch" in issued else "main"
    days = issued.assign(place=place).groupby(["date", "place"])["weekday"].first()
    by_hour = (issued.groupby("hour").size() / len(days)).round(2)
    # A few tokens a month is not a pattern.
    by_hour = by_hour[by_hour >= 0.25]

    days_per_weekday = days.value_counts()
    weekday_hour = issued.groupby(["weekday", "hour"]).size()
    by_weekday_hour = {
        f"{int(wd)}-{int(h)}": round(float(n / days_per_weekday[wd]), 2)
        for (wd, h), n in weekday_hour.items() if h in by_hour.index
    }
    return {
        "byHour": {str(int(h)): float(v) for h, v in by_hour.items()},
        "byWeekdayHour": by_weekday_hour,
        "avgPerHour": round(float(by_hour.mean()), 2) if len(by_hour) else 0.0,
        "days": int(len(days)),
    }


def train_anomaly(df: pd.DataFrame) -> dict:
    """Upper limits from the quartiles, which one extreme value cannot move."""
    result = {}
    for label, col, event in [
        ("waitSecondsUpper", "wait_duration_seconds", "token_called"),
        ("serviceSecondsUpper", "service_duration_seconds", "token_served"),
    ]:
        vals = pd.to_numeric(df.loc[df["event_type"] == event, col], errors="coerce").dropna()
        vals = vals[vals > 0]
        if len(vals) >= 8:
            q1, q3 = vals.quantile(0.25), vals.quantile(0.75)
            result[label] = round(float(q3 + 3 * (q3 - q1)), 1)
    return result


def build_artefact(df: pd.DataFrame, min_samples: int, source: str = "event-log") -> dict:
    visits = clean_visits(df)
    service_time = train_service_time(visits, min_samples)
    n = len(visits)
    return {
        "schemaVersion": SCHEMA_VERSION,
        "source": source,
        "trainedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "timeZone": "Asia/Karachi",
        "sampleSize": int(n),
        "coldStart": bool(n < min_samples),
        "confidence": "high" if n >= 500 else "medium" if n >= min_samples else "low",
        "models": {
            "serviceTime": service_time["model"],
            "anomaly": "interquartile-range",
            "arrivals": "daily-average",
        },
        "serviceTime": service_time,
        "arrivals": train_arrivals(df),
        "anomaly": train_anomaly(df),
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--csv", type=Path, default=RAW_CSV)
    p.add_argument("--out", type=Path, default=ARTEFACT)
    p.add_argument("--min-samples", type=int, default=DEFAULT_MIN_SAMPLES)
    p.add_argument("--source", choices=["event-log", "simulated"], default="event-log",
                   help="Where the events came from. Shown next to the forecast.")
    args = p.parse_args()

    df = load_events(args.csv)
    if df.empty:
        print(f"No events in {args.csv}. Nothing was written.")
        return
    artefact = build_artefact(df, args.min_samples, args.source)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(artefact, indent=2) + "\n", encoding="utf-8")

    print(f"Trained on {artefact['sampleSize']} finished visits "
          f"(source={args.source}, confidence={artefact['confidence']}).")
    print(f"Service-time model: {artefact['models']['serviceTime']} {artefact['serviceTime']['validation']}")
    print(f"Wrote {args.out}")


if __name__ == "__main__":
    main()
