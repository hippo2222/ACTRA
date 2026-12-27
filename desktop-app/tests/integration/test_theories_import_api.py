import io
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path
from types import SimpleNamespace

import pytest
from flask import Flask

_DESKTOP_APP_ROOT = Path(__file__).resolve().parents[2]
if str(_DESKTOP_APP_ROOT) not in sys.path:
    sys.path.insert(0, str(_DESKTOP_APP_ROOT))

from routes.theories_routes import theories_bp
from services.theory_service import TheoryService


_MIN_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
    b"\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
)


class _NoopLimits:
    def assert_can_create_workspace_entity(self, _uid, _kind):
        return None

    def assert_entity_not_archived(self, *_args, **_kwargs):
        return None


@pytest.fixture
def app_and_ctx(monkeypatch):
    base = tempfile.mkdtemp()
    data_dir = Path(base) / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    ctx = SimpleNamespace(
        user_id="teacher_1",
        data_dir=data_dir,
        theory_service=TheoryService(str(data_dir)),
        workspace_limits_service=_NoopLimits(),
        asset_service=None,
    )
    monkeypatch.setattr("routes.theories_routes.get_ctx", lambda: ctx)
    monkeypatch.setattr("routes.theories_routes.is_hosted_web_runtime", lambda: False)

    app = Flask(__name__)
    app.register_blueprint(theories_bp)
    yield app, ctx
    shutil.rmtree(base, ignore_errors=True)


def test_import_preview_and_commit_modes(app_and_ctx):
    app, ctx = app_and_ctx
    client = app.test_client()

    md_bytes = (
        "# Sample Import\n\n"
        "| Col A | Col B |\n"
        "| --- | --- |\n"
        "| 1 | 2 |\n"
    ).encode("utf-8")

    # Preview
    resp = client.post(
        "/api/theories/import/preview",
        data={"file": (io.BytesIO(md_bytes), "sample.md"), "extract_title": "1"},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 200
    preview = resp.get_json()
    assert preview["ok"] is True
    assert preview["suggested_title"] == "Sample Import"
    assert preview["stats"]["tables"] == 1

    # Commit as new theory
    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("doc.md", "# Bundle Lesson\n\n![Pic](pic.png)\n\n| K | V |\n| --- | --- |\n| x | y |\n")
        zf.writestr("pic.png", _MIN_PNG)
    zip_buf.seek(0)

    commit_resp = client.post(
        "/api/theories/import/commit",
        data={"file": (zip_buf, "bundle.zip"), "mode": "new", "extract_title": "1"},
        content_type="multipart/form-data",
    )
    assert commit_resp.status_code == 200
    committed = commit_resp.get_json()
    assert committed["ok"] is True
    theory_id = committed["item"]["id"]
    assert committed["item"]["title"] == "Bundle Lesson"
    assert len(committed["item"]["images"]) == 1

    # Append mode
    append_resp = client.post(
        "/api/theories/import/commit",
        data={
            "file": (io.BytesIO(b"Appended paragraph."), "extra.txt"),
            "mode": "append",
            "target_theory_id": theory_id,
        },
        content_type="multipart/form-data",
    )
    assert append_resp.status_code == 200
    appended = append_resp.get_json()["item"]
    assert any(isinstance(op.get("insert"), dict) and "table" in op["insert"] for op in appended["delta"]["ops"])
    assert any(isinstance(op.get("insert"), str) and "Appended paragraph." in op["insert"] for op in appended["delta"]["ops"])

    # Replace mode with version conflict
    conflict_resp = client.post(
        "/api/theories/import/commit",
        data={
            "file": (io.BytesIO(b"New body"), "new.txt"),
            "mode": "replace",
            "target_theory_id": theory_id,
            "expected_version": "stale_version",
        },
        content_type="multipart/form-data",
    )
    assert conflict_resp.status_code == 409
    assert conflict_resp.get_json()["error"] == "version_conflict"

    # Replace mode with current version
    ok_replace = client.post(
        "/api/theories/import/commit",
        data={
            "file": (io.BytesIO(b"Replaced body"), "new.txt"),
            "mode": "replace",
            "target_theory_id": theory_id,
            "expected_version": appended["version"],
        },
        content_type="multipart/form-data",
    )
    assert ok_replace.status_code == 200
    replaced = ok_replace.get_json()["item"]
    assert not any(isinstance(op.get("insert"), dict) and "table" in op["insert"] for op in replaced["delta"]["ops"])
    assert any(isinstance(op.get("insert"), str) and "Replaced body" in op["insert"] for op in replaced["delta"]["ops"])

    # Guest rejected
    ctx.user_id = "guest"
    guest_resp = client.post(
        "/api/theories/import/preview",
        data={"file": (io.BytesIO(b"hi"), "hi.txt")},
        content_type="multipart/form-data",
    )
    assert guest_resp.status_code == 403
    assert guest_resp.get_json()["message_key"] == "the.import_err_guest"


def test_import_html_with_meta_and_link_void_tags_in_head(app_and_ctx):
    """HTML documents with <meta> and <link> inside <head> must not swallow <body>."""
    app, _ctx = app_and_ctx
    client = app.test_client()
    html_bytes = (
        '<!DOCTYPE html><html lang="ru"><head>'
        '<meta charset="utf-8"><link rel="stylesheet" href="a.css"><title>Doc</title>'
        '</head><body><h1>Sorting Algorithms</h1>'
        '<p>Merge sort runs in <strong>O(n log n)</strong>.</p>'
        '<table><tr><th>Name</th><th>Time</th></tr><tr><td>Merge</td><td>O(n log n)</td></tr></table>'
        '</body></html>'
    ).encode("utf-8")

    resp = client.post(
        "/api/theories/import/preview",
        data={"file": (io.BytesIO(html_bytes), "sorting.html"), "extract_title": "1"},
        content_type="multipart/form-data",
    )
    assert resp.status_code == 200
    preview = resp.get_json()
    assert preview["ok"] is True
    assert preview["suggested_title"] == "Sorting Algorithms"
    assert preview["stats"]["words"] >= 5
    assert preview["stats"]["tables"] == 1

