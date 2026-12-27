import io
import sys
import zipfile
from pathlib import Path
from types import SimpleNamespace

import pytest
from flask import Flask
from PIL import Image, ImageDraw

ROOT_DIR = Path(__file__).resolve().parents[1]
DESKTOP_APP_DIR = ROOT_DIR / "desktop-app"
if str(DESKTOP_APP_DIR) not in sys.path:
    sys.path.insert(0, str(DESKTOP_APP_DIR))

from persistence.runtime import PersistenceRuntimeSettings  # type: ignore
from routes.theories_routes import theories_bp  # type: ignore
from services.catalog_service import CatalogService  # type: ignore
from services.hosted_asset_service import HostedAssetService  # type: ignore
from services.hosted_theory_service import HostedTheoryService  # type: ignore
from services.user_service import USER_PLAN_FREE, USER_ROLE_USER  # type: ignore
from services.workspace_limits_service import WorkspaceLimitsService  # type: ignore
from tests.test_hosted_asset_service import _InMemoryHostedAssetRepository  # type: ignore
from tests.test_hosted_theory_service import (  # type: ignore
    _InMemoryHostedTheoryContentRepository,
    _InMemoryHostedTheoryMetadataRepository,
)


def _make_png(color=(10, 100, 200, 255), size=(64, 48), mode="RGBA", transparent_bg=False) -> bytes:
    bg = (0, 0, 0, 0) if transparent_bg else color
    img = Image.new(mode, size, bg)
    draw = ImageDraw.Draw(img)
    draw.rectangle([(6, 6), (size[0] - 6, size[1] - 6)], outline=color, width=2)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


class _FakeUserService:
    def __init__(self, plan=USER_PLAN_FREE):
        self.plan = plan

    def get_user(self, user_id):
        return SimpleNamespace(
            user_id=user_id,
            plan=self.plan,
            role=USER_ROLE_USER,
            premium_expires_at=None,
        )


class _EmptyStorage:
    def load_modules(self):
        return []


class _EmptyComplexService:
    def get_all_complexes(self):
        return []

    def list_complexes(self):
        return []


@pytest.fixture
def hosted_env(tmp_path, monkeypatch):
    data_dir = tmp_path / "data"
    state_root = tmp_path / "runtime_state"
    data_dir.mkdir(parents=True, exist_ok=True)
    settings = PersistenceRuntimeSettings(
        runtime_mode="hosted_web",
        data_root=data_dir,
        state_root=state_root,
        postgres_dsn="postgresql://unused",
        s3_endpoint="s3",
        s3_bucket="bucket",
        s3_access_key="key",
        s3_secret_key="secret",
        hosted_contract_errors=[],
    )
    asset_service = HostedAssetService(data_dir=str(data_dir), persistence_settings=settings)
    asset_service.repository = _InMemoryHostedAssetRepository()

    theory_service = HostedTheoryService(
        data_dir=str(data_dir),
        persistence_settings=settings,
        asset_service=asset_service,
    )
    theory_service.repository = _InMemoryHostedTheoryMetadataRepository()
    theory_service.content_repository = _InMemoryHostedTheoryContentRepository()

    storage_service = _EmptyStorage()
    complex_service = _EmptyComplexService()
    catalog_service = CatalogService(
        data_dir=str(data_dir),
        complex_service=complex_service,
        theory_service=theory_service,
        storage_service=storage_service,
    )
    limits_service = WorkspaceLimitsService(
        user_service=_FakeUserService(plan=USER_PLAN_FREE),
        theory_service=theory_service,
        complex_service=complex_service,
        storage_service=storage_service,
        catalog_service=catalog_service,
        asset_service=asset_service,
    )

    ctx = SimpleNamespace(
        user_id="user_a",
        data_dir=data_dir,
        theory_service=theory_service,
        storage_service=storage_service,
        complex_service=complex_service,
        catalog_service=catalog_service,
        asset_service=asset_service,
        workspace_limits_service=limits_service,
    )
    monkeypatch.setenv("ACTRA_RUNTIME_MODE", "hosted_web")
    monkeypatch.setattr("routes.theories_routes.get_ctx", lambda: ctx)
    monkeypatch.setattr("routes._helpers.get_ctx", lambda: ctx)
    ctx.user_service = _FakeUserService(plan=USER_PLAN_FREE)

    app = Flask(__name__)
    app.register_blueprint(theories_bp)
    return app.test_client(), ctx, settings


def test_idor_blocked_on_upload_history_restore_and_bulk_delete(hosted_env):
    client, ctx, _ = hosted_env

    create_resp = client.post(
        "/api/theories",
        json={"id": "th_secret", "title": "User A Theory", "delta": {"ops": [{"insert": "v1\n"}]}},
    )
    assert create_resp.status_code == 200
    client.put(
        "/api/theories/th_secret",
        json={"title": "User A Theory v2", "delta": {"ops": [{"insert": "v2\n"}]}},
    )
    hist_a = client.get("/api/theories/th_secret/history").get_json()["history"]
    assert len(hist_a) >= 1
    snap_ts = hist_a[0]["_snapshot_timestamp"]

    # Switch active user to user_b -> every mutating/private endpoint MUST return 404
    ctx.user_id = "user_b"
    png_bytes = _make_png()

    up_resp = client.post(
        "/api/theories/th_secret/upload-image",
        data={"file": (io.BytesIO(png_bytes), "intruder.png")},
        content_type="multipart/form-data",
    )
    assert up_resp.status_code == 404

    hist_resp = client.get("/api/theories/th_secret/history")
    assert hist_resp.status_code == 404

    restore_resp = client.post(f"/api/theories/th_secret/restore/{snap_ts}")
    assert restore_resp.status_code == 404

    bulk_resp = client.post("/api/theories/bulk-delete", json={"theory_ids": ["th_secret"]})
    assert bulk_resp.status_code == 200
    assert bulk_resp.get_json()["deleted"] == 0
    assert bulk_resp.get_json()["errors"][0]["error"] == "theory_not_found"

    # Original theory untouched
    assert ctx.theory_service.get_theory("th_secret")["title"] == "User A Theory v2"


def test_rejects_oversized_content_length_and_corrupt_image(hosted_env):
    client, ctx, _ = hosted_env
    client.post("/api/theories", json={"id": "th_guard", "title": "Guard", "delta": {"ops": [{"insert": "\n"}]}})

    # Oversized Content-Length header rejected immediately with 413 + localized message_key
    too_big = client.post(
        "/api/theories/th_guard/upload-image",
        environ_overrides={"CONTENT_LENGTH": str(15 * 1024 * 1024)},
        data=b"x",
        content_type="multipart/form-data; boundary=abc",
    )
    assert too_big.status_code == 413
    assert too_big.get_json()["message_key"] == "the.err_payload_too_large"

    # Real payload exceeding 10 MB raw image cap (even under 12 MB HTTP envelope) -> 413 from bounded stream
    real_oversized = client.post(
        "/api/theories/th_guard/upload-image",
        data={"file": (io.BytesIO(b"\x00" * (10 * 1024 * 1024 + 64)), "huge.png")},
        content_type="multipart/form-data",
    )
    assert real_oversized.status_code == 413
    assert real_oversized.get_json()["message_key"] == "the.import_err_image_too_large"

    # Corrupt HTML masquerading as PNG rejected with 400 + localized message_key
    corrupt = client.post(
        "/api/theories/th_guard/upload-image",
        data={"file": (io.BytesIO(b"<html>bad</html>"), "evil.png")},
        content_type="multipart/form-data",
    )
    assert corrupt.status_code == 400
    assert corrupt.get_json()["message_key"] == "the.import_err_invalid_image"


def test_full_lifecycle_cas_dedup_replace_history_catalog_revoke_and_gc(hosted_env):
    client, ctx, settings = hosted_env
    shared_png = _make_png(color=(220, 40, 40, 255), transparent_bg=True)
    replacement_png = _make_png(color=(40, 180, 90, 255), size=(80, 60), transparent_bg=False)

    # 1. User A creates theory and uploads transparent PNG schematic
    client.post("/api/theories", json={"id": "th_a", "title": "RF Schematic", "delta": {"ops": [{"insert": "\n"}]}})
    up1 = client.post(
        "/api/theories/th_a/upload-image",
        data={"file": (io.BytesIO(shared_png), "schematic.png")},
        content_type="multipart/form-data",
    )
    assert up1.status_code == 200
    up1_data = up1.get_json()
    asset_a1 = up1_data["asset_id"]
    url_a1 = up1_data["asset_url"]
    assert "path" not in up1_data
    assert up1_data["filename"].endswith(".webp")

    # Zero shadow files under data/complexes/theories
    assert list((ctx.data_dir / "complexes" / "theories").rglob("*")) == []
    blobs = [p for p in settings.asset_blobs_root().rglob("*") if p.is_file()]
    assert len(blobs) == 1
    shared_blob_path = blobs[0]

    # Put image in theory delta and publish to Catalog
    client.put(
        "/api/theories/th_a",
        json={"delta": {"ops": [{"insert": {"image": url_a1}}, {"insert": "\n"}]}, "images": [url_a1]},
    )
    pub = ctx.catalog_service.publish_theory("th_a", requested_by_user_id="user_a", catalog_visibility="public")
    reader_entry = ctx.catalog_service.add_item_to_library(pub["item"]["item_id"], requested_by_user_id="reader_1")
    reader_entry_id = reader_entry["library_entry"]["library_entry_id"]

    # 2. Replace theory via ZIP import with a different image
    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("lesson.md", "# Updated RF\n\n![New](new.png)\n")
        zf.writestr("new.png", replacement_png)
    zip_buf.seek(0)

    rep = client.post(
        "/api/theories/import/commit",
        data={"file": (zip_buf, "update.zip"), "mode": "replace", "target_theory_id": "th_a"},
        content_type="multipart/form-data",
    )
    assert rep.status_code == 200
    replaced_item = rep.get_json()["item"]
    # Replace sets meta["images"] strictly to new delta images (no dead merge!)
    assert len(replaced_item["images"]) == 1
    url_a2 = replaced_item["images"][0]
    asset_a2 = HostedAssetService.extract_asset_id_from_ref(url_a2)
    assert url_a2 != url_a1
    # Old asset_a1 STILL exists because it is referenced by history snapshot AND published catalog!
    assert ctx.asset_service.resolve_asset_file(asset_a1) == shared_blob_path

    # 3. User B uploads the EXACT SAME shared_png -> shares single CAS blob on disk!
    ctx.user_id = "user_b"
    client.post("/api/theories", json={"id": "th_b", "title": "User B Theory", "delta": {"ops": [{"insert": "\n"}]}})
    up_b = client.post(
        "/api/theories/th_b/upload-image",
        data={"file": (io.BytesIO(shared_png), "same.png")},
        content_type="multipart/form-data",
    )
    assert up_b.status_code == 200
    asset_b1 = up_b.get_json()["asset_id"]
    url_b1 = up_b.get_json()["asset_url"]
    assert asset_b1 != asset_a1
    client.put(
        "/api/theories/th_b",
        json={"delta": {"ops": [{"insert": {"image": url_b1}}, {"insert": "\n"}]}, "images": [url_b1]},
    )
    # Still only 2 physical CAS blobs total (shared_png + replacement_png) across 3 DB asset rows!
    assert len([p for p in settings.asset_blobs_root().rglob("*") if p.is_file()]) == 2

    # 4. User A deletes th_a -> Catalog revoked (deleted_source), asset_a2 blob reclaimed,
    #    shared_blob_path KEPT alive for User B!
    ctx.user_id = "user_a"
    del_a = client.delete("/api/theories/th_a")
    assert del_a.status_code == 200
    del_a_item = del_a.get_json()["item"]
    assert del_a_item["catalog_source_delete"]["affected_count"] == 1
    assert del_a_item["asset_gc"]["assets_deleted"] == 2  # asset_a1 + asset_a2
    assert del_a_item["asset_gc"]["blobs_deleted"] == 1   # only replacement_png unlinked!
    assert ctx.asset_service.get_user_storage_usage_bytes("user_a") == 0
    assert shared_blob_path.exists()  # still owned by user_b!
    assert ctx.asset_service.resolve_asset_file(asset_a2) is None

    # Reader's linked entry now cleanly reflects deleted_source
    reader_detail = ctx.catalog_service.get_theory_library_entry(reader_entry_id, requested_by_user_id="reader_1")
    assert reader_detail["library_entry"]["access_state"] == "deleted_source"

    # 5. User B deletes th_b -> refcount of shared_blob_path reaches 0 -> physical blob unlinked!
    ctx.user_id = "user_b"
    del_b = client.delete("/api/theories/th_b")
    assert del_b.status_code == 200
    assert del_b.get_json()["item"]["asset_gc"]["blobs_deleted"] == 1
    assert not shared_blob_path.exists()
    assert list(p for p in settings.asset_blobs_root().rglob("*") if p.is_file()) == []


def test_media_storage_quota_blocks_upload_and_frees_after_delete(hosted_env, monkeypatch):
    client, ctx, _ = hosted_env
    # Tighten free quota to 150 bytes for fast deterministic testing
    monkeypatch.setattr(ctx.workspace_limits_service, "get_media_storage_limit_bytes", lambda _plan: 150)

    client.post("/api/theories", json={"id": "th_q", "title": "Quota", "delta": {"ops": [{"insert": "\n"}]}})
    # Small image (< 150 bytes WebP) succeeds
    small_png = _make_png(size=(16, 16), color=(10, 10, 10, 255))
    r1 = client.post(
        "/api/theories/th_q/upload-image",
        data={"file": (io.BytesIO(small_png), "small.png")},
        content_type="multipart/form-data",
    )
    assert r1.status_code == 200
    used_after_1 = ctx.asset_service.get_user_storage_usage_bytes("user_a")
    assert 0 < used_after_1 <= 150

    # Duplicate upload of same image succeeds even near limit (0 net bytes)
    r_dup = client.post(
        "/api/theories/th_q/upload-image",
        data={"file": (io.BytesIO(small_png), "small_dup.png")},
        content_type="multipart/form-data",
    )
    assert r_dup.status_code == 200

    # New distinct noisy image (> remaining bytes) is blocked with 409 + localized key
    noisy = Image.effect_noise((64, 64), 90).convert("RGB")
    noisy_buf = io.BytesIO()
    noisy.save(noisy_buf, format="PNG")
    r_over = client.post(
        "/api/theories/th_q/upload-image",
        data={"file": (io.BytesIO(noisy_buf.getvalue()), "noisy.png")},
        content_type="multipart/form-data",
    )
    assert r_over.status_code == 409
    err_payload = r_over.get_json()
    assert err_payload["error"] == "media_storage_limit_reached"
    assert err_payload["message_key"] == "the.import_err_storage_quota"
