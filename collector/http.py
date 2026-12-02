"""Official HTTP JSON access with bounded retries, caching, and descriptive UA."""
import os
import ssl
import gzip
import json
import time
import urllib.error
import urllib.request
import certifi
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from .aggregate import iso, parse_time
from .storage import read_json, write_json

USER_AGENT = os.environ.get("WEATHER_USER_AGENT", "cilec-weather-dashboard/1.1 (local open-source weather monitoring in Cilec, Czechia)")

def fetch_json(url, cache, ttl_seconds=3600, now=None):
    now = now or datetime.now(timezone.utc)
    previous = read_json(cache)
    if previous and previous.get("url") != url:
        previous = None
    if previous:
        checked_at = parse_time(previous.get("checked_at", previous["fetched_at"]))
        fresh_until = checked_at.timestamp() + ttl_seconds
        if previous.get("expires"):
            try:
                fresh_until = max(fresh_until, parsedate_to_datetime(previous["expires"]).timestamp())
            except (TypeError, ValueError):
                pass
        if now.timestamp() < fresh_until:
            return previous["payload"], previous["fetched_at"]
    error = None
    for attempt in range(2):
        try:
            headers = {"User-Agent": USER_AGENT, "Accept": "application/json", "Accept-Encoding": "gzip"}
            if previous and previous.get("last_modified"):
                headers["If-Modified-Since"] = previous["last_modified"]
            request = urllib.request.Request(url, headers=headers)
            with urllib.request.urlopen(request, timeout=35, context=ssl.create_default_context(cafile=certifi.where())) as response:
                body = response.read()
                if response.headers.get("Content-Encoding", "").lower() == "gzip":
                    body = gzip.decompress(body)
                payload = json.loads(body)
                expires = response.headers.get("Expires")
                modified = response.headers.get("Last-Modified")
            acquired = iso(datetime.now(timezone.utc))
            write_json(cache, {"url": url, "fetched_at": acquired, "checked_at": acquired,
                               "expires": expires, "last_modified": modified, "payload": payload})
            return payload, acquired
        except Exception as exc:
            error = exc
            if isinstance(exc, urllib.error.HTTPError):
                if exc.code == 304 and previous:
                    previous["checked_at"] = iso(datetime.now(timezone.utc))
                    previous["expires"] = exc.headers.get("Expires", previous.get("expires"))
                    write_json(cache, previous)
                    return previous["payload"], previous["fetched_at"]
                # Client errors/rate limits should not trigger another immediate request.
                if 400 <= exc.code < 500:
                    break
            if attempt == 0:
                time.sleep(0.5)
    raise RuntimeError(f"Datový zdroj není dostupný: {type(error).__name__}: {error}") from error
