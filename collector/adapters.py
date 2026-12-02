"""Provider adapters. Each adapter returns provenance-bearing hourly records."""
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from math import asin, cos, radians, sin, sqrt
from urllib.parse import urlencode
from zoneinfo import ZoneInfo
from .aggregate import finite, iso, parse_time
from .config import LOCATION, STATION, TIMEZONE
from .http import fetch_json

def base_record(timestamp, acquired, kind, issued=None):
    return {"time": iso(timestamp), "temperature": None, "precipitation": None,
            "soil_temperature": None, "soil_depth": None, "kind": kind,
            "acquired_at": acquired, "issued_at": issued, "interval_hours": 1,
            "quality": "provider"}

def checked(value, lower, upper):
    return float(value) if finite(value) and lower <= value <= upper else None

def open_meteo(root, now, model="best_match", history=False, forecast_days=16, soil=False):
    parameters = {"latitude": round(LOCATION["latitude"], 4), "longitude": round(LOCATION["longitude"], 4),
                  "hourly": "temperature_2m,precipitation" + (",soil_temperature_0_to_7cm" if soil and history else ",soil_temperature_0cm" if soil else ""),
                  "timezone": "UTC", "models": model}
    if history:
        local_date = now.astimezone(ZoneInfo(TIMEZONE)).date()
        parameters.update({"start_date": (local_date - timedelta(days=15)).isoformat(),
                           "end_date": (local_date - timedelta(days=5)).isoformat()})
        endpoint = "https://archive-api.open-meteo.com/v1/archive"
        key = "openmeteo_era5"
    else:
        parameters["forecast_days"] = forecast_days
        endpoint = "https://api.open-meteo.com/v1/forecast"
        key = "openmeteo_" + model
    payload, acquired = fetch_json(endpoint + "?" + urlencode(parameters), root / "raw" / (key + ".json.gz"), ttl_seconds=21600 if history else 3600, now=now)
    hourly = payload.get("hourly", {})
    # Explicit model requests can suffix returned variable names with model IDs.
    def series(variable):
        return hourly.get(variable, hourly.get(variable + "_" + model, []))
    temperatures = series("temperature_2m")
    precipitation = series("precipitation")
    soil_variable = "soil_temperature_0_to_7cm" if history else "soil_temperature_0cm"
    soil_values = series(soil_variable)
    records = []
    for index, timestamp in enumerate(hourly.get("time", [])):
        stamp = parse_time(timestamp + "Z" if not timestamp.endswith("Z") else timestamp)
        row = base_record(stamp, acquired, "reanalysis" if history else "forecast")
        row["temperature"] = checked(temperatures[index] if index < len(temperatures) else None, -90, 60)
        # Open-Meteo totals end at the timestamp; align to our interval-start
        # convention used by MET next_1_hours and summed CHMI SRA10M.
        row["precipitation"] = checked(precipitation[index + 1] if index + 1 < len(precipitation) else None, 0, 1000)
        row["soil_temperature"] = checked(soil_values[index] if index < len(soil_values) else None, -60, 65)
        if row["soil_temperature"] is not None:
            row["soil_depth"] = "0–7 cm" if history else "0 cm (povrch)"
        if row["temperature"] is not None or row["precipitation"] is not None:
            records.append(row)
    if not any(r["temperature"] is not None for r in records):
        raise ValueError(f"Open-Meteo {model}: nebyla vrácena platná teplota")
    return records, acquired, {"grid": {"latitude": payload.get("latitude"), "longitude": payload.get("longitude"), "elevation": payload.get("elevation")}}

def met_norway(root, now):
    url = "https://api.met.no/weatherapi/locationforecast/2.0/compact?" + urlencode({"lat": round(LOCATION["latitude"], 4), "lon": round(LOCATION["longitude"], 4), "altitude": LOCATION["elevation"]})
    payload, acquired = fetch_json(url, root / "raw" / "met.json.gz", ttl_seconds=10800, now=now)
    properties = payload["properties"]
    issued = properties.get("meta", {}).get("updated_at")
    rows = properties["timeseries"]
    records = []
    for index, point in enumerate(rows):
        stamp = parse_time(point["time"])
        row = base_record(stamp, acquired, "forecast", issued)
        details = point["data"]["instant"]["details"]
        row["temperature"] = checked(details.get("air_temperature"), -90, 60)
        row["precipitation"] = checked(point["data"].get("next_1_hours", {}).get("details", {}).get("precipitation_amount"), 0, 1000)
        if index + 1 < len(rows):
            row["interval_hours"] = (parse_time(rows[index + 1]["time"]) - stamp).total_seconds() / 3600
        elif index > 0:
            row["interval_hours"] = (stamp - parse_time(rows[index - 1]["time"])).total_seconds() / 3600
        records.append(row)
    if not records:
        raise ValueError("MET Norway: prázdná předpověď")
    return records, acquired, {"native_resolution": "1 h, později 6 h; řídké body bez interpolace"}

def station_distance(station=None):
    station = station or STATION
    lat1, lat2 = radians(LOCATION["latitude"]), radians(station["latitude"])
    dlat = lat2 - lat1
    dlon = radians(station["longitude"] - LOCATION["longitude"])
    return round(6371 * 2 * asin(sqrt(sin(dlat / 2) ** 2 + cos(lat1) * cos(lat2) * sin(dlon / 2) ** 2)), 1)

def chmi(root, now, station=None):
    """Preserve native 10-minute observations; separately expose hourly samples."""
    station_meta = station or STATION
    files = []
    errors = []
    def get_day(date):
        compact = date.strftime("%Y%m%d")
        filename = f"10m-{station_meta['id']}-{compact}.json"
        current = date >= now.date() - timedelta(days=1)
        prefix = "now/data" if current else "recent/data/10min"
        url = f"https://opendata.chmi.cz/meteorology/climate/{prefix}/{filename}"
        cache_directory = "chmi" if station_meta["id"] == STATION["id"] else "chmi_" + station_meta["id"]
        return fetch_json(url, root / "raw" / cache_directory / (compact + ".json.gz"), ttl_seconds=3600 if current else 86400, now=now)
    with ThreadPoolExecutor(max_workers=5) as executor:
        futures = {executor.submit(get_day, now.date() - timedelta(days=offset)): offset for offset in range(16)}
        for future in as_completed(futures):
            try:
                files.append(future.result())
            except Exception as error:
                errors.append(str(error))
    if not files:
        raise ValueError("ČHMÚ: nelze stáhnout žádný den měření")
    observed = {}
    native = {}
    rain = defaultdict(dict)
    acquired_latest = max(acquired for _, acquired in files)
    for payload, acquired in files:
        for values in payload.get("data", {}).get("data", {}).get("values", []):
            if len(values) < 6:
                continue
            station, element, timestamp, value, flag, quality = values[:6]
            # QUALITY=5 is the provider's operational, not-yet-validated stream.
            # Preserve it explicitly; a lack of final quality control is not a missing value.
            if element not in ("T", "T05", "SRA10M") or quality not in (0, 5, None) or (flag and not (element == "SRA10M" and flag == "Z")):
                continue
            stamp = parse_time(timestamp)
            if stamp > now or not finite(value):
                continue
            native_stamp = stamp - timedelta(minutes=10) if element == "SRA10M" else stamp
            native_key = iso(native_stamp)
            detail = native.setdefault(native_key, base_record(native_stamp, acquired, "observation"))
            detail["interval_hours"] = 1 / 6
            detail["precipitation_interval_hours"] = 1 / 6
            native_field = "temperature" if element == "T" else "soil_temperature" if element == "T05" else "precipitation"
            detail[native_field] = checked(value, -90 if element == "T" else -60 if element == "T05" else 0, 60 if element == "T" else 65 if element == "T05" else 1000)
            if element == "T05":
                detail["soil_depth"] = "5 cm"
            detail.setdefault("quality_codes", {})[native_field] = quality
            detail["quality"] = "ČHMÚ: QUALITY=0 kvalitní / 5 neznámá kvalita; operativní měření"
            if element == "SRA10M":
                # Provider accumulation ends at stamp; our hourly interval begins at key.
                hour = (stamp - timedelta(minutes=10)).replace(minute=0, second=0, microsecond=0)
                rain[iso(hour)][timestamp] = checked(value, 0, 1000)
            elif stamp.minute == 0 and stamp.second == 0:
                key = iso(stamp)
                row = observed.setdefault(key, base_record(stamp, acquired, "observation"))
                if element == "T":
                    row["temperature"] = checked(value, -90, 60)
                else:
                    row["soil_temperature"] = checked(value, -60, 65)
                    row["soil_depth"] = "5 cm"
                codes = row.setdefault("quality_codes", {})
                codes["temperature" if element == "T" else "soil_temperature"] = quality
                row["quality"] = "ČHMÚ: QUALITY=0 kvalitní / 5 neznámá kvalita; operativní měření"
    for key, row in observed.items():
        values = list(rain.get(key, {}).values())
        if len(values) == 6 and all(v is not None for v in values):
            row["precipitation"] = round(sum(values), 2)
    records = sorted(observed.values(), key=lambda row: row["time"])
    if not any(row["temperature"] is not None for row in records):
        raise ValueError("ČHMÚ Poděbrady: chybí platné měření T")
    details = sorted(native.values(), key=lambda row: row["time"])
    return records, acquired_latest, {"station": {**station_meta, "distance_km": station_distance(station_meta)},
                                       "detail_records": details,
                                       "native_resolution": "10 minut pro extrémy a mráz; hodinové vzorky pro srovnání",
                                       "warnings": [f"Nedostupné denní soubory: {len(errors)}"] if errors else []}
