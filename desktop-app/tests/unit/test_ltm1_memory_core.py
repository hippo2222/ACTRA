import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest
from flask import Flask


ROOT_DIR = Path(__file__).resolve().parents[3]
DESKTOP_APP_DIR = ROOT_DIR / "desktop-app"
if str(DESKTOP_APP_DIR) not in sys.path:
    sys.path.insert(0, str(DESKTOP_APP_DIR))

from persistence.runtime import PersistenceRuntimeSettings
from routes import session_routes
from services.calendar.calendar_service import CalendarService
from services.calendar.health_score_service import HealthScoreService
from services.calendar.models import ComplexProgress, ComplexStatus, MASTERY_INTERVALS


class _FakeHostedCalendarRepository:
    def __init__(self):
        self.payloads = {}

    def ensure_schema(self):
        return None

    def get_document(self, user_id: str, doc_kind: str):
        return self.payloads.get((user_id, doc_kind))

    def write_document(self, user_id: str, doc_kind: str, payload, *, updated_at: str):
        self.payloads[(user_id, doc_kind)] = payload


def test_complex_progress_v2_roundtrip_and_legacy_deserialization():
    completed_at = datetime(2026, 11, 20, 14, 30, 0)
    progress = ComplexProgress(
        complex_id="c_ltm1",
        user_id="u_ltm1",
        status=ComplexStatus.IN_PROGRESS,
        last_reviewed_at=completed_at,
        health_score=0.92,
        stability=6.6,
        total_tasks_completed=12,
        total_attempts=15,
        current_stage=2,
        stage_completed_items={"1": ["m/t1", "m/t2#q:0"], "2": ["m/t1"]},
        unique_mastered_items=["m/t1", "m/t2#q:0"],
        weak_items={
            "m/t3#q:1": {
                "task_ref": "m/t3",
                "question_index": 1,
                "fail_count": 2,
                "stage": 1,
                "first_failed_at": completed_at.isoformat(),
                "last_failed_at": completed_at.isoformat(),
                "last_failed_session_id": "sess_old",
                "clean_first_attempt_streak": 0,
            }
        },
        recent_first_attempts=[
            {
                "item_key": "m/t1",
                "user_grading": 1,
                "confidence_rating": None,
                "timestamp": completed_at.isoformat(),
                "session_id": "sess_old",
                "stage": 2,
            }
        ],
        last_stage_completed_at=completed_at,
        last_completed_stage_key="sess_old:stage:1",
    )

    serialized = progress.to_dict()
    assert serialized["unique_mastered_count"] == 2
    assert serialized["current_stage"] == 2
    assert serialized["last_completed_stage_key"] == "sess_old:stage:1"

    restored = ComplexProgress.from_dict(serialized)
    assert restored.current_stage == 2
    assert restored.stage_completed_items == {"1": ["m/t1", "m/t2#q:0"], "2": ["m/t1"]}
    assert restored.unique_mastered_items == ["m/t1", "m/t2#q:0"]
    assert restored.weak_items["m/t3#q:1"]["fail_count"] == 2
    assert len(restored.recent_first_attempts) == 1
    assert restored.last_stage_completed_at == completed_at
    assert restored.last_completed_stage_key == "sess_old:stage:1"

    # Legacy JSON/JSONB payload without LTM-1 fields
    legacy_payload = {
        "complex_id": "legacy_c",
        "user_id": "legacy_u",
        "status": "in_progress",
        "health_score": 0.88,
        "total_tasks_completed": 4,
        "total_attempts": 5,
    }
    legacy_restored = ComplexProgress.from_dict(legacy_payload)
    assert legacy_restored.current_stage == 1
    assert legacy_restored.stage_completed_items == {}
    assert legacy_restored.unique_mastered_items == []
    assert legacy_restored.weak_items == {}
    assert legacy_restored.recent_first_attempts == []
    assert legacy_restored.last_stage_completed_at is None
    assert legacy_restored.last_completed_stage_key is None


def test_complex_progress_v2_hosted_postgres_jsonb_roundtrip(tmp_path: Path, monkeypatch):
    monkeypatch.setenv("ACTRA_RUNTIME_MODE", "hosted_web")
    CalendarService._hosted_schema_ready = False
    settings = PersistenceRuntimeSettings(
        runtime_mode="hosted_web",
        data_root=tmp_path,
        state_root=tmp_path / "runtime_state",
        postgres_dsn="postgresql://user:pass@127.0.0.1:5433/actra",
        s3_endpoint="",
        s3_bucket="",
        s3_access_key="",
        s3_secret_key="",
        hosted_contract_errors=[],
    )
    repo = _FakeHostedCalendarRepository()
    svc = CalendarService(
        data_dir=str(tmp_path),
        user_id="hosted-user",
        persistence_settings=settings,
    )
    svc._calendar_repository = repo

    svc.record_task_attempt(
        task_id="t1",
        complex_id="comp_hosted",
        user_grading=0,
        response_time_seconds=5,
        task_ref="mod/t1",
        question_index=2,
        is_retry=False,
        session_id="sess_h1",
        stage=1,
    )
    svc.record_session_stage_completion(
        complex_id="comp_hosted",
        session_id="sess_h1",
        stage=1,
        first_attempt_results=[{"task_ref": "mod/t1", "question_index": 2, "success": False}],
        active_time_seconds=120,
    )

    # Reload via a fresh CalendarService pointing to the same JSONB store
    svc_reloaded = CalendarService(
        data_dir=str(tmp_path),
        user_id="hosted-user",
        persistence_settings=settings,
    )
    svc_reloaded._calendar_repository = repo
    loaded = svc_reloaded.get_complex_progress("comp_hosted")
    assert loaded is not None
    assert loaded.stability == 1.0
    assert "mod/t1#q:2" in loaded.weak_items
    assert loaded.last_completed_stage_key == "sess_h1:stage:1"
    CalendarService._hosted_schema_ready = False


def test_required_intervals_hybrid_fallback_vs_stability():
    today = date(2026, 11, 26)
    legacy = ComplexProgress(
        complex_id="c1",
        user_id="u1",
        status=ComplexStatus.IN_PROGRESS,
        health_score=0.96,
        stability=None,
        last_reviewed_at=datetime.combine(today, datetime.min.time()),
    )
    assert legacy.get_required_interval_days() == MASTERY_INTERVALS[legacy.get_mastery_category()]
    assert legacy.get_required_interval_days() == 14

    first_pass = ComplexProgress(
        complex_id="c1",
        user_id="u1",
        status=ComplexStatus.IN_PROGRESS,
        health_score=1.0,
        stability=1.0,
        last_reviewed_at=datetime.combine(today, datetime.min.time()),
    )
    assert first_pass.get_required_interval_days() == 1
    assert first_pass.get_next_review_date(today) == today + timedelta(days=1)

    p_26 = ComplexProgress(complex_id="c1", user_id="u1", stability=2.6)
    p_66 = ComplexProgress(complex_id="c1", user_id="u1", stability=6.6)
    assert p_26.get_required_interval_days() == 3
    assert p_66.get_required_interval_days() == 7


def test_srq_stability_math_and_retrievability_health():
    hs = HealthScoreService()

    # 1st completion always starts at INITIAL_STABILITY=1.0 day even if Q=1.0
    s1 = hs.update_stability_srq(None, 1.0, None)
    assert s1 == 1.0

    # Same-day repeat (< 6h) gets capped minor bonus <= 1.08x
    s_cram = hs.update_stability_srq(s1, 1.0, 0.05)
    assert s_cram == pytest.approx(1.08, abs=0.01)

    # Scheduled spaced repeats grow stability cleanly (~2.5 -> ~6.6 -> ~16.8)
    s2 = hs.update_stability_srq(1.0, 1.0, 1.0)
    assert s2 == pytest.approx(2.5, abs=0.05)

    s3 = hs.update_stability_srq(s2, 1.0, s2)
    assert s3 == pytest.approx(6.25, abs=0.5) or s3 >= 6.0

    s4 = hs.update_stability_srq(s3, 1.0, s3)
    assert s4 >= 15.0

    # Poor session quality drops stability to max(1.0, S * 0.4)
    s_drop = hs.update_stability_srq(10.0, 0.4, 5.0)
    assert s_drop == pytest.approx(4.0, abs=0.01)
    assert hs.update_stability_srq(1.5, 0.2, 2.0) == 1.0

    # Retrievability-based health uses individual stability when available
    five_days_ago = datetime.now() - timedelta(days=5)
    high_s_progress = ComplexProgress(
        complex_id="high_s",
        user_id="u1",
        status=ComplexStatus.IN_PROGRESS,
        health_score=1.0,
        stability=20.0,
        last_reviewed_at=five_days_ago,
    )
    low_s_progress = ComplexProgress(
        complex_id="low_s",
        user_id="u1",
        status=ComplexStatus.IN_PROGRESS,
        health_score=1.0,
        stability=2.0,
        last_reviewed_at=five_days_ago,
    )
    assert hs.calculate_health_score(high_s_progress) > 0.80
    assert hs.calculate_health_score(low_s_progress) < 0.25


def test_stage_completion_idempotency_and_smart_retry_protection(tmp_path: Path):
    svc = CalendarService(data_dir=str(tmp_path), user_id="u_retry")

    # 10 tasks in session s1: 5 first-attempt errors, 5 first-attempt successes
    for idx in range(5):
        svc.record_task_attempt(
            task_id=f"t_{idx}",
            complex_id="comp_1",
            user_grading=0,
            response_time_seconds=4,
            task_ref="mod/mixed",
            question_index=idx,
            is_retry=False,
            session_id="s1",
            stage=1,
        )
    for idx in range(5, 10):
        svc.record_task_attempt(
            task_id=f"t_{idx}",
            complex_id="comp_1",
            user_grading=1,
            response_time_seconds=4,
            task_ref="mod/mixed",
            question_index=idx,
            is_retry=False,
            session_id="s1",
            stage=1,
        )

    # Smart Retry succeeds on all 5 failed questions in the same session s1
    for idx in range(5):
        svc.record_task_attempt(
            task_id=f"t_{idx}",
            complex_id="comp_1",
            user_grading=1,
            response_time_seconds=3,
            task_ref="mod/mixed",
            question_index=idx,
            is_retry=True,
            session_id="s1",
            stage=1,
        )

    prog = svc.get_complex_progress("comp_1")
    assert prog is not None
    # Health must reflect 5/10 first-attempt quality (~0.675), NOT 1.0
    assert prog.health_score == pytest.approx(0.675, abs=0.01)
    # All 5 scattered failed questions must remain weak_items inside s1
    for idx in range(5):
        assert f"mod/mixed#q:{idx}" in prog.weak_items
    assert len(prog.recent_first_attempts) == 10

    # Stage completion idempotency check
    stage_payload = [
        {"task_ref": "mod/mixed", "question_index": idx, "success": idx >= 5}
        for idx in range(10)
    ]
    res_first = svc.record_session_stage_completion(
        complex_id="comp_1",
        session_id="s1",
        stage=1,
        first_attempt_results=stage_payload,
        active_time_seconds=35,
    )
    assert res_first["already_recorded"] is False
    assert res_first["stability"] == 1.0

    # Fake an earlier stage completion 5 days ago to verify second call is still a no-op
    res_dup = svc.record_session_stage_completion(
        complex_id="comp_1",
        session_id="s1",
        stage=1,
        first_attempt_results=stage_payload,
        active_time_seconds=35,
    )
    assert res_dup["already_recorded"] is True
    assert svc.get_complex_progress("comp_1").stability == 1.0

    # Pause after 1 fail + 9 clean in fresh complex -> ~0.935 (not 0.35!)
    svc.record_task_attempt(
        task_id="single_fail",
        complex_id="comp_2",
        user_grading=0,
        response_time_seconds=2,
        task_ref="mod/t_single_0",
        is_retry=False,
        session_id="s_pause",
        stage=1,
    )
    for k in range(1, 10):
        svc.record_task_attempt(
            task_id=f"ok_{k}",
            complex_id="comp_2",
            user_grading=1,
            response_time_seconds=2,
            task_ref=f"mod/t_single_{k}",
            is_retry=False,
            session_id="s_pause",
            stage=1,
        )
    prog2 = svc.get_complex_progress("comp_2")
    assert prog2 is not None
    assert prog2.health_score == pytest.approx(0.935, abs=0.01)

    # Next session s2 cleans weak_item on a clean first attempt
    svc.record_task_attempt(
        task_id="t_3",
        complex_id="comp_1",
        user_grading=1,
        response_time_seconds=3,
        task_ref="mod/mixed",
        question_index=3,
        is_retry=False,
        session_id="s2",
        stage=1,
    )
    assert "mod/mixed#q:3" not in svc.get_complex_progress("comp_1").weak_items
    assert "mod/mixed#q:0" in svc.get_complex_progress("comp_1").weak_items


def test_session_routes_audit_control_guard_and_next_task_stage_hook(
    tmp_path: Path, monkeypatch
):
    monkeypatch.delenv("ACTRA_ALLOW_UNRESTRICTED_AUDIT_CONTROL", raising=False)
    cal = CalendarService(data_dir=str(tmp_path), user_id="u_route")
    saved_sessions = []

    queued_item = SimpleNamespace(
        task_ref="mod/draw_1",
        source_task_ref="mod/draw_1",
        test_question_index=None,
        is_retry=False,
        difficulty=2,
    )
    session_obj = SimpleNamespace(
        id="sess_r1",
        user_id="u_route",
        complex_id="comp_route",
        iteration=1,
        max_iterations=3,
        current_task_index=0,
        queue=[queued_item],
        completed_tasks=[],
        ui_state={},
        paused=False,
        is_active=True,
    )

    sm = MagicMock()
    sm.session_repository = MagicMock()
    sm.session_repository.save_session.side_effect = (
        lambda sess, uid: saved_sessions.append((sess.id, dict(sess.ui_state or {}), uid))
    )

    def _sm_submit(sid, payload):
        res = SimpleNamespace(
            success=bool(payload.get("success")),
            score=payload.get("score", 0.0),
            time_spent=payload.get("time_spent", 0),
            details=dict(payload.get("details") or {}),
        )
        session_obj.completed_tasks.append(
            SimpleNamespace(
                task_ref=payload["task_ref"],
                success=res.success,
                time_spent=4,
                difficulty=2,
                iteration_index=1,
                details=res.details,
            )
        )
        return res

    sm.submit_result.side_effect = _sm_submit

    session_api = MagicMock()
    session_api._session_manager = sm
    session_api.get_session.return_value = session_obj
    session_api.get_current_task.return_value = {
        "task_ref": "mod/draw_1",
        "task_data": {"type": "draw", "difficulty": 2, "content": {}},
    }

    # First normal submit returns requires_user_judgement=True
    session_api.submit_answer.return_value = SimpleNamespace(
        success=False,
        score=0.0,
        details={"requires_user_judgement": True, "time_spent": 7},
    )
    session_api._serialize_evaluation_result.side_effect = lambda obj, session_id, task_ref: {
        "success": bool(obj.success),
        "score": float(obj.score),
        "details": dict(obj.details or {}),
    }

    ctx = SimpleNamespace(user_id="u_route", session_api=session_api)
    monkeypatch.setattr(session_routes, "get_ctx", lambda: ctx)
    monkeypatch.setattr(
        session_routes,
        "get_extra",
        lambda name: cal if name == "calendar_service" else None,
    )

    app = Flask(__name__)
    app.register_blueprint(session_routes.session_bp)
    client = app.test_client()

    # 1) Direct audit_control without pending requires_user_judgement -> 403
    r_blocked = client.post(
        "/api/session/sess_r1/task/submit",
        json={
            "task_id": "draw_1",
            "user_input": {},
            "audit_control": {"enabled": True, "mode": "force_success"},
        },
    )
    assert r_blocked.status_code == 403
    assert r_blocked.get_json()["error"] == "audit_control_not_allowed"

    # 2) Initial self-check submit returns requires_user_judgement=True -> skips calendar & arms flag
    r_first = client.post(
        "/api/session/sess_r1/task/submit",
        json={"task_id": "draw_1", "user_input": {"lines": [[0, 0, 10, 10]]}},
    )
    assert r_first.status_code == 200
    assert session_obj.ui_state.get("pending_user_judgement_task_ref") == "mod/draw_1"
    assert cal.get_complex_progress("comp_route") is None

    # 3) Follow-up audit_control submit now succeeds (200), clears flag, and records attempt
    r_audit = client.post(
        "/api/session/sess_r1/task/submit",
        json={
            "task_id": "draw_1",
            "user_input": {},
            "audit_control": {"enabled": True, "mode": "force_success"},
        },
    )
    assert r_audit.status_code == 200
    assert "pending_user_judgement_task_ref" not in session_obj.ui_state
    prog_after_audit = cal.get_complex_progress("comp_route")
    assert prog_after_audit is not None
    assert prog_after_audit.total_tasks_completed == 1
    assert "mod/draw_1" in prog_after_audit.unique_mastered_items

    # 4) /task/next reporting iteration_completed triggers record_session_stage_completion
    session_api.next_task.return_value = {
        "ok": False,
        "error": "iteration_completed",
        "iteration": 1,
        "has_next_iteration": True,
    }
    r_next = client.post("/api/session/sess_r1/task/next")
    assert r_next.status_code == 400
    prog_after_stage = cal.get_complex_progress("comp_route")
    assert prog_after_stage is not None
    assert prog_after_stage.stability == 1.0
    assert prog_after_stage.last_completed_stage_key == "sess_r1:stage:1"
    assert prog_after_stage.get_next_review_date(date.today()) == date.today() + timedelta(days=1)
