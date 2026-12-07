import json
import sys
from datetime import datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

from flask import Flask


DESKTOP_APP_PATH = Path(__file__).resolve().parents[2]
if str(DESKTOP_APP_PATH) not in sys.path:
    sys.path.insert(0, str(DESKTOP_APP_PATH))

import routes.quick_access_routes as quick_access_routes
import routes.session_routes as session_routes
from services.adaptive_session_manager import AdaptiveSessionManager
from services.calendar.calendar_service import CalendarService
from services.calendar.health_score_service import HealthScoreService
from services.calendar.models import ComplexProgress, ComplexStatus
from services.calendar.scheduler_service import SchedulerService
from services.session_repository import SessionRepository
from task_system.core.models.complex_models import ChainDefinition, Complex, ComplexSettings


class FakeDifficultyManager:
    def __init__(self, levels_by_ref=None):
        self.levels_by_ref = levels_by_ref or {}

    def get_available_levels(self, task_type, task_ref):
        if task_ref in self.levels_by_ref:
            return list(self.levels_by_ref[task_ref])
        if task_type in ("test", "draw", "image_labeling"):
            return [1, 2]
        return [1, 2, 3]

    def get_smart_retry_config(self):
        return {
            "near_offset": 2,
            "near_jitter_max": 0,
            "max_copies": 5,
            "training_control_enabled": True,
        }


def _make_storage_and_meta(meta_by_ref):
    storage = MagicMock()

    def _load(module_id, topic_id, task_id):
        ref = f"{module_id}/{topic_id}/{task_id}"
        if ref not in meta_by_ref:
            return None
        info = meta_by_ref[ref]
        content = {}
        if info.get("questions") is not None:
            content["questions"] = info["questions"]
        if info.get("mode"):
            content["mode"] = info["mode"]
        return {
            "task_data": {
                "type": info.get("type", "click"),
                "subtype": info.get("subtype"),
                "content": content,
            },
            "metadata": {
                "type": info.get("type", "click"),
                "subtype": info.get("subtype"),
            },
        }

    storage.load_task.side_effect = _load
    return storage


def _build_asm(complex_obj, meta_by_ref, levels_by_ref=None, data_dir=None):
    storage = _make_storage_and_meta(meta_by_ref)
    complex_service = MagicMock()
    complex_service.get_complex.return_value = complex_obj
    upm = MagicMock()
    upm.user_id = "u1"
    dm = FakeDifficultyManager(levels_by_ref=levels_by_ref)
    repo = SessionRepository(data_dir=str(data_dir)) if data_dir else MagicMock()
    asm = AdaptiveSessionManager(
        complex_service=complex_service,
        user_progress_manager=upm,
        difficulty_manager=dm,
        storage_service=storage,
        session_repository=repo,
    )
    asm._check_task_file_exists = lambda ref: ref in meta_by_ref
    return asm


def test_tier_promotion_and_flawless_gold_three_level_two_level_and_single_level(tmp_path):
    cal = CalendarService(data_dir=str(tmp_path / "cal"), user_id="u1")

    # 1. 3-level complex: Stage 1 -> Bronze, Stage 2 -> Silver, Stage 3 (1 err) -> Gold, Stage 3 (0 err) -> Glint
    prof_3 = {"tier_kind": "three_level", "max_stage": 3, "total_unique_items": 4}
    r1 = cal.record_session_stage_completion(
        complex_id="c3",
        session_id="s1",
        stage=1,
        first_attempt_results=[{"task_ref": f"m/t/t{i}", "success": True} for i in range(4)],
        tier_profile=prof_3,
    )
    assert r1["unlocked_tier"] == 1
    assert r1["flawless_gold"] is False
    assert r1["next_stage"] == 2

    r2 = cal.record_session_stage_completion(
        complex_id="c3",
        session_id="s2",
        stage=2,
        first_attempt_results=[{"task_ref": f"m/t/t{i}", "success": True} for i in range(4)],
        tier_profile=prof_3,
    )
    assert r2["unlocked_tier"] == 2
    assert r2["flawless_gold"] is False
    assert r2["next_stage"] == 3

    r3_err = cal.record_session_stage_completion(
        complex_id="c3",
        session_id="s3",
        stage=3,
        first_attempt_results=[
            {"task_ref": "m/t/t0", "success": False},
            {"task_ref": "m/t/t1", "success": True},
            {"task_ref": "m/t/t2", "success": True},
            {"task_ref": "m/t/t3", "success": True},
        ],
        tier_profile=prof_3,
    )
    assert r3_err["unlocked_tier"] == 3
    assert r3_err["flawless_gold"] is False

    r3_clean = cal.record_session_stage_completion(
        complex_id="c3",
        session_id="s4",
        stage=3,
        first_attempt_results=[{"task_ref": f"m/t/t{i}", "success": True} for i in range(4)],
        tier_profile=prof_3,
    )
    assert r3_clean["unlocked_tier"] == 3
    assert r3_clean["flawless_gold"] is True

    # Replaying Stage 3 later with an error must NOT downgrade flawless_gold
    r3_replay_err = cal.record_session_stage_completion(
        complex_id="c3",
        session_id="s5",
        stage=3,
        first_attempt_results=[
            {"task_ref": "m/t/t0", "success": False},
            {"task_ref": "m/t/t1", "success": True},
        ],
        tier_profile=prof_3,
    )
    assert r3_replay_err["flawless_gold"] is True

    # 2. 2-level complex: Stage 2 with 0 errors directly after Bronze -> instant Золото с бликом (auto Silver+Gold)
    prof_2 = {"tier_kind": "two_level", "max_stage": 2, "total_unique_items": 3}
    cal.record_session_stage_completion(
        complex_id="c2_err",
        session_id="a1",
        stage=1,
        first_attempt_results=[{"task_ref": f"m/t/t{i}", "success": True} for i in range(3)],
        tier_profile=prof_2,
    )
    r2_silver = cal.record_session_stage_completion(
        complex_id="c2_err",
        session_id="a2",
        stage=2,
        first_attempt_results=[
            {"task_ref": "m/t/t0", "success": False},
            {"task_ref": "m/t/t1", "success": True},
            {"task_ref": "m/t/t2", "success": True},
        ],
        tier_profile=prof_2,
    )
    assert r2_silver["unlocked_tier"] == 2
    assert r2_silver["flawless_gold"] is False

    cal.record_session_stage_completion(
        complex_id="c2_clean",
        session_id="b1",
        stage=1,
        first_attempt_results=[{"task_ref": f"m/t/t{i}", "success": False} for i in range(3)],
        tier_profile=prof_2,
    )
    r2_instant_gold = cal.record_session_stage_completion(
        complex_id="c2_clean",
        session_id="b2",
        stage=2,
        first_attempt_results=[{"task_ref": f"m/t/t{i}", "success": True} for i in range(3)],
        tier_profile=prof_2,
    )
    assert r2_instant_gold["unlocked_tier"] == 3
    assert r2_instant_gold["flawless_gold"] is True

    # 3. 1-level complex
    prof_1 = {"tier_kind": "single_level", "max_stage": 1, "total_unique_items": 2}
    r1_imp = cal.record_session_stage_completion(
        complex_id="c1_imp",
        session_id="x1",
        stage=1,
        first_attempt_results=[{"task_ref": "m/t/t0", "success": False}, {"task_ref": "m/t/t1", "success": True}],
        tier_profile=prof_1,
    )
    assert r1_imp["unlocked_tier"] == 1
    assert r1_imp["flawless_gold"] is False

    r1_perf = cal.record_session_stage_completion(
        complex_id="c1_perf",
        session_id="y1",
        stage=1,
        first_attempt_results=[{"task_ref": "m/t/t0", "success": True}, {"task_ref": "m/t/t1", "success": True}],
        tier_profile=prof_1,
    )
    assert r1_perf["unlocked_tier"] == 3
    assert r1_perf["flawless_gold"] is True


def test_minimum_15_min_sprint_rule_small_medium_vs_large_complex(tmp_path):
    # Small (5 tasks * 1.2 = 6m) and Medium (20 tasks * 1.2 = 24m): undivided 1 sitting
    for count in (5, 20):
        meta = {f"m/t/task_{i}": {"type": "click"} for i in range(count)}
        c = Complex(id=f"c_{count}", name="C", tasks=list(meta.keys()))
        asm = _build_asm(c, meta, data_dir=tmp_path / f"repo_{count}")
        sess = asm.start_session(c.id, "u1", session_mode="stage", target_stage=1)
        assert sess.sprint_total == 1
        assert len(sess.queue) == count

    # Large (30 tasks * 1.2 = 36m -> 2 sprints of 18m each >= 15m; 45 tasks * 1.2 = 54m -> 3 sprints >= 15m)
    for count, expected_sprints in ((30, 2), (45, 3)):
        meta = {f"m/t/task_{i}": {"type": "click"} for i in range(count)}
        c = Complex(id=f"c_{count}", name="Large", tasks=list(meta.keys()))
        asm = _build_asm(c, meta, data_dir=tmp_path / f"repo_{count}")
        sess = asm.start_session(c.id, "u1", session_mode="stage", target_stage=1)
        assert sess.sprint_total == expected_sprints
        sprint_mins = sum(float(t.estimated_minutes or 1.2) for t in sess.queue)
        assert sprint_mins >= 15.0
        rem_mins = (count - len(sess.queue)) * 1.2
        assert rem_mins >= 15.0


def test_complex_builder_chains_mixed_levels_shuffle_scattered_and_retry_fix(tmp_path):
    meta = {
        "m/t/chain_test": {"type": "test", "questions": [{"id": "q1"}, {"id": "q2"}]},
        "m/t/chain_seq": {"type": "sequence_assembly"},
        "m/t/standalone_test": {"type": "test", "questions": [{"id": "q1"}, {"id": "q2"}]},
        "m/t/standalone_click": {"type": "click"},
        "m/t/ed_finisher": {"type": "click", "subtype": "error_detection", "mode": "text_errors"},
    }
    levels = {
        "m/t/chain_test": [1, 2],
        "m/t/chain_seq": [1, 2, 3],
        "m/t/standalone_test": [1, 2],
        "m/t/standalone_click": [1, 2, 3],
        "m/t/ed_finisher": [1, 2, 3],
    }
    c = Complex(
        id="c_builder",
        name="Builder Compat",
        tasks=list(meta.keys()),
        chains=[ChainDefinition(tasks=["m/t/chain_test", "m/t/chain_seq"], shuffle_mode="never")],
        settings=ComplexSettings(test_question_display_modes={"m/t/standalone_test": "scattered"}),
    )
    asm = _build_asm(c, meta, levels_by_ref=levels, data_dir=tmp_path / "repo")

    # Stage 1: standalone_test scattered (2 slots), ed_finisher deferred until stage 3
    s1 = asm.start_session(c.id, "u1", session_mode="stage", target_stage=1)
    assert [t.task_ref for t in s1.queue if t.task_ref == "m/t/standalone_test"] == [
        "m/t/standalone_test",
        "m/t/standalone_test",
    ]
    assert "m/t/ed_finisher" not in [t.task_ref for t in s1.queue]

    # Test task Smart Retry in mode="stage" must stay inside current Sprint (end_of_phase, NEVER deferred_retry_tasks)
    first_task = asm.get_next_task(s1.id)
    assert first_task is not None
    asm.submit_result(
        s1.id,
        {
            "task_ref": "m/t/chain_test",
            "success": False,
            "score": 0,
            "time_spent": 5,
            "difficulty": 1,
            "details": {"task_type": "test", "failed_subtests": [{"index": 0}]},
        },
    )
    assert s1.deferred_retry_tasks == []

    # Exhausting queue in stage mode must end_session cleanly without jumping to stage+1
    while asm.get_next_task(s1.id) is not None:
        pass
    assert s1.is_active is False
    assert s1.is_completed is True
    assert s1.iteration == 1

    # Stage 3 (floor rule): chain_seq keeps chain_test (at difficulty=2) contiguous;
    # standalone_test ([1, 2]) is preserved at its max allowed level <= 3 (difficulty=2); ed_finisher included.
    s3 = asm.start_session(c.id, "u1", session_mode="stage", target_stage=3)
    refs_s3 = [t.task_ref for t in s3.queue]
    assert "m/t/standalone_test" in refs_s3
    standalone_s3_items = [t for t in s3.queue if t.task_ref == "m/t/standalone_test"]
    assert len(standalone_s3_items) == 2
    assert all(t.difficulty == 2 for t in standalone_s3_items)
    assert "m/t/ed_finisher" in refs_s3
    assert "m/t/chain_test" in refs_s3 and "m/t/chain_seq" in refs_s3
    idx_ct = refs_s3.index("m/t/chain_test")
    assert refs_s3[idx_ct + 1] == "m/t/chain_seq"
    assert s3.queue[idx_ct].difficulty == 2
    assert s3.queue[idx_ct + 1].difficulty == 3


def test_floor_stage_progression_preserves_lower_max_tasks_on_higher_stages(tmp_path):
    meta = {
        "m/t/l1_only": {"type": "test", "questions": [{"id": "q1"}]},
        "m/t/l12_click": {"type": "click"},
        "m/t/l123_oa": {"type": "open_answer"},
        "m/t/l2_only": {"type": "test", "questions": [{"id": "q1"}]},
        "m/t/l13_seq": {"type": "sequence_assembly"},
        "m/t/ed_fin": {"type": "click", "subtype": "error_detection", "mode": "text_errors"},
    }
    levels = {
        "m/t/l1_only": [1],
        "m/t/l12_click": [1, 2],
        "m/t/l123_oa": [1, 2, 3],
        "m/t/l2_only": [2],
        "m/t/l13_seq": [1, 3],
        "m/t/ed_fin": [1, 2, 3],
    }
    c = Complex(id="c_floor", name="Floor Progression", tasks=list(meta.keys()))
    asm = _build_asm(c, meta, levels_by_ref=levels, data_dir=tmp_path / "repo_floor")

    s1 = asm.start_session(c.id, "u1", session_mode="stage", target_stage=1)
    s1_map = {t.task_ref: t.difficulty for t in s1.queue}
    assert s1_map == {
        "m/t/l1_only": 1,
        "m/t/l12_click": 1,
        "m/t/l123_oa": 1,
        "m/t/l13_seq": 1,
    }

    s2 = asm.start_session(c.id, "u1", session_mode="stage", target_stage=2)
    s2_map = {t.task_ref: t.difficulty for t in s2.queue}
    assert s2_map == {
        "m/t/l1_only": 1,
        "m/t/l12_click": 2,
        "m/t/l123_oa": 2,
        "m/t/l2_only": 2,
        "m/t/l13_seq": 1,
    }

    s3 = asm.start_session(c.id, "u1", session_mode="stage", target_stage=3)
    s3_map = {t.task_ref: t.difficulty for t in s3.queue}
    assert s3_map == {
        "m/t/l1_only": 1,
        "m/t/l12_click": 2,
        "m/t/l123_oa": 3,
        "m/t/l2_only": 2,
        "m/t/l13_seq": 3,
        "m/t/ed_fin": 3,
    }

    # Verify shuffle_mode="only_iteration_3" stays ordered on stage 1 and activates on stage 3
    c_shuf = Complex(
        id="c_shuf",
        name="Chain Shuffle",
        tasks=[f"m/t/chain_{i}" for i in range(6)],
        chains=[ChainDefinition(tasks=[f"m/t/chain_{i}" for i in range(6)], shuffle_mode="only_iteration_3")],
    )
    meta_shuf = {f"m/t/chain_{i}": {"type": "sequence_assembly"} for i in range(6)}
    asm_shuf = _build_asm(c_shuf, meta_shuf, levels_by_ref={k: [1, 2, 3] for k in meta_shuf}, data_dir=tmp_path / "repo_shuf")
    shuf_s1 = asm_shuf.start_session(c_shuf.id, "u1", session_mode="stage", target_stage=1)
    assert [t.task_ref for t in shuf_s1.queue] == [f"m/t/chain_{i}" for i in range(6)]
    shuf_s3 = asm_shuf.start_session(c_shuf.id, "u1", session_mode="stage", target_stage=3)
    assert [t.task_ref for t in shuf_s3.queue] != [f"m/t/chain_{i}" for i in range(6)]
    assert set(t.task_ref for t in shuf_s3.queue) == set(f"m/t/chain_{i}" for i in range(6))


def test_long_pause_31_days_warmup_ebbinghaus_savings_and_sprint_completion(tmp_path):
    count = 30
    meta = {f"m/t/task_{i}": {"type": "click"} for i in range(count)}
    c = Complex(id="c_long", name="Long Complex", tasks=list(meta.keys()))
    cal = CalendarService(data_dir=str(tmp_path / "cal"), user_id="u1")
    asm = _build_asm(c, meta, data_dir=tmp_path / "repo")

    t0 = datetime(2026, 1, 1, 10, 0, 0)
    sess1 = asm.start_session(c.id, "u1", session_mode="stage", target_stage=1, now=t0)
    cal.ensure_active_stage_plan(
        c.id,
        {
            "stage": 1,
            "ordered_item_keys": sess1.stage_ordered_item_keys,
            "sprint_total_estimate": sess1.sprint_total,
        },
        now=t0,
    )

    first_attempt_results = []
    for item_key in sess1.sprint_item_keys:
        cal.record_task_attempt(
            task_id=item_key.split("/")[-1],
            complex_id=c.id,
            user_grading=1,
            response_time_seconds=10,
            task_ref=item_key,
            session_id=sess1.id,
            stage=1,
            session_mode="stage",
            recorded_at=t0,
        )
        first_attempt_results.append({"task_ref": item_key, "success": True})

    sprint1_res = cal.record_sprint_completion(
        complex_id=c.id,
        session_id=sess1.id,
        stage=1,
        sprint_item_keys=sess1.sprint_item_keys,
        first_attempt_results=first_attempt_results,
        tier_profile=sess1.tier_profile,
        ordered_stage_item_keys=sess1.stage_ordered_item_keys,
        sprint_index=1,
        sprint_total=sess1.sprint_total,
        completed_at=t0,
    )
    assert sprint1_res["stage_completed"] is False
    assert sprint1_res["has_next_sprint"] is True

    # Simulate stale session file deletion after 31 days
    asm.session_repository.delete_session(c.id, "u1")
    t31 = t0 + timedelta(days=31)
    prog_before_s2 = cal.get_complex_progress(c.id)
    assert prog_before_s2 is not None and prog_before_s2.active_stage_plan is not None

    sess2 = asm.start_session(
        c.id,
        "u1",
        session_mode="stage",
        target_stage=1,
        progress_snapshot=prog_before_s2,
        now=t31,
    )
    assert sess2.warmup_count >= 2 and sess2.warmup_count <= 4
    warmup_slots = [t for t in sess2.queue if t.is_warmup]
    assert len(warmup_slots) == sess2.warmup_count
    assert all(w.task_ref in prog_before_s2.active_stage_plan["completed_item_keys"] for w in warmup_slots)
    assert set(sess2.sprint_item_keys).isdisjoint(set(sess1.sprint_item_keys))
    assert len(sess1.sprint_item_keys) + len(sess2.sprint_item_keys) == count

    # Ebbinghaus savings boost on warmup recall (must NOT mutate stage_completed_items errors/plan)
    w_ref = warmup_slots[0].task_ref
    prev_stab = float(prog_before_s2.item_states[w_ref]["stability"])
    cal.record_task_attempt(
        task_id=w_ref.split("/")[-1],
        complex_id=c.id,
        user_grading=1,
        response_time_seconds=8,
        task_ref=w_ref,
        session_id=sess2.id,
        stage=1,
        is_warmup=True,
        session_mode="stage",
        recorded_at=t31,
    )
    prog_mid = cal.get_complex_progress(c.id)
    assert float(prog_mid.item_states[w_ref]["stability"]) > prev_stab

    # Finish Sprint 2 -> stage closes cleanly & grants Bronze (unlocked_tier == 1)
    s2_results = [{"task_ref": k, "success": True} for k in sess2.sprint_item_keys]
    sprint2_res = cal.record_sprint_completion(
        complex_id=c.id,
        session_id=sess2.id,
        stage=1,
        sprint_item_keys=sess2.sprint_item_keys,
        first_attempt_results=s2_results,
        tier_profile=sess2.tier_profile,
        ordered_stage_item_keys=sess2.stage_ordered_item_keys,
        sprint_index=sess2.sprint_index,
        sprint_total=sess2.sprint_total,
        completed_at=t31,
    )
    assert sprint2_res["stage_completed"] is True
    assert sprint2_res["unlocked_tier"] == 1
    assert cal.get_complex_progress(c.id).active_stage_plan is None


def test_independent_review_does_not_collide_with_paused_stage_or_reset_plan(monkeypatch, tmp_path):
    meta = {f"m/t/task_{i}": {"type": "click"} for i in range(6)}
    c = Complex(id="c_rev", name="Review C", tasks=list(meta.keys()))
    cal = CalendarService(data_dir=str(tmp_path / "cal"), user_id="u1")

    t_old = datetime.now() - timedelta(days=10)
    cal.ensure_active_stage_plan(
        c.id,
        {"stage": 2, "ordered_item_keys": list(meta.keys()), "sprint_total_estimate": 2},
        now=t_old,
    )
    for k in list(meta.keys())[:2]:
        cal.record_task_attempt(
            task_id=k.split("/")[-1],
            complex_id=c.id,
            user_grading=0,
            response_time_seconds=12,
            task_ref=k,
            session_id="prev_s",
            stage=2,
            session_mode="stage",
            recorded_at=t_old,
        )

    asm = _build_asm(c, meta, data_dir=tmp_path / "repo")
    # Pause a stage session
    stage_sess = asm.start_session(c.id, "u1", session_mode="stage", target_stage=2, progress_snapshot=cal.get_complex_progress(c.id))
    asm.pause_session(stage_sess.id)

    # Start independent review session — must NOT get 409 and must NOT delete paused stage session!
    fake_api = SimpleNamespace(
        _session_manager=asm,
        start_session=lambda **kw: {
            "ok": True,
            "session_id": asm.start_session(
                kw["complex_id"],
                kw["user_id"],
                session_mode=kw["mode"],
                target_stage=kw.get("stage"),
                progress_snapshot=kw.get("progress_snapshot"),
            ).id,
        },
        get_session=lambda sid, user_id=None: asm.get_session(sid),
        mark_interrupted_session_as_paused=lambda s: s,
    )
    fake_ctx = SimpleNamespace(user_id="u1", session_api=fake_api)
    monkeypatch.setattr(quick_access_routes, "get_ctx", lambda: fake_ctx)
    monkeypatch.setattr(quick_access_routes, "get_extra", lambda name: cal if name == "calendar_service" else None)

    app = Flask(__name__)
    with app.test_request_context(
        f"/api/session/{c.id}/start",
        method="POST",
        json={"user_id": "u1", "mode": "review"},
    ):
        resp, status = quick_access_routes.start_complex_session(c.id)

    assert status == 200
    rev_id = resp.get_json()["session_id"]
    rev_sess = asm.get_session(rev_id)
    assert rev_sess is not None and rev_sess.session_mode == "review"
    # Review pulled only the 2 decayed/weak items without artificial padding
    assert len(rev_sess.queue) == 2
    # Paused stage session still intact both in memory and active list alongside review!
    assert asm.get_session(stage_sess.id) is not None and asm.get_session(stage_sess.id).paused is True
    active_items = session_routes._list_active_session_items(fake_api, "u1")
    assert {item["session_mode"] for item in active_items} == {"stage", "review"}

    # Completing review must NOT clear active_stage_plan or change current_stage
    cal.record_review_session_completion(
        complex_id=c.id,
        session_id=rev_id,
        first_attempt_results=[{"task_ref": q.task_ref, "success": True} for q in rev_sess.queue],
    )
    after_prog = cal.get_complex_progress(c.id)
    assert after_prog.active_stage_plan is not None
    assert after_prog.active_stage_plan["stage"] == 2
    assert after_prog.current_stage == 2


def test_daily_mix_prioritizes_decayed_and_weak_items_and_jsonb_roundtrip():
    scheduler = SchedulerService(health_service=HealthScoreService())
    now = datetime.now()
    prog = ComplexProgress(
        complex_id="c_mix",
        user_id="u1",
        status=ComplexStatus.IN_PROGRESS,
        health_score=0.80,
        unlocked_tier=2,
        flawless_gold=False,
        tier_stars={"1": 5, "2": 4},
        item_states={
            "m/t/fresh": {"stability": 30.0, "last_reviewed_at": now.isoformat(), "reps": 3, "lapses": 0},
            "m/t/decayed": {"stability": 1.0, "last_reviewed_at": (now - timedelta(days=5)).isoformat(), "reps": 1, "lapses": 1},
        },
        weak_items={"m/t/decayed": {"task_ref": "m/t/decayed", "fail_count": 2}},
        active_stage_plan={"stage": 3, "ordered_item_keys": ["m/t/fresh", "m/t/decayed"], "completed_item_keys": ["m/t/fresh"]},
        stage_first_attempt_errors={"1": 0, "2": 1},
    )

    task_pool = {
        "c_mix": [
            {"task_id": "fresh", "task_ref": "m/t/fresh", "task_type": "click", "duration": 60},
            {"task_id": "decayed", "task_ref": "m/t/decayed", "task_type": "test", "duration": 60},
        ]
    }
    selected = scheduler.select_review_tasks([prog], task_pool, count=1)
    assert len(selected) == 1
    assert selected[0].task_id == "decayed"

    # JSON / JSONB lossless round-trip
    raw_json = json.dumps(prog.to_dict(), ensure_ascii=False)
    restored = ComplexProgress.from_dict(json.loads(raw_json))
    assert restored.unlocked_tier == 2
    assert restored.flawless_gold is False
    assert restored.tier_stars == {"1": 5, "2": 4}
    assert restored.stage_first_attempt_errors == {"1": 0, "2": 1}
    assert restored.active_stage_plan == prog.active_stage_plan
    assert set(restored.item_states.keys()) == {"m/t/fresh", "m/t/decayed"}


def test_parts_count_multi_part_and_all_mode(tmp_path):
    """parts_count=1, 2, 'all' корректно объединяют сбалансированные части ступени."""
    count = 45
    meta = {f"m/t/task_{i}": {"type": "click"} for i in range(count)}
    c = Complex(id="c_45", name="Large 45-task Complex", tasks=list(meta.keys()))
    asm = _build_asm(c, meta, data_dir=tmp_path / "repo_parts")

    s_one = asm.start_session(c.id, "u1", session_mode="stage", target_stage=1, parts_count=1)
    assert s_one.sprint_total == 3
    assert 12 <= len(s_one.sprint_item_keys) <= 18

    s_two = asm.start_session(c.id, "u1", session_mode="stage", target_stage=1, parts_count=2)
    assert s_two.sprint_total == 2
    assert len(s_two.sprint_item_keys) > len(s_one.sprint_item_keys)
    assert len(s_two.sprint_item_keys) < count

    s_all = asm.start_session(c.id, "u1", session_mode="stage", target_stage=1, parts_count="all")
    assert s_all.sprint_total == 1
    assert len(s_all.sprint_item_keys) == count


def test_preview_complex_task_and_parts_count_route_validation(monkeypatch):
    """Проверка read-only endpoint предпросмотра задания и валидации parts_count на /start."""
    from flask import Flask
    import routes.quick_access_routes as qar

    captured_start_calls = []

    class _DummySessionAPI:
        def start_session(self, **kwargs):
            captured_start_calls.append(kwargs)
            return {"ok": True, "session_id": "sess_test_1"}

    class _DummyStorage:
        def load_task(self, category, task_id):
            if task_id == "t_click":
                return {"type": "click", "content": {"prompt": "Найдите СА-узел", "targets": []}}
            if task_id == "t_label":
                return {"type": "image_labeling", "content": {"prompt": "Подпишите зоны", "zones": []}}
            return None

    class _DummyCtx:
        user_id = "u1"
        session_api = _DummySessionAPI()
        storage_service = _DummyStorage()

    monkeypatch.setattr(qar, "get_ctx", lambda: _DummyCtx())
    monkeypatch.setattr(qar, "is_hosted_web_runtime", lambda: False)
    monkeypatch.setattr(qar, "_find_paused_session_for_mode", lambda *a, **kw: None)
    monkeypatch.setattr(qar, "_find_paused_session", lambda *a, **kw: None)
    monkeypatch.setattr(qar, "_assert_complex_start_not_archived", lambda *a, **kw: None)
    monkeypatch.setattr(qar, "_linked_complex_start_unavailable", lambda *a, **kw: None)
    monkeypatch.setattr(qar, "get_extra", lambda name: None)
    monkeypatch.setattr(
        qar,
        "_get_complex_by_id",
        lambda cid: {"id": "c1", "tasks": ["cat/t_click", "cat/t_label"]} if cid == "c1" else None,
    )

    app = Flask(__name__)
    app.register_blueprint(qar.quick_access_bp)
    client = app.test_client()

    # 1. Valid preview for click at difficulty=2
    r1 = client.get("/api/complexes/c1/tasks/0/preview?difficulty=2")
    assert r1.status_code == 200
    d1 = r1.get_json()
    assert d1["ok"] is True
    assert d1["task_type"] == "click"
    assert d1["difficulty"] == 2
    assert d1["task_data"]["_difficulty_level"] == 2

    # 2. Clamping unsupported difficulty=3 -> 2 for image_labeling
    r2 = client.get("/api/complexes/c1/tasks/1/preview?difficulty=3")
    assert r2.status_code == 200
    d2 = r2.get_json()
    assert d2["task_type"] == "image_labeling"
    assert d2["available_levels"] == [1, 2]
    assert d2["difficulty"] == 2

    # 3. Invalid difficulty & out-of-range task index
    assert client.get("/api/complexes/c1/tasks/0/preview?difficulty=9").status_code == 400
    assert client.get("/api/complexes/c1/tasks/99/preview").status_code == 404
    assert client.get("/api/complexes/missing/tasks/0/preview").status_code == 404

    # 4. parts_count validation on POST /api/session/<id>/start
    assert client.post("/api/session/c1/start", json={"mode": "stage", "parts_count": 0}).status_code == 400
    assert client.post("/api/session/c1/start", json={"mode": "stage", "parts_count": "bad"}).status_code == 400
    assert client.post("/api/session/c1/start", json={"mode": "stage", "parts_count": True}).status_code == 400

    r_ok = client.post("/api/session/c1/start", json={"mode": "stage", "stage": 1, "parts_count": "all"})
    assert r_ok.status_code == 200
    assert captured_start_calls[-1]["parts_count"] == "all"


def test_preview_complex_task_unwraps_storage_envelope_and_linked_snapshot(monkeypatch):
    """Реальный конверт storage_service.load_task (task_data/answer_key/metadata) и linked_library снапшот."""
    from flask import Flask
    import routes.quick_access_routes as qar

    click_envelope = {
        "task_data": {
            "type": "click",
            "meta": {"name": "Клик по коре"},
            "content": {
                "prompt": "Отметьте лобную долю",
                "image_asset_url": "/api/assets/asset_42/content",
            },
        },
        "answer_key": {
            "targets": [
                {"label": "Лобная доля", "shape": "polygon", "points": [[0.1, 0.2], [0.3, 0.2], [0.2, 0.4]]}
            ]
        },
        "metadata": {"id": "t_click", "name": "Клик по коре", "task_type": "click"},
    }
    test_envelope = {
        "task_data": {
            "type": "test",
            "meta": {"name": "Тест по нервам"},
            "content": {
                "questions": [
                    {"question": "II пара?", "options": ["Зрительный", "Блоковый"], "correct_answers": [0]}
                ]
            },
        },
        "answer_key": {"questions": [{"correct_answers": [0]}]},
        "metadata": {"id": "t_test", "name": "Тест по нервам", "task_type": "test"},
    }

    class _WrappedStorage:
        def load_task(self, module_id, topic_id, task_id):
            if (module_id, topic_id, task_id) == ("mod1", "top1", "t_click"):
                return click_envelope
            if (module_id, topic_id, task_id) == ("mod1", "top1", "t_test"):
                return test_envelope
            return None

    class _DummyCatalogService:
        def get_complex_library_entry(self, entry_id, requested_by_user_id=None):
            if entry_id != "entry_99":
                raise ValueError("library_entry_not_found")
            return {
                "library_entry": {"access_state": "active"},
                "snapshot": {
                    "complex": {"id": "linked_cx", "tasks": ["pub_mod/pub_top/t_snap"]},
                    "tasks": {"pub_mod/pub_top/t_snap": click_envelope},
                },
            }

    class _DummyCtx:
        user_id = "u1"
        storage_service = _WrappedStorage()
        catalog_service = _DummyCatalogService()

    monkeypatch.setattr(qar, "get_ctx", lambda: _DummyCtx())
    monkeypatch.setattr(qar, "is_hosted_web_runtime", lambda: False)
    monkeypatch.setattr(
        qar,
        "_get_complex_by_id",
        lambda cid: {"id": "c_env", "tasks": ["mod1/top1/t_click", "mod1/top1/t_test"]} if cid == "c_env" else None,
    )

    app = Flask(__name__)
    app.register_blueprint(qar.quick_access_bp)
    client = app.test_client()

    # 1. Click envelope unwrapped: no double-nesting, answer_key.targets preserved, L2 mode enhanced
    rc = client.get("/api/complexes/c_env/tasks/0/preview?difficulty=2")
    assert rc.status_code == 200
    dc = rc.get_json()
    assert dc["ok"] is True
    assert dc["task_type"] == "click"
    assert "task_data" not in dc["task_data"]
    assert dc["task_data"]["content"]["image_asset_url"] == "/api/assets/asset_42/content"
    assert dc["task_data"]["content"]["mode"] == "click_and_label"
    assert len(dc["answer_key"]["targets"]) == 1
    assert dc["answer_key"]["targets"][0]["label"] == "Лобная доля"
    assert dc["metadata"]["name"] == "Клик по коре"

    # 2. Test envelope unwrapped: L2 sets requires_text_input=True on inner content
    rt = client.get("/api/complexes/c_env/tasks/1/preview?difficulty=2")
    assert rt.status_code == 200
    dt = rt.get_json()
    assert dt["task_type"] == "test"
    assert dt["available_levels"] == [1, 2]
    assert dt["task_data"]["content"]["requires_text_input"] is True
    assert dt["task_data"]["content"]["questions"][0]["question"] == "II пара?"

    # 3. Linked catalog complex resolved from snapshot without touching local storage
    from services.linked_complex_runtime import build_linked_runtime_complex_id

    linked_cid = build_linked_runtime_complex_id("entry_99")
    rl = client.get(f"/api/complexes/{linked_cid}/tasks/0/preview?difficulty=1")
    assert rl.status_code == 200
    dl = rl.get_json()
    assert dl["ok"] is True
    assert dl["task_type"] == "click"
    assert dl["task_data"]["content"]["image_asset_url"] == "/api/assets/asset_42/content"
    assert len(dl["answer_key"]["targets"]) == 1


def test_author_complex_health_and_prune_broken_tasks(monkeypatch):
    """GET /api/author/complex-health и POST /api/complexes/<id>/prune-broken-tasks."""
    from flask import Flask
    import routes.quick_access_routes as qar

    saved_complexes = []
    c_obj = {
        "id": "cx_broken",
        "name": "Сломанный комплекс",
        "owner_user_id": "u1",
        "tasks": ["m1/t1/ok_1", "m1/t1/deleted_2", "badref"],
        "chains": [{"tasks": ["m1/t1/ok_1", "m1/t1/deleted_2"]}],
    }

    class _Repo:
        def list_task_refs(self):
            return [("m1", "t1", "ok_1")]

    class _Storage:
        content_repository = _Repo()

    class _ComplexSvc:
        def get_all_complexes(self):
            return [c_obj]

        def save_complex(self, obj):
            saved_complexes.append(obj)

    class _Ctx:
        user_id = "u1"
        storage_service = _Storage()
        complex_service = _ComplexSvc()

    monkeypatch.setattr(qar, "get_ctx", lambda: _Ctx())
    monkeypatch.setattr(qar, "is_hosted_web_runtime", lambda: False)
    monkeypatch.setattr(qar, "_get_complex_by_id", lambda cid: c_obj if cid == "cx_broken" else None)

    app = Flask(__name__)
    app.register_blueprint(qar.quick_access_bp)
    client = app.test_client()

    r1 = client.get("/api/author/complex-health")
    assert r1.status_code == 200
    d1 = r1.get_json()
    assert d1["ok"] is True
    assert d1["broken_count"] == 2
    assert d1["affected_complexes_count"] == 1
    assert [b["reason"] for b in d1["items"][0]["broken_tasks"]] == ["missing_task", "invalid_ref"]

    r2 = client.post("/api/complexes/cx_broken/prune-broken-tasks")
    assert r2.status_code == 200
    d2 = r2.get_json()
    assert d2["ok"] is True
    assert d2["removed_count"] == 2
    assert d2["remaining_count"] == 1
    assert c_obj["tasks"] == ["m1/t1/ok_1"]
    assert c_obj["chains"] == []
    assert len(saved_complexes) == 1

    r3 = client.get("/api/author/complex-health")
    assert r3.get_json()["broken_count"] == 0
