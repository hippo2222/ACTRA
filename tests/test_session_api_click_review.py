from contextvars import ContextVar
import sys
from pathlib import Path
from types import SimpleNamespace

ROOT = Path(__file__).resolve().parents[1]
DESKTOP_APP_DIR = ROOT / "desktop-app"
if str(DESKTOP_APP_DIR) not in sys.path:
    sys.path.insert(0, str(DESKTOP_APP_DIR))

from api.session_api import SessionAPI


def _make_api_for_iteration_results(task_map, iteration_results):
    class _DummyStorage:
        def load_task(self, module_id, topic_id, task_id):
            return task_map.get(f"{module_id}/{topic_id}/{task_id}")

    class _DummySessionManager:
        def get_session(self, session_id):
            return SimpleNamespace(id=session_id, iteration=1, ui_state={}, completed_tasks=[])

        def get_iteration_results(self, session_id, iteration=None):
            return {"iteration": iteration or 1, "iteration_results": iteration_results}

        def get_iteration_summary(self, session_id, iteration=None):
            return SimpleNamespace(
                iteration=iteration or 1,
                iteration_results=iteration_results,
            )

    class _DummyController:
        current_session_id = None
        current_task_ref = None

        def get_iteration_results(self, iteration_num=None):
            return {"iteration": iteration_num or 1, "iteration_results": iteration_results}

    api = SessionAPI.__new__(SessionAPI)
    api._storage_service = _DummyStorage()
    api._session_manager = _DummySessionManager()
    api._complex_service = SimpleNamespace()
    api._controller_context = ContextVar("test_ctrl", default=_DummyController())
    return api


def test_click_error_review_reads_targets_from_answer_key_and_prefers_asset_id():
    task_ref = "mod/topic/click_01"
    task_map = {
        task_ref: {
            "task_data": {
                "id": "click_01",
                "type": "click",
                "meta": {"name": "Найдите глоточную миндалину"},
                "content": {
                    "prompt": "Отметьте области на снимке",
                    "image_path": "images/local_only.png",
                    "image_asset_id": "asset-123",
                    "annotations": [{"label": "Глоточная миндалина"}],
                },
            },
            "answer_key": {
                "targets": [
                    {
                        "shape": "polygon",
                        "label": "Глоточная миндалина",
                        "points": [[0.2, 0.2], [0.4, 0.2], [0.4, 0.4], [0.2, 0.4]],
                    }
                ]
            },
        }
    }
    iteration_results = [
        {
            "task_ref": task_ref,
            "task_type": "click",
            "success": False,
            "details": {
                "task_type": "click",
                "clicks": [{"x": 0.1, "y": 0.1}],
                "targets_info": [
                    {"index": 0, "label": "Глоточная миндалина", "found": False}
                ],
            },
        }
    ]

    api = _make_api_for_iteration_results(task_map, iteration_results)
    res = api.get_iteration_results("sess-1", iteration_number=1)
    assert isinstance(res, dict)

    item = res["iteration_results"][0]
    review = item["review"]
    assert isinstance(review, dict)
    assert len(review["user_items"]) == 1
    assert len(review["reference_items"]) == 1

    u_item = review["user_items"][0]
    r_item = review["reference_items"][0]
    assert u_item["type"] == "click_comparison"
    assert u_item["is_user"] is True
    assert u_item["image_url"] == "/api/assets/asset-123/content"
    assert len(u_item["targets"]) == 1
    assert u_item["clicks"] == [{"x": 0.1, "y": 0.1}]

    assert r_item["type"] == "click_comparison"
    assert r_item["is_user"] is False
    assert r_item["image_url"] == "/api/assets/asset-123/content"
    assert len(r_item["targets"]) == 1


def test_click_error_review_reenriches_cached_text_only_review():
    task_ref = "mod/topic/click_cached"
    task_map = {
        task_ref: {
            "task_data": {
                "id": "click_cached",
                "type": "click",
                "meta": {"name": "Клик кэш"},
                "content": {
                    "prompt": "Укажите структуру",
                    "image": {"asset_url": "/api/assets/cached-9/content", "path": "old.png"},
                },
            },
            "answer_key": {
                "targets": [{"shape": "point", "x": 0.5, "y": 0.5, "label": "Центр"}]
            },
        }
    }
    iteration_results = [
        {
            "task_ref": task_ref,
            "task_name": "Клик кэш",
            "task_type": "click",
            "success": False,
            "review": {
                "title": "Клик кэш",
                "user_lines": ["Не отмечено: Центр"],
                "reference_lines": ["Центр"],
            },
            "details": {
                "task_type": "click",
                "clicks": [{"x": 0.1, "y": 0.1}],
                "targets_info": [{"index": 0, "label": "Центр", "found": False}],
            },
        }
    ]

    api = _make_api_for_iteration_results(task_map, iteration_results)
    res = api.get_iteration_results("sess-2", iteration_number=1)
    item = res["iteration_results"][0]
    assert len(item["review"]["user_items"]) == 1
    assert item["review"]["user_items"][0]["type"] == "click_comparison"
    assert item["review"]["user_items"][0]["image_url"] == "/api/assets/cached-9/content"


def test_draw_error_review_attaches_click_comparison_media():
    task_ref = "mod/topic/draw_01"
    task_map = {
        task_ref: {
            "task_data": {
                "id": "draw_01",
                "type": "draw",
                "meta": {"name": "Обведите очаг"},
                "content": {
                    "prompt": "Обведите очаг",
                    "image_asset_id": "draw-asset-7",
                    "annotations": [{"label": "Очаг"}],
                },
            },
            "answer_key": {
                "targets": [
                    {
                        "shape": "polygon",
                        "label": "Очаг",
                        "points": [[0.2, 0.2], [0.5, 0.2], [0.5, 0.5], [0.2, 0.5]],
                    }
                ]
            },
        }
    }
    iteration_results = [
        {
            "task_ref": task_ref,
            "task_type": "draw",
            "success": False,
            "details": {
                "task_type": "draw",
                "polygons": [[[0.1, 0.1], [0.2, 0.1], [0.2, 0.2]]],
                "polygon_results": [
                    {"target_index": 0, "polygon_success": False, "coverage": 12.0}
                ],
            },
        }
    ]

    api = _make_api_for_iteration_results(task_map, iteration_results)
    res = api.get_iteration_results("sess-3", iteration_number=1)
    item = res["iteration_results"][0]
    review = item["review"]
    assert len(review["user_items"]) == 1
    assert len(review["reference_items"]) == 1
    assert review["user_items"][0]["type"] == "click_comparison"
    assert review["user_items"][0]["image_url"] == "/api/assets/draw-asset-7/content"
    assert len(review["user_items"][0]["polygons"]) == 1
    assert review["reference_items"][0]["targets_info"][0]["found"] is False
