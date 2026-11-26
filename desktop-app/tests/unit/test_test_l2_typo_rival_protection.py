import sys
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock

DESKTOP_APP_PATH = Path(__file__).resolve().parents[2]
if str(DESKTOP_APP_PATH) not in sys.path:
    sys.path.insert(0, str(DESKTOP_APP_PATH))

from services.text_tolerance import check_word_with_typos, get_effective_max_typos
from services.task_evaluator_service import TaskEvaluatorService
from api.session_api import SessionAPI


def test_effective_max_typos_short_word_guard():
    assert get_effective_max_typos("АТФ", 2) == 0
    assert get_effective_max_typos("ДНК", 2) == 0
    assert get_effective_max_typos("Митоз", 2) == 1
    assert get_effective_max_typos("Мейоз", 2) == 1
    assert get_effective_max_typos("Систола", 2) == 2

    # 3-letter acronyms: 1 typo must NOT pass
    assert check_word_with_typos("АДФ", "АТФ", 2) is False
    assert check_word_with_typos("РНК", "ДНК", 2) is False
    assert check_word_with_typos("АТФ", "АТФ", 2) is True

    # 5-letter terms: 2 typos ("Мейоз" vs "Митоз") must NOT pass, 1 typo ("Митаз") passes
    assert check_word_with_typos("Мейоз", "Митоз", 2) is False
    assert check_word_with_typos("Митаз", "Митоз", 2) is True

    # 7-letter terms: 2 typos still allowed at word-level
    assert check_word_with_typos("Систала", "Систола", 2) is True


def test_l2_blocks_rival_term_from_other_question_in_same_test():
    evaluator = TaskEvaluatorService()
    task_data = {
        "type": "test",
        "difficulty": 2,
        "content": {
            "mode": "open_question",
            "requires_text_input": True,
            "show_options": False,
            "questions": [
                {
                    "id": 0,
                    "text": "Фаза сокращения сердца?",
                    "answers": [{"text": "Систола", "correct": True}],
                },
                {
                    "id": 1,
                    "text": "Фаза расслабления сердца?",
                    "answers": [{"text": "Диастола", "correct": True}],
                },
            ],
        },
    }

    # "Диастола" is within Levenshtein distance 2 of "Систола",
    # but it is the exact correct answer of Q2 -> must be rejected as incorrect!
    res_conflict = evaluator.evaluate_test_task(
        {"text_answers": {"0": "Диастола", "1": "Диастола"}},
        {},
        task_data,
    )
    assert res_conflict.details["per_question"]["0"]["status"] == "incorrect"
    assert res_conflict.details["per_question"]["1"]["status"] == "correct"
    assert res_conflict.success is False

    # Genuine typo closer to "Систола" than to "Диастола" ("Систала": dist 1 vs 3) -> accepted as typo!
    res_typo = evaluator.evaluate_test_task(
        {"text_answers": {"0": "Систала", "1": "Диастола"}},
        {},
        task_data,
    )
    assert res_typo.details["per_question"]["0"]["status"] == "correct"
    assert res_typo.details["per_question"]["0"].get("tolerance_type") == "typo"
    assert res_typo.details["per_question"]["1"]["status"] == "correct"
    assert res_typo.success is True


def test_l2_blocks_distractor_of_same_question_and_allows_shared_correct_answer():
    evaluator = TaskEvaluatorService()
    task_data = {
        "type": "test",
        "difficulty": 2,
        "content": {
            "mode": "open_question",
            "requires_text_input": True,
            "show_options": False,
            "questions": [
                {
                    "id": 0,
                    "text": "Структура для газообмена в лёгких?",
                    "answers": [
                        {"text": "Альвеола", "correct": True},
                        {"text": "Ареола", "correct": False},
                    ],
                },
                {
                    "id": 1,
                    "text": "Повторяющийся вопрос с тем же ответом",
                    "answers": [
                        {"text": "Альвеола", "correct": True},
                    ],
                },
            ],
        },
    }

    # Typing distractor "Ареола" (distance 2 from "Альвеола") must be blocked!
    res_distractor = evaluator.evaluate_test_task(
        {"text_answers": {"0": "Ареола", "1": "Альвеола"}},
        {},
        task_data,
    )
    assert res_distractor.details["per_question"]["0"]["status"] == "incorrect"
    assert res_distractor.details["per_question"]["1"]["status"] == "correct"

    # Typing "Альвеола" (shared correct answer across Q0 and Q1) must NEVER be blocked!
    res_exact = evaluator.evaluate_test_task(
        {"text_answers": {"0": "Альвеола", "1": "Альвеола"}},
        {},
        task_data,
    )
    assert res_exact.details["per_question"]["0"]["status"] == "correct"
    assert res_exact.details["per_question"]["1"]["status"] == "correct"
    assert res_exact.success is True


def test_scattered_test_group_attaches_sibling_answer_pool_and_blocks_rival_term():
    controller = MagicMock()
    controller.current_session_id = "sess_scattered"
    controller.current_task_ref = "m/t/heart_test"
    controller.task_controller = MagicMock()
    controller.task_controller.difficulty_manager = None

    slot = SimpleNamespace(
        task_ref="m/t/heart_test",
        difficulty=2,
        is_retry=False,
        origin_iteration=None,
        display_mode="scattered",
        source_task_ref="m/t/heart_test",
        test_question_index=0,
    )
    session = SimpleNamespace(
        id="sess_scattered",
        user_id="u1",
        iteration=2,
        complex_id="c1",
        current_task_index=0,
        queue=[slot],
        test_shuffle={},
    )

    storage = MagicMock()
    storage.load_task.return_value = {
        "task_data": {
            "type": "test",
            "difficulty": 2,
            "settings": {"shuffle_questions": False, "shuffle_answers": False},
            "content": {
                "mode": "open_question",
                "requires_text_input": True,
                "show_options": False,
                "questions": [
                    {
                        "id": 0,
                        "text": "Фаза сокращения сердца?",
                        "answers": [{"text": "Систола", "correct": True}],
                    },
                    {
                        "id": 1,
                        "text": "Фаза расслабления сердца?",
                        "answers": [{"text": "Диастола", "correct": True}],
                    },
                ],
            },
        },
        "answer_key": {},
        "task_dir": None,
    }

    session_manager = MagicMock()
    session_manager.get_session.return_value = session
    session_manager.session_repository = None

    api = SessionAPI(
        session_controller=controller,
        adaptive_session_manager=session_manager,
        complex_service=MagicMock(),
        storage_service=storage,
        statistics_service=MagicMock(),
    )

    payload = api._build_scattered_test_group_payload(
        "sess_scattered",
        session,
        [(0, slot)],
        load_controller=True,
    )
    assert payload is not None
    controller_task_data = controller.task_controller.current_task.task_data
    controller_q = controller_task_data["content"]["questions"][0]
    assert "Диастола" in controller_q.get("_sibling_answer_pool", [])
    # Frontend payload must NOT leak internal _sibling_answer_pool
    ui_q = payload["task_data"]["content"]["questions"][0]
    assert "_sibling_answer_pool" not in ui_q

    # Evaluating the single scattered question still blocks "Диастола" via _sibling_answer_pool!
    evaluator = TaskEvaluatorService()
    eval_res = evaluator.evaluate_test_task(
        {"text_answers": {controller_q["id"]: "Диастола"}},
        {},
        controller_task_data,
    )
    assert eval_res.success is False
    assert eval_res.details["per_question"][controller_q["id"]]["status"] == "incorrect"


def test_open_answer_multiword_keywords_found_and_spans():
    """OpenAnswer finds multi-word keywords verbatim and with typo spans."""
    evaluator = TaskEvaluatorService()
    answer_key = {
        "keywords": ["энергию света", "АТФ"],
        "reference_answer": "Хлорофилл поглощает энергию света и переводит её в химическую энергию молекул АТФ.",
    }
    res_partial = evaluator.evaluate_open_answer_task(
        {"answer": "Хлорофилл поглощает энергию света в листьях."},
        answer_key,
    )
    assert res_partial.success is False
    assert "энергию света" in res_partial.details["found_keywords"]
    assert res_partial.details["missing_keywords"] == ["АТФ"]

    res_typo = evaluator.evaluate_open_answer_task(
        {"answer": "В процессе дыхания выделяется углекислий газ."},
        {"keywords": ["углекислый газ"]},
    )
    assert res_typo.success is True
    assert "углекислый газ" in res_typo.details["found_keywords"]
    assert res_typo.details["missing_keywords"] == []
    assert any(
        m.get("user_word") == "углекислий газ" and m.get("type") == "typo"
        for m in res_typo.details.get("tolerance_matches", [])
    )
