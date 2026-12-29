"""Export everything the website shows as one compressed file.

The site reads this file instead of querying the hosted database, so visitors never wake it and
an outage can't take pages down. Each section is the result of one query in ``db/site/``; those
queries read the same ``analytics`` views as everything else.

A snapshot is published under a unique name. The small manifest committed to
``data/snapshot/manifest.json`` pins the current one by URL and SHA-256.
"""

from __future__ import annotations

import gzip
import hashlib
import json
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

import psycopg

from . import config

SCHEMA_VERSION = 1
MAX_SHRINK = 0.02  # refuse a snapshot that loses more than 2% of the previous one's videos

# Sections every page depends on; the rest may legitimately be empty (e.g. no model yet).
REQUIRED = {
    "overview-kpis",
    "freshness",
    "videos",
    "video-days",
    "channels",
    "category-benchmarks",
    "category-chips",
    "category-share",
    "observed-days",
}


class SnapshotError(RuntimeError):
    """The warehouse does not hold a complete, consistent data set; nothing is published."""


def site_queries(directory: Path = config.SITE_QUERIES_DIR) -> dict[str, str]:
    return {path.stem: path.read_text() for path in sorted(directory.glob("*.sql"))}


def _jsonable(value: object) -> object:
    if isinstance(value, Decimal):
        raise SnapshotError("cast numeric columns to float8 in db/site queries")
    return value


def build(conn: psycopg.Connection, *, now: datetime | None = None) -> dict:
    """Run every site query and return the snapshot, columns stored once per section."""
    sections = {}
    with conn.transaction():
        conn.execute("SET LOCAL TIME ZONE 'UTC'")  # timestamps render the same on any host
        for name, text in site_queries().items():
            cur = conn.execute(text)
            sections[name] = {
                "columns": [column.name for column in cur.description],
                "rows": [[_jsonable(v) for v in row] for row in cur.fetchall()],
            }
    return {
        "schema_version": SCHEMA_VERSION,
        "generated_at": (now or datetime.now(UTC)).isoformat(timespec="seconds"),
        "sections": sections,
    }


def records(snapshot: dict, section: str) -> list[dict]:
    data = snapshot["sections"][section]
    return [dict(zip(data["columns"], row, strict=True)) for row in data["rows"]]


def validate(snapshot: dict, *, previous: dict | None = None) -> None:
    """Raise SnapshotError unless the snapshot is complete and no older than the last one."""
    sections = snapshot["sections"]
    empty = sorted(n for n in REQUIRED if not sections.get(n, {}).get("rows"))
    if empty:
        raise SnapshotError(f"empty sections: {', '.join(empty)}")
    videos = records(snapshot, "videos")
    if records(snapshot, "overview-kpis")[0]["videos"] < len(videos):
        raise SnapshotError("more charted videos than videos in the warehouse")
    if any(not v["title"] or not v["channel_title"] for v in videos):
        raise SnapshotError("a video has no title or channel name")
    known = {v["video_id"] for v in videos}
    if not known <= {row["video_id"] for row in records(snapshot, "video-days")}:
        raise SnapshotError("some charted videos have no daily rows")
    if not {v["channel_id"] for v in videos if not v["left_truncated"]} <= {
        c["channel_id"] for c in records(snapshot, "channels")
    }:
        raise SnapshotError("some videos have no channel summary")
    if previous:
        if records(snapshot, "freshness")[0]["data_through"] < previous["data_through"]:
            raise SnapshotError("older than the published snapshot")
        if len(videos) < previous["counts"]["videos"] * (1 - MAX_SHRINK):
            raise SnapshotError(
                f"only {len(videos)} videos, down from {previous['counts']['videos']}"
            )


def read_manifest(path: Path = config.SNAPSHOT_MANIFEST) -> dict | None:
    return json.loads(path.read_text()) if path.exists() else None


def export(
    conn: psycopg.Connection,
    out_dir: Path,
    *,
    url_prefix: str,
    source_archive: str | None,
    manifest_path: Path = config.SNAPSHOT_MANIFEST,
    now: datetime | None = None,
) -> dict:
    """Write the compressed snapshot to ``out_dir`` and the manifest that points at it."""
    snapshot = build(conn, now=now)
    validate(snapshot, previous=read_manifest(manifest_path))
    raw = json.dumps(snapshot, separators=(",", ":"), ensure_ascii=False).encode()
    body = gzip.compress(raw, 9, mtime=0)
    digest = hashlib.sha256(body).hexdigest()
    fresh = records(snapshot, "freshness")[0]
    name = f"snapshot-{fresh['data_through']}-{digest[:10]}.json.gz"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / name).write_bytes(body)
    manifest = {
        "schema_version": SCHEMA_VERSION,
        "url": f"{url_prefix.rstrip('/')}/{name}",
        "sha256": digest,
        "bytes": len(body),
        "generated_at": snapshot["generated_at"],
        "data_through": fresh["data_through"],
        "latest_captured_at": fresh["latest_captured_at"],
        "source_archive": source_archive,
        "counts": {n: len(s["rows"]) for n, s in snapshot["sections"].items()},
    }
    manifest_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")
    return {"file": str(out_dir / name), **manifest}
