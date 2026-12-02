"""Atomic, compact, bounded disk storage; never embeds credentials."""
import gzip
import json
import os
import tempfile
from hashlib import sha256
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from .aggregate import iso, parse_time
from .config import ARCHIVE_RETENTION_DAYS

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

def archive_forecast(root, source, records, acquired_at, model=None, retention_days=ARCHIVE_RETENTION_DAYS, now=None):
    """Create-only snapshots. Cached/refetched identical scientific data deduplicate.

    `issued_at` stays null if unknown. acquired_at is never substituted for it.
    A repeated acquisition cannot rewrite its original snapshot, even if a
    caller accidentally passes a subsequently trimmed subset of the data.
    """
    if not isinstance(retention_days, int) or retention_days < 1:
        raise ValueError("archive_retention_days musí být kladný celý počet dnů")
    acquired = parse_time(acquired_at)
    now = now or acquired
    directory = Path(root) / "archive" / source
    directory.mkdir(parents=True, exist_ok=True)
    model = model or source
    issued = next((r.get("issued_at") for r in records if r.get("issued_at")), None)
    scientific = [{k: v for k, v in record.items() if k != "acquired_at"} for record in records]
    digest = sha256(json.dumps({"source": source, "model": model, "issued_at": issued, "records": scientific}, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False).encode()).hexdigest()
    existing_same = next(directory.glob(f"*--{digest}.json.gz"), None)
    identity_time = parse_time(issued) if issued else acquired
    slug = re.sub(r"[^a-zA-Z0-9_-]+", "_", model).strip("_")[:80] or "model"
    acquired_key = acquired.strftime("%Y-%m-%dT%H-%M-%S")
    issue_key = identity_time.strftime("%Y-%m-%dT%H-%M-%S") if issued else "unknown"
    prefix = f"{slug}--a{acquired_key}--i{issue_key}--"
    # Guard the original acquisition against repeated cached, time-filtered data.
    existing_acquisition = next(directory.glob(f"{prefix}*.json.gz"), None)
    if existing_acquisition is None:
        # A few pre-1.1/early migration snapshots have a different file name.
        existing_acquisition = next((p for p in directory.glob(f"{slug}--{identity_time.strftime('%Y-%m-%dT%H-%M-%S')}--*.json.gz")
                                     if read_json(p, {}).get("acquired_at") == acquired_at), None)
    path = existing_same or existing_acquisition or directory / f"{prefix}{digest}.json.gz"
    if not path.exists():
        snapshot = {"schema_version": 2, "snapshot_id": digest, "source": source, "model": model,
                    "identity_basis": "issued_at" if issued else "acquired_at",
                    "acquired_at": acquired_at, "issued_at": issued, "records": records}
        encoded = gzip.compress(json.dumps(snapshot, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8"), mtime=0)
        descriptor, temporary = tempfile.mkstemp(prefix=".snapshot-", dir=directory)
        try:
            with os.fdopen(descriptor, "wb") as handle:
                handle.write(encoded)
            try:
                # Atomic create without replacement, including concurrent callers.
                os.link(temporary, path)
            except FileExistsError:
                pass
        finally:
            os.unlink(temporary)
    cutoff = now - timedelta(days=retention_days)
    for existing in directory.glob("*.json.gz"):
        try:
            named = re.search(r"--a(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})--", existing.name)
            timestamp = datetime.strptime(named.group(1), "%Y-%m-%dT%H-%M-%S").replace(tzinfo=timezone.utc) if named else parse_time(read_json(existing, {})["acquired_at"])
            if timestamp < cutoff:
                existing.unlink()
        except (ValueError, KeyError, TypeError):
            # Unknown/corrupt legacy snapshots are preserved for investigation.
            continue
    return path

def archive_history(root, source, model, records, now, retention_days=ARCHIVE_RETENTION_DAYS):
    """Keep daily UTC reference data beyond the bounded public window.

    Measurements/reanalyses can be corrected by their producer. This archive
    keeps the latest known record, unlike the immutable forecast-run archive.
    """
    grouped = {}
    for row in records:
        if row.get("kind") not in ("observation", "reanalysis"):
            continue
        key = (row["kind"], parse_time(row["time"]).date().isoformat())
        grouped.setdefault(key, []).append(row)
    for (kind, date), rows in grouped.items():
        path = Path(root) / "history" / source / kind / (date + ".json.gz")
        previous = read_json(path, {})
        merged = merge_records(previous.get("records", []), rows)
        payload = {"schema_version": 2, "source": source, "model": model, "kind": kind,
                   "date_utc": date, "records": merged}
        if payload != previous:
            write_json(path, payload)
    cutoff = (now - timedelta(days=retention_days)).date()
    for path in (Path(root) / "history" / source).glob("*/*.json.gz"):
        try:
            if datetime.strptime(path.name[:10], "%Y-%m-%d").date() < cutoff:
                path.unlink()
        except ValueError:
            continue
