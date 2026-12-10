"""Unit tests verifying that ImportExportService bundles /api/assets/<id>/content images into ZIP archives."""

from __future__ import annotations

import json
import os
import sys
import zipfile
from pathlib import Path

import pytest

DESKTOP_APP_DIR = Path(__file__).resolve().parents[1] / "desktop-app"
if str(DESKTOP_APP_DIR) not in sys.path:
    sys.path.insert(0, str(DESKTOP_APP_DIR))

from services.import_export_service import ImportExportService  # noqa: E402


class _FakeStorage:
    def __init__(self, tmp_path: Path, tasks: dict):
        self.modules_dir = tmp_path / "modules"
        self.data_dir = tmp_path
        self._tasks = tasks

    def get_module(self, module_id: str):
        return {"id": module_id, "name": "Нормальная анатомия"}

    def get_topic(self, module_id: str, topic_id: str):
        return {"id": topic_id, "name": "Кисть"}

    def load_task(self, module_id: str, topic_id: str, task_id: str):
        return self._tasks.get((module_id, topic_id, task_id))


class _FakeAssetService:
    def __init__(self, asset_map: dict[str, Path]):
        self._asset_map = asset_map

    def resolve_asset_file(self, asset_id: str):
        return self._asset_map.get(asset_id)


def test_export_click_task_bundles_asset_url_image_without_asset_id_field(tmp_path: Path):
    blob = tmp_path / "state_blobs" / "hand_xray.png"
    blob.parent.mkdir(parents=True, exist_ok=True)
    png_bytes = b"\x89PNG\r\n\x1a\nfake-png-content-hand"
    blob.write_bytes(png_bytes)

    asset_id = "asset_554e92b609c34bf6b28404b649738d53"
    task_payload = {
        "id": "hand_bones",
        "type": "click",
        "meta": {"id": "hand_bones", "name": "Кости кисти"},
        "content": {
            "image": f"/api/assets/{asset_id}/content",
            "prompt": "Укажите кости кисти",
            "subtype": "regions",
            "annotations": [],
        },
    }

    storage = _FakeStorage(
        tmp_path,
        {("anat", "kist", "hand_bones"): {"task_data": task_payload, "task_dir": ""}},
    )
    asset_service = _FakeAssetService({asset_id: blob})
    svc = ImportExportService(storage, asset_service=asset_service)

    zip_path = svc.create_export_archive(
        [{"module_id": "anat", "topic_id": "kist", "task_id": "hand_bones"}]
    )
    try:
        with zipfile.ZipFile(zip_path, "r") as zf:
            names = zf.namelist()
            task_json_name = "modules/anat/topics/kist/tasks/hand_bones/task.json"
            assert task_json_name in names

            exported_task = json.loads(zf.read(task_json_name).decode("utf-8"))
            rewritten_img = exported_task["content"]["image"]
            assert rewritten_img == "images/_archive_assets/hand_xray.png"

            bundled_img_name = f"modules/anat/topics/kist/tasks/hand_bones/{rewritten_img}"
            assert bundled_img_name in names
            assert zf.read(bundled_img_name) == png_bytes
    finally:
        if os.path.exists(zip_path):
            os.remove(zip_path)


def test_export_bundles_image_list_and_asset_url_keys_and_handles_missing_asset(tmp_path: Path):
    blob1 = tmp_path / "blobs" / "img1.jpg"
    blob2 = tmp_path / "blobs" / "img2.webp"
    blob1.parent.mkdir(parents=True, exist_ok=True)
    blob1.write_bytes(b"jpg-data-1")
    blob2.write_bytes(b"webp-data-2")

    task_payload = {
        "id": "multi_img",
        "type": "test",
        "content": {
            "images": [
                "/api/assets/asset_one/content",
                "/api/assets/asset_missing/content",
            ],
            "attachment": {
                "image_url": "https://actra.example.com/api/assets/asset_two/content?v=3"
            },
        },
    }

    storage = _FakeStorage(
        tmp_path,
        {("m1", "t1", "multi_img"): {"task_data": task_payload, "task_dir": ""}},
    )
    asset_service = _FakeAssetService({"asset_one": blob1, "asset_two": blob2})
    svc = ImportExportService(storage, asset_service=asset_service)

    zip_path = svc.create_export_archive(
        [{"module_id": "m1", "topic_id": "t1", "task_id": "multi_img"}]
    )
    try:
        with zipfile.ZipFile(zip_path, "r") as zf:
            names = set(zf.namelist())
            exported = json.loads(
                zf.read("modules/m1/topics/t1/tasks/multi_img/task.json").decode("utf-8")
            )
            assert exported["content"]["images"][0] == "images/_archive_assets/img1.jpg"
            assert exported["content"]["images"][1] == "/api/assets/asset_missing/content"
            assert exported["content"]["attachment"]["image_path"] == "images/_archive_assets/img2.webp"
            assert "image_url" not in exported["content"]["attachment"]
            assert "modules/m1/topics/t1/tasks/multi_img/images/_archive_assets/img1.jpg" in names
            assert "modules/m1/topics/t1/tasks/multi_img/images/_archive_assets/img2.webp" in names
    finally:
        if os.path.exists(zip_path):
            os.remove(zip_path)
