"""
Calendar Service - Главный сервис календаря обучения.

Оркестрирует:
- HealthScoreService
- SchedulerService
- NotificationService

Предоставляет единый интерфейс для:
- Получения плана на день
- Управления сессиями
- Настройки расписания
- Работы с комплексами (освоение, заморозка)
"""

import json
import logging
import os
import re
from copy import deepcopy
from datetime import datetime, date, timedelta
from pathlib import Path
from typing import List, Optional, Dict, Any, Tuple, TYPE_CHECKING

from persistence.hosted_calendar_repository import HostedCalendarRepository
from persistence.postgres import PostgresUnavailableError
from services.hosted_shadow_fallback import HostedShadowFallbackMixin
from .models import (
    ComplexProgress,
    TaskAttempt,
    Session,
    UserCalendarSettings,
    Notification,
    ScheduledTask,
    DailyPlan,
    DayPlan,
    HealthSummary,
    ActivityDay,
    ComplexStatus,
    SessionType,
    ScheduleMode,
    DayStatus,
)
from .health_score_service import HealthScoreService
from .scheduler_service import SchedulerService
from .notification_service import NotificationService

_RAW_ID_RE = re.compile(
    r"^(?:[0-9a-f]{24}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$",
    re.IGNORECASE,
)


def _safe_complex_display_name(value: Any, fallback: str = "Комплекс") -> str:
    text = str(value or "").strip()
    if not text or _RAW_ID_RE.match(text):
        return fallback
    return text

if TYPE_CHECKING:
    from persistence.runtime import PersistenceRuntimeSettings


def _is_hosted_runtime() -> bool:
    return str(os.environ.get("ACTRA_RUNTIME_MODE") or "").strip().lower() == "hosted_web"


def _resolve_calendar_user_id(user_id: Optional[str], legacy_default: str = "default_user") -> str:
    normalized = str(user_id or "").strip()
    if normalized:
        return normalized
    if _is_hosted_runtime():
        raise ValueError("user_id_required_in_hosted_runtime")
    return legacy_default


def _normalize_activity_entry(raw: Any) -> Dict[str, Any]:
    """Normalize any persisted activity payload to the unified dict contract."""
    base: Dict[str, Any] = {
        "tasks_attempted": 0,
        "tasks_solved": 0,
        "seconds_spent": 0,
        "completion_percent": 0,
        "session_ids": [],
        "streak_active": False,
        "rest_day": False,
        "microcards_reviews": 0,
        "microcards_correct": 0,
        "microcards_seconds_spent": 0,
        "microcards_pair_match_reviews": 0,
        "microcards_pair_match_perfect": 0,
        "activity_attempts_total": 0,
        "activity_success_total": 0,
        "activity_seconds_spent_total": 0,
        "activity_sources": {
            "tasks": {"attempts": 0, "successes": 0, "seconds_spent": 0},
            "microcards": {"attempts": 0, "successes": 0, "seconds_spent": 0},
        },
    }

    if isinstance(raw, dict):
        base.update(raw)
    elif isinstance(raw, (int, float)):
        # Legacy numeric entries are treated as invalid payloads and sanitized to defaults.
        # completion_percent intentionally stays at 0 for these records.
        pass

    for key in (
        "tasks_attempted",
        "tasks_solved",
        "seconds_spent",
        "microcards_reviews",
        "microcards_correct",
        "microcards_seconds_spent",
        "microcards_pair_match_reviews",
        "microcards_pair_match_perfect",
    ):
        try:
            base[key] = int(base.get(key, 0) or 0)
        except Exception:
            base[key] = 0
        if base[key] < 0:
            base[key] = 0

    try:
        base["completion_percent"] = int(base.get("completion_percent", 0) or 0)
    except Exception:
        base["completion_percent"] = 0
    if base["completion_percent"] < 0:
        base["completion_percent"] = 0

    session_ids = base.get("session_ids", [])
    if not isinstance(session_ids, list):
        session_ids = []
    base["session_ids"] = session_ids
    base["streak_active"] = bool(base.get("streak_active", False))
    base["rest_day"] = bool(base.get("rest_day", False))

    tasks_attempted = int(base.get("tasks_attempted", 0) or 0)
    tasks_solved = int(base.get("tasks_solved", 0) or 0)
    tasks_seconds_spent = int(base.get("seconds_spent", 0) or 0)
    microcards_reviews = int(base.get("microcards_reviews", 0) or 0)
    microcards_correct = int(base.get("microcards_correct", 0) or 0)
    microcards_seconds_spent = int(base.get("microcards_seconds_spent", 0) or 0)

    # Keep mixed totals/source breakdown deterministic and derived from primitive counters.
    base["activity_attempts_total"] = tasks_attempted + microcards_reviews
    base["activity_success_total"] = tasks_solved + microcards_correct
    base["activity_seconds_spent_total"] = tasks_seconds_spent + microcards_seconds_spent
    base["activity_sources"] = {
        "tasks": {
            "attempts": tasks_attempted,
            "successes": tasks_solved,
            "seconds_spent": tasks_seconds_spent,
        },
        "microcards": {
            "attempts": microcards_reviews,
            "successes": microcards_correct,
            "seconds_spent": microcards_seconds_spent,
        },
    }

    return base


def _empty_activity_entry() -> Dict[str, Any]:
    """Create a normalized activity entry with additive M2 fields present."""
    return _normalize_activity_entry({})


class CalendarService(HostedShadowFallbackMixin):
    _hosted_schema_ready = False
    """Главный сервис календаря."""
    
    def __init__(
        self,
        data_dir: str,
        user_id: Optional[str] = None,
        use_fsrs: bool = False,
        persistence_settings: Optional['PersistenceRuntimeSettings'] = None,
    ):
        """
        Инициализация сервиса.
        
        Args:
            data_dir: Директория с данными
            user_id: ID пользователя
            use_fsrs: Использовать FSRS модель (Stage 2)
        """
        self.data_dir = Path(data_dir)
        self.user_id = _resolve_calendar_user_id(user_id)
        self.logger = logging.getLogger(self.__class__.__name__)
        self.persistence_settings = persistence_settings
        self._calendar_repository: Optional[HostedCalendarRepository] = None
        self._storage_ready = not _is_hosted_runtime()
        self._last_hosted_persistence_error: Optional[Exception] = None
        self._init_hosted_shadow_fallback_state()
        
        # Инициализируем под-сервисы
        self.health_service = HealthScoreService(use_fsrs=use_fsrs)
        self.scheduler_service = SchedulerService(self.health_service)
        self.notification_service = NotificationService(self.health_service)
        
        # Пути к файлам данных
        self.calendar_dir = self.data_dir / "user_calendar" / self.user_id
        self.calendar_dir.mkdir(parents=True, exist_ok=True)
        
        self.settings_path = self.calendar_dir / "settings.json"
        self.progress_path = self.calendar_dir / "progress.json"
        self.sessions_path = self.calendar_dir / "sessions.json"
        self.activity_path = self.calendar_dir / "activity.json"
        self.notifications_path = self.calendar_dir / "notifications.json"
        self.rest_days_path = self.calendar_dir / "rest_days.json"

    @property
    def hosted_storage_ready(self) -> bool:
        return bool(self._storage_ready)

    def ensure_hosted_persistence_ready(self) -> None:
        if not _is_hosted_runtime():
            self._storage_ready = True
            self._last_hosted_persistence_error = None
            return
        if self._storage_ready:
            return
        try:
            if not self.__class__._hosted_schema_ready:
                self._get_calendar_repository().ensure_schema()
                self.__class__._hosted_schema_ready = True
            self._storage_ready = True
            self._last_hosted_persistence_error = None
        except PostgresUnavailableError as exc:
            self._last_hosted_persistence_error = exc
            self._storage_ready = False
            if not self.hosted_shadow_fallback_active:
                self._log_shadow_read_fallback("calendar.ensure_hosted_persistence_ready", exc)
            else:
                self._shadow_fallback_active = True

    def _note_hosted_shadow_read_fallback(self, operation: str, exc: Exception) -> None:
        self._last_hosted_persistence_error = exc
        self._storage_ready = False
        if not self.hosted_shadow_fallback_active:
            self._log_shadow_read_fallback(operation, exc)
        else:
            self._shadow_fallback_active = True

    def _get_calendar_repository(self) -> HostedCalendarRepository:
        if self._calendar_repository is None:
            if self.persistence_settings is None:
                raise RuntimeError("hosted_calendar_repository_requires_persistence_settings")
            self._calendar_repository = HostedCalendarRepository(self.persistence_settings.postgres_dsn)
        return self._calendar_repository
    
    def switch_user(self, user_id: Optional[str]) -> None:
        """
        Переключить пользователя: обновить user_id и все пути к файлам.
        
        Args:
            user_id: Новый ID пользователя
        """
        resolved_user_id = _resolve_calendar_user_id(user_id)
        self.user_id = resolved_user_id
        self.calendar_dir = self.data_dir / "user_calendar" / resolved_user_id
        self.calendar_dir.mkdir(parents=True, exist_ok=True)
        
        self.settings_path = self.calendar_dir / "settings.json"
        self.progress_path = self.calendar_dir / "progress.json"
        self.sessions_path = self.calendar_dir / "sessions.json"
        self.activity_path = self.calendar_dir / "activity.json"
        self.notifications_path = self.calendar_dir / "notifications.json"
        self.rest_days_path = self.calendar_dir / "rest_days.json"
        
        self.logger.info("Switched calendar user to: %s", resolved_user_id)

    def _calendar_doc_kind_for_path(self, path: Path) -> Optional[str]:
        mapping = {
            self.settings_path.resolve(): "settings",
            self.progress_path.resolve(): "progress",
            self.sessions_path.resolve(): "sessions",
            self.activity_path.resolve(): "activity",
            self.notifications_path.resolve(): "notifications",
            self.rest_days_path.resolve(): "rest_days",
        }
        try:
            return mapping.get(path.resolve())
        except Exception:
            return None

    def _read_json_shadow(self, path: Path, default: Any = None) -> Any:
        if not path.exists():
            return deepcopy(default) if default is not None else {}
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            self.logger.error(f"Error loading {path}: {e}")
            return deepcopy(default) if default is not None else {}

    def _write_json_shadow(self, path: Path, data: Any) -> bool:
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            with open(path, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            return True
        except Exception as e:
            self.logger.error(f"Error saving {path}: {e}")
            return False
    
    # =========================================================================
    # DATA LOADING / SAVING
    # =========================================================================
    
    def _load_json(self, path: Path, default: Any = None) -> Any:
        """Загрузить JSON файл."""
        doc_kind = self._calendar_doc_kind_for_path(path)
        if _is_hosted_runtime() and doc_kind:
            self.ensure_hosted_persistence_ready()
            if not self.hosted_storage_ready:
                fallback_reason = self._last_hosted_persistence_error or RuntimeError("postgres_unavailable")
                self._guard_shadow_read_fallback(f"calendar.load_{doc_kind}", fallback_reason)
            try:
                repository = self._get_calendar_repository()
                payload = repository.get_document(self.user_id, doc_kind)
                if payload is None:
                    return deepcopy(default) if default is not None else {}
                return payload
            except PostgresUnavailableError as exc:
                self._note_hosted_shadow_read_fallback(f"calendar.load_{doc_kind}", exc)
                self._guard_shadow_read_fallback(f"calendar.load_{doc_kind}", exc)

        if not path.exists():
            return default if default is not None else {}
        try:
            with open(path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            self.logger.error(f"Error loading {path}: {e}")
            return default if default is not None else {}
    
    def _save_json(self, path: Path, data: Any) -> bool:
        """Сохранить JSON файл."""
        doc_kind = self._calendar_doc_kind_for_path(path)
        if _is_hosted_runtime() and doc_kind:
            try:
                self.ensure_hosted_persistence_ready()
                if self.hosted_storage_ready:
                    self._get_calendar_repository().write_document(
                        self.user_id,
                        doc_kind,
                        data,
                        updated_at=datetime.utcnow().isoformat() + "Z",
                    )
                    return True
                else:
                    fallback_reason = self._last_hosted_persistence_error or RuntimeError("postgres_unavailable")
                    self._guard_shadow_write_fallback(f"calendar.save_{doc_kind}", fallback_reason)
            except Exception as e:
                if isinstance(e, PostgresUnavailableError):
                    try:
                        self._guard_shadow_write_fallback(f"calendar.save_{doc_kind}", e)
                    except Exception:
                        pass
                self.logger.error(f"Error saving hosted calendar document {doc_kind}: {e}")
                if not self.hosted_shadow_write_fallback_enabled:
                    return False

        try:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
            return True
        except Exception as e:
            self.logger.error(f"Error saving {path}: {e}")
            return False

    def _activity_date_from_microcards_review_event(self, review_event: Dict[str, Any]) -> date:
        """
        Convert microcards review_event timestamp to local calendar date.

        Semantics:
        - preferred source: review_event["reviewed_at"] (ISO8601, usually UTC with 'Z')
        - bucket into local machine date to match CalendarService date.today() semantics
        - fallback: date.today() if timestamp is missing/corrupted
        """
        reviewed_at_raw = ""
        if isinstance(review_event, dict):
            reviewed_at_raw = str(review_event.get("reviewed_at") or "").strip()

        if reviewed_at_raw:
            try:
                parsed = datetime.fromisoformat(reviewed_at_raw.replace("Z", "+00:00"))
                if parsed.tzinfo is None:
                    return parsed.date()
                return parsed.astimezone().date()
            except Exception:
                self.logger.warning(
                    "record_microcards_review: invalid reviewed_at for user_id=%s value=%r",
                    self.user_id,
                    reviewed_at_raw,
                )

        return date.today()

    def _apply_activity_streak_for_date(
        self,
        *,
        settings: UserCalendarSettings,
        activity: Dict[str, Any],
        activity_date: date,
    ) -> Dict[str, Any]:
        """
        Shared streak update helper for activity-producing flows.

        Keeps current completion-session streak behavior for tasks and is reused by
        microcards live integration (M3).
        """
        day_iso = activity_date.isoformat()
        activity[day_iso] = _normalize_activity_entry(activity.get(day_iso, {}))

        streak_changed = False
        if settings.last_activity_date != activity_date:
            if settings.last_activity_date == activity_date - timedelta(days=1):
                settings.streak_days += 1
            elif settings.last_activity_date is None:
                settings.streak_days = 1
            else:
                # Пропуск > 1 дня — сбрасываем streak
                settings.streak_days = 1

            settings.last_activity_date = activity_date
            streak_changed = True
            self.save_settings(settings)

        # Day is considered active for streak semantics when this helper is called.
        activity[day_iso]["streak_active"] = True
        activity[day_iso] = _normalize_activity_entry(activity[day_iso])

        return {
            "success": True,
            "activity_date": day_iso,
            "streak_days": settings.streak_days,
            "streak_changed": streak_changed,
        }

    def get_settings(self) -> UserCalendarSettings:
        """Получить настройки календаря."""
        data = self._load_json(self.settings_path)
        if not data:
            # Создаём настройки по умолчанию
            settings = UserCalendarSettings(user_id=self.user_id)
            self.save_settings(settings)
            return settings
        settings = UserCalendarSettings.from_dict(data)
        if settings.user_id != self.user_id:
            settings.user_id = self.user_id
            self.save_settings(settings)
        return settings
    
    def save_settings(self, settings: UserCalendarSettings) -> bool:
        """Сохранить настройки."""
        settings.updated_at = datetime.now()
        return self._save_json(self.settings_path, settings.to_dict())
    
    def get_all_progress(self) -> List[ComplexProgress]:
        """Получить прогресс по всем комплексам."""
        data = self._load_json(self.progress_path, [])
        return [ComplexProgress.from_dict(p) for p in data]
    
    def save_all_progress(self, progress_list: List[ComplexProgress]) -> bool:
        """Сохранить весь прогресс."""
        return self._save_json(
            self.progress_path,
            [p.to_dict() for p in progress_list]
        )
    
    def get_complex_progress(self, complex_id: str) -> Optional[ComplexProgress]:
        """Получить прогресс по конкретному комплексу."""
        all_progress = self.get_all_progress()
        for p in all_progress:
            if p.complex_id == complex_id:
                return p
        return None
    
    def save_complex_progress(self, progress: ComplexProgress) -> bool:
        """Сохранить прогресс по комплексу."""
        all_progress = self.get_all_progress()
        
        # Обновляем или добавляем
        found = False
        for i, p in enumerate(all_progress):
            if p.complex_id == progress.complex_id:
                all_progress[i] = progress
                found = True
                break
        
        if not found:
            all_progress.append(progress)
        
        return self.save_all_progress(all_progress)
    
    def get_activity_history(self, days: int = 30) -> Dict[str, Any]:
        """
        Получить историю активности.
        
        Returns:
            Dict с форматом:
            {
                "2025-01-24": {
                    "tasks_attempted": int,
                    "tasks_solved": int,
                    "seconds_spent": int,
                    "completion_percent": int,
                    "session_ids": List[str],
                    "streak_active": bool,
                    "rest_day": bool
                }
            }
        """
        raw_data = self._load_json(self.activity_path, {})
        if not isinstance(raw_data, dict):
            return {}

        normalized: Dict[str, Dict[str, Any]] = {}
        for date_iso, day_data in raw_data.items():
            normalized[str(date_iso)] = _normalize_activity_entry(day_data)

        return normalized
    
    def save_activity(self, activity_date: date, completion_percent: int) -> bool:
        """
        Сохранить активность за день.
        
        Args:
            activity_date: Дата активности
            completion_percent: Процент выполнения (0-200)
            
        Returns:
            bool: True если успешно
        """
        data = self._load_json(self.activity_path, {})
        date_iso = activity_date.isoformat()
        
        # Гарантируем что запись существует и это словарь
        if date_iso not in data:
            data[date_iso] = _empty_activity_entry()
        elif not isinstance(data[date_iso], dict):
            # МИГРАЦИЯ: старые данные (число)
            data[date_iso] = _normalize_activity_entry(data[date_iso])
        else:
            data[date_iso] = _normalize_activity_entry(data[date_iso])
        
        # Обновляем completion_percent
        data[date_iso]["completion_percent"] = max(0, min(completion_percent, 200))
        data[date_iso] = _normalize_activity_entry(data[date_iso])
        
        return self._save_json(self.activity_path, data)
    
    def get_rest_days(self) -> Dict[str, Any]:
        """Получить список выходных дней."""
        return self._load_json(self.rest_days_path, default={})
    
    def mark_rest_day(self, date_str: str, reason: str = "manual") -> bool:
        """
        Отметить день как выходной.
        
        Args:
            date_str: Дата в формате ISO (YYYY-MM-DD)
            reason: Причина ("manual", "auto_suggestion")
        
        Returns:
            bool: Успешность операции
        """
        rest_days = self.get_rest_days()
        rest_days[date_str] = {
            "marked_by_user": True,
            "reason": reason,
            "marked_at": datetime.now().isoformat()
        }
        return self._save_json(self.rest_days_path, rest_days)
    
    def unmark_rest_day(self, date_str: str) -> bool:
        """Снять отметку выходного дня."""
        rest_days = self.get_rest_days()
        if date_str in rest_days:
            del rest_days[date_str]
            return self._save_json(self.rest_days_path, rest_days)
        return False
    
    def is_rest_day(self, date_str: str) -> bool:
        """Проверить, является ли день выходным."""
        rest_days = self.get_rest_days()
        return date_str in rest_days
    
    # =========================================================================
    # MAIN API: TODAY'S PLAN
    # =========================================================================
    
    def get_today_plan(
        self,
        task_pool: Dict[str, List[Dict[str, Any]]],
        current_complex: Optional[Dict[str, Any]] = None,
        complex_names: Optional[Dict[str, str]] = None
    ) -> Dict[str, Any]:
        """
        Получить полный план на сегодня.
        
        Args:
            task_pool: Пул задач {complex_id: [tasks]}
            current_complex: Текущий изучаемый комплекс
            complex_names: Словарь названий комплексов
            
        Returns:
            dict: {
                "daily_plan": DailyPlan,
                "notifications": List[Notification],
                "streak_info": {...},
                "health_summary": HealthSummary,
                "schedule_strip": List[DayPlan]
            }
        """
        settings = self.get_settings()
        all_progress = self.get_all_progress()
        activity = self.get_activity_history()
        complex_names = complex_names or {}
        
        # Обновляем HealthScore для всех комплексов (сохраняем только при изменениях)
        old_scores = {p.complex_id: p.health_score for p in all_progress}
        for progress in all_progress:
            self.health_service.update_progress_health(progress)
        new_scores = {p.complex_id: p.health_score for p in all_progress}
        if old_scores != new_scores:
            self.save_all_progress(all_progress)
        
        # Проверяем пропуск вчера (но адаптируем только один раз)
        yesterday = (date.today() - timedelta(days=1)).isoformat()
        already_adapted_today = settings.last_adapted_date == date.today()
        last_activity_date = settings.last_activity_date
        is_adapted = (
            yesterday not in activity
            and last_activity_date is not None
            and last_activity_date < date.today()
            and not already_adapted_today
        )
        
        if is_adapted:
            # Пересчитываем план после пропуска (один раз)
            daily_plan = self.scheduler_service.recalculate_on_miss(
                user_id=self.user_id,
                missed_date=date.today() - timedelta(days=1),
                all_progress=all_progress,
                task_pool=task_pool,
                available_minutes=settings.daily_time_limit_minutes
            )
            # Сбрасываем streak и запоминаем дату адаптации
            settings.streak_days = 0
            settings.last_adapted_date = date.today()
            self.save_settings(settings)
        else:
            # Обычный план
            daily_plan = self.scheduler_service.build_daily_plan(
                user_id=self.user_id,
                available_minutes=settings.daily_time_limit_minutes,
                all_progress=all_progress,
                task_pool=task_pool,
                current_complex=current_complex,
            )
        
        # Логируем ключевые метрики построения плана
        try:
            self.logger.info(
                "Daily plan built",
                extra={
                    "user_id": self.user_id,
                    "is_adapted": is_adapted,
                    "daily_mix_count": len(daily_plan.daily_mix),
                    "daily_mix_minutes": daily_plan.daily_mix_estimated_minutes,
                    "main_focus_tasks_count": daily_plan.main_focus_tasks_count,
                    "available_minutes": settings.daily_time_limit_minutes,
                    "progress_items": len(all_progress),
                },
            )
        except Exception:
            # Не прерываем ответ из-за проблем логирования
            pass
        
        # ИСПРАВЛЕНИЕ 6.4.4: Получаем последнюю сессию за сегодня
        # для проверки расхождения по времени в generate_notifications()
        sessions_data = self._load_json(self.sessions_path, [])
        recent_session = None
        today_iso = date.today().isoformat()
        for s in sessions_data:
            s_date = s.get("started_at", "")[:10]
            if s_date == today_iso:
                recent_session = Session.from_dict(s)
        
        # Генерируем уведомления с передачей recent_session для проверки времени
        notifications = self.notification_service.generate_notifications(
            user_id=self.user_id,
            settings=settings,
            all_progress=all_progress,
            recent_session=recent_session,
            complex_names=complex_names,
        )
        
        # ИСПРАВЛЕНИЕ 6.4.3: Отфильтровываем закрытые уведомления
        # перед отправкой клиенту
        dismissed_data = self._load_json(self.notifications_path, {})
        dismissed_ids = dismissed_data.get("dismissed", [])
        notifications = [
            n for n in notifications
            if n.notification_id not in dismissed_ids
        ]
        
        # Добавляем сообщение о пропуске если нужно
        if is_adapted:
            missed_notification = self.notification_service.generate_missed_day_message(
                user_id=self.user_id,
                missed_date=date.today() - timedelta(days=1),
                settings=settings,
            )
            notifications.insert(0, missed_notification)
        
        # Здоровье памяти
        health_summary = self._build_health_summary(all_progress, complex_names)
        
        # Лента расписания
        rest_days = self.get_rest_days()
        schedule_strip = self.scheduler_service.build_schedule_strip(
            user_id=self.user_id,
            days_count=7,
            schedule_mode=settings.schedule_mode.value,
            activity_history=activity,
            available_minutes=settings.daily_time_limit_minutes,
            all_progress=all_progress,
            task_pool=task_pool,
            rest_days=rest_days,
            complex_names=complex_names,
        )
        
        return {
            "daily_plan": daily_plan.to_dict(),
            "notifications": [n.to_dict() for n in notifications],
            "streak_info": {
                "days": settings.streak_days,
                "mode": settings.schedule_mode.value,
                "last_activity": settings.last_activity_date.isoformat() if settings.last_activity_date else None,
            },
            "health_summary": health_summary.to_dict(),
            "schedule_strip": [d.to_dict() for d in schedule_strip],
            "settings": settings.to_dict(),
            "is_adapted": is_adapted,
            "rest_days": rest_days,
        }
    
    def _build_health_summary(
        self,
        all_progress: List[ComplexProgress],
        complex_names: Dict[str, str]
    ) -> HealthSummary:
        """Построить сводку по здоровью памяти."""
        active_progress = [
            p for p in all_progress
            if p.status in (
                ComplexStatus.IN_PROGRESS,
                ComplexStatus.MASTERED,
                ComplexStatus.FROZEN,
            )
            and p.complex_id not in ("daily_mix", "study", "new_material")
        ]

        known_complex_ids = set(complex_names.keys())
        if known_complex_ids:
            active_progress = [
                p for p in active_progress
                if p.complex_id in known_complex_ids
            ]
        
        if not active_progress:
            return HealthSummary(overall_health=1.0, active_count=0, has_data=False)
        
        # Средний HealthScore
        overall = sum(p.health_score for p in active_progress) / len(active_progress)
        
        # Список комплексов
        complexes = []
        critical_count = 0
        now = datetime.now()
        
        for p in sorted(active_progress, key=lambda x: x.health_score):
            # Фильтрация: скрываем синтетические комплексы
            name = _safe_complex_display_name(
                complex_names.get(p.complex_id),
                f"Комплекс {len(complexes) + 1}",
            )
            
            # Формируем сообщение о здоровье
            health_msg = self.health_service.format_health_message(name, p.health_score)
            
            active_plan = p.active_stage_plan if isinstance(getattr(p, "active_stage_plan", None), dict) else None
            weak_items = getattr(p, "weak_items", None) or {}
            complexes.append({
                "complex_id": p.complex_id,
                "name": name,
                "health_score": p.health_score,
                "health_percent": int(p.health_score * 100),
                "status": p.status.value,
                "is_critical": self.health_service.is_critical(p.health_score),
                # Добавляем поля сообщения
                "message": health_msg["message"],
                "recovery_time": health_msg["recovery_time"],
                "hint_title": health_msg["title"],
                # Важно для фронтенда: когда разморозится
                "frozen_until": p.frozen_until.isoformat() if p.frozen_until else None,
                # LTM-2A/2B прогрессия ступеней и поэлементной памяти
                "unlocked_tier": int(getattr(p, "unlocked_tier", 0) or 0),
                "flawless_gold": bool(getattr(p, "flawless_gold", False)),
                "current_stage": int(getattr(p, "current_stage", 1) or 1),
                "weak_items_count": len(weak_items) if isinstance(weak_items, dict) else 0,
                "weak_task_refs": sorted(str(k) for k in weak_items.keys()) if isinstance(weak_items, dict) else [],
                "active_stage_plan": {
                    "stage": int(active_plan.get("stage") or 1),
                    "sprints_completed": int(active_plan.get("sprints_completed") or 0),
                    "sprint_total_estimate": int(active_plan.get("sprint_total_estimate") or 1),
                    "completed_count": len(active_plan.get("completed_item_keys") or []),
                    "total_count": len(active_plan.get("ordered_item_keys") or []),
                } if active_plan else None,
                "sprint_preferences": dict(getattr(p, "sprint_preferences", None) or {}),
            })
            if self.health_service.is_critical(p.health_score):
                critical_count += 1
        
        return HealthSummary(
            overall_health=overall,
            complexes=complexes,
            critical_count=critical_count,
            active_count=len(complexes),
            has_data=bool(complexes),
        )
    
    # =========================================================================
    # SETTINGS MANAGEMENT
    # =========================================================================
    
    def update_time_limit(self, minutes: int) -> Dict[str, Any]:
        """
        Обновить лимит времени.
        
        Args:
            minutes: Новый лимит (обычно 20, 30 или 45)
            
        Returns:
            dict: Обновлённые настройки
        """
        try:
            normalized_minutes = int(minutes)
        except Exception as exc:
            raise ValueError("invalid_daily_time_limit_minutes") from exc

        if normalized_minutes not in (20, 30, 45):
            raise ValueError("invalid_daily_time_limit_minutes")

        settings = self.get_settings()
        settings.daily_time_limit_minutes = normalized_minutes
        settings.suggested_time_update = None  # Сбрасываем предложение
        self.save_settings(settings)
        
        return {"success": True, "settings": settings.to_dict()}
    
    def switch_schedule_mode(self, mode: str) -> Dict[str, Any]:
        """
        Переключить режим расписания.
        
        Args:
            mode: "daily" или "flexible"
            
        Returns:
            dict: Обновлённые настройки
        """
        settings = self.get_settings()
        # Flexible mode removed: always keep daily
        settings.schedule_mode = ScheduleMode.DAILY
        self.save_settings(settings)
        
        return {"success": True, "settings": settings.to_dict()}
    
    # =========================================================================
    # SESSION MANAGEMENT
    # =========================================================================
    
    def start_session(
        self,
        session_type: str,
        complex_id: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Начать сессию обучения.
        
        Args:
            session_type: "daily_mix", "new_material", "unplanned"
            complex_id: ID комплекса (для new_material)
            
        Returns:
            dict: {session_id, tasks, ...}
        """
        settings = self.get_settings()
        
        session = Session(
            user_id=self.user_id,
            session_type=SessionType(session_type),
            target_time_minutes=settings.daily_time_limit_minutes,
            complex_id=complex_id,
        )
        
        # Сохраняем сессию
        sessions_data = self._load_json(self.sessions_path, [])
        sessions_data.append(session.to_dict())
        self._save_json(self.sessions_path, sessions_data)
        
        return {
            "session_id": session.session_id,
            "session_type": session_type,
            "started_at": session.started_at.isoformat(),
        }
    
    def complete_session(
        self,
        session_id: str,
        tasks_completed: int,
        active_time_seconds: int
    ) -> Dict[str, Any]:
        """
        Завершить сессию.
        
        Args:
            session_id: ID сессии
            tasks_completed: Количество выполненных задач
            active_time_seconds: Активное время в секундах
            
        Returns:
            dict: Результат с возможными уведомлениями
        """
        settings = self.get_settings()
        
        # Обновляем сессию
        sessions_data = self._load_json(self.sessions_path, [])
        session = None
        
        for s in sessions_data:
            if s.get("session_id") == session_id:
                s["ended_at"] = datetime.now().isoformat()
                s["tasks_completed"] = tasks_completed
                s["active_time_seconds"] = active_time_seconds
                session = Session.from_dict(s)
                break
        
        self._save_json(self.sessions_path, sessions_data)
        
        # Если сессия не найдена — не обновляем статистику
        if session is None:
            self.logger.warning("complete_session: session_id=%s not found", session_id)
            return {"success": False, "error": "session_not_found"}
        
        # Обновляем активность и streak
        today = date.today()
        activity = self.get_activity_history()
        today_iso = today.isoformat()
        
        # Гарантируем, что запись за сегодня существует и это словарь
        if today_iso not in activity:
            activity[today_iso] = _empty_activity_entry()
        elif not isinstance(activity[today_iso], dict):
            # МИГРАЦИЯ: если остались старые данные (число)
            old_completion = activity[today_iso]
            activity[today_iso] = _normalize_activity_entry(old_completion)
            self.logger.warning(
                f"Migrated old activity format for {self.user_id}",
                extra={"date": today_iso, "old_value": old_completion}
            )
        else:
            activity[today_iso] = _normalize_activity_entry(activity[today_iso])
        
        # Рассчитываем процент выполнения
        target_seconds = settings.daily_time_limit_minutes * 60
        completion = int((active_time_seconds / target_seconds) * 100) if target_seconds > 0 else 0
        
        # Обновляем completion_percent (не перезаписываем, обновляем максимум)
        activity[today_iso]["completion_percent"] = max(
            activity[today_iso]["completion_percent"],
            min(completion, 200)  # Max 200%
        )
        
        # NOTE: tasks_attempted, tasks_solved, seconds_spent обновляются в record_task_attempt.
        # complete_session отвечает только за completion_percent, session_ids и streak.
        
        # Добавляем session_id если его ещё нет
        if session_id not in activity[today_iso]["session_ids"]:
            activity[today_iso]["session_ids"].append(session_id)

        # M3: unified streak helper (tasks flow updates streak only on complete_session)
        activity[today_iso] = _normalize_activity_entry(activity[today_iso])
        self._apply_activity_streak_for_date(
            settings=settings,
            activity=activity,
            activity_date=today,
        )
        self._save_json(self.activity_path, activity)
        
        # ИСПРАВЛЕНИЕ 6.4.1: Пересчитаем здоровье для всех комплексов
        # после завершения сессии, чтобы уведомления отражали актуальное состояние
        all_progress = self.get_all_progress()
        for progress in all_progress:
            self.health_service.update_progress_health(progress)
        self.save_all_progress(all_progress)
        
        # Проверяем уведомление о времени
        notifications = []
        if session:
            time_notification = self.notification_service._check_time_discrepancy(
                self.user_id, settings, session
            )
            if time_notification:
                notifications.append(time_notification.to_dict())
        
        return {
            "success": True,
            "completion_percent": activity[today_iso]["completion_percent"],
            "streak_days": settings.streak_days,
            "notifications": notifications,
        }
    
    # =========================================================================
    # COMPLEX MANAGEMENT
    # =========================================================================
    
    def freeze_complex(
        self,
        complex_id: str,
        days: int = 30
    ) -> Dict[str, Any]:
        """
        Заморозить комплекс.
        
        Args:
            complex_id: ID комплекса
            days: На сколько дней (30, 60, 90)
            
        Returns:
            dict: Обновлённый прогресс
        """
        progress = self.get_complex_progress(complex_id)

        if not progress:
            return {"success": False, "error": "complex_not_active"}

        if progress.status != ComplexStatus.IN_PROGRESS:
            return {"success": False, "error": "complex_not_active"}
        
        progress.status = ComplexStatus.FROZEN
        progress.frozen_until = datetime.now() + timedelta(days=days)
        progress.updated_at = datetime.now()
        
        self.save_complex_progress(progress)
        
        return {"success": True, "progress": progress.to_dict()}
    
    def unfreeze_complex(self, complex_id: str) -> Dict[str, Any]:
        """Разморозить комплекс."""
        progress = self.get_complex_progress(complex_id)
        
        if not progress:
            return {"success": False, "error": "Complex not found"}

        if progress.status != ComplexStatus.FROZEN:
            return {"success": False, "error": "complex_not_frozen"}
        
        progress.status = ComplexStatus.IN_PROGRESS
        progress.frozen_until = None
        progress.updated_at = datetime.now()
        
        self.save_complex_progress(progress)
        
        return {"success": True, "progress": progress.to_dict()}
    
    def mark_complex_mastered(self, complex_id: str) -> Dict[str, Any]:
        """Отметить комплекс как освоенный."""
        progress = self.get_complex_progress(complex_id)
        
        if not progress:
            return {"success": False, "error": "Complex not found"}
        
        progress.status = ComplexStatus.MASTERED
        progress.updated_at = datetime.now()
        
        self.save_complex_progress(progress)
        
        return {"success": True, "progress": progress.to_dict()}
    
    # =========================================================================
    # ACTIVITY & HEATMAP
    # =========================================================================
    
    def get_activity_for_heatmap(self, days: int = 30) -> List[Dict[str, Any]]:
        """
        Получить данные для тепловой карты.
        
        Args:
            days: Количество дней
            
        Returns:
            List[ActivityDay]
        """
        activity = self.get_activity_history()
        rest_days = self.get_rest_days()
        settings = self.get_settings()
        target_minutes = settings.daily_time_limit_minutes
        today = date.today()
        result = []
        
        # Проверяем, была ли хоть какая-то активность (для определения пропусков)
        has_any_activity = False
        for day_data in activity.values():
            if isinstance(day_data, dict):
                normalized_day = _normalize_activity_entry(day_data)
                if (
                    int(normalized_day.get("activity_attempts_total", 0) or 0) > 0
                    or int(normalized_day.get("completion_percent", 0) or 0) > 0
                ):
                    has_any_activity = True
                    break
            elif isinstance(day_data, int) and day_data > 0:
                # Legacy compatibility (pre-normalized int completion payloads)
                # Note: get_activity_history() usually normalizes to dicts, but keep this guard.
                # Обратная совместимость со старым форматом (просто процент)
                has_any_activity = True
                break
        
        for i in range(days - 1, -1, -1):
            current_date = today - timedelta(days=i)
            date_iso = current_date.isoformat()
            
            raw_day_data = activity.get(date_iso, {})
            day_data = _normalize_activity_entry(raw_day_data)
            is_rest = date_iso in rest_days
            
            # Поддержка старого формата (int) и нового (dict)
            if isinstance(raw_day_data, dict):
                tasks_solved = day_data.get("tasks_solved", 0)
                tasks_attempted = day_data.get("tasks_attempted", 0)
                seconds_spent = day_data.get("seconds_spent", 0)
            else:
                # Старый формат: просто процент, конвертируем в примерные задачи
                legacy_completion = int(raw_day_data or 0)
                tasks_solved = legacy_completion // 20 if legacy_completion > 0 else 0
                tasks_attempted = tasks_solved
                seconds_spent = 0

            microcards_reviews = day_data.get("microcards_reviews", 0)
            microcards_correct = day_data.get("microcards_correct", 0)
            microcards_seconds_spent = day_data.get("microcards_seconds_spent", 0)
            microcards_pair_match_reviews = day_data.get("microcards_pair_match_reviews", 0)
            microcards_pair_match_perfect = day_data.get("microcards_pair_match_perfect", 0)
            activity_attempts_total = day_data.get("activity_attempts_total", tasks_attempted + microcards_reviews)
            activity_success_total = day_data.get("activity_success_total", tasks_solved + microcards_correct)
            activity_seconds_spent_total = day_data.get(
                "activity_seconds_spent_total",
                seconds_spent + microcards_seconds_spent,
            )
            activity_sources = day_data.get(
                "activity_sources",
                {
                    "tasks": {
                        "attempts": tasks_attempted,
                        "successes": tasks_solved,
                        "seconds_spent": seconds_spent,
                    },
                    "microcards": {
                        "attempts": microcards_reviews,
                        "successes": microcards_correct,
                        "seconds_spent": microcards_seconds_spent,
                    },
                },
            )
            
            # Используем сохранённый completion_percent (основан на времени);
            # если его нет или 0, а задачи решены — fallback на tasks_solved * 20
            if isinstance(raw_day_data, dict):
                stored_pct = day_data.get("completion_percent", 0)
                completion_percent = stored_pct if stored_pct > 0 else min(tasks_solved * 20, 200)
            else:
                completion_percent = min(tasks_solved * 20, 200)

            day_has_learning_activity = (activity_attempts_total > 0) or (completion_percent > 0)
            
            # Если нет ни одной активности в истории, не подсвечиваем дни как пропуски
            is_missed = (
                not day_has_learning_activity
                and current_date < today
                and not is_rest
                and has_any_activity
            )
            
            result.append(ActivityDay(
                date=current_date,
                completion_percent=completion_percent,
                is_missed=is_missed,
                is_today=current_date == today,
                is_future=current_date > today,
                is_rest_day=is_rest,
                tasks_solved=tasks_solved,
                tasks_attempted=tasks_attempted,
                seconds_spent=seconds_spent,
                target_minutes=target_minutes,
                microcards_reviews=microcards_reviews,
                microcards_correct=microcards_correct,
                microcards_seconds_spent=microcards_seconds_spent,
                microcards_pair_match_reviews=microcards_pair_match_reviews,
                microcards_pair_match_perfect=microcards_pair_match_perfect,
                activity_attempts_total=activity_attempts_total,
                activity_success_total=activity_success_total,
                activity_seconds_spent_total=activity_seconds_spent_total,
                activity_sources=activity_sources,
            ).to_dict())
        
        # Добавляем 1 будущий день
        result.append(ActivityDay(
            date=today + timedelta(days=1),
            completion_percent=0,
            is_missed=False,
            is_today=False,
            is_future=True,
            is_rest_day=False,
            tasks_solved=0,
            tasks_attempted=0,
            seconds_spent=0,
            target_minutes=target_minutes,
        ).to_dict())
        
        return result
    
    # =========================================================================
    # NOTIFICATION MANAGEMENT
    # =========================================================================
    
    def dismiss_notification(self, notification_id: str) -> Dict[str, Any]:
        """Закрыть уведомление."""
        # ИСПРАВЛЕНИЕ 6.4.3: Сохраняем dismissed_ids для фильтрации
        # при последующих вызовах get_today_plan()
        dismissed = self._load_json(self.notifications_path, {"dismissed": []})
        
        if notification_id not in dismissed["dismissed"]:
            dismissed["dismissed"].append(notification_id)
            self._save_json(self.notifications_path, dismissed)
        
        return {"success": True}
    
    # =========================================================================
    # TASK ATTEMPT RECORDING
    # =========================================================================
    
    def record_task_attempt(
        self,
        task_id: str,
        complex_id: str,
        user_grading: int,
        response_time_seconds: float,
        confidence_rating: Optional[int] = None,
        *,
        task_ref: Optional[str] = None,
        question_index: Optional[int] = None,
        is_retry: bool = False,
        session_id: Optional[str] = None,
        stage: Optional[int] = None,
        is_warmup: bool = False,
        session_mode: str = "legacy",
        recorded_at: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """
        Записать попытку выполнения задачи.

        Args:
            task_id: ID задачи
            complex_id: ID комплекса
            user_grading: 0 или 1
            response_time_seconds: Время ответа
            confidence_rating: Оценка уверенности 1-5 (Stage 2)
            task_ref: Канонический идентификатор задачи
            question_index: Индекс вопроса (для scattered-тестов)
            is_retry: True для Smart Retry внутри той же сессии
            session_id: ID активной сессии обучения
            stage: Текущая ступень/итерация (1..3)

        Returns:
            dict: Обновлённый прогресс комплекса
        """
        attempt = TaskAttempt(
            task_id=task_id,
            user_id=self.user_id,
            complex_id=complex_id,
            user_grading=user_grading,
            confidence_rating=confidence_rating,
            response_time_seconds=response_time_seconds,
        )

        # Обновляем прогресс комплекса
        progress = self.get_complex_progress(complex_id)

        if not progress:
            # Не создаём фантомный ComplexProgress для неизвестного комплекса —
            # запись попытки в activity всё равно произойдёт ниже, но прогресс
            # по комплексу появится только после явной регистрации.
            self.logger.warning(
                "record_task_attempt: no progress found for complex_id=%s, "
                "creating new progress record", complex_id
            )
            progress = ComplexProgress(
                complex_id=complex_id,
                user_id=self.user_id,
                status=ComplexStatus.IN_PROGRESS if user_grading == 1 else ComplexStatus.NEW,
            )
        elif progress.status == ComplexStatus.NEW and user_grading == 1:
            # Активация комплекса происходит после первой успешной попытки
            progress.status = ComplexStatus.IN_PROGRESS

        base_ref = str(task_ref or task_id).strip()
        item_key = (
            f"{base_ref}#q:{int(question_index)}"
            if question_index is not None
            else base_ref
        )
        raw_stage = stage if stage is not None else (progress.current_stage or 1)
        try:
            eff_stage = max(1, min(3, int(raw_stage)))
        except (TypeError, ValueError):
            eff_stage = 1
        now = recorded_at or datetime.now()
        norm_mode = str(session_mode or "legacy").strip().lower()

        progress.total_attempts += 1
        if user_grading == 1:
            progress.total_tasks_completed += 1
            if not is_warmup and norm_mode != "review":
                stage_bucket = progress.stage_completed_items.setdefault(str(eff_stage), [])
                if item_key not in stage_bucket:
                    stage_bucket.append(item_key)

        if is_warmup and not is_retry:
            progress.item_states[item_key] = self.health_service.update_item_state_srq(
                progress.item_states.get(item_key),
                success=(user_grading == 1),
                stage=eff_stage,
                is_warmup=True,
                now=now,
            )
            if user_grading == 1:
                if item_key in progress.weak_items:
                    weak_entry = progress.weak_items.get(item_key) or {}
                    streak = int(weak_entry.get("clean_first_attempt_streak", 0) or 0) + 1
                    if streak >= 2:
                        progress.weak_items.pop(item_key, None)
                    else:
                        weak_entry["clean_first_attempt_streak"] = streak
                        progress.weak_items[item_key] = weak_entry
            else:
                existing_weak = progress.weak_items.get(item_key)
                first_failed_at = (
                    existing_weak.get("first_failed_at")
                    if isinstance(existing_weak, dict) and existing_weak.get("first_failed_at")
                    else now.isoformat()
                )
                prev_fail_count = 0
                if isinstance(existing_weak, dict):
                    try:
                        prev_fail_count = int(existing_weak.get("fail_count", 0))
                    except (TypeError, ValueError):
                        prev_fail_count = 0
                progress.weak_items[item_key] = {
                    "task_ref": base_ref,
                    "question_index": int(question_index) if question_index is not None else None,
                    "fail_count": prev_fail_count + 1,
                    "stage": eff_stage,
                    "first_failed_at": first_failed_at,
                    "last_failed_at": now.isoformat(),
                    "last_failed_session_id": session_id,
                    "clean_first_attempt_streak": 0,
                }
            progress.last_reviewed_at = now
            item_r = self.health_service.calculate_complex_retrievability_from_items(
                progress, now=now
            )
            if item_r is not None:
                progress.health_score = item_r
            progress.updated_at = now
        elif not is_retry:
            progress.item_states[item_key] = self.health_service.update_item_state_srq(
                progress.item_states.get(item_key),
                success=(user_grading == 1),
                stage=eff_stage,
                is_warmup=False,
                now=now,
            )
            if user_grading == 1:
                if item_key not in progress.unique_mastered_items:
                    progress.unique_mastered_items.append(item_key)
                if item_key in progress.weak_items:
                    weak_entry = progress.weak_items.get(item_key) or {}
                    failed_session_id = weak_entry.get("last_failed_session_id")
                    different_session = (
                        session_id is None
                        or session_id != failed_session_id
                    )
                    later_calendar_date = False
                    raw_failed_at = weak_entry.get("last_failed_at")
                    if isinstance(raw_failed_at, str) and raw_failed_at.strip():
                        try:
                            later_calendar_date = (
                                datetime.fromisoformat(raw_failed_at).date() < now.date()
                            )
                        except (TypeError, ValueError):
                            later_calendar_date = False
                    if different_session or later_calendar_date:
                        progress.weak_items.pop(item_key, None)
            else:
                existing_weak = progress.weak_items.get(item_key)
                first_failed_at = (
                    existing_weak.get("first_failed_at")
                    if isinstance(existing_weak, dict) and existing_weak.get("first_failed_at")
                    else now.isoformat()
                )
                prev_fail_count = 0
                if isinstance(existing_weak, dict):
                    try:
                        prev_fail_count = int(existing_weak.get("fail_count", 0))
                    except (TypeError, ValueError):
                        prev_fail_count = 0
                progress.weak_items[item_key] = {
                    "task_ref": base_ref,
                    "question_index": int(question_index) if question_index is not None else None,
                    "fail_count": prev_fail_count + 1,
                    "stage": eff_stage,
                    "first_failed_at": first_failed_at,
                    "last_failed_at": now.isoformat(),
                    "last_failed_session_id": session_id,
                    "clean_first_attempt_streak": 0,
                }

            progress.recent_first_attempts.append(
                {
                    "item_key": item_key,
                    "user_grading": 1 if user_grading == 1 else 0,
                    "confidence_rating": confidence_rating,
                    "timestamp": now.isoformat(),
                    "session_id": session_id,
                    "stage": eff_stage,
                }
            )
            if len(progress.recent_first_attempts) > 20:
                progress.recent_first_attempts = progress.recent_first_attempts[-20:]

            window_entries = []
            if session_id is not None:
                window_entries = [
                    entry
                    for entry in progress.recent_first_attempts
                    if entry.get("session_id") == session_id
                ]
            if not window_entries:
                window_entries = list(progress.recent_first_attempts)

            window_attempts = [
                TaskAttempt(
                    task_id=str(entry.get("item_key") or task_id),
                    user_id=self.user_id,
                    complex_id=complex_id,
                    user_grading=1 if entry.get("user_grading") == 1 else 0,
                    confidence_rating=entry.get("confidence_rating"),
                    response_time_seconds=response_time_seconds,
                )
                for entry in window_entries
            ]

            progress.last_reviewed_at = now
            self.health_service.update_progress_health(progress, window_attempts)
        else:
            # Smart Retry внутри сессии не переписывает окно первичных попыток и weak_items.
            progress.last_reviewed_at = now
            progress.updated_at = now

        self.save_complex_progress(progress)

        # Обновляем активность за сегодня (инкрементально)
        # Сохраняем сырые данные: tasks_solved, tasks_attempted, seconds_spent
        today = date.today()
        activity = self.get_activity_history()
        today_iso = today.isoformat()

        # Получаем или создаём запись за сегодня (ВСЕГДА СЛОВАРЬ!)
        if today_iso not in activity:
            activity[today_iso] = _empty_activity_entry()
        elif not isinstance(activity[today_iso], dict):
            # МИГРАЦИЯ: если остались старые данные (число)
            old_completion = activity[today_iso]
            activity[today_iso] = _normalize_activity_entry(old_completion)
            self.logger.warning(
                f"Migrated old activity format for {self.user_id}",
                extra={"date": today_iso, "old_value": old_completion}
            )
        else:
            activity[today_iso] = _normalize_activity_entry(activity[today_iso])

        # Инкрементируем счётчики
        activity[today_iso]["tasks_attempted"] += 1
        if user_grading == 1:
            activity[today_iso]["tasks_solved"] += 1
        activity[today_iso]["seconds_spent"] += int(response_time_seconds)

        activity[today_iso] = _normalize_activity_entry(activity[today_iso])
        settings = self.get_settings()
        streak_meta = self._apply_activity_streak_for_date(
            settings=settings,
            activity=activity,
            activity_date=today,
        )
        self._save_json(self.activity_path, activity)

        return {
            "success": True,
            "attempt": attempt.to_dict(),
            "progress": progress.to_dict(),
            "activity_date": today_iso,
            "streak_days": streak_meta.get("streak_days", 0),
        }

    def _record_session_completion_activity(
        self,
        *,
        session_id: str,
        active_time_seconds: int,
        activity_date: date,
    ) -> None:
        today_iso = activity_date.isoformat()
        activity = self.get_activity_history()
        if today_iso not in activity:
            activity[today_iso] = _empty_activity_entry()
        elif not isinstance(activity[today_iso], dict):
            activity[today_iso] = _normalize_activity_entry(activity[today_iso])
        else:
            activity[today_iso] = _normalize_activity_entry(activity[today_iso])

        settings = self.get_settings()
        target_seconds = settings.daily_time_limit_minutes * 60
        completion = (
            int((active_time_seconds / target_seconds) * 100)
            if target_seconds > 0
            else 0
        )
        activity[today_iso]["completion_percent"] = max(
            activity[today_iso]["completion_percent"],
            min(completion, 200),
        )
        if session_id and session_id not in activity[today_iso]["session_ids"]:
            activity[today_iso]["session_ids"].append(session_id)

        activity[today_iso] = _normalize_activity_entry(activity[today_iso])
        self._apply_activity_streak_for_date(
            settings=settings,
            activity=activity,
            activity_date=activity_date,
        )
        self._save_json(self.activity_path, activity)

    def ensure_active_stage_plan(
        self,
        complex_id: str,
        stage_plan: Dict[str, Any],
        *,
        now: Optional[datetime] = None,
    ) -> ComplexProgress:
        """Сохранить или обновить план многозаходной ступени в ComplexProgress."""
        progress = self.get_complex_progress(complex_id)
        if not progress:
            progress = ComplexProgress(
                complex_id=complex_id,
                user_id=self.user_id,
                status=ComplexStatus.NEW,
            )

        ref_now = now or datetime.now()
        eff_stage = max(1, min(3, int(stage_plan.get("stage") or 1)))
        ordered_keys = [str(k) for k in (stage_plan.get("ordered_item_keys") or []) if k]
        sprint_total_est = max(1, int(stage_plan.get("sprint_total_estimate") or 1))
        existing = progress.active_stage_plan if isinstance(progress.active_stage_plan, dict) else None

        if existing and int(existing.get("stage") or 0) == eff_stage:
            updated_plan = dict(existing)
            if ordered_keys:
                updated_plan["ordered_item_keys"] = ordered_keys
            updated_plan["sprint_total_estimate"] = max(
                sprint_total_est,
                int(updated_plan.get("sprints_completed") or 0) + 1,
            )
        else:
            updated_plan = {
                "stage": eff_stage,
                "ordered_item_keys": ordered_keys,
                "completed_item_keys": [],
                "first_attempt_errors": 0,
                "first_attempt_total": 0,
                "sprints_completed": 0,
                "sprint_total_estimate": sprint_total_est,
                "started_at": ref_now.isoformat(),
                "last_sprint_at": None,
                "completed_session_ids": [],
            }

        progress.active_stage_plan = updated_plan
        progress.current_stage = eff_stage
        progress.updated_at = ref_now
        self.save_complex_progress(progress)
        return progress

    def save_sprint_preferences(
        self,
        complex_id: str,
        preferences: Dict[str, Any],
        *,
        stage: Optional[int] = None,
        sprint_total_estimate: Optional[int] = None,
        now: Optional[datetime] = None,
    ) -> ComplexProgress:
        """Сохранить пользовательские настройки деления ступени на части."""
        progress = self.get_complex_progress(complex_id)
        if not progress:
            progress = ComplexProgress(
                complex_id=complex_id,
                user_id=self.user_id,
                status=ComplexStatus.NEW,
            )

        ref_now = now or datetime.now()
        clean_prefs = dict(preferences) if isinstance(preferences, dict) else {}
        mode = str(clean_prefs.get("mode") or "auto").strip().lower()
        if mode == "auto":
            progress.sprint_preferences = {}
        else:
            if sprint_total_estimate is not None:
                try:
                    clean_prefs["planned_parts_count"] = max(1, int(sprint_total_estimate))
                except (TypeError, ValueError):
                    pass
            progress.sprint_preferences = clean_prefs

        existing = progress.active_stage_plan if isinstance(progress.active_stage_plan, dict) else None
        if existing and sprint_total_estimate is not None:
            existing_stage = int(existing.get("stage") or 1)
            if stage is None or existing_stage == int(stage):
                updated_plan = dict(existing)
                done_sprints = max(0, int(updated_plan.get("sprints_completed") or 0))
                updated_plan["sprint_total_estimate"] = max(
                    done_sprints + 1,
                    int(sprint_total_estimate),
                )
                progress.active_stage_plan = updated_plan

        progress.updated_at = ref_now
        self.save_complex_progress(progress)
        return progress

    def record_sprint_completion(
        self,
        *,
        complex_id: str,
        session_id: str,
        stage: int,
        sprint_item_keys: List[str],
        first_attempt_results: List[Dict[str, Any]],
        tier_profile: Optional[Dict[str, Any]] = None,
        ordered_stage_item_keys: Optional[List[str]] = None,
        sprint_index: int = 1,
        sprint_total: int = 1,
        active_time_seconds: int = 0,
        completed_at: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Зафиксировать завершение Захода; при 100% закрытии ступени закрыть ступень и пересчитать ранг."""
        progress = self.get_complex_progress(complex_id)
        if not progress:
            progress = ComplexProgress(
                complex_id=complex_id,
                user_id=self.user_id,
                status=ComplexStatus.NEW,
            )

        eff_stage = max(1, min(3, int(stage or 1)))
        sprint_key = f"{session_id}:sprint:{eff_stage}:{int(sprint_index or 1)}"
        existing_plan = (
            dict(progress.active_stage_plan)
            if isinstance(progress.active_stage_plan, dict)
            and int(progress.active_stage_plan.get("stage") or 0) == eff_stage
            else {
                "stage": eff_stage,
                "ordered_item_keys": [str(k) for k in (ordered_stage_item_keys or []) if k],
                "completed_item_keys": [],
                "first_attempt_errors": 0,
                "first_attempt_total": 0,
                "sprints_completed": 0,
                "sprint_total_estimate": max(1, int(sprint_total or 1)),
                "started_at": (completed_at or datetime.now()).isoformat(),
                "last_sprint_at": None,
                "completed_session_ids": [],
            }
        )
        if ordered_stage_item_keys and not existing_plan.get("ordered_item_keys"):
            existing_plan["ordered_item_keys"] = [str(k) for k in ordered_stage_item_keys if k]

        completed_session_ids = list(existing_plan.get("completed_session_ids") or [])
        stage_key = f"{session_id}:stage:{eff_stage}"
        if (
            progress.last_completed_stage_key in (sprint_key, stage_key)
            or sprint_key in completed_session_ids
        ):
            ordered_now = list(existing_plan.get("ordered_item_keys") or ordered_stage_item_keys or [])
            done_now = set(existing_plan.get("completed_item_keys") or [])
            remaining_now = [k for k in ordered_now if k not in done_now]
            return {
                "success": True,
                "already_recorded": True,
                "stage_completed": not bool(remaining_now),
                "sprint_completed": True,
                "has_next_sprint": bool(remaining_now),
                "unlocked_tier": progress.unlocked_tier,
                "flawless_gold": progress.flawless_gold,
                "progress": progress.to_dict(),
            }

        now = completed_at or datetime.now()
        completed_list = list(existing_plan.get("completed_item_keys") or [])
        completed_set = set(completed_list)
        for raw_key in (sprint_item_keys or []):
            k = str(raw_key or "").strip()
            if k and k not in completed_set:
                completed_list.append(k)
                completed_set.add(k)

        stage_bucket = progress.stage_completed_items.setdefault(str(eff_stage), [])
        for k in completed_list:
            if k not in stage_bucket:
                stage_bucket.append(k)

        non_warmup_results = [
            item for item in (first_attempt_results or []) if not item.get("is_warmup")
        ]
        sprint_total_first = len(non_warmup_results) or len(sprint_item_keys or [])
        sprint_errors = sum(
            1
            for item in non_warmup_results
            if not bool(item.get("success") or item.get("user_grading") == 1)
        )

        existing_plan["completed_item_keys"] = completed_list
        existing_plan["first_attempt_errors"] = int(existing_plan.get("first_attempt_errors") or 0) + sprint_errors
        existing_plan["first_attempt_total"] = int(existing_plan.get("first_attempt_total") or 0) + sprint_total_first
        existing_plan["sprints_completed"] = int(existing_plan.get("sprints_completed") or 0) + 1
        existing_plan["last_sprint_at"] = now.isoformat()
        completed_session_ids.append(sprint_key)
        existing_plan["completed_session_ids"] = completed_session_ids

        ordered_keys = [str(k) for k in (existing_plan.get("ordered_item_keys") or ordered_stage_item_keys or []) if k]
        remaining_keys = [k for k in ordered_keys if k not in completed_set]

        if remaining_keys:
            progress.active_stage_plan = existing_plan
            progress.current_stage = eff_stage
            progress.last_reviewed_at = now
            progress.last_completed_stage_key = sprint_key
            item_r = self.health_service.calculate_complex_retrievability_from_items(
                progress, now=now
            )
            if item_r is not None:
                progress.health_score = item_r
            progress.updated_at = now
            if progress.status == ComplexStatus.NEW and completed_list:
                progress.status = ComplexStatus.IN_PROGRESS
            self.save_complex_progress(progress)
            today = now.date() if isinstance(now, datetime) else date.today()
            self._record_session_completion_activity(
                session_id=session_id,
                active_time_seconds=active_time_seconds,
                activity_date=today,
            )
            return {
                "success": True,
                "already_recorded": False,
                "stage_completed": False,
                "sprint_completed": True,
                "stage": eff_stage,
                "sprint_index": int(sprint_index or 1),
                "sprint_total": max(int(sprint_total or 1), int(existing_plan["sprints_completed"]) + 1),
                "completed_items": len(completed_set & set(ordered_keys)),
                "total_items": len(ordered_keys),
                "remaining_items": len(remaining_keys),
                "has_next_sprint": True,
                "unlocked_tier": progress.unlocked_tier,
                "flawless_gold": progress.flawless_gold,
                "progress": progress.to_dict(),
            }

        # Все задания ступени закрыты — финализируем ступень и пересчитываем ранг
        progress.active_stage_plan = existing_plan
        self.save_complex_progress(progress)
        stage_res = self.record_session_stage_completion(
            complex_id=complex_id,
            session_id=session_id,
            stage=eff_stage,
            first_attempt_results=non_warmup_results,
            active_time_seconds=active_time_seconds,
            completed_at=now,
            tier_profile=tier_profile,
            stage_first_attempt_errors=int(existing_plan.get("first_attempt_errors") or 0),
            stage_first_attempt_total=int(existing_plan.get("first_attempt_total") or len(ordered_keys) or len(completed_list)),
            clear_active_stage_plan=True,
        )
        stage_res["stage_completed"] = True
        stage_res["sprint_completed"] = True
        stage_res["has_next_sprint"] = False
        stage_res["stage"] = eff_stage
        stage_res["sprint_index"] = int(sprint_index or 1)
        stage_res["sprint_total"] = max(int(sprint_total or 1), int(existing_plan.get("sprints_completed") or 1))
        stage_res["completed_items"] = len(ordered_keys) if ordered_keys else len(completed_list)
        stage_res["total_items"] = len(ordered_keys) if ordered_keys else len(completed_list)
        stage_res["remaining_items"] = 0
        return stage_res

    def record_session_stage_completion(
        self,
        *,
        complex_id: str,
        session_id: str,
        stage: int,
        first_attempt_results: List[Dict[str, Any]],
        active_time_seconds: int = 0,
        completed_at: Optional[datetime] = None,
        tier_profile: Optional[Dict[str, Any]] = None,
        stage_first_attempt_errors: Optional[int] = None,
        stage_first_attempt_total: Optional[int] = None,
        clear_active_stage_plan: bool = False,
    ) -> Dict[str, Any]:
        """Зафиксировать завершение ступени/сессии и пересчитать (S, R, Q) + ранг без дублей."""
        progress = self.get_complex_progress(complex_id)
        if not progress:
            progress = ComplexProgress(
                complex_id=complex_id,
                user_id=self.user_id,
                status=ComplexStatus.NEW,
            )

        eff_stage = max(1, min(3, int(stage or 1)))
        stage_key = f"{session_id}:stage:{eff_stage}"
        if progress.last_completed_stage_key == stage_key:
            return {
                "success": True,
                "already_recorded": True,
                "unlocked_tier": progress.unlocked_tier,
                "flawless_gold": progress.flawless_gold,
                "progress": progress.to_dict(),
            }

        now = completed_at or datetime.now()
        total_first = len(first_attempt_results)
        clean_first = sum(
            1
            for item in first_attempt_results
            if bool(item.get("success") or item.get("user_grading") == 1)
        )
        if stage_first_attempt_total is not None and int(stage_first_attempt_total) > 0:
            eff_total = int(stage_first_attempt_total)
        else:
            eff_total = total_first
        if stage_first_attempt_errors is not None:
            errors = max(0, int(stage_first_attempt_errors))
        else:
            errors = max(0, eff_total - clean_first)

        session_quality = (
            max(0.0, min(1.0, (eff_total - errors) / eff_total))
            if eff_total > 0
            else 1.0
        )
        is_flawless = (errors == 0 and eff_total > 0)

        days_since_prev: Optional[float] = None
        if progress.last_stage_completed_at is not None:
            days_since_prev = (
                now - progress.last_stage_completed_at
            ).total_seconds() / 86400.0

        new_stability = self.health_service.update_stability_srq(
            progress.stability,
            session_quality,
            days_since_prev,
        )
        progress.stability = new_stability
        progress.health_score = round(0.35 + (0.65 * session_quality), 4)
        progress.last_reviewed_at = now
        progress.last_stage_completed_at = now
        progress.last_completed_stage_key = stage_key
        progress.updated_at = now
        if progress.status == ComplexStatus.NEW and (clean_first > 0 or eff_total > errors):
            progress.status = ComplexStatus.IN_PROGRESS

        tier_kind = None
        if isinstance(tier_profile, dict):
            tier_kind = str(tier_profile.get("tier_kind") or "three_level").strip().lower()
            max_stage = max(1, min(3, int(tier_profile.get("max_stage") or 3)))
            if tier_kind == "single_level":
                if is_flawless:
                    progress.unlocked_tier = max(progress.unlocked_tier, 3)
                    progress.flawless_gold = True
                else:
                    progress.unlocked_tier = max(progress.unlocked_tier, 1)
            elif tier_kind == "two_level":
                if eff_stage == 1:
                    progress.unlocked_tier = max(progress.unlocked_tier, 1)
                elif is_flawless:
                    progress.unlocked_tier = max(progress.unlocked_tier, 3)
                    progress.flawless_gold = True
                else:
                    progress.unlocked_tier = max(progress.unlocked_tier, 2)
            else:
                if eff_stage == 1:
                    progress.unlocked_tier = max(progress.unlocked_tier, 1)
                elif eff_stage == 2:
                    progress.unlocked_tier = max(progress.unlocked_tier, 2)
                else:
                    progress.unlocked_tier = max(progress.unlocked_tier, 3)
                    if is_flawless:
                        progress.flawless_gold = True

            earned_stars = (
                5 if is_flawless else max(1, min(4, int(round(session_quality * 5))))
            )
            prev_stars = int(progress.tier_stars.get(str(eff_stage), 0) or 0)
            progress.tier_stars[str(eff_stage)] = max(prev_stars, earned_stars)
            progress.stage_first_attempt_errors[str(eff_stage)] = errors
            progress.current_stage = (
                min(max_stage, eff_stage + 1) if eff_stage < max_stage else max_stage
            )
            total_unique = int(tier_profile.get("total_unique_items") or 0)
            if (
                progress.unlocked_tier >= 3
                and total_unique > 0
                and self.health_service.is_complex_mastered(
                    progress, total_unique_items=total_unique
                )
            ):
                progress.status = ComplexStatus.MASTERED

        if clear_active_stage_plan:
            progress.active_stage_plan = None

        self.save_complex_progress(progress)

        today = now.date() if isinstance(now, datetime) else date.today()
        self._record_session_completion_activity(
            session_id=session_id,
            active_time_seconds=active_time_seconds,
            activity_date=today,
        )

        return {
            "success": True,
            "already_recorded": False,
            "session_quality": session_quality,
            "stability": new_stability,
            "next_review_date": progress.get_next_review_date(today).isoformat(),
            "unlocked_tier": progress.unlocked_tier,
            "flawless_gold": progress.flawless_gold,
            "is_flawless_run": is_flawless,
            "next_stage": progress.current_stage,
            "tier_kind": tier_kind,
            "tier_stars": dict(progress.tier_stars),
            "progress": progress.to_dict(),
        }

    def record_review_session_completion(
        self,
        *,
        complex_id: str,
        session_id: str,
        first_attempt_results: List[Dict[str, Any]],
        active_time_seconds: int = 0,
        completed_at: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Зафиксировать завершение отдельного Режима повторения (без сброса/изменения активной ступени)."""
        progress = self.get_complex_progress(complex_id)
        if not progress:
            progress = ComplexProgress(
                complex_id=complex_id,
                user_id=self.user_id,
                status=ComplexStatus.IN_PROGRESS,
            )
        now = completed_at or datetime.now()
        review_key = f"{session_id}:review"
        if progress.last_completed_stage_key == review_key:
            return {"success": True, "already_recorded": True, "progress": progress.to_dict()}

        total_first = len(first_attempt_results)
        clean_first = sum(
            1
            for item in first_attempt_results
            if bool(item.get("success") or item.get("user_grading") == 1)
        )
        session_quality = (clean_first / total_first) if total_first > 0 else 1.0
        days_since_prev: Optional[float] = None
        if progress.last_reviewed_at is not None:
            days_since_prev = (now - progress.last_reviewed_at).total_seconds() / 86400.0
        progress.stability = self.health_service.update_stability_srq(
            progress.stability,
            session_quality,
            days_since_prev,
        )
        item_r = self.health_service.calculate_complex_retrievability_from_items(
            progress, now=now
        )
        progress.health_score = (
            item_r if item_r is not None else round(0.35 + (0.65 * session_quality), 4)
        )
        progress.last_reviewed_at = now
        progress.last_completed_stage_key = review_key
        progress.updated_at = now
        self.save_complex_progress(progress)

        today = now.date() if isinstance(now, datetime) else date.today()
        self._record_session_completion_activity(
            session_id=session_id,
            active_time_seconds=active_time_seconds,
            activity_date=today,
        )
        return {
            "success": True,
            "already_recorded": False,
            "session_quality": session_quality,
            "health_score": progress.health_score,
            "stability": progress.stability,
            "unlocked_tier": progress.unlocked_tier,
            "flawless_gold": progress.flawless_gold,
            "progress": progress.to_dict(),
        }

    def get_complex_stage_snapshot(self, complex_id: str) -> Dict[str, Any]:
        """Краткая сводка ступени/ранга/заходов комплекса для сессий и API."""
        progress = self.get_complex_progress(complex_id)
        if not progress:
            return {
                "complex_id": complex_id,
                "unlocked_tier": 0,
                "flawless_gold": False,
                "tier_stars": {},
                "current_stage": 1,
                "active_stage_plan": None,
                "health_score": 1.0,
                "stability": None,
                "weak_items_count": 0,
                "item_states_count": 0,
            }
        return {
            "complex_id": complex_id,
            "unlocked_tier": progress.unlocked_tier,
            "flawless_gold": progress.flawless_gold,
            "tier_stars": dict(progress.tier_stars),
            "current_stage": progress.current_stage,
            "active_stage_plan": dict(progress.active_stage_plan)
            if isinstance(progress.active_stage_plan, dict)
            else None,
            "health_score": progress.health_score,
            "stability": progress.stability,
            "weak_items_count": len(progress.weak_items or {}),
            "item_states_count": len(progress.item_states or {}),
        }

    # =========================================================================
    # MICROCARD REVIEW ACTIVITY RECORDING (M3)
    # =========================================================================

    def record_microcards_review(
        self,
        *,
        deck_id: str,
        card_id: str,
        review_event: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Record one microcards review_event into calendar activity (mixed activity schema).

        This method is called by M1 orchestration in server.py after successful review submit.
        Idempotency is handled by server-side live integration state (M1), not here.
        """
        _ = deck_id  # Reserved for future per-deck analytics hooks
        _ = card_id

        settings = self.get_settings()
        activity = self.get_activity_history()

        event = review_event if isinstance(review_event, dict) else {}
        activity_date = self._activity_date_from_microcards_review_event(event)
        date_iso = activity_date.isoformat()

        if date_iso not in activity:
            activity[date_iso] = _empty_activity_entry()
        elif not isinstance(activity[date_iso], dict):
            old_completion = activity[date_iso]
            activity[date_iso] = _normalize_activity_entry(old_completion)
            self.logger.warning(
                "record_microcards_review: migrated old activity format for %s",
                self.user_id,
                extra={"date": date_iso, "old_value": old_completion},
            )
        else:
            activity[date_iso] = _normalize_activity_entry(activity[date_iso])

        day = activity[date_iso]

        # Primitive event fields
        was_correct = bool(event.get("was_correct"))
        details = event.get("details") if isinstance(event.get("details"), dict) else {}
        card_type = str(details.get("card_type") or "").strip().lower()

        raw_response_time_ms = event.get("response_time_ms")
        if isinstance(raw_response_time_ms, bool):
            response_time_ms = 0
        else:
            try:
                response_time_ms = int(raw_response_time_ms or 0)
            except Exception:
                response_time_ms = 0
        if response_time_ms < 0:
            response_time_ms = 0
        response_time_seconds = response_time_ms // 1000

        # Update microcards counters
        day["microcards_reviews"] += 1
        if was_correct:
            day["microcards_correct"] += 1
        day["microcards_seconds_spent"] += response_time_seconds

        if card_type == "pair_match":
            day["microcards_pair_match_reviews"] += 1
            if bool(details.get("is_perfect")):
                day["microcards_pair_match_perfect"] += 1

        activity[date_iso] = _normalize_activity_entry(day)
        streak_meta = self._apply_activity_streak_for_date(
            settings=settings,
            activity=activity,
            activity_date=activity_date,
        )
        self._save_json(self.activity_path, activity)

        return {
            "success": True,
            "activity_date": date_iso,
            "streak_days": int(streak_meta.get("streak_days") or 0),
            "microcards_reviews": int(activity[date_iso].get("microcards_reviews") or 0),
            "activity_attempts_total": int(activity[date_iso].get("activity_attempts_total") or 0),
        }
