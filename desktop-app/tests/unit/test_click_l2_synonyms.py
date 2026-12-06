import sys
from pathlib import Path

DESKTOP_APP_PATH = Path(__file__).resolve().parents[2]
if str(DESKTOP_APP_PATH) not in sys.path:
    sys.path.insert(0, str(DESKTOP_APP_PATH))

from services.task_evaluator_service import TaskEvaluatorService


def test_split_label_candidates_handles_slashes_pipes_or_and_parentheses():
    cands = TaskEvaluatorService._split_label_candidates(
        "РДС / RDS | Дефицит сурфактанта (SDD)"
    )
    lowered = [c.lower() for c in cands]
    assert "рдс" in lowered
    assert "rds" in lowered
    assert "дефицит сурфактанта" in lowered
    assert "sdd" in lowered

    or_cands = TaskEvaluatorService._split_label_candidates("Круп или стенозирующий ларинготрахеит")
    or_lowered = [c.lower() for c in or_cands]
    assert "круп" in or_lowered
    assert "стенозирующий ларинготрахеит" in or_lowered


def test_evaluate_labels_accepts_synonyms_and_parenthetical_aliases():
    evaluator = TaskEvaluatorService()
    correct = [
        "РДС / RDS / Дефицит сурфактанта (SDD)",
        "Тимус (симптом паруса / sail sign)",
    ]

    for user_labels in (
        ["РДС", "Тимус"],
        ["rds", "sail sign"],
        ["SDD", "симптом паруса"],
        ["Дефицит сурфактанта", "Тимус (симптом паруса / sail sign)"],
        ["дефицита сурфактанта", "тимуса"],  # morphological ending
    ):
        res = evaluator._evaluate_labels(user_labels, correct)
        assert res["success"] is True, f"Failed for {user_labels}: {res}"
        assert res["score"] == 100.0


def test_evaluate_labels_rejects_wrong_short_abbreviation_and_triggers_no_false_positive():
    evaluator = TaskEvaluatorService()
    res = evaluator._evaluate_labels(["ТТН"], ["РДС / RDS (SDD)"])
    assert res["success"] is False
    assert res["score"] == 0.0


def test_evaluate_label_single_supports_synonyms():
    evaluator = TaskEvaluatorService()
    ok = evaluator._evaluate_label("thumbprint sign", "Эпиглоттит (thumbprint sign / симптом большого пальца)")
    assert ok["success"] is True

    bad = evaluator._evaluate_label("Круп", "Эпиглоттит (thumbprint sign / симптом большого пальца)")
    assert bad["success"] is False


def test_click_l2_full_evaluation_accepts_synonym_without_manual_judgement():
    evaluator = TaskEvaluatorService()
    task_data = {
        "type": "click",
        "content": {
            "mode": "click_and_label",
            "requires_labels": True,
            "requires_drawing": False,
        },
        "settings": {"difficulty": 2},
    }
    answer_key = {
        "targets": [
            {
                "shape": "polygon",
                "points": [[10, 10], [90, 10], [90, 90], [10, 90]],
                "label": "Пневмомедиастинум / Spinnaker sail (симптом паруса спинакера)",
            }
        ],
        "target_names": ["Пневмомедиастинум / Spinnaker sail (симптом паруса спинакера)"],
    }
    user_input = {
        "clicks": [{"x": 50, "y": 50}],
        "labels": ["spinnaker sail"],
        "labels_clicks": ["spinnaker sail"],
        "found_targets": [0],
        "total_targets": 1,
    }
    res = evaluator.evaluate_click_task(user_input, answer_key, task_data)
    assert res.success is True
    assert not res.details.get("requires_user_judgement")


def test_click_post_check_explanation_attached_only_on_final_check():
    evaluator = TaskEvaluatorService()
    explanation_text = "Тимус приподнят воздухом в переднем средостении (spinnaker sail sign)."
    task_data = {
        "type": "click",
        "content": {
            "mode": "click_and_label",
            "requires_labels": True,
            "requires_drawing": False,
            "explanation": explanation_text,
            "annotations": [
                {
                    "type": "polygon",
                    "points": [[0, 0], [100, 0], [100, 100], [0, 100]],
                    "label": "Пневмомедиастинум / Spinnaker sail",
                }
            ],
        },
        "settings": {"difficulty": 2, "success_threshold": 1},
    }
    answer_key = {
        "targets": [
            {
                "type": "polygon",
                "points": [[0, 0], [100, 0], [100, 100], [0, 100]],
                "label": "Пневмомедиастинум / Spinnaker sail",
            }
        ],
        "target_names": ["Пневмомедиастинум / Spinnaker sail"],
    }

    # Intermediate check: clicks placed, labels missing -> explanation must NOT leak early
    intermediate = evaluator.evaluate_task(
        "click",
        {"clicks": [{"x": 50, "y": 50}], "labels": [], "labels_clicks": [], "found_targets": [0], "total_targets": 1},
        answer_key,
        task_data,
    )
    assert intermediate.details.get("error") == "labels_missing"
    assert "explanation" not in intermediate.details

    # Final check -> explanation attached
    final_res = evaluator.evaluate_task(
        "click",
        {
            "clicks": [{"x": 50, "y": 50}],
            "labels": ["Spinnaker sail"],
            "labels_clicks": ["Spinnaker sail"],
            "found_targets": [0],
            "total_targets": 1,
        },
        answer_key,
        task_data,
    )
    assert final_res.success is True
    assert final_res.details.get("explanation") == explanation_text
