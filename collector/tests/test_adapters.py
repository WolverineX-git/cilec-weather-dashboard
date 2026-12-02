import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch
from collector.adapters import chmi, met_norway, open_meteo

class AdapterTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.now = datetime(2026, 1, 1, tzinfo=timezone.utc)
    def tearDown(self):
        self.temp.cleanup()
    @patch("collector.adapters.fetch_json")
    def test_openmeteo_precipitation_interval_is_shifted(self, fetch):
        fetch.return_value = ({"hourly": {"time": ["2026-01-01T00:00", "2026-01-01T01:00"],
                                "temperature_2m": [2, 3], "precipitation": [9, 1]}}, "2026-01-01T00:00:00Z")
        records, _, _ = open_meteo(self.root, self.now)
        self.assertEqual(records[0]["precipitation"], 1)
        self.assertIsNone(records[1]["precipitation"])
        self.assertIsNone(records[0]["issued_at"])
    @patch("collector.adapters.fetch_json")
    def test_openmeteo_null_temperature_not_fabricated(self, fetch):
        fetch.return_value = ({"hourly": {"time": ["2026-01-01T00:00", "2026-01-01T01:00"],
                                "temperature_2m": [None, 3], "precipitation": [0, 1]}}, "2026-01-01T00:00:00Z")
        records, _, _ = open_meteo(self.root, self.now)
        self.assertIsNone(records[0]["temperature"])
        self.assertEqual(records[1]["temperature"], 3)
    @patch("collector.adapters.fetch_json")
    def test_met_sixhour_points_remain_native(self, fetch):
        fetch.return_value = ({"properties": {"meta": {"updated_at": "2026-01-01T00:00:00Z"},
                              "timeseries": [{"time": f"2026-01-01T{hour:02}:00:00Z", "data": {"instant": {"details": {"air_temperature": -2}}}}
                                             for hour in (0, 6, 12)]}}, "2026-01-01T00:00:00Z")
        records, _, _ = met_norway(self.root, self.now)
        self.assertEqual(len(records), 3)
        self.assertTrue(all(r["interval_hours"] == 6 for r in records))
        self.assertTrue(all(r["precipitation"] is None for r in records))
    @patch("collector.adapters.fetch_json")
    def test_chmi_unknown_quality_preserved_suspect_rejected(self, fetch):
        payload = {"data": {"data": {"values": [
            ["0-203-0-11617", "T", "2026-01-01T00:00:00Z", -2, "", 5],
            ["0-203-0-11617", "T", "2025-12-31T23:00:00Z", 8, "", 1],
            ["0-203-0-11617", "T05", "2026-01-01T00:00:00Z", 1, "", 0]]}}}
        fetch.return_value = (payload, "2026-01-01T00:00:00Z")
        records, _, _ = chmi(self.root, self.now)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["temperature"], -2)
        self.assertEqual(records[0]["quality_codes"]["temperature"], 5)
        self.assertEqual(records[0]["soil_depth"], "5 cm")

if __name__ == "__main__":
    unittest.main()
