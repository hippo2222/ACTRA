from datetime import datetime
from unittest.mock import MagicMock

from api.session_api import SessionAPI
from services.adaptive_session_manager import ComplexSession, QueuedTask, SessionTaskResult


def _make_api(session_obj, storage_map):
    session_manager = MagicMock()
    session_manager.get_session.return_value = session_obj
    controller = MagicMock()
    controller.current_session_id = session_obj.id
    controller.task_controller.difficulty_manager = None
    storage_service = MagicMock()
    storage_service.load_task.side_effect = lambda m, t, tid: storage_map.get(f"{m}/{t}/{tid}")
    return SessionAPI(
        session_controller=controller,
        adaptive_session_manager=session_manager,
        complex_service=MagicMock(),
        storage_service=storage_service,
        statistics_service=MagicMock(),
    )


def test_history_meta_marks_only_green_slots_reviewable_even_after_retry():
    session = ComplexSession(
        id="sess_hist_1",
        complex_id="comp_1",
        user_id="user_1",
        start_time=datetime.utcnow(),
        iteration=1,
        current_task_index=3,
        queue=[
            QueuedTask(task_ref="m/t/task_fail", difficulty=1, is_retry=False),
            QueuedTask(task_ref="m/t/task_ok", difficulty=1, is_retry=False),
            QueuedTask(task_ref="m/t/task_fail", difficulty=1, is_retry=True),
            QueuedTask(task_ref="m/t/task_cur", difficulty=1, is_retry=False),
        ],
        completed_tasks=[
            SessionTaskResult(
                task_ref="m/t/task_fail",
                success=False,
                score=0.0,
                time_spent=10.0,
                difficulty=1,
                iteration_index=1,
                details={"task_name": "Проваленный слот"},
            ),
            SessionTaskResult(
                task_ref="m/t/task_ok",
                success=True,
                score=100.0,
                time_spent=12.0,
                difficulty=1,
                iteration_index=1,
                details={"task_name": "Верное задание", "user_answer": "Мой ответ"},
            ),
            SessionTaskResult(
                task_ref="m/t/task_fail",
                success=True,
                score=100.0,
                time_spent=9.0,
                difficulty=1,
                iteration_index=1,
                details={"task_name": "Закреплено на retry"},
            ),
        ],
    )
    meta = SessionAPI._build_queue_history_meta(session, 3)
    assert len(meta) == 3
    # Old red slot stays locked even though its retry later succeeded!
    assert meta[0]["verdict"] == "fail"
    assert meta[0]["reviewable"] is False
    # Green initial slot is reviewable
    assert meta[1]["verdict"] == "ok"
    assert meta[1]["reviewable"] is True
    assert meta[1]["title"] == "Верное задание"
    # Green retry slot is reviewable
    assert meta[2]["verdict"] == "ok"
    assert meta[2]["reviewable"] is True


def test_get_history_task_allows_green_blocks_red_and_preserves_session_state():
    session = ComplexSession(
        id="sess_hist_2",
        complex_id="comp_1",
        user_id="user_1",
        start_time=datetime.utcnow(),
        iteration=1,
        current_task_index=2,
        queue=[
            QueuedTask(task_ref="m/t/oa_ok", difficulty=1, is_retry=False),
            QueuedTask(task_ref="m/t/oa_fail", difficulty=1, is_retry=False),
            QueuedTask(task_ref="m/t/oa_cur", difficulty=1, is_retry=False),
        ],
        completed_tasks=[
            SessionTaskResult(
                task_ref="m/t/oa_ok",
                success=True,
                score=100.0,
                time_spent=8.0,
                difficulty=1,
                iteration_index=1,
                details={"user_answer": "Трахея смещена", "reference_answer": "Трахея смещена"},
            ),
            SessionTaskResult(
                task_ref="m/t/oa_fail",
                success=False,
                score=0.0,
                time_spent=8.0,
                difficulty=1,
                iteration_index=1,
                details={"user_answer": "Не знаю"},
            ),
        ],
    )
    storage_map = {
        "m/t/oa_ok": {
            "task_data": {
                "type": "open_answer",
                "name": "Смещение трахеи",
                "content": {"question": "Что видно?", "reference_answer": "Трахея смещена"},
            },
            "answer_key": {"reference_answer": "Трахея смещена"},
        },
        "m/t/oa_fail": {
            "task_data": {
                "type": "open_answer",
                "name": "Пневмоторакс",
                "content": {"question": "Что видно?", "reference_answer": "Пневмоторакс"},
            },
            "answer_key": {"reference_answer": "Пневмоторакс"},
        },
    }
    api = _make_api(session, storage_map)

    # Green slot succeeds without mutating current_task_index
    ok_resp = api.get_history_task("sess_hist_2", 0, user_id="user_1")
    assert ok_resp["ok"] is True
    assert ok_resp["status_code"] == 200
    assert ok_resp["history_item"]["task"]["is_history_review"] is True
    assert ok_resp["history_item"]["user_answer"] == {"answer": "Трахея смещена"}
    assert session.current_task_index == 2

    # Red slot is blocked with 403
    fail_resp = api.get_history_task("sess_hist_2", 1, user_id="user_1")
    assert fail_resp["ok"] is False
    assert fail_resp["status_code"] == 403
    assert fail_resp["error"] == "history_slot_locked"

    # Current / future slot returns 404
    future_resp = api.get_history_task("sess_hist_2", 2, user_id="user_1")
    assert future_resp["ok"] is False
    assert future_resp["status_code"] == 404
