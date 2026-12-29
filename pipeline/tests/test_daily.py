import json
from datetime import UTC, datetime
from pathlib import Path

import httpx
import joblib
import pandas as pd
import psycopg
import pytest
from sklearn.dummy import DummyClassifier
from sklearn.pipeline import Pipeline

from tubescope import cli, daily
from tubescope.ml import registry
from tubescope.youtube import API_ROOT, YouTubeClient


def _video(i: int) -> dict:
    return {
        "id": f"vid{i}",
        "snippet": {
            "channelId": f"UC{i % 2}",
            "title": f"Video {i}",
            "description": "words here",
            "tags": ["a", "b"],
            "publishedAt": "2026-11-26T15:00:00Z",
            "categoryId": "10" if i % 2 else "20",
            "thumbnails": {"medium": {"url": f"https://i.ytimg.com/vi/vid{i}/mq.jpg"}},
        },
        "contentDetails": {"duration": "PT3M10S", "definition": "hd", "licensedContent": True},
        "statistics": {"viewCount": str(10_000 * (i + 1)), "likeCount": "100", "commentCount": "9"},
    }


def _channel(i: int) -> dict:
    return {
        "id": f"UC{i}",
        "snippet": {
            "title": f"Channel {i}",
            "country": "US",
            "publishedAt": "2015-01-01T00:00:00Z",
        },
        "statistics": {"subscriberCount": "5000", "viewCount": "100000", "videoCount": "40"},
    }


def mock_client(n_videos: int) -> YouTubeClient:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/videos"):
            return httpx.Response(200, json={"items": [_video(i) for i in range(n_videos)]})
        if request.url.path.endswith("/channels"):
            ids = request.url.params["id"].split(",")
            return httpx.Response(200, json={"items": [_channel(int(c[2:])) for c in ids]})
        if request.url.path.endswith("/videoCategories"):
            items = [{"id": "10", "snippet": {"title": "Music"}}]
            return httpx.Response(200, json={"items": items})
        return httpx.Response(404)

    transport = httpx.MockTransport(handler)
    return YouTubeClient("k", http=httpx.Client(base_url=API_ROOT, transport=transport))


def test_pull_archive_round_trip(tmp_path):
    with mock_client(3) as client:
        payload = daily.pull(client, "US", max_videos=3)
    path = daily.archive(payload, tmp_path)
    captured = datetime.fromisoformat(payload["captured_at"])
    assert path.parent == tmp_path / "US" / f"{captured:%Y}"
    assert path.name.endswith(".json.gz")
    assert daily.read_archive(path) == payload
    assert daily.archived_pulls(tmp_path) == [path]


def test_archived_pulls_sort_by_capture_time_across_years(tmp_path):
    for stamp in ["2027-01-01T17-17-00Z", "2026-12-31T17-17-00Z"]:
        folder = tmp_path / "US" / stamp[:4]
        folder.mkdir(parents=True, exist_ok=True)
        (folder / f"US_{stamp}.json.gz").touch()
    assert [p.name for p in daily.archived_pulls(tmp_path)] == [
        "US_2026-12-31T17-17-00Z.json.gz",
        "US_2027-01-01T17-17-00Z.json.gz",
    ]


def _save(root: Path, stamp: str, n_videos: int, chart_size: int = 3) -> Path:
    payload = {
        "region": "US",
        "captured_at": f"{stamp}+00:00",
        "chart_size": chart_size,
        "videos": [_video(i) for i in range(n_videos)],
        "channels": [_channel(0), _channel(1)],
        "categories": [],
    }
    return daily.archive(payload, root)


def test_fetch_saves_once_per_utc_day(tmp_path):
    with mock_client(3) as client:
        first = daily.fetch(client, max_videos=3, archive_root=tmp_path)
        second = daily.fetch(client, max_videos=3, archive_root=tmp_path)
    assert first["pulled"] and first["complete"]
    assert second == {"pulled": False, "complete": True, "archive": first["archive"]}
    assert len(daily.archived_pulls(tmp_path)) == 1


def test_fetch_retries_a_day_that_only_has_a_short_chart(tmp_path):
    _save(tmp_path, "2026-12-29T05:40:00", n_videos=1, chart_size=10)
    now = datetime(2026, 12, 29, 12, tzinfo=UTC)
    assert daily.saved_today(tmp_path, "US", now) is None
    _save(tmp_path, "2026-12-29T11:40:00", n_videos=3)
    assert daily.saved_today(tmp_path, "US", now).name == "US_2026-12-29T11-40-00Z.json.gz"
    assert daily.saved_today(tmp_path, "US", datetime(2026, 12, 30, tzinfo=UTC)) is None


def test_fetch_command_works_while_the_database_is_down(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:secret@db.example.test:1/none")
    monkeypatch.setenv("YOUTUBE_API_KEY", "k")
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "out"))
    monkeypatch.setattr(cli, "YouTubeClient", lambda key: mock_client(3))
    root = tmp_path / "raw"
    assert cli.main(["fetch", "--max-videos", "3", "--archive-dir", str(root)]) == 0
    assert len(daily.archived_pulls(root)) == 1
    outputs = (tmp_path / "out").read_text()
    assert "pulled=true" in outputs and "snapshot_stale=true" in outputs
    capsys.readouterr()


def test_sync_reports_an_outage_without_leaking_the_host(monkeypatch):
    def refuse(url=None):
        raise psycopg.OperationalError(
            'connection to server at "ep-secret-host.neon.tech" failed: '
            "ERROR: Your account or project has exceeded the quota."
        )

    monkeypatch.setattr(cli.db, "connect", refuse)
    with pytest.raises(SystemExit) as stopped:
        cli.main(["sync"])
    assert "free allowance" in str(stopped.value) and "neon.tech" not in str(stopped.value)


def _dummy_model_dir(root: Path, name: str = "chartday-dummy-1") -> Path:
    folder = root / name
    folder.mkdir(parents=True)
    model = Pipeline([("model", DummyClassifier(strategy="prior"))])
    model.fit(pd.DataFrame({"x": [0, 1]}), [0, 1])
    joblib.dump(
        {"model": model, "features": ["duration_minutes"], "trained_through": "2000-01-01"},
        folder / registry.ARTIFACT_NAME,
    )
    report = {
        "name": name,
        "trained_at": datetime(2026, 1, 1, tzinfo=UTC).isoformat(),
        "git_sha": None,
        "threshold": 0.5,
        "feature_set": "chartday",
        "estimator": "dummy",
        "trained_through": "2000-01-01",
        "test": {},
        "test_intervals_95": {},
        "data": {},
        "protocol_comparison": {},
        "comparison": {},
    }
    (folder / "report.json").write_text(json.dumps(report))
    return folder


@pytest.mark.db
def test_sync_artifacts_is_idempotent(warehouse, tmp_path):
    _dummy_model_dir(tmp_path)
    assert registry.sync_artifacts(warehouse, tmp_path) == ["chartday-dummy-1"]
    assert registry.sync_artifacts(warehouse, tmp_path) == []
    assert registry.latest_model(warehouse, "chartday")[1].endswith("model.joblib")


@pytest.mark.db
def test_sync_loads_every_missed_day_then_nothing(warehouse, tmp_path):
    models = tmp_path / "models"
    _dummy_model_dir(models)
    raw = tmp_path / "raw"
    for day in (26, 27, 28):
        _save(raw, f"2026-12-{day}T17:00:00.123456", n_videos=3)
    first = daily.sync(warehouse, archive_root=raw, models_dir=models)
    assert len(first["loaded"]) == 3
    assert first["models_registered"] == ["chartday-dummy-1"]
    assert "scored" in first["scoring"]
    assert daily.sync(warehouse, archive_root=raw, models_dir=models)["loaded"] == {}

    # A later pull of a day that is already loaded replaces it.
    newer = _save(raw, "2026-12-28T20:00:00", n_videos=2)
    assert list(daily.sync(warehouse, archive_root=raw, models_dir=models)["loaded"]) == [
        newer.name
    ]
    counts = warehouse.execute(
        "SELECT snapshot_date::text, row_count FROM core.snapshot_batch ORDER BY 1"
    ).fetchall()
    assert counts == [("2026-12-26", 3), ("2026-12-27", 3), ("2026-12-28", 2)]
