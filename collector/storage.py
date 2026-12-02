"""Atomic, compact, bounded disk storage; never embeds credentials."""
import gzip
import json
import os
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from .aggregate import iso, parse_time

def read_json(path, default=None):
    try:
        path = Path(path)
        if path.suffix == ".gz":
            with gzip.open(path, "rt", encoding="utf-8") as handle:
                return json.load(handle)
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError, TypeError):
        return default

def write_json(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
    if path.suffix == ".gz":
        payload = gzip.compress(payload, mtime=0)
    descriptor, temporary = tempfile.mkstemp(prefix=".weather-", dir=path.parent)
    try:
        with os.fdopen(descriptor, "wb") as handle:
            handle.write(payload)
        os.replace(temporary, path)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)

def merge_records(previous, current):
    """One record per kind and valid timestamp. A refetch replaces its slot."""
    merged = {(r["kind"], r["time"]): r for r in previous}
    merged.update({(r["kind"], r["time"]): r for r in current})
    return sorted(merged.values(), key=lambda row: (row["time"], row["kind"]))

def archive_forecast(root, source, records, acquired_at):
    # One snapshot per acquisition hour. Repeating the job is idempotent.
    acquired = parse_time(acquired_at)
    key = acquired.strftime("%Y-%m-%dT%H")
    path = Path(root) / "archive" / source / (key + ".json.gz")
    write_json(path, {"source": source, "acquired_at": acquired_at,
                      "issued_at": next((r.get("issued_at") for r in records if r.get("issued_at")), None),
                      "records": records})
    cutoff = acquired - timedelta(days=35)
    for existing in path.parent.glob("*.json.gz"):
        try:
            timestamp = datetime.strptime(existing.name[:13], "%Y-%m-%dT%H").replace(tzinfo=timezone.utc)
            if timestamp < cutoff:
                existing.unlink()
        except ValueError:
            continue
    return path
