"""Local calendar statistics and discrete frost events, without interpolation."""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from hashlib import sha256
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

def hours(value):
    return round(value, 6)

def supported_interval(record):
    """Six-hour instantaneous values do not prove six continuous hours."""
    interval = record.get("interval_hours", 1)
    return interval if finite(interval) and 0 < interval <= 1 else 0

def expected_slots(start, end):
    return int((end.astimezone(UTC) - start.astimezone(UTC)).total_seconds() / 3600)

def longest_run(records, threshold):
    longest = current = 0
    previous_end = None
    supported = False
    for record in sorted(records, key=lambda row: row["time"]):
        timestamp = parse_time(record["time"])
        interval = supported_interval(record)
        valid = finite(record.get("temperature")) and interval > 0
        supported |= valid
        if not valid or record["temperature"] >= threshold:
            current = 0
        else:
            current = current + interval if previous_end == timestamp else interval
            longest = max(longest, current)
        previous_end = timestamp + timedelta(hours=interval) if valid else None
    return hours(longest) if supported else None

def aggregate(records, settings=None, timezone_name=TIMEZONE):
    settings = {**SETTINGS, **(settings or {})}
    zone = ZoneInfo(timezone_name)
    grouped = defaultdict(list)
    by_kind = defaultdict(list)
    for record in records:
        local = parse_time(record["time"]).astimezone(zone)
        grouped[(local.date(), record["kind"])].append(record)
        by_kind[record["kind"]].append(record)
    results = []
    for (date, kind), rows in sorted(grouped.items()):
        local_start = datetime.combine(date, datetime.min.time(), zone)
        local_end = local_start + timedelta(days=1)
        day_start = local_start + timedelta(hours=settings["day_start"])
        night_start = local_start + timedelta(hours=settings["night_start"])
        night_end = local_end + timedelta(hours=settings["day_start"])
        day_rows = [r for r in rows if day_start <= parse_time(r["time"]).astimezone(zone) < night_start]
        night_rows = [r for r in by_kind[kind] if night_start <= parse_time(r["time"]).astimezone(zone) < night_end]
        valid = [r for r in rows if finite(r.get("temperature"))]
        temp = [r["temperature"] for r in valid]
        day_temp = [r["temperature"] for r in day_rows if finite(r.get("temperature"))]
        night_temp = [r["temperature"] for r in night_rows if finite(r.get("temperature"))]
        resolved = [r for r in valid if supported_interval(r)]
        available = hours(sum(supported_interval(r) for r in resolved))
        available_day = hours(sum(supported_interval(r) for r in day_rows if finite(r.get("temperature"))))
        available_night = hours(sum(supported_interval(r) for r in night_rows if finite(r.get("temperature"))))
        precipitation = [r["precipitation"] for r in rows if finite(r.get("precipitation"))]
        soil = [r["soil_temperature"] for r in rows if finite(r.get("soil_temperature"))]
        expected = expected_slots(local_start, local_end)
        expected_night = expected_slots(night_start, night_end)
        steps = [r.get("interval_hours", 1) * 60 for r in rows if finite(r.get("interval_hours", 1))]
        coverage = {"expected_hours": expected, "temperature_hours": available,
                    "night_expected_hours": expected_night, "night_hours": available_night,
                    "day_expected_hours": expected_slots(day_start, night_start), "day_hours": available_day,
                    "precipitation_hours": hours(sum(r.get("precipitation_interval_hours", supported_interval(r) or 1) for r in rows if finite(r.get("precipitation")))),
                    "complete": abs(available - expected) < 1e-5 and abs(available_night - expected_night) < 1e-5,
                    "temperature_samples": len(valid), "day_samples": len(day_temp), "night_samples": len(night_temp),
                    "resolution_minutes": round(min(steps), 3) if steps else None}
        results.append({"date": date.isoformat(), "kind": kind,
                        "maximum": maximum(temp), "minimum": minimum(temp),
                        "day_max": maximum(day_temp), "day_min": minimum(day_temp), "night_min": minimum(night_temp),
                        "mean": average(temp),
                        "frost_hours": hours(sum(supported_interval(r) for r in resolved if r["temperature"] < settings["frost_threshold"])) if resolved else None,
                        "cold_hours": hours(sum(supported_interval(r) for r in resolved if r["temperature"] < settings["cold_threshold"])) if resolved else None,
                        "longest_frost_hours": longest_run(rows, settings["frost_threshold"]),
                        "precipitation": round(sum(precipitation), 2) if precipitation else None,
                        "soil_temperature": average(soil),
                        "soil_depth": next((r.get("soil_depth") for r in rows if r.get("soil_depth")), None),
                        "coverage": coverage})
    return results

def frost_events(records, threshold=0, source_id=None, now=None):
    """Runs of samples, retaining sampling bounds rather than guessed crossings."""
    by_kind = defaultdict(dict)
    for record in records:
        by_kind[record["kind"]][record["time"]] = record
    events = []
    now = now or datetime.now(UTC)
    for kind, unique in sorted(by_kind.items()):
        ordered = sorted(unique.values(), key=lambda row: row["time"])
        run = []
        start_boundary = "unknown"
        previous = None
        def finish(end_boundary, terminal=False):
            nonlocal run
            if not run:
                return
            first, last = run[0], run[-1]
            interval = supported_interval(last)
            end = parse_time(last["time"]) + timedelta(hours=interval)
            samples = [r["temperature"] for r in run]
            complete = start_boundary == "confirmed" and end_boundary == "confirmed" and bool(interval)
            ongoing = terminal and kind == "observation" and bool(interval) and now - parse_time(last["time"]) <= timedelta(hours=max(interval * 2, 1))
            status = "ongoing" if ongoing else "unconfirmed" if not complete else "forecast" if kind == "forecast" else "completed"
            identity = f"{source_id}|{kind}|{first['time']}|{threshold}"
            events.append({"id": sha256(identity.encode()).hexdigest()[:16], "source_id": source_id, "kind": kind,
                           "start": first["time"], "end": iso(end),
                           "duration_hours": hours(sum(supported_interval(r) for r in run)) if interval else None,
                           "minimum": minimum(samples), "mean": average(samples),
                           "resolution_minutes": round(min(r.get("interval_hours", 1) for r in run) * 60, 3),
                           "sample_count": len(run), "ongoing": ongoing,
                           "status": status, "threshold": threshold,
                           "coverage": {"complete": complete, "boundary_start": start_boundary,
                                        "boundary_end": end_boundary, "gaps": "gap" in (start_boundary, end_boundary)}})
            run = []
        for record in ordered:
            timestamp = parse_time(record["time"])
            valid = finite(record.get("temperature"))
            step = supported_interval(record)
            contiguous = previous is not None and supported_interval(previous) > 0 and parse_time(previous["time"]) + timedelta(hours=supported_interval(previous)) == timestamp
            if run and not contiguous:
                finish("gap")
            if not valid or record["temperature"] >= threshold:
                finish("confirmed" if valid and contiguous else "gap")
            elif not step:
                start_boundary = "gap" if previous is not None else "unknown"
                run = [record]
                finish("gap")
            else:
                if not run:
                    start_boundary = "confirmed" if contiguous and finite(previous.get("temperature")) and previous["temperature"] >= threshold else "gap" if previous is not None else "unknown"
                run.append(record)
            previous = record
        finish("unknown", terminal=True)
    return sorted(events, key=lambda event: (event["start"], event["kind"]))

def comparable_errors(reference, candidate):
    observed = {r["time"]: r["temperature"] for r in reference
                if r.get("kind") == "observation" and finite(r.get("temperature")) and r.get("interval_hours", 1) == 1}
    differences = [abs(r["temperature"] - observed[r["time"]]) for r in candidate
                   if r["time"] in observed and finite(r.get("temperature")) and r.get("interval_hours", 1) == 1
                   and r.get("kind") in ("reanalysis", "archived_forecast")]
    return {"samples": len(differences), "mae": average(differences), "maximum_error": maximum(differences)}
