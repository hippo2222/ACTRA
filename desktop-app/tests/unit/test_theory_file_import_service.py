import io
import shutil
import sys
import tempfile
import zipfile
from pathlib import Path

import pytest

_DESKTOP_APP_ROOT = Path(__file__).resolve().parents[2]
if str(_DESKTOP_APP_ROOT) not in sys.path:
    sys.path.insert(0, str(_DESKTOP_APP_ROOT))

from services.theory_file_import_service import TheoryFileImportService, TheoryImportError
from services.theory_service import TheoryService


_MIN_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x02\x00\x00\x00\x90wS\xde\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0"
    b"\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0\x00\x00\x00\x00IEND\xaeB`\x82"
)


@pytest.fixture
def importer():
    base = tempfile.mkdtemp()
    svc = TheoryService(str(Path(base) / "data"))
    yield TheoryFileImportService(svc)
    shutil.rmtree(base, ignore_errors=True)


def _build_minimal_docx(document_xml: str, *, media: dict[str, bytes] | None = None, rels_xml: str = "") -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr(
            "[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8"?>'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="xml" ContentType="application/xml"/>'
            '<Default Extension="png" ContentType="image/png"/>'
            "</Types>",
        )
        zf.writestr("word/document.xml", document_xml)
        if rels_xml:
            zf.writestr("word/_rels/document.xml.rels", rels_xml)
        for name, content in (media or {}).items():
            zf.writestr(name, content)
    return buf.getvalue()


def test_parse_gfm_markdown_full_feature_set(importer: TheoryFileImportService):
    md = """---
title: Frontmatter Title
---

# Ignored H1 When Frontmatter Exists

Intro with **bold**, *italic*, ~~strike~~, `code`, foo_bar_baz, $E=mc^2$, and [Docs](https://example.com).
Unsafe link: [bad](javascript:alert(1)).
External image: ![Chart](https://cdn.example.com/chart.png)

## Comparison Table

| Metric | Formula \\| Pipe | Score |
| :--- | :---: | ---: |
| Alpha | `a \\| b`<br>line2 | **10** |
| Beta | value | 20 |

> [!WARNING] Check units
> Always verify **SI** units first.

> Regular quote

- Bullet item
  - Nested bullet
- [x] Done task
- [ ] Open task

```python
def add(a, b):
    return a + b
```

$$
\\int_0^1 x^2 dx = \\frac{1}{3}
$$

---
"""
    res = importer.parse_upload("lesson.md", md.encode("utf-8"))
    assert res["source_format"] == "md"
    assert res["suggested_title"] == "Frontmatter Title"
    assert res["title_source"] == "frontmatter"
    assert res["stats"]["tables"] == 1
    assert res["stats"]["code_blocks"] == 2  # python + latex display formula
    assert res["stats"]["callouts"] == 1
    assert res["stats"]["dividers"] == 1
    assert res["stats"]["images_skipped"] == 1
    assert any(w["code"] == "external_image_skipped" for w in res["warnings"])

    ops = res["delta"]["ops"]
    # snake_case identifier must NOT become italic
    assert any(isinstance(op.get("insert"), str) and "foo_bar_baz" in op["insert"] and not (op.get("attributes") or {}).get("italic") for op in ops)
    # inline math preserved as code
    assert any(op.get("insert") == "$E=mc^2$" and (op.get("attributes") or {}).get("code") for op in ops)
    # javascript link stripped
    assert not any((op.get("attributes") or {}).get("link", "").startswith("javascript:") for op in ops)

    # Table validation
    tbl = next(op["insert"]["table"] for op in ops if isinstance(op.get("insert"), dict) and "table" in op["insert"])
    assert tbl["has_header"] is True
    assert tbl["align"] == ["left", "center", "right"]
    assert tbl["headers"][1][0]["text"] == "Formula | Pipe"
    assert tbl["rows"][0][1][0]["text"] == "a | b"
    assert tbl["rows"][0][1][0]["attrs"] == {"code": True}
    assert tbl["rows"][0][1][1]["text"] == "\rline2"
    assert tbl["rows"][0][2][0]["attrs"] == {"bold": True}

    # Callout validation
    callout = next(op["insert"]["callout"] for op in ops if isinstance(op.get("insert"), dict) and "callout" in op["insert"])
    assert callout["kind"] == "warning"
    assert callout["title"] == "Check units"
    assert any(seg.get("text") == "SI" and seg.get("attrs", {}).get("bold") for seg in callout["body"])

    # Checklist & nested indent
    assert any((op.get("attributes") or {}).get("list") == "checked" for op in ops)
    assert any((op.get("attributes") or {}).get("list") == "unchecked" for op in ops)
    assert any((op.get("attributes") or {}).get("indent") == 1 for op in ops)


def test_parse_zip_bundle_extracts_images_on_commit(importer: TheoryFileImportService):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("notes.md", "# My Bundle\n\n![Diagram](images/diag.png)\n\nText after.\n")
        zf.writestr("images/diag.png", _MIN_PNG)

    preview = importer.parse_upload("bundle.zip", buf.getvalue())
    assert preview["suggested_title"] == "My Bundle"
    assert preview["stats"]["images_found"] == 1
    assert preview["stats"]["images_uploaded"] == 0
    assert not any(isinstance(op.get("insert"), dict) and "image" in op["insert"] for op in preview["delta"]["ops"])

    stored = []

    def _store(fname, data, ctype):
        stored.append((fname, len(data), ctype))
        return f"/api/assets/asset_{len(stored)}/content"

    committed = importer.parse_upload("bundle.zip", buf.getvalue(), store_image=_store)
    assert committed["stats"]["images_uploaded"] == 1
    assert committed["images"] == ["/api/assets/asset_1/content"]
    assert any(
        isinstance(op.get("insert"), dict) and op["insert"].get("image") == "/api/assets/asset_1/content"
        for op in committed["delta"]["ops"]
    )


def test_parse_zip_blocks_path_traversal(importer: TheoryFileImportService):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("../evil.md", "# Bad")
    with pytest.raises(TheoryImportError) as exc_info:
        importer.parse_upload("bad.zip", buf.getvalue())
    assert exc_info.value.message_key == "the.import_err_zip_security"


def test_parse_docx_with_merged_table_styles_and_image(importer: TheoryFileImportService):
    doc_xml = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
            xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
      <w:r><w:t>Word Title</w:t></w:r>
    </w:p>
    <w:p>
      <w:r><w:rPr><w:b/></w:rPr><w:t>Important</w:t></w:r>
      <w:r><w:t xml:space="preserve"> note</w:t></w:r>
      <w:r><w:drawing><a:blip r:embed="rIdImg1"/></w:drawing></w:r>
    </w:p>
    <w:tbl>
      <w:tr>
        <w:trPr><w:tblHeader/></w:trPr>
        <w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>Merged Header</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:tcPr><w:vMerge w:val="restart"/></w:tcPr><w:p><w:r><w:t>Row Group</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Cell B1</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:tcPr><w:vMerge/></w:tcPr><w:p><w:r><w:t>Continued Ignored</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Cell B2</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>"""
    rels_xml = """<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/pic1.png"/>
</Relationships>"""
    docx_bytes = _build_minimal_docx(doc_xml, media={"word/media/pic1.png": _MIN_PNG}, rels_xml=rels_xml)

    res = importer.parse_upload(
        "guide.docx",
        docx_bytes,
        store_image=lambda fname, _d, _c: f"complexes/theories/th_x/images/{fname}",
    )
    assert res["suggested_title"] == "Word Title"
    assert res["stats"]["tables"] == 1
    assert res["stats"]["images_uploaded"] == 1

    tbl = next(op["insert"]["table"] for op in res["delta"]["ops"] if isinstance(op.get("insert"), dict) and "table" in op["insert"])
    assert tbl["has_header"] is True
    assert len(tbl["headers"]) == 2
    assert tbl["headers"][0][0]["text"] == "Merged Header"
    assert tbl["headers"][1] == []
    assert len(tbl["rows"]) == 2
    assert tbl["rows"][0][0][0]["text"] == "Row Group"
    assert tbl["rows"][1][0] == []
    assert tbl["rows"][1][1][0]["text"] == "Cell B2"


def test_parse_html_strips_scripts_and_expands_spans(importer: TheoryFileImportService):
    html = """
    <html><head><title>Ignored</title><script>alert(1)</script></head>
    <body>
      <h1>HTML Lesson</h1>
      <p>Hello <strong>World</strong> <a href="javascript:evil()">bad</a> <a href="https://actra.test">ok</a></p>
      <table>
        <thead><tr><th colspan="2">Span Header</th></tr></thead>
        <tbody>
          <tr><td rowspan="2">Left</td><td>R1C2</td></tr>
          <tr><td>R2C2</td></tr>
        </tbody>
      </table>
      <pre><code class="language-js">const x = 1;</code></pre>
      <hr/>
    </body></html>
    """
    res = importer.parse_upload("page.html", html.encode("utf-8"))
    assert res["suggested_title"] == "HTML Lesson"
    ops = res["delta"]["ops"]
    flat = str(ops)
    assert "alert(1)" not in flat
    assert "javascript:evil" not in flat
    assert "https://actra.test" in flat
    tbl = next(op["insert"]["table"] for op in ops if isinstance(op.get("insert"), dict) and "table" in op["insert"])
    assert len(tbl["headers"]) == 2
    assert tbl["rows"][0][0][0]["text"] == "Left"
    assert tbl["rows"][1][0] == []
    assert tbl["rows"][1][1][0]["text"] == "R2C2"
    code = next(op["insert"]["code_block"] for op in ops if isinstance(op.get("insert"), dict) and "code_block" in op["insert"])
    assert code == {"language": "js", "code": "const x = 1;"}


def test_unsupported_format_raises_i18n_error(importer: TheoryFileImportService):
    with pytest.raises(TheoryImportError) as exc_info:
        importer.parse_upload("paper.pdf", b"%PDF-1.4")
    assert exc_info.value.error_code == "unsupported_file_format"
    assert exc_info.value.message_key == "the.import_err_unsupported_format"
