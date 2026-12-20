"""
Difficulty manager for task-level difficulty progression.

This service modifies task payloads in memory only.
"""

from __future__ import annotations

import copy
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

try:
    from services.difficulty_config_loader import DifficultyConfigLoader

    CONFIG_LOADER_AVAILABLE = True
except ImportError:
    CONFIG_LOADER_AVAILABLE = False
    DifficultyConfigLoader = None

try:
    from services.analysis_capability_matrix import get_task_difficulty_metadata
except ImportError:
    def get_task_difficulty_metadata(task_type: Optional[str], subtype: Optional[str] = None) -> Dict[str, Any]:
        return {
            "task_type": str(task_type or "").strip().upper(),
            "subtype": str(subtype or "").strip().lower() or None,
            "supported_levels": [],
            "level_role_map": [],
            "progression_is_fixed": False,
            "progression_kind": "unknown",
            "authoring_enabled": False,
            "complex_role": "none",
            "fixed_progression_note": "",
        }

try:
    from task_system.core.hooks.difficulty_hooks import difficulty_hooks

    HOOKS_AVAILABLE = True
except ImportError:
    HOOKS_AVAILABLE = False
    difficulty_hooks = None

logger = logging.getLogger(__name__)


class DifficultyManager:
    def __init__(self, config_path: Optional[str] = None, storage_service: Optional[Any] = None):
        self.config_path = config_path
        self.storage_service = storage_service
        self.logger = logging.getLogger(self.__class__.__name__)
        self._task_payload_cache: Dict[str, Optional[Dict[str, Any]]] = {}

        if CONFIG_LOADER_AVAILABLE and DifficultyConfigLoader:
            try:
                self.config = DifficultyConfigLoader.load_config(config_path)
            except Exception as exc:
                self.logger.warning("Failed to load difficulty config: %s", exc)
                self.config = {}
        else:
            self.config = {}

        self.default_levels = self._get_default_levels()
        self.hooks_available = HOOKS_AVAILABLE

    def _get_default_levels(self) -> Dict[str, List[int]]:
        if self.config and "default_levels" in self.config:
            configured: Dict[str, Any] = self.config["default_levels"]
            return {
                self._normalize_task_type(task_type): self._normalize_levels(levels)
                for task_type, levels in configured.items()
            }
        return {
            "click": [1, 2, 3],
            "draw": [1, 2],
            "test": [1, 2],
            "sequence_assembly": [1, 2, 3],
            "image_labeling": [1, 2],
            "open_answer": [1, 2, 3],
        }

    @staticmethod
    def _normalize_task_type(task_type: Optional[str]) -> str:
        value = str(task_type or "").strip().lower()
        if value == "sequence":
            return "sequence_assembly"
        return value

    def _resolve_task_identity(
        self,
        task_type: Optional[str] = None,
        task_data: Optional[Dict[str, Any]] = None,
        subtype: Optional[str] = None,
    ) -> Tuple[str, Optional[str]]:
        data = task_data if isinstance(task_data, dict) else {}
        content = data.get("content") if isinstance(data.get("content"), dict) else {}
        requested_task_type = self._normalize_task_type(task_type)
        if requested_task_type == "unknown":
            requested_task_type = ""
        resolved_task_type = self._normalize_task_type(
            requested_task_type
            or data.get("type")
            or data.get("task_type")
            or content.get("type")
        )
        resolved_subtype = str(
            subtype
            or data.get("subtype")
            or content.get("subtype")
            or ""
        ).strip().lower() or None
        return resolved_task_type, resolved_subtype

    @staticmethod
    def _normalize_levels(levels: Optional[List[Any]], supported_levels: Optional[List[int]] = None) -> List[int]:
        normalized: List[int] = []
        seen = set()
        allowed = {int(level) for level in (supported_levels or []) if isinstance(level, int)}

        for raw_level in levels or []:
            try:
                level = int(raw_level)
            except Exception:
                continue
            if level < 1:
                continue
            if allowed and level not in allowed:
                continue
            if level in seen:
                continue
            normalized.append(level)
            seen.add(level)

        normalized.sort()
        return normalized

    def get_task_difficulty_metadata(self, task_type: Optional[str], subtype: Optional[str] = None) -> Dict[str, Any]:
        return get_task_difficulty_metadata(self._normalize_task_type(task_type), subtype)

    def _get_supported_levels(self, task_type: str, subtype: Optional[str] = None) -> List[int]:
        metadata = self.get_task_difficulty_metadata(task_type, subtype)
        supported_levels = self._normalize_levels(metadata.get("supported_levels"))
        if supported_levels:
            return supported_levels
        return self.default_levels.get(self._normalize_task_type(task_type), [1])

    def _load_task_data_from_ref(self, task_ref: Optional[str]) -> Optional[Dict[str, Any]]:
        if not task_ref:
            return None
        if task_ref in self._task_payload_cache:
            return copy.deepcopy(self._task_payload_cache[task_ref])
        if self.storage_service is None:
            return None

        try:
            parts = [str(part).strip() for part in str(task_ref).split("/") if str(part).strip()]
            if len(parts) < 3:
                return None
            payload = self.storage_service.load_task(parts[0], parts[1], parts[2])
            task_data = payload.get("task_data") if isinstance(payload, dict) else None
            cached = copy.deepcopy(task_data) if isinstance(task_data, dict) else None
            self._task_payload_cache[task_ref] = cached
            return copy.deepcopy(cached)
        except Exception as exc:
            self.logger.debug("Failed to load task payload for %s: %s", task_ref, exc)
            self._task_payload_cache[task_ref] = None
            return None

    def _get_task_override_levels(self, task_ref: Optional[str], supported_levels: List[int]) -> List[int]:
        if not task_ref:
            return []
        override = self.config.get("task_overrides", {}).get(task_ref) or {}
        return self._normalize_levels(override.get("levels"), supported_levels=supported_levels)

    def _get_type_override_levels(self, task_type: str, supported_levels: List[int]) -> List[int]:
        override = self.config.get("type_overrides", {}).get(self._normalize_task_type(task_type)) or {}
        try:
            max_level = int(override.get("max_level"))
        except Exception:
            return []
        del supported_levels
        return self._normalize_levels(list(range(1, max_level + 1)))

    def _get_task_authored_levels(
        self,
        task_data: Optional[Dict[str, Any]],
        *,
        supported_levels: List[int],
        authoring_enabled: bool,
    ) -> List[int]:
        if not authoring_enabled or not isinstance(task_data, dict):
            return []
        settings = task_data.get("settings")
        if not isinstance(settings, dict):
            return []

        for field_name in ("allowed_difficulties", "available_difficulties"):
            if field_name not in settings:
                continue
            return self._normalize_levels(settings.get(field_name), supported_levels=supported_levels)
        return []

    def get_available_levels(
        self,
        task_type: str,
        task_ref: Optional[str] = None,
        task_data: Optional[Dict[str, Any]] = None,
        subtype: Optional[str] = None,
    ) -> List[int]:
        resolved_task_data = (
            copy.deepcopy(task_data)
            if isinstance(task_data, dict)
            else self._load_task_data_from_ref(task_ref)
        )
        resolved_task_type, resolved_subtype = self._resolve_task_identity(task_type, resolved_task_data, subtype)
        supported_levels = self._get_supported_levels(resolved_task_type, resolved_subtype)
        metadata = self.get_task_difficulty_metadata(resolved_task_type, resolved_subtype)

        if self.hooks_available and difficulty_hooks:
            plugin_levels = difficulty_hooks.call_get_levels(resolved_task_type, task_ref)
            if plugin_levels is not None:
                normalized_plugin_levels = self._normalize_levels(plugin_levels, supported_levels=supported_levels)
                if normalized_plugin_levels:
                    return normalized_plugin_levels

        override_levels = self._get_task_override_levels(task_ref, supported_levels)
        if override_levels:
            return override_levels

        type_override_levels = self._get_type_override_levels(resolved_task_type, supported_levels)
        base_levels = type_override_levels or supported_levels

        authored_levels = self._get_task_authored_levels(
            resolved_task_data,
            supported_levels=base_levels,
            authoring_enabled=bool(metadata.get("authoring_enabled")),
        )
        if authored_levels:
            return authored_levels

        if resolved_task_type == "open_answer" and isinstance(resolved_task_data, dict):
            content = resolved_task_data.get("content") or {}
            questions = content.get("questions")
            if isinstance(questions, list) and len(questions) > 0:
                q_levels = set()
                for q in questions:
                    if isinstance(q, dict) and isinstance(q.get("levels"), list):
                        for lvl in q["levels"]:
                            if isinstance(lvl, int) and lvl in base_levels:
                                q_levels.add(lvl)
                if q_levels:
                    return sorted(q_levels)

        if type_override_levels:
            return type_override_levels

        return supported_levels or self.default_levels.get(resolved_task_type, [1])

    def uses_explicit_level_selection(
        self,
        task_type: str,
        task_ref: Optional[str] = None,
        task_data: Optional[Dict[str, Any]] = None,
        subtype: Optional[str] = None,
    ) -> bool:
        resolved_task_data = (
            copy.deepcopy(task_data)
            if isinstance(task_data, dict)
            else self._load_task_data_from_ref(task_ref)
        )
        resolved_task_type, resolved_subtype = self._resolve_task_identity(task_type, resolved_task_data, subtype)
        supported_levels = self._get_supported_levels(resolved_task_type, resolved_subtype)
        metadata = self.get_task_difficulty_metadata(resolved_task_type, resolved_subtype)

        if self.hooks_available and difficulty_hooks:
            plugin_levels = difficulty_hooks.call_get_levels(resolved_task_type, task_ref)
            if plugin_levels is not None:
                normalized_plugin_levels = self._normalize_levels(plugin_levels, supported_levels=supported_levels)
                if normalized_plugin_levels:
                    return normalized_plugin_levels != supported_levels

        override_levels = self._get_task_override_levels(task_ref, supported_levels)
        if override_levels:
            return override_levels != supported_levels

        type_override_levels = self._get_type_override_levels(resolved_task_type, supported_levels)
        base_levels = type_override_levels or supported_levels
        authored_levels = self._get_task_authored_levels(
            resolved_task_data,
            supported_levels=base_levels,
            authoring_enabled=bool(metadata.get("authoring_enabled")),
        )
        if authored_levels:
            return authored_levels != base_levels

        return False

    def get_smart_retry_config(self) -> Dict[str, Any]:
        return self.config.get(
            "smart_retry_defaults",
            {
                "near_offset": 2,
                "near_jitter_max": 2,
                "max_copies": 5,
                "training_control_enabled": True,
            },
        )

    @staticmethod
    def normalize_requested_level(requested_level: Any, available_levels: List[int]) -> int:
        normalized_levels = sorted(int(level) for level in available_levels if isinstance(level, int))
        if not normalized_levels:
            return 1

        try:
            requested = int(requested_level)
        except Exception:
            return normalized_levels[0]

        if requested in normalized_levels:
            return requested

        lower_or_equal = [level for level in normalized_levels if level <= requested]
        if lower_or_equal:
            return lower_or_equal[-1]
        return normalized_levels[0]

    @classmethod
    def get_next_allowed_level(cls, current_level: Any, available_levels: List[int]) -> int:
        normalized_levels = sorted(int(level) for level in available_levels if isinstance(level, int))
        if not normalized_levels:
            return 1
        current = cls.normalize_requested_level(current_level, normalized_levels)
        for level in normalized_levels:
            if level > current:
                return level
        return normalized_levels[-1]

    @classmethod
    def get_previous_allowed_level(cls, current_level: Any, available_levels: List[int]) -> int:
        normalized_levels = sorted(int(level) for level in available_levels if isinstance(level, int))
        if not normalized_levels:
            return 1
        current = cls.normalize_requested_level(current_level, normalized_levels)
        previous = normalized_levels[0]
        for level in normalized_levels:
            if level >= current:
                return previous
            previous = level
        return normalized_levels[-1]

    @staticmethod
    def get_progression_step_count(available_levels: List[int]) -> int:
        normalized_levels = [int(level) for level in available_levels if isinstance(level, int)]
        return max(1, len(normalized_levels))

    @classmethod
    def get_iteration_level_by_step(cls, target_step: Any, available_levels: List[int]) -> int:
        normalized_levels = sorted(int(level) for level in available_levels if isinstance(level, int))
        if not normalized_levels:
            return 1
        try:
            step = max(1, int(target_step))
        except Exception:
            step = 1
        return normalized_levels[min(step - 1, len(normalized_levels) - 1)]

    def enhance_task_for_level(
        self,
        task_data: Dict[str, Any],
        level: int,
        task_ref: Optional[str] = None,
    ) -> Dict[str, Any]:
        try:
            if not isinstance(task_data, dict):
                return {"_difficulty_enhanced": False}
            enhanced = copy.deepcopy(task_data or {})
            task_type, subtype = self._resolve_task_identity(task_data=enhanced)
            del subtype
            try:
                normalized_level = max(1, int(level))
            except Exception:
                normalized_level = 1

            original_type = enhanced.get("type") or enhanced.get("content", {}).get("type", "unknown")
            enhanced["_difficulty_enhanced"] = True
            enhanced["_original_type"] = original_type
            enhanced["_difficulty_level"] = normalized_level

            if self.hooks_available and difficulty_hooks:
                enhanced = difficulty_hooks.call_before_enhance(enhanced, normalized_level, task_ref)

            if task_type == "click":
                enhanced = self._enhance_click_task(enhanced, normalized_level)
            elif task_type == "draw":
                enhanced = self._enhance_draw_task(enhanced, normalized_level)
            elif task_type == "test":
                enhanced = self._enhance_test_task(enhanced, normalized_level)
            elif task_type == "sequence_assembly":
                enhanced = self._enhance_sequence_task(enhanced, normalized_level)
            elif task_type == "image_labeling":
                enhanced = self._enhance_image_labeling_task(enhanced, normalized_level)
            elif task_type == "open_answer":
                enhanced = self._enhance_open_answer_task(enhanced, normalized_level)
            elif self.hooks_available and difficulty_hooks:
                plugin_levels = difficulty_hooks.call_get_levels(task_type, task_ref)
                if plugin_levels and normalized_level in plugin_levels:
                    enhanced = difficulty_hooks.call_before_enhance(enhanced, normalized_level, task_ref)

            if self.hooks_available and difficulty_hooks:
                enhanced = difficulty_hooks.call_after_enhance(enhanced, normalized_level, task_ref)

            return enhanced
        except Exception as exc:
            self.logger.error("Failed to enhance task for level %s (%s): %s", level, task_ref, exc)
            original = copy.deepcopy(task_data or {})
            original["_difficulty_enhanced"] = False
            return original

    @staticmethod
    def _detect_prompt_lang(text: str) -> str:
        lower = str(text or "").lower()
        if any(ch in lower for ch in "іїєґ"):
            return "uk"
        if any("а" <= ch <= "я" or ch == "ё" for ch in lower):
            return "ru"
        return "en"

    _DRAW_VERB_PREFIX_RE = re.compile(
        r"^(?:обведите|обведіть|выделите|виділіть|нарисуйте|намалюйте|outline|draw|trace|circle|highlight|sketch)\b",
        re.IGNORECASE,
    )
    _LITERAL_CLICK_PREFIX_RE = re.compile(
        r"^(?:(?:кликните|нажмите)\s+на|(?:клікніть|натисніть)\s+на|click(?:\s+on)?)\s+",
        re.IGNORECASE,
    )
    _ACTION_VERB_PREFIX_RE = re.compile(
        r"^(?:отметьте|найдите|укажите|выберите|обозначьте|позначте|знайдіть|вкажіть|оберіть|mark|find|locate|select|identify|point\s+to)\b",
        re.IGNORECASE,
    )
    _EXPLAIN_REL_RE = re.compile(
        r"(?:опишите\s+связь|опишіть\s+зв['’]?язок|relationship\s+between)",
        re.IGNORECASE,
    )
    _GENERIC_DRAW_PROMPTS = {
        "обведите контур",
        "обведіть контур",
        "outline the area",
        "outline the indicated areas on the image",
        "обведіть вказані області на зображенні",
    }

    @staticmethod
    def _ensure_sentence_end(text: str) -> str:
        clean = str(text or "").strip()
        if not clean:
            return ""
        return clean if clean[-1] in ".!?…" else f"{clean}."

    @classmethod
    def _append_label_instruction(
        cls,
        original_prompt: str,
        *,
        ru_suffix: str,
        ru_sentence: str,
        uk_suffix: str,
        uk_sentence: str,
        en_suffix: str,
        en_sentence: str,
    ) -> str:
        clean = str(original_prompt or "").strip()
        if not clean:
            return en_sentence
        if re.search(
            r"(?:\band\s+(?:name|label)\b|\bname\s+(?:it|them|the\s+(?:indicated|outlined|highlighted|marked)\s+areas?)\b|\benter\s+(?:its?|the)\s+label\b|назов|назв[іи]|подпиш|підпиш)",
            clean,
            re.IGNORECASE,
        ):
            return clean
        lang = cls._detect_prompt_lang(clean)
        ends_sentence = clean[-1] in ".!?…"
        if lang == "uk":
            addition = uk_sentence if ends_sentence else uk_suffix
        elif lang == "ru":
            addition = ru_sentence if ends_sentence else ru_suffix
        else:
            addition = en_sentence if ends_sentence else en_suffix
        return f"{clean} {addition}"

    @classmethod
    def _build_draw_and_label_prompt(cls, original_prompt: str) -> str:
        clean = str(original_prompt or "").strip()
        if clean in ("Mark the indicated areas on the image", "Outline the indicated areas on the image"):
            return "Outline the indicated areas on the image and name them"
        if clean in ("Позначте вказані області на зображенні", "Обведіть вказані області на зображенні"):
            return "Обведіть вказані області на зображенні та назвіть їх"
        if clean == "Кликните на область":
            return "Обведите контур области и назовите её"

        lang = cls._detect_prompt_lang(clean)
        label_kwargs = {
            "ru_suffix": "и назовите область",
            "ru_sentence": "Назовите выделенную область.",
            "uk_suffix": "та назвіть область",
            "uk_sentence": "Назвіть виділену область.",
            "en_suffix": "and name it",
            "en_sentence": "Name the outlined area.",
        }

        if cls._LITERAL_CLICK_PREFIX_RE.match(clean):
            draw_verb = {"uk": "Обведіть ", "ru": "Обведите ", "en": "Outline "}[lang]
            rewritten = cls._LITERAL_CLICK_PREFIX_RE.sub(draw_verb, clean, count=1)
            return cls._append_label_instruction(rewritten, **label_kwargs)

        if cls._DRAW_VERB_PREFIX_RE.match(clean):
            return cls._append_label_instruction(clean, **label_kwargs)

        if cls._ACTION_VERB_PREFIX_RE.match(clean):
            if re.search(r"(?:обведите|обведіть|\boutline\b)", clean, re.IGNORECASE):
                return cls._append_label_instruction(clean, **label_kwargs)
            base = cls._ensure_sentence_end(clean)
            if lang == "uk":
                return f"{base} Обведіть контур та назвіть область."
            if lang == "ru":
                return f"{base} Обведите контур и назовите область."
            return f"{base} Outline the area and name it."

        if lang == "uk":
            return f"Обведіть контур та назвіть: {clean}"
        if lang == "ru":
            return f"Обведите контур и назовите: {clean}"
        return f"Outline the area and name it: {clean}"

    @classmethod
    def _build_draw_explain_prompt(cls, original_prompt: str) -> str:
        clean = str(original_prompt or "").strip()
        lang = cls._detect_prompt_lang(clean)
        if cls._EXPLAIN_REL_RE.search(clean):
            return clean
        if not clean or clean.lower().rstrip(".!?…") in cls._GENERIC_DRAW_PROMPTS:
            if lang == "uk":
                return "Обведіть кілька пов'язаних структур та опишіть зв'язок між ними."
            if lang == "ru":
                return "Обведите несколько связанных структур и опишите связь между ними."
            return "Outline multiple related structures and describe the relationship between them."
        if cls._DRAW_VERB_PREFIX_RE.match(clean) or cls._ACTION_VERB_PREFIX_RE.match(clean):
            base = cls._ensure_sentence_end(clean)
            if lang == "uk":
                return f"{base} Виділіть також кілька пов'язаних структур та опишіть зв'язок між ними."
            if lang == "ru":
                return f"{base} Выделите также несколько связанных структур и опишите связь между ними."
            return f"{base} Also outline related structures and describe the relationship between them."
        if lang == "uk":
            return f"Обведіть кілька пов'язаних структур та опишіть зв'язок між ними: {clean}"
        if lang == "ru":
            return f"Обведите несколько связанных структур и опишите связь между ними: {clean}"
        return f"Outline multiple related structures and describe the relationship between them: {clean}"

    def _enhance_click_task(self, task_data: Dict[str, Any], level: int) -> Dict[str, Any]:
        content = task_data.get("content", {})

        if level == 1:
            content["mode"] = "click"
            content["requires_labels"] = False
            content["requires_drawing"] = False
        elif level == 2:
            content["mode"] = "click_and_label"
            content["requires_labels"] = True
            content["requires_drawing"] = False
            original_prompt = str(content.get("prompt", "Кликните на область") or "Кликните на область").strip()
            if original_prompt == "Mark the indicated areas on the image":
                content["prompt"] = "Mark the indicated areas on the image and name them"
            elif original_prompt == "Позначте вказані області на зображенні":
                content["prompt"] = "Позначте вказані області на зображенні та назвіть їх"
            else:
                annotations_count = len(content.get("annotations") or [])
                is_plural_ru_uk = annotations_count > 1
                is_plural_en = annotations_count != 1
                content["prompt"] = self._append_label_instruction(
                    original_prompt,
                    ru_suffix="и назовите их" if is_plural_ru_uk else "и назовите её",
                    ru_sentence="Назовите отмеченные области." if is_plural_ru_uk else "Назовите отмеченную область.",
                    uk_suffix="та назвіть їх" if is_plural_ru_uk else "та назвіть її",
                    uk_sentence="Назвіть позначені області." if is_plural_ru_uk else "Назвіть позначену область.",
                    en_suffix="and name them" if is_plural_en else "and name it",
                    en_sentence="Name the indicated areas." if is_plural_en else "Name the indicated area.",
                )
        elif level >= 3:
            content["mode"] = "draw_and_label"
            content["requires_labels"] = True
            content["requires_drawing"] = True
            original_prompt = str(content.get("prompt", "Кликните на область") or "Кликните на область").strip()
            content["prompt"] = self._build_draw_and_label_prompt(original_prompt)

        task_data["content"] = content
        return task_data

    def _enhance_draw_task(self, task_data: Dict[str, Any], level: int) -> Dict[str, Any]:
        content = task_data.get("content", {})

        if level == 1:
            content["mode"] = "draw"
            content["requires_labels"] = False
            content["requires_explanation"] = False
            content["requires_drawing"] = True
        elif level == 2:
            content["mode"] = "draw_and_label"
            content["requires_labels"] = True
            content["requires_drawing"] = True
            content["requires_explanation"] = False
            original_prompt = str(content.get("prompt", "Обведите контур") or "Обведите контур").strip()
            content["prompt"] = self._build_draw_and_label_prompt(original_prompt)
        elif level >= 3:
            content["mode"] = "draw_multiple_and_explain"
            content["requires_labels"] = True
            content["requires_explanation"] = True
            content["requires_drawing"] = True
            original_prompt = str(content.get("prompt", "Обведите контур") or "Обведите контур").strip()
            content["prompt"] = self._build_draw_explain_prompt(original_prompt)

        task_data["content"] = content
        return task_data

    def _enhance_test_task(self, task_data: Dict[str, Any], level: int) -> Dict[str, Any]:
        content = task_data.get("content", {})
        content.pop("show_level_labels", None)
        content.pop("show_block_labels", None)
        content.pop("requires_level_names", None)
        content.pop("requires_block_names", None)

        if level <= 1:
            content["mode"] = "multiple_choice"
            content["show_options"] = True
            content["requires_text_input"] = False
        else:
            content["mode"] = "open_question"
            content["show_options"] = False
            content["requires_text_input"] = True

        task_data["content"] = content
        return task_data

    def _enhance_sequence_task(self, task_data: Dict[str, Any], level: int) -> Dict[str, Any]:
        content = task_data.get("content", {})
        content.pop("show_options", None)
        content.pop("requires_text_input", None)
        settings = task_data.get("settings") if isinstance(task_data.get("settings"), dict) else {}
        display_mode = str(
            content.get("display_mode")
            or task_data.get("display_mode")
            or settings.get("display_mode")
            or "linear"
        ).strip().lower()

        if level == 1:
            content["show_level_labels"] = True
            content["show_block_labels"] = True
            content["requires_level_names"] = False
            content["requires_block_names"] = False
        elif level == 2:
            content["show_level_labels"] = False
            content["show_block_labels"] = True
            content["requires_level_names"] = True
            content["requires_block_names"] = False
        elif level >= 3:
            if display_mode == "hierarchy":
                content["show_level_labels"] = True
                content["show_block_labels"] = False
                content["requires_level_names"] = False
                content["requires_block_names"] = True
            else:
                content["show_level_labels"] = False
                content["show_block_labels"] = False
                content["requires_level_names"] = True
                content["requires_block_names"] = True

        task_data["content"] = content
        return task_data

    def _enhance_image_labeling_task(self, task_data: Dict[str, Any], level: int) -> Dict[str, Any]:
        content = task_data.get("content", {})
        if level == 1:
            content["requires_typing"] = False
        elif level >= 2:
            content["requires_typing"] = True
        task_data["content"] = content
        return task_data

    @staticmethod
    def filter_open_answer_questions_for_level(
        questions: List[Dict[str, Any]],
        level: int,
    ) -> List[Dict[str, Any]]:
        """Фильтрует вопросы open_answer по уровню сложности, сохраняя _original_question_index."""
        if not isinstance(questions, list) or not questions:
            return []
        try:
            normalized_level = max(1, int(level))
        except Exception:
            normalized_level = 1

        indexed_questions: List[Dict[str, Any]] = []
        for idx, q in enumerate(questions):
            if not isinstance(q, dict):
                continue
            q_copy = copy.deepcopy(q)
            if q_copy.get("_original_question_index") is None:
                raw_orig = q_copy.get("_partial_retry_original_index")
                q_copy["_original_question_index"] = int(raw_orig) if raw_orig is not None else idx
            indexed_questions.append(q_copy)

        if not indexed_questions:
            return []

        filtered_questions: List[Dict[str, Any]] = []
        for q_copy in indexed_questions:
            q_levels = q_copy.get("levels")
            if not isinstance(q_levels, list) or len(q_levels) == 0:
                filtered_questions.append(q_copy)
            else:
                try:
                    parsed_levels = [int(lvl) for lvl in q_levels]
                except Exception:
                    parsed_levels = []
                if not parsed_levels or normalized_level in parsed_levels:
                    filtered_questions.append(q_copy)

        if not filtered_questions:
            candidates = []
            for q_copy in indexed_questions:
                q_levels = q_copy.get("levels") or [1]
                try:
                    min_lvl = min(int(lvl) for lvl in q_levels)
                except Exception:
                    min_lvl = 1
                if min_lvl <= normalized_level:
                    candidates.append(q_copy)
            filtered_questions = candidates or [indexed_questions[0]]

        return filtered_questions

    @classmethod
    def sync_open_answer_key_for_level(
        cls,
        answer_key: Optional[Dict[str, Any]],
        level: int,
    ) -> Dict[str, Any]:
        """Синхронизирует answer_key['questions'] с фильтрацией по уровню сложности."""
        if not isinstance(answer_key, dict):
            return {}
        synced = copy.deepcopy(answer_key)
        ak_questions = synced.get("questions")
        if isinstance(ak_questions, list) and len(ak_questions) > 0:
            filtered = cls.filter_open_answer_questions_for_level(ak_questions, level)
            synced["questions"] = filtered
            if filtered:
                first_q = filtered[0]
                if "reference_answer" in first_q:
                    synced["reference_answer"] = first_q.get("reference_answer", "")
                if "keywords" in first_q:
                    synced["keywords"] = first_q.get("keywords", [])
                if "sequence_matters" in first_q:
                    synced["sequence_matters"] = first_q.get("sequence_matters", False)
        return synced

    def _enhance_open_answer_task(self, task_data: Dict[str, Any], level: int) -> Dict[str, Any]:
        content = task_data.get("content", {})
        if not isinstance(content, dict):
            content = {}
        questions = content.get("questions")
        has_reference = bool(str(content.get("reference_answer") or "").strip())
        if isinstance(questions, list) and len(questions) > 0:
            filtered_questions = self.filter_open_answer_questions_for_level(questions, level)
            content["questions"] = filtered_questions

            first_q = filtered_questions[0]
            first_text = first_q.get("question") or ""
            content["question"] = first_text
            content["prompt"] = first_text
            content["reference_answer"] = first_q.get("reference_answer", "")
            content["keywords"] = first_q.get("keywords", [])
            content["sequence_matters"] = first_q.get("sequence_matters", False)
            if "hint" in first_q:
                content["hint"] = first_q.get("hint")
            if "max_length" in first_q:
                content["max_length"] = first_q.get("max_length")
            has_reference = any(
                isinstance(q, dict) and bool(str(q.get("reference_answer") or "").strip())
                for q in filtered_questions
            )

        content["interaction_mode"] = "flashcard" if (int(level) == 1 and has_reference) else "text_input"
        task_data["content"] = content
        return task_data

    def _should_use_draw_instead_of_click(self, task_data: Dict[str, Any]) -> bool:
        content = task_data.get("content", {})
        annotations = content.get("annotations", [])
        for annotation in annotations:
            annotation_type = annotation.get("type", "")
            shape = annotation.get("shape", "")
            if annotation_type == "freehand" or shape == "freehand":
                return True
        return False

    def get_initial_level(self, task_data: Dict[str, Any]) -> int:
        default_level = task_data.get("settings", {}).get("difficulty", 1)
        task_type, subtype = self._resolve_task_identity(task_data=task_data)
        available_levels = self.get_available_levels(task_type, task_data=task_data, subtype=subtype)
        return self.normalize_requested_level(default_level, available_levels)
