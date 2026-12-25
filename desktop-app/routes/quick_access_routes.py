"""Quick-access, UI settings, session start, and complexes list/get routes.

Endpoints:
- POST   /api/session/<complex_id>/start       - Start complex session
- GET    /api/ui/quick-access                   - Quick-access dashboard
- POST   /api/ui/quick-access/pin               - Pin complex
- POST   /api/ui/quick-access/unpin             - Unpin complex
- POST   /api/ui/quick-access/remove            - Remove from quick-access
- POST   /api/ui/quick-access/recent            - Mark complex as recent
- GET    /api/ui/settings                       - Get UI settings
- POST   /api/ui/settings                       - Update UI settings
- GET    /api/complexes                         - List all complexes
- GET    /api/complexes/<id>                    - Get single complex
"""

import json
import logging
import os
import tempfile
from datetime import date, datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from flask import Blueprint, jsonify, request

from persistence.postgres import PostgresUnavailableError
from routes._context import get_ctx, get_extra, is_hosted_web_runtime
from routes._helpers import (
    _get_complex_by_id,
    _json_safe,
    _maybe_hosted_shadow_write_error_response,
    _normalize_complex_id,
    _resolve_effective_user_id,
    _serialize_complex_payload,
)
from services.hosted_shadow_fallback import HostedShadowReadFallbackDisabledError
from services.linked_complex_runtime import parse_linked_runtime_complex_id
from services.workspace_limits_service import PremiumArchivedContentError

logger = logging.getLogger(__name__)

quick_access_bp = Blueprint("quick_access", __name__)
_HOSTED_UI_STATE_SETTINGS_KEY = "web_ui_state"


# ---------------------------------------------------------------------------
# UI state helpers (per-user JSON file)
# ---------------------------------------------------------------------------


def _normalize_optional_text(value: Any) -> Optional[str]:
    if value is None:
        return None
    normalized = str(value).strip()
    return normalized or None


def _is_imported_library_complex_payload(item: Any) -> bool:
    if not isinstance(item, dict):
        return False
    created_via = str(
        item.get("created_via")
        or ((item.get("ownership") or {}).get("created_via") if isinstance(item.get("ownership"), dict) else "")
        or ""
    ).strip().lower()
    if created_via in {"workspace_import", "archive_import"}:
        return True
    return bool(
        _normalize_optional_text(item.get("source_catalog_item_id"))
        or _normalize_optional_text((item.get("source_lineage") or {}).get("catalog_item_id") if isinstance(item.get("source_lineage"), dict) else None)
        or _normalize_optional_text((item.get("sourceLineage") or {}).get("catalog_item_id") if isinstance(item.get("sourceLineage"), dict) else None)
    )


def _is_visible_library_complex_for_current_user(item: Any) -> bool:
    if not isinstance(item, dict):
        return False
    if item.get("id") == "task_preview" or item.get("is_preview") is True:
        return True
    ownership = item.get("ownership") if isinstance(item.get("ownership"), dict) else {}
    if ownership.get("is_owned_by_current_user") is True:
        return True
    return _is_imported_library_complex_payload(item)


def _should_adopt_ownerless_complex_payload(item: Any, *, current_user_id: str) -> bool:
    normalized_user_id = _normalize_optional_text(current_user_id)
    if not normalized_user_id or normalized_user_id == "guest":
        return False
    if not isinstance(item, dict):
        return False
    created_by_user_id = _normalize_optional_text(item.get("created_by_user_id"))
    if created_by_user_id is not None:
        return False
    if bool(item.get("has_source_lineage")):
        return False
    if _normalize_optional_text(item.get("source_catalog_item_id")) is not None:
        return False
    workspace_copy_kind = str(item.get("workspace_copy_kind") or "").strip().lower()
    if workspace_copy_kind and workspace_copy_kind != "local_draft":
        return False
    content_scope = str(item.get("content_scope") or "").strip().lower()
    if content_scope and content_scope != "shared_local":
        return False
    return True


def _adopt_ownerless_complexes_for_current_user(complexes: Any, *, current_user_id: str) -> Any:
    normalized_user_id = _normalize_optional_text(current_user_id)
    if not normalized_user_id or normalized_user_id == "guest" or not isinstance(complexes, list):
        return complexes

    service = get_ctx().complex_service
    adopted_any = False
    for complex_obj in list(complexes):
        raw_payload = complex_obj.dict() if hasattr(complex_obj, "dict") else dict(complex_obj or {})
        if not _should_adopt_ownerless_complex_payload(raw_payload, current_user_id=normalized_user_id):
            continue
        complex_id = _normalize_complex_id(raw_payload.get("id"))
        if not complex_id:
            continue
        try:
            service.update_complex(
                complex_id,
                {
                    "created_by_user_id": normalized_user_id,
                    "updated_by_user_id": normalized_user_id,
                    "created_via": str(raw_payload.get("created_via") or "manual_editor").strip() or "manual_editor",
                    "content_scope": "shared_local",
                },
            )
            adopted_any = True
            logger.info("[HTTP] Adopted ownerless complex %s for hosted user %s", complex_id, normalized_user_id)
        except Exception as exc:
            logger.warning(
                "[HTTP] Failed to adopt ownerless complex %s for hosted user %s: %s",
                complex_id,
                normalized_user_id,
                exc,
            )
    if adopted_any:
        return service.get_all_complexes()
    return complexes


def _resolve_display_task_index(session_api: Any, session: Any) -> Optional[int]:
    if session is None:
        return None

    try:
        resolver = getattr(session_api, "_resolve_current_queue_slot", None)
        if callable(resolver):
            _, queue_index = resolver(session)
            if isinstance(queue_index, int) and queue_index >= 0:
                return queue_index
    except Exception:
        logger.debug("[HTTP] Failed to resolve quick-access display task index", exc_info=True)

    queue = getattr(session, "queue", None)
    if not isinstance(queue, list) or not queue:
        return None

    current_index = getattr(session, "current_task_index", 0)
    if not isinstance(current_index, int):
        current_index = 0

    if getattr(session, "complex_id", None) == "daily_mix":
        return max(0, min(current_index, len(queue) - 1))

    return max(0, min(current_index - 1, len(queue) - 1))


def _normalize_recoverable_session(session_api: Any, session: Any) -> Any:
    if session is None:
        return None

    normalizer = getattr(session_api, "mark_interrupted_session_as_paused", None)
    if callable(normalizer):
        try:
            return normalizer(session)
        except Exception:
            logger.debug(
                "[HTTP] Failed to normalize quick-access session restored from repository",
                exc_info=True,
            )
    return session


def _find_paused_session_for_mode(
    session_api: Any,
    complex_id: str,
    user_id: str,
    session_mode: str = "legacy",
) -> Optional[Any]:
    sm = getattr(session_api, "_session_manager", None)
    repo = getattr(sm, "session_repository", None) if sm is not None else None
    target_lane = "review" if str(session_mode or "legacy").strip().lower() == "review" else "main"

    def _same_lane(sess_obj: Any) -> bool:
        s_mode = str(getattr(sess_obj, "session_mode", "legacy") or "legacy").strip().lower()
        return ("review" if s_mode == "review" else "main") == target_lane

    candidates = []
    try:
        if repo is not None and hasattr(repo, "load_all_sessions"):
            for item in (repo.load_all_sessions(user_id) or []):
                if str(getattr(item, "complex_id", "") or "").strip() == complex_id:
                    candidates.append(_normalize_recoverable_session(session_api, item))
        elif repo is not None and hasattr(repo, "load_session"):
            existing = repo.load_session(complex_id, user_id)
            if existing is not None:
                candidates.append(_normalize_recoverable_session(session_api, existing))
    except Exception:
        logger.warning(
            "[HTTP] Failed to load paused session snapshot for complex %s (mode=%s)",
            complex_id,
            session_mode,
            exc_info=True,
        )

    in_memory_sessions = getattr(sm, "_active_sessions", {}) if sm is not None else {}
    if isinstance(in_memory_sessions, dict):
        for loaded in in_memory_sessions.values():
            if not loaded:
                continue
            if str(getattr(loaded, "user_id", "") or "").strip() != user_id:
                continue
            if str(getattr(loaded, "complex_id", "") or "").strip() != complex_id:
                continue
            candidates.append(loaded)

    active_fallback = None
    for candidate in candidates:
        if not candidate or not _same_lane(candidate) or not getattr(candidate, "is_active", False):
            continue
        if getattr(candidate, "paused", False):
            return candidate
        if active_fallback is None:
            active_fallback = candidate

    return active_fallback


def _find_paused_session(session_api: Any, complex_id: str, user_id: str) -> Optional[Any]:
    sm = getattr(session_api, "_session_manager", None)
    repo = getattr(sm, "session_repository", None) if sm is not None else None

    existing = None
    try:
        if repo is not None:
            existing = repo.load_session(complex_id, user_id)
            existing = _normalize_recoverable_session(session_api, existing)
    except Exception:
        logger.warning(
            "[HTTP] Failed to load paused session snapshot for complex %s",
            complex_id,
            exc_info=True,
        )

    candidates = []
    if existing is not None:
        candidates.append(existing)

    in_memory_sessions = getattr(sm, "_active_sessions", {}) if sm is not None else {}
    if isinstance(in_memory_sessions, dict):
        for loaded in in_memory_sessions.values():
            if not loaded:
                continue
            if str(getattr(loaded, "user_id", "") or "").strip() != user_id:
                continue
            if str(getattr(loaded, "complex_id", "") or "").strip() != complex_id:
                continue
            candidates.append(loaded)

    active_fallback = None
    for candidate in candidates:
        if not candidate or not getattr(candidate, "is_active", False):
            continue
        if getattr(candidate, "paused", False):
            return candidate
        if active_fallback is None:
            active_fallback = candidate

    return active_fallback


def _premium_archive_response(exc: PremiumArchivedContentError) -> Any:
    return jsonify(exc.to_payload()), 409


def _assert_complex_start_not_archived(ctx: Any, user_id: str, complex_id: str) -> None:
    service = getattr(ctx, "workspace_limits_service", None)
    if service is None:
        return
    linked_entry_id = parse_linked_runtime_complex_id(complex_id)
    service.assert_entity_not_archived(
        user_id,
        "complex",
        linked_entry_id or complex_id,
        action="start",
        scope="linked_library" if linked_entry_id else "workspace",
    )


def _linked_complex_unavailable_response(detail: Dict[str, Any], complex_id: str) -> Any:
    library_entry = detail.get("library_entry") if isinstance(detail.get("library_entry"), dict) else {}
    access_state = str(library_entry.get("access_state") or "revoked").strip() or "revoked"
    access_reason = str(library_entry.get("access_reason") or "").strip()
    if access_state == "deleted_source":
        message = "Source complex was deleted by the author."
    elif access_state == "requires_access_code":
        message = "Access code is required to start this linked complex."
    else:
        message = access_reason or "Linked complex is no longer accessible."
    return jsonify(
        {
            "ok": False,
            "error": "complex_library_entry_not_accessible",
            "message": message,
            "complex_id": complex_id,
            "library_entry_id": library_entry.get("library_entry_id"),
            "access_state": access_state,
            "access_reason": access_reason,
            "resolution_actions": ["remove_from_library"],
        }
    ), 409


def _linked_complex_start_unavailable(ctx: Any, user_id: str, complex_id: str) -> Optional[Any]:
    linked_entry_id = parse_linked_runtime_complex_id(complex_id)
    if not linked_entry_id:
        return None
    catalog_service = getattr(ctx, "catalog_service", None)
    if catalog_service is None:
        return None
    try:
        detail = catalog_service.get_complex_library_entry(
            linked_entry_id,
            requested_by_user_id=user_id,
        )
    except ValueError as exc:
        error = str(exc)
        status = 404 if error.endswith("_not_found") else 403 if "forbidden" in error else 400
        return jsonify(
            {
                "ok": False,
                "error": error,
                "complex_id": complex_id,
                "library_entry_id": linked_entry_id,
            }
        ), status
    library_entry = detail.get("library_entry") if isinstance(detail, dict) else {}
    if str((library_entry or {}).get("access_state") or "").strip().lower() == "active":
        return None
    return _linked_complex_unavailable_response(detail, complex_id)


def _get_user_dir(user_id: str) -> Path:
    return get_ctx().data_dir / "users" / user_id


def _ui_state_path(user_id: str) -> Path:
    return _get_user_dir(user_id) / "ui_state.json"


def _default_ui_state(user_id: str) -> Dict[str, Any]:
    return {
        "version": 1,
        "user_id": user_id,
        "updated_at": datetime.now().isoformat(),
        "pinned": [],
        "recent": [],
        "dismissed": [],
        "settings": {},
    }


def _normalize_ui_state_payload(user_id: str, raw: Any) -> Dict[str, Any]:
    normalized = _default_ui_state(user_id)
    if isinstance(raw, dict):
        updated_at = _normalize_optional_text(raw.get("updated_at"))
        if updated_at:
            normalized["updated_at"] = updated_at
        normalized["pinned"] = [x for x in raw.get("pinned", []) if isinstance(x, str)]
        normalized["recent"] = [x for x in raw.get("recent", []) if isinstance(x, str)]
        normalized["dismissed"] = [x for x in raw.get("dismissed", []) if isinstance(x, str)]
        settings = raw.get("settings")
        if isinstance(settings, dict):
            normalized["settings"] = dict(settings)
    return normalized


def _load_hosted_user_for_ui_state(user_id: str) -> Any:
    user_service = getattr(get_ctx(), "user_service", None)
    if user_service is None:
        return None

    repository = getattr(user_service, "repository", None)
    ensure_persistence_ready = getattr(user_service, "ensure_persistence_ready", None)
    if repository is None or not callable(ensure_persistence_ready):
        getter = getattr(user_service, "get_user", None)
        return getter(user_id) if callable(getter) else None

    try:
        ensure_persistence_ready()
        return repository.get_user(user_id)
    except PostgresUnavailableError as exc:
        if hasattr(user_service, "_shadow_read_fallback_blocked"):
            user_service._shadow_read_fallback_blocked = True
        raise HostedShadowReadFallbackDisabledError("quick_access.ui_state", reason=str(exc)) from exc


def _read_ui_state(user_id: str) -> Dict[str, Any]:
    if is_hosted_web_runtime():
        user = _load_hosted_user_for_ui_state(user_id)
        if user is None:
            return _default_ui_state(user_id)
        settings = user.settings if isinstance(getattr(user, "settings", None), dict) else {}
        return _normalize_ui_state_payload(user_id, settings.get(_HOSTED_UI_STATE_SETTINGS_KEY))

    user_dir = _get_user_dir(user_id)
    user_dir.mkdir(parents=True, exist_ok=True)

    path = _ui_state_path(user_id)
    if not path.exists():
        return _default_ui_state(user_id)

    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        if not isinstance(data, dict):
            raise ValueError("ui_state_must_be_object")
        if data.get("version") != 1:
            data["version"] = 1
        if data.get("user_id") != user_id:
            data["user_id"] = user_id
        if not isinstance(data.get("pinned"), list):
            data["pinned"] = []
        if not isinstance(data.get("recent"), list):
            data["recent"] = []
        if not isinstance(data.get("dismissed"), list):
            data["dismissed"] = []
        return _normalize_ui_state_payload(user_id, data)
    except Exception as exc:
        logger.exception("[HTTP] Failed to read ui_state for user %s: %s", user_id, exc)
        return _default_ui_state(user_id)


def _write_ui_state(user_id: str, data: Dict[str, Any]) -> None:
    if is_hosted_web_runtime():
        user_service = getattr(get_ctx(), "user_service", None)
        if user_service is None:
            raise RuntimeError("user_service_required")
        user = _load_hosted_user_for_ui_state(user_id)
        if user is None:
            raise RuntimeError("user_not_found")
        if not isinstance(getattr(user, "settings", None), dict):
            user.settings = {}
        user.settings[_HOSTED_UI_STATE_SETTINGS_KEY] = _normalize_ui_state_payload(user_id, data)
        if user_service.update_user(user) is not True:
            raise RuntimeError("hosted_ui_state_update_failed")
        return

    user_dir = _get_user_dir(user_id)
    user_dir.mkdir(parents=True, exist_ok=True)

    path = _ui_state_path(user_id)
    data = _normalize_ui_state_payload(user_id, data)

    dir_path = str(path.parent)
    final_path = str(path)

    temp_name = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w",
            dir=dir_path,
            delete=False,
            encoding="utf-8",
            suffix=".tmp",
        ) as tf:
            json.dump(data, tf, ensure_ascii=False, indent=2)
            temp_name = tf.name

        try:
            os.replace(temp_name, final_path)
        except OSError:
            if os.path.exists(final_path):
                os.remove(final_path)
            os.rename(temp_name, final_path)
    finally:
        if temp_name and os.path.exists(temp_name):
            try:
                os.remove(temp_name)
            except Exception:
                pass


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------


@quick_access_bp.route(
    "/api/session/<string:complex_id>/start", methods=["POST"], endpoint="start_complex_session"
)
def start_complex_session(complex_id: str) -> Any:
    ctx = get_ctx()
    session_api = ctx.session_api
    payload = request.get_json(silent=True) or {}
    user_id = _resolve_effective_user_id(payload.get("user_id"))
    start_iteration = payload.get("start_iteration", 1)
    force = payload.get("force", False)
    raw_mode = payload.get("mode")
    session_mode = "legacy" if raw_mode is None else str(raw_mode).strip().lower()
    if session_mode not in ("legacy", "stage", "review"):
        return jsonify({"ok": False, "error": "invalid_session_mode"}), 400

    raw_stage = payload.get("stage")
    requested_stage: Optional[int] = None
    if raw_stage is not None:
        try:
            requested_stage = int(raw_stage)
        except (TypeError, ValueError):
            return jsonify({"ok": False, "error": "invalid_stage"}), 400
        if requested_stage not in (1, 2, 3):
            return jsonify({"ok": False, "error": "invalid_stage"}), 400

    raw_parts_count = payload.get("parts_count")
    requested_parts_count: Optional[Any] = None
    if raw_parts_count is not None:
        if isinstance(raw_parts_count, bool):
            return jsonify({"ok": False, "error": "invalid_parts_count"}), 400
        if isinstance(raw_parts_count, str) and raw_parts_count.strip().lower() == "all":
            requested_parts_count = "all"
        else:
            try:
                parsed_parts = int(raw_parts_count)
            except (TypeError, ValueError):
                return jsonify({"ok": False, "error": "invalid_parts_count"}), 400
            if parsed_parts < 1 or parsed_parts > 100:
                return jsonify({"ok": False, "error": "invalid_parts_count"}), 400
            requested_parts_count = parsed_parts

    # MISSING-3 fix: проверяем наличие паузированной сессии для этого комплекса
    try:
        _assert_complex_start_not_archived(ctx, user_id, complex_id)
    except PremiumArchivedContentError as exc:
        return _premium_archive_response(exc)
    linked_unavailable_response = _linked_complex_start_unavailable(ctx, user_id, complex_id)
    if linked_unavailable_response is not None:
        return linked_unavailable_response

    if session_mode == "legacy" and requested_stage is None:
        existing = _find_paused_session(session_api, complex_id, user_id)
    else:
        existing = _find_paused_session_for_mode(
            session_api, complex_id, user_id, session_mode
        )
    if existing and not force:
        if not getattr(existing, "paused", False):
            normalizer = getattr(session_api, "mark_interrupted_session_as_paused", None)
            if callable(normalizer):
                try:
                    existing = normalizer(
                        existing,
                        allow_in_memory=True,
                        source="reentry_auto_pause",
                    ) or existing
                except TypeError:
                    try:
                        existing = normalizer(existing) or existing
                    except Exception:
                        logger.debug(
                            "[HTTP] Failed to auto-pause active session %s on reentry",
                            getattr(existing, "id", None),
                            exc_info=True,
                        )
                except Exception:
                    logger.debug(
                        "[HTTP] Failed to auto-pause active session %s on reentry",
                        getattr(existing, "id", None),
                        exc_info=True,
                    )
        conflict_payload: Dict[str, Any] = {
            "ok": False,
            "error": "paused_session_exists",
            "session_id": existing.id,
            "paused_at": _json_safe(getattr(existing, "paused_at", None)),
        }
        get_resume_target = getattr(session_api, "get_resume_target", None)
        if callable(get_resume_target):
            try:
                conflict_payload["resume_target"] = _json_safe(get_resume_target(existing))
            except Exception:
                logger.debug(
                    "[HTTP] Failed to serialize resume_target on start conflict for %s",
                    getattr(existing, "id", None),
                    exc_info=True,
                )
        return jsonify(conflict_payload), 409

    if existing and force:
        sm = getattr(session_api, "_session_manager", None)
        cancelled = False
        if sm is not None and hasattr(sm, "cancel_session"):
            try:
                cancelled = bool(sm.cancel_session(existing.id, user_id=user_id))
            except Exception:
                logger.warning(
                    "[HTTP] Failed to cancel paused session %s before restart of complex %s",
                    getattr(existing, "id", None),
                    complex_id,
                    exc_info=True,
                )
        if not cancelled:
            return jsonify({"ok": False, "error": "failed_to_clear_paused_session"}), 409

    calendar_service = get_extra("calendar_service") if session_mode in ("stage", "review") else None
    progress_snapshot = (
        calendar_service.get_complex_progress(complex_id)
        if calendar_service is not None and hasattr(calendar_service, "get_complex_progress")
        else None
    )

    try:
        if session_mode == "legacy" and requested_stage is None and requested_parts_count is None:
            data = session_api.start_session(
                complex_id=complex_id, user_id=user_id, start_iteration=start_iteration
            )
        else:
            data = session_api.start_session(
                complex_id=complex_id,
                user_id=user_id,
                start_iteration=start_iteration,
                mode=session_mode,
                stage=requested_stage,
                progress_snapshot=progress_snapshot,
                parts_count=requested_parts_count,
            )
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        raise

    if (
        data.get("ok")
        and session_mode == "stage"
        and calendar_service is not None
        and hasattr(calendar_service, "ensure_active_stage_plan")
        and hasattr(session_api, "get_session")
    ):
        try:
            created = session_api.get_session(data["session_id"], user_id=user_id)
            if created is not None:
                calendar_service.ensure_active_stage_plan(
                    complex_id,
                    {
                        "stage": getattr(created, "target_stage", 1),
                        "ordered_item_keys": list(getattr(created, "stage_ordered_item_keys", None) or []),
                        "sprint_total_estimate": getattr(created, "sprint_total", 1),
                    },
                )
        except Exception as plan_exc:
            logger.warning("[HTTP] Failed to initialize active_stage_plan: %s", plan_exc)

    status = 200 if data.get("ok") else 400
    return jsonify(data), status


def _parse_parts_plan_preferences_from_request(
    raw_mode: Any,
    raw_target_minutes: Any,
    raw_target_parts: Any,
    raw_chunk_counts: Any,
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Разобрать и провалидировать параметры режима разбиения на части."""
    if raw_mode is None and raw_target_minutes is None and raw_target_parts is None and raw_chunk_counts is None:
        return None, None
    mode = str(raw_mode or "auto").strip().lower()
    if mode not in ("auto", "minutes", "parts", "custom"):
        return None, "invalid_parts_plan_mode"
    if mode == "auto":
        return {"mode": "auto"}, None
    if mode == "minutes":
        if isinstance(raw_target_minutes, bool):
            return None, "invalid_target_minutes"
        try:
            mins = int(round(float(raw_target_minutes)))
        except (TypeError, ValueError):
            return None, "invalid_target_minutes"
        if mins < 5 or mins > 120:
            return None, "invalid_target_minutes"
        return {"mode": "minutes", "target_minutes": mins}, None
    if mode == "parts":
        if isinstance(raw_target_parts, bool):
            return None, "invalid_target_parts"
        if isinstance(raw_target_parts, str) and raw_target_parts.strip().lower() == "all":
            return {"mode": "parts", "target_parts": 1}, None
        try:
            cnt = int(raw_target_parts)
        except (TypeError, ValueError):
            return None, "invalid_target_parts"
        if cnt < 1 or cnt > 100:
            return None, "invalid_target_parts"
        return {"mode": "parts", "target_parts": cnt}, None
    # mode == "custom"
    if isinstance(raw_chunk_counts, str):
        parts_str = [p.strip() for p in raw_chunk_counts.split(",") if p.strip()]
        raw_list: Any = parts_str
    else:
        raw_list = raw_chunk_counts
    if not isinstance(raw_list, list) or not raw_list:
        return None, "invalid_chunk_counts"
    parsed_counts: List[int] = []
    for item in raw_list:
        if isinstance(item, bool):
            return None, "invalid_chunk_counts"
        try:
            val = int(item)
        except (TypeError, ValueError):
            return None, "invalid_chunk_counts"
        if val < 1:
            return None, "invalid_chunk_counts"
        parsed_counts.append(val)
    return {"mode": "custom", "chunk_counts": parsed_counts}, None


@quick_access_bp.route(
    "/api/complexes/<string:complex_id>/parts-plan",
    methods=["GET", "POST"],
    endpoint="complex_parts_plan",
)
def complex_parts_plan(complex_id: str) -> Any:
    ctx = get_ctx()
    session_api = ctx.session_api
    payload = request.get_json(silent=True) or {} if request.method == "POST" else {}
    user_id = _resolve_effective_user_id(
        payload.get("user_id") if request.method == "POST" else request.args.get("user_id")
    )

    if request.method == "POST" and user_id == "guest":
        return jsonify({"ok": False, "error": "guest_cannot_save_parts_plan"}), 403

    try:
        _assert_complex_start_not_archived(ctx, user_id, complex_id)
    except PremiumArchivedContentError as exc:
        return _premium_archive_response(exc)
    linked_unavailable_response = _linked_complex_start_unavailable(ctx, user_id, complex_id)
    if linked_unavailable_response is not None:
        return linked_unavailable_response

    raw_stage = payload.get("stage") if request.method == "POST" else request.args.get("stage")
    requested_stage: Optional[int] = None
    if raw_stage is not None and str(raw_stage).strip() != "":
        try:
            requested_stage = int(raw_stage)
        except (TypeError, ValueError):
            return jsonify({"ok": False, "error": "invalid_stage"}), 400
        if requested_stage not in (1, 2, 3):
            return jsonify({"ok": False, "error": "invalid_stage"}), 400

    if request.method == "POST":
        override_prefs, prefs_err = _parse_parts_plan_preferences_from_request(
            payload.get("mode", "auto"),
            payload.get("target_minutes"),
            payload.get("target_parts"),
            payload.get("chunk_counts"),
        )
    else:
        override_prefs, prefs_err = _parse_parts_plan_preferences_from_request(
            request.args.get("mode"),
            request.args.get("target_minutes"),
            request.args.get("target_parts"),
            request.args.get("chunk_counts"),
        )
    if prefs_err is not None:
        return jsonify({"ok": False, "error": prefs_err}), 400

    calendar_service = get_extra("calendar_service")
    progress_snapshot = (
        calendar_service.get_complex_progress(complex_id)
        if calendar_service is not None and hasattr(calendar_service, "get_complex_progress")
        else None
    )

    try:
        result = session_api.get_stage_parts_plan(
            complex_id=complex_id,
            user_id=user_id,
            stage=requested_stage,
            progress_snapshot=progress_snapshot,
            override_preferences=override_prefs,
        )
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.exception("[HTTP] Failed to build parts plan for complex %s: %s", complex_id, exc)
        return jsonify({"ok": False, "error": "parts_plan_failed"}), 500

    if not result.get("ok"):
        err_code = result.get("error") or "parts_plan_failed"
        status_code = 404 if err_code == "complex_not_found" else 400
        return jsonify(result), status_code

    plan = result.get("plan") or {}
    if request.method == "POST":
        if (
            override_prefs
            and override_prefs.get("mode") == "custom"
            and plan.get("custom_fallback")
        ):
            return jsonify({"ok": False, "error": "invalid_chunk_counts_sum"}), 400
        if calendar_service is not None and hasattr(calendar_service, "save_sprint_preferences"):
            try:
                calendar_service.save_sprint_preferences(
                    complex_id,
                    plan.get("preferences") or {"mode": "auto"},
                    stage=plan.get("stage"),
                    sprint_total_estimate=plan.get("sprint_total"),
                )
            except Exception as exc:
                degraded_response = _maybe_hosted_shadow_write_error_response(exc)
                if degraded_response is not None:
                    return degraded_response
                logger.exception("[HTTP] Failed to save parts plan for complex %s: %s", complex_id, exc)
                return jsonify({"ok": False, "error": "parts_plan_save_failed"}), 500
        plan["saved_preferences"] = dict(plan.get("preferences") or {"mode": "auto"})
        return jsonify({"ok": True, "saved": True, "plan": plan}), 200

    return jsonify({"ok": True, "plan": plan}), 200


@quick_access_bp.route("/api/ui/quick-access", methods=["GET"])
def get_quick_access() -> Any:
    ctx = get_ctx()
    session_api = ctx.session_api
    user_id = _resolve_effective_user_id(request.args.get("user_id"))
    try:
        state = _read_ui_state(user_id)
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.exception("[HTTP] Failed to load quick-access state for user %s: %s", user_id, exc)
        return jsonify({"ok": False, "error": "quick_access_state_load_failed"}), 500

    pinned = [x for x in state.get("pinned", []) if isinstance(x, str)]
    recent = [x for x in state.get("recent", []) if isinstance(x, str)]
    dismissed = {x for x in state.get("dismissed", []) if isinstance(x, str)}

    paused_sessions_by_complex: Dict[str, Dict[str, Any]] = {}
    try:
        sm = getattr(session_api, "_session_manager", None)
        repo = sm.session_repository if sm is not None else None
        if repo is not None:
            sessions_meta = repo.list_active_sessions(user_id)
            for meta in sessions_meta:
                session_id = meta.get("session_id")
                if not session_id:
                    continue

                loaded = repo.load_session_by_session_id(user_id=user_id, session_id=session_id)
                loaded = _normalize_recoverable_session(session_api, loaded)
                if not loaded:
                    continue
                if not getattr(loaded, "is_active", True):
                    continue
                if not getattr(loaded, "paused", False):
                    continue

                cid = getattr(loaded, "complex_id", None)
                if not cid:
                    continue

                paused_at = getattr(loaded, "paused_at", None)
                start_time = getattr(loaded, "start_time", None)
                end_time = getattr(loaded, "end_time", None)
                ts_candidates = [
                    dt.timestamp()
                    for dt in (paused_at, end_time, start_time)
                    if hasattr(dt, "timestamp")
                ]
                sort_ts = max(ts_candidates) if ts_candidates else 0.0

                payload = {
                    "session_id": loaded.id,
                    "complex_id": cid,
                    "paused": True,
                    "paused_at": _json_safe(paused_at),
                    "last_resume_source": getattr(loaded, "last_resume_source", None),
                    "last_resumed_at": _json_safe(getattr(loaded, "last_resumed_at", None)),
                    "start_time": _json_safe(start_time),
                    "iteration": getattr(loaded, "iteration", None),
                    "current_task_index": getattr(loaded, "current_task_index", None),
                    "display_task_index": _resolve_display_task_index(session_api, loaded),
                    "total_tasks": len(getattr(loaded, "queue", []) or []),
                    "_sort_ts": sort_ts,
                }
                try:
                    if hasattr(session_api, "get_resume_target"):
                        payload["resume_target"] = _json_safe(session_api.get_resume_target(loaded))
                except Exception:
                    logger.debug("[HTTP] Failed to attach resume_target to paused quick-access session", exc_info=True)

                prev = paused_sessions_by_complex.get(cid)
                if prev is None or payload["_sort_ts"] >= prev.get("_sort_ts", 0):
                    paused_sessions_by_complex[cid] = payload
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.warning("[HTTP] Failed to load paused sessions for quick-access: %s", exc, exc_info=True)

    seen = set()
    ordered_ids = []
    paused_ids = sorted(
        paused_sessions_by_complex.keys(),
        key=lambda cid: paused_sessions_by_complex.get(cid, {}).get("_sort_ts", 0),
        reverse=True,
    )
    visible_paused_ids = [cid for cid in paused_ids if cid not in dismissed]
    for cid in visible_paused_ids + pinned + recent:
        if cid in seen:
            continue
        seen.add(cid)
        ordered_ids.append(cid)

    # Fetch stats and health (safe fallback if services missing)
    complex_stats_map = {}
    try:
        stats_dict = ctx.statistics_service.get_complex_statistics(user_id)
        if isinstance(stats_dict, dict):
            complex_stats_map = stats_dict
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.warning("[HTTP] Failed to load quick-access statistics: %s", exc, exc_info=True)

    calendar_service = get_extra("calendar_service")
    health_map = {}
    try:
        if calendar_service:
            if hasattr(calendar_service, "_get_all_progress"):
                all_p = calendar_service._get_all_progress(user_id)
            else:
                all_p = calendar_service.get_all_progress()
            for item in all_p:
                health_score = getattr(item, "health_score", 1.0)
                health_pct = getattr(item, "health_percent", None)
                if health_pct is None:
                    health_pct = int(health_score * 100) if health_score is not None else 100
                last_dt = getattr(item, "last_reviewed_at", None) or getattr(item, "last_practice_date", None)
                if last_dt is not None and hasattr(last_dt, "date"):
                    days_since = (date.today() - last_dt.date()).days
                elif last_dt is not None:
                    days_since = (date.today() - last_dt).days
                else:
                    days_since = None
                is_crit = getattr(item, "is_critical", None)
                if is_crit is None and hasattr(item, "get_mastery_category"):
                    try:
                        from services.calendar.models import MasteryCategory
                        is_crit = item.get_mastery_category() == MasteryCategory.CRITICAL
                    except Exception:
                        is_crit = False
                elif is_crit is None:
                    is_crit = False
                health_map[item.complex_id] = {
                    "health_percent": health_pct,
                    "status": (
                        item.status.value if hasattr(item.status, "value") else str(item.status)
                    ),
                    "is_critical": bool(is_crit),
                    "days_since_last": days_since,
                }
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.warning("[HTTP] Failed to load quick-access health map: %s", exc, exc_info=True)

    items = []
    for cid in ordered_ids:
        if cid == "task_preview":
            continue
        cobj = _get_complex_by_id(cid)
        if not cobj:
            continue

        # Merge stats
        c_stats = complex_stats_map.get(cid, {})
        c_aggregated = c_stats.get("aggregated", {}) if isinstance(c_stats, dict) else {}
        c_health = health_map.get(cid, {})

        paused_info = paused_sessions_by_complex.get(cid)
        if paused_info:
            paused_info = {k: v for k, v in paused_info.items() if k != "_sort_ts"}

        items.append(
            {
                "complex": cobj,
                "is_pinned": cid in pinned,
                "is_recent": cid in recent,
                "stats": {
                    "progress": c_aggregated.get("success_rate", 0),
                    "solved": c_aggregated.get("wins", 0),
                    "total": c_aggregated.get("attempts", 0),
                },
                "health": c_health,
                "paused_session": paused_info,
            }
        )

    return jsonify(
        {
            "ok": True,
            "items": items,
            "pinned": pinned,
            "recent": recent,
            "paused_complex_ids": visible_paused_ids,
        }
    )


@quick_access_bp.route("/api/ui/quick-access/pin", methods=["POST"])
def pin_quick_access() -> Any:
    payload = request.get_json(silent=True) or {}
    user_id = _resolve_effective_user_id(payload.get("user_id"))
    complex_id = _normalize_complex_id(payload.get("complex_id"))
    if not complex_id:
        return jsonify({"ok": False, "error": "complex_id_required"}), 400

    try:
        state = _read_ui_state(user_id)
        pinned = [x for x in state.get("pinned", []) if isinstance(x, str)]
        if complex_id not in pinned:
            pinned.insert(0, complex_id)
        state["pinned"] = pinned[:12]
        state["dismissed"] = [
            x for x in state.get("dismissed", []) if isinstance(x, str) and x != complex_id
        ]
        _write_ui_state(user_id, state)
        return jsonify({"ok": True})
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.exception("[HTTP] Failed to pin quick-access item %s for user %s: %s", complex_id, user_id, exc)
        return jsonify({"ok": False, "error": "quick_access_pin_failed"}), 500


@quick_access_bp.route("/api/ui/quick-access/unpin", methods=["POST"])
def unpin_quick_access() -> Any:
    payload = request.get_json(silent=True) or {}
    user_id = _resolve_effective_user_id(payload.get("user_id"))
    complex_id = _normalize_complex_id(payload.get("complex_id"))
    if not complex_id:
        return jsonify({"ok": False, "error": "complex_id_required"}), 400

    try:
        state = _read_ui_state(user_id)
        pinned = [x for x in state.get("pinned", []) if isinstance(x, str) and x != complex_id]
        state["pinned"] = pinned
        _write_ui_state(user_id, state)
        return jsonify({"ok": True})
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.exception("[HTTP] Failed to unpin quick-access item %s for user %s: %s", complex_id, user_id, exc)
        return jsonify({"ok": False, "error": "quick_access_unpin_failed"}), 500


@quick_access_bp.route("/api/ui/quick-access/remove", methods=["POST"])
def remove_from_quick_access() -> Any:
    """Remove a complex from both pinned and recent lists."""
    payload = request.get_json(silent=True) or {}
    user_id = _resolve_effective_user_id(payload.get("user_id"))
    complex_id = _normalize_complex_id(payload.get("complex_id"))
    if not complex_id:
        return jsonify({"ok": False, "error": "complex_id_required"}), 400

    try:
        state = _read_ui_state(user_id)
        state["pinned"] = [x for x in state.get("pinned", []) if isinstance(x, str) and x != complex_id]
        state["recent"] = [x for x in state.get("recent", []) if isinstance(x, str) and x != complex_id]
        dismissed = [x for x in state.get("dismissed", []) if isinstance(x, str) and x != complex_id]
        dismissed.insert(0, complex_id)
        state["dismissed"] = dismissed[:50]
        _write_ui_state(user_id, state)
        return jsonify({"ok": True})
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.exception("[HTTP] Failed to remove quick-access item %s for user %s: %s", complex_id, user_id, exc)
        return jsonify({"ok": False, "error": "quick_access_remove_failed"}), 500


@quick_access_bp.route("/api/ui/quick-access/recent", methods=["POST"])
def mark_recent_complex() -> Any:
    payload = request.get_json(silent=True) or {}
    user_id = _resolve_effective_user_id(payload.get("user_id"))
    complex_id = _normalize_complex_id(payload.get("complex_id"))
    if not complex_id:
        return jsonify({"ok": False, "error": "complex_id_required"}), 400
    if complex_id == "task_preview":
        return jsonify({"ok": True, "skipped": True})

    try:
        state = _read_ui_state(user_id)
        recent = [x for x in state.get("recent", []) if isinstance(x, str) and x != complex_id]
        recent.insert(0, complex_id)
        state["recent"] = recent[:12]
        state["dismissed"] = [
            x for x in state.get("dismissed", []) if isinstance(x, str) and x != complex_id
        ]
        _write_ui_state(user_id, state)
        return jsonify({"ok": True})
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.exception("[HTTP] Failed to mark quick-access recent item %s for user %s: %s", complex_id, user_id, exc)
        return jsonify({"ok": False, "error": "quick_access_recent_failed"}), 500


@quick_access_bp.route("/api/ui/settings", methods=["GET"])
def get_ui_settings() -> Any:
    user_id = _resolve_effective_user_id(request.args.get("user_id"))
    try:
        state = _read_ui_state(user_id)
        return jsonify({"ok": True, "settings": state.get("settings", {})})
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.exception("[HTTP] Failed to load UI settings for user %s: %s", user_id, exc)
        return jsonify({"ok": False, "error": "ui_settings_load_failed"}), 500


@quick_access_bp.route("/api/ui/settings", methods=["POST"])
def update_ui_settings() -> Any:
    payload = request.get_json(silent=True) or {}
    user_id = _resolve_effective_user_id(payload.get("user_id"))

    try:
        state = _read_ui_state(user_id)
        current_settings = state.get("settings", {})
        if not isinstance(current_settings, dict):
            current_settings = {}

        updates = payload.get("settings", {})
        if isinstance(updates, dict):
            current_settings.update(updates)

        state["settings"] = current_settings
        _write_ui_state(user_id, state)
        return jsonify({"ok": True, "settings": current_settings})
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.exception("[HTTP] Failed to update UI settings for user %s: %s", user_id, exc)
        return jsonify({"ok": False, "error": "ui_settings_update_failed"}), 500


@quick_access_bp.route("/api/complexes", methods=["GET"])
def list_complexes() -> Any:
    """Return the list of complexes available for the current user."""
    try:
        ctx = get_ctx()
        complexes = ctx.complex_service.get_all_complexes()
        if is_hosted_web_runtime():
            complexes = _adopt_ownerless_complexes_for_current_user(
                complexes,
                current_user_id=ctx.user_id,
            )
        items = [
            _serialize_complex_payload(c, current_user_id=ctx.user_id)
            for c in complexes
            if getattr(c, "id", None) != "task_preview" and not getattr(c, "is_preview", False)
        ]
        if is_hosted_web_runtime():
            items = [
                item
                for item in items
                if _is_visible_library_complex_for_current_user(item)
            ]
        return jsonify({"ok": True, "items": items})
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.exception("[HTTP] Failed to list complexes: %s", exc)
        return jsonify({"ok": False, "error": "complexes_load_failed"}), 500


@quick_access_bp.route("/api/complexes/<string:complex_id>", methods=["GET"])
def get_complex(complex_id: str) -> Any:
    try:
        if is_hosted_web_runtime():
            _adopt_ownerless_complexes_for_current_user(
                get_ctx().complex_service.get_all_complexes(),
                current_user_id=get_ctx().user_id,
            )
        obj = _get_complex_by_id(complex_id)
        if not obj:
            return jsonify({"ok": False, "error": "complex_not_found"}), 404
        if is_hosted_web_runtime() and not _is_visible_library_complex_for_current_user(obj):
            return jsonify({"ok": False, "error": "complex_not_found"}), 404
        return jsonify({"ok": True, "item": obj})
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.exception("[HTTP] Failed to get complex %s: %s", complex_id, exc)
        return jsonify({"ok": False, "error": "complex_load_failed"}), 500


@quick_access_bp.route("/api/complexes/<string:complex_id>/tasks/<int:task_index>/preview", methods=["GET"])
def preview_complex_task(complex_id: str, task_index: int) -> Any:
    """Read-only предпросмотр конкретного задания комплекса на выбранном уровне сложности.

    Не создаёт ComplexSession и не изменяет статистику/память пользователя.
    """
    raw_diff = request.args.get("difficulty")
    requested_diff = 1
    if raw_diff is not None and str(raw_diff).strip() != "":
        try:
            requested_diff = int(str(raw_diff).strip())
        except (TypeError, ValueError):
            return jsonify({"ok": False, "error": "invalid_difficulty"}), 400
        if requested_diff not in (1, 2, 3):
            return jsonify({"ok": False, "error": "invalid_difficulty"}), 400

    try:
        ctx = get_ctx()
        obj = None
        snapshot_tasks: Optional[Dict[str, Any]] = None
        linked_entry_id = parse_linked_runtime_complex_id(complex_id)
        if linked_entry_id:
            catalog_service = getattr(ctx, "catalog_service", None)
            if catalog_service is not None:
                try:
                    detail = catalog_service.get_complex_library_entry(
                        linked_entry_id,
                        requested_by_user_id=ctx.user_id,
                    )
                except ValueError:
                    detail = None
                if isinstance(detail, dict):
                    snapshot = detail.get("snapshot") if isinstance(detail.get("snapshot"), dict) else {}
                    snap_complex = snapshot.get("complex") if isinstance(snapshot.get("complex"), dict) else None
                    if snap_complex:
                        obj = snap_complex
                        raw_snap_tasks = snapshot.get("tasks")
                        if isinstance(raw_snap_tasks, dict):
                            snapshot_tasks = raw_snap_tasks

        if obj is None:
            if is_hosted_web_runtime():
                _adopt_ownerless_complexes_for_current_user(
                    ctx.complex_service.get_all_complexes(),
                    current_user_id=ctx.user_id,
                )
            obj = _get_complex_by_id(complex_id)
            if not obj:
                return jsonify({"ok": False, "error": "complex_not_found"}), 404
            if is_hosted_web_runtime() and not _is_visible_library_complex_for_current_user(obj):
                return jsonify({"ok": False, "error": "complex_not_found"}), 404

        tasks = list(obj.get("tasks") or []) if isinstance(obj, dict) else list(getattr(obj, "tasks", None) or [])
        if task_index < 0 or task_index >= len(tasks):
            return jsonify({"ok": False, "error": "task_not_found"}), 404

        raw_entry = tasks[task_index]
        task_ref = ""
        category = ""
        topic_id = ""
        task_id = ""
        if isinstance(raw_entry, str):
            task_ref = raw_entry.strip().replace("\\", "/")
        elif isinstance(raw_entry, dict):
            task_ref = str(raw_entry.get("task_ref") or raw_entry.get("ref") or "").strip().replace("\\", "/")
            if not task_ref:
                category = str(raw_entry.get("module_id") or raw_entry.get("category") or "").strip()
                topic_id = str(raw_entry.get("topic_id") or "").strip()
                task_id = str(raw_entry.get("id") or raw_entry.get("task_id") or "").strip()
                if category and topic_id and task_id:
                    task_ref = f"{category}/{topic_id}/{task_id}"
                elif category and task_id:
                    task_ref = f"{category}/{task_id}"

        ref_parts = [p for p in task_ref.split("/") if p]
        if len(ref_parts) >= 3:
            category, topic_id, task_id = ref_parts[0], ref_parts[1], ref_parts[-1]
        elif len(ref_parts) == 2:
            category, task_id = ref_parts[0], ref_parts[1]

        if not category or not task_id:
            return jsonify({"ok": False, "error": "invalid_task_ref"}), 404

        raw_task: Optional[Dict[str, Any]] = None
        if isinstance(snapshot_tasks, dict):
            raw_task = snapshot_tasks.get(task_ref)
            if not isinstance(raw_task, dict) and topic_id:
                raw_task = snapshot_tasks.get(f"{category}/{topic_id}/{task_id}")
        if not isinstance(raw_task, dict):
            if topic_id:
                try:
                    raw_task = ctx.storage_service.load_task(category, topic_id, task_id)
                except TypeError:
                    raw_task = ctx.storage_service.load_task(category, f"{topic_id}/{task_id}")
            else:
                raw_task = ctx.storage_service.load_task(category, task_id)
        if not isinstance(raw_task, dict):
            return jsonify({"ok": False, "error": "task_not_found"}), 404

        import copy
        from services.difficulty_manager import DifficultyManager

        # Unwrap storage envelope {"task_data": {...}, "answer_key": {...}, "metadata": {...}}
        # while staying backward-compatible with flat task dicts in unit tests.
        if isinstance(raw_task.get("task_data"), dict):
            inner_task_data = copy.deepcopy(raw_task["task_data"])
        else:
            inner_task_data = copy.deepcopy(raw_task)
        answer_key = copy.deepcopy(raw_task.get("answer_key")) if isinstance(raw_task.get("answer_key"), dict) else {}
        raw_meta = copy.deepcopy(raw_task.get("metadata")) if isinstance(raw_task.get("metadata"), dict) else {}
        inner_meta = inner_task_data.get("meta") if isinstance(inner_task_data.get("meta"), dict) else {}
        inner_content = inner_task_data.get("content") if isinstance(inner_task_data.get("content"), dict) else {}

        dm = getattr(ctx, "difficulty_manager", None) or DifficultyManager()
        task_type = str(
            inner_task_data.get("type")
            or inner_task_data.get("task_type")
            or inner_meta.get("task_type")
            or inner_meta.get("type")
            or raw_meta.get("task_type")
            or raw_meta.get("type")
            or inner_content.get("type")
            or ""
        ).strip().lower()
        task_subtype = str(
            inner_task_data.get("subtype")
            or inner_content.get("subtype")
            or inner_meta.get("subtype")
            or raw_meta.get("subtype")
            or ""
        ).strip().lower()
        content_mode = str(
            inner_content.get("mode")
            or inner_task_data.get("mode")
            or ""
        ).strip().lower()
        is_error_detection = (
            task_type == "error_detection"
            or task_subtype in ("error_detection", "text_errors", "text_choice")
            or content_mode in ("text_errors", "text_choice")
            or isinstance(inner_content.get("error_spans"), list)
            or isinstance(inner_content.get("errorSpans"), list)
            or isinstance(answer_key.get("error_spans"), list)
        )
        if is_error_detection and not task_subtype:
            task_subtype = "error_detection"

        if is_error_detection:
            available_levels = [1]
        else:
            available_levels = dm.get_available_levels(
                task_type,
                task_ref,
                task_data=inner_task_data,
                subtype=task_subtype or None,
            ) or [1]
            available_levels = sorted({int(lvl) for lvl in available_levels if int(lvl) in (1, 2, 3)}) or [1]
        effective_level = requested_diff if requested_diff in available_levels else available_levels[
            min(len(available_levels) - 1, max(0, requested_diff - 1))
        ]
        enhanced = dm.enhance_task_for_level(inner_task_data, effective_level, task_ref=task_ref)

        return jsonify(
            {
                "ok": True,
                "complex_id": complex_id,
                "task_index": task_index,
                "task_total": len(tasks),
                "task_ref": task_ref,
                "task_type": task_type,
                "task_subtype": task_subtype,
                "difficulty": effective_level,
                "available_levels": available_levels,
                "task_data": _json_safe(enhanced),
                "answer_key": _json_safe(answer_key),
                "metadata": _json_safe(raw_meta),
            }
        )
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.exception(
            "[HTTP] Failed to preview task %s of complex %s: %s",
            task_index,
            complex_id,
            exc,
        )
        return jsonify({"ok": False, "error": "task_preview_failed"}), 500


def _collect_existing_task_refs(storage_service: Any) -> Optional[set]:
    """Fast single-pass collection of existing (module_id, topic_id, task_id) refs without loading JSON bodies."""
    refs: set = set()
    content_repo = getattr(storage_service, "content_repository", None)
    if content_repo is not None and hasattr(content_repo, "list_task_refs"):
        try:
            for item in content_repo.list_task_refs() or []:
                if isinstance(item, (tuple, list)) and len(item) >= 3:
                    refs.add(f"{str(item[0]).strip()}/{str(item[1]).strip()}/{str(item[2]).strip()}")
                elif isinstance(item, str) and item.strip():
                    refs.add(item.strip().replace("\\", "/"))
            return refs
        except Exception:
            pass
    if hasattr(storage_service, "load_modules"):
        try:
            modules = storage_service.load_modules() or []
            for mod in modules:
                if not isinstance(mod, dict):
                    continue
                mod_id = str(mod.get("id") or "").strip()
                for topic in (mod.get("topics") or []):
                    if not isinstance(topic, dict):
                        continue
                    topic_id = str(topic.get("id") or "").strip()
                    for task in (topic.get("tasks") or []):
                        if not isinstance(task, dict):
                            continue
                        task_id = str(task.get("id") or "").strip()
                        if mod_id and topic_id and task_id:
                            refs.add(f"{mod_id}/{topic_id}/{task_id}")
            return refs
        except Exception:
            pass
    return None


def _extract_complex_task_ref(raw_entry: Any) -> str:
    if isinstance(raw_entry, str):
        return raw_entry.strip().replace("\\", "/")
    if isinstance(raw_entry, dict):
        ref = str(raw_entry.get("task_ref") or raw_entry.get("ref") or "").strip().replace("\\", "/")
        if ref:
            return ref
        cat = str(raw_entry.get("module_id") or raw_entry.get("category") or "").strip()
        top = str(raw_entry.get("topic_id") or "").strip()
        tid = str(raw_entry.get("id") or raw_entry.get("task_id") or "").strip()
        if cat and top and tid:
            return f"{cat}/{top}/{tid}"
        if cat and tid:
            return f"{cat}/{tid}"
    return ""


def _find_broken_tasks_in_complex(obj: Any, existing_refs: Optional[set], storage_service: Any) -> List[Dict[str, Any]]:
    tasks = list(obj.get("tasks") or []) if isinstance(obj, dict) else list(getattr(obj, "tasks", None) or [])
    broken: List[Dict[str, Any]] = []
    for idx, entry in enumerate(tasks):
        ref = _extract_complex_task_ref(entry)
        parts = [p for p in ref.split("/") if p]
        if len(parts) < 2:
            broken.append({"task_index": idx, "task_ref": ref, "reason": "invalid_ref"})
            continue
        if len(parts) >= 3:
            canonical = f"{parts[0]}/{parts[1]}/{parts[-1]}"
            if existing_refs is not None:
                if canonical not in existing_refs:
                    broken.append({"task_index": idx, "task_ref": canonical, "reason": "missing_task"})
            else:
                loaded = None
                try:
                    loaded = storage_service.load_task(parts[0], parts[1], parts[-1])
                except Exception:
                    loaded = None
                if not isinstance(loaded, dict):
                    broken.append({"task_index": idx, "task_ref": canonical, "reason": "missing_task"})
        else:
            loaded = None
            try:
                loaded = storage_service.load_task(parts[0], parts[1])
            except Exception:
                loaded = None
            if not isinstance(loaded, dict):
                broken.append({"task_index": idx, "task_ref": ref, "reason": "missing_task"})
    return broken


def _is_owned_author_complex(obj: Any, current_user_id: str) -> bool:
    if not is_hosted_web_runtime():
        return True
    if not isinstance(obj, dict):
        return False
    scope = str(obj.get("content_scope") or "").strip().lower()
    if scope == "linked_library":
        return False
    ownership = obj.get("ownership") if isinstance(obj.get("ownership"), dict) else {}
    if ownership.get("is_owned_by_current_user") is True:
        return True
    owner = str(obj.get("owner_user_id") or obj.get("created_by_user_id") or "").strip()
    return bool(owner and owner == str(current_user_id or "").strip())


@quick_access_bp.route("/api/author/complex-health", methods=["GET"])
def get_author_complex_health() -> Any:
    """Быстрый аудит целостности авторских комплексов: выявляет удалённые/битые задания."""
    try:
        ctx = get_ctx()
        if str(getattr(ctx, "user_id", "") or "").strip() == "guest":
            return jsonify({"ok": True, "broken_count": 0, "affected_complexes_count": 0, "items": []})

        raw_complexes = ctx.complex_service.get_all_complexes() or []
        if is_hosted_web_runtime():
            raw_complexes = _adopt_ownerless_complexes_for_current_user(
                raw_complexes,
                current_user_id=ctx.user_id,
            )
            all_complexes = [
                _serialize_complex_payload(c, current_user_id=ctx.user_id)
                for c in raw_complexes
            ]
        else:
            all_complexes = raw_complexes
        owned = [c for c in all_complexes if _is_owned_author_complex(c, ctx.user_id)]
        if not owned:
            return jsonify({"ok": True, "broken_count": 0, "affected_complexes_count": 0, "items": []})

        existing_refs = _collect_existing_task_refs(ctx.storage_service)
        items: List[Dict[str, Any]] = []
        total_broken = 0
        for comp in owned:
            broken = _find_broken_tasks_in_complex(comp, existing_refs, ctx.storage_service)
            if not broken:
                continue
            cid = str(comp.get("id") if isinstance(comp, dict) else getattr(comp, "id", "") or "")
            cname = str(comp.get("name") if isinstance(comp, dict) else getattr(comp, "name", "") or cid)
            total_broken += len(broken)
            items.append(
                {
                    "complex_id": cid,
                    "complex_name": cname,
                    "broken_count": len(broken),
                    "broken_tasks": broken,
                }
            )

        return jsonify(
            {
                "ok": True,
                "broken_count": total_broken,
                "affected_complexes_count": len(items),
                "items": items,
            }
        )
    except Exception as exc:
        logger.exception("[HTTP] Failed to compute author complex health: %s", exc)
        return jsonify({"ok": False, "error": "complex_health_failed"}), 500


@quick_access_bp.route("/api/complexes/<string:complex_id>/prune-broken-tasks", methods=["POST"])
def prune_broken_complex_tasks(complex_id: str) -> Any:
    """Удаляет несуществующие/битые ссылки на задания из авторского комплекса."""
    try:
        ctx = get_ctx()
        if str(getattr(ctx, "user_id", "") or "").strip() == "guest":
            return jsonify({"ok": False, "error": "guest_cannot_edit"}), 403

        obj = _get_complex_by_id(complex_id)
        if not obj or not _is_owned_author_complex(obj, ctx.user_id):
            return jsonify({"ok": False, "error": "complex_not_found"}), 404

        existing_refs = _collect_existing_task_refs(ctx.storage_service)
        broken = _find_broken_tasks_in_complex(obj, existing_refs, ctx.storage_service)
        if not broken:
            tasks_now = list(obj.get("tasks") or []) if isinstance(obj, dict) else list(getattr(obj, "tasks", None) or [])
            return jsonify({"ok": True, "complex_id": complex_id, "removed_count": 0, "remaining_count": len(tasks_now)})

        broken_indices = {int(b["task_index"]) for b in broken}
        broken_refs = {str(b["task_ref"]) for b in broken if b.get("task_ref")}
        raw_tasks = list(obj.get("tasks") or []) if isinstance(obj, dict) else list(getattr(obj, "tasks", None) or [])
        cleaned_tasks = [t for i, t in enumerate(raw_tasks) if i not in broken_indices]

        new_chains = None
        if isinstance(obj, dict):
            obj["tasks"] = cleaned_tasks
            if isinstance(obj.get("chains"), list):
                new_chains = []
                for ch in obj["chains"]:
                    if isinstance(ch, dict) and isinstance(ch.get("tasks"), list):
                        kept = [t for t in ch["tasks"] if str(t).strip().replace("\\", "/") not in broken_refs]
                        if len(kept) >= 2:
                            ch["tasks"] = kept
                            new_chains.append(ch)
                obj["chains"] = new_chains
        else:
            obj.tasks = cleaned_tasks
            if isinstance(getattr(obj, "chains", None), list):
                new_chains = []
                for ch in obj.chains:
                    ch_tasks = ch.get("tasks") if isinstance(ch, dict) else getattr(ch, "tasks", None)
                    if isinstance(ch_tasks, list):
                        kept = [t for t in ch_tasks if str(t).strip().replace("\\", "/") not in broken_refs]
                        if len(kept) >= 2:
                            if isinstance(ch, dict):
                                ch["tasks"] = kept
                            else:
                                ch.tasks = kept
                            new_chains.append(ch)
                obj.chains = new_chains

        if hasattr(ctx.complex_service, "update_complex"):
            updates: Dict[str, Any] = {"tasks": cleaned_tasks}
            if new_chains is not None:
                updates["chains"] = new_chains
            ctx.complex_service.update_complex(complex_id, updates)
        else:
            ctx.complex_service.save_complex(obj)
        return jsonify(
            {
                "ok": True,
                "complex_id": complex_id,
                "removed_count": len(broken_indices),
                "remaining_count": len(cleaned_tasks),
            }
        )
    except Exception as exc:
        degraded_response = _maybe_hosted_shadow_write_error_response(exc)
        if degraded_response is not None:
            return degraded_response
        logger.exception("[HTTP] Failed to prune broken tasks from complex %s: %s", complex_id, exc)
        return jsonify({"ok": False, "error": "prune_broken_failed"}), 500
