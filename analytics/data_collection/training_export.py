"""
Copies the events that model training needs out of MongoDB.

Only what the trainer reads leaves the database: the kind of event, the counter,
the time and the two durations. Staff names and token numbers are never fetched,
because the retraining job runs in a public repository.

Visits called by auto mode end on a timer, so their length says nothing about
the work. The event log does not mark them, but the token records next to it do.

Run (reads MONGO_URI from the environment):
    cd analytics
    python data_collection/training_export.py --out training_events.csv
"""
from __future__ import annotations
import argparse
import os
import sys
import time
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from data_collection.mongo_writer import _get_collection  # noqa: E402

COLUMNS = ["event_type", "service", "timestamp", "wait_duration_seconds", "service_duration_seconds", "branch"]
EVENT_TYPES = ["token_issued", "token_called", "token_served"]
DEFAULT_DAYS = 180


def fetch_training_events(uri: str | None = None, db_name: str = "queueless",
                          collection: str = "queue_events", tokens_collection: str = "tokens",
                          days: int = DEFAULT_DAYS) -> tuple[pd.DataFrame, int]:
    """Recent events without auto mode's visits, and how many of those were left out."""
    since = int((time.time() - days * 86400) * 1000)
    client, events = _get_collection(uri, db_name, collection)
    try:
        rows = list(events.find(
            {"event_type": {"$in": EVENT_TYPES}, "timestamp": {"$gte": since}},
            {"_id": 0, "token_id": 1, **{c: 1 for c in COLUMNS}},
        ).sort("timestamp", 1))
        auto = {t["_id"] for t in client[db_name][tokens_collection].find({"autoCalled": True}, {"_id": 1})}
    finally:
        client.close()

    df = pd.DataFrame(rows, columns=["token_id", *COLUMNS])
    by_timer = (df["event_type"] == "token_served") & df["token_id"].isin(auto)
    return df.loc[~by_timer, COLUMNS], int(by_timer.sum())


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, required=True)
    p.add_argument("--days", type=int, default=DEFAULT_DAYS)
    args = p.parse_args()

    try:
        df, left_out = fetch_training_events(
            db_name=os.environ.get("MONGO_DB") or "queueless",
            collection=os.environ.get("MONGO_COLLECTION") or "queue_events",
            tokens_collection=os.environ.get("MONGO_TOKENS_COLLECTION") or "tokens",
            days=args.days,
        )
    except Exception as err:  # noqa: BLE001
        # The driver's own message names the servers, and the job log is public.
        print(f"Could not read the events from MongoDB ({type(err).__name__}). "
              "Check MONGO_URI, the user's read access and the network access list.")
        return 1

    args.out.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(args.out, index=False)
    print(f"Fetched {len(df)} events from the last {args.days} days. "
          f"Left out {left_out} visits that auto mode closed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
