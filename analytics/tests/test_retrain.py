"""When a retrained model may replace the live one.

Run:
    cd analytics
    python -m unittest discover -s tests
"""
import random
import sys
import threading
import time
import unittest
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest import mock

import pandas as pd

ANALYTICS = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ANALYTICS))
sys.path.insert(0, str(ANALYTICS / "models"))

import retrain as rt  # noqa: E402
from train_predictor import train_arrivals  # noqa: E402
from data_collection import training_export  # noqa: E402
from localtime import local_datetimes  # noqa: E402

DAY = 86_400_000


def events(per_day=20, days=30, seconds=300, service="loan", last_days_ago=0):
    """Finished visits spread around `seconds`, oldest first."""
    rng = random.Random(1)
    now = time.time() * 1000
    rows = [{"event_type": "token_served", "service": service,
             "timestamp": now - (last_days_ago + d) * DAY - i * 60_000,
             "wait_duration_seconds": None,
             "service_duration_seconds": rng.randint(int(seconds * 0.8), int(seconds * 1.2))}
            for d in range(days, 0, -1) for i in range(per_day)]
    return frame(rows)


def frame(rows):
    df = pd.DataFrame(rows).sort_values("timestamp")
    local = local_datetimes(df["timestamp"])
    return df.assign(hour=local.dt.hour, weekday=local.dt.day_of_week, date=local.dt.date)


def live_model(seconds, service="loan", source="simulated", days_ago=0):
    trained = datetime.fromtimestamp(time.time() - days_ago * 86400, timezone.utc)
    return {"schemaVersion": 2, "source": source, "trainedAt": trained.isoformat(),
            "serviceTime": {"byService": {service: {"typicalSeconds": seconds}}, "byServiceHour": {}}}


class Promotion(unittest.TestCase):
    def test_a_closer_model_is_promoted(self):
        result = rt.retrain(events(), live_model(120))
        self.assertEqual(result["outcome"], "promote")
        self.assertLess(result["newError"], result["liveError"])
        self.assertEqual(result["model"]["source"], "event-log")
        self.assertEqual(result["model"]["sampleSize"], 600)

    def test_an_equally_good_model_is_not(self):
        result = rt.retrain(events(), live_model(300))
        self.assertEqual(result["outcome"], "keep")
        self.assertNotIn("model", result)

    def test_a_counter_the_live_model_does_not_know_can_win(self):
        both = pd.concat([events(seconds=100), events(seconds=900, service="forex")]).sort_values("timestamp")
        self.assertEqual(rt.retrain(both, live_model(100))["outcome"], "promote")

    def test_a_live_model_of_an_old_format_counts_as_none(self):
        both = pd.concat([events(seconds=100), events(seconds=900, service="forex")]).sort_values("timestamp")
        old = {**live_model(100), "schemaVersion": 1}
        self.assertEqual(rt.retrain(both, old)["outcome"], "promote")


class NotEnough(unittest.TestCase):
    def test_no_events(self):
        self.assertEqual(rt.retrain(pd.DataFrame(), live_model(120))["outcome"], "keep")

    def test_too_few_visits(self):
        self.assertIn("Training needs 100", rt.retrain(events(per_day=3), live_model(120))["reason"])

    def test_too_few_days(self):
        self.assertIn("over 5 days", rt.retrain(events(per_day=100, days=3), live_model(120))["reason"])

    def test_the_smallest_allowed_amount_is_enough_for_a_comparison(self):
        result = rt.retrain(events(per_day=10, days=10), live_model(120))
        self.assertEqual(result["visits"], 100)
        self.assertEqual(result["testVisits"], 30)
        self.assertEqual(result["outcome"], "promote")

    def test_visits_the_live_model_learned_from_are_not_used_against_it(self):
        result = rt.retrain(events(), live_model(120, source="event-log", days_ago=0))
        self.assertEqual(result["outcome"], "keep")
        self.assertIn("new since the live model", result["reason"])
        later = rt.retrain(events(), live_model(120, source="event-log", days_ago=4))
        self.assertEqual(later["outcome"], "promote")
        self.assertLess(later["testVisits"], 0.2 * 600)


class BrokenData(unittest.TestCase):
    def test_events_from_the_future(self):
        self.assertEqual(rt.retrain(events(last_days_ago=-60), live_model(120))["outcome"], "broken")

    def test_visits_without_a_length(self):
        df = events()
        df.loc[df.index[::2], "service_duration_seconds"] = None
        self.assertEqual(rt.retrain(df, live_model(120))["outcome"], "broken")


class Branches(unittest.TestCase):
    def test_two_branches_do_not_look_like_one_busy_one(self):
        rows = [{"event_type": "token_issued", "date": day, "weekday": 1, "hour": 10, "branch": branch}
                for day in ("d1", "d2") for branch in (None, "karachi") for _ in range(4)]
        both = train_arrivals(pd.DataFrame(rows))
        self.assertEqual(both["byHour"], {"10": 4.0})
        self.assertEqual(both["days"], 4)


class Export(unittest.TestCase):
    """Against a real local server, because the headers and retries are the point."""

    HEAD = ",".join(training_export.COLUMNS)

    def serve(self, *answers):
        seen = []

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                seen.append((self.path, self.headers.get("Authorization")))
                status, headers, body = answers[min(len(seen), len(answers)) - 1]
                self.send_response(status)
                for name, value in {"Content-Length": len(body), **headers}.items():
                    self.send_header(name, str(value))
                self.end_headers()
                self.wfile.write(body.encode())

            def log_message(self, *args):
                pass

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        return f"http://127.0.0.1:{server.server_port}", seen

    def setUp(self):
        patch = mock.patch.object(training_export, "PAUSE", 0)
        patch.start()
        self.addCleanup(patch.stop)

    def fetch(self, url):
        return training_export.fetch_training_events(url, " secret\n")

    def test_waits_for_a_sleeping_server_and_sorts_the_events(self):
        rows = f"{self.HEAD}\ntoken_served,loan,20,,60,\ntoken_issued,loan,10,,,karachi\n"
        url, seen = self.serve((503, {}, "waking"), (200, {"X-Left-Out": 3}, rows))
        df, left_out = self.fetch(url + "/")
        self.assertEqual((df["timestamp"].tolist(), left_out), ([10, 20], 3))
        self.assertEqual(seen, [("/api/v1/training/events", "Bearer secret")] * 2)

    def test_an_answer_that_was_cut_off_is_not_used(self):
        full = f"{self.HEAD}\ntoken_served,loan,20,,60,\n"
        url, seen = self.serve((200, {"Content-Length": len(full) + 50}, full), (200, {}, full))
        self.assertEqual(len(self.fetch(url)[0]), 1)
        self.assertEqual(len(seen), 2)

    def test_a_wrong_key_is_not_tried_again(self):
        url, seen = self.serve((401, {}, "{}"))
        with self.assertRaisesRegex(training_export.ExportError, "refused the key"):
            self.fetch(url)
        self.assertEqual(len(seen), 1)

    def test_the_key_does_not_follow_a_redirect(self):
        other, stolen = self.serve((200, {}, self.HEAD))
        url, _ = self.serve((302, {"Location": other}, ""))
        with self.assertRaises(training_export.ExportError):
            self.fetch(url)
        self.assertEqual(stolen, [])

    def test_the_key_only_travels_encrypted(self):
        for url in ("http://example.com", "example.com", ""):
            with self.assertRaisesRegex(training_export.ExportError, "https"):
                self.fetch(url)


if __name__ == "__main__":
    unittest.main()
