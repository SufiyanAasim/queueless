"""
Fetches the events that model training needs from the QueueLess backend.

The database is only open to the backend, so this asks the backend for them. It
sends what the trainer reads and nothing about people: the kind of event, the
counter, the time, the two durations and the branch. Visits that auto mode ended
are already left out (backend/src/services/training.service.js).

Run (reads BACKEND_URL and TRAINING_KEY from the environment):
    cd analytics
    python data_collection/training_export.py --out training_events.csv
"""
from __future__ import annotations
import argparse
import http.client
import io
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import pandas as pd

COLUMNS = ["event_type", "service", "timestamp", "wait_duration_seconds", "service_duration_seconds", "branch"]
LOCAL = ("localhost", "127.0.0.1")
# Free hosting sleeps, and needs up to a minute to wake.
TRIES, TIMEOUT, PAUSE = 4, 90, 20

REASONS = {
    401: "The backend refused the key. TRAINING_KEY must be the same on GitHub and on Render.",
    404: "The backend has no training export. Set TRAINING_KEY and MONGO_URI on Render, "
         "and check that the backend is v2.0.0 or newer.",
    429: "The backend was asked too often. Try again in 15 minutes.",
}
NO_ANSWER = "The backend or its database did not answer. Check BACKEND_URL and the service on Render."


class ExportError(Exception):
    """A reason that may be shown in a public job log."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """A redirect would carry the key to another address."""

    def redirect_request(self, *args, **kwargs):
        return None


def events_url(backend_url: str) -> str:
    """The export's address. The key may only travel encrypted."""
    parts = urllib.parse.urlsplit(backend_url.strip())
    if not parts.hostname or (parts.scheme != "https" and parts.hostname not in LOCAL):
        raise ExportError("BACKEND_URL must be the https address of the backend, "
                          "such as https://example.onrender.com.")
    return f"{parts.scheme}://{parts.netloc}/api/v1/training/events"


def fetch_training_events(backend_url: str, key: str) -> tuple[pd.DataFrame, int]:
    """Recent events, oldest first, and how many auto mode visits were left out."""
    request = urllib.request.Request(events_url(backend_url), headers={"Authorization": f"Bearer {key.strip()}"})
    opener = urllib.request.build_opener(_NoRedirect)
    for attempt in range(TRIES):
        if attempt:
            time.sleep(PAUSE)
        try:
            with opener.open(request, timeout=TIMEOUT) as answer:
                left_out = int(answer.headers.get("X-Left-Out") or 0)
                df = pd.read_csv(io.BytesIO(answer.read()))
        except urllib.error.HTTPError as err:
            if err.code in REASONS:
                raise ExportError(REASONS[err.code]) from None
            if err.code < 500:
                raise ExportError(f"The backend answered {err.code}. Check BACKEND_URL.") from None
        except (OSError, http.client.HTTPException):
            pass  # asleep, or cut off halfway
        else:
            if list(df.columns) != COLUMNS:
                raise ExportError("The backend sent other columns. Its version does not match this script.")
            return df.sort_values("timestamp", ignore_index=True), left_out
    raise ExportError(NO_ANSWER)


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--out", type=Path, required=True)
    args = p.parse_args()

    try:
        df, left_out = fetch_training_events(os.environ.get("BACKEND_URL", ""), os.environ.get("TRAINING_KEY", ""))
    except ExportError as err:
        print(err)
        return 1
    except Exception as err:  # noqa: BLE001
        # Only the kind of error: the job log is public.
        print(f"Could not read the events ({type(err).__name__}).")
        return 1

    args.out.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(args.out, index=False)
    print(f"Fetched {len(df)} events. Left out {left_out} visits that auto mode closed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
