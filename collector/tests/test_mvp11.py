"""Regression scenarios for immutable provenance and fine-resolution monitoring."""
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import patch
from collector.__main__ import process_source, source_health
from collector.adapters import chmi, met_norway, open_meteo
from collector.aggregate import aggregate, frost_events, iso, parse_time
from collector.storage import archive_forecast, archive_history, read_json
from collector.tests.test_aggregate import rows_between

UTC = timezone.utc

def native_rows(start, count, value=-1):
    return [{"time": iso(start + timedelta(minutes=10 * i)), "temperature": value,
             "interval_hours": 1 / 6, "kind": "observation", "precipitation": None,
             "soil_temperature": None, "acquired_at": iso(start), "issued_at": None}
            for i in range(count)]

class FineAndFrostTests(unittest.TestCase):
    def setUp(self):
        self.start = datetime(2026, 1, 1, 19, tzinfo=UTC)  # 20:00 Prague

    def test_midnight_is_not_an_event_boundary(self):
        rows = rows_between(self.start - timedelta(hours=1), 12, temperature=1)
        for r in rows[1:-1]:
            r["temperature"] = -2
        events = frost_events(rows, source_id="chmi", now=self.start + timedelta(days=1))
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["duration_hours"], 10)
        self.assertEqual(events[0]["start"], iso(self.start))
        self.assertEqual(events[0]["end"], iso(self.start + timedelta(hours=10)))
        self.assertTrue(events[0]["coverage"]["complete"])

    def test_multiday_frost_remains_one_event(self):
        rows = rows_between(self.start, 61)
        rows[0]["temperature"] = rows[-1]["temperature"] = 2
        events = frost_events(rows)
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["duration_hours"], 59)
        self.assertEqual(events[0]["minimum"], -1)

    def test_missing_slot_or_missing_temperature_splits_and_marks_event(self):
        rows = rows_between(self.start, 7)
        for changed in ([r for i, r in enumerate(rows) if i != 3], [{**r, "temperature": None} if i == 3 else r for i, r in enumerate(rows)]):
            events = frost_events(changed)
            self.assertEqual(len(events), 2)
            self.assertTrue(all(not e["coverage"]["complete"] for e in events))
            self.assertTrue(all(e["coverage"]["gaps"] for e in events))

    def test_ongoing_frost_is_right_censored(self):
        rows = native_rows(self.start, 7)
        event = frost_events(rows, now=self.start + timedelta(hours=1, minutes=5))[0]
        self.assertTrue(event["ongoing"])
        self.assertEqual(event["status"], "ongoing")
        self.assertEqual(event["coverage"]["boundary_end"], "unknown")

    def test_stale_last_measurement_does_not_assert_ongoing_frost(self):
        event = frost_events(native_rows(self.start, 7), now=self.start + timedelta(days=1))[0]
        self.assertFalse(event["ongoing"])

    def test_six_hour_points_do_not_prove_a_continuous_event(self):
        rows = rows_between(self.start, 3, interval=6)
        events = frost_events(rows)
        self.assertEqual(len(events), 3)
        self.assertTrue(all(e["duration_hours"] is None for e in events))
        self.assertTrue(all(not e["coverage"]["complete"] for e in events))

    def test_ten_minute_dip_is_not_hidden_by_hourly_samples(self):
        rows = native_rows(self.start, 12, value=2)
        rows[3]["temperature"] = -3
        day = aggregate(rows)[0]
        hourly = aggregate([r for r in rows if parse_time(r["time"]).minute == 0])[0]
        self.assertEqual(day["minimum"], -3)
        self.assertEqual(day["frost_hours"], 0.166667)
        self.assertEqual(day["longest_frost_hours"], 0.166667)
        self.assertEqual(hourly["minimum"], 2)
        self.assertEqual(hourly["frost_hours"], 0)
        self.assertEqual(frost_events(rows)[0]["duration_hours"], 0.166667)

    def test_native_frost_is_dst_aware_in_utc(self):
        for start in [datetime(2026, 3, 28, 17, tzinfo=UTC), datetime(2026, 10, 24, 16, tzinfo=UTC)]:
            rows = native_rows(start, 90)
            events = frost_events(rows)
            self.assertEqual(len(events), 1)
            self.assertEqual(events[0]["duration_hours"], 15)

    @patch("collector.adapters.fetch_json")
    def test_chmi_exposes_native_and_hourly_data_separately(self, fetch):
        values = [["s", "T", "2026-01-01T00:00:00Z", 2, "", 0],
                  ["s", "T", "2026-01-01T00:10:00Z", -3, "", 5],
                  ["s", "T", "2026-01-01T00:20:00Z", 3, "", 0]]
        fetch.return_value = ({"data": {"data": {"values": values}}}, "2026-01-01T01:00:00Z")
        with tempfile.TemporaryDirectory() as temp:
            hourly, _, extra = chmi(Path(temp), datetime(2026, 1, 1, 1, tzinfo=UTC))
        self.assertEqual(len(hourly), 1)
        self.assertEqual(len(extra["detail_records"]), 3)
        self.assertEqual(aggregate(extra["detail_records"])[0]["minimum"], -3)

    @patch("collector.adapters.fetch_json")
    def test_chmi_rain_ten_minute_totals_align_to_interval_start(self, fetch):
        values = [["s", "T", "2026-01-01T00:00:00Z", 2, "", 0]]
        values += [["s", "SRA10M", iso(datetime(2026, 1, 1, tzinfo=UTC) + timedelta(minutes=10 * i)), 0.2, "", 0] for i in range(1, 7)]
        fetch.return_value = ({"data": {"data": {"values": values}}}, "2026-01-01T01:00:00Z")
        with tempfile.TemporaryDirectory() as temp:
            hourly, _, extra = chmi(Path(temp), datetime(2026, 1, 1, 1, tzinfo=UTC))
        self.assertEqual(hourly[0]["precipitation"], 1.2)
        self.assertEqual(extra["detail_records"][0]["precipitation"], 0.2)
        day = aggregate(extra["detail_records"])[0]
        self.assertEqual(day["precipitation"], 1.2)
        self.assertEqual(day["coverage"]["precipitation_hours"], 1)

class ArchiveAndHealthTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.now = datetime(2026, 1, 1, 12, tzinfo=UTC)
    def tearDown(self):
        self.temp.cleanup()
    def records(self, at=None):
        rows = rows_between(self.now, 24, kind="forecast")
        for r in rows:
            r["acquired_at"] = iso(at or self.now)
        return rows
    def definition(self, adapter):
        return {"id": "test", "name": "Test", "model": "modelA", "kind": "forecast", "adapter": adapter}

    def test_archive_cannot_be_overwritten_by_cached_truncated_records(self):
        rows = self.records()
        path = archive_forecast(self.root, "test", rows, iso(self.now), model="A")
        original = path.read_bytes()
        repeated = archive_forecast(self.root, "test", rows[8:], iso(self.now), model="A")
        self.assertEqual(repeated, path)
        self.assertEqual(path.read_bytes(), original)
        self.assertEqual(len(read_json(path)["records"]), 24)

    def test_identical_scientific_forecast_is_not_duplicated_on_refetch(self):
        first = archive_forecast(self.root, "test", self.records(), iso(self.now), model="A")
        later = self.now + timedelta(hours=1)
        second = archive_forecast(self.root, "test", self.records(later), iso(later), model="A")
        self.assertEqual(first, second)
        self.assertEqual(read_json(first)["acquired_at"], iso(self.now))
        self.assertIsNone(read_json(first)["issued_at"])
        self.assertEqual(read_json(first)["identity_basis"], "acquired_at")

    def test_models_and_runs_have_distinct_immutable_identity(self):
        rows = self.records()
        a = archive_forecast(self.root, "test", rows, iso(self.now), model="A")
        b = archive_forecast(self.root, "test", rows, iso(self.now), model="B")
        self.assertNotEqual(a, b)
        issued = [{**r, "issued_at": iso(self.now - timedelta(hours=1))} for r in rows]
        c = archive_forecast(self.root, "test", issued, iso(self.now), model="A")
        self.assertNotEqual(c, a)
        self.assertEqual(read_json(c)["identity_basis"], "issued_at")

    def test_retention_365_and_custom_retention(self):
        old = self.now - timedelta(days=366)
        rows = rows_between(old, 3, kind="forecast")
        old_path = archive_forecast(self.root, "test", rows, iso(old))
        archive_forecast(self.root, "test", self.records(), iso(self.now))
        self.assertFalse(old_path.exists())
        recent = self.now - timedelta(days=40)
        recent_path = archive_forecast(self.root, "test", rows_between(recent, 3, kind="forecast"), iso(recent))
        archive_forecast(self.root, "test", self.records(), iso(self.now))
        self.assertTrue(recent_path.exists())
        archive_forecast(self.root, "test", self.records(), iso(self.now), retention_days=30)
        self.assertFalse(recent_path.exists())

    def test_pipeline_archives_full_response_before_expired_slots_are_filtered(self):
        rows = self.records()
        adapter = self.definition(lambda root, now: (rows, iso(self.now), {}))
        first = process_source(adapter, self.root, self.now)
        path = next((self.root / "archive" / "test").glob("*.json.gz"))
        original = path.read_bytes()
        later = process_source(adapter, self.root, self.now + timedelta(hours=4))
        self.assertEqual(path.read_bytes(), original)
        self.assertEqual(len(read_json(path)["records"]), 24)
        self.assertLess(sum(r["kind"] == "forecast" for r in later["records"]), len(first["records"]))

    def test_outage_does_not_create_new_forecast_or_archive(self):
        process_source(self.definition(lambda root, now: (self.records(), iso(self.now), {})), self.root, self.now)
        original_paths = list((self.root / "archive" / "test").glob("*.json.gz"))
        failing = self.definition(lambda root, now: (_ for _ in ()).throw(RuntimeError("offline")))
        result = process_source(failing, self.root, self.now + timedelta(hours=1))
        self.assertEqual(list((self.root / "archive" / "test").glob("*.json.gz")), original_paths)
        self.assertEqual(result["last_success"], iso(self.now))
        self.assertTrue(result["health"]["stale"])
        self.assertEqual(result["processed_at"], iso(self.now + timedelta(hours=1)))

    def test_old_issued_run_is_stale_even_if_recently_downloaded(self):
        rows = [{**r, "issued_at": iso(self.now - timedelta(hours=18))} for r in self.records()]
        result = process_source(self.definition(lambda root, now: (rows, iso(self.now), {})), self.root, self.now)
        self.assertTrue(result["health"]["stale"])
        self.assertEqual(result["health"]["age_hours"], 18)

    def test_partial_night_is_not_a_complete_forecast(self):
        result = process_source(self.definition(lambda root, now: (self.records()[:2], iso(self.now), {})), self.root, self.now)
        self.assertFalse(result["health"]["stale"])
        self.assertTrue(result["health"]["incomplete"])
        self.assertEqual(result["health"]["state"], "incomplete")

    def test_observation_freshness_uses_last_valid_measurement_not_processing(self):
        source = {"id": "chmi", "kind": "observation", "status": "ok", "records": rows_between(self.now - timedelta(hours=5), 1), "last_success": iso(self.now), "daily": []}
        health = source_health(source, self.now)
        self.assertEqual(health["last_observation_at"], iso(self.now - timedelta(hours=5)))
        self.assertTrue(health["stale"])
        self.assertEqual(health["age_hours"], 5)

    def test_missing_temperature_is_unavailable_not_no_frost(self):
        source = {"id": "test", "kind": "forecast", "status": "ok", "records": [{**r, "temperature": None} for r in self.records()], "last_success": iso(self.now), "daily": []}
        self.assertEqual(source_health(source, self.now)["state"], "unavailable")

    def test_reference_history_is_separate_idempotent_and_preserves_fine_resolution(self):
        rows = native_rows(self.now, 6)
        archive_history(self.root, "chmi", "station", rows, self.now)
        path = self.root / "history/chmi/observation/2026-01-01.json.gz"
        original = path.read_bytes()
        archive_history(self.root, "chmi", "station", rows, self.now + timedelta(hours=1))
        self.assertEqual(path.read_bytes(), original)
        self.assertEqual(len(read_json(path)["records"]), 6)
        self.assertEqual(read_json(path)["records"][0]["interval_hours"], 1 / 6)
        self.assertFalse((self.root / "archive").exists())

    def test_reference_history_can_accept_provider_correction_and_retains_365_days(self):
        rows = native_rows(self.now, 1)
        archive_history(self.root, "chmi", "station", rows, self.now)
        corrected = [{**rows[0], "temperature": -3}]
        archive_history(self.root, "chmi", "station", corrected, self.now)
        path = self.root / "history/chmi/observation/2026-01-01.json.gz"
        self.assertEqual(read_json(path)["records"][0]["temperature"], -3)
        archive_history(self.root, "chmi", "station", [], self.now + timedelta(days=364))
        self.assertTrue(path.exists())
        archive_history(self.root, "chmi", "station", [], self.now + timedelta(days=366))
        self.assertFalse(path.exists())

if __name__ == "__main__":
    unittest.main()
