import os
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from services.task_evaluator_service import TaskEvaluatorService


def _make_composite_task():
    part1 = [[10, 10], [60, 10], [60, 60], [10, 60]]
    part2 = [[200, 10], [260, 10], [260, 60], [200, 60]]
    target2 = [[10, 200], [60, 200], [60, 260], [10, 260]]
    answer_key = {
        "targets": [
            {
                "shape": "polygon",
                "label": "Пневмоторакс",
                "points": part1,
                "polygons": [part1, part2],
            },
            {
                "shape": "polygon",
                "label": "Инфильтрат",
                "points": target2,
            },
        ]
    }
    task_data = {
        "type": "click",
        "content": {
            "image_width": 400,
            "image_height": 400,
            "requires_labels": False,
            "requires_drawing": False,
        },
        "settings": {},
    }
    return answer_key, task_data


def test_l1_click_hits_either_part_of_composite_target():
    ev = TaskEvaluatorService()
    answer_key, task_data = _make_composite_task()

    # Hit part 1 + target 2 -> PASS
    res1 = ev.evaluate_click_task(
        {"clicks": [{"x": 35, "y": 35}, {"x": 35, "y": 230}]},
        answer_key,
        task_data,
    )
    assert res1.success is True
    assert res1.details["found_count"] == 2

    # Hit part 2 + target 2 -> PASS
    res2 = ev.evaluate_click_task(
        {"clicks": [{"x": 230, "y": 35}, {"x": 35, "y": 230}]},
        answer_key,
        task_data,
    )
    assert res2.success is True
    assert res2.details["found_count"] == 2

    # Hit BOTH parts of target 1, miss target 2 -> FAIL (no false pass!)
    res_dup = ev.evaluate_click_task(
        {"clicks": [{"x": 35, "y": 35}, {"x": 230, "y": 35}]},
        answer_key,
        task_data,
    )
    assert res_dup.success is False
    assert res_dup.details["found_count"] == 1


def test_l2_click_and_single_label_for_composite_target():
    ev = TaskEvaluatorService()
    answer_key, task_data = _make_composite_task()
    task_data["content"]["requires_labels"] = True

    res = ev.evaluate_click_task(
        {
            "clicks": [{"x": 230, "y": 35}, {"x": 35, "y": 230}],
            "labels_clicks": ["Пневмоторакс", "Инфильтрат"],
        },
        answer_key,
        task_data,
    )
    assert res.success is True


def test_l3_drawing_either_part_of_composite_target_passes():
    ev = TaskEvaluatorService()
    answer_key, task_data = _make_composite_task()
    task_data["content"]["requires_drawing"] = True
    task_data["content"]["requires_labels"] = False

    # Outline part 2 of target 1 + outline target 2 -> PASS
    user_input = {
        "image_width": 400,
        "image_height": 400,
        "polygons": [
            {"points": [[202, 12], [258, 12], [258, 58], [202, 58]]},
            {"points": [[12, 202], [58, 202], [58, 258], [12, 258]]},
        ],
        "lines": [],
    }
    res = ev.evaluate_click_task(user_input, answer_key, task_data)
    assert res.success is True
