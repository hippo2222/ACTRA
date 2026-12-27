"""Unit tests for error_detection subtype parsers and display_kind resolution."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
DESKTOP_APP = ROOT / "desktop-app"
for p in (str(ROOT), str(DESKTOP_APP)):
    if p not in sys.path:
        sys.path.insert(0, p)

from task_system.models.parsers import ClickTextParser, ClickWordsParser
from routes.import_routes import resolve_task_display_kind, _format_task_preview


def test_click_words_parser_supports_hash_title_and_question_prompt_without_leaking_text():
    raw = """@CLICK_WORDS
# Ошибки в описании Солнечной системы
? Найдите фактические ошибки в приведённом тексте.
text: Ближайшей к Солнцу планетой является [Венера], а оборот занимает [24 часа].
= Ближайшей к Солнцу планетой является [Меркурий], а оборот занимает [365 суток].
"""
    parser = ClickWordsParser()
    tasks = parser.parse_text(raw)
    assert len(tasks) == 1
    task = tasks[0]
    assert task["type"] == "click"
    assert task["name"] == "Ошибки в описании Солнечной системы"
    assert not task["name"].startswith("Клик")
    assert task["prompt"] == "Найдите фактические ошибки в приведённом тексте."
    assert task["data"]["text"].startswith("Ближайшей к Солнцу планетой")
    assert "?" not in task["data"]["text"]
    assert "text:" not in task["data"]["text"]
    assert task["data"]["error_indices"] == [5, 9, 10]
    assert task["data"]["reference_text"].startswith("Ближайшей к Солнцу")


def test_click_words_parser_legacy_hash_only_never_uses_click_prefix():
    raw = """@CLICK_WORDS
# Найдите ошибки в описании процесса
Вода закипает при [80 градусах] на уровне моря.
"""
    parser = ClickWordsParser()
    tasks = parser.parse_text(raw)
    assert len(tasks) == 1
    assert tasks[0]["name"].startswith("Поиск ошибок - ")
    assert not tasks[0]["name"].startswith("Клик")


def test_click_text_parser_supports_hash_title_and_question_prompt():
    raw = """@CLICK_TEXT
# Свойства воды
? Отметьте верные утверждения.
+ Плотность воды максимальна при +4 °C
- Вода кипит при 80 °C
"""
    parser = ClickTextParser()
    tasks = parser.parse_text(raw)
    assert len(tasks) == 1
    task = tasks[0]
    assert task["type"] == "click"
    assert task["name"] == "Свойства воды"
    assert not task["name"].startswith("Клик")
    assert task["prompt"] == "Отметьте верные утверждения."
    assert len(task["data"]["options"]) == 2


def test_resolve_task_display_kind_and_preview_format():
    assert resolve_task_display_kind("click", {"mode": "text_errors", "subtype": "error_detection"}) == "text_errors"
    assert resolve_task_display_kind("click", {"mode": "word_errors", "subtype": "error_detection"}) == "text_errors"
    assert resolve_task_display_kind("click", {"mode": "text_choice", "subtype": "error_detection"}) == "text_choice"
    assert resolve_task_display_kind("click", {"targets": [{"x": 0.5, "y": 0.5}]}) == "click_image"
    assert resolve_task_display_kind("test", {}) == "test"

    preview = _format_task_preview(
        {
            "type": "click",
            "name": "Ошибки в тексте",
            "prompt": "Найдите ошибки",
            "data": {
                "subtype": "error_detection",
                "mode": "word_errors",
                "text": "Земля вращается за 24 часа.",
                "error_indices": [3, 4],
            },
        },
        0,
        [],
    )
    assert preview["display_kind"] == "text_errors"
    assert preview["data"]["mode"] == "text_errors"


def test_zip_validate_deterministic_order_and_corrupt_task_no_keyerror(tmp_path):
    """validate_import_archive must sort task.json paths deterministically and never KeyError on invalid JSON."""
    import json
    import zipfile
    from services.import_export_service import ImportExportService
    from services.storage_service import StorageService

    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    storage = StorageService(str(data_dir))
    svc = ImportExportService(storage)

    archive = tmp_path / "unsorted_and_broken.zip"
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as zf:
        # Intentionally write z_task BEFORE a_task and add a malformed JSON task
        zf.writestr(
            "modules/m1/topics/t1/tasks/z_task/task.json",
            json.dumps({"id": "z_task", "name": "Task Z", "type": "open_answer", "content": {"question": "Q Z"}}),
        )
        zf.writestr(
            "modules/m1/topics/t1/tasks/a_task/task.json",
            json.dumps({"id": "a_task", "name": "Task A", "type": "open_answer", "content": {"question": "Q A"}}),
        )
        zf.writestr("modules/m1/topics/t1/tasks/b_broken/task.json", "{not valid json")

    report = svc.validate_import_archive(str(archive))
    # Must be sorted by posix path: a_task, b_broken, z_task
    paths = [t.get("path") or "" for t in report["tasks"]]
    assert paths[0].endswith("a_task/task.json")
    assert paths[2].endswith("z_task/task.json")
    assert report["summary"]["errors"] == 1
    assert len(report["errors"]) == 1
    assert report["errors"][0]["id"].endswith("b_broken/task.json")


def test_zip_import_atomic_deterministic_exclusion_and_title_override(tmp_path):
    """excluded_tasks and task_title_overrides must match validate_import_archive indices identically."""
    import json
    import zipfile
    from services.import_export_service import ImportExportService
    from services.storage_service import StorageService

    data_dir = tmp_path / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    storage = StorageService(str(data_dir))
    svc = ImportExportService(storage)

    archive = tmp_path / "ordered.zip"
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as zf:
        # Write z_task before a_task inside ZIP
        zf.writestr(
            "modules/m1/topics/t1/tasks/z_task/task.json",
            json.dumps({"id": "z_task", "name": "Original Z", "type": "open_answer", "content": {"question": "Q Z"}}),
        )
        zf.writestr(
            "modules/m1/topics/t1/tasks/a_task/task.json",
            json.dumps({"id": "a_task", "name": "Original A", "type": "open_answer", "content": {"question": "Q A"}}),
        )

    report = svc.validate_import_archive(str(archive))
    assert [t["id"] for t in report["tasks"]] == ["a_task", "z_task"]

    # Exclude index 0 (a_task) and rename index 1 (z_task)
    res = svc.import_tasks_atomic(
        str(archive),
        {
            "conflict_resolution": "skip",
            "excluded_tasks": [0],
            "task_title_overrides": {"1": "Renamed Z Task"},
            "skip_errors": True,
        },
    )
    assert res["imported"] == 1
    assert res["skipped"] == 1
    loaded_z = storage.load_task("m1", "t1", "z_task")
    loaded_a = storage.load_task("m1", "t1", "a_task")
    assert loaded_a is None
    assert loaded_z is not None
    assert loaded_z["metadata"]["name"] == "Renamed Z Task"


def test_text_import_execute_enforces_workspace_limits(monkeypatch):
    """POST /api/editor/import/execute must return 409 limits_exceeded when personal slots are insufficient."""
    from types import SimpleNamespace
    from flask import Flask
    import routes.import_routes as ir

    class FakeLimitsService:
        def get_summary(self, user_id):
            return {"plan": "free", "tasks": {"remaining_personal": 1, "limit": 5, "used": 4}}

    class FakeStorage:
        def get_module(self, mid):
            return {"id": mid, "name": "Mod"}

        def get_topic(self, mid, tid):
            return {"id": tid, "name": "Top"}

    fake_ctx = SimpleNamespace(
        user_id="user_1",
        storage_service=FakeStorage(),
        workspace_limits_service=FakeLimitsService(),
    )
    monkeypatch.setattr(ir, "get_ctx", lambda: fake_ctx)
    monkeypatch.setattr(
        ir,
        "_ih",
        lambda: {
            "PARSERS_AVAILABLE": True,
            "stable_json_hash": lambda obj: "hash-1",
            "extract_task_preview_signature": lambda t: t.get("name", ""),
        },
    )

    app = Flask(__name__)
    app.register_blueprint(ir.import_bp)
    client = app.test_client()

    resp = client.post(
        "/api/editor/import/execute",
        json={
            "module_id": "m1",
            "topic_id": "t1",
            "tasks": [
                {"name": "T1", "type": "open_answer", "status": "valid", "data": {}},
                {"name": "T2", "type": "open_answer", "status": "valid", "data": {}},
            ],
        },
    )
    assert resp.status_code == 409
    body = resp.get_json()
    assert body["ok"] is False
    assert body["error"] == "limits_exceeded"
    assert body["message_key"] == "ic.err_limits_exceeded"
    assert body["message_params"] == {"remaining": 1, "requested": 2}


