import io
import shutil
import tempfile
from pathlib import Path

import pytest
from werkzeug.datastructures import FileStorage

from services.theory_service import (
    TheoryConflictError,
    TheoryNotFoundError,
    TheoryService,
)


@pytest.fixture
def theory_service():
    base = tempfile.mkdtemp()
    data_dir = Path(base) / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    svc = TheoryService(str(data_dir))
    yield svc
    shutil.rmtree(base, ignore_errors=True)


def test_create_and_get_theory(theory_service: TheoryService):
    created = theory_service.create_theory(
        {
            "title": "Anatomy Notes",
            "delta": {"ops": [{"insert": "Hello"}, {"insert": "\n"}]},
        }
    )
    assert created["id"].startswith("th_")
    assert created["title"] == "Anatomy Notes"
    assert created["delta"]["ops"][0]["insert"] == "Hello"

    loaded = theory_service.get_theory(created["id"])
    assert loaded["id"] == created["id"]
    assert loaded["title"] == "Anatomy Notes"
    assert loaded["delta"]["ops"][0]["insert"] == "Hello"


def test_update_with_version_conflict(theory_service: TheoryService):
    created = theory_service.create_theory(
        {
            "title": "V1",
            "delta": {"ops": [{"insert": "A"}, {"insert": "\n"}]},
        }
    )
    theory_id = created["id"]
    v1 = created["version"]

    updated = theory_service.update_theory(
        theory_id,
        {"title": "V2", "delta": {"ops": [{"insert": "B"}, {"insert": "\n"}]}},
        expected_version=v1,
    )
    assert updated["title"] == "V2"

    with pytest.raises(TheoryConflictError):
        theory_service.update_theory(
            theory_id,
            {"title": "V3"},
            expected_version=v1,
        )


def test_history_and_restore(theory_service: TheoryService):
    created = theory_service.create_theory(
        {
            "title": "Version 1",
            "delta": {"ops": [{"insert": "One"}, {"insert": "\n"}]},
        }
    )
    theory_id = created["id"]

    theory_service.update_theory(
        theory_id,
        {"title": "Version 2", "delta": {"ops": [{"insert": "Two"}, {"insert": "\n"}]}},
        expected_version=created["version"],
    )
    latest = theory_service.get_theory(theory_id)
    theory_service.update_theory(
        theory_id,
        {"title": "Version 3"},
        expected_version=latest["version"],
    )

    history = theory_service.get_history(theory_id)
    assert len(history) >= 2
    snap = history[0]["_snapshot_timestamp"]
    restored = theory_service.restore_from_history(theory_id, snap)
    assert restored["id"] == theory_id
    assert restored["title"] in {"Version 1", "Version 2"}


_MIN_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
    b"\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
)


def test_add_image(theory_service: TheoryService):
    created = theory_service.create_theory({"title": "Image Theory", "delta": {"ops": [{"insert": "\n"}]}})
    theory_id = created["id"]

    fs = FileStorage(stream=io.BytesIO(_MIN_PNG), filename="sample.png", content_type="image/png")
    result = theory_service.add_image(theory_id, fs)
    assert result["path"].endswith(".webp")
    assert result["reused"] is False

    # Re-uploading identical content deduplicates instead of creating _01 copies
    fs_dup = FileStorage(stream=io.BytesIO(_MIN_PNG), filename="sample.png", content_type="image/png")
    dup_result = theory_service.add_image(theory_id, fs_dup)
    assert dup_result["path"] == result["path"]
    assert dup_result["reused"] is True

    loaded = theory_service.get_theory(theory_id, include_delta=False)
    assert loaded["images"] == [result["path"]]


def test_add_image_rejects_corrupt_payload(theory_service: TheoryService):
    created = theory_service.create_theory({"title": "Bad Image", "delta": {"ops": [{"insert": "\n"}]}})
    fs = FileStorage(stream=io.BytesIO(b"not-a-real-png"), filename="bad.png", content_type="image/png")
    with pytest.raises(Exception, match="invalid_image"):
        theory_service.add_image(created["id"], fs)


def test_clone_theory_creates_independent_copy(theory_service: TheoryService):
    created = theory_service.create_theory(
        {"title": "Source Theory", "delta": {"ops": [{"insert": "Line 1"}, {"insert": "\n"}]}}
    )
    source_id = created["id"]

    image_bytes = io.BytesIO(_MIN_PNG)
    fs = FileStorage(stream=image_bytes, filename="source.png", content_type="image/png")
    image_result = theory_service.add_image(source_id, fs)
    source_image = image_result["path"]

    source_after_image = theory_service.get_theory(source_id)
    source_updated = theory_service.update_theory(
        source_id,
        {
            "delta": {
                "ops": [
                    {"insert": "With image"},
                    {"insert": "\n"},
                    {"insert": {"image": source_image}},
                    {"insert": "\n"},
                ]
            }
        },
        expected_version=source_after_image["version"],
    )
    source_version = source_updated["version"]

    cloned = theory_service.clone_theory(source_id)
    clone_id = cloned["id"]
    assert clone_id != source_id
    assert cloned["title"] == "Source Theory (copy)"

    clone_images = cloned.get("images") or []
    assert len(clone_images) == 1
    clone_image = clone_images[0]
    assert clone_image != source_image
    assert (theory_service.data_dir / clone_image).exists()

    clone_image_refs = [
        op["insert"]["image"]
        for op in cloned["delta"]["ops"]
        if isinstance(op.get("insert"), dict) and isinstance(op["insert"].get("image"), str)
    ]
    assert source_image not in clone_image_refs
    assert clone_image in clone_image_refs

    edited_clone = theory_service.update_theory(
        clone_id,
        {"title": "Clone Edited"},
        expected_version=cloned["version"],
    )
    assert edited_clone["title"] == "Clone Edited"

    source_reloaded = theory_service.get_theory(source_id, include_delta=False)
    assert source_reloaded["version"] == source_version
    assert source_reloaded["title"] == "Source Theory"


def test_get_missing_theory_raises(theory_service: TheoryService):
    with pytest.raises(TheoryNotFoundError):
        theory_service.get_theory("th_missing")


def test_delta_v2_rich_blocks_roundtrip_and_sanitization(theory_service: TheoryService):
    delta = {
        "ops": [
            {"insert": "Heading"},
            {"insert": "\n", "attributes": {"header": 2, "align": "center"}},
            {"insert": "Done"},
            {"insert": "\n", "attributes": {"list": "checked", "indent": 1}},
            {"insert": "Todo"},
            {"insert": "\n", "attributes": {"list": "unchecked", "indent": 99}},
            {
                "insert": {
                    "table": {
                        "has_header": True,
                        "align": ["left", "center", "invalid"],
                        "headers": [
                            [{"text": "Param", "attrs": {"bold": True, "link": "https://example.com"}}],
                            [{"text": "Value", "attrs": {"link": "javascript:alert(1)"}}],
                            [{"text": "Bad", "attrs": {"link": "data:text/html,<script>"}}],
                        ],
                        "rows": [
                            [
                                [{"text": "Line1\nLine2"}],
                                [{"text": "42", "attrs": {"code": True, "color": "#112233"}}],
                            ],
                            [
                                [{"text": "Extra"}],
                                [{"text": "Val"}],
                                [{"text": "Third"}],
                                [{"text": "Fourth"}],
                            ],
                        ],
                    }
                },
                "attributes": {"bold": True},
            },
            {"insert": "\n"},
            {
                "insert": {
                    "code_block": {
                        "language": "Python;drop!",
                        "code": "def f(x):\r\n    return x * 2",
                    }
                }
            },
            {"insert": "\n"},
            {
                "insert": {
                    "callout": {
                        "kind": "warning",
                        "title": "Watch out\nNow",
                        "body": [{"text": "Careful ", "attrs": {"italic": True}}, {"text": "here"}],
                    }
                }
            },
            {"insert": "\n"},
            {"insert": {"divider": True}},
            {"insert": "\n"},
            {"insert": {"raw_html": "<script>alert(1)</script>"}},
        ]
    }
    created = theory_service.create_theory({"title": "Rich Delta", "delta": delta})
    ops = created["delta"]["ops"]

    # Unknown raw_html embed is dropped
    assert not any(isinstance(op.get("insert"), dict) and "raw_html" in op["insert"] for op in ops)

    # Header & checklist/indent validation
    assert ops[1]["attributes"] == {"header": 2, "align": "center"}
    assert ops[3]["attributes"] == {"list": "checked", "indent": 1}
    assert ops[5]["attributes"] == {"list": "unchecked"}  # out-of-range indent stripped

    # Table is rectangular, normalized, newline-in-cell -> \r, bad links stripped, op attrs stripped
    table_op = next(op for op in ops if isinstance(op.get("insert"), dict) and "table" in op["insert"])
    assert "attributes" not in table_op
    table = table_op["insert"]["table"]
    assert table["has_header"] is True
    assert table["align"] == ["left", "center", "left", "left"]
    assert len(table["headers"]) == 4
    assert table["headers"][0][0]["attrs"] == {"bold": True, "link": "https://example.com"}
    assert "attrs" not in table["headers"][1][0]
    assert "attrs" not in table["headers"][2][0]
    assert len(table["rows"]) == 2
    assert len(table["rows"][0]) == 4
    assert table["rows"][0][0][0]["text"] == "Line1\rLine2"
    assert table["rows"][0][1][0]["attrs"] == {"code": True, "color": "#112233"}
    assert table["rows"][0][2] == []

    # Code block language sanitized and CRLF normalized
    code_op = next(op for op in ops if isinstance(op.get("insert"), dict) and "code_block" in op["insert"])
    assert code_op["insert"]["code_block"]["language"] == "pythondrop"
    assert code_op["insert"]["code_block"]["code"] == "def f(x):\n    return x * 2"

    # Callout preserved and title single-line
    callout_op = next(op for op in ops if isinstance(op.get("insert"), dict) and "callout" in op["insert"])
    assert callout_op["insert"]["callout"]["kind"] == "warning"
    assert callout_op["insert"]["callout"]["title"] == "Watch out Now"
    assert callout_op["insert"]["callout"]["body"][0]["attrs"] == {"italic": True}

    # Divider preserved
    assert any(isinstance(op.get("insert"), dict) and op["insert"].get("divider") is True for op in ops)

    # Clone preserves rich blocks
    cloned = theory_service.clone_theory(created["id"])
    assert any(isinstance(op.get("insert"), dict) and "table" in op["insert"] for op in cloned["delta"]["ops"])
    assert any(isinstance(op.get("insert"), dict) and "code_block" in op["insert"] for op in cloned["delta"]["ops"])
    assert any(isinstance(op.get("insert"), dict) and "callout" in op["insert"] for op in cloned["delta"]["ops"])
    assert any(isinstance(op.get("insert"), dict) and op["insert"].get("divider") is True for op in cloned["delta"]["ops"])


def test_table_only_theory_has_content_and_limits(theory_service: TheoryService):
    created = theory_service.create_theory(
        {
            "title": "Table Only",
            "delta": {
                "ops": [
                    {
                        "insert": {
                            "table": {
                                "has_header": True,
                                "align": ["left", "right"],
                                "headers": [[{"text": "A"}], [{"text": "B"}]],
                                "rows": [[[{"text": "1"}], [{"text": "2"}]]],
                            }
                        }
                    },
                    {"insert": "\n"},
                ]
            },
        }
    )
    items = theory_service.list_theories()
    row = next(i for i in items if i["id"] == created["id"])
    assert row["has_text"] is True
    assert row["has_content"] is True
    assert row["table_count"] == 1
    assert row["text_chars"] == 4

    # Divider-only theory also counts as having content (not "only_title")
    divider_theory = theory_service.create_theory(
        {
            "title": "Divider Only",
            "delta": {"ops": [{"insert": {"divider": True}}, {"insert": "\n"}]},
        }
    )
    items2 = theory_service.list_theories()
    div_row = next(i for i in items2 if i["id"] == divider_theory["id"])
    assert div_row["has_content"] is True
    assert div_row["divider_count"] == 1

    # Stress table clamps cols to 20 and rows to 150
    wide_rows = [[[{"text": f"r{r}c{c}"}] for c in range(25)] for r in range(180)]
    stress = theory_service.create_theory(
        {
            "title": "Stress Table",
            "delta": {"ops": [{"insert": {"table": {"has_header": False, "rows": wide_rows}}}, {"insert": "\n"}]},
        }
    )
    stress_tbl = stress["delta"]["ops"][0]["insert"]["table"]
    assert stress_tbl["has_header"] is False
    assert stress_tbl["headers"] == []
    assert len(stress_tbl["align"]) == 20
    assert len(stress_tbl["rows"]) == 150
    assert len(stress_tbl["rows"][0]) == 20

    # Text inside table counts toward MAX_TOTAL_TEXT limit
    from services.theory_service import TheoryValidationError
    huge = "x" * (theory_service.MAX_TOTAL_TEXT + 10)
    with pytest.raises(TheoryValidationError, match="delta_text_too_large"):
        theory_service.create_theory(
            {
                "title": "Too Big Table",
                "delta": {
                    "ops": [
                        {"insert": {"table": {"has_header": False, "rows": [[[{"text": huge}]]]}}},
                        {"insert": "\n"},
                    ]
                },
            }
        )


def test_sanitize_link_blocks_obfuscated_schemes(theory_service: TheoryService):
    delta = {
        "ops": [
            {"insert": "a", "attributes": {"link": "java\tscript:alert(1)"}},
            {"insert": "b", "attributes": {"link": "https://example.org/doc"}},
            {"insert": "c", "attributes": {"link": "mailto:user@example.org"}},
            {"insert": "d", "attributes": {"link": "#section-1"}},
            {"insert": "e", "attributes": {"color": "red;background:url(x)"}},
            {"insert": "f", "attributes": {"color": "var(--color-primary)"}},
            {"insert": "g", "attributes": {"header": True}},
            {"insert": "\n"},
        ]
    }
    created = theory_service.create_theory({"title": "Security", "delta": delta})
    ops = created["delta"]["ops"]
    assert "attributes" not in ops[0]
    assert ops[1]["attributes"]["link"] == "https://example.org/doc"
    assert ops[2]["attributes"]["link"] == "mailto:user@example.org"
    assert ops[3]["attributes"]["link"] == "#section-1"
    assert "attributes" not in ops[4]
    assert ops[5]["attributes"]["color"] == "var(--color-primary)"
    assert "attributes" not in ops[6]
