"""Run with ``python -m collector``. No account or API secret is required."""
import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
from .aggregate import aggregate, comparable_errors, finite, frost_events, iso, parse_time
from .adapters import chmi, met_norway, open_meteo
from .config import ARCHIVE_RETENTION_DAYS, FRESHNESS_HOURS, LOCATION, ROOT, SETTINGS, TIMEZONE
from .storage import archive_forecast, archive_history, merge_records, read_json, write_json

SOURCES = [
    {"id": "chmi", "name": "ČHMÚ · Poděbrady", "provider": "ČHMÚ", "model": "Poděbrady 0-203-0-11617", "color": "#2e8b6c", "kind": "observation", "url": "https://opendata.chmi.cz/meteorology/climate/", "attribution": "Český hydrometeorologický ústav · CC BY 4.0 · operativní měření", "license_url": "https://opendata.chmi.cz/", "adapter": chmi},
    {"id": "era5", "name": "Open-Meteo · ERA5", "provider": "Open-Meteo / Copernicus", "model": "ERA5 reanalysis", "color": "#75964b", "kind": "reanalysis", "url": "https://open-meteo.com/en/docs/historical-weather-api", "attribution": "Open-Meteo.com · CC BY 4.0 · Copernicus ERA5 (reanalýza)", "license_url": "https://open-meteo.com/en/licence", "adapter": lambda root, now: open_meteo(root, now, "era5", history=True, soil=True)},
    {"id": "aladin", "name": "ČHMÚ · ALADIN 1 km", "provider": "ČHMÚ via Open-Meteo", "model": "chmi_aladin_cz_1km", "color": "#8c65c5", "kind": "forecast", "url": "https://open-meteo.com/en/docs/chmi-api", "attribution": "ČHMÚ ALADIN CZ 1 km prostřednictvím Open-Meteo.com · CC BY 4.0", "license_url": "https://open-meteo.com/en/licence", "adapter": lambda root, now: open_meteo(root, now, "chmi_aladin_cz_1km", forecast_days=3)},
    {"id": "met", "name": "Yr · MET Norway", "provider": "MET Norway", "model": "Locationforecast / ECMWF", "color": "#d58a32", "kind": "forecast", "url": "https://api.met.no/weatherapi/locationforecast/2.0/documentation", "attribution": "Data from MET Norway · CC BY 4.0 · Yr / Locationforecast", "license_url": "https://api.met.no/license_data.html", "adapter": met_norway},
    {"id": "openmeteo", "name": "Open-Meteo · ECMWF IFS", "provider": "Open-Meteo / ECMWF", "model": "ecmwf_ifs025", "color": "#4679c5", "kind": "forecast", "url": "https://open-meteo.com/en/docs/ecmwf-api", "attribution": "Open-Meteo.com · ECMWF IFS 0.25° · CC BY 4.0", "license_url": "https://open-meteo.com/en/licence", "adapter": lambda root, now: open_meteo(root, now, "ecmwf_ifs025", forecast_days=16)},
    {"id": "icon", "name": "Open-Meteo · ICON", "provider": "Open-Meteo / DWD", "model": "icon_seamless", "color": "#c26662", "kind": "forecast", "url": "https://open-meteo.com/en/docs/dwd-api", "attribution": "Open-Meteo.com · DWD ICON Seamless · CC BY 4.0", "license_url": "https://open-meteo.com/en/licence", "adapter": lambda root, now: open_meteo(root, now, "icon_seamless", forecast_days=8)},
    {"id": "gfs", "name": "Open-Meteo · GFS", "provider": "Open-Meteo / NOAA", "model": "gfs_seamless", "color": "#428f9c", "kind": "forecast", "url": "https://open-meteo.com/en/docs/gfs-api", "attribution": "Open-Meteo.com · NOAA GFS Seamless · CC BY 4.0", "license_url": "https://open-meteo.com/en/licence", "adapter": lambda root, now: open_meteo(root, now, "gfs_seamless", forecast_days=16, soil=True)},
]

def source_health(source, now, settings=None):
    settings = settings or {}
    rules = {**FRESHNESS_HOURS, **settings.get("freshness_hours", {})}
    limit = rules.get(source["id"], rules["chmi"] if source.get("kind") == "observation" else rules["default"])
    available = [r for r in source.get("records", []) if finite(r.get("temperature"))]
    native = source.get("detail_records") or source.get("records", [])
    observations = [r for r in native if r.get("kind") == "observation" and finite(r.get("temperature"))]
    latest_observation = max((r["time"] for r in observations), default=None)
    latest_valid = max((r["time"] for r in available), default=None)
    acquired = source.get("last_success")
    age = max(0, (now - parse_time(acquired)).total_seconds() / 3600) if acquired else None
    issued = max((r["issued_at"] for r in available if r.get("issued_at")), default=None)
    reference_age = age
    if source.get("kind") == "observation" and latest_observation:
        reference_age = max(age or 0, (now - parse_time(latest_observation)).total_seconds() / 3600)
    elif source.get("kind") == "forecast" and issued:
        reference_age = max(age or 0, (now - parse_time(issued)).total_seconds() / 3600)
    stale = source.get("status") == "stale" or reference_age is None or reference_age > limit
    future = [r for r in available if r.get("kind") == "forecast" and parse_time(r["time"]) >= now.replace(minute=0, second=0, microsecond=0)]
    usable = bool(future) if source.get("kind") == "forecast" else bool(available)
    today = now.astimezone(ZoneInfo(TIMEZONE)).date().isoformat()
    today_rows = [d for d in source.get("daily", []) if d["date"] == today]
    incomplete = any(not d["coverage"]["complete"] for d in today_rows) if today_rows else True
    state = "unavailable" if not usable else "stale" if stale else "incomplete" if incomplete else "current"
    return {"state": state, "available": usable, "stale": stale,
            "incomplete": incomplete, "age_hours": round(reference_age, 3) if reference_age is not None else None,
            "acquisition_age_hours": round(age, 3) if age is not None else None,
            "max_age_hours": limit, "last_observation_at": latest_observation,
            "latest_valid_at": latest_valid, "issued_at": issued, "last_success": acquired,
            "checked_at": iso(now), "current_period_complete": not incomplete}

def process_source(definition, root, now, settings=None):
    settings = settings or {}
    metadata = {key: value for key, value in definition.items() if key != "adapter"}
    metadata["mode"] = "production"
    cache = root / "normalized" / (definition["id"] + ".json.gz")
    previous = read_json(cache, {})
    try:
        records, acquired, extras = definition["adapter"](root, now)
        extras = dict(extras)
        details = extras.pop("detail_records", [])
        if definition["kind"] != "forecast":
            records = merge_records(previous.get("records", []), records)
            if details:
                details = merge_records(previous.get("detail_records", []), details)
            archive_history(root, definition["id"], definition.get("model", definition["id"]),
                            details or records, now, settings.get("archive_retention_days", ARCHIVE_RETENTION_DAYS))
        else:
            archive_forecast(root, definition["id"], records, acquired, model=definition.get("model"),
                             retention_days=settings.get("archive_retention_days", ARCHIVE_RETENTION_DAYS), now=now)
            archived = []
            for record in previous.get("records", []):
                stamp = parse_time(record["time"])
                if stamp < now.replace(minute=0, second=0, microsecond=0) and parse_time(record["acquired_at"]) <= stamp:
                    archived.append({**record, "kind": "archived_forecast"})
            # Archive the complete provider response first. Only the public view
            # drops expired forecast slots; a cached snapshot is never shortened.
            current = [r for r in records if parse_time(r["time"]) >= now.replace(minute=0, second=0, microsecond=0)]
            for record in records:
                stamp = parse_time(record["time"])
                if stamp < now.replace(minute=0, second=0, microsecond=0) and parse_time(record["acquired_at"]) <= stamp:
                    archived.append({**record, "kind": "archived_forecast"})
            records = merge_records(archived, current)
        oldest = now - timedelta(days=16)
        records = [row for row in records if parse_time(row["time"]) >= oldest]
        details = [row for row in details if parse_time(row["time"]) >= oldest]
        native = details or records
        source = {**metadata, **extras, "status": "ok", "last_success": acquired, "error": None,
                  "records": records, "detail_records": details, "daily": aggregate(native, settings=settings)}
    except Exception as error:
        source = {**metadata, **previous, "status": "stale" if previous.get("records") else "unavailable",
                  "error": str(error), "last_success": previous.get("last_success"),
                  "records": previous.get("records", []), "detail_records": previous.get("detail_records", []),
                  "daily": aggregate(previous.get("detail_records") or previous.get("records", []), settings=settings)}
    source["mode"] = "production"
    source["processed_at"] = iso(now)
    source["last_checked_at"] = iso(now)
    source["frost_events"] = frost_events(source.get("detail_records") or source["records"], settings.get("frost_threshold", 0), source["id"], now)
    source["health"] = source_health(source, now, settings)
    if source.get("last_success"):
        write_json(cache, source)
    return source

def run(data_root=None, output=None, now=None):
    data_root = Path(data_root or ROOT / "data")
    output = Path(output or ROOT / "public" / "data" / "dashboard.json")
    now = now or datetime.now(timezone.utc)
    configuration = read_json(ROOT / "config" / "settings.json", SETTINGS)
    settings = {**SETTINGS, **configuration}
    if not 0 <= settings["day_start"] < settings["night_start"] <= 23:
        raise ValueError("Denní interval musí splňovat 0 ≤ day_start < night_start ≤ 23")
    if not isinstance(settings.get("archive_retention_days", ARCHIVE_RETENTION_DAYS), int) or settings.get("archive_retention_days", ARCHIVE_RETENTION_DAYS) < 365:
        raise ValueError("Produkční archive_retention_days musí být alespoň 365 dnů")
    for key, limit in settings.get("freshness_hours", {}).items():
        if not finite(limit) or limit <= 0:
            raise ValueError(f"Neplatné freshness_hours pro {key}")
    definitions = list(SOURCES)
    for station in settings.get("additional_stations", []):
        if station["id"] == "0-203-0-11617":
            continue
        source_id = station.get("source_id", "chmi_" + station["id"])
        if any(s["id"] == source_id for s in definitions):
            raise ValueError("Duplicitní identifikátor doplňkové stanice")
        definitions.append({**SOURCES[0], "id": source_id, "name": "ČHMÚ · " + station["name"],
                            "model": station["name"] + " " + station["id"], "color": station.get("color", "#658f51"),
                            "adapter": lambda root, now, station=station: chmi(root, now, station)})
    sources = []
    families = {"met": "ecmwf_ifs", "openmeteo": "ecmwf_ifs", "aladin": "aladin", "icon": "icon", "gfs": "gfs"}
    for definition in definitions:
        print(f"Načítám {definition['name']}…", flush=True)
        source = process_source(definition, data_root, now, settings)
        source["model_family"] = families.get(source["id"], source.get("model", source["id"]))
        sources.append(source)
        print(f"  {source['status']}: {len(source['records'])} časových vzorků" + (f" · {source['error']}" if source.get("error") else ""), flush=True)
    reference = next((s for s in sources if s["id"] == "chmi"), {"records": []})
    for source in sources:
        if source["id"] != "chmi":
            source["reference_errors"] = comparable_errors(reference["records"], source["records"])
    local_today = now.astimezone(ZoneInfo(TIMEZONE)).date()
    start = local_today - timedelta(days=14)
    end = local_today + timedelta(days=14)
    # Keep one extra morning for the final night's aggregation, but dashboard window is explicit.
    payload = {"schema_version": 2, "version": "1.1.0", "mode": "production", "generated_at": iso(now), "timezone": TIMEZONE,
               "location": LOCATION, "settings": settings,
               "period": {"start": start.isoformat(), "today": local_today.isoformat(), "end": end.isoformat()},
               "sources": sources,
               "methodology": {"night": "Noc náleží datu svého začátku; 18:00–06:00 následujícího dne.",
                               "duration": "ČHMÚ: 10minutové vzorky, modely: hodinové vzorky; délky jsou diskrétní aproximace, řídké šestihodinové body se nezapočítávají.",
                               "spread": "Rozpětí dostupných modelů není interval spolehlivosti; Yr a IFS nejsou nezávislé modely.",
                               "history": "ČHMÚ = operativní měření stanice; ERA5 = zpětná modelová reanalýza se zpožděním přibližně 5 dnů."}}
    if not any(s["records"] for s in sources):
        raise RuntimeError("Žádný zdroj neposkytl data; předchozí dashboard zůstává beze změny.")
    write_json(output, payload)
    write_json(data_root / "daily" / "aggregates.json.gz", {s["id"]: s["daily"] for s in sources})
    # Bound raw history as well as archived forecasts.
    for path in (data_root / "raw" / "chmi").glob("*.json.gz"):
        try:
            if datetime.strptime(path.name[:8], "%Y%m%d").date() < now.date() - timedelta(days=20):
                path.unlink()
        except ValueError:
            pass
    return payload

def main():
    parser = argparse.ArgumentParser(description="Sbírání skutečných meteorologických dat pro Čilec")
    parser.add_argument("--data-dir", type=Path, default=ROOT / "data")
    parser.add_argument("--output", type=Path, default=ROOT / "public" / "data" / "dashboard.json")
    args = parser.parse_args()
    run(args.data_dir, args.output)

if __name__ == "__main__":
    main()
