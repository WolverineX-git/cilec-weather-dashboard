"""Run with ``python -m collector``. No account or API secret is required."""
import argparse
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
from .aggregate import aggregate, comparable_errors, iso, parse_time
from .adapters import chmi, met_norway, open_meteo
from .config import LOCATION, ROOT, SETTINGS, TIMEZONE
from .storage import archive_forecast, merge_records, read_json, write_json

SOURCES = [
    {"id": "chmi", "name": "ČHMÚ · Poděbrady", "provider": "ČHMÚ", "model": "Poděbrady 0-203-0-11617", "color": "#2e8b6c", "kind": "observation", "url": "https://opendata.chmi.cz/meteorology/climate/", "attribution": "Český hydrometeorologický ústav · CC BY 4.0 · operativní měření", "license_url": "https://opendata.chmi.cz/", "adapter": chmi},
    {"id": "era5", "name": "Open-Meteo · ERA5", "provider": "Open-Meteo / Copernicus", "model": "ERA5 reanalysis", "color": "#75964b", "kind": "reanalysis", "url": "https://open-meteo.com/en/docs/historical-weather-api", "attribution": "Open-Meteo.com · CC BY 4.0 · Copernicus ERA5 (reanalýza)", "license_url": "https://open-meteo.com/en/licence", "adapter": lambda root, now: open_meteo(root, now, "era5", history=True, soil=True)},
    {"id": "aladin", "name": "ČHMÚ · ALADIN 1 km", "provider": "ČHMÚ via Open-Meteo", "model": "chmi_aladin_cz_1km", "color": "#8c65c5", "kind": "forecast", "url": "https://open-meteo.com/en/docs/chmi-api", "attribution": "ČHMÚ ALADIN CZ 1 km prostřednictvím Open-Meteo.com · CC BY 4.0", "license_url": "https://open-meteo.com/en/licence", "adapter": lambda root, now: open_meteo(root, now, "chmi_aladin_cz_1km", forecast_days=3)},
    {"id": "met", "name": "Yr · MET Norway", "provider": "MET Norway", "model": "Locationforecast / ECMWF", "color": "#d58a32", "kind": "forecast", "url": "https://api.met.no/weatherapi/locationforecast/2.0/documentation", "attribution": "Data from MET Norway · CC BY 4.0 · Yr / Locationforecast", "license_url": "https://api.met.no/license_data.html", "adapter": met_norway},
    {"id": "openmeteo", "name": "Open-Meteo · ECMWF IFS", "provider": "Open-Meteo / ECMWF", "model": "ecmwf_ifs025", "color": "#4679c5", "kind": "forecast", "url": "https://open-meteo.com/en/docs/ecmwf-api", "attribution": "Open-Meteo.com · ECMWF IFS 0.25° · CC BY 4.0", "license_url": "https://open-meteo.com/en/licence", "adapter": lambda root, now: open_meteo(root, now, "ecmwf_ifs025", forecast_days=16)},
    {"id": "icon", "name": "Open-Meteo · ICON", "provider": "Open-Meteo / DWD", "model": "icon_seamless", "color": "#c26662", "kind": "forecast", "url": "https://open-meteo.com/en/docs/dwd-api", "attribution": "Open-Meteo.com · DWD ICON Seamless · CC BY 4.0", "license_url": "https://open-meteo.com/en/licence", "adapter": lambda root, now: open_meteo(root, now, "icon_seamless", forecast_days=8)},
    {"id": "gfs", "name": "Open-Meteo · GFS", "provider": "Open-Meteo / NOAA", "model": "gfs_seamless", "color": "#428f9c", "kind": "forecast", "url": "https://open-meteo.com/en/docs/gfs-api", "attribution": "Open-Meteo.com · NOAA GFS Seamless · CC BY 4.0", "license_url": "https://open-meteo.com/en/licence", "adapter": lambda root, now: open_meteo(root, now, "gfs_seamless", forecast_days=16, soil=True)},
]

def process_source(definition, root, now, settings=None):
    metadata = {key: value for key, value in definition.items() if key != "adapter"}
    cache = root / "normalized" / (definition["id"] + ".json.gz")
    previous = read_json(cache, {})
    try:
        records, acquired, extras = definition["adapter"](root, now)
        if definition["kind"] != "forecast":
            records = merge_records(previous.get("records", []), records)
        else:
            archive_forecast(root, definition["id"], records, acquired)
            archived = []
            for record in previous.get("records", []):
                stamp = parse_time(record["time"])
                if stamp < now.replace(minute=0, second=0, microsecond=0) and parse_time(record["acquired_at"]) <= stamp:
                    archived.append({**record, "kind": "archived_forecast"})
            records = merge_records(archived, records)
        oldest = now - timedelta(days=16)
        records = [row for row in records if parse_time(row["time"]) >= oldest]
        source = {**metadata, **extras, "status": "ok", "last_success": acquired, "error": None,
                  "records": records, "daily": aggregate(records, settings=settings)}
        write_json(cache, source)
    except Exception as error:
        source = {**metadata, **previous, "status": "stale" if previous.get("records") else "unavailable",
                  "error": str(error), "last_success": previous.get("last_success"),
                  "records": previous.get("records", []), "daily": aggregate(previous.get("records", []), settings=settings)}
    return source

def run(data_root=None, output=None, now=None):
    data_root = Path(data_root or ROOT / "data")
    output = Path(output or ROOT / "public" / "data" / "dashboard.json")
    now = now or datetime.now(timezone.utc)
    configuration = read_json(ROOT / "config" / "settings.json", SETTINGS)
    settings = {**SETTINGS, **configuration}
    if not 0 <= settings["day_start"] < settings["night_start"] <= 23:
        raise ValueError("Denní interval musí splňovat 0 ≤ day_start < night_start ≤ 23")
    sources = []
    for definition in SOURCES:
        print(f"Načítám {definition['name']}…", flush=True)
        source = process_source(definition, data_root, now, settings)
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
    payload = {"schema_version": 1, "generated_at": iso(now), "timezone": TIMEZONE,
               "location": LOCATION, "settings": settings,
               "period": {"start": start.isoformat(), "today": local_today.isoformat(), "end": end.isoformat()},
               "sources": sources,
               "methodology": {"night": "Noc náleží datu svého začátku; 18:00–06:00 následujícího dne.",
                               "duration": "Hodinové okamžité vzorky; počty hodin jsou orientační, řídké šestihodinové body se nezapočítávají.",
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
