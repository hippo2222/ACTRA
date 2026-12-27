import sys
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

import pytest

ROOT_DIR = Path(__file__).resolve().parents[1]
DESKTOP_APP_DIR = ROOT_DIR / "desktop-app"
if str(DESKTOP_APP_DIR) not in sys.path:
    sys.path.insert(0, str(DESKTOP_APP_DIR))

from persistence.runtime import PersistenceRuntimeSettings  # type: ignore
from services.hosted_asset_service import HostedAssetService  # type: ignore


class _InMemoryHostedAssetRepository:
    def __init__(self) -> None:
        self.assets: Dict[str, Dict[str, Any]] = {}

    def ensure_schema(self) -> None:
        return None

    def get_asset(self, asset_id: str) -> Optional[Dict[str, Any]]:
        item = self.assets.get(str(asset_id or "").strip())
        return dict(item) if item is not None else None

    def get_asset_by_storage_locator(self, *, storage_root: str, storage_rel_path: str) -> Optional[Dict[str, Any]]:
        for item in self.assets.values():
            if item.get("storage_root") == storage_root and item.get("storage_rel_path") == storage_rel_path:
                return dict(item)
        return None

    def get_asset_by_content_fingerprint(
        self,
        *,
        owner_user_id: Optional[str],
        content_sha256: str,
        visibility_scope: str,
    ) -> Optional[Dict[str, Any]]:
        clean_owner = str(owner_user_id or "").strip() or None
        for item in self.assets.values():
            if (
                (str(item.get("owner_user_id") or "").strip() or None) == clean_owner
                and item.get("content_sha256") == content_sha256
                and item.get("visibility_scope") == visibility_scope
            ):
                return dict(item)
        return None

    def create_asset(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        item = dict(payload)
        self.assets[str(item["asset_id"])] = item
        return dict(item)

    def count_assets_by_storage_locator(self, *, storage_root: str, storage_rel_path: str) -> int:
        return sum(
            1
            for item in self.assets.values()
            if item.get("storage_root") == storage_root and item.get("storage_rel_path") == storage_rel_path
        )

    def delete_asset(self, asset_id: str) -> Optional[Dict[str, Any]]:
        item = self.assets.pop(str(asset_id or "").strip(), None)
        return dict(item) if item is not None else None

    def list_assets(
        self,
        *,
        owner_user_id: Optional[str] = None,
        asset_kinds: Optional[Iterable[str]] = None,
        created_before: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        kinds = set(asset_kinds) if asset_kinds is not None else None
        out = []
        for item in self.assets.values():
            if owner_user_id is not None and str(item.get("owner_user_id") or "").strip() != str(owner_user_id).strip():
                continue
            if kinds is not None and str(item.get("asset_kind") or "").strip() not in kinds:
                continue
            if created_before and str(item.get("created_at") or "") >= str(created_before):
                continue
            out.append(dict(item))
        return out

    def get_owner_storage_usage_bytes(
        self,
        owner_user_id: str,
        *,
        asset_kinds: Optional[Iterable[str]] = None,
    ) -> int:
        kinds = set(asset_kinds) if asset_kinds is not None else None
        by_key: Dict[str, int] = {}
        for item in self.assets.values():
            if str(item.get("owner_user_id") or "").strip() != str(owner_user_id or "").strip():
                continue
            if kinds is not None and str(item.get("asset_kind") or "").strip() not in kinds:
                continue
            key = str(item.get("content_sha256") or "").strip() or str(item.get("asset_id") or "")
            by_key[key] = max(by_key.get(key, 0), int(item.get("size_bytes") or 0))
        return sum(by_key.values())

    def owner_has_content_sha256(
        self,
        owner_user_id: str,
        content_sha256: str,
        *,
        visibility_scope: Optional[str] = None,
    ) -> bool:
        for item in self.assets.values():
            if str(item.get("owner_user_id") or "").strip() != str(owner_user_id or "").strip():
                continue
            if str(item.get("content_sha256") or "").strip().lower() != str(content_sha256 or "").strip().lower():
                continue
            if visibility_scope and item.get("visibility_scope") != visibility_scope:
                continue
            return True
        return False


@pytest.fixture
def asset_svc(tmp_path):
    settings = PersistenceRuntimeSettings(
        runtime_mode="hosted_web",
        data_root=tmp_path / "data",
        state_root=tmp_path / "runtime_state",
        postgres_dsn="postgresql://unused",
        s3_endpoint="s3",
        s3_bucket="bucket",
        s3_access_key="key",
        s3_secret_key="secret",
        hosted_contract_errors=[],
    )
    (tmp_path / "data").mkdir(parents=True, exist_ok=True)
    svc = HostedAssetService(data_dir=str(tmp_path / "data"), persistence_settings=settings)
    svc.repository = _InMemoryHostedAssetRepository()
    return svc


def test_cross_user_cas_dedup_shares_single_blob_and_isolates_acl(asset_svc):
    payload = b"RIFF\x10\x00\x00\x00WEBPVP8Lshared-diagram"

    a1 = asset_svc.register_bytes(
        payload,
        owner_user_id="user_a",
        visibility_scope="private_workspace",
        asset_kind="theory_image",
        original_filename="diagram.webp",
        mime_type="image/webp",
    )
    a2 = asset_svc.register_bytes(
        payload,
        owner_user_id="user_b",
        visibility_scope="private_workspace",
        asset_kind="theory_image",
        original_filename="diagram.webp",
        mime_type="image/webp",
    )

    assert a1["asset_id"] != a2["asset_id"]
    assert a1["storage_rel_path"] == a2["storage_rel_path"]
    assert "--asset_" not in a2["storage_rel_path"]
    assert asset_svc.can_access_asset(a1, user_id="user_a") is True
    assert asset_svc.can_access_asset(a1, user_id="user_b") is False
    assert asset_svc.can_access_asset(a2, user_id="user_b") is True

    blobs = [p for p in asset_svc.persistence_settings.asset_blobs_root().rglob("*") if p.is_file()]
    assert len(blobs) == 1
    # Zero shadow files written to data_root
    data_files = [p for p in asset_svc.data_dir.rglob("*") if p.is_file()]
    assert data_files == []


def test_gc_refcount_preserves_shared_blob_until_last_owner_deletes(asset_svc):
    payload = b"RIFF\x12\x00\x00\x00WEBPVP8Lrefcount-blob"

    a1 = asset_svc.register_bytes(
        payload,
        owner_user_id="user_a",
        visibility_scope="private_workspace",
        asset_kind="theory_image",
        original_filename="fig1.webp",
        mime_type="image/webp",
    )
    a2 = asset_svc.clone_asset_reference(
        a1["asset_id"],
        new_owner_user_id="user_b",
        visibility_scope="private_workspace",
    )
    assert a2 is not None
    assert a2["asset_id"] != a1["asset_id"]
    assert a2["storage_rel_path"] == a1["storage_rel_path"]

    blob_file = asset_svc.resolve_asset_file(a1["asset_id"])
    assert blob_file is not None and blob_file.exists()

    # Delete user_a's asset -> blob MUST remain for user_b
    gc1 = asset_svc.gc_unreferenced_assets(referenced_asset_ids=[a2["asset_id"]], candidate_asset_ids=[a1["asset_id"]])
    assert gc1["assets_deleted"] == 1
    assert gc1["blobs_deleted"] == 0
    assert blob_file.exists()
    assert asset_svc.resolve_asset_file(a2["asset_id"]) == blob_file

    # Delete user_b's asset -> refcount hits 0 -> blob unlinked
    gc2 = asset_svc.gc_unreferenced_assets(referenced_asset_ids=[], candidate_asset_ids=[a2["asset_id"]])
    assert gc2["assets_deleted"] == 1
    assert gc2["blobs_deleted"] == 1
    assert gc2["bytes_reclaimed"] == len(payload)
    assert not blob_file.exists()


def test_same_user_dedup_and_storage_usage_counting(asset_svc):
    p1 = b"RIFF\x10\x00\x00\x00WEBPVP8Lfirst-pic"
    p2 = b"RIFF\x14\x00\x00\x00WEBPVP8Lsecond-bigger"

    first = asset_svc.register_bytes(
        p1,
        owner_user_id="user_a",
        visibility_scope="private_workspace",
        asset_kind="theory_image",
        original_filename="a.webp",
        mime_type="image/webp",
    )
    dup = asset_svc.register_bytes(
        p1,
        owner_user_id="user_a",
        visibility_scope="private_workspace",
        asset_kind="theory_image",
        original_filename="a_copy.webp",
        mime_type="image/webp",
    )
    assert dup["asset_id"] == first["asset_id"]

    second = asset_svc.register_bytes(
        p2,
        owner_user_id="user_a",
        visibility_scope="private_workspace",
        asset_kind="editor_task_image",
        original_filename="b.webp",
        mime_type="image/webp",
    )
    assert second["asset_id"] != first["asset_id"]
    assert asset_svc.get_user_storage_usage_bytes("user_a") == len(p1) + len(p2)
    assert asset_svc.owner_has_content_sha256("user_a", first["content_sha256"]) is True
    assert HostedAssetService.extract_asset_id_from_ref(first["asset_url"]) == first["asset_id"]
