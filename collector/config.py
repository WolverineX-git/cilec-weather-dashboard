"""Public municipality coordinates; no building plot or investor information."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOCATION = {"name": "Čilec u Nymburka", "latitude": 50.219394, "longitude": 14.981648, "elevation": 196}
SETTINGS = {"day_start": 6, "night_start": 18, "frost_threshold": 0, "cold_threshold": 5}
FRESHNESS_HOURS = {"chmi": 3, "era5": 240, "aladin": 12, "met": 12, "openmeteo": 12, "icon": 12, "gfs": 12, "default": 12}
ARCHIVE_RETENTION_DAYS = 365
TIMEZONE = "Europe/Prague"
STATION = {"name": "Poděbrady", "id": "0-203-0-11617", "latitude": 50.140503,
           "longitude": 15.133554, "elevation": 189}
