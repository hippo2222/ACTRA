"""Unit tests for polygon edge hit-testing tolerance and strict-inside priority."""

from services.task_evaluator_service import TaskEvaluatorService
from task_system.utils.geometry import (
    distance_to_polygon_edges,
    point_in_polygon_with_tolerance,
    point_to_segment_distance,
)


def test_point_to_segment_distance_basic():
    assert point_to_segment_distance(5, 3, 0, 0, 10, 0) == 3.0
    assert point_to_segment_distance(-4, 0, 0, 0, 10, 0) == 4.0
    assert point_to_segment_distance(10, 0, 10, 0, 10, 0) == 0.0


def test_polygon_boundary_and_near_edge_hits():
    poly = [(100, 100), (200, 100), (200, 200), (100, 200)]

    # Exactly on top edge (ray-casting alone returns False)
    assert distance_to_polygon_edges(150, 100, poly) == 0.0
    assert point_in_polygon_with_tolerance(150, 100, poly, tolerance_px=8.0) is True

    # Slightly outside top edge within buffer
    assert point_in_polygon_with_tolerance(150, 94, poly, tolerance_px=8.0) is True

    # Clearly outside buffer
    assert point_in_polygon_with_tolerance(150, 80, poly, tolerance_px=8.0) is False

    # Strictly inside with zero tolerance
    assert point_in_polygon_with_tolerance(150, 150, poly, tolerance_px=0.0) is True


def test_resolve_polygon_edge_tolerance_scales_with_image_size():
    assert TaskEvaluatorService._resolve_polygon_edge_tolerance({}, None) == 12.0
    assert (
        TaskEvaluatorService._resolve_polygon_edge_tolerance(
            {}, {"image_width": 500, "image_height": 400}
        )
        == 8.0
    )
    assert (
        TaskEvaluatorService._resolve_polygon_edge_tolerance(
            {}, {"image_width": 1000, "image_height": 800}
        )
        == 12.0
    )
    assert (
        TaskEvaluatorService._resolve_polygon_edge_tolerance(
            {}, {"image_width": 3000, "image_height": 2000}
        )
        == 24.0
    )
    # Explicit target tolerance overrides adaptive default
    assert (
        TaskEvaluatorService._resolve_polygon_edge_tolerance(
            {"tolerance_px": 5}, {"image_width": 2000, "image_height": 2000}
        )
        == 5.0
    )


def test_evaluator_accepts_near_boundary_click_and_prefers_strict_inside():
    evaluator = TaskEvaluatorService()
    poly_a = [[100, 100], [200, 100], [200, 200], [100, 200]]
    poly_b = [[206, 100], [306, 100], [306, 200], [206, 200]]
    answer_key = {
        "targets": [
            {"shape": "polygon", "label": "A", "points": poly_a},
            {"shape": "polygon", "label": "B", "points": poly_b},
        ]
    }
    task_data = {
        "type": "click",
        "difficulty": 1,
        "image_width": 1000,
        "image_height": 1000,
    }

    # Click 2 is 4 px above poly_b top edge -> accepted via adaptive 12 px buffer
    res = evaluator.evaluate_click_task(
        {"clicks": [{"x": 150, "y": 150}, {"x": 250, "y": 96}]},
        answer_key,
        task_data,
    )
    assert res.success is True

    # Click right inside poly_a (x=198 is 8 px from poly_b border) must match A, not B
    res_single = evaluator.evaluate_click_task(
        {"clicks": [{"x": 198, "y": 150}]},
        answer_key,
        task_data,
    )
    matched = [
        t["label"]
        for t in (res_single.details.get("targets_info") or [])
        if t.get("found")
    ]
    assert matched == ["A"]
