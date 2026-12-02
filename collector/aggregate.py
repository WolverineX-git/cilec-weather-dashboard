"""DST-aware local calendar aggregation of UTC, hourly, instantaneous samples.

A sample represents its one-hour UTC slot for threshold-duration indicators.
No missing sample is interpolated or replaced with zero. Six-hour MET points
retain their native resolution and are excluded from hourly duration totals.
"""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from math import isfinite
from statistics import mean
from zoneinfo import ZoneInfo
from .config import SETTINGS, TIMEZONE

UTC = timezone.utc

def parse_time(value):
    result = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if result.tzinfo is None:
        raise ValueError("Every timestamp must include a UTC offset")
    return result.astimezone(UTC)

def iso(value):
    return value.astimezone(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")

def finite(value):
    return isinstance(value, (int, float)) and not isinstance(value, bool) and isfinite(value)

def minimum(values):
    return round(min(values), 2) if values else None

def maximum(values):
    return round(max(values), 2) if values else None

def average(values):
    return round(mean(values), 2) if values else None

def expected_slots(start, end):
    """UTC elapsed hours; local days/nights can contain 23/25 or 11/13 hours."""
    return int((end.astimezone(UTC) - start.astimezone(UTC)).total_seconds() / 3600)

def longest_run(records, threshold):
    longest = current = 0
    previous = None
    for record in sorted(records, key=lambda row: row["time"]):
        timestamp = parse_time(record["time"])
        valid = finite(record.get("temperature")) and record.get("interval_hours", 1) == 1
        if not valid or record["temperature"] >= threshold:
            current = 0
        else:
            current = current + 1 if previous is not None and timestamp - previous == timedelta(hours=1) else 1
            longest = max(longest, current)
        previous = timestamp
    return longest if any(finite(r.get("temperature")) and r.get("interval_hours", 1) == 1 for r in records) else None

def aggregate(records, settings=None, timezone_name=TIMEZONE):
    settings = {**SETTINGS, **(settings or {})}
    zone = ZoneInfo(timezone_name)
    # Kind must be separate, particularly on the current partially observed day.
    grouped = defaultdict(list)
    for record in records:
        local = parse_time(record["time"]).astimezone(zone)
        grouped[(local.date(), record["kind"])].append(record)
    results = []
    kinds = {record["kind"] for record in records}
    for (date, kind), rows in sorted(grouped.items()):
        local_start = datetime.combine(date, datetime.min.time(), zone)
        local_end = local_start + timedelta(days=1)
        day_start = local_start + timedelta(hours=settings["day_start"])
        night_start = local_start + timedelta(hours=settings["night_start"])
        night_end = local_end + timedelta(hours=settings["day_start"])
        day_rows = [r for r in rows if day_start <= parse_time(r["time"]).astimezone(zone) < night_start]
        night_rows = [r for r in records if r["kind"] == kind and night_start <= parse_time(r["time"]).astimezone(zone) < night_end]
        temp = [r["temperature"] for r in rows if finite(r.get("temperature"))]
        day_temp = [r["temperature"] for r in day_rows if finite(r.get("temperature"))]
        night_temp = [r["temperature"] for r in night_rows if finite(r.get("temperature"))]
        hourly = [r for r in rows if finite(r.get("temperature")) and r.get("interval_hours", 1) == 1]
        hourly_night = [r for r in night_rows if finite(r.get("temperature")) and r.get("interval_hours", 1) == 1]
        precipitation = [r["precipitation"] for r in rows if finite(r.get("precipitation"))]
        soil = [r["soil_temperature"] for r in rows if finite(r.get("soil_temperature"))]
        expected = expected_slots(local_start, local_end)
        expected_night = expected_slots(night_start, night_end)
        coverage = {"expected_hours": expected, "temperature_hours": len(hourly),
                    "night_expected_hours": expected_night, "night_hours": len(hourly_night),
                    "day_expected_hours": expected_slots(day_start, night_start),
                    "day_hours": sum(1 for r in day_rows if finite(r.get("temperature")) and r.get("interval_hours", 1) == 1),
                    "precipitation_hours": sum(r.get("precipitation_interval_hours", 1) for r in rows if finite(r.get("precipitation"))),
                    "complete": len(hourly) == expected and len(hourly_night) == expected_night}
        results.append({"date": date.isoformat(), "kind": kind,
                        "maximum": maximum(temp), "minimum": minimum(temp),
                        "day_max": maximum(day_temp), "day_min": minimum(day_temp),
                        "night_min": minimum(night_temp), "mean": average(temp),
                        "frost_hours": sum(r["temperature"] < settings["frost_threshold"] for r in hourly) if hourly else None,
                        "cold_hours": sum(r["temperature"] < settings["cold_threshold"] for r in hourly) if hourly else None,
                        "longest_frost_hours": longest_run(rows, settings["frost_threshold"]),
                        "precipitation": round(sum(precipitation), 2) if precipitation else None,
                        "soil_temperature": average(soil),
                        "soil_depth": next((r.get("soil_depth") for r in rows if r.get("soil_depth")), None),
                        "coverage": coverage})
    return results

def comparable_errors(reference, candidate):
    """Compare only simultaneous hourly air temperatures; never disjoint days."""
    observed = {r["time"]: r["temperature"] for r in reference
                if r.get("kind") == "observation" and finite(r.get("temperature")) and r.get("interval_hours", 1) == 1}
    differences = [abs(r["temperature"] - observed[r["time"]]) for r in candidate
                   if r["time"] in observed and finite(r.get("temperature")) and r.get("interval_hours", 1) == 1
                   and r.get("kind") in ("reanalysis", "archived_forecast")]
    return {"samples": len(differences), "mae": average(differences), "maximum_error": maximum(differences)}
