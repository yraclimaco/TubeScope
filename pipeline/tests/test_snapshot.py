"""The website's snapshot must match the SQL views exactly, and refuse to publish bad data."""

import copy
import gzip
import hashlib
import json

import pytest

from tubescope import snapshot

from .test_daily import _dummy_model_dir, _save

pytestmark = pytest.mark.db


@pytest.fixture
def loaded(warehouse, tmp_path):
    from tubescope import daily

    models = tmp_path / "models"
    _dummy_model_dir(models)
    for day in (26, 27, 28):
        _save(tmp_path / "raw", f"2026-12-{day}T17:00:00", n_videos=3)
    daily.sync(warehouse, archive_root=tmp_path / "raw", models_dir=models)
    return warehouse


@pytest.fixture
def small_sections(monkeypatch):
    """The synthetic chart has 3 videos, below the sample-size cut-offs of these sections."""
    skip = {"category-benchmarks", "category-chips", "category-share", "channels"}
    monkeypatch.setattr(snapshot, "REQUIRED", snapshot.REQUIRED - skip)


def test_every_section_equals_its_sql(loaded):
    built = snapshot.build(loaded)
    assert set(built["sections"]) == set(snapshot.site_queries())
    loaded.execute("SET TIME ZONE 'UTC'")
    for name, text in snapshot.site_queries().items():
        assert [tuple(r) for r in built["sections"][name]["rows"]] == loaded.execute(
            text
        ).fetchall()


def test_export_pins_the_file_it_wrote(loaded, tmp_path, small_sections):
    manifest_path = tmp_path / "manifest.json"
    report = snapshot.export(
        loaded, tmp_path / "out", url_prefix="https://example.test/r/", source_archive="a.gz",
        manifest_path=manifest_path,
    )  # fmt: skip
    manifest = json.loads(manifest_path.read_text())
    [file] = (tmp_path / "out").iterdir()
    assert manifest["url"] == f"https://example.test/r/{file.name}"
    assert manifest["sha256"] == hashlib.sha256(file.read_bytes()).hexdigest()
    assert manifest["data_through"] == "2026-12-28" and manifest["source_archive"] == "a.gz"
    content = json.loads(gzip.decompress(file.read_bytes()))
    assert len(snapshot.records(content, "videos")) == manifest["counts"]["videos"] == 3
    assert report["file"] == str(file)


def test_incomplete_or_shrinking_snapshots_are_rejected(loaded, small_sections):
    good = snapshot.build(loaded)
    snapshot.validate(good)

    broken = copy.deepcopy(good)
    broken["sections"]["videos"]["rows"] = []
    with pytest.raises(snapshot.SnapshotError, match="empty sections: videos"):
        snapshot.validate(broken)

    partial = copy.deepcopy(good)
    partial["sections"]["video-days"]["rows"] = partial["sections"]["video-days"]["rows"][:1]
    with pytest.raises(snapshot.SnapshotError, match="no daily rows"):
        snapshot.validate(partial)

    with pytest.raises(snapshot.SnapshotError, match="down from 500"):
        snapshot.validate(good, previous={"data_through": "2026-12-27", "counts": {"videos": 500}})
    with pytest.raises(snapshot.SnapshotError, match="older"):
        snapshot.validate(good, previous={"data_through": "2027-01-01", "counts": {"videos": 3}})


def test_channels_without_a_name_get_a_placeholder(loaded, small_sections):
    loaded.execute("UPDATE core.channel SET title = NULL")
    built = snapshot.build(loaded)
    snapshot.validate(built)
    assert {v["channel_title"] for v in snapshot.records(built, "videos")} == {"Unknown channel"}


def test_failed_export_leaves_the_published_manifest_alone(warehouse, tmp_path):
    manifest_path = tmp_path / "manifest.json"
    manifest_path.write_text("{}")
    with pytest.raises(snapshot.SnapshotError):
        snapshot.export(warehouse, tmp_path / "out", url_prefix="x", source_archive=None,
                        manifest_path=manifest_path)  # fmt: skip
    assert manifest_path.read_text() == "{}" and not (tmp_path / "out").exists()
