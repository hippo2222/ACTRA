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

    # history_meta resolves cached real titles via title_resolver without extra load_task calls
    api._task_title_cache["m/t/oa_ok"] = "Смещение трахеи"
    api._task_title_cache["m/t/oa_fail"] = "Пневмоторакс"
    meta = api._build_queue_history_meta(session, 2, title_resolver=api._resolve_task_title)
    assert meta[0]["title"] == "Смещение трахеи"
    assert meta[1]["title"] == "Пневмоторакс"


def test_get_history_task_restores_all_five_task_types_and_test_shuffle():
    session = ComplexSession(
        id="sess_hist_all5",
        complex_id="comp_1",
        user_id="user_1",
        start_time=datetime.utcnow(),
        iteration=1,
        current_task_index=5,
        queue=[
            QueuedTask(task_ref="m/t/click1", difficulty=1, is_retry=False),
            QueuedTask(task_ref="m/t/test1", difficulty=1, is_retry=False),
            QueuedTask(task_ref="m/t/seq1", difficulty=1, is_retry=False),
            QueuedTask(task_ref="m/t/img1", difficulty=1, is_retry=False),
            QueuedTask(task_ref="m/t/oa1", difficulty=1, is_retry=False),
            QueuedTask(task_ref="m/t/cur", difficulty=1, is_retry=False),
        ],
        completed_tasks=[
            SessionTaskResult(
                task_ref="m/t/click1",
                success=True,
                score=100.0,
                time_spent=5.0,
                difficulty=1,
                iteration_index=1,
                details={"_history_user_input": {"clicks": [{"x": 120, "y": 240}]}},
            ),
            SessionTaskResult(
                task_ref="m/t/test1",
                success=True,
                score=100.0,
                time_spent=5.0,
                difficulty=1,
                iteration_index=1,
                details={
                    "_history_user_input": {"answers": {"q1": [0]}},
                    "per_question": {"q1": {"correct": True, "user_answer": [1], "correct_answer": [1]}},
                },
            ),
            SessionTaskResult(
                task_ref="m/t/seq1",
                success=True,
                score=100.0,
                time_spent=5.0,
                difficulty=1,
                iteration_index=1,
                details={"user_levels": [["b1", "b2"]]},
            ),
            SessionTaskResult(
                task_ref="m/t/img1",
                success=True,
                score=100.0,
                time_spent=5.0,
                difficulty=1,
                iteration_index=1,
                details={"user_labels": {"z1": "Аорта"}},
            ),
            SessionTaskResult(
                task_ref="m/t/oa1",
                success=True,
                score=100.0,
                time_spent=5.0,
                difficulty=1,
                iteration_index=1,
                details={"mode": "flashcard", "questions": {"q1": {"self_rating": "know"}, "q2": {"self_rating": "know"}}},
            ),
        ],
    )
    session.test_shuffle = {
        "m/t/test1@1": {
            "question_order": [0],
            "answer_order_by_question": {"0": [1, 0]},
        }
    }
    storage_map = {
        "m/t/click1": {"task_data": {"type": "click", "name": "Клик 1", "content": {}}, "answer_key": {}},
        "m/t/test1": {
            "task_data": {
                "type": "test",
                "name": "Тест 1",
                "content": {
                    "questions": [
                        {"id": "q1", "question": "Q?", "answers": [{"text": "Wrong"}, {"text": "Right"}]}
                    ]
                },
            },
            "answer_key": {},
        },
        "m/t/seq1": {"task_data": {"type": "sequence_assembly", "name": "Посл 1", "content": {}}, "answer_key": {}},
        "m/t/img1": {"task_data": {"type": "image_labeling", "name": "Подписи 1", "content": {}}, "answer_key": {}},
        "m/t/oa1": {"task_data": {"type": "open_answer", "name": "ОА 1", "content": {}}, "answer_key": {}},
    }
    api = _make_api(session, storage_map)

    r_click = api.get_history_task("sess_hist_all5", 0, user_id="user_1")
    assert r_click["history_item"]["user_answer"] == {"clicks": [{"x": 120, "y": 240}]}

    r_test = api.get_history_task("sess_hist_all5", 1, user_id="user_1")
    # Saved shuffle [1, 0] MUST be applied to test1 answers so index 0 is "Right"
    served_answers = r_test["history_item"]["task"]["task_data"]["content"]["questions"][0]["answers"]
    assert served_answers[0]["text"] == "Right"
    assert r_test["history_item"]["user_answer"] == {"answers": {"q1": [0]}}

    r_seq = api.get_history_task("sess_hist_all5", 2, user_id="user_1")
    assert r_seq["history_item"]["user_answer"] == {"levels": [["b1", "b2"]]}

    r_img = api.get_history_task("sess_hist_all5", 3, user_id="user_1")
    assert r_img["history_item"]["user_answer"] == {"answers": {"z1": "Аорта"}}

    r_oa = api.get_history_task("sess_hist_all5", 4, user_id="user_1")
    assert r_oa["history_item"]["user_answer"] == {"mode": "flashcard", "flashcard_ratings": {"q1": "know", "q2": "know"}}
