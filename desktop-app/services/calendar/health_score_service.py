"""
Health Score Service - Сервис расчёта здоровья памяти.

Реализует:
- MVP: decay-based HealthScore
- Stage 2: FSRS-совместимую модель (Stability/Retrievability)
- Миграцию confidence из grading

Формулы:
- MVP: Health = exp(-0.15 × days_since_review)
- FSRS: Stability = InitialStability × exp(k × Σ(confidence_ratings))
- FSRS: Retrievability = exp(-ln(2) × days / Stability)
"""

import math
import logging
from datetime import datetime, timedelta
from typing import List, Optional, Dict, Any

from .models import ComplexProgress, TaskAttempt, ComplexStatus


class HealthScoreService:
    """Сервис расчёта и обновления HealthScore."""
    
    # Константы для decay модели (MVP)
    DECAY_RATE = 0.15  # Скорость забывания
    
    # Константы для FSRS / (S, R, Q) модели
    INITIAL_STABILITY = 1.0  # Начальная стабильность (дни)
    MIN_STABILITY = 1.0
    MAX_STABILITY = 180.0
    STABILITY_GROWTH_RATE = 0.1  # k в формуле
    
    # Пороги
    CRITICAL_THRESHOLD = 0.65  # Порог критического состояния
    MASTERY_THRESHOLD = 0.90   # Порог для статуса "освоен"
    
    def __init__(self, use_fsrs: bool = False):
        """
        Инициализация сервиса.
        
        Args:
            use_fsrs: Использовать FSRS модель (Stage 2) вместо decay (MVP)
        """
        self.use_fsrs = use_fsrs
        self.logger = logging.getLogger(self.__class__.__name__)
    
    # =========================================================================
    # MVP: DECAY MODEL
    # =========================================================================
    
    def calculate_decay_health(self, days_since_review: float) -> float:
        """
        Рассчитать HealthScore по decay модели (MVP).
        
        Health = exp(-0.15 × days)
        - 0 дней → 100%
        - 7 дней → ~35%
        - 14 дней → ~12%
        
        Args:
            days_since_review: Количество дней с последнего повторения
            
        Returns:
            float: HealthScore от 0.0 до 1.0
        """
        if days_since_review <= 0:
            return 1.0
        return math.exp(-self.DECAY_RATE * days_since_review)
    
    def get_days_to_threshold(self, current_health: float, threshold: float = 0.65) -> float:
        """
        Рассчитать через сколько дней здоровье упадёт до порога.
        
        Args:
            current_health: Текущий HealthScore
            threshold: Целевой порог
            
        Returns:
            float: Количество дней (может быть отрицательным если уже ниже)
        """
        if current_health <= threshold:
            return 0.0
        if current_health <= 0:
            return 0.0
        # Health = exp(-k * days) → days = -ln(Health) / k
        days_current = -math.log(current_health) / self.DECAY_RATE
        days_threshold = -math.log(threshold) / self.DECAY_RATE
        return days_threshold - days_current
    
    # =========================================================================
    # STAGE 2: FSRS MODEL
    # =========================================================================
    
    def calculate_stability(
        self, 
        initial_stability: float,
        confidence_ratings: List[int]
    ) -> float:
        """
        Рассчитать стабильность по FSRS модели.
        
        Stability = InitialStability × exp(k × Σ(confidence_ratings))
        
        Args:
            initial_stability: Начальная стабильность
            confidence_ratings: Список оценок уверенности (1-5)
            
        Returns:
            float: Стабильность в днях
        """
        if not confidence_ratings:
            return initial_stability
        
        # Нормализуем ratings: 1-5 → -2 to +2
        normalized_sum = sum((r - 3) for r in confidence_ratings)
        
        return initial_stability * math.exp(
            self.STABILITY_GROWTH_RATE * normalized_sum
        )
    
    def calculate_retrievability(
        self, 
        days_since_review: float, 
        stability: float
    ) -> float:
        """
        Рассчитать извлекаемость (вероятность вспомнить).
        
        Retrievability = exp(-ln(2) × days / Stability)
        
        Args:
            days_since_review: Дни с последнего повторения
            stability: Текущая стабильность
            
        Returns:
            float: Retrievability от 0.0 до 1.0
        """
        if stability <= 0:
            stability = self.INITIAL_STABILITY
        if days_since_review <= 0:
            return 1.0
        
        return math.exp(-math.log(2) * days_since_review / stability)
    
    def infer_confidence_from_grading(self, user_grading: int) -> int:
        """
        Инферировать confidence_rating из user_grading (для миграции).
        
        user_grading 1 (правильно) → confidence 3 (средняя уверенность)
        user_grading 0 (неправильно) → confidence 1 (низкая уверенность)
        
        Args:
            user_grading: 0 или 1
            
        Returns:
            int: confidence_rating 1-5
        """
        return 3 if user_grading == 1 else 1
    
    # =========================================================================
    # UNIFIED INTERFACE
    # =========================================================================
    
    def calculate_health_score(
        self,
        progress: ComplexProgress,
        recent_attempts: Optional[List[TaskAttempt]] = None
    ) -> float:
        """
        Рассчитать HealthScore для комплекса (универсальный метод).
        
        Выбирает модель в зависимости от настроек и доступных данных.
        
        Args:
            progress: Прогресс по комплексу
            recent_attempts: Последние попытки (для FSRS)
            
        Returns:
            float: HealthScore от 0.0 до 1.0
        """
        # Заморожен — считаем здоровье, но не учитываем в расписании
        if progress.status == ComplexStatus.FROZEN:
            if progress.frozen_until and datetime.now() < progress.frozen_until:
                pass  # Продолжаем расчёт для мониторинга
        
        # Никогда не повторял — здоровье = 0 (нужно начать)
        if progress.last_reviewed_at is None:
            return 0.0 if progress.status != ComplexStatus.NEW else 1.0
        
        days_since = (datetime.now() - progress.last_reviewed_at).total_seconds() / 86400
        
        if progress.stability is not None and progress.stability > 0:
            decayed_health = self.calculate_retrievability(days_since, progress.stability)
        else:
            decayed_health = self.calculate_decay_health(days_since)

        if recent_attempts:
            quality_values = []
            for attempt in recent_attempts:
                if attempt.confidence_rating is not None:
                    try:
                        rating = max(1, min(5, int(attempt.confidence_rating)))
                        quality_values.append((rating - 1) / 4)
                        continue
                    except Exception:
                        pass
                quality_values.append(1.0 if attempt.user_grading == 1 else 0.0)

            if quality_values:
                quality = sum(quality_values) / len(quality_values)
                outcome_capped_health = 0.35 + (0.65 * quality)
                return min(decayed_health, outcome_capped_health)

        item_r = self.calculate_complex_retrievability_from_items(progress)
        if item_r is not None:
            return round(min(progress.health_score, item_r), 4)

        return min(progress.health_score, decayed_health)

    @staticmethod
    def _parse_iso_dt(raw: Any) -> Optional[datetime]:
        if isinstance(raw, datetime):
            return raw.replace(tzinfo=None) if raw.tzinfo is not None else raw
        if not isinstance(raw, str) or not raw.strip():
            return None
        try:
            normalized = raw.strip().replace("Z", "+00:00")
            dt = datetime.fromisoformat(normalized)
            return dt.replace(tzinfo=None) if dt.tzinfo is not None else dt
        except (TypeError, ValueError):
            return None

    def calculate_item_retrievability(
        self,
        item_state: Optional[Dict[str, Any]],
        now: Optional[datetime] = None,
    ) -> float:
        """Рассчитать R_i(t) для одного элемента комплекса."""
        if not isinstance(item_state, dict):
            return 0.0
        prev_dt = self._parse_iso_dt(item_state.get("last_reviewed_at"))
        if prev_dt is None:
            return 0.0
        ref_now = self._parse_iso_dt(now) if now is not None else datetime.now()
        days_since = max(0.0, (ref_now - prev_dt).total_seconds() / 86400.0)
        try:
            stability = float(item_state.get("stability") or self.INITIAL_STABILITY)
        except (TypeError, ValueError):
            stability = self.INITIAL_STABILITY
        stability = max(self.MIN_STABILITY, stability)
        return round(self.calculate_retrievability(days_since, stability), 4)

    def update_item_state_srq(
        self,
        item_state: Optional[Dict[str, Any]],
        *,
        success: bool,
        stage: int = 1,
        is_warmup: bool = False,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Обновить (S_i, reps, lapses) элемента с учётом Ebbinghaus savings effect."""
        ref_now = self._parse_iso_dt(now) if now is not None else datetime.now()
        prev = item_state if isinstance(item_state, dict) else {}
        prev_dt = self._parse_iso_dt(prev.get("last_reviewed_at"))
        try:
            prev_s = float(prev.get("stability") or self.INITIAL_STABILITY)
        except (TypeError, ValueError):
            prev_s = self.INITIAL_STABILITY
        prev_s = max(self.MIN_STABILITY, min(self.MAX_STABILITY, prev_s))
        try:
            prev_reps = max(0, int(prev.get("reps") or 0))
        except (TypeError, ValueError):
            prev_reps = 0
        try:
            prev_lapses = max(0, int(prev.get("lapses") or 0))
        except (TypeError, ValueError):
            prev_lapses = 0

        if prev_dt is None:
            new_s = 1.5 if success else self.MIN_STABILITY
            reps = 1 if success else 0
            lapses = 0 if success else 1
        else:
            days_since = max(0.0, (ref_now - prev_dt).total_seconds() / 86400.0)
            r = self.calculate_retrievability(days_since, prev_s)
            if success:
                if days_since < 0.25:
                    spacing_bonus = 0.08
                else:
                    spacing_bonus = 0.35 + 2.3 * (1.0 - r)
                new_s = min(self.MAX_STABILITY, prev_s * (1.0 + spacing_bonus))
                if is_warmup and prev_reps >= 1 and r < 0.55:
                    new_s = max(new_s, min(self.MAX_STABILITY, prev_s * 1.35))
                reps = prev_reps + 1
                lapses = prev_lapses
            else:
                if prev_reps >= 1:
                    new_s = max(self.MIN_STABILITY, prev_s * 0.50)
                else:
                    new_s = self.MIN_STABILITY
                reps = prev_reps
                lapses = prev_lapses + 1

        try:
            eff_stage = max(1, min(3, int(stage or 1)))
        except (TypeError, ValueError):
            eff_stage = 1

        return {
            "stability": round(max(self.MIN_STABILITY, min(self.MAX_STABILITY, new_s)), 3),
            "last_reviewed_at": ref_now.isoformat(),
            "reps": reps,
            "lapses": lapses,
            "last_stage": eff_stage,
            "last_outcome": 1 if success else 0,
        }

    def calculate_complex_retrievability_from_items(
        self,
        progress: ComplexProgress,
        now: Optional[datetime] = None,
    ) -> Optional[float]:
        """Среднее R_i(t) по item_states комплекса (None если item_states пуст)."""
        states = getattr(progress, "item_states", None)
        if not isinstance(states, dict) or not states:
            return None
        values = [
            self.calculate_item_retrievability(st, now=now)
            for st in states.values()
            if isinstance(st, dict)
        ]
        if not values:
            return None
        return round(sum(values) / len(values), 4)

    def update_stability_srq(
        self,
        current_stability: Optional[float],
        session_quality: float,
        days_since_prev_review: Optional[float],
    ) -> float:
        """Обновить стабильность памяти S по модели (S, R, Q)."""
        q = max(0.0, min(1.0, float(session_quality)))
        if (
            current_stability is None
            or current_stability <= 0
            or days_since_prev_review is None
        ):
            return self.INITIAL_STABILITY

        s = max(self.MIN_STABILITY, float(current_stability))
        dt = max(0.0, float(days_since_prev_review))
        r = self.calculate_retrievability(dt, s)

        if q >= 0.75:
            if dt < 0.25:
                spacing_bonus = 0.08 * q
            else:
                spacing_bonus = (0.35 + 2.3 * (1.0 - r)) * q
            new_s = min(self.MAX_STABILITY, s * (1.0 + spacing_bonus))
        elif q >= 0.60:
            new_s = max(self.MIN_STABILITY, s * 0.90)
        else:
            new_s = max(self.MIN_STABILITY, s * 0.40)

        return round(new_s, 3)
    
    def update_progress_health(
        self,
        progress: ComplexProgress,
        recent_attempts: Optional[List[TaskAttempt]] = None
    ) -> ComplexProgress:
        """
        Обновить HealthScore в прогрессе.
        
        Args:
            progress: Прогресс по комплексу
            recent_attempts: Последние попытки
            
        Returns:
            ComplexProgress: Обновлённый прогресс
        """
        progress.health_score = self.calculate_health_score(progress, recent_attempts)
        progress.updated_at = datetime.now()
        
        # Обновляем stability если используем FSRS
        if self.use_fsrs and recent_attempts:
            confidence_ratings = [
                a.confidence_rating or self.infer_confidence_from_grading(a.user_grading)
                for a in recent_attempts
            ]
            progress.stability = self.calculate_stability(
                progress.stability or self.INITIAL_STABILITY,
                confidence_ratings
            )
        
        return progress
    
    def get_review_priority(self, health_score: float) -> float:
        """
        Получить приоритет для повторения (выше = важнее).
        
        Args:
            health_score: Текущий HealthScore
            
        Returns:
            float: Приоритет от 0.0 до 1.0
        """
        # Инвертируем: меньше здоровье = выше приоритет
        return 1.0 - health_score
    
    def is_critical(self, health_score: float) -> bool:
        """Проверить, критично ли здоровье."""
        return health_score < self.CRITICAL_THRESHOLD
    
    def is_mastered(self, health_score: float, total_tasks: int, completed_tasks: int) -> bool:
        """
        Проверить, освоен ли комплекс.
        
        Args:
            health_score: Текущий HealthScore
            total_tasks: Всего задач в комплексе
            completed_tasks: Выполнено задач
            
        Returns:
            bool: True если комплекс можно считать освоенным
        """
        if total_tasks == 0:
            return False
        completion_rate = completed_tasks / total_tasks
        return health_score >= self.MASTERY_THRESHOLD and completion_rate >= 0.9

    def is_complex_mastered(
        self,
        progress: ComplexProgress,
        total_unique_items: int,
    ) -> bool:
        """Проверить честное освоение комплекса без накруток и с нулём слабых мест."""
        if total_unique_items <= 0:
            return False
        unique_ratio = len(progress.unique_mastered_items or []) / total_unique_items
        return (
            unique_ratio >= 0.9
            and progress.health_score >= self.MASTERY_THRESHOLD
            and len(progress.weak_items or {}) == 0
        )
    
    def estimate_recovery_time(self, current_health: float, target_health: float = 0.90) -> int:
        """
        Оценить время на восстановление здоровья.
        
        Args:
            current_health: Текущий HealthScore
            target_health: Целевой HealthScore
            
        Returns:
            int: Примерное время в минутах
        """
        if current_health >= target_health:
            return 0
        
        # Эмпирическая оценка: 1% = ~0.5 минуты повторения
        health_gap = target_health - current_health
        return int(health_gap * 100 * 0.5)
    
    def format_health_message(
        self, 
        complex_name: str, 
        health_score: float
    ) -> Dict[str, str]:
        """
        Сформировать сообщение о здоровье комплекса.
        
        Args:
            complex_name: Название комплекса
            health_score: Текущий HealthScore
            
        Returns:
            dict: {"title", "message", "recovery_time"}
        """
        health_percent = int(health_score * 100)
        recovery_minutes = self.estimate_recovery_time(health_score)
        
        if health_score < 0.5:
            severity = "критически низкое"
        elif health_score < 0.65:
            severity = "требует внимания"
        elif health_score < 0.8:
            severity = "немного снизилось"
        else:
            severity = "в норме"
        
        return {
            "title": f"{complex_name} ↓{health_percent}%",
            "message": f"Здоровье памяти {severity}. "
                      f"{recovery_minutes} мин вернут до 90%." if recovery_minutes > 0 else "Всё отлично!",
            "recovery_time": f"~{recovery_minutes} мин" if recovery_minutes > 0 else "",
        }
