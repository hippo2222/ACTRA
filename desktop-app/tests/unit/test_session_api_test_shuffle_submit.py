import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock
import copy


DESKTOP_APP_PATH = Path(__file__).resolve().parents[2]
if str(DESKTOP_APP_PATH) not in sys.path:
    sys.path.insert(0, str(DESKTOP_APP_PATH))

from api.session_api import SessionAPI
from services.task_evaluator_service import EvaluationResult


class _EvalResult:
    def __init__(self) -> None:
        self.success = True
        self.score = 100.0
        self.details = {}


class _ScatteredEvaluatingTaskController:
    def __init__(self) -> None:
        self.current_task = None
        self.current_difficulty_level = None
        self.defer_progress_persistence = False
        self.task_state = None

    def is_task_loaded(self) -> bool:
        return self.current_task is not None

    def submit_answer(self, user_input):
        task_data = getattr(self.current_task, "task_data", {}) or {}
        content = task_data.get("content") if isinstance(task_data.get("content"), dict) else {}
        questions = content.get("questions") if isinstance(content.get("questions"), list) else []
        answers = user_input.get("answers") if isinstance(user_input, dict) else {}
        answers = answers if isinstance(answers, dict) else {}

        question_results = []
        per_question = {}
        correct_count = 0

        for index, question in enumerate(questions):
            qid_raw = question.get("id")
            qid = str(qid_raw) if qid_raw is not None else str(index)
            answer_options = question.get("answers") if isinstance(question.get("answers"), list) else []
            raw_answer = answers.get(qid)
            correct_option_ids = [
                option_index
                for option_index, option in enumerate(answer_options)
                if option.get("correct", False)
            ]
            is_correct = raw_answer in correct_option_ids
            if is_correct:
                correct_count += 1
            question_results.append(
                {
                    "question_id": qid,
                    "correct": is_correct,
                    "user_answer": raw_answer,
                    "correct_answer": correct_option_ids[0] if correct_option_ids else None,
                }
            )
            per_question[qid] = {
                "status": "correct" if is_correct else "incorrect",
                "correct_option_ids": correct_option_ids,
                "user_option_ids": [] if raw_answer is None else [raw_answer],
            }

        total_count = len(questions)
        return EvaluationResult(
            success=correct_count == total_count,
            message="ok",
            score=(correct_count / total_count * 100.0) if total_count else 0.0,
            metric="percent",
            details={
                "correct_count": correct_count,
                "total_count": total_count,
                "question_results": question_results,
                "per_question": per_question,
            },
        )


def test_submit_answer_remaps_shuffled_test_answer_indices():
    controller = MagicMock()
    controller.current_session_id = "sess_1"
    controller.current_task_ref = "module/topic/task_005"

    # Unshuffled task model loaded in controller: correct answer is original index 0.
    task_obj = MagicMock()
    task_obj.full_id = "module/topic/task_005"
    task_obj.task_data = {
        "type": "test",
        "content": {
            "questions": [
                {"id": 0, "answers": [{"correct": True}, {"correct": False}]},
                {"id": 1, "answers": [{"correct": True}, {"correct": False}]},
                {"id": 2, "answers": [{"correct": True}, {"correct": False}, {"correct": False}, {"correct": False}]},
            ]
        },
    }
    controller.task_controller = MagicMock()
    controller.task_controller.current_task = task_obj
    controller.submit_answer.return_value = _EvalResult()

    # Session shuffle says: for original question index 2, shuffled index 3 maps to original index 0.
    session = MagicMock()
    session.id = "sess_1"
    session.user_id = "u1"
    session.iteration = 1
    session.current_task_index = 0
    session.queue = [MagicMock(task_ref="module/topic/task_005")]
    session.test_shuffle = {
        "module/topic/task_005@1": {
            "question_order": [2, 0, 1],
            "answer_order_by_question": {
                "2": [3, 1, 2, 0],
            },
        }
    }

    session_manager = MagicMock()
    session_manager.get_session.return_value = session
    session_manager.session_repository = None

    api = SessionAPI(
        session_controller=controller,
        adaptive_session_manager=session_manager,
        complex_service=MagicMock(),
        storage_service=MagicMock(),
        statistics_service=MagicMock(),
    )

    user_input = {
        "answers": {"2": 3},
        "text_answers": {},
    }

    result = api.submit_answer("sess_1", "task_005", user_input)

    assert result is not None
    submitted_payload = controller.submit_answer.call_args[0][0]
    assert submitted_payload["answers"]["2"] == 0


def test_submit_answer_attaches_per_question_ui_in_shuffled_indices():
    controller = MagicMock()
    controller.current_session_id = "sess_1"
    controller.current_task_ref = "module/topic/task_005"

    task_obj = MagicMock()
    task_obj.full_id = "module/topic/task_005"
    task_obj.task_data = {
        "type": "test",
        "content": {
            "questions": [
                {"id": 0, "answers": [{"correct": True}, {"correct": False}]},
                {"id": 1, "answers": [{"correct": True}, {"correct": False}]},
                {"id": 2, "answers": [{"correct": True}, {"correct": False}, {"correct": False}, {"correct": False}]},
            ]
        },
    }
    controller.task_controller = MagicMock()
    controller.task_controller.current_task = task_obj

    eval_result = _EvalResult()
    eval_result.details = {
        "per_question": {
            "2": {
                "status": "correct",
                "correct_option_ids": [0],
                "user_option_ids": [0],
            }
        }
    }
    controller.submit_answer.return_value = eval_result

    session = MagicMock()
    session.id = "sess_1"
    session.user_id = "u1"
    session.iteration = 1
    session.current_task_index = 0
    session.queue = [MagicMock(task_ref="module/topic/task_005")]
    session.test_shuffle = {
        "module/topic/task_005@1": {
            "question_order": [2, 0, 1],
            "answer_order_by_question": {
                "2": [3, 1, 2, 0],
            },
        }
    }

    session_manager = MagicMock()
    session_manager.get_session.return_value = session
    session_manager.session_repository = None

    api = SessionAPI(
        session_controller=controller,
        adaptive_session_manager=session_manager,
        complex_service=MagicMock(),
        storage_service=MagicMock(),
        statistics_service=MagicMock(),
    )

    result = api.submit_answer("sess_1", "task_005", {"answers": {"2": 3}})

    assert result is not None
    assert result.details["per_question"]["2"]["correct_option_ids"] == [0]
    assert result.details["per_question_ui"]["2"]["correct_option_ids"] == [3]
    assert result.details["per_question_ui"]["2"]["user_option_ids"] == [3]


def test_scattered_group_payload_collects_adjacent_queue_slots():
    controller = MagicMock()
    controller.current_session_id = "sess_1"
    controller.current_task_ref = "module/topic/test_a"
    controller.task_controller = MagicMock()
    controller.task_controller.difficulty_manager = None

    slot_a = SimpleNamespace(
        task_ref="module/topic/test_a",
        difficulty=1,
        is_retry=False,
        origin_iteration=None,
        display_mode="scattered",
        source_task_ref="module/topic/test_a",
        test_question_index=1,
    )
    slot_b = SimpleNamespace(
        task_ref="module/topic/test_b",
        difficulty=1,
        is_retry=False,
        origin_iteration=None,
        display_mode="scattered",
        source_task_ref="module/topic/test_b",
        test_question_index=0,
    )
    session = SimpleNamespace(
        id="sess_1",
        user_id="u1",
        complex_id="complex_1",
        iteration=1,
        current_task_index=1,
        queue=[slot_a, slot_b],
        test_shuffle={},
        ui_state=None,
    )
    session_manager = MagicMock()
    session_manager.get_session.return_value = session
    session_manager.session_repository = None

    def load_task(module_id, topic_id, task_id):
        if task_id == "test_a":
            return {
                "task_data": {
                    "type": "test",
                    "content": {
                        "questions": [
                            {"id": "a0", "text": "A0", "answers": [{"text": "x", "correct": True}]},
                            {"id": "a1", "text": "A1", "answers": [{"text": "y", "correct": True}]},
                        ]
                    },
                    "settings": {"shuffle_questions": False, "shuffle_answers": False},
                },
                "answer_key": {},
                "task_dir": None,
            }
        return {
            "task_data": {
                "type": "test",
                "content": {
                    "questions": [
                        {"id": "b0", "text": "B0", "answers": [{"text": "z", "correct": True}]},
                    ]
                },
                "settings": {"shuffle_questions": False, "shuffle_answers": False},
            },
            "answer_key": {},
            "task_dir": None,
        }

    storage = MagicMock()
    storage.load_task.side_effect = load_task

    api = SessionAPI(
        session_controller=controller,
        adaptive_session_manager=session_manager,
        complex_service=MagicMock(),
        storage_service=storage,
        statistics_service=MagicMock(),
    )

    group = api._resolve_scattered_test_group(session, 0)
    payload = api._build_scattered_test_group_payload("sess_1", session, group)

    assert len(group) == 2
    assert payload is not None
    questions = payload["task_data"]["content"]["questions"]
    assert [q["_split_source_task_ref"] for q in questions] == [
        "module/topic/test_a",
        "module/topic/test_b",
    ]
    assert [q["_split_source_question_index"] for q in questions] == [1, 0]
    assert payload["test_group_meta"]["sources"] == [
        "module/topic/test_a",
        "module/topic/test_b",
    ]
    assert payload["test_group_meta"]["slot_count"] == 2
    assert payload["queue"]["end_index"] == 1


def test_get_current_task_reapplies_scattered_filter_after_controller_task_reuse():
    controller = MagicMock()
    controller.current_session_id = "sess_1"
    controller.current_task_ref = "module/topic/test_a"
    controller.get_current_session_stats.return_value = {}

    def apply_scattered_filter(*, queued_task, task_data_full, context_label):
        payload = copy.deepcopy(task_data_full)
        task_data = payload["task_data"]
        questions = task_data["content"]["questions"]
        task_data["content"]["questions"] = [questions[int(queued_task.test_question_index)]]
        payload["task_data"] = task_data
        return payload

    controller._apply_test_scattered_filter.side_effect = apply_scattered_filter

    full_task_data = {
        "type": "test",
        "content": {
            "questions": [
                {"id": "q0", "text": "Q0"},
                {"id": "q1", "text": "Q1"},
                {"id": "q2", "text": "Q2"},
            ]
        },
    }
    task_obj = MagicMock()
    task_obj.full_id = "module/topic/test_a"
    task_obj.task_data = copy.deepcopy(full_task_data)
    controller.task_controller = MagicMock()
    controller.task_controller.current_task = task_obj
    controller.task_controller.difficulty_manager = None

    queued_task = SimpleNamespace(
        task_ref="module/topic/test_a",
        difficulty=1,
        is_retry=False,
        origin_iteration=None,
        display_mode=None,
        source_task_ref="module/topic/test_a",
        test_question_index=1,
    )
    session = SimpleNamespace(
        id="sess_1",
        user_id="u1",
        complex_id="complex_1",
        iteration=1,
        current_task_index=1,
        queue=[queued_task],
        completed_tasks=[],
        test_shuffle={},
        test_failed_subtests={},
        ui_state=None,
        paused=False,
        is_active=True,
    )

    session_manager = MagicMock()
    session_manager.get_session.return_value = session
    session_manager.session_repository = None
    session_manager._get_task_type.return_value = "test"
    session_manager._get_task_phase.return_value = 1

    storage = MagicMock()
    storage.load_task.return_value = {
        "task_data": copy.deepcopy(full_task_data),
        "answer_key": {},
        "task_dir": None,
    }

    api = SessionAPI(
        session_controller=controller,
        adaptive_session_manager=session_manager,
        complex_service=MagicMock(),
        storage_service=storage,
        statistics_service=MagicMock(),
    )

    payload = api.get_current_task("sess_1", user_id="u1")

    assert payload is not None
    questions = payload["task_data"]["content"]["questions"]
    assert [question["id"] for question in questions] == ["q1"]
    assert controller._apply_test_scattered_filter.call_args.kwargs["context_label"] == "session_api_final"


def test_scattered_group_submit_uses_original_order_in_controller_and_shuffled_order_in_ui():
    controller = MagicMock()
    controller.current_session_id = "sess_1"
    controller.current_task_ref = "module/topic/task_005"
    controller.task_controller = _ScatteredEvaluatingTaskController()
    controller.save_ui_state = MagicMock()

    slot = SimpleNamespace(
        task_ref="module/topic/task_005",
        difficulty=1,
        is_retry=False,
        origin_iteration=None,
        display_mode="scattered",
        source_task_ref="module/topic/task_005",
        test_question_index=0,
    )
    session = SimpleNamespace(
        id="sess_1",
        user_id="u1",
        complex_id="complex_1",
        iteration=1,
        current_task_index=0,
        queue=[slot],
        test_shuffle={
            "module/topic/task_005@1": {
                "question_order": [0],
                "answer_order_by_question": {
                    "0": [1, 0],
                },
            }
        },
        ui_state=None,
    )

    session_manager = MagicMock()
    session_manager.get_session.return_value = session
    session_manager.session_repository = None
    session_manager.submit_result.return_value = SimpleNamespace(
        task_ref="module/topic/task_005",
        success=True,
        score=100.0,
    )

    storage = MagicMock()
    storage.load_task.return_value = {
        "task_data": {
            "type": "test",
            "content": {
                "questions": [
                    {
                        "id": "q0",
                        "text": "Pick the correct answer",
                        "answers": [
                            {"text": "Correct", "correct": True},
                            {"text": "Wrong", "correct": False},
                        ],
                    }
                ]
            },
        },
        "answer_key": {},
        "task_dir": None,
    }

    api = SessionAPI(
        session_controller=controller,
        adaptive_session_manager=session_manager,
        complex_service=MagicMock(),
        storage_service=storage,
        statistics_service=MagicMock(),
    )

    result = api.submit_answer(
        "sess_1",
        "task_005",
        {
            "answers": {
                "split_0_0_q0": 1,
            }
        },
    )

    assert result is not None
    assert result.success is True
    assert result.details["per_question"]["split_0_0_q0"]["correct_option_ids"] == [0]
    assert result.details["per_question_ui"]["split_0_0_q0"]["correct_option_ids"] == [1]
    controller_task_questions = controller.task_controller.current_task.task_data["content"]["questions"]
    assert controller_task_questions[0]["answers"][0]["text"] == "Correct"


def test_ensure_test_shuffle_entry_persists_session_and_survives_model_dump():
    from task_system.core.models.complex_models import ComplexSession

    session = ComplexSession(
        id="sess_shuffle_persist",
        complex_id="c1",
        user_id="user_1",
        iteration=1,
    )
    repo = MagicMock()
    session_manager = MagicMock()
    session_manager.session_repository = repo

    api = SessionAPI(
        session_controller=MagicMock(),
        adaptive_session_manager=session_manager,
        complex_service=MagicMock(),
        storage_service=MagicMock(),
        statistics_service=MagicMock(),
    )

    task_data = {
        "type": "test",
        "settings": {"shuffle_questions": True, "shuffle_answers": True},
        "content": {
            "questions": [
                {"id": 0, "answers": [{"text": "A", "correct": True}, {"text": "B", "correct": False}]},
                {"id": 1, "answers": [{"text": "C", "correct": True}, {"text": "D", "correct": False}]},
            ]
        },
    }

    entry = api._ensure_test_shuffle_entry(session, "m/t/t1", task_data)
    assert "m/t/t1@1" in session.test_shuffle
    assert session.test_shuffle["m/t/t1@1"] == entry
    repo.save_session.assert_called_once_with(session, "user_1")

    dumped = session.model_dump(mode="python")
    restored = ComplexSession.model_validate(dumped)
    assert restored.test_shuffle == session.test_shuffle


def test_partial_retry_does_not_apply_q0_option_order_to_failed_q1():
    """Regression: on partial retry of Q1, reusing controller's filtered task_data
    must NOT cause test_shuffle to apply Q0's answer_order_by_question['0'] to Q1."""
    full_task_data = {
        "type": "test",
        "settings": {"shuffle_questions": True, "shuffle_answers": True},
        "content": {
            "questions": [
                {
                    "id": "q0",
                    "question": "Q0?",
                    "answers": [
                        {"text": "Q0_A", "is_correct": True},
                        {"text": "Q0_B", "is_correct": False},
                        {"text": "Q0_C", "is_correct": False},
                    ],
                },
                {
                    "id": "q1",
                    "question": "Q1?",
                    "answers": [
                        {"text": "Q1_A_WRONG", "is_correct": False},
                        {"text": "Q1_B_CORRECT", "is_correct": True},
                        {"text": "Q1_C_WRONG", "is_correct": False},
                    ],
                },
            ]
        },
    }

    # Controller already filtered current_task.task_data down to failed Q1 only
    filtered_ctrl_task_data = copy.deepcopy(full_task_data)
    q1_filtered = copy.deepcopy(full_task_data["content"]["questions"][1])
    q1_filtered["_partial_retry_original_index"] = 1
    filtered_ctrl_task_data["content"]["questions"] = [q1_filtered]

    controller = MagicMock()
    controller.current_session_id = "sess_retry"
    controller.current_task_ref = "m/t/test_retry"
    controller.task_controller = SimpleNamespace(
        current_task=SimpleNamespace(
            full_id="m/t/test_retry",
            task_data=filtered_ctrl_task_data,
        ),
        difficulty_manager=None,
    )

    retry_slot = SimpleNamespace(
        task_ref="m/t/test_retry",
        difficulty=1,
        is_retry=True,
        origin_iteration=1,
        display_mode=None,
        source_task_ref=None,
        test_question_index=None,
        retry_question_indices=[1],
    )
    session = SimpleNamespace(
        id="sess_retry",
        user_id="u1",
        complex_id="c1",
        iteration=1,
        current_task_index=0,
        queue=[retry_slot],
        completed_tasks=[],
        test_shuffle={
            "m/t/test_retry@1": {
                "question_order": [1, 0],
                # Distinct permutations for Q0 vs Q1 so mixing them is immediately caught
                "answer_order_by_question": {
                    "0": [0, 1, 2],
                    "1": [2, 0, 1],  # Original index 1 (Q1_B_CORRECT) is at shuffled index 2!
                },
            }
        },
        test_failed_subtests={"m/t/test_retry": [1]},
        ui_state=None,
        paused=False,
        is_active=True,
    )

    session_manager = MagicMock()
    session_manager.get_session.return_value = session
    session_manager.session_repository = None
    session_manager._get_task_type.return_value = "test"
    session_manager._get_task_phase.return_value = 1

    storage = MagicMock()
    storage.load_task.return_value = {
        "task_data": copy.deepcopy(full_task_data),
        "answer_key": {},
        "task_dir": None,
    }

    api = SessionAPI(
        session_controller=controller,
        adaptive_session_manager=session_manager,
        complex_service=MagicMock(),
        storage_service=storage,
        statistics_service=MagicMock(),
    )

    payload = api.get_current_task("sess_retry", user_id="u1")
    assert payload is not None
    qs = payload["task_data"]["content"]["questions"]
    assert len(qs) == 1
    assert qs[0]["id"] == "q1"
    assert qs[0]["_orig_question_index"] == 1
    # Must use Q1's permutation [2, 0, 1], NOT Q0's [0, 1, 2]!
    assert [a["text"] for a in qs[0]["answers"]] == ["Q1_C_WRONG", "Q1_A_WRONG", "Q1_B_CORRECT"]

    # Now verify _normalize_test_answers_from_shuffle maps clicked index 2 back to original index 1
    remapped = api._normalize_test_answers_from_shuffle(
        session=session,
        current_task_ref="m/t/test_retry",
        task_obj=controller.task_controller.current_task,
        user_input={"answers": {"q1": 2}},
    )
    assert remapped["answers"]["q1"] == 1

