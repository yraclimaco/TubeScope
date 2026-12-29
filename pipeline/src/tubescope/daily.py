"""The daily job, in two independent halves.

``fetch`` pulls today's chart and archives it, without needing a database: YouTube only shows
the current chart, so a day that isn't saved is gone. ``sync`` then loads every archived day the
warehouse is missing, so a database outage delays data but never loses it.

Raw API responses are archived as gzipped JSON under ``data/raw/api/<region>/<year>/`` so the
warehouse can always be rebuilt from files (``tubescope bootstrap`` reloads them).
"""

from __future__ import annotations

import gzip
import json
import logging
import math
from datetime import UTC, datetime
from pathlib import Path

import psycopg

from . import config, db, sources
from .youtube import YouTubeClient

log = logging.getLogger(__name__)

COMPLETE_SHARE = 0.9  # must match analytics.snapshot_coverage


def pull(client: YouTubeClient, region: str, max_videos: int = 200) -> dict:
    captured_at = datetime.now(UTC)
    videos = client.most_popular(region, max_videos=max_videos)
    channels = client.channels(item["snippet"]["channelId"] for item in videos)
    categories = client.video_categories(region)
    return {
        "region": region,
        "captured_at": captured_at.isoformat(),
        "chart_size": max_videos,
        "videos": videos,
        "channels": channels,
        "categories": categories,
    }


def archive(payload: dict, root: Path = config.API_ARCHIVE_DIR) -> Path:
    captured_at = datetime.fromisoformat(payload["captured_at"])
    region = payload["region"]
    target = root / region / f"{captured_at:%Y}"
    target.mkdir(parents=True, exist_ok=True)
    path = target / f"{region}_{captured_at:%Y-%m-%dT%H-%M-%SZ}.json.gz"
    with gzip.open(path, "wt", encoding="utf-8") as handle:
        json.dump(payload, handle, separators=(",", ":"))
    return path


def read_archive(path: Path) -> dict:
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8") as handle:
        return json.load(handle)


def archived_pulls(root: Path = config.API_ARCHIVE_DIR) -> list[Path]:
    """Archive files in capture order (file names sort chronologically within a region)."""
    return sorted(root.glob("*/*/*.json.gz"), key=lambda p: p.name.split("_", 1)[-1])


def archive_time(path: Path) -> datetime:
    """Capture time from an archive file name, to the second."""
    stamp = path.name.split("_", 1)[-1].removesuffix(".json.gz")
    return datetime.strptime(stamp, "%Y-%m-%dT%H-%M-%SZ").replace(tzinfo=UTC)


def is_complete(row_count: int, chart_size: int) -> bool:
    return row_count >= math.ceil(COMPLETE_SHARE * chart_size)


def saved_today(root: Path, region: str, now: datetime) -> Path | None:
    """Today's archived pull (UTC day) if there is one holding a complete chart."""
    for path in reversed(archived_pulls(root)):
        if path.parent.parent.name == region and archive_time(path).date() == now.date():
            payload = read_archive(path)
            if is_complete(len(payload["videos"]), payload["chart_size"]):
                return path
    return None


def fetch(
    client: YouTubeClient,
    *,
    region: str = config.DEFAULT_REGION,
    max_videos: int = 200,
    archive_root: Path = config.API_ARCHIVE_DIR,
    now: datetime | None = None,
) -> dict:
    """Pull and archive today's chart unless a complete one is already saved."""
    existing = saved_today(archive_root, region, now or datetime.now(UTC))
    if existing:
        return {"pulled": False, "complete": True, "archive": existing.name}
    payload = pull(client, region, max_videos)
    path = archive(payload, archive_root)
    rows = len(payload["videos"])
    return {
        "pulled": True,
        "complete": is_complete(rows, max_videos),
        "archive": path.name,
        "captured_at": payload["captured_at"],
        "row_count": rows,
        "chart_size": max_videos,
    }


def load_payload(conn: psycopg.Connection, payload: dict) -> dict:
    bundle = sources.api_bundle(
        payload["videos"],
        payload["channels"],
        region=payload["region"],
        captured_at=datetime.fromisoformat(payload["captured_at"]),
        chart_size=payload["chart_size"],
    )
    categories = [(int(c["id"]), c["snippet"]["title"]) for c in payload.get("categories", [])]
    if categories:
        db.upsert_categories(conn, categories)
    return db.load_bundle(conn, bundle)


def missing_pulls(conn: psycopg.Connection, root: Path = config.API_ARCHIVE_DIR) -> list[Path]:
    """The newest archived pull of each day that the warehouse lacks or holds an older copy of."""
    loaded = {
        (region, day): captured_at
        for region, day, captured_at in conn.execute(
            "SELECT region, snapshot_date, captured_at FROM core.snapshot_batch"
        )
    }
    newest = {(p.parent.parent.name, archive_time(p).date()): p for p in archived_pulls(root)}
    return [
        path
        for key, path in newest.items()
        if loaded.get(key) is None or loaded[key].replace(microsecond=0) < archive_time(path)
    ]


def sync(
    conn: psycopg.Connection,
    *,
    region: str = config.DEFAULT_REGION,
    archive_root: Path = config.API_ARCHIVE_DIR,
    models_dir: Path | None = None,
    include_training_period: bool = False,
) -> dict:
    """Bring a warehouse up to date with the repository: data, views, models and predictions."""
    from .ml import registry

    report: dict = {"migrations_applied": db.migrate(conn)}
    report["loaded"] = {
        path.name: load_payload(conn, read_archive(path))
        for path in missing_pulls(conn, archive_root)
    }
    report["views_built"] = len(db.rebuild_views(conn))
    report["models_registered"] = registry.sync_artifacts(conn, models_dir or registry.MODELS_DIR)
    try:
        version_id, uri = registry.latest_model(conn, "chartday")
    except LookupError:
        report["scoring"] = "skipped: no chartday model registered"
    else:
        report["scoring"] = {
            "model_version_id": version_id,
            **registry.score(
                conn,
                version_id,
                uri,
                region=region,
                include_training_period=include_training_period,
            ),
        }
    return report


def outage_reason(error: psycopg.OperationalError) -> str:
    """Why the warehouse is unreachable, without the host or user that psycopg includes."""
    text = str(error)
    if "exceeded the quota" in text or "compute time" in text:
        return "the hosted database has used up its free allowance for this billing period"
    if "timeout" in text or "timed out" in text:
        return "the connection timed out"
    if "authentication" in text:
        return "the database rejected the credentials"
    return "the database is unreachable"
