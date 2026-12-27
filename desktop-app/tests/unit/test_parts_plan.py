import sys
from datetime import datetime
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

from flask import Flask


DESKTOP_APP_PATH = Path(__file__).resolve().parents[2]
if str(DESKTOP_APP_PATH) not in sys.path:
    sys.path.insert(0, str(DESKTOP_APP_PATH))

import routes.quick_access_routes as quick_access_routes
from services.adaptive_session_manager import AdaptiveSessionManager
from services.calendar.calendar_service import CalendarService
from services.calendar.models import ComplexProgress, ComplexStatus
from services.session_repository import SessionRepository
from task_system.core.models.complex_models import ChainDefinition, Complex, ComplexSettings


class _FakeDifficultyManager:
    def __init__(self, levels_by_ref=None):
        self.levels_by_ref = levels_by_ref or {}

    def get_available_levels(self, task_type, task_ref):
        if task_ref in self.levels_by_ref:
            return list(self.levels_by_ref[task_ref])
        return [1, 2]

    def get_smart_retry_config(self):
        return {
            "near_offset": 2,
            "near_jitter_max": 0,
            "max_copies": 5,
            "training_control_enabled": True,
        }


def _make_storage(meta_by_ref):
    storage = MagicMock()

    def _load(module_id, topic_id, task_id):
        ref = f"{module_id}/{topic_id}/{task_id}"
        info = meta_by_ref.get(ref)
        if not info:
            return None
        content = {}
        if info.get("questions") is not None:
            content["questions"] = info["questions"]
        return {
            "task_data": {
                "type": info.get("type", "click"),
                "subtype": info.get("subtype"),
                "name": info.get("name", task_id),
                "content": content,
            },
            "metadata": {
                "type": info.get("type", "click"),
                "subtype": info.get("subtype"),
                "name": info.get("name", task_id),
            },
        }

    storage.load_task.side_effect = _load
    return storage


def _build_large_complex(tmp_path):
    # 12 tasks (~2.5 min each for open_answer, ~1.5 min for click) + 1 chain of 2 tasks
    refs = []
    meta = {}
    for i in range(1, 13):
        ref = f"m1/t1/task_{i:02d}"
        refs.append(ref)
        t_type = "open_answer" if i % 3 == 0 else "click"
        meta[ref] = {"type": t_type, "name": f"Кейс {i:02d}"}

    complex_obj = Complex(
        id="cx_parts_demo",
        name="ОГК: Педиатрия",
        tasks=refs,
        chains=[
            ChainDefinition(
                tasks=["m1/t1/task_01", "m1/t1/task_02"],
                shuffle_mode="never",
            )
        ],
        settings=ComplexSettings(),
    )
    storage = _make_storage(meta)
    complex_service = MagicMock()
    complex_service.get_complex.return_value = complex_obj
    upm = MagicMock()
    upm.user_id = "u1"
    repo = SessionRepository(data_dir=str(tmp_path / "sessions"))
    asm = AdaptiveSessionManager(
        complex_service=complex_service,
        user_progress_manager=upm,
        difficulty_manager=_FakeDifficultyManager(),
        storage_service=storage,
        session_repository=repo,
    )
    asm._check_task_file_exists = lambda ref: ref in meta
    return complex_obj, asm


def test_slice_chunks_into_sprints_modes_and_chain_integrity(tmp_path):
    complex_obj, asm = _build_large_complex(tmp_path)

    # 11 chunks total (1 chain of 2 + 10 single tasks)
    plan_auto = asm.build_stage_parts_plan(complex_obj, stage=1)
    assert plan_auto["remaining_chunks"] == 11
    assert plan_auto["total_items"] == 12
    assert sum(p["item_count"] for p in plan_auto["parts"]) == 12
    assert sum(plan_auto["chunk_counts"]) == 11

    # Mode: minutes = 10 -> splits into multiple parts
    plan_10m = asm.build_stage_parts_plan(
        complex_obj,
        stage=1,
        override_preferences={"mode": "minutes", "target_minutes": 10},
    )
    assert plan_10m["preferences"] == {"mode": "minutes", "target_minutes": 10}
    assert len(plan_10m["parts"]) >= 2
    assert sum(p["item_count"] for p in plan_10m["parts"]) == 12

    # Mode: parts = 3 -> exactly 3 balanced parts, chain never split
    plan_3p = asm.build_stage_parts_plan(
        complex_obj,
        stage=1,
        override_preferences={"mode": "parts", "target_parts": 3},
    )
    assert len(plan_3p["parts"]) == 3
    assert sum(p["chunk_count"] for p in plan_3p["parts"]) == 11
    assert sum(p["chain_count"] for p in plan_3p["parts"]) == 1

    # Mode: parts = 1 (all at once) -> single undivided part
    plan_all = asm.build_stage_parts_plan(
        complex_obj,
        stage=1,
        override_preferences={"mode": "parts", "target_parts": 1},
    )
    assert len(plan_all["parts"]) == 1
    assert plan_all["parts"][0]["item_count"] == 12

    # Mode: custom boundaries [2, 4, 5] -> exact chunk counts
    plan_custom = asm.build_stage_parts_plan(
        complex_obj,
        stage=1,
        override_preferences={"mode": "custom", "chunk_counts": [2, 4, 5]},
    )
    assert plan_custom["custom_fallback"] is False
    assert plan_custom["chunk_counts"] == [2, 4, 5]
    assert [p["chunk_count"] for p in plan_custom["parts"]] == [2, 4, 5]

    # Mode: stale custom boundaries (wrong sum) -> graceful fallback to auto
    plan_stale = asm.build_stage_parts_plan(
        complex_obj,
        stage=1,
        override_preferences={"mode": "custom", "chunk_counts": [2, 2]},
    )
    assert plan_stale["custom_fallback"] is True
    assert plan_stale["preferences"] == {"mode": "auto"}
    assert sum(plan_stale["chunk_counts"]) == 11


def test_build_stage_parts_plan_preserves_completed_sprints(tmp_path):
    complex_obj, asm = _build_large_complex(tmp_path)
    initial = asm.build_stage_parts_plan(
        complex_obj,
        stage=1,
        override_preferences={"mode": "parts", "target_parts": 3},
    )
    # Mark first 3 tasks as already completed in sprint 1
    completed_keys = ["m1/t1/task_03", "m1/t1/task_04", "m1/t1/task_05"]
    progress = ComplexProgress(
        complex_id=complex_obj.id,
        user_id="u1",
        status=ComplexStatus.IN_PROGRESS,
        active_stage_plan={
            "stage": 1,
            "sprints_completed": 1,
            "sprint_total_estimate": 3,
            "completed_item_keys": completed_keys,
            "ordered_item_keys": [f"m1/t1/task_{i:02d}" for i in range(1, 13)],
        },
        sprint_preferences={"mode": "parts", "target_parts": 2},
    )
    mid_plan = asm.build_stage_parts_plan(complex_obj, stage=1, progress_snapshot=progress)
    assert mid_plan["sprints_completed"] == 1
    assert mid_plan["completed_items"] == 3
    assert mid_plan["remaining_items"] == 9
    assert len(mid_plan["parts"]) == 2
    assert mid_plan["parts"][0]["part_index"] == 2
    assert mid_plan["parts"][0]["status"] == "next"
    assert mid_plan["parts"][1]["part_index"] == 3
    assert mid_plan["sprint_total"] == 3
    assert initial["total_items"] == 12


def test_complex_progress_and_start_session_honor_sprint_preferences(tmp_path):
    complex_obj, asm = _build_large_complex(tmp_path)

    # Round-trip ComplexProgress serialization
    prog = ComplexProgress(
        complex_id=complex_obj.id,
        user_id="u1",
        status=ComplexStatus.NEW,
        sprint_preferences={"mode": "parts", "target_parts": 4, "planned_parts_count": 4},
    )
    restored = ComplexProgress.from_dict(prog.to_dict())
    assert restored.sprint_preferences == {"mode": "parts", "target_parts": 4, "planned_parts_count": 4}

    # CalendarService save_sprint_preferences persists & updates active_stage_plan
    cal = CalendarService(user_id="u1", data_dir=str(tmp_path / "calendar"))
    cal.ensure_active_stage_plan(
        complex_obj.id,
        {"stage": 1, "ordered_item_keys": complex_obj.tasks, "sprint_total_estimate": 2},
    )
    saved_prog = cal.save_sprint_preferences(
        complex_obj.id,
        {"mode": "parts", "target_parts": 4},
        stage=1,
        sprint_total_estimate=4,
    )
    assert saved_prog.sprint_preferences["mode"] == "parts"
    assert saved_prog.sprint_preferences["planned_parts_count"] == 4
    assert saved_prog.active_stage_plan["sprint_total_estimate"] == 4

    # start_session uses saved sprint_preferences -> sprint_total == 4
    session = asm.start_session(
        complex_obj.id,
        user_id="u1",
        session_mode="stage",
        target_stage=1,
        progress_snapshot=saved_prog,
        now=datetime(2026, 6, 1, 10, 0),
    )
    assert session.sprint_total == 4
    assert len(session.queue) < 12

    # Reset to auto clears sprint_preferences
    reset_prog = cal.save_sprint_preferences(
        complex_obj.id,
        {"mode": "auto"},
        stage=1,
        sprint_total_estimate=1,
    )
    assert reset_prog.sprint_preferences == {}


def test_parts_plan_http_routes_get_post_and_validation(tmp_path, monkeypatch):
    complex_obj, asm = _build_large_complex(tmp_path)
    cal = CalendarService(user_id="u1", data_dir=str(tmp_path / "cal_http"))

    class _FakeSessionAPI:
        def __init__(self):
            self._session_manager = asm

        def get_stage_parts_plan(self, complex_id, user_id=None, *, stage=None, progress_snapshot=None, override_preferences=None):
            if complex_id != complex_obj.id:
                return {"ok": False, "error": "complex_not_found"}
            plan = asm.build_stage_parts_plan(
                complex_obj,
                stage=stage,
                progress_snapshot=progress_snapshot,
                override_preferences=override_preferences,
            )
            return {"ok": True, "plan": plan}

    fake_ctx = SimpleNamespace(
        session_api=_FakeSessionAPI(),
        workspace_limits_service=None,
        user_id="u1",
    )
    monkeypatch.setattr(quick_access_routes, "get_ctx", lambda: fake_ctx)
    monkeypatch.setattr(quick_access_routes, "get_extra", lambda key: cal if key == "calendar_service" else None)
    monkeypatch.setattr(quick_access_routes, "_resolve_effective_user_id", lambda uid=None: uid or "u1")
    monkeypatch.setattr(quick_access_routes, "_linked_complex_start_unavailable", lambda ctx, uid, cid: None)

    app = Flask(__name__)
    app.register_blueprint(quick_access_routes.quick_access_bp)
    client = app.test_client()

    # GET preview with parts=3
    r_get = client.get(f"/api/complexes/{complex_obj.id}/parts-plan?mode=parts&target_parts=3")
    assert r_get.status_code == 200
    body = r_get.get_json()
    assert body["ok"] is True
    assert len(body["plan"]["parts"]) == 3
    assert body["plan"]["parts"][0]["type_counts"]

    # POST save custom boundaries [3, 4, 4]
    r_post = client.post(
        f"/api/complexes/{complex_obj.id}/parts-plan",
        json={"stage": 1, "mode": "custom", "chunk_counts": [3, 4, 4]},
    )
    assert r_post.status_code == 200
    saved_body = r_post.get_json()
    assert saved_body["saved"] is True
    assert saved_body["plan"]["chunk_counts"] == [3, 4, 4]

    # Subsequent GET without overrides returns persisted custom split
    r_get2 = client.get(f"/api/complexes/{complex_obj.id}/parts-plan")
    assert r_get2.status_code == 200
    assert r_get2.get_json()["plan"]["chunk_counts"] == [3, 4, 4]

    # Invalid mode -> 400
    assert client.get(f"/api/complexes/{complex_obj.id}/parts-plan?mode=bogus").status_code == 400
    # Invalid custom sum -> 400 on POST
    assert client.post(
        f"/api/complexes/{complex_obj.id}/parts-plan",
        json={"stage": 1, "mode": "custom", "chunk_counts": [1, 1]},
    ).status_code == 400
    # Guest POST -> 403
    assert client.post(
        f"/api/complexes/{complex_obj.id}/parts-plan",
        json={"user_id": "guest", "mode": "parts", "target_parts": 2},
    ).status_code == 403
    # Unknown complex -> 404
    assert client.get("/api/complexes/nonexistent/parts-plan").status_code == 404


def test_parts_plan_warmup_and_part_counts_match_session_queue_exact(tmp_path):
    """Exact parity: warmup_count + sum(parts[:k].item_count) == len(session.queue) in S1."""
    complex_obj, asm = _build_large_complex(tmp_path)

    # Initial state (0 done): warmup_count == 0, remaining_items == 12
    initial_plan = asm.build_stage_parts_plan(
        complex_obj,
        stage=1,
        override_preferences={"mode": "parts", "target_parts": 3},
    )
    assert initial_plan["warmup_count"] == 0
    assert initial_plan["remaining_items"] == 12

    # Simulate Part 1 already completed (first 5 tasks done, 2 with old review to trigger warmup)
    done_refs = complex_obj.tasks[:5]
    done_keys = list(done_refs)
    progress_snapshot = {
        "unlocked_tier": 0,
        "current_stage": 1,
        "active_stage_plan": {
            "stage": 1,
            "sprints_completed": 1,
            "sprint_total_estimate": 3,
            "last_sprint_at": "2020-01-01T00:00:00Z",
            "completed_item_keys": done_keys,
        },
        "sprint_preferences": {"mode": "parts", "target_parts": 2},
        "item_states": {
            done_keys[0]: {"stability": 1.0, "last_reviewed_at": "2020-01-01T00:00:00Z", "last_review": "2020-01-01T00:00:00Z"},
            done_keys[1]: {"stability": 1.0, "last_reviewed_at": "2020-01-01T00:00:00Z", "last_review": "2020-01-01T00:00:00Z"},
        },
    }

    plan = asm.build_stage_parts_plan(
        complex_obj,
        stage=1,
        progress_snapshot=progress_snapshot,
    )
    assert plan["remaining_items"] == 7
    assert plan["warmup_count"] >= 1
    assert plan["warmup_minutes"] > 0
    assert len(plan["parts"]) == 2

    # Start S1 session for 1 part -> queue length MUST match warmup_count + parts[0].item_count
    s_one = asm.start_session(
        complex_obj.id,
        "u1",
        session_mode="stage",
        target_stage=1,
        progress_snapshot=progress_snapshot,
        parts_count=1,
    )
    assert len(s_one.queue) == plan["warmup_count"] + plan["parts"][0]["item_count"]

    # Start S1 session for "all" -> queue length MUST match warmup_count + remaining_items
    s_all = asm.start_session(
        complex_obj.id,
        "u1",
        session_mode="stage",
        target_stage=1,
        progress_snapshot=progress_snapshot,
        parts_count="all",
    )
    assert len(s_all.queue) == plan["warmup_count"] + plan["remaining_items"]
    assert len(s_all.queue) == plan["warmup_count"] + sum(p["item_count"] for p in plan["parts"])

