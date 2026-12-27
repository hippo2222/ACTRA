from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, Iterable, List, Optional, Tuple

from services.user_service import USER_PLAN_FREE, USER_PLAN_PREMIUM, resolve_effective_plan
from services.workspace_lineage import has_source_lineage


_ENTITY_KEY_BY_KIND = {
    "theory": "theories",
    "complex": "complexes",
    "task": "tasks",
    "deck": "decks",
}

_ENTITY_KIND_BY_KEY = {value: key for key, value in _ENTITY_KEY_BY_KIND.items()}

_ENTITY_LABELS = {
    "theory": "теорий",
    "complex": "комплексов",
    "task": "заданий",
    "deck": "колод",
}

_LIMIT_SPECS = {
    "theory": {"personal_limit": 5, "library_limit": 10},
    "complex": {"personal_limit": 5, "library_limit": 10},
    "task": {"personal_limit": 20, "library_limit": None},
    # Microcards decks mirror the complex limit shape (personal + library_total),
    # just with different numbers: 8 total, of which at most 4 may be own.
    "deck": {"personal_limit": 4, "library_limit": 8},
}

FREE_MEDIA_STORAGE_LIMIT_BYTES = 50 * 1024 * 1024      # 50 MB on Free
PREMIUM_MEDIA_STORAGE_LIMIT_BYTES = 500 * 1024 * 1024  # 500 MB on Premium
MEDIA_STORAGE_ASSET_KINDS = ("theory_image", "editor_task_image")


@dataclass
class WorkspaceLimitError(ValueError):
    entity_kind: str
    limit_kind: str
    count: int
    limit: int
    remaining: int
    plan: str
    message: str

    @property
    def scope(self) -> str:
        if self.limit_kind == "personal":
            return "workspace_non_catalog_only"
        return "workspace_and_linked_library"

    def to_payload(self) -> Dict[str, Any]:
        return {
            "ok": False,
            "error": "workspace_limit_reached",
            "message": self.message,
            "details": {
                "entity_kind": self.entity_kind,
                "limit_kind": self.limit_kind,
                "count": int(self.count),
                "limit": int(self.limit),
                "remaining": int(self.remaining),
                "plan": self.plan,
                "scope": self.scope,
            },
        }


@dataclass
class MediaStorageLimitError(WorkspaceLimitError):
    used_bytes: int = 0
    incoming_bytes: int = 0
    limit_bytes: int = FREE_MEDIA_STORAGE_LIMIT_BYTES

    def to_payload(self) -> Dict[str, Any]:
        used_mb = round(self.used_bytes / (1024 * 1024), 1)
        limit_mb = max(1, round(self.limit_bytes / (1024 * 1024)))
        return {
            "ok": False,
            "error": "media_storage_limit_reached",
            "message": self.message,
            "message_key": "the.import_err_storage_quota",
            "message_params": {
                "used_mb": used_mb,
                "limit_mb": limit_mb,
            },
            "details": {
                "entity_kind": "storage",
                "limit_kind": "media_storage_bytes",
                "used_bytes": int(self.used_bytes),
                "incoming_bytes": int(self.incoming_bytes),
                "limit_bytes": int(self.limit_bytes),
                "remaining_bytes": max(0, int(self.limit_bytes) - int(self.used_bytes)),
                "used_mb": used_mb,
                "limit_mb": limit_mb,
                "plan": self.plan,
            },
        }


@dataclass
class PremiumArchivedContentError(ValueError):
    entity_kind: str
    entity_ref: str
    action: str
    plan: str
    limit_kind: str
    archived_item: Dict[str, Any]

    def __post_init__(self) -> None:
        ValueError.__init__(self, self.message)

    @property
    def message(self) -> str:
        return (
            f"{self.entity_kind} '{self.entity_ref}' is archived because the free plan "
            "limit is exceeded. Delete excess content or renew Premium."
        )

    def to_payload(self) -> Dict[str, Any]:
        return {
            "ok": False,
            "error": "premium_archived_content",
            "message": self.message,
            "details": {
                "entity_kind": self.entity_kind,
                "entity_ref": self.entity_ref,
                "action": self.action,
                "plan": self.plan,
                "limit_kind": self.limit_kind,
                "workspace_access_state": "premium_archived",
                "archive_reason": "free_plan_limit_exceeded",
                "allowed_actions": dict(self.archived_item.get("allowed_actions") or {}),
                "archived_item": dict(self.archived_item),
            },
        }


class WorkspaceLimitsService:
    _ARCHIVED_ITEMS_LIMIT = 50

    def __init__(
        self,
        *,
        user_service: Any,
        theory_service: Any,
        complex_service: Any,
        storage_service: Any,
        catalog_service: Any,
        microcards_decks_provider: Any = None,
        asset_service: Any = None,
    ) -> None:
        self.user_service = user_service
        self.theory_service = theory_service
        self.complex_service = complex_service
        self.storage_service = storage_service
        self.catalog_service = catalog_service
        # Callable(user_id) -> list[deck dict] for the user (own + linked).
        # Injected by the route/server layer (B2); when absent, deck limits
        # simply read as empty so this service stays usable in isolation.
        self.microcards_decks_provider = microcards_decks_provider
        self.asset_service = asset_service

    def get_media_storage_limit_bytes(self, plan: str) -> int:
        if str(plan or "").strip().lower() == USER_PLAN_PREMIUM:
            return PREMIUM_MEDIA_STORAGE_LIMIT_BYTES
        return FREE_MEDIA_STORAGE_LIMIT_BYTES

    def get_media_storage_summary(self, user_id: Any, *, plan: Optional[str] = None) -> Dict[str, Any]:
        clean_user_id = self._normalize_optional_text(user_id)
        resolved_plan = plan or self._resolve_plan(clean_user_id)
        limit_bytes = self.get_media_storage_limit_bytes(resolved_plan)
        used_bytes = 0
        if clean_user_id and self.asset_service is not None:
            getter = getattr(self.asset_service, "get_user_storage_usage_bytes", None)
            if callable(getter):
                try:
                    used_bytes = max(
                        0,
                        int(getter(clean_user_id, asset_kinds=MEDIA_STORAGE_ASSET_KINDS) or 0),
                    )
                except Exception:
                    used_bytes = 0
        remaining_bytes = max(0, limit_bytes - used_bytes)
        return {
            "used_bytes": used_bytes,
            "limit_bytes": limit_bytes,
            "remaining_bytes": remaining_bytes,
            "used_mb": round(used_bytes / (1024 * 1024), 2),
            "limit_mb": max(1, round(limit_bytes / (1024 * 1024))),
            "is_limit_reached": used_bytes >= limit_bytes,
        }

    def assert_can_store_media_bytes(
        self,
        user_id: Any,
        incoming_bytes: int,
        *,
        content_sha256: Optional[str] = None,
        visibility_scope: str = "private_workspace",
    ) -> Dict[str, Any]:
        """Enforce per-plan deduplicated media byte quota before storing a new asset."""
        clean_user_id = self._normalize_optional_text(user_id)
        needed = max(0, int(incoming_bytes or 0))
        plan = self._resolve_plan(clean_user_id)
        summary = self.get_media_storage_summary(clean_user_id, plan=plan)
        if not clean_user_id or needed <= 0 or self.asset_service is None:
            return summary

        # Re-uploading content already owned by this user consumes 0 additional bytes
        if content_sha256:
            has_sha = getattr(self.asset_service, "owner_has_content_sha256", None)
            if callable(has_sha):
                try:
                    if has_sha(clean_user_id, content_sha256, visibility_scope=visibility_scope):
                        return summary
                except Exception:
                    pass

        used_bytes = int(summary["used_bytes"])
        limit_bytes = int(summary["limit_bytes"])
        if used_bytes + needed > limit_bytes:
            used_mb = round(used_bytes / (1024 * 1024), 1)
            limit_mb = max(1, round(limit_bytes / (1024 * 1024)))
            raise MediaStorageLimitError(
                entity_kind="storage",
                limit_kind="media_storage_bytes",
                count=used_bytes,
                limit=limit_bytes,
                remaining=max(0, limit_bytes - used_bytes),
                plan=plan,
                message=(
                    f"Media storage limit reached ({used_mb} / {limit_mb} MB on {plan} plan). "
                    "Remove unused materials or upgrade to Premium."
                ),
                used_bytes=used_bytes,
                incoming_bytes=needed,
                limit_bytes=limit_bytes,
            )
        return summary

    def get_summary(self, user_id: Any) -> Dict[str, Any]:
        clean_user_id = self._normalize_optional_text(user_id)
        plan = self._resolve_plan(clean_user_id)
        summary = {
            "ok": True,
            "plan": plan,
            "scope": {
                "personal": "workspace_non_catalog_only",
                "library_total": "workspace_and_linked_library",
            },
        }
        for entity_kind, entity_key in _ENTITY_KEY_BY_KIND.items():
            summary[entity_key] = self._build_entity_summary(clean_user_id, entity_kind, plan)
        summary["storage"] = self.get_media_storage_summary(clean_user_id, plan=plan)
        return summary

    def assert_can_create_workspace_entity(self, user_id: Any, entity_kind: str) -> Dict[str, Any]:
        clean_entity_kind = self._normalize_entity_kind(entity_kind)
        requests = [{"entity_kind": clean_entity_kind, "limit_kind": "personal", "slots": 1}]
        if clean_entity_kind in {"theory", "complex", "deck"}:
            requests.append({"entity_kind": clean_entity_kind, "limit_kind": "library_total", "slots": 1})
        evaluation = self.evaluate_capacity(user_id, requests=requests)
        self._raise_for_blocked_evaluation(evaluation)
        return evaluation

    def assert_can_add_library_entries(
        self,
        user_id: Any,
        *,
        theory_slots: int = 0,
        complex_slots: int = 0,
    ) -> Dict[str, Any]:
        requests: List[Dict[str, Any]] = []
        if int(theory_slots or 0) > 0:
            requests.append({"entity_kind": "theory", "limit_kind": "library_total", "slots": int(theory_slots or 0)})
        if int(complex_slots or 0) > 0:
            requests.append({"entity_kind": "complex", "limit_kind": "library_total", "slots": int(complex_slots or 0)})
        evaluation = self.evaluate_capacity(user_id, requests=requests)
        self._raise_for_blocked_evaluation(evaluation)
        return evaluation

    def assert_can_add_linked_deck(self, user_id: Any, *, slots: int = 1) -> Dict[str, Any]:
        """Importing a catalog deck adds a linked entry: only the combined
        library total (own + linked <= 8) applies, never the own-only limit."""
        requests = [{"entity_kind": "deck", "limit_kind": "library_total", "slots": int(slots or 0)}]
        evaluation = self.evaluate_capacity(user_id, requests=requests)
        self._raise_for_blocked_evaluation(evaluation)
        return evaluation

    def get_entity_access_state(
        self,
        user_id: Any,
        entity_kind: str,
        entity_ref: Any,
        *,
        scope: Optional[str] = None,
    ) -> Dict[str, Any]:
        clean_user_id = self._normalize_optional_text(user_id)
        clean_entity_kind = self._normalize_entity_kind(entity_kind)
        clean_entity_ref = self._normalize_optional_text(entity_ref)
        if not clean_entity_ref:
            return {
                "workspace_access_state": "active",
                "is_premium_archived": False,
                "archived_item": None,
            }

        plan = self._resolve_plan(clean_user_id)
        if plan == USER_PLAN_PREMIUM:
            return {
                "workspace_access_state": "active",
                "is_premium_archived": False,
                "archived_item": None,
                "plan": plan,
            }

        spec = dict(_LIMIT_SPECS[clean_entity_kind])
        personal_limit = spec.get("personal_limit")
        library_limit = spec.get("library_limit")
        workspace_items = self._list_workspace_items(clean_user_id, clean_entity_kind)
        linked_library_items = self._list_linked_library_entries(clean_user_id, clean_entity_kind)
        access_items = self._build_access_items(
            clean_entity_kind,
            workspace_items=workspace_items,
            linked_library_items=linked_library_items,
        )
        _, archived_items = self._partition_archive_items(
            access_items,
            personal_limit=personal_limit,
            library_limit=library_limit,
        )

        clean_scope = self._normalize_optional_text(scope)
        for archived_item in archived_items:
            if clean_scope and self._normalize_optional_text(archived_item.get("scope")) != clean_scope:
                continue
            if self._matches_archived_item_ref(archived_item, clean_entity_ref):
                return {
                    "workspace_access_state": "premium_archived",
                    "is_premium_archived": True,
                    "archived_item": archived_item,
                    "plan": plan,
                }

        return {
            "workspace_access_state": "active",
            "is_premium_archived": False,
            "archived_item": None,
            "plan": plan,
        }

    def assert_entity_not_archived(
        self,
        user_id: Any,
        entity_kind: str,
        entity_ref: Any,
        *,
        action: str,
        scope: Optional[str] = None,
    ) -> Dict[str, Any]:
        state = self.get_entity_access_state(user_id, entity_kind, entity_ref, scope=scope)
        if not bool(state.get("is_premium_archived")):
            return state
        archived_item = state.get("archived_item") if isinstance(state.get("archived_item"), dict) else {}
        raise PremiumArchivedContentError(
            entity_kind=self._normalize_entity_kind(entity_kind),
            entity_ref=str(entity_ref or ""),
            action=str(action or "").strip() or "use",
            plan=str(state.get("plan") or USER_PLAN_FREE),
            limit_kind=str(archived_item.get("limit_kind") or "library_total"),
            archived_item=dict(archived_item),
        )

    def evaluate_capacity(self, user_id: Any, *, requests: Optional[Iterable[Dict[str, Any]]] = None) -> Dict[str, Any]:
        normalized_requests = self._normalize_requests(requests)
        summary = self.get_summary(user_id)
        plan = str(summary.get("plan") or USER_PLAN_FREE).strip() or USER_PLAN_FREE
        if plan == USER_PLAN_PREMIUM:
            return {
                "ok": True,
                "blocked": False,
                "plan": plan,
                "requests": normalized_requests,
                "errors": [],
                "summary": summary,
            }

        errors: List[Dict[str, Any]] = []
        for request in normalized_requests:
            entity_kind = request["entity_kind"]
            entity_key = _ENTITY_KEY_BY_KIND[entity_kind]
            entity_summary = summary.get(entity_key) if isinstance(summary.get(entity_key), dict) else {}
            slots = int(request.get("slots") or 0)
            if slots <= 0:
                continue

            limit_kind = str(request.get("limit_kind") or "").strip()
            if limit_kind == "personal":
                errors.extend(self._evaluate_personal_limit(entity_kind, entity_summary, slots, plan))
            elif limit_kind == "library_total":
                errors.extend(self._evaluate_library_limit(entity_kind, entity_summary, slots, plan))

        blocked = bool(errors)
        return {
            "ok": not blocked,
            "blocked": blocked,
            "plan": plan,
            "requests": normalized_requests,
            "errors": errors,
            "summary": summary,
        }

    def _build_entity_summary(self, user_id: Optional[str], entity_kind: str, plan: str) -> Dict[str, Any]:
        clean_entity_kind = self._normalize_entity_kind(entity_kind)
        spec = dict(_LIMIT_SPECS[clean_entity_kind])
        workspace_items = self._list_workspace_items(user_id, clean_entity_kind)
        workspace_total_count = len(workspace_items)
        personal_count = sum(1 for item in workspace_items if self._is_personal_workspace_item(item, clean_entity_kind))
        linked_library_items = self._list_linked_library_entries(user_id, clean_entity_kind)
        linked_library_count = len(linked_library_items)
        library_total_count = workspace_total_count + linked_library_count

        personal_limit = None if plan == USER_PLAN_PREMIUM else spec.get("personal_limit")
        library_limit = None if plan == USER_PLAN_PREMIUM else spec.get("library_limit")
        remaining_personal = None if personal_limit is None else max(0, int(personal_limit) - int(personal_count))
        remaining_library = None if library_limit is None else max(0, int(library_limit) - int(library_total_count))
        access_items = self._build_access_items(
            clean_entity_kind,
            workspace_items=workspace_items,
            linked_library_items=linked_library_items,
        )
        archive_summary = self._build_archive_summary(
            access_items,
            plan=plan,
            personal_limit=personal_limit,
            library_limit=library_limit,
        )

        return {
            "entity_kind": clean_entity_kind,
            "entity_key": _ENTITY_KEY_BY_KIND[clean_entity_kind],
            "label": _ENTITY_LABELS[clean_entity_kind],
            "personal_count": int(personal_count),
            "linked_library_count": int(linked_library_count),
            "workspace_total_count": int(workspace_total_count),
            "library_total_count": int(library_total_count),
            "personal_limit": personal_limit,
            "library_limit": library_limit,
            "remaining_personal": remaining_personal,
            "remaining_library": remaining_library,
            "is_personal_limited": personal_limit is not None,
            "is_library_limited": library_limit is not None,
            "is_personal_blocked": personal_limit is not None and personal_count >= int(personal_limit),
            "is_library_blocked": library_limit is not None and library_total_count >= int(library_limit),
            "is_blocked": (
                (personal_limit is not None and personal_count >= int(personal_limit))
                or (library_limit is not None and library_total_count >= int(library_limit))
            ),
            **archive_summary,
        }

    def _normalize_requests(self, requests: Optional[Iterable[Dict[str, Any]]]) -> List[Dict[str, Any]]:
        normalized: List[Dict[str, Any]] = []
        for raw_request in requests or []:
            if not isinstance(raw_request, dict):
                continue
            clean_entity_kind = self._normalize_entity_kind(raw_request.get("entity_kind"))
            limit_kind = str(raw_request.get("limit_kind") or "").strip()
            slots = int(raw_request.get("slots") or 0)
            if limit_kind not in {"personal", "library_total"} or slots <= 0:
                continue
            normalized.append(
                {
                    "entity_kind": clean_entity_kind,
                    "entity_key": _ENTITY_KEY_BY_KIND[clean_entity_kind],
                    "limit_kind": limit_kind,
                    "slots": slots,
                }
            )
        return normalized

    def _evaluate_personal_limit(
        self,
        entity_kind: str,
        entity_summary: Dict[str, Any],
        slots: int,
        plan: str,
    ) -> List[Dict[str, Any]]:
        limit = entity_summary.get("personal_limit")
        if limit is None:
            return []
        count = int(entity_summary.get("personal_count") or 0)
        limit_value = int(limit)
        projected = count + int(slots)
        if projected <= limit_value:
            return []
        remaining = max(0, limit_value - count)
        return [
            {
                "entity_kind": entity_kind,
                "limit_kind": "personal",
                "count": count,
                "limit": limit_value,
                "remaining": remaining,
                "plan": plan,
                "message": self._build_limit_message(entity_kind, "personal", count, limit_value),
            }
        ]

    def _evaluate_library_limit(
        self,
        entity_kind: str,
        entity_summary: Dict[str, Any],
        slots: int,
        plan: str,
    ) -> List[Dict[str, Any]]:
        limit = entity_summary.get("library_limit")
        if limit is None:
            return []
        count = int(entity_summary.get("library_total_count") or 0)
        limit_value = int(limit)
        projected = count + int(slots)
        if projected <= limit_value:
            return []
        remaining = max(0, limit_value - count)
        return [
            {
                "entity_kind": entity_kind,
                "limit_kind": "library_total",
                "count": count,
                "limit": limit_value,
                "remaining": remaining,
                "plan": plan,
                "message": self._build_limit_message(entity_kind, "library_total", count, limit_value),
            }
        ]

    def _raise_for_blocked_evaluation(self, evaluation: Dict[str, Any]) -> None:
        if not bool(evaluation.get("blocked")):
            return
        errors = evaluation.get("errors") if isinstance(evaluation.get("errors"), list) else []
        if not errors:
            raise WorkspaceLimitError(
                entity_kind="theory",
                limit_kind="library_total",
                count=0,
                limit=0,
                remaining=0,
                plan=str(evaluation.get("plan") or USER_PLAN_FREE),
                message="Лимит библиотеки исчерпан.",
            )
        first_error = errors[0] if isinstance(errors[0], dict) else {}
        raise WorkspaceLimitError(
            entity_kind=str(first_error.get("entity_kind") or "theory"),
            limit_kind=str(first_error.get("limit_kind") or "library_total"),
            count=int(first_error.get("count") or 0),
            limit=int(first_error.get("limit") or 0),
            remaining=int(first_error.get("remaining") or 0),
            plan=str(first_error.get("plan") or evaluation.get("plan") or USER_PLAN_FREE),
            message=str(first_error.get("message") or "Лимит библиотеки исчерпан."),
        )

    def _build_limit_message(self, entity_kind: str, limit_kind: str, count: int, limit: int) -> str:
        label = _ENTITY_LABELS.get(entity_kind, "элементов")
        if limit_kind == "personal":
            return f"Лимит собственных {label} исчерпан: {count}/{limit}. Удалите лишнее или перейдите на Premium."
        return f"Лимит библиотеки для {label} исчерпан: {count}/{limit}. Удалите лишнее или перейдите на Premium."

    def _resolve_plan(self, user_id: Optional[str]) -> str:
        clean_user_id = self._normalize_optional_text(user_id)
        if not clean_user_id:
            return USER_PLAN_FREE
        try:
            user = self.user_service.get_user(clean_user_id)
        except Exception:
            user = None
        return resolve_effective_plan(user)

    def _list_workspace_items(self, user_id: Optional[str], entity_kind: str) -> List[Dict[str, Any]]:
        clean_user_id = self._normalize_optional_text(user_id)
        if not clean_user_id:
            return []
        if entity_kind == "theory":
            raw_items = self.theory_service.list_theories()
            return [
                item
                for item in self._to_plain_dicts(raw_items)
                if self._normalize_optional_text(item.get("created_by_user_id")) == clean_user_id
            ]
        if entity_kind == "complex":
            list_complexes = getattr(self.complex_service, "list_complexes", None)
            if callable(list_complexes):
                raw_items = list_complexes()
            else:
                raw_items = self.complex_service.load_complexes()
            return [
                item
                for item in self._to_plain_dicts(raw_items)
                if self._normalize_optional_text(item.get("created_by_user_id")) == clean_user_id
            ]
        if entity_kind == "deck":
            return [deck for deck in self._list_user_decks(clean_user_id) if not deck.get("linked")]
        if entity_kind == "task":
            return self._list_user_tasks(clean_user_id)
        raise ValueError(f"unsupported_entity_kind:{entity_kind}")

    def _list_user_tasks(self, user_id: str) -> List[Dict[str, Any]]:
        tasks: List[Dict[str, Any]] = []
        for module in self.storage_service.load_modules() or []:
            if not isinstance(module, dict):
                continue
            topics = module.get("topics") if isinstance(module.get("topics"), list) else []
            for topic in topics:
                if not isinstance(topic, dict):
                    continue
                for task in topic.get("tasks") or []:
                    metadata = self._extract_task_metadata(task)
                    if not isinstance(metadata, dict):
                        continue
                    if self._normalize_optional_text(metadata.get("created_by_user_id")) != user_id:
                        continue
                    tasks.append(metadata)
        return tasks

    def _list_user_decks(self, user_id: str) -> List[Dict[str, Any]]:
        """All microcards decks for the user (own + linked) via the injected
        provider. Tolerant: returns [] when no provider is wired or it fails,
        so deck limits never block on a transient microcards-storage error."""
        provider = self.microcards_decks_provider
        if not callable(provider):
            return []
        try:
            decks = provider(user_id)
        except Exception:
            return []
        return [dict(deck) for deck in (decks or []) if isinstance(deck, dict)]

    def _extract_task_metadata(self, task: Any) -> Dict[str, Any]:
        payload = task if isinstance(task, dict) else {}
        metadata = payload.get("metadata")
        if isinstance(metadata, dict):
            return dict(metadata)
        task_data = payload.get("task_data") if isinstance(payload.get("task_data"), dict) else {}
        meta = task_data.get("meta")
        if isinstance(meta, dict):
            return dict(meta)
        return dict(payload)

    def _list_linked_library_entries(self, user_id: Optional[str], entity_kind: str) -> List[Dict[str, Any]]:
        clean_user_id = self._normalize_optional_text(user_id)
        if not clean_user_id:
            return []
        if entity_kind == "theory":
            payload = self.catalog_service.list_theory_library_entries(requested_by_user_id=clean_user_id)
            entries = payload.get("entries") if isinstance(payload, dict) else []
            return [dict(item) for item in entries if isinstance(item, dict)] if isinstance(entries, list) else []
        if entity_kind == "complex":
            payload = self.catalog_service.list_complex_library_entries(requested_by_user_id=clean_user_id)
            entries = payload.get("entries") if isinstance(payload, dict) else []
            return [dict(item) for item in entries if isinstance(item, dict)] if isinstance(entries, list) else []
        if entity_kind == "deck":
            return [deck for deck in self._list_user_decks(clean_user_id) if deck.get("linked")]
        return []

    def _build_access_items(
        self,
        entity_kind: str,
        *,
        workspace_items: List[Dict[str, Any]],
        linked_library_items: List[Dict[str, Any]],
    ) -> List[Dict[str, Any]]:
        items: List[Dict[str, Any]] = []
        for item in workspace_items:
            items.append(
                {
                    "entity_kind": entity_kind,
                    "scope": "workspace",
                    "id": self._item_identifier(item),
                    "ref": self._item_ref(item),
                    "created_at": self._item_created_at(item),
                    "updated_at": self._item_updated_at(item),
                    "is_personal": self._is_personal_workspace_item(item, entity_kind),
                    "payload": item,
                }
            )
        for item in linked_library_items:
            entry = item.get("library_entry") if isinstance(item.get("library_entry"), dict) else item
            catalog_item = item.get("item") if isinstance(item.get("item"), dict) else {}
            items.append(
                {
                    "entity_kind": entity_kind,
                    "scope": "linked_library",
                    "id": self._item_identifier(entry) or self._item_identifier(catalog_item),
                    "ref": self._item_ref(entry) or self._item_ref(catalog_item),
                    "created_at": self._item_created_at(entry),
                    "updated_at": self._item_updated_at(entry),
                    "is_personal": False,
                    "payload": item,
                }
            )
        return items

    def _build_archive_summary(
        self,
        access_items: List[Dict[str, Any]],
        *,
        plan: str,
        personal_limit: Optional[int],
        library_limit: Optional[int],
    ) -> Dict[str, Any]:
        if plan == USER_PLAN_PREMIUM:
            return {
                "active_count": len(access_items),
                "archived_count": 0,
                "overage_count": 0,
                "archived_items": [],
                "archived_items_truncated": False,
                "has_premium_archived_items": False,
            }

        active_items, archived_items = self._partition_archive_items(
            access_items,
            personal_limit=personal_limit,
            library_limit=library_limit,
        )

        return {
            "active_count": len(active_items),
            "archived_count": len(archived_items),
            "overage_count": len(archived_items),
            "archived_items": archived_items[: self._ARCHIVED_ITEMS_LIMIT],
            "archived_items_truncated": len(archived_items) > self._ARCHIVED_ITEMS_LIMIT,
            "has_premium_archived_items": bool(archived_items),
        }

    def _partition_archive_items(
        self,
        access_items: List[Dict[str, Any]],
        *,
        personal_limit: Optional[int],
        library_limit: Optional[int],
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]]]:
        active_items: List[Dict[str, Any]] = []
        archived_items: List[Dict[str, Any]] = []
        active_personal_count = 0
        active_library_count = 0

        for item in sorted(access_items, key=self._archive_sort_key):
            limit_kind = None
            if library_limit is not None and active_library_count >= int(library_limit):
                limit_kind = "library_total"
            if (
                limit_kind is None
                and item.get("is_personal")
                and personal_limit is not None
                and active_personal_count >= int(personal_limit)
            ):
                limit_kind = "personal"

            if limit_kind is not None:
                archived_items.append(self._summarize_archived_item(item, limit_kind=limit_kind))
                continue

            active_items.append(item)
            if library_limit is not None:
                active_library_count += 1
            if item.get("is_personal"):
                active_personal_count += 1

        return active_items, archived_items

    def _matches_archived_item_ref(self, item: Dict[str, Any], entity_ref: str) -> bool:
        normalized_ref = self._normalize_optional_text(entity_ref)
        if not normalized_ref:
            return False
        candidates = {
            self._normalize_optional_text(item.get("id")),
            self._normalize_optional_text(item.get("ref")),
        }
        payload = item.get("payload") if isinstance(item.get("payload"), dict) else {}
        candidates.add(self._item_identifier(payload))
        candidates.add(self._item_ref(payload))
        entry = payload.get("library_entry") if isinstance(payload.get("library_entry"), dict) else {}
        catalog_item = payload.get("item") if isinstance(payload.get("item"), dict) else {}
        candidates.add(self._item_identifier(entry))
        candidates.add(self._item_ref(entry))
        candidates.add(self._item_identifier(catalog_item))
        candidates.add(self._item_ref(catalog_item))
        return normalized_ref in {candidate for candidate in candidates if candidate}

    def _summarize_archived_item(self, item: Dict[str, Any], *, limit_kind: str) -> Dict[str, Any]:
        return {
            "entity_kind": item.get("entity_kind"),
            "scope": item.get("scope"),
            "id": item.get("id"),
            "ref": item.get("ref"),
            "created_at": item.get("created_at"),
            "updated_at": item.get("updated_at"),
            "limit_kind": limit_kind,
            "workspace_access_state": "premium_archived",
            "is_premium_archived": True,
            "archive_reason": "free_plan_limit_exceeded",
            "allowed_actions": {
                "list": True,
                "read": True,
                "delete": True,
                "edit": False,
                "start": False,
                "publish": False,
                "copy": False,
                "import": False,
                "use_as_dependency": False,
            },
        }

    def _archive_sort_key(self, item: Dict[str, Any]) -> Any:
        created_at = str(item.get("created_at") or item.get("updated_at") or "")
        return (
            created_at,
            str(item.get("scope") or ""),
            str(item.get("ref") or ""),
            str(item.get("id") or ""),
        )

    def _item_identifier(self, payload: Dict[str, Any]) -> Optional[str]:
        if not isinstance(payload, dict):
            return None
        for key in ("id", "library_entry_id", "item_id", "catalog_item_id", "workspace_entity_id"):
            value = self._normalize_optional_text(payload.get(key))
            if value:
                return value
        metadata = payload.get("metadata") if isinstance(payload.get("metadata"), dict) else {}
        value = self._normalize_optional_text(metadata.get("id"))
        return value

    def _item_ref(self, payload: Dict[str, Any]) -> Optional[str]:
        if not isinstance(payload, dict):
            return None
        for key in ("workspace_entity_ref", "ref", "path"):
            value = self._normalize_optional_text(payload.get(key))
            if value:
                return value
        module = self._normalize_optional_text(payload.get("module") or payload.get("module_id"))
        topic = self._normalize_optional_text(payload.get("topic") or payload.get("topic_id"))
        item_id = self._item_identifier(payload)
        if module and topic and item_id:
            return f"{module}/{topic}/{item_id}"
        return item_id

    def _item_created_at(self, payload: Dict[str, Any]) -> str:
        if not isinstance(payload, dict):
            return ""
        for key in ("created_at", "created", "published_at"):
            value = self._normalize_optional_text(payload.get(key))
            if value:
                return value
        return ""

    def _item_updated_at(self, payload: Dict[str, Any]) -> str:
        if not isinstance(payload, dict):
            return ""
        for key in ("updated_at", "modified", "latest_published_at"):
            value = self._normalize_optional_text(payload.get(key))
            if value:
                return value
        return ""

    def _is_personal_workspace_item(
        self,
        payload: Dict[str, Any],
        entity_kind: Optional[str] = None,
    ) -> bool:
        if not isinstance(payload, dict):
            return False
        clean_kind = str(entity_kind or payload.get("workspace_entity_kind") or "").strip().lower()
        if clean_kind in {"task", "complex", "theory"}:
            return True
        if has_source_lineage(payload):
            return False
        created_via = str(payload.get("created_via") or "").strip().lower()
        if not created_via:
            return True
        if created_via == "manual_copy":
            return False
        if "import" in created_via:
            return False
        if "copy" in created_via:
            return False
        return True

    def _normalize_entity_kind(self, entity_kind: Any) -> str:
        normalized = str(entity_kind or "").strip().lower()
        if normalized in _ENTITY_KIND_BY_KEY:
            return _ENTITY_KIND_BY_KEY[normalized]
        if normalized in _ENTITY_KEY_BY_KIND:
            return normalized
        raise ValueError(f"unsupported_entity_kind:{normalized}")

    def _to_plain_dicts(self, items: Any) -> List[Dict[str, Any]]:
        result: List[Dict[str, Any]] = []
        for item in items or []:
            if hasattr(item, "dict"):
                payload = item.dict()
            elif isinstance(item, dict):
                payload = item
            else:
                continue
            result.append(dict(payload))
        return result

    def _normalize_optional_text(self, value: Any) -> Optional[str]:
        if value is None:
            return None
        normalized = str(value).strip()
        return normalized or None
