import unittest
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from collector.aggregate import aggregate, comparable_errors, iso, longest_run, parse_time

UTC = timezone.utc

def rows_between(start, hours, temperature=-1, kind="observation", interval=1):
    return [{"time": iso(start + timedelta(hours=index)), "temperature": temperature,
             "precipitation": None, "soil_temperature": None, "soil_depth": None,
             "kind": kind, "interval_hours": interval, "acquired_at": iso(start), "issued_at": None}
            for index in range(hours)]

class AggregateTests(unittest.TestCase):
    def test_calendar_and_night_assignment(self):
        rows = rows_between(datetime(2026, 1, 1, 23, tzinfo=UTC), 36)
        for row in rows:
            hour = parse_time(row["time"]).astimezone(ZoneInfo("Europe/Prague")).hour
            row["temperature"] = -4 if hour >= 18 or hour < 6 else 8
        first = aggregate(rows)[0]
        self.assertEqual(first["date"], "2026-01-02")
        self.assertEqual((first["day_max"], first["day_min"], first["night_min"]), (8, 8, -4))
        self.assertEqual(first["frost_hours"], 12)
        self.assertTrue(first["coverage"]["complete"])

    def test_spring_day_has_23_hours_and_night_11(self):
        rows = rows_between(datetime(2026, 3, 27, 23, tzinfo=UTC), 72)
        by_date = {r["date"]: r for r in aggregate(rows)}
        self.assertEqual(by_date["2026-03-29"]["coverage"]["expected_hours"], 23)
        self.assertEqual(by_date["2026-03-29"]["frost_hours"], 23)
        self.assertEqual(by_date["2026-03-28"]["coverage"]["night_expected_hours"], 11)
        self.assertTrue(by_date["2026-03-29"]["coverage"]["complete"])

    def test_autumn_day_has_25_hours_and_night_13(self):
        rows = rows_between(datetime(2026, 10, 23, 22, tzinfo=UTC), 80)
        by_date = {r["date"]: r for r in aggregate(rows)}
        self.assertEqual(by_date["2026-10-25"]["coverage"]["expected_hours"], 25)
        self.assertEqual(by_date["2026-10-25"]["frost_hours"], 25)
        self.assertEqual(by_date["2026-10-24"]["coverage"]["night_expected_hours"], 13)

    def test_missing_is_not_zero(self):
        rows = rows_between(datetime(2026, 1, 1, tzinfo=UTC), 4, temperature=None)
        result = aggregate(rows)[0]
        for field in ("minimum", "maximum", "mean", "frost_hours", "cold_hours", "precipitation", "soil_temperature", "longest_frost_hours"):
            self.assertIsNone(result[field], field)
        self.assertFalse(result["coverage"]["complete"])

    def test_missing_sample_breaks_frost_run(self):
        rows = rows_between(datetime(2026, 1, 1, tzinfo=UTC), 7)
        rows[2]["temperature"] = None
        self.assertEqual(longest_run(rows, 0), 4)
        rows.pop(4)
        self.assertEqual(longest_run(rows, 0), 2)

    def test_strict_thresholds(self):
        rows = rows_between(datetime(2026, 1, 1, tzinfo=UTC), 5)
        for row, value in zip(rows, [-1, 0, 4.9, 5, 6]):
            row["temperature"] = value
        result = aggregate(rows)[0]
        self.assertEqual((result["frost_hours"], result["cold_hours"]), (1, 3))

    def test_custom_boundaries(self):
        rows = rows_between(datetime(2026, 1, 1, tzinfo=UTC), 36, temperature=1)
        result = aggregate(rows, {"day_start": 8, "night_start": 20, "frost_threshold": 2})[0]
        self.assertEqual(result["frost_hours"], 23)
        self.assertEqual(result["coverage"]["night_expected_hours"], 12)

    def test_kind_is_never_blended(self):
        stamp = datetime(2026, 1, 1, tzinfo=UTC)
        rows = rows_between(stamp, 2, temperature=-2) + rows_between(stamp, 2, temperature=8, kind="forecast")
        results = aggregate(rows)
        self.assertEqual(len(results), 2)
        self.assertEqual({r["mean"] for r in results}, {-2, 8})

    def test_sparse_met_does_not_invent_hours(self):
        rows = rows_between(datetime(2026, 1, 1, tzinfo=UTC), 4, interval=6)
        result = aggregate(rows)[0]
        self.assertIsNone(result["frost_hours"])
        self.assertEqual(result["coverage"]["temperature_hours"], 0)
        self.assertFalse(result["coverage"]["complete"])
        self.assertEqual(result["minimum"], -1)

    def test_reference_comparison_uses_matching_times_and_kind(self):
        stamp = datetime(2026, 1, 1, tzinfo=UTC)
        observed = rows_between(stamp, 3, temperature=1)
        model = rows_between(stamp, 2, temperature=3, kind="reanalysis")
        model += rows_between(stamp + timedelta(days=1), 2, temperature=20, kind="reanalysis")
        errors = comparable_errors(observed, model)
        self.assertEqual(errors, {"samples": 2, "mae": 2, "maximum_error": 2})
        for row in model:
            row["kind"] = "forecast"
        self.assertEqual(comparable_errors(observed, model)["samples"], 0)

    def test_naive_timestamp_rejected(self):
        with self.assertRaises(ValueError):
            parse_time("2026-01-01T00:00:00")

    def test_precipitation_missing_remains_partial(self):
        rows = rows_between(datetime(2026, 1, 1, tzinfo=UTC), 3)
        rows[0]["precipitation"] = 0
        rows[2]["precipitation"] = 1.4
        result = aggregate(rows)[0]
        self.assertEqual(result["precipitation"], 1.4)
        self.assertEqual(result["coverage"]["precipitation_hours"], 2)

    def test_nonfinite_temperature_not_counted(self):
        rows = rows_between(datetime(2026, 1, 1, tzinfo=UTC), 3)
        rows[1]["temperature"] = float("nan")
        result = aggregate(rows)[0]
        self.assertEqual(result["coverage"]["temperature_hours"], 2)
        self.assertEqual(result["frost_hours"], 2)

if __name__ == "__main__":
    unittest.main()
