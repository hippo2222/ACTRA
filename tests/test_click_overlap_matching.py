import os
import sys

DESKTOP_APP_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "desktop-app"))
if DESKTOP_APP_DIR not in sys.path:
    sys.path.insert(0, DESKTOP_APP_DIR)

from services.task_evaluator_service import TaskEvaluatorService


def _nested_targets():
    # Target 0: Large outer polygon ("Печень") 0..200 x 0..200
    # Target 1: Small inner polygon ("Очаг") 80..120 x 80..120 inside Target 0
    return [
        {
            "shape": "polygon",
            "label": "Печень",
            "points": [[0, 0], [200, 0], [200, 200], [0, 200]],
        },
        {
            "shape": "polygon",
            "label": "Очаг",
            "points": [[80, 80], [120, 80], [120, 120], [80, 120]],
        },
    ]


def test_l1_nested_polygons_succeed_regardless_of_click_order():
    svc = TaskEvaluatorService()
    targets = _nested_targets()
    # User clicks inner target first (100, 100), then outer target (20, 20)
    res = svc.evaluate_click_task(
        user_input={
            "clicks": [
                {"x": 100, "y": 100},
                {"x": 20, "y": 20},
            ],
            "total_targets": 2,
        },
        answer_key={"targets": targets},
        task_data={"content": {"requires_labels": False}},
    )
    assert res.success is True
    info_by_idx = {item["index"]: item for item in res.details["targets_info"]}
    assert info_by_idx[0]["found"] is True
    assert info_by_idx[1]["found"] is True
    # Click 0 (100, 100) must be assigned to inner target 1, click 1 (20, 20) to outer target 0
    assert info_by_idx[1]["matched_click_idx"] == 0
    assert info_by_idx[0]["matched_click_idx"] == 1


def test_l2_overlapping_polygons_prefer_matching_labels():
    svc = TaskEvaluatorService()
    targets = _nested_targets()
    # Click 0 inside intersection labeled "Очаг", Click 1 in outer only labeled "Печень"
    res = svc.evaluate_click_task(
        user_input={
            "clicks": [
                {"x": 100, "y": 100},
                {"x": 20, "y": 20},
            ],
            "labels_clicks": ["Очаг", "Печень"],
            "labels": ["Очаг", "Печень"],
            "total_targets": 2,
        },
        answer_key={"targets": targets},
        task_data={"content": {"requires_labels": True}},
    )
    assert res.success is True
    info_by_idx = {item["index"]: item for item in res.details["targets_info"]}
    assert info_by_idx[1]["matched_click_idx"] == 0
    assert info_by_idx[0]["matched_click_idx"] == 1


def test_l2_two_overlapping_clicks_match_labels_even_if_both_in_intersection():
    svc = TaskEvaluatorService()
    # Two partially overlapping squares sharing [50..150, 50..150]
    targets = [
        {
            "shape": "polygon",
            "label": "Аорта",
            "points": [[0, 0], [150, 0], [150, 150], [0, 150]],
        },
        {
            "shape": "polygon",
            "label": "Трахея",
            "points": [[50, 50], [200, 50], [200, 200], [50, 200]],
        },
    ]
    # Both clicks are inside intersection, in reverse order vs target indices
    res = svc.evaluate_click_task(
        user_input={
            "clicks": [
                {"x": 90, "y": 90},
                {"x": 110, "y": 110},
            ],
            "labels_clicks": ["Трахея", "Аорта"],
            "labels": ["Трахея", "Аорта"],
            "total_targets": 2,
        },
        answer_key={"targets": targets},
        task_data={"content": {"requires_labels": True}},
    )
    assert res.success is True
    info_by_idx = {item["index"]: item for item in res.details["targets_info"]}
    assert info_by_idx[0]["matched_click_idx"] == 1
    assert info_by_idx[1]["matched_click_idx"] == 0
