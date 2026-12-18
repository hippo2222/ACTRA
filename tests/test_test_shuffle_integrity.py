"""End-to-end regression tests for Test task shuffle, restore, and partial_retry integrity."""

import copy
import os
import sys
from types import SimpleNamespace

project_root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
desktop_app_dir = os.path.join(project_root, "desktop-app")
for p in (project_root, desktop_app_dir):
    if p not in sys.path:
        sys.path.insert(0, p)

from api.session_api import SessionAPI
from services.task_evaluator_service import TaskEvaluatorService


def _make_session_api_stub() -> SessionAPI:
    return SessionAPI.__new__(SessionAPI)


def _make_sample_test_task(with_ids: bool = False):
    """3 questions with distinct correct option indices: Q0->0, Q1->1, Q2->2."""
    questions = [
        {
            "text": "Question 0",
            "answers": [
                {"text": "Q0_A (correct)", "correct": True},
                {"text": "Q0_B", "correct": False},
                {"text": "Q0_C", "correct": False},
            ],
        },
        {
            "text": "Question 1",
            "answers": [
                {"text": "Q1_A", "correct": False},
                {"text": "Q1_B (correct)", "correct": True},
                {"text": "Q1_C", "correct": False},
            ],
        },
        {
            "text": "Question 2",
            "answers": [
                {"text": "Q2_A", "correct": False},
                {"text": "Q2_B", "correct": False},
                {"text": "Q2_C (correct)", "correct": True},
            ],
        },
    ]
    if with_ids:
        for i, q in enumerate(questions):
            q["id"] = str(i)
    return {
        "type": "test",
        "task_type": "test",
        "content": {
            "questions": questions,
            "test_type": "single_choice",
        },
        "settings": {
            "shuffle_questions": True,
            "shuffle_answers": True,
        },
    }


def _apply_shuffle_like_get_current_task(task_data, shuffle_entry):
    td = copy.deepcopy(task_data)
    questions = td["content"]["questions"]
    q_order = shuffle_entry["question_order"]
    a_orders = shuffle_entry["answer_order_by_question"]
    shuffled = []
    for orig_idx in q_order:
        q = copy.deepcopy(questions[orig_idx])
        q["_orig_question_index"] = orig_idx
        if q.get("id") is None:
            q["id"] = str(orig_idx)
        ans = q["answers"]
        q["answers"] = [ans[i] for i in a_orders[str(orig_idx)]]
        shuffled.append(q)
    td["content"]["questions"] = shuffled
    return td


def test_shuffled_questions_without_ids_evaluate_and_remap_ui_accurately():
    api = _make_session_api_stub()
    evaluator = TaskEvaluatorService()
    task_ref = "mod/topic/test_no_ids"
    orig_td = _make_sample_test_task(with_ids=False)

    # Shuffled order: [Q2, Q0, Q1], each with a different answer permutation!
    shuffle_entry = {
        "question_order": [2, 0, 1],
        "answer_order_by_question": {
            "0": [2, 0, 1],  # Q0 correct (orig 0) is now at UI index 1
            "1": [2, 1, 0],  # Q1 correct (orig 1) is now at UI index 1
            "2": [2, 1, 0],  # Q2 correct (orig 2) is now at UI index 0
        },
    }
    session = SimpleNamespace(iteration=1, test_shuffle={f"{task_ref}@1": shuffle_entry})

    ui_td = _apply_shuffle_like_get_current_task(orig_td, shuffle_entry)
    ui_questions = ui_td["content"]["questions"]

    # User clicks the visibly correct option for every displayed question
    user_answers = {}
    expected_ui_correct = {}
    for q in ui_questions:
        correct_ui_idx = next(i for i, a in enumerate(q["answers"]) if a["correct"])
        user_answers[str(q["id"])] = correct_ui_idx
        expected_ui_correct[str(q["id"])] = [correct_ui_idx]

    raw_task_obj = SimpleNamespace(task_data=copy.deepcopy(orig_td))
    normalized_input = api._normalize_test_answers_from_shuffle(
        session=session,
        current_task_ref=task_ref,
        task_obj=raw_task_obj,
        user_input={"answers": user_answers},
    )

    result = evaluator.evaluate_test_task(normalized_input, orig_td["content"], orig_td)
    assert result.success is True, f"Expected all-correct test to pass, got {result.details}"

    api._attach_test_per_question_ui_from_shuffle(
        session=session,
        current_task_ref=task_ref,
        task_obj=raw_task_obj,
        result=result,
    )
    pq_ui = result.details["per_question_ui"]
    for qid, expected_ids in expected_ui_correct.items():
        assert pq_ui[qid]["status"] == "correct"
        assert pq_ui[qid]["correct_option_ids"] == expected_ids
        assert pq_ui[qid]["user_option_ids"] == expected_ids


def test_restore_attach_per_question_ui_uses_original_index_on_already_shuffled_task():
    api = _make_session_api_stub()
    evaluator = TaskEvaluatorService()
    task_ref = "mod/topic/test_restore"
    orig_td = _make_sample_test_task(with_ids=True)

    shuffle_entry = {
        "question_order": [2, 0, 1],
        "answer_order_by_question": {
            "0": [1, 2, 0],  # Q0 correct (orig 0) -> UI idx 2
            "1": [1, 0, 2],  # Q1 correct (orig 1) -> UI idx 0
            "2": [0, 2, 1],  # Q2 correct (orig 2) -> UI idx 1
        },
    }
    session = SimpleNamespace(iteration=1, test_shuffle={f"{task_ref}@1": shuffle_entry})
    ui_td = _apply_shuffle_like_get_current_task(orig_td, shuffle_entry)

    # Simulate already-evaluated original-space result stored in session ui_state
    orig_result = evaluator.evaluate_test_task(
        {"answers": {"0": 0, "1": 0, "2": 2}},  # Q0 right, Q1 wrong (picked orig 0 -> UI 1), Q2 right
        orig_td["content"],
        orig_td,
    )
    serialized = {"success": orig_result.success, "details": copy.deepcopy(orig_result.details)}

    # Restore path passes already-shuffled task_data_full with questions_already_shuffled=True
    api._attach_test_per_question_ui_from_shuffle(
        session=session,
        current_task_ref=task_ref,
        task_obj={"task_data": ui_td},
        result=serialized,
        questions_already_shuffled=True,
    )

    pq_ui = serialized["details"]["per_question_ui"]
    assert pq_ui["0"]["correct_option_ids"] == [2]
    assert pq_ui["0"]["user_option_ids"] == [2]
    assert pq_ui["1"]["correct_option_ids"] == [0]
    assert pq_ui["1"]["user_option_ids"] == [1]  # orig 0 is at UI index 1 in [1, 0, 2]
    assert pq_ui["2"]["correct_option_ids"] == [1]
    assert pq_ui["2"]["user_option_ids"] == [1]


def test_partial_retry_uses_original_question_answer_order_not_zero():
    api = _make_session_api_stub()
    evaluator = TaskEvaluatorService()
    task_ref = "mod/topic/test_partial_retry"
    orig_td = _make_sample_test_task(with_ids=True)

    # Q0 has [0, 1, 2], while Q2 has [2, 1, 0] (completely reversed!)
    shuffle_entry = {
        "question_order": [2, 0, 1],
        "answer_order_by_question": {
            "0": [0, 1, 2],
            "1": [0, 1, 2],
            "2": [2, 1, 0],  # Q2 correct (orig 2) is at UI index 0!
        },
    }
    session = SimpleNamespace(iteration=1, test_shuffle={f"{task_ref}@1": shuffle_entry})

    # Controller holds a 1-question filtered partial_retry task for Q2 (with _partial_retry_original_index=2)
    q2_filtered = copy.deepcopy(orig_td["content"]["questions"][2])
    q2_filtered["_partial_retry_original_index"] = 2
    filtered_td = copy.deepcopy(orig_td)
    filtered_td["content"]["questions"] = [q2_filtered]
    filtered_task_obj = SimpleNamespace(task_data=filtered_td)

    # User selects UI index 0 (which is Q2's correct option orig 2 under [2, 1, 0])
    normalized_input = api._normalize_test_answers_from_shuffle(
        session=session,
        current_task_ref=task_ref,
        task_obj=filtered_task_obj,
        user_input={"answers": {"2": 0}},
    )
    assert normalized_input["answers"]["2"] == 2

    result = evaluator.evaluate_test_task(normalized_input, filtered_td["content"], filtered_td)
    assert result.success is True

    api._attach_test_per_question_ui_from_shuffle(
        session=session,
        current_task_ref=task_ref,
        task_obj=filtered_task_obj,
        result=result,
    )
    assert result.details["per_question_ui"]["2"]["correct_option_ids"] == [0]
    assert result.details["per_question_ui"]["2"]["user_option_ids"] == [0]


def test_control_retry_uses_pinned_retry_question_indices_after_subtests_cleared():
    """After Copy 1 clears session.test_failed_subtests, Copy 2 must still filter
    to queued_task.retry_question_indices instead of rendering the whole task
    (for both test with shuffle and multi-question open_answer).
    """
    from tests.test_session_api_shuffle import _make_session_api

    # 1) Test task with shuffle active and test_failed_subtests already cleared
    test_ref = "module/topic/task_test_pinned"
    test_td = _make_sample_test_task(with_ids=True)
    test_full = {"task_data": test_td, "answer_key": {}}
    api, session = _make_session_api(
        test_full,
        session_id="s_pinned_test",
        task_ref=test_ref,
        iteration=1,
        is_retry=True,
    )
    session.queue[0].retry_question_indices = [0, 2]
    session.test_failed_subtests = {}
    session.test_shuffle = {
        f"{test_ref}@1": {
            "question_order": [2, 1, 0],
            "answer_order_by_question": {},
        }
    }

    res = api.get_current_task("s_pinned_test")
    qs = res["task_data"]["content"]["questions"]
    assert len(qs) == 2
    assert [q["_partial_retry_original_index"] for q in qs] == [2, 0]

    # 2) Multi-question open_answer with test_failed_subtests already cleared
    oa_ref = "module/topic/task_oa_pinned"
    oa_full = {
        "task_data": {
            "id": "task_oa_pinned",
            "type": "open_answer",
            "content": {
                "display_mode": "simultaneous",
                "questions": [
                    {"id": "q_1", "question": "Q1", "reference_answer": "A1"},
                    {"id": "q_2", "question": "Q2", "reference_answer": "A2"},
                    {"id": "q_3", "question": "Q3", "reference_answer": "A3"},
                ],
            },
        },
        "answer_key": {},
    }
    api_oa, session_oa = _make_session_api(
        oa_full,
        session_id="s_pinned_oa",
        task_ref=oa_ref,
        iteration=1,
        is_retry=True,
    )
    session_oa.queue[0].retry_question_indices = [1]
    session_oa.test_failed_subtests = {}

    res_oa = api_oa.get_current_task("s_pinned_oa")
    oa_qs = res_oa["task_data"]["content"]["questions"]
    assert len(oa_qs) == 1
    assert oa_qs[0]["id"] == "q_2"
    assert oa_qs[0]["_partial_retry_original_index"] == 1
