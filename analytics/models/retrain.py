"""
Retrains the model and decides whether it should replace the live one.

The new model has to earn its place. Both models guess the length of the newest
visits, which neither has seen, and the new one is kept only if it is at least
1% closer. The winner is then trained again on everything, newest visits too.

Outcomes:
  promote   the new model is better and has been written to --out
  keep      the live model stays: too little data, or no real improvement
  broken    the data looks wrong, so nothing was trained (exit code 1)

Run:
    cd analytics
    python models/retrain.py --csv training_events.csv --out new_model.json
"""
from __future__ import annotations
import argparse
import json
import os
import sys
import time
from pathlib import Path

import pandas as pd

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent))

from train_predictor import MAX_VISIT_SECONDS, SCHEMA_VERSION, build_artefact, clean_visits, load_events  # noqa: E402

LIVE_MODEL = HERE.parent.parent / "backend" / "models" / "predictions.json"

MIN_VISITS = 100
MIN_DAYS = 5              # the backend asks for as many before it trusts a pattern
MIN_TEST_VISITS = 30
TEST_SHARE = 0.2
REQUIRED_GAIN = 0.01
MAX_UNUSABLE = 0.3        # share of finished visits without a believable length
DAY_MS = 86_400_000


def data_problem(df: pd.DataFrame) -> str | None:
    """What makes this data unsafe to learn from, if anything."""
    ahead = int((df["timestamp"] > time.time() * 1000 + DAY_MS).sum())
    if ahead:
        return f"{ahead} events are dated in the future."
    served = df[df["event_type"] == "token_served"]
    if len(served) >= MIN_VISITS:
        seconds = pd.to_numeric(served["service_duration_seconds"], errors="coerce")
        unusable = 1 - float(seconds.between(1, MAX_VISIT_SECONDS).mean())
        if unusable > MAX_UNUSABLE:
            return f"{unusable:.0%} of finished visits have no believable length."
    return None


def expected_seconds(model: dict, service: str, hour: int, otherwise: float) -> float:
    """The figure the backend would take from this model (see prediction.service.js)."""
    times = model.get("serviceTime", {})
    by_hour = times.get("byServiceHour", {}).get(service, {}).get(str(hour))
    if by_hour is not None:
        return by_hour
    return times.get("byService", {}).get(service, {}).get("typicalSeconds", otherwise)


def average_error(model: dict, visits: pd.DataFrame, otherwise: float) -> float:
    guesses = [expected_seconds(model, str(s), int(h), otherwise) for s, h in zip(visits["service"], visits["hour"])]
    return float((visits["seconds"] - guesses).abs().mean())


def test_starts_at(visits: pd.DataFrame, live: dict | None) -> float:
    """
    The newest fifth of the visits, or the newest 30 when that is more, and
    nothing the live model may have learned from. A model trained on simulated
    visits has seen none of them.
    """
    newest = max(MIN_TEST_VISITS, round(len(visits) * TEST_SHARE))
    start = float(visits["timestamp"].iloc[-newest])
    if live and live.get("source") != "simulated":
        start = max(start, pd.Timestamp(live["trainedAt"]).timestamp() * 1000)
    return start


def retrain(df: pd.DataFrame, live: dict | None) -> dict:
    """Returns the outcome, the reason in plain words, and the model if it won."""
    if df.empty:
        return {"outcome": "keep", "reason": "There are no events to learn from yet."}
    problem = data_problem(df)
    if problem:
        return {"outcome": "broken", "reason": problem}

    visits = clean_visits(df)
    days = int(visits["date"].nunique())
    facts = {"visits": int(len(visits)), "days": days}
    if len(visits) < MIN_VISITS or days < MIN_DAYS:
        return {**facts, "outcome": "keep",
                "reason": f"{len(visits)} finished visits over {days} days. "
                          f"Training needs {MIN_VISITS} over {MIN_DAYS} days."}

    if live and live.get("schemaVersion") != SCHEMA_VERSION:
        live = None           # the backend ignores it as well
    start = test_starts_at(visits, live)
    test = visits[visits["timestamp"] >= start]
    if len(test) < MIN_TEST_VISITS:
        return {**facts, "outcome": "keep",
                "reason": f"Only {len(test)} visits are new since the live model was trained. "
                          f"A fair comparison needs {MIN_TEST_VISITS}."}

    earlier = df[df["timestamp"] < start]
    # A counter that a model does not know gets the same stand-in for both.
    otherwise = float(clean_visits(earlier)["seconds"].median())
    new_error = average_error(build_artefact(earlier, MIN_VISITS), test, otherwise)
    live_error = average_error(live or {}, test, otherwise)
    facts.update(testVisits=int(len(test)), newError=round(new_error, 1), liveError=round(live_error, 1))

    if new_error > live_error * (1 - REQUIRED_GAIN):
        return {**facts, "outcome": "keep", "reason": "The new model is not at least 1% closer than the live one."}
    return {**facts, "outcome": "promote", "reason": "The new model is closer on the newest visits.",
            "model": build_artefact(df, MIN_VISITS)}


def report(result: dict) -> str:
    title = {"promote": "The new model is better", "keep": "The live model stays",
             "broken": "The data looks wrong"}[result["outcome"]]
    lines = [f"## {title}", "", result["reason"]]
    if "newError" in result:
        lines += ["", f"Average error on the newest {result['testVisits']} visits:", "",
                  "| Model | Error per visit |", "|---|---|",
                  f"| Live | {result['liveError']} s |", f"| New | {result['newError']} s |"]
    if "visits" in result:
        lines += ["", f"Data: {result['visits']} finished visits over {result['days']} days."]
    if result["outcome"] == "promote":
        times = result["model"]["serviceTime"]["byService"]
        lines += ["", "| Counter | Typical visit | Visits |", "|---|---|---|"]
        lines += [f"| {name} | {t['typicalSeconds']} s | {t['samples']} |" for name, t in times.items()]
    return "\n".join(lines) + "\n"


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--csv", type=Path, required=True)
    p.add_argument("--live", type=Path, default=LIVE_MODEL)
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--report", type=Path, help="Also write the result here as Markdown.")
    args = p.parse_args()

    live = json.loads(args.live.read_text(encoding="utf-8")) if args.live.exists() else None
    result = retrain(load_events(args.csv), live)
    text = report(result)
    print(text)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(text, encoding="utf-8")
    if result["outcome"] == "promote":
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(json.dumps(result["model"], indent=2) + "\n", encoding="utf-8")
    if os.environ.get("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as f:
            f.write(f"outcome={result['outcome']}\n")
    return 1 if result["outcome"] == "broken" else 0


if __name__ == "__main__":
    sys.exit(main())
