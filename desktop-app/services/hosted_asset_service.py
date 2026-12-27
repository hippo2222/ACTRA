from __future__ import annotations

import hashlib
import logging
import mimetypes
import os
import re
import shutil
import tempfile
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional
from urllib.parse import parse_qs, unquote, urlparse

from persistence.hosted_asset_repository import HostedAssetRepository
from persistence.postgres import PostgresUnavailableError
from persistence.runtime import PersistenceRuntimeSettings

_ASSET_CONTENT_URL_RE = re.compile(r"^/api/assets/([^/?#]+)/content(?:[?#].*)?$")


class HostedAssetService:
    """Hosted asset metadata service with managed server-side blob storage."""

    def __init__(self, data_dir: str, persistence_settings: PersistenceRuntimeSettings) -> None:
        self.data_dir = Path(data_dir).resolve()
        self.persistence_settings = persistence_settings
        self.repository = HostedAssetRepository(self.persistence_settings.postgres_dsn)
        self._storage_ready = False
        self.logger = logging.getLogger(self.__class__.__name__)

    @property
    def hosted_storage_ready(self) -> bool:
        return bool(self._storage_ready)

    def ensure_persistence_ready(self) -> None:
        if self._storage_ready:
            return
        try:
            self.repository.ensure_schema()
        except PostgresUnavailableError as exc:
            self.logger.warning("[HOSTED][DEV-FALLBACK] HostedAssetRepository schema check skipped: %s", exc)
        self.persistence_settings.asset_blobs_root().mkdir(parents=True, exist_ok=True)
        self._storage_ready = True

    def build_asset_url(self, asset_id: str) -> str:
        clean_asset_id = str(asset_id or "").strip()
        return f"/api/assets/{clean_asset_id}/content"

    @staticmethod
    def extract_asset_id_from_ref(raw_ref: Any) -> Optional[str]:
        if not isinstance(raw_ref, str):
            return None
        value = raw_ref.strip()
        if not value:
            return None
        match = _ASSET_CONTENT_URL_RE.match(value)
        if match:
            asset_id = unquote(match.group(1)).strip()
            return asset_id or None
        if value.startswith("/api/local-image?"):
            try:
                parsed = urlparse(value)
                params = parse_qs(parsed.query)
                asset_vals = params.get("asset_id") or []
                if asset_vals:
                    asset_id = unquote(asset_vals[0]).strip()
                    return asset_id or None
            except Exception:
                return None
        return None

    def get_asset(self, asset_id: str) -> Optional[Dict[str, Any]]:
        self.ensure_persistence_ready()
        asset = self.repository.get_asset(asset_id)
        asset = self._maybe_migrate_asset_to_managed_storage(asset)
        return self._with_derived_fields(asset)

    def register_existing_file(
        self,
        file_path: Path,
        *,
        owner_user_id: Optional[str],
        visibility_scope: str,
        asset_kind: str,
        original_filename: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        self.ensure_persistence_ready()
        resolved = Path(file_path).resolve()
        if not resolved.exists() or not resolved.is_file():
            raise FileNotFoundError(str(resolved))

        source_storage_root, source_storage_rel_path = self._resolve_storage_locator(resolved)
        existing = None
        try:
            existing = self.repository.get_asset_by_storage_locator(
                storage_root=source_storage_root,
                storage_rel_path=source_storage_rel_path,
            )
        except PostgresUnavailableError as exc:
            self.logger.warning("[HOSTED][DEV-FALLBACK] register_existing_file using minimal fallback: %s", exc)
            return {
                "asset_id": None,
                "asset_url": None,
                "storage_root": source_storage_root,
                "storage_rel_path": source_storage_rel_path,
                "original_filename": original_filename or resolved.name,
                "size_bytes": int(resolved.stat().st_size),
            }
        clean_owner_user_id = str(owner_user_id or "").strip() or None
        clean_visibility = str(visibility_scope or "private_workspace").strip() or "private_workspace"
        clean_asset_kind = str(asset_kind or "generic_file").strip() or "generic_file"

        digest = self._sha256_file(resolved)
        if existing is not None:
            existing_owner = str(existing.get("owner_user_id") or "").strip() or None
            existing_visibility = str(existing.get("visibility_scope") or "").strip() or "private_workspace"
            if existing_owner == clean_owner_user_id and existing_visibility == clean_visibility:
                existing = self._ensure_asset_in_managed_storage(
                    existing,
                    source_path=resolved,
                    original_filename=original_filename,
                )
                return self._with_derived_fields(existing) or existing

        dedup = self.repository.get_asset_by_content_fingerprint(
            owner_user_id=clean_owner_user_id,
            content_sha256=digest,
            visibility_scope=clean_visibility,
        )
        if dedup is not None:
            dedup = self._maybe_migrate_asset_to_managed_storage(dedup)
            # Self-heal missing CAS blob if metadata row exists but disk file was removed
            if self._asset_source_path(dedup) is None:
                self._ensure_blob_copied_to_managed_store(
                    resolved,
                    content_sha256=digest,
                    original_filename=original_filename or str(dedup.get("original_filename") or resolved.name),
                )
            return self._with_derived_fields(dedup) or dedup

        mime_type = mimetypes.guess_type(resolved.name)[0] or "application/octet-stream"
        asset_id = f"asset_{uuid.uuid4().hex}"
        managed_rel_path = self._ensure_blob_copied_to_managed_store(
            resolved,
            content_sha256=digest,
            original_filename=original_filename or resolved.name,
        )
        now = datetime.utcnow().isoformat() + "Z"
        record = {
            "asset_id": asset_id,
            "owner_user_id": clean_owner_user_id,
            "visibility_scope": clean_visibility,
            "asset_kind": clean_asset_kind,
            "storage_backend": "managed_state_blobs",
            "storage_root": "state_root",
            "storage_rel_path": managed_rel_path,
            "mime_type": mime_type,
            "original_filename": str(original_filename or resolved.name).strip() or resolved.name,
            "content_sha256": digest,
            "size_bytes": int(resolved.stat().st_size),
            "created_at": now,
            "updated_at": now,
            "metadata": {
                **dict(metadata or {}),
                "source_storage_root": source_storage_root,
                "source_storage_rel_path": source_storage_rel_path,
            },
        }
        created = self.repository.create_asset(record)
        return self._with_derived_fields(created) or created

    def register_bytes(
        self,
        data: bytes,
        *,
        owner_user_id: Optional[str],
        visibility_scope: str,
        asset_kind: str,
        original_filename: str,
        mime_type: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Store raw/normalized bytes directly into shared CAS blob storage without shadow files."""
        self.ensure_persistence_ready()
        payload_bytes = bytes(data or b"")
        if not payload_bytes:
            raise ValueError("asset_bytes_empty")

        clean_owner_user_id = str(owner_user_id or "").strip() or None
        clean_visibility = str(visibility_scope or "private_workspace").strip() or "private_workspace"
        clean_asset_kind = str(asset_kind or "generic_file").strip() or "generic_file"
        clean_filename = str(original_filename or "asset.bin").strip() or "asset.bin"
        resolved_mime = str(mime_type or "").strip() or mimetypes.guess_type(clean_filename)[0] or "application/octet-stream"
        digest = hashlib.sha256(payload_bytes).hexdigest()

        dedup = self.repository.get_asset_by_content_fingerprint(
            owner_user_id=clean_owner_user_id,
            content_sha256=digest,
            visibility_scope=clean_visibility,
        )
        if dedup is not None:
            dedup = self._maybe_migrate_asset_to_managed_storage(dedup)
            if self._asset_source_path(dedup) is None:
                self._ensure_bytes_written_to_managed_store(
                    payload_bytes,
                    content_sha256=digest,
                    original_filename=str(dedup.get("original_filename") or clean_filename),
                    mime_type=str(dedup.get("mime_type") or resolved_mime),
                )
            return self._with_derived_fields(dedup) or dedup

        managed_rel_path = self._ensure_bytes_written_to_managed_store(
            payload_bytes,
            content_sha256=digest,
            original_filename=clean_filename,
            mime_type=resolved_mime,
        )
        asset_id = f"asset_{uuid.uuid4().hex}"
        now = datetime.utcnow().isoformat() + "Z"
        record = {
            "asset_id": asset_id,
            "owner_user_id": clean_owner_user_id,
            "visibility_scope": clean_visibility,
            "asset_kind": clean_asset_kind,
            "storage_backend": "managed_state_blobs",
            "storage_root": "state_root",
            "storage_rel_path": managed_rel_path,
            "mime_type": resolved_mime,
            "original_filename": clean_filename,
            "content_sha256": digest,
            "size_bytes": len(payload_bytes),
            "created_at": now,
            "updated_at": now,
            "metadata": dict(metadata or {}),
        }
        created = self.repository.create_asset(record)
        return self._with_derived_fields(created) or created

    def clone_asset_reference(
        self,
        source_asset_id: str,
        *,
        new_owner_user_id: Optional[str],
        visibility_scope: str = "private_workspace",
        asset_kind: Optional[str] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Optional[Dict[str, Any]]:
        """Create/reuse an isolated asset record pointing at the same physical CAS blob (zero copy)."""
        self.ensure_persistence_ready()
        source = self.get_asset(source_asset_id)
        if source is None:
            return None
        source_file = self._asset_source_path(source)
        if source_file is None:
            return None

        clean_owner = str(new_owner_user_id or "").strip() or None
        clean_visibility = str(visibility_scope or "private_workspace").strip() or "private_workspace"
        digest = str(source.get("content_sha256") or "").strip().lower() or self._sha256_file(source_file)

        dedup = self.repository.get_asset_by_content_fingerprint(
            owner_user_id=clean_owner,
            content_sha256=digest,
            visibility_scope=clean_visibility,
        )
        if dedup is not None:
            dedup = self._maybe_migrate_asset_to_managed_storage(dedup)
            return self._with_derived_fields(dedup) or dedup

        now = datetime.utcnow().isoformat() + "Z"
        asset_id = f"asset_{uuid.uuid4().hex}"
        record = {
            "asset_id": asset_id,
            "owner_user_id": clean_owner,
            "visibility_scope": clean_visibility,
            "asset_kind": str(asset_kind or source.get("asset_kind") or "generic_file").strip() or "generic_file",
            "storage_backend": str(source.get("storage_backend") or "managed_state_blobs"),
            "storage_root": str(source.get("storage_root") or "state_root"),
            "storage_rel_path": str(source.get("storage_rel_path") or ""),
            "mime_type": source.get("mime_type") or "application/octet-stream",
            "original_filename": source.get("original_filename") or source_file.name,
            "content_sha256": digest,
            "size_bytes": int(source.get("size_bytes") or source_file.stat().st_size),
            "created_at": now,
            "updated_at": now,
            "metadata": {
                **dict(metadata or {}),
                "cloned_from_asset_id": str(source.get("asset_id") or source_asset_id),
            },
        }
        created = self.repository.create_asset(record)
        return self._with_derived_fields(created) or created

    def delete_asset_record_and_maybe_blob(self, asset_id: str) -> Dict[str, Any]:
        """Delete asset DB row and unlink physical CAS blob only when zero rows still reference it."""
        self.ensure_persistence_ready()
        deleted = self.repository.delete_asset(asset_id)
        if deleted is None:
            return {"deleted": False, "blob_deleted": False, "bytes_reclaimed": 0}

        storage_root = str(deleted.get("storage_root") or "").strip()
        storage_rel_path = str(deleted.get("storage_rel_path") or "").strip()
        size_bytes = int(deleted.get("size_bytes") or 0)
        blob_deleted = False

        if storage_root == "state_root" and storage_rel_path.startswith("asset_blobs/"):
            remaining = self.repository.count_assets_by_storage_locator(
                storage_root=storage_root,
                storage_rel_path=storage_rel_path,
            )
            if remaining == 0:
                blob_path = (self.persistence_settings.state_root / storage_rel_path).resolve()
                blobs_root = self.persistence_settings.asset_blobs_root().resolve()
                try:
                    blob_path.relative_to(blobs_root)
                    if blob_path.exists() and blob_path.is_file():
                        blob_path.unlink(missing_ok=True)
                        blob_deleted = True
                        self._prune_empty_blob_parents(blob_path.parent, blobs_root)
                except ValueError:
                    self.logger.warning("[HOSTED] Refusing to unlink path outside asset_blobs_root: %s", blob_path)
                except Exception as exc:
                    self.logger.warning("[HOSTED] Failed to unlink unreferenced blob %s: %s", blob_path, exc)

        return {
            "deleted": True,
            "asset_id": str(deleted.get("asset_id") or asset_id),
            "blob_deleted": blob_deleted,
            "bytes_reclaimed": size_bytes if blob_deleted else 0,
        }

    def gc_unreferenced_assets(
        self,
        referenced_asset_ids: Iterable[str],
        *,
        candidate_asset_ids: Optional[Iterable[str]] = None,
        owner_user_id: Optional[str] = None,
        asset_kinds: Optional[Iterable[str]] = None,
        min_age_seconds: int = 0,
    ) -> Dict[str, Any]:
        """Delete unreferenced asset rows (and CAS blobs with refcount == 0)."""
        self.ensure_persistence_ready()
        referenced = {str(aid or "").strip() for aid in (referenced_asset_ids or []) if str(aid or "").strip()}
        report = {
            "assets_deleted": 0,
            "blobs_deleted": 0,
            "bytes_reclaimed": 0,
            "skipped_referenced": 0,
        }

        if candidate_asset_ids is not None:
            unique_candidates: List[str] = []
            seen = set()
            for raw_id in candidate_asset_ids:
                aid = str(raw_id or "").strip()
                if aid and aid not in seen:
                    seen.add(aid)
                    unique_candidates.append(aid)
            for aid in unique_candidates:
                if aid in referenced:
                    report["skipped_referenced"] += 1
                    continue
                if owner_user_id is not None or asset_kinds is not None:
                    existing = self.repository.get_asset(aid)
                    if existing is None:
                        continue
                    if owner_user_id is not None and str(existing.get("owner_user_id") or "").strip() != str(owner_user_id).strip():
                        continue
                    if asset_kinds is not None and str(existing.get("asset_kind") or "").strip() not in set(asset_kinds):
                        continue
                outcome = self.delete_asset_record_and_maybe_blob(aid)
                if outcome.get("deleted"):
                    report["assets_deleted"] += 1
                if outcome.get("blob_deleted"):
                    report["blobs_deleted"] += 1
                    report["bytes_reclaimed"] += int(outcome.get("bytes_reclaimed") or 0)
            return report

        created_before = None
        if min_age_seconds and int(min_age_seconds) > 0:
            cutoff = datetime.utcnow() - timedelta(seconds=int(min_age_seconds))
            created_before = cutoff.isoformat() + "Z"

        assets = self.repository.list_assets(
            owner_user_id=owner_user_id,
            asset_kinds=asset_kinds,
            created_before=created_before,
        )
        for asset in assets:
            aid = str(asset.get("asset_id") or "").strip()
            if not aid:
                continue
            if aid in referenced:
                report["skipped_referenced"] += 1
                continue
            outcome = self.delete_asset_record_and_maybe_blob(aid)
            if outcome.get("deleted"):
                report["assets_deleted"] += 1
            if outcome.get("blob_deleted"):
                report["blobs_deleted"] += 1
                report["bytes_reclaimed"] += int(outcome.get("bytes_reclaimed") or 0)
        return report

    def get_user_storage_usage_bytes(
        self,
        owner_user_id: Optional[str],
        *,
        asset_kinds: Optional[Iterable[str]] = None,
    ) -> int:
        clean_owner = str(owner_user_id or "").strip()
        if not clean_owner:
            return 0
        self.ensure_persistence_ready()
        return self.repository.get_owner_storage_usage_bytes(
            clean_owner,
            asset_kinds=asset_kinds,
        )

    def owner_has_content_sha256(
        self,
        owner_user_id: Optional[str],
        content_sha256: Optional[str],
        *,
        visibility_scope: Optional[str] = None,
    ) -> bool:
        clean_owner = str(owner_user_id or "").strip()
        clean_sha = str(content_sha256 or "").strip().lower()
        if not clean_owner or not clean_sha:
            return False
        self.ensure_persistence_ready()
        return self.repository.owner_has_content_sha256(
            clean_owner,
            clean_sha,
            visibility_scope=visibility_scope,
        )

    def resolve_asset_file(self, asset_id: str) -> Optional[Path]:
        asset = self.get_asset(asset_id)
        if asset is None:
            return None
        asset = self._maybe_migrate_asset_to_managed_storage(asset)
        storage_root = str(asset.get("storage_root") or "").strip()
        storage_rel_path = str(asset.get("storage_rel_path") or "").strip()
        if not storage_root or not storage_rel_path:
            return None

        if storage_root == "data_root":
            candidate = (self.data_dir / storage_rel_path).resolve()
        elif storage_root == "state_root":
            candidate = (self.persistence_settings.state_root / storage_rel_path).resolve()
        else:
            return None

        if not candidate.exists() or not candidate.is_file():
            return None
        return candidate

    def can_access_asset(self, asset: Dict[str, Any], *, user_id: Optional[str]) -> bool:
        visibility_scope = str(asset.get("visibility_scope") or "").strip().lower()
        owner_user_id = str(asset.get("owner_user_id") or "").strip()
        clean_user_id = str(user_id or "").strip()
        if visibility_scope in {"public", "shared_catalog"}:
            return True
        if not clean_user_id:
            return False
        if owner_user_id and owner_user_id == clean_user_id:
            return True
        return False

    def _resolve_storage_locator(self, path: Path) -> tuple[str, str]:
        resolved = path.resolve()
        try:
            rel = resolved.relative_to(self.data_dir)
            return "data_root", rel.as_posix()
        except ValueError:
            pass

        try:
            rel = resolved.relative_to(self.persistence_settings.state_root)
            return "state_root", rel.as_posix()
        except ValueError as exc:
            raise ValueError(f"asset_path_outside_managed_roots:{resolved}") from exc

    def _managed_blob_relative_path(
        self,
        *,
        content_sha256: str,
        original_filename: str,
        unique_suffix: Optional[str] = None,
    ) -> str:
        clean_sha = str(content_sha256 or "").strip().lower()
        if not clean_sha:
            raise ValueError("content_sha256_required")
        suffix = Path(str(original_filename or "")).suffix.strip().lower()
        if not suffix:
            suffix = mimetypes.guess_extension(mimetypes.guess_type(str(original_filename or ""))[0] or "") or ""
        if unique_suffix:
            safe_tag = "".join(ch for ch in str(unique_suffix) if ch.isalnum() or ch in {"_", "-"})[:40]
            if safe_tag:
                return f"asset_blobs/{clean_sha[:2]}/{clean_sha[2:4]}/{clean_sha}--{safe_tag}{suffix}"
        return f"asset_blobs/{clean_sha[:2]}/{clean_sha[2:4]}/{clean_sha}{suffix}"

    def _ensure_blob_copied_to_managed_store(
        self,
        source_path: Path,
        *,
        content_sha256: str,
        original_filename: str,
        unique_suffix: Optional[str] = None,
    ) -> str:
        rel_path = self._managed_blob_relative_path(
            content_sha256=content_sha256,
            original_filename=original_filename,
            unique_suffix=unique_suffix,
        )
        target = (self.persistence_settings.state_root / rel_path).resolve()
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            temp_name = None
            try:
                with tempfile.NamedTemporaryFile(dir=str(target.parent), delete=False, suffix=".tmp") as tf:
                    temp_name = tf.name
                shutil.copy2(str(source_path), temp_name)
                os.replace(temp_name, target)
            finally:
                if temp_name and os.path.exists(temp_name):
                    try:
                        os.remove(temp_name)
                    except Exception:
                        pass
        return rel_path

    def _ensure_bytes_written_to_managed_store(
        self,
        payload_bytes: bytes,
        *,
        content_sha256: str,
        original_filename: str,
        mime_type: Optional[str] = None,
    ) -> str:
        filename_for_ext = original_filename
        if not Path(str(filename_for_ext or "")).suffix and mime_type:
            guessed = mimetypes.guess_extension(mime_type) or ""
            if guessed:
                filename_for_ext = f"{filename_for_ext}{guessed}"
        rel_path = self._managed_blob_relative_path(
            content_sha256=content_sha256,
            original_filename=filename_for_ext,
        )
        target = (self.persistence_settings.state_root / rel_path).resolve()
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            temp_name = None
            try:
                with tempfile.NamedTemporaryFile(dir=str(target.parent), delete=False, suffix=".tmp") as tf:
                    tf.write(payload_bytes)
                    temp_name = tf.name
                os.replace(temp_name, target)
            finally:
                if temp_name and os.path.exists(temp_name):
                    try:
                        os.remove(temp_name)
                    except Exception:
                        pass
        return rel_path

    @staticmethod
    def _prune_empty_blob_parents(directory: Path, stop_at: Path) -> None:
        current = directory
        for _ in range(3):
            if current == stop_at:
                break
            try:
                current.rmdir()
            except OSError:
                break
            current = current.parent

    def _asset_source_path(self, asset: Dict[str, Any]) -> Optional[Path]:
        storage_root = str(asset.get("storage_root") or "").strip()
        storage_rel_path = str(asset.get("storage_rel_path") or "").strip()
        if not storage_root or not storage_rel_path:
            return None
        if storage_root == "data_root":
            candidate = (self.data_dir / storage_rel_path).resolve()
        elif storage_root == "state_root":
            candidate = (self.persistence_settings.state_root / storage_rel_path).resolve()
        else:
            return None
        return candidate if candidate.exists() and candidate.is_file() else None

    def _ensure_asset_in_managed_storage(
        self,
        asset: Dict[str, Any],
        *,
        source_path: Optional[Path] = None,
        original_filename: Optional[str] = None,
    ) -> Dict[str, Any]:
        storage_backend = str(asset.get("storage_backend") or "").strip()
        storage_root = str(asset.get("storage_root") or "").strip()
        storage_rel_path = str(asset.get("storage_rel_path") or "").strip()
        if storage_backend == "managed_state_blobs" and storage_root == "state_root" and storage_rel_path.startswith("asset_blobs/"):
            return asset

        source = source_path if source_path is not None else self._asset_source_path(asset)
        if source is None:
            return asset

        digest = str(asset.get("content_sha256") or "").strip() or self._sha256_file(source)
        managed_rel_path = self._ensure_blob_copied_to_managed_store(
            source,
            content_sha256=digest,
            original_filename=original_filename or str(asset.get("original_filename") or source.name),
        )
        updated = dict(asset)
        metadata = dict(updated.get("metadata") or {})
        if storage_root and storage_rel_path:
            metadata.setdefault("source_storage_root", storage_root)
            metadata.setdefault("source_storage_rel_path", storage_rel_path)
        updated["metadata"] = metadata
        updated["storage_backend"] = "managed_state_blobs"
        updated["storage_root"] = "state_root"
        updated["storage_rel_path"] = managed_rel_path
        updated["updated_at"] = datetime.utcnow().isoformat() + "Z"
        migrated = self.repository.create_asset(updated)
        self.logger.info("[HOSTED] Migrated asset %s into managed blob store", updated.get("asset_id"))
        return migrated

    def _maybe_migrate_asset_to_managed_storage(self, asset: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        if asset is None:
            return None
        try:
            return self._ensure_asset_in_managed_storage(asset)
        except Exception as exc:
            self.logger.warning(
                "[HOSTED] Failed to migrate asset %s to managed storage: %s",
                asset.get("asset_id"),
                exc,
            )
            return asset

    def _with_derived_fields(self, asset: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        if asset is None:
            return None
        item = dict(asset)
        asset_id = str(item.get("asset_id") or "").strip()
        if asset_id:
            item["asset_url"] = self.build_asset_url(asset_id)
        return item

    @staticmethod
    def _sha256_file(path: Path) -> str:
        hasher = hashlib.sha256()
        with open(path, "rb") as fh:
            while True:
                chunk = fh.read(8192)
                if not chunk:
                    break
                hasher.update(chunk)
        return hasher.hexdigest()
