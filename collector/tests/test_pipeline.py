import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch
from collector.__main__ import process_source
from collector.aggregate import iso
from collector.storage import archive_forecast, merge_records, read_json, write_json
from collector.tests.test_aggregate import rows_between

class PipelineTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.now = datetime(2026, 1, 1, 12, tzinfo=timezone.utc)
    def tearDown(self):
        self.temp.cleanup()
    def definition(self, adapter, kind="observation"):
        return {"id": "test", "name": "Test", "kind": kind, "adapter": adapter}
    def test_repeated_merge_no_duplicates(self):
        rows = rows_between(self.now, 4)
        merged = merge_records(rows, rows)
        self.assertEqual(len(merged), 4)
        newer = [{**rows[1], "temperature": 9}]
        self.assertEqual(merge_records(merged, newer)[1]["temperature"], 9)
    def test_write_roundtrip_and_valid_gzip(self):
        path = self.root / "nested" / "test.json.gz"
        write_json(path, {"český": [None, 0, 1]})
        self.assertEqual(read_json(path), {"český": [None, 0, 1]})
        self.assertEqual(list(path.parent.glob(".weather-*")), [])
    def test_archive_idempotent_and_retention(self):
        records = rows_between(self.now, 4, kind="forecast")
        archive_forecast(self.root, "test", records, iso(self.now - timedelta(days=40)))
        archive_forecast(self.root, "test", records, iso(self.now))
        archive_forecast(self.root, "test", records, iso(self.now))
        self.assertEqual(len(list((self.root / "archive" / "test").glob("*.json.gz"))), 1)
    def test_source_failure_preserves_last_good(self):
        rows = rows_between(self.now, 4)
        success = self.definition(lambda root, now: (rows, iso(self.now), {}))
        first = process_source(success, self.root, self.now)
        failure = self.definition(lambda root, now: (_ for _ in ()).throw(RuntimeError("offline")))
        second = process_source(failure, self.root, self.now + timedelta(hours=1))
        self.assertEqual(second["status"], "stale")
        self.assertEqual(second["records"], first["records"])
        self.assertEqual(second["last_success"], first["last_success"])
    def test_initial_failure_is_explicit(self):
        failure = self.definition(lambda root, now: (_ for _ in ()).throw(RuntimeError("offline")))
        result = process_source(failure, self.root, self.now)
        self.assertEqual(result["status"], "unavailable")
        self.assertEqual(result["records"], [])
        self.assertIsNone(result["last_success"])
    def test_forecast_does_not_become_observation(self):
        rows = rows_between(self.now, 5, kind="forecast")
        acquired = iso(self.now - timedelta(hours=1))
        for record in rows:
            record["acquired_at"] = acquired
        adapter = self.definition(lambda root, now: (rows, acquired, {}), kind="forecast")
        process_source(adapter, self.root, self.now)
        future = self.now + timedelta(hours=2)
        updated = rows_between(future, 3, kind="forecast")
        for record in updated:
            record["acquired_at"] = iso(future)
        second = process_source(self.definition(lambda root, now: (updated, iso(future), {}), kind="forecast"), self.root, future)
        self.assertEqual({r["kind"] for r in second["records"]}, {"forecast", "archived_forecast"})
        self.assertFalse(any(r["kind"] == "observation" for r in second["records"]))

if __name__ == "__main__":
    unittest.main()
