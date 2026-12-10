"""Unit tests for optional Click L2 summary_question evaluation."""

import os
import sys
import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "desktop-app"))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", ".."))

from services.task_evaluator_service import TaskEvaluatorService


@pytest.fixture
def svc():
    return TaskEvaluatorService()


def _make_click_payload(difficulty_level=2, summary_question=None):
    content = {
        "prompt": "Отметьте все патологические признаки.",
        "required_correct": 1,
        "requires_labels": difficulty_level >= 2,
        "annotations": [
            {
                "id": "a1",
                "type": "polygon",
                "label": "Пневмоторакс",
                "points": [[0, 0], [100, 0], [100, 100], [0, 100]],
            }
        ],
    }
    if summary_question is not None:
        content["summary_question"] = summary_question
    answer_key = {
        "required_correct": 1,
        "requires_labels": difficulty_level >= 2,
        "targets": [
            {
                "id": "a1",
                "shape": "polygon",
                "label": "Пневмоторакс",
                "points": [[0, 0], [100, 0], [100, 100], [0, 100]],
            }
        ],
    }
    task_data = {
        "id": "task_summary_test",
        "type": "click",
        "_difficulty_level": difficulty_level,
        "content": content,
    }
    return answer_key, task_data


def test_click_l2_summary_question_exact_match(svc):
    answer_key, task_data = _make_click_payload(
        difficulty_level=2,
        summary_question={
            "label": "Итоговый диагноз",
            "answer": "Напряжённый правосторонний пневмоторакс / напряжённый пневмоторакс",
        },
    )
    res = svc.evaluate_task(
        "click",
        {
            "clicks": [{"x": 50, "y": 50}],
            "labels_clicks": ["Пневмоторакс"],
            "summary_answer": "Напряжённый правосторонний пневмоторакс",
        },
        answer_key,
        task_data,
    )
    assert res.success is True
    assert res.score == pytest.approx(100.0)
    sr = res.details.get("summary_result")
    assert sr is not None
    assert sr["success"] is True
    assert sr["label"] == "Итоговый диагноз"
    assert sr["expected"] == "Напряжённый правосторонний пневмоторакс"


def test_click_l2_summary_question_synonym_match(svc):
    answer_key, task_data = _make_click_payload(
        difficulty_level=2,
        summary_question={
            "label": "Итоговый вывод",
            "answer": "Напряжённый правосторонний пневмоторакс / напряжённый пневмоторакс",
        },
    )
    res = svc.evaluate_task(
        "click",
        {
            "clicks": [{"x": 50, "y": 50}],
            "labels_clicks": ["Пневмоторакс"],
            "summary_answer": "напряженный пневмоторакс",
        },
        answer_key,
        task_data,
    )
    assert res.success is True
    assert res.details["summary_result"]["success"] is True


def test_click_l2_summary_question_mismatch_fails_overall(svc):
    answer_key, task_data = _make_click_payload(
        difficulty_level=2,
        summary_question={
            "label": "Итоговый диагноз",
            "answer": "Напряжённый правосторонний пневмоторакс / напряжённый пневмоторакс",
        },
    )
    res = svc.evaluate_task(
        "click",
        {
            "clicks": [{"x": 50, "y": 50}],
            "labels_clicks": ["Пневмоторакс"],
            "summary_answer": "Ателектаз",
        },
        answer_key,
        task_data,
    )
    assert res.success is False
    assert res.score == pytest.approx(80.0)
    assert res.details["summary_result"]["success"] is False
    assert res.details["summary_result"]["user_answer"] == "Ателектаз"


def test_click_l2_without_summary_question_backward_compatible(svc):
    answer_key, task_data = _make_click_payload(difficulty_level=2, summary_question=None)
    res = svc.evaluate_task(
        "click",
        {
            "clicks": [{"x": 50, "y": 50}],
            "labels_clicks": ["Пневмоторакс"],
        },
        answer_key,
        task_data,
    )
    assert res.success is True
    assert res.score == pytest.approx(100.0)
    assert "summary_result" not in res.details


def test_click_l1_does_not_require_summary_answer(svc):
    answer_key, task_data = _make_click_payload(
        difficulty_level=1,
        summary_question={
            "label": "Итоговый диагноз",
            "answer": "Напряжённый пневмоторакс",
        },
    )
    res = svc.evaluate_task(
        "click",
        {
            "clicks": [{"x": 50, "y": 50}],
        },
        answer_key,
        task_data,
    )
    assert res.success is True
    assert "summary_result" not in res.details
