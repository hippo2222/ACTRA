"""Safe, stdlib-only importer converting .md/.markdown/.zip/.docx/.html/.txt into TheoryDelta v2.

Design constraints:
- No external runtime dependencies (uses stdlib zipfile, xml.etree.ElementTree, html.parser, re).
- No SSRF: external http(s) image URLs are never fetched by the server; they produce warnings
  and readable placeholders instead.
- Local images embedded in .docx (word/media/*) or bundled in .zip archives are extracted only
  on commit via caller-provided store_image callback.
- Tables are strictly rectangular R x C (colspan/rowspan expanded without losing text).
- LaTeX formulas ($...$ / $$...$$) are preserved as inline code / latex code_block without KaTeX.
"""

from __future__ import annotations

import html as _html
import io
import mimetypes
import posixpath
import re
import xml.etree.ElementTree as ET
import zipfile
from dataclasses import dataclass, field
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple
from urllib.parse import unquote

from werkzeug.utils import secure_filename

from services.image_normalizer import ImageNormalizationError
from services.package_io import PackageIO
from services.theory_service import TheoryService, TheoryValidationError

StoreImageCallback = Callable[[str, bytes, str], Optional[str]]


class TheoryImportError(Exception):
    """Domain error with structured i18n contract for theory file import."""

    def __init__(
        self,
        error_code: str,
        message_key: str,
        *,
        message_params: Optional[Dict[str, Any]] = None,
        http_status: int = 400,
    ) -> None:
        super().__init__(error_code)
        self.error_code = error_code
        self.message_key = message_key
        self.message_params = message_params or {}
        self.http_status = http_status

    def to_payload(self) -> Dict[str, Any]:
        return {
            "ok": False,
            "error": self.error_code,
            "message_key": self.message_key,
            "message_params": self.message_params,
        }


@dataclass
class _ExtractedImage:
    placeholder_token: str
    filename: str
    content_type: str
    data: bytes


@dataclass
class _ImportContext:
    extract_title: bool = True
    frontmatter_title: str = ""
    h1_title: str = ""
    h1_consumed: bool = False
    warnings: List[Dict[str, Any]] = field(default_factory=list)
    embedded_images: List[_ExtractedImage] = field(default_factory=list)
    images_skipped: int = 0
    _warn_seen: set = field(default_factory=set)

    def add_warning(self, code: str, message_key: str, **params: Any) -> None:
        dedupe_key = (code, tuple(sorted((k, str(v)) for k, v in params.items())))
        if dedupe_key in self._warn_seen or len(self.warnings) >= 40:
            return
        self._warn_seen.add(dedupe_key)
        self.warnings.append(
            {
                "code": code,
                "message_key": message_key,
                "message_params": params,
            }
        )

    def register_embedded_image(
        self,
        filename: str,
        content_type: str,
        data: bytes,
        *,
        max_images: int,
        max_image_bytes: int,
    ) -> Optional[str]:
        if len(self.embedded_images) >= max_images:
            self.images_skipped += 1
            self.add_warning(
                "too_many_images",
                "the.import_warn_too_many_images",
                limit=max_images,
            )
            return None
        if len(data) > max_image_bytes:
            self.images_skipped += 1
            self.add_warning(
                "image_too_large",
                "the.import_warn_image_too_large",
                name=filename,
                limit_mb=round(max_image_bytes / (1024 * 1024)),
            )
            return None
        token = f"__ACTRA_IMPORT_IMG_{len(self.embedded_images)}__"
        self.embedded_images.append(
            _ExtractedImage(
                placeholder_token=token,
                filename=filename,
                content_type=content_type,
                data=data,
            )
        )
        return token


def _decode_text_bytes(data: bytes) -> str:
    if data.startswith(b"\xef\xbb\xbf"):
        return data[3:].decode("utf-8", errors="replace")
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        try:
            return data.decode("cp1251")
        except UnicodeDecodeError:
            return data.decode("utf-8", errors="replace")


def _safe_image_filename(raw_name: str, index: int, allowed_exts: set[str]) -> str:
    cleaned = secure_filename(Path(raw_name or "").name)
    if not cleaned:
        cleaned = f"image_{index + 1}.png"
    ext = Path(cleaned).suffix.lower()
    if ext not in allowed_exts:
        return ""
    return cleaned


def _guess_image_mime(filename: str) -> str:
    mime, _ = mimetypes.guess_type(filename)
    if mime and mime.startswith("image/"):
        return mime
    ext = Path(filename).suffix.lower()
    return {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".gif": "image/gif",
        ".webp": "image/webp",
    }.get(ext, "application/octet-stream")


def _ops_to_inline_segments(ops: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    segments: List[Dict[str, Any]] = []
    for op in ops:
        insert = op.get("insert")
        if not isinstance(insert, str) or not insert:
            continue
        text = insert.replace("\r\n", "\r").replace("\n", "\r")
        attrs = op.get("attributes")
        seg: Dict[str, Any] = {"text": text}
        if isinstance(attrs, dict) and attrs:
            clean_attrs = {
                k: v for k, v in attrs.items() if k in TheoryService.ALLOWED_INLINE_SEGMENT_ATTRIBUTES
            }
            if clean_attrs:
                seg["attrs"] = clean_attrs
        if (
            segments
            and segments[-1].get("attrs") == seg.get("attrs")
        ):
            segments[-1]["text"] += seg["text"]
        else:
            segments.append(seg)
    return segments


def _append_text_op(ops: List[Dict[str, Any]], text: str, attrs: Optional[Dict[str, Any]] = None) -> None:
    if not text:
        return
    clean_attrs = dict(attrs) if attrs else {}
    if ops and isinstance(ops[-1].get("insert"), str):
        prev_attrs = ops[-1].get("attributes") or {}
        if prev_attrs == clean_attrs and "\n" not in ops[-1]["insert"] and "\n" not in text:
            ops[-1]["insert"] += text
            return
    op: Dict[str, Any] = {"insert": text}
    if clean_attrs:
        op["attributes"] = clean_attrs
    ops.append(op)


def _strip_yaml_frontmatter(text: str, ctx: _ImportContext) -> str:
    if not text.startswith("---\n") and not text.startswith("---\r\n"):
        return text
    lines = text.split("\n")
    end_idx = None
    for idx in range(1, min(len(lines), 120)):
        if lines[idx].strip() in {"---", "..."}:
            end_idx = idx
            break
    if end_idx is None:
        return text
    for raw_line in lines[1:end_idx]:
        match = re.match(r"^\s*([A-Za-z0-9_-]+)\s*:\s*(.*?)\s*$", raw_line)
        if not match:
            continue
        key, val = match.group(1).lower(), match.group(2).strip()
        if key == "title" and val:
            if (val.startswith('"') and val.endswith('"')) or (val.startswith("'") and val.endswith("'")):
                val = val[1:-1].strip()
            ctx.frontmatter_title = val
    return "\n".join(lines[end_idx + 1 :])


# ---------------------------------------------------------------------------
# Markdown (CommonMark + GFM) parser
# ---------------------------------------------------------------------------

_MD_FENCE_RE = re.compile(r"^ {0,3}(`{3,}|~{3,})(.*)$")
_MD_ATX_HEADING_RE = re.compile(r"^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$")
_MD_DIVIDER_RE = re.compile(r"^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$")
_MD_BLOCKQUOTE_RE = re.compile(r"^ {0,3}> ?(.*)$")
_MD_ALERT_RE = re.compile(r"^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]+(.*))?$", re.IGNORECASE)
_MD_LIST_RE = re.compile(r"^([ \t]*)([-*+]|\d+[.)])[ \t]+(.*)$")
_MD_TASK_RE = re.compile(r"^\[([ xX])\][ \t]+(.*)$")
_MD_TABLE_DELIM_CELL_RE = re.compile(r"^:?-{1,}:?$")
_MD_STANDALONE_IMG_RE = re.compile(r"^!\[([^\]]*)\]\(([^)\n]+)\)[ \t]*$")


def _split_gfm_table_row(line: str) -> List[str]:
    """Split a GFM pipe-table row respecting backslash escapes (including inside code spans)."""
    raw = line.strip()
    if raw.startswith("|"):
        raw = raw[1:]
    # Strip trailing unescaped pipe
    if raw.endswith("|"):
        bs_count = 0
        pos = len(raw) - 2
        while pos >= 0 and raw[pos] == "\\":
            bs_count += 1
            pos -= 1
        if bs_count % 2 == 0:
            raw = raw[:-1]

    cells: List[str] = []
    buf: List[str] = []
    i = 0
    n = len(raw)
    while i < n:
        ch = raw[i]
        if ch == "\\" and i + 1 < n and raw[i + 1] == "|":
            buf.append("|")
            i += 2
            continue
        if ch == "\\" and i + 1 < n and raw[i + 1] == "\\":
            buf.append("\\\\")
            i += 2
            continue
        if ch == "|":
            cells.append("".join(buf).strip())
            buf = []
            i += 1
            continue
        buf.append(ch)
        i += 1
    cells.append("".join(buf).strip())
    return cells


def _parse_gfm_delimiter_row(line: str) -> Optional[List[str]]:
    if "|" not in line and "-" not in line:
        return None
    stripped = line.strip()
    if not stripped or not any(ch == "-" for ch in stripped):
        return None
    cells = _split_gfm_table_row(stripped)
    if not cells:
        return None
    aligns: List[str] = []
    for cell in cells:
        compact = cell.strip()
        if not _MD_TABLE_DELIM_CELL_RE.match(compact):
            return None
        left = compact.startswith(":")
        right = compact.endswith(":")
        if left and right:
            aligns.append("center")
        elif right:
            aligns.append("right")
        else:
            aligns.append("left")
    return aligns


def _clean_md_destination(raw_dest: str) -> str:
    dest = raw_dest.strip()
    if dest.startswith("<") and ">" in dest:
        return dest[1 : dest.index(">")].strip()
    # Strip optional title: path "title" or path 'title'
    match = re.match(r'^(\S+?)(?:\s+(?:"[^"]*"|\'[^\']*\'))?$', dest)
    if match:
        return match.group(1)
    return dest


def _find_matching_paren(text: str, start: int) -> int:
    depth = 0
    i = start
    while i < len(text):
        ch = text[i]
        if ch == "\\" and i + 1 < len(text):
            i += 2
            continue
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
            if depth == 0:
                return i
        i += 1
    return -1


def _find_closing_marker(text: str, start: int, marker: str) -> int:
    mlen = len(marker)
    i = start
    while i <= len(text) - mlen:
        if text[i] == "\\" and i + 1 < len(text):
            i += 2
            continue
        if text[i] == "`":
            tick_end = i
            while tick_end < len(text) and text[tick_end] == "`":
                tick_end += 1
            tick_len = tick_end - i
            close = text.find("`" * tick_len, tick_end)
            i = (close + tick_len) if close != -1 else tick_end
            continue
        if text[i : i + mlen] == marker:
            if i > start and text[i - 1] not in (" ", "\t", "\r", "\n"):
                return i
        i += 1
    return -1


def _resolve_md_image_token(
    src: str,
    alt: str,
    ctx: _ImportContext,
    image_resolver: Optional[Callable[[str, str], Optional[str]]],
) -> tuple[Optional[str], str]:
    clean_src = _clean_md_destination(src)
    compact = re.sub(r"[\x00-\x20]+", "", clean_src).lower()
    if compact.startswith(("http://", "https://")):
        ctx.images_skipped += 1
        ctx.add_warning(
            "external_image_skipped",
            "the.import_warn_external_image",
            ref=clean_src[:120],
        )
        label = (alt or Path(clean_src.split("?")[0]).name or clean_src[:60]).strip()
        return None, f"[Изображение: {label}]"
    if compact.startswith(("data:", "javascript:", "vbscript:")):
        ctx.images_skipped += 1
        ctx.add_warning(
            "unsafe_image_skipped",
            "the.import_warn_missing_image",
            ref=(alt or "embedded-data")[:80],
        )
        label = (alt or "image").strip()
        return None, f"[Изображение: {label}]"
    if image_resolver is not None:
        token = image_resolver(clean_src, alt)
        if token:
            return token, ""
    ctx.images_skipped += 1
    ctx.add_warning(
        "missing_local_image",
        "the.import_warn_missing_image",
        ref=clean_src[:120],
    )
    label = (alt or Path(clean_src).name or clean_src[:60]).strip()
    return None, f"[Изображение: {label}]"


def _parse_md_inline(
    text: str,
    ctx: _ImportContext,
    *,
    base_attrs: Optional[Dict[str, Any]] = None,
    allow_images: bool = False,
    image_resolver: Optional[Callable[[str, str], Optional[str]]] = None,
    sanitizer_helper: Optional[TheoryService] = None,
) -> List[Dict[str, Any]]:
    ops: List[Dict[str, Any]] = []
    attrs = dict(base_attrs) if base_attrs else {}
    i = 0
    n = len(text)

    def _emit_img(src: str, alt: str) -> None:
        token, fallback = _resolve_md_image_token(src, alt, ctx, image_resolver)
        if token and allow_images:
            ops.append({"insert": {"image": token}})
        else:
            label = fallback or f"[Изображение: {alt or 'image'}]"
            _append_text_op(ops, label, attrs)

    while i < n:
        ch = text[i]

        # Backslash escape
        if ch == "\\" and i + 1 < n and text[i + 1] in "\\`*_{}[]()#+-.!|>~$":
            _append_text_op(ops, text[i + 1], attrs)
            i += 2
            continue

        # Safe inline HTML tags (<br>, <u>, <b>, <strong>, <i>, <em>, <s>, <del>, <mark>, <code>)
        if ch == "<":
            br_match = re.match(r"^<br\s*/?>", text[i:], re.IGNORECASE)
            if br_match:
                _append_text_op(ops, "\r", attrs)
                i += br_match.end()
                continue
            tag_match = re.match(
                r"^<(u|b|strong|i|em|s|del|strike|mark|code)\b[^>]*>(.*?)</\1>",
                text[i:],
                re.IGNORECASE | re.DOTALL,
            )
            if tag_match:
                tag_name = tag_match.group(1).lower()
                inner = tag_match.group(2)
                inner_attrs = dict(attrs)
                if tag_name == "u":
                    inner_attrs["underline"] = True
                elif tag_name in {"b", "strong"}:
                    inner_attrs["bold"] = True
                elif tag_name in {"i", "em"}:
                    inner_attrs["italic"] = True
                elif tag_name in {"s", "del", "strike"}:
                    inner_attrs["strike"] = True
                elif tag_name == "mark":
                    inner_attrs["background"] = "var(--color-warning-light)"
                elif tag_name == "code":
                    inner_attrs["code"] = True
                    _append_text_op(ops, _html.unescape(inner), inner_attrs)
                    i += tag_match.end()
                    continue
                ops.extend(
                    _parse_md_inline(
                        inner,
                        ctx,
                        base_attrs=inner_attrs,
                        allow_images=allow_images,
                        image_resolver=image_resolver,
                        sanitizer_helper=sanitizer_helper,
                    )
                )
                i += tag_match.end()
                continue

        # Inline code span (`...` or ``...``)
        if ch == "`":
            tick_end = i
            while tick_end < n and text[tick_end] == "`":
                tick_end += 1
            tick_len = tick_end - i
            close = text.find("`" * tick_len, tick_end)
            if close != -1:
                code_content = text[tick_end:close]
                if len(code_content) >= 2 and code_content.startswith(" ") and code_content.endswith(" ") and code_content.strip():
                    code_content = code_content[1:-1]
                code_attrs = dict(attrs)
                code_attrs["code"] = True
                _append_text_op(ops, code_content, code_attrs)
                i = close + tick_len
                continue

        # Inline LaTeX math ($...$) -> preserved as inline code without KaTeX
        if ch == "$" and (i + 1 < n and text[i + 1] not in (" ", "\t", "$", "\n")):
            close = i + 1
            found_close = -1
            while close < n:
                if text[close] == "\\" and close + 1 < n:
                    close += 2
                    continue
                if text[close] == "$":
                    if text[close - 1] not in (" ", "\t", "\n"):
                        found_close = close
                    break
                close += 1
            if found_close != -1:
                expr = text[i + 1 : found_close]
                # Skip plain currency pairs like "$10 and $20"
                is_currency_pair = bool(re.match(r"^\d[\d.,]*\s+\S", expr))
                if not is_currency_pair and len(expr) <= 200:
                    math_attrs = dict(attrs)
                    math_attrs["code"] = True
                    _append_text_op(ops, f"${expr}$", math_attrs)
                    i = found_close + 1
                    continue

        # Image ![alt](url)
        if ch == "!" and i + 1 < n and text[i + 1] == "[":
            close_bracket = text.find("]", i + 2)
            if close_bracket != -1 and close_bracket + 1 < n and text[close_bracket + 1] == "(":
                close_paren = _find_matching_paren(text, close_bracket + 1)
                if close_paren != -1:
                    alt = text[i + 2 : close_bracket]
                    dest = text[close_bracket + 2 : close_paren]
                    _emit_img(dest, alt)
                    i = close_paren + 1
                    continue

        # Link [label](url)
        if ch == "[":
            close_bracket = text.find("]", i + 1)
            if close_bracket != -1 and close_bracket + 1 < n and text[close_bracket + 1] == "(":
                close_paren = _find_matching_paren(text, close_bracket + 1)
                if close_paren != -1:
                    label = text[i + 1 : close_bracket]
                    dest = _clean_md_destination(text[close_bracket + 2 : close_paren])
                    link_attrs = dict(attrs)
                    safe_url = sanitizer_helper._sanitize_link_url(dest) if sanitizer_helper else dest
                    if safe_url:
                        link_attrs["link"] = safe_url
                    ops.extend(
                        _parse_md_inline(
                            label,
                            ctx,
                            base_attrs=link_attrs,
                            allow_images=allow_images,
                            image_resolver=image_resolver,
                            sanitizer_helper=sanitizer_helper,
                        )
                    )
                    i = close_paren + 1
                    continue

        # Strikethrough ~~...~~
        if text[i : i + 2] == "~~":
            close = _find_closing_marker(text, i + 2, "~~")
            if close != -1:
                next_attrs = dict(attrs)
                next_attrs["strike"] = True
                ops.extend(
                    _parse_md_inline(
                        text[i + 2 : close],
                        ctx,
                        base_attrs=next_attrs,
                        allow_images=allow_images,
                        image_resolver=image_resolver,
                        sanitizer_helper=sanitizer_helper,
                    )
                )
                i = close + 2
                continue

        # Bold+italic *** / ___
        if text[i : i + 3] in {"***", "___"}:
            marker = text[i : i + 3]
            if marker == "***" or i == 0 or not text[i - 1].isalnum():
                close = _find_closing_marker(text, i + 3, marker)
                if close != -1:
                    next_attrs = dict(attrs)
                    next_attrs["bold"] = True
                    next_attrs["italic"] = True
                    ops.extend(
                        _parse_md_inline(
                            text[i + 3 : close],
                            ctx,
                            base_attrs=next_attrs,
                            allow_images=allow_images,
                            image_resolver=image_resolver,
                            sanitizer_helper=sanitizer_helper,
                        )
                    )
                    i = close + 3
                    continue

        # Bold ** / __
        if text[i : i + 2] in {"**", "__"}:
            marker = text[i : i + 2]
            can_open = marker == "**" or i == 0 or not text[i - 1].isalnum()
            if can_open and i + 2 < n and text[i + 2] not in (" ", "\t", "\r", "\n"):
                close = _find_closing_marker(text, i + 2, marker)
                if close != -1:
                    next_attrs = dict(attrs)
                    next_attrs["bold"] = True
                    ops.extend(
                        _parse_md_inline(
                            text[i + 2 : close],
                            ctx,
                            base_attrs=next_attrs,
                            allow_images=allow_images,
                            image_resolver=image_resolver,
                            sanitizer_helper=sanitizer_helper,
                        )
                    )
                    i = close + 2
                    continue

        # Italic * / _
        if ch in {"*", "_"}:
            can_open = ch == "*" or i == 0 or not text[i - 1].isalnum()
            if can_open and i + 1 < n and text[i + 1] not in (" ", "\t", "\r", "\n", ch):
                close = _find_closing_marker(text, i + 1, ch)
                if close != -1:
                    # Avoid splitting snake_case words on closing '_'
                    if ch == "_" and close + 1 < n and text[close + 1].isalnum():
                        pass
                    else:
                        next_attrs = dict(attrs)
                        next_attrs["italic"] = True
                        ops.extend(
                            _parse_md_inline(
                                text[i + 1 : close],
                                ctx,
                                base_attrs=next_attrs,
                                allow_images=allow_images,
                                image_resolver=image_resolver,
                                sanitizer_helper=sanitizer_helper,
                            )
                        )
                        i = close + 1
                        continue

        _append_text_op(ops, ch, attrs)
        i += 1

    return ops


def _parse_markdown_to_ops(
    raw_text: str,
    ctx: _ImportContext,
    *,
    sanitizer_helper: TheoryService,
    image_resolver: Optional[Callable[[str, str], Optional[str]]] = None,
) -> List[Dict[str, Any]]:
    text = raw_text.replace("\r\n", "\n").replace("\r", "\n")
    text = _strip_yaml_frontmatter(text, ctx)
    lines = text.split("\n")
    ops: List[Dict[str, Any]] = []
    i = 0
    total = len(lines)

    while i < total:
        line = lines[i]

        # Skip blank lines
        if not line.strip():
            i += 1
            continue

        # 1. Fenced code block
        fence_match = _MD_FENCE_RE.match(line)
        if fence_match:
            fence = fence_match.group(1)
            fence_char = fence[0]
            fence_len = len(fence)
            info = fence_match.group(2).strip()
            lang = info.split()[0].lower() if info else ""
            code_lines: List[str] = []
            i += 1
            while i < total:
                close_line = lines[i]
                if re.match(rf"^ {{0,3}}{re.escape(fence_char)}{{{fence_len},}}[ \t]*$", close_line):
                    i += 1
                    break
                code_lines.append(close_line)
                i += 1
            ops.append({"insert": {"code_block": {"language": lang, "code": "\n".join(code_lines)}}})
            ops.append({"insert": "\n"})
            continue

        # 2. Display math block $$...$$ (preserved as latex code_block)
        stripped = line.strip()
        if stripped.startswith("$$"):
            if stripped.endswith("$$") and len(stripped) > 4:
                math_body = stripped[2:-2].strip()
                ops.append({"insert": {"code_block": {"language": "latex", "code": math_body}}})
                ops.append({"insert": "\n"})
                i += 1
                continue
            if stripped == "$$":
                math_lines: List[str] = []
                i += 1
                while i < total:
                    if lines[i].strip() == "$$":
                        i += 1
                        break
                    math_lines.append(lines[i])
                    i += 1
                ops.append({"insert": {"code_block": {"language": "latex", "code": "\n".join(math_lines)}}})
                ops.append({"insert": "\n"})
                continue

        # 3. Divider --- / *** / ___
        if _MD_DIVIDER_RE.match(line):
            ops.append({"insert": {"divider": True}})
            ops.append({"insert": "\n"})
            i += 1
            continue

        # 4. ATX Heading #..######
        heading_match = _MD_ATX_HEADING_RE.match(line)
        if heading_match:
            level = len(heading_match.group(1))
            content = heading_match.group(2).strip()
            if level == 1 and not ctx.h1_title:
                plain_h1 = re.sub(r"[*_`~]+", "", content).strip()
                ctx.h1_title = plain_h1
                if ctx.extract_title and not ctx.frontmatter_title and not ctx.h1_consumed:
                    ctx.h1_consumed = True
                    i += 1
                    continue
            inline_ops = _parse_md_inline(
                content,
                ctx,
                allow_images=False,
                image_resolver=image_resolver,
                sanitizer_helper=sanitizer_helper,
            )
            ops.extend(inline_ops)
            ops.append({"insert": "\n", "attributes": {"header": level}})
            i += 1
            continue

        # 5. GFM Table
        if i + 1 < total and "|" in line:
            aligns = _parse_gfm_delimiter_row(lines[i + 1])
            if aligns is not None:
                header_cells_raw = _split_gfm_table_row(line)
                col_count = min(max(len(aligns), len(header_cells_raw)), TheoryService.MAX_TABLE_COLS)
                header_aligns = (aligns + ["left"] * col_count)[:col_count]
                headers_norm: List[List[Dict[str, Any]]] = []
                for c_idx in range(col_count):
                    cell_text = header_cells_raw[c_idx] if c_idx < len(header_cells_raw) else ""
                    cell_ops = _parse_md_inline(
                        cell_text,
                        ctx,
                        allow_images=False,
                        image_resolver=image_resolver,
                        sanitizer_helper=sanitizer_helper,
                    )
                    headers_norm.append(_ops_to_inline_segments(cell_ops))
                i += 2
                body_rows: List[List[List[Dict[str, Any]]]] = []
                while i < total:
                    row_line = lines[i]
                    if (
                        not row_line.strip()
                        or "|" not in row_line
                        or _MD_FENCE_RE.match(row_line)
                        or _MD_ATX_HEADING_RE.match(row_line)
                        or _MD_DIVIDER_RE.match(row_line)
                        or _MD_BLOCKQUOTE_RE.match(row_line)
                    ):
                        break
                    if len(body_rows) >= TheoryService.MAX_TABLE_ROWS:
                        ctx.add_warning(
                            "table_rows_truncated",
                            "the.import_warn_table_truncated",
                            limit=TheoryService.MAX_TABLE_ROWS,
                        )
                        i += 1
                        continue
                    row_cells_raw = _split_gfm_table_row(row_line)
                    row_norm: List[List[Dict[str, Any]]] = []
                    for c_idx in range(col_count):
                        cell_text = row_cells_raw[c_idx] if c_idx < len(row_cells_raw) else ""
                        cell_ops = _parse_md_inline(
                            cell_text,
                            ctx,
                            allow_images=False,
                            image_resolver=image_resolver,
                            sanitizer_helper=sanitizer_helper,
                        )
                        row_norm.append(_ops_to_inline_segments(cell_ops))
                    body_rows.append(row_norm)
                    i += 1
                ops.append(
                    {
                        "insert": {
                            "table": {
                                "has_header": True,
                                "align": header_aligns,
                                "headers": headers_norm,
                                "rows": body_rows,
                            }
                        }
                    }
                )
                ops.append({"insert": "\n"})
                continue

        # 6. Blockquote / GitHub Alert callout
        bq_match = _MD_BLOCKQUOTE_RE.match(line)
        if bq_match:
            bq_lines: List[str] = []
            while i < total:
                m = _MD_BLOCKQUOTE_RE.match(lines[i])
                if not m:
                    break
                bq_lines.append(m.group(1))
                i += 1
            alert_match = _MD_ALERT_RE.match(bq_lines[0].strip()) if bq_lines else None
            if alert_match:
                kind = alert_match.group(1).lower()
                title = (alert_match.group(2) or "").strip()
                body_text = "\r".join(ln.rstrip() for ln in bq_lines[1:]).strip("\r")
                body_ops = _parse_md_inline(
                    body_text,
                    ctx,
                    allow_images=False,
                    image_resolver=image_resolver,
                    sanitizer_helper=sanitizer_helper,
                )
                ops.append(
                    {
                        "insert": {
                            "callout": {
                                "kind": kind,
                                "title": title,
                                "body": _ops_to_inline_segments(body_ops),
                            }
                        }
                    }
                )
                ops.append({"insert": "\n"})
            else:
                for b_ln in bq_lines:
                    if not b_ln.strip():
                        continue
                    inline_ops = _parse_md_inline(
                        b_ln.strip(),
                        ctx,
                        allow_images=True,
                        image_resolver=image_resolver,
                        sanitizer_helper=sanitizer_helper,
                    )
                    ops.extend(inline_ops)
                    ops.append({"insert": "\n", "attributes": {"blockquote": True}})
            continue

        # 7. Lists & task checklists
        list_match = _MD_LIST_RE.match(line)
        if list_match:
            leading, marker, content = list_match.group(1), list_match.group(2), list_match.group(3)
            indent = min(4, len(leading.replace("\t", "    ")) // 2)
            line_attrs: Dict[str, Any] = {}
            if marker[0].isdigit():
                line_attrs["list"] = "ordered"
            else:
                task_match = _MD_TASK_RE.match(content)
                if task_match:
                    line_attrs["list"] = "checked" if task_match.group(1).lower() == "x" else "unchecked"
                    content = task_match.group(2)
                else:
                    line_attrs["list"] = "bullet"
            if indent > 0:
                line_attrs["indent"] = indent
            inline_ops = _parse_md_inline(
                content.strip(),
                ctx,
                allow_images=True,
                image_resolver=image_resolver,
                sanitizer_helper=sanitizer_helper,
            )
            ops.extend(inline_ops)
            ops.append({"insert": "\n", "attributes": line_attrs})
            i += 1
            continue

        # 8. Standalone image line
        img_match = _MD_STANDALONE_IMG_RE.match(stripped)
        if img_match:
            token, fallback = _resolve_md_image_token(img_match.group(2), img_match.group(1), ctx, image_resolver)
            if token:
                ops.append({"insert": {"image": token}})
                ops.append({"insert": "\n"})
            else:
                _append_text_op(ops, fallback)
                ops.append({"insert": "\n"})
            i += 1
            continue

        # 9. Indented code block (4 spaces or leading tab)
        if line.startswith("    ") or line.startswith("\t"):
            ind_lines: List[str] = []
            while i < total and (lines[i].startswith("    ") or lines[i].startswith("\t") or not lines[i].strip()):
                if not lines[i].strip():
                    if i + 1 < total and (lines[i + 1].startswith("    ") or lines[i + 1].startswith("\t")):
                        ind_lines.append("")
                        i += 1
                        continue
                    break
                cur = lines[i]
                ind_lines.append(cur[1:] if cur.startswith("\t") else cur[4:])
                i += 1
            ops.append({"insert": {"code_block": {"language": "", "code": "\n".join(ind_lines)}}})
            ops.append({"insert": "\n"})
            continue

        # 10. Regular paragraph (collect consecutive lines until block boundary)
        para_parts: List[str] = []
        while i < total:
            cur = lines[i]
            if not cur.strip():
                break
            if para_parts and (
                _MD_FENCE_RE.match(cur)
                or _MD_ATX_HEADING_RE.match(cur)
                or _MD_DIVIDER_RE.match(cur)
                or _MD_BLOCKQUOTE_RE.match(cur)
                or _MD_LIST_RE.match(cur)
                or cur.strip().startswith("$$")
                or _MD_STANDALONE_IMG_RE.match(cur.strip())
                or (i + 1 < total and "|" in cur and _parse_gfm_delimiter_row(lines[i + 1]) is not None)
            ):
                break
            hard_break = cur.endswith("  ") or cur.endswith("\\")
            cleaned = cur[:-1].rstrip() if cur.endswith("\\") else cur.strip()
            para_parts.append(cleaned + ("\r" if hard_break else " "))
            i += 1
        para_text = "".join(para_parts).strip()
        if para_text:
            inline_ops = _parse_md_inline(
                para_text,
                ctx,
                allow_images=True,
                image_resolver=image_resolver,
                sanitizer_helper=sanitizer_helper,
            )
            ops.extend(inline_ops)
            ops.append({"insert": "\n"})

    return ops or [{"insert": "\n"}]


# ---------------------------------------------------------------------------
# HTML parser
# ---------------------------------------------------------------------------

class _TheoryHtmlParser(HTMLParser):
    _SKIP_TAGS = {"script", "style", "iframe", "noscript", "svg", "head", "title"}
    _VOID_SKIP_TAGS = {"meta", "link", "base"}
    _BLOCK_TAGS = {"p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "li", "pre", "hr", "table"}

    def __init__(self, ctx: _ImportContext, sanitizer_helper: TheoryService) -> None:
        super().__init__(convert_charrefs=True)
        self.ctx = ctx
        self.sanitizer_helper = sanitizer_helper
        self.ops: List[Dict[str, Any]] = []
        self._skip_depth = 0
        self._inline_stack: List[Tuple[str, Dict[str, Any]]] = []
        self._list_stack: List[str] = []
        self._in_pre = False
        self._pre_lang = ""
        self._pre_buf: List[str] = []
        self._current_block: Optional[Dict[str, Any]] = None
        self._table_stack: List[Dict[str, Any]] = []
        self._in_table_cell: Optional[Dict[str, Any]] = None

    def _current_inline_attrs(self) -> Dict[str, Any]:
        merged: Dict[str, Any] = {}
        for _, a in self._inline_stack:
            merged.update(a)
        return merged

    def _parse_style_attrs(self, style_str: str) -> Dict[str, Any]:
        out: Dict[str, Any] = {}
        if not style_str:
            return out
        for decl in style_str.split(";"):
            if ":" not in decl:
                continue
            prop, val = decl.split(":", 1)
            prop = prop.strip().lower()
            val = val.strip()
            if prop == "font-weight" and re.match(r"^(bold|bolder|[6-9]00)$", val, re.I):
                out["bold"] = True
            elif prop == "font-style" and re.match(r"^(italic|oblique)$", val, re.I):
                out["italic"] = True
            elif prop in {"text-decoration", "text-decoration-line"}:
                if "underline" in val.lower():
                    out["underline"] = True
                if "line-through" in val.lower():
                    out["strike"] = True
            elif prop == "color":
                c = self.sanitizer_helper._sanitize_color_value(val)
                if c:
                    out["color"] = c
            elif prop in {"background", "background-color"}:
                c = self.sanitizer_helper._sanitize_color_value(val)
                if c:
                    out["background"] = c
        return out

    def _extract_align(self, attrs_dict: Dict[str, str]) -> Optional[str]:
        style_str = attrs_dict.get("style", "")
        m = re.search(r"text-align\s*:\s*(left|center|right|justify)", style_str, re.I)
        if m:
            return m.group(1).lower()
        align_attr = str(attrs_dict.get("align") or "").strip().lower()
        if align_attr in {"left", "center", "right", "justify"}:
            return align_attr
        return None

    def _flush_block(self) -> None:
        blk = self._current_block
        self._current_block = None
        if not blk:
            return
        b_ops = blk["ops"]
        b_attrs = blk["attrs"]
        if not b_ops and not b_attrs.get("header") and not b_attrs.get("list"):
            return
        if b_attrs.get("header") == 1 and not self.ctx.h1_title:
            plain = "".join(op["insert"] for op in b_ops if isinstance(op.get("insert"), str)).strip()
            if plain:
                self.ctx.h1_title = plain
                if self.ctx.extract_title and not self.ctx.frontmatter_title and not self.ctx.h1_consumed:
                    self.ctx.h1_consumed = True
                    return
        self.ops.extend(b_ops)
        if b_attrs:
            self.ops.append({"insert": "\n", "attributes": b_attrs})
        else:
            self.ops.append({"insert": "\n"})

    def _append_inline_data(self, text: str) -> None:
        if not text:
            return
        if self._in_pre:
            self._pre_buf.append(text)
            return
        if self._in_table_cell is not None:
            _append_text_op(self._in_table_cell["ops"], text.replace("\n", " "), self._current_inline_attrs())
            return
        if self._current_block is None:
            if not text.strip():
                return
            self._current_block = {"ops": [], "attrs": {}}
        _append_text_op(self._current_block["ops"], text.replace("\n", " "), self._current_inline_attrs())

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Optional[str]]]) -> None:
        tag = tag.lower()
        attrs_dict = {k.lower(): (v or "") for k, v in attrs}
        if tag in self._VOID_SKIP_TAGS:
            return
        if tag in self._SKIP_TAGS:
            self._skip_depth += 1
            return
        if self._skip_depth > 0:
            return

        if tag == "pre":
            if not self._table_stack:
                self._flush_block()
            self._in_pre = True
            self._pre_buf = []
            self._pre_lang = ""
            return

        if tag == "code" and self._in_pre:
            cls = attrs_dict.get("class", "")
            m = re.search(r"(?:language|lang)-([a-zA-Z0-9_+#.-]+)", cls)
            if m:
                self._pre_lang = m.group(1).lower()
            return

        if tag == "hr":
            if not self._table_stack:
                self._flush_block()
                self.ops.append({"insert": {"divider": True}})
                self.ops.append({"insert": "\n"})
            return

        if tag == "br":
            if self._in_pre:
                self._pre_buf.append("\n")
            elif self._in_table_cell is not None:
                _append_text_op(self._in_table_cell["ops"], "\r", self._current_inline_attrs())
            elif self._current_block is not None:
                _append_text_op(self._current_block["ops"], "\r", self._current_inline_attrs())
            return

        if tag == "img":
            alt = attrs_dict.get("alt", "").strip()
            src = attrs_dict.get("src", "").strip()
            _, fallback = _resolve_md_image_token(src, alt, self.ctx, None)
            self._append_inline_data(fallback or f"[Изображение: {alt or 'image'}]")
            return

        if tag == "table":
            if not self._table_stack:
                self._flush_block()
            self._table_stack.append({"rows": [], "current_row": None, "in_thead": False})
            return

        if self._table_stack:
            tbl = self._table_stack[-1]
            if tag == "thead":
                tbl["in_thead"] = True
                return
            if tag == "tr":
                tbl["current_row"] = {"cells": [], "is_header": tbl["in_thead"]}
                return
            if tag in {"th", "td"} and tbl["current_row"] is not None:
                if len(self._table_stack) == 1:
                    colspan = self._parse_span(attrs_dict.get("colspan", "1"))
                    rowspan = self._parse_span(attrs_dict.get("rowspan", "1"))
                    align = self._extract_align(attrs_dict)
                    self._in_table_cell = {
                        "ops": [],
                        "is_header": tag == "th" or tbl["current_row"]["is_header"],
                        "colspan": colspan,
                        "rowspan": rowspan,
                        "align": align if align in TheoryService.ALLOWED_TABLE_ALIGNS else None,
                    }
                    tbl["current_row"]["cells"].append(self._in_table_cell)
                return

        if tag in {"ul", "ol"}:
            if not self._table_stack:
                self._flush_block()
            self._list_stack.append("ordered" if tag == "ol" else "bullet")
            return

        if tag in {"h1", "h2", "h3", "h4", "h5", "h6"} and not self._table_stack:
            self._flush_block()
            b_attrs: Dict[str, Any] = {"header": int(tag[1])}
            align = self._extract_align(attrs_dict)
            if align:
                b_attrs["align"] = align
            self._current_block = {"ops": [], "attrs": b_attrs}
            return

        if tag == "blockquote" and not self._table_stack:
            self._flush_block()
            self._current_block = {"ops": [], "attrs": {"blockquote": True}}
            return

        if tag == "li" and not self._table_stack:
            self._flush_block()
            b_attrs = {"list": self._list_stack[-1] if self._list_stack else "bullet"}
            if len(self._list_stack) > 1:
                b_attrs["indent"] = min(4, len(self._list_stack) - 1)
            self._current_block = {"ops": [], "attrs": b_attrs}
            return

        if tag == "input" and attrs_dict.get("type", "").lower() == "checkbox" and self._current_block:
            if self._current_block["attrs"].get("list") in {"bullet", "checked", "unchecked"}:
                self._current_block["attrs"]["list"] = "checked" if "checked" in attrs_dict else "unchecked"
            return

        if tag in {"p", "div"} and not self._table_stack:
            if self._current_block is None:
                b_attrs = {}
                align = self._extract_align(attrs_dict)
                if align:
                    b_attrs["align"] = align
                self._current_block = {"ops": [], "attrs": b_attrs}
            elif self._in_table_cell is not None and self._in_table_cell["ops"]:
                _append_text_op(self._in_table_cell["ops"], "\r", {})
            return

        # Inline tags
        tag_attrs: Dict[str, Any] = self._parse_style_attrs(attrs_dict.get("style", ""))
        if tag in {"b", "strong"}:
            tag_attrs["bold"] = True
        elif tag in {"i", "em"}:
            tag_attrs["italic"] = True
        elif tag in {"u", "ins"}:
            tag_attrs["underline"] = True
        elif tag in {"s", "del", "strike"}:
            tag_attrs["strike"] = True
        elif tag == "code":
            tag_attrs["code"] = True
        elif tag == "mark":
            tag_attrs.setdefault("background", "var(--color-warning-light)")
        elif tag == "a":
            safe_url = self.sanitizer_helper._sanitize_link_url(attrs_dict.get("href", ""))
            if safe_url:
                tag_attrs["link"] = safe_url
        if tag in {"b", "strong", "i", "em", "u", "ins", "s", "del", "strike", "code", "mark", "a", "span", "font"}:
            self._inline_stack.append((tag, tag_attrs))

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        if tag in self._SKIP_TAGS:
            if self._skip_depth > 0:
                self._skip_depth -= 1
            return
        if self._skip_depth > 0:
            return

        if tag == "pre" and self._in_pre:
            code_text = "".join(self._pre_buf).rstrip("\n")
            self._in_pre = False
            self._pre_buf = []
            if not self._table_stack:
                self.ops.append({"insert": {"code_block": {"language": self._pre_lang, "code": code_text}}})
                self.ops.append({"insert": "\n"})
            elif self._in_table_cell is not None:
                _append_text_op(self._in_table_cell["ops"], code_text.replace("\n", "\r"), {"code": True})
            self._pre_lang = ""
            return

        if self._table_stack:
            tbl = self._table_stack[-1]
            if tag == "thead":
                tbl["in_thead"] = False
                return
            if tag in {"th", "td"} and len(self._table_stack) == 1:
                self._in_table_cell = None
                return
            if tag == "tr" and tbl["current_row"] is not None:
                if len(self._table_stack) == 1 and tbl["current_row"]["cells"]:
                    tbl["rows"].append(tbl["current_row"])
                tbl["current_row"] = None
                return
            if tag == "table":
                finished = self._table_stack.pop()
                if not self._table_stack:
                    self._emit_html_table(finished["rows"])
                else:
                    self.ctx.add_warning("nested_table_flattened", "the.import_warn_nested_table")
                return

        if tag in {"ul", "ol"}:
            if self._list_stack:
                self._list_stack.pop()
            if not self._table_stack:
                self._flush_block()
            return

        if tag in {"h1", "h2", "h3", "h4", "h5", "h6", "blockquote", "li", "p", "div"} and not self._table_stack:
            self._flush_block()
            return

        if tag in {"b", "strong", "i", "em", "u", "ins", "s", "del", "strike", "code", "mark", "a", "span", "font"}:
            for idx in range(len(self._inline_stack) - 1, -1, -1):
                if self._inline_stack[idx][0] == tag:
                    del self._inline_stack[idx]
                    break

    def handle_data(self, data: str) -> None:
        if self._skip_depth > 0:
            return
        self._append_inline_data(data)

    @staticmethod
    def _parse_span(raw: str) -> int:
        try:
            val = int(str(raw or "1").strip())
            return max(1, min(val, TheoryService.MAX_TABLE_COLS))
        except ValueError:
            return 1

    def _emit_html_table(self, raw_rows: List[Dict[str, Any]]) -> None:
        if not raw_rows:
            return
        # Expand colspan / rowspan into a rectangular matrix
        grid: List[List[Optional[List[Dict[str, Any]]]]] = []
        aligns: List[str] = []
        header_flags: List[bool] = []
        max_cols = 0

        for r_idx, row in enumerate(raw_rows[: TheoryService.MAX_TABLE_ROWS]):
            while len(grid) <= r_idx:
                grid.append([])
            row_cells = row["cells"]
            header_flags.append(bool(row["is_header"]) or all(c["is_header"] for c in row_cells))
            c_idx = 0
            for cell in row_cells:
                while c_idx < len(grid[r_idx]) and grid[r_idx][c_idx] is not None:
                    c_idx += 1
                colspan = cell["colspan"]
                rowspan = min(cell["rowspan"], TheoryService.MAX_TABLE_ROWS - r_idx)
                segs = _ops_to_inline_segments(cell["ops"])
                for rr in range(rowspan):
                    while len(grid) <= r_idx + rr:
                        grid.append([])
                    while len(grid[r_idx + rr]) < c_idx + colspan:
                        grid[r_idx + rr].append(None)
                    for cc in range(colspan):
                        if grid[r_idx + rr][c_idx + cc] is None:
                            grid[r_idx + rr][c_idx + cc] = segs if (rr == 0 and cc == 0) else []
                if cell.get("align"):
                    while len(aligns) <= c_idx:
                        aligns.append("left")
                    aligns[c_idx] = cell["align"]
                c_idx += colspan
                max_cols = max(max_cols, c_idx)

        col_count = min(max_cols, TheoryService.MAX_TABLE_COLS)
        if col_count <= 0:
            return
        norm_align = (aligns + ["left"] * col_count)[:col_count]
        matrix: List[List[List[Dict[str, Any]]]] = []
        for g_row in grid[: TheoryService.MAX_TABLE_ROWS]:
            matrix.append([(g_row[c] if c < len(g_row) and g_row[c] is not None else []) for c in range(col_count)])

        has_header = bool(header_flags and header_flags[0])
        if has_header:
            headers = matrix[0]
            body = matrix[1:]
        else:
            headers = []
            body = matrix
        self.ops.append(
            {
                "insert": {
                    "table": {
                        "has_header": has_header,
                        "align": norm_align,
                        "headers": headers,
                        "rows": body,
                    }
                }
            }
        )
        self.ops.append({"insert": "\n"})

    def finalize(self) -> List[Dict[str, Any]]:
        if self._in_pre:
            code_text = "".join(self._pre_buf).rstrip("\n")
            self.ops.append({"insert": {"code_block": {"language": self._pre_lang, "code": code_text}}})
            self.ops.append({"insert": "\n"})
        self._flush_block()
        return self.ops or [{"insert": "\n"}]


# ---------------------------------------------------------------------------
# DOCX parser (word/document.xml + rels + styles + numbering + word/media/*)
# ---------------------------------------------------------------------------

_W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
_R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
_A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main"
_W = f"{{{_W_NS}}}"
_R = f"{{{_R_NS}}}"
_A = f"{{{_A_NS}}}"
_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
_DOCX_HIGHLIGHT_MAP = {
    "yellow": "#fef08a",
    "green": "#bbf7d0",
    "cyan": "#a5f3fc",
    "magenta": "#f5d0fe",
    "blue": "#bfdbfe",
    "red": "#fecaca",
    "lightgray": "#e5e7eb",
    "lightGray": "#e5e7eb",
}


class TheoryFileImportService:
    """Stateless parser converting uploaded theory files to sanitized TheoryDelta v2."""

    ALLOWED_EXTENSIONS = {".md", ".markdown", ".docx", ".html", ".htm", ".txt", ".zip"}
    ALLOWED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp"}
    MAX_UPLOAD_BYTES = 20 * 1024 * 1024
    MAX_IMAGE_BYTES = 8 * 1024 * 1024
    MAX_IMAGES = 60
    MAX_ZIP_ENTRIES = 300
    MAX_ZIP_UNCOMPRESSED = 60 * 1024 * 1024

    def __init__(self, theory_service: TheoryService) -> None:
        self.theory_service = theory_service
        self.package_io = PackageIO()

    def parse_upload(
        self,
        filename: str,
        data: bytes,
        *,
        extract_title: bool = True,
        store_image: Optional[StoreImageCallback] = None,
    ) -> Dict[str, Any]:
        clean_name = Path(str(filename or "").strip()).name
        if not clean_name:
            raise TheoryImportError("file_name_required", "the.import_err_no_file")
        if not data:
            raise TheoryImportError("file_empty", "the.import_err_empty_file")
        if len(data) > self.MAX_UPLOAD_BYTES:
            raise TheoryImportError(
                "file_too_large",
                "the.import_err_too_large",
                message_params={"limit_mb": round(self.MAX_UPLOAD_BYTES / (1024 * 1024))},
            )

        ext = Path(clean_name).suffix.lower()
        if ext not in self.ALLOWED_EXTENSIONS:
            raise TheoryImportError(
                "unsupported_file_format",
                "the.import_err_unsupported_format",
                message_params={"ext": ext or "—"},
            )

        ctx = _ImportContext(extract_title=extract_title)
        source_format = ext.lstrip(".")
        if source_format == "markdown":
            source_format = "md"
        elif source_format == "htm":
            source_format = "html"

        if source_format == "md":
            raw_text = _decode_text_bytes(data)
            ops = _parse_markdown_to_ops(raw_text, ctx, sanitizer_helper=self.theory_service)
        elif source_format == "txt":
            raw_text = _decode_text_bytes(data)
            ops = self._parse_txt_to_ops(raw_text)
        elif source_format == "html":
            raw_text = _decode_text_bytes(data)
            parser = _TheoryHtmlParser(ctx, self.theory_service)
            parser.feed(raw_text)
            parser.close()
            ops = parser.finalize()
        elif source_format == "zip":
            ops = self._parse_zip_to_ops(data, ctx)
        elif source_format == "docx":
            ops = self._parse_docx_to_ops(data, ctx)
        else:
            raise TheoryImportError("unsupported_file_format", "the.import_err_unsupported_format", message_params={"ext": ext})

        # Commit embedded images (if store_image callback provided) or convert placeholders for preview
        token_to_ref: Dict[str, str] = {}
        token_to_label: Dict[str, str] = {
            img.placeholder_token: f"[Изображение: {img.filename}]" for img in ctx.embedded_images
        }
        uploaded_refs: List[str] = []
        if store_image is not None:
            for img in ctx.embedded_images:
                try:
                    saved_ref = store_image(img.filename, img.data, img.content_type)
                except (TheoryValidationError, ImageNormalizationError):
                    ctx.images_skipped += 1
                    ctx.add_warning(
                        "image_invalid",
                        "the.import_warn_image_invalid",
                        name=img.filename,
                    )
                    continue
                if saved_ref:
                    token_to_ref[img.placeholder_token] = saved_ref
                    uploaded_refs.append(saved_ref)
                else:
                    ctx.images_skipped += 1

        final_ops = self._replace_image_tokens(ops, token_to_ref, token_to_label)
        sanitized_delta = self.theory_service._sanitize_delta({"ops": final_ops})
        summary = self.theory_service.summarize_delta_payload(sanitized_delta)

        if ctx.frontmatter_title:
            suggested_title = ctx.frontmatter_title
            title_source = "frontmatter"
        elif ctx.h1_title:
            suggested_title = ctx.h1_title
            title_source = "h1"
        else:
            suggested_title = Path(clean_name).stem.replace("_", " ").replace("-", " ").strip()
            title_source = "filename"

        words = self._count_delta_words(sanitized_delta)
        return {
            "source_format": source_format,
            "filename": clean_name,
            "suggested_title": suggested_title[:200],
            "has_frontmatter_title": bool(ctx.frontmatter_title),
            "has_h1_title": bool(ctx.h1_title),
            "title_source": title_source,
            "delta": sanitized_delta,
            "images": uploaded_refs,
            "stats": {
                "words": words,
                "text_chars": summary["text_chars"],
                "tables": summary["table_count"],
                "code_blocks": summary["code_block_count"],
                "callouts": summary["callout_count"],
                "dividers": summary["divider_count"],
                "images_found": len(ctx.embedded_images),
                "images_uploaded": len(uploaded_refs),
                "images_skipped": ctx.images_skipped,
                "warnings_count": len(ctx.warnings),
            },
            "embedded_images": [
                {
                    "filename": img.filename,
                    "content_type": img.content_type,
                    "size": len(img.data),
                }
                for img in ctx.embedded_images
            ],
            "warnings": ctx.warnings,
        }

    def _validate_zip_in_memory(self, zf: zipfile.ZipFile, *, error_code: str, msg_key: str) -> None:
        infos = zf.infolist()
        if len(infos) > self.MAX_ZIP_ENTRIES:
            raise TheoryImportError(
                "zip_too_many_entries",
                "the.import_err_zip_security",
                message_params={"reason": f"entries>{self.MAX_ZIP_ENTRIES}"},
            )
        total_size = 0
        for info in infos:
            # Reject symlinks
            if (info.external_attr >> 16) & 0o170000 == 0o120000:
                raise TheoryImportError(
                    error_code,
                    msg_key,
                    message_params={"reason": "symlink"},
                )
            normalized = self.package_io.normalize_member_name(info.filename)
            if not normalized or normalized.endswith("/"):
                continue
            try:
                self.package_io.validate_member_path(normalized)
            except ValueError as exc:
                raise TheoryImportError(
                    error_code,
                    msg_key,
                    message_params={"reason": str(exc)},
                )
            total_size += info.file_size
            if info.file_size > 0:
                ratio = info.file_size / (info.compress_size if info.compress_size > 0 else 1)
                if ratio > self.package_io.MAX_UNCOMPRESSED_RATIO and info.file_size > 10 * 1024 * 1024:
                    raise TheoryImportError(
                        error_code,
                        msg_key,
                        message_params={"reason": "compression_ratio"},
                    )
        if total_size > self.MAX_ZIP_UNCOMPRESSED:
            raise TheoryImportError(
                "zip_too_large_unpacked",
                "the.import_err_zip_security",
                message_params={"reason": "unpacked_size"},
            )

    def _parse_txt_to_ops(self, raw_text: str) -> List[Dict[str, Any]]:
        normalized = raw_text.replace("\r\n", "\n").replace("\r", "\n")
        ops: List[Dict[str, Any]] = []
        blocks = re.split(r"\n{2,}", normalized)
        for blk in blocks:
            lines = [ln.rstrip() for ln in blk.split("\n") if ln.strip()]
            if not lines:
                continue
            for idx, ln in enumerate(lines):
                _append_text_op(ops, ln)
                if idx < len(lines) - 1:
                    _append_text_op(ops, "\r")
            ops.append({"insert": "\n"})
        return ops or [{"insert": "\n"}]

    def _parse_zip_to_ops(self, data: bytes, ctx: _ImportContext) -> List[Dict[str, Any]]:
        try:
            zf = zipfile.ZipFile(io.BytesIO(data), "r")
        except zipfile.BadZipFile:
            raise TheoryImportError("zip_invalid", "the.import_err_invalid_archive")

        with zf:
            self._validate_zip_in_memory(zf, error_code="zip_invalid", msg_key="the.import_err_zip_security")
            md_members: List[str] = []
            files_by_norm: Dict[str, str] = {}
            files_by_lower: Dict[str, str] = {}

            for info in zf.infolist():
                if info.is_dir():
                    continue
                norm = posixpath.normpath(self.package_io.normalize_member_name(info.filename)).lstrip("./")
                if norm.startswith("__MACOSX/") or Path(norm).name.startswith("._"):
                    continue
                files_by_norm[norm] = info.filename
                files_by_lower[norm.lower()] = info.filename
                if Path(norm).suffix.lower() in {".md", ".markdown"}:
                    md_members.append(norm)

            if not md_members:
                raise TheoryImportError("zip_missing_markdown", "the.import_err_zip_no_md")

            def _md_rank(path: str) -> Tuple[int, int, str]:
                base = Path(path).name.lower()
                is_preferred = 0 if base in {"index.md", "readme.md"} else 1
                depth = path.count("/")
                return (depth, is_preferred, path)

            md_members.sort(key=_md_rank)
            chosen_md = md_members[0]
            if len(md_members) > 1:
                ctx.add_warning(
                    "zip_multiple_md",
                    "the.import_warn_zip_multiple_md",
                    chosen=chosen_md,
                    count=len(md_members),
                )

            md_dir = posixpath.dirname(chosen_md)
            md_bytes = zf.read(files_by_norm[chosen_md])
            md_text = _decode_text_bytes(md_bytes)
            resolved_cache: Dict[str, Optional[str]] = {}

            def _resolve_zip_image(raw_ref: str, _alt: str) -> Optional[str]:
                decoded = unquote(raw_ref.split("#", 1)[0].split("?", 1)[0]).replace("\\", "/").strip()
                if not decoded:
                    return None
                if decoded in resolved_cache:
                    return resolved_cache[decoded]
                candidate = posixpath.normpath(posixpath.join(md_dir, decoded)) if md_dir else posixpath.normpath(decoded)
                if candidate.startswith("..") or candidate.startswith("/"):
                    resolved_cache[decoded] = None
                    return None
                member_key = files_by_norm.get(candidate) or files_by_lower.get(candidate.lower())
                if not member_key:
                    # Fallback: match by basename if unique inside archive
                    target_base = Path(candidate).name.lower()
                    matches = [m for k, m in files_by_lower.items() if Path(k).name.lower() == target_base]
                    member_key = matches[0] if len(matches) == 1 else None
                if not member_key:
                    resolved_cache[decoded] = None
                    return None
                safe_name = _safe_image_filename(member_key, len(ctx.embedded_images), self.ALLOWED_IMAGE_EXTENSIONS)
                if not safe_name:
                    resolved_cache[decoded] = None
                    return None
                img_bytes = zf.read(member_key)
                token = ctx.register_embedded_image(
                    safe_name,
                    _guess_image_mime(safe_name),
                    img_bytes,
                    max_images=self.MAX_IMAGES,
                    max_image_bytes=self.MAX_IMAGE_BYTES,
                )
                resolved_cache[decoded] = token
                return token

            return _parse_markdown_to_ops(
                md_text,
                ctx,
                sanitizer_helper=self.theory_service,
                image_resolver=_resolve_zip_image,
            )

    def _parse_docx_to_ops(self, data: bytes, ctx: _ImportContext) -> List[Dict[str, Any]]:
        try:
            zf = zipfile.ZipFile(io.BytesIO(data), "r")
        except zipfile.BadZipFile:
            raise TheoryImportError("docx_invalid", "the.import_err_invalid_docx")

        with zf:
            self._validate_zip_in_memory(zf, error_code="docx_invalid", msg_key="the.import_err_invalid_docx")
            try:
                doc_xml = zf.read("word/document.xml")
            except KeyError:
                raise TheoryImportError("docx_invalid", "the.import_err_invalid_docx")
            try:
                root = ET.fromstring(doc_xml)
            except ET.ParseError:
                raise TheoryImportError("docx_invalid", "the.import_err_invalid_docx")

            # Load relationships (hyperlinks + images)
            rels: Dict[str, Tuple[str, str]] = {}
            if "word/_rels/document.xml.rels" in zf.namelist():
                try:
                    rels_root = ET.fromstring(zf.read("word/_rels/document.xml.rels"))
                    for rel in rels_root.findall(f"{{{_REL_NS}}}Relationship"):
                        rid = rel.get("Id", "")
                        target = rel.get("Target", "")
                        rtype = rel.get("Type", "")
                        if rid and target:
                            rels[rid] = (rtype, target)
                except ET.ParseError:
                    pass

            # Load styles mapping (styleId -> name)
            style_names: Dict[str, str] = {}
            if "word/styles.xml" in zf.namelist():
                try:
                    styles_root = ET.fromstring(zf.read("word/styles.xml"))
                    for style_el in styles_root.findall(f"{_W}style"):
                        sid = style_el.get(f"{_W}styleId", "")
                        name_el = style_el.find(f"{_W}name")
                        sname = name_el.get(f"{_W}val", "") if name_el is not None else ""
                        if sid and sname:
                            style_names[sid] = sname
                except ET.ParseError:
                    pass

            # Load numbering formats (numId -> is_ordered)
            num_to_abstract: Dict[str, str] = {}
            abstract_is_ordered: Dict[str, bool] = {}
            if "word/numbering.xml" in zf.namelist():
                try:
                    num_root = ET.fromstring(zf.read("word/numbering.xml"))
                    for anum in num_root.findall(f"{_W}abstractNum"):
                        aid = anum.get(f"{_W}abstractNumId", "")
                        lvl0 = None
                        for lvl in anum.findall(f"{_W}lvl"):
                            if lvl.get(f"{_W}ilvl") == "0":
                                lvl0 = lvl
                                break
                        if lvl0 is not None:
                            fmt_el = lvl0.find(f"{_W}numFmt")
                            fmt = (fmt_el.get(f"{_W}val") if fmt_el is not None else "") or ""
                            abstract_is_ordered[aid] = fmt not in {"bullet", "none", ""}
                    for num in num_root.findall(f"{_W}num"):
                        nid = num.get(f"{_W}numId", "")
                        aref = num.find(f"{_W}abstractNumId")
                        if nid and aref is not None:
                            num_to_abstract[nid] = aref.get(f"{_W}val", "")
                except ET.ParseError:
                    pass

            body = root.find(f"{_W}body")
            if body is None:
                return [{"insert": "\n"}]

            img_token_cache: Dict[str, Optional[str]] = {}
            namelist_lower = {name.lower(): name for name in zf.namelist()}

            def _resolve_docx_image(rid: str) -> Optional[str]:
                if rid in img_token_cache:
                    return img_token_cache[rid]
                rel = rels.get(rid)
                if not rel:
                    img_token_cache[rid] = None
                    return None
                _rtype, target = rel
                if target.lower().startswith(("http://", "https://")):
                    ctx.images_skipped += 1
                    ctx.add_warning("external_image_skipped", "the.import_warn_external_image", ref=target[:120])
                    img_token_cache[rid] = None
                    return None
                norm_target = posixpath.normpath(posixpath.join("word", target.replace("\\", "/"))).lstrip("./")
                member = norm_target if norm_target in zf.namelist() else namelist_lower.get(norm_target.lower())
                if not member:
                    img_token_cache[rid] = None
                    return None
                safe_name = _safe_image_filename(member, len(ctx.embedded_images), self.ALLOWED_IMAGE_EXTENSIONS)
                if not safe_name:
                    img_token_cache[rid] = None
                    return None
                token = ctx.register_embedded_image(
                    safe_name,
                    _guess_image_mime(safe_name),
                    zf.read(member),
                    max_images=self.MAX_IMAGES,
                    max_image_bytes=self.MAX_IMAGE_BYTES,
                )
                img_token_cache[rid] = token
                return token

            def _extract_run_attrs(r_el: ET.Element, extra: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
                attrs: Dict[str, Any] = dict(extra) if extra else {}
                rpr = r_el.find(f"{_W}rPr")
                if rpr is None:
                    return attrs

                def _flag_on(tag: str) -> bool:
                    el = rpr.find(f"{_W}{tag}")
                    if el is None:
                        return False
                    val = str(el.get(f"{_W}val", "")).lower()
                    return val not in {"0", "false", "none", "off"}

                if _flag_on("b"):
                    attrs["bold"] = True
                if _flag_on("i"):
                    attrs["italic"] = True
                if _flag_on("u"):
                    attrs["underline"] = True
                if _flag_on("strike") or _flag_on("dstrike"):
                    attrs["strike"] = True
                color_el = rpr.find(f"{_W}color")
                if color_el is not None:
                    cval = str(color_el.get(f"{_W}val") or "").strip()
                    if re.match(r"^[0-9a-fA-F]{6}$", cval) and cval.lower() not in {"000000", "auto"}:
                        attrs["color"] = f"#{cval}"
                hl_el = rpr.find(f"{_W}highlight")
                if hl_el is not None:
                    hl_val = str(hl_el.get(f"{_W}val") or "").strip()
                    if hl_val in _DOCX_HIGHLIGHT_MAP:
                        attrs["background"] = _DOCX_HIGHLIGHT_MAP[hl_val]
                return attrs

            def _parse_paragraph(p_el: ET.Element, *, allow_images: bool = True) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
                line_attrs: Dict[str, Any] = {}
                ppr = p_el.find(f"{_W}pPr")
                if ppr is not None:
                    pstyle = ppr.find(f"{_W}pStyle")
                    if pstyle is not None:
                        sid = str(pstyle.get(f"{_W}val") or "")
                        sname = f"{sid} {style_names.get(sid, '')}".lower()
                        hm = re.search(r"(?:heading|заголовок)\s*([1-6])", sname, re.I)
                        if hm:
                            line_attrs["header"] = int(hm.group(1))
                        elif "title" in sname and "subtitle" not in sname:
                            line_attrs["header"] = 1
                        elif "quote" in sname or "цитат" in sname:
                            line_attrs["blockquote"] = True

                    num_pr = ppr.find(f"{_W}numPr")
                    if num_pr is not None:
                        nid_el = num_pr.find(f"{_W}numId")
                        ilvl_el = num_pr.find(f"{_W}ilvl")
                        nid = str(nid_el.get(f"{_W}val") if nid_el is not None else "")
                        if nid and nid != "0":
                            aid = num_to_abstract.get(nid, "")
                            line_attrs["list"] = "ordered" if abstract_is_ordered.get(aid, False) else "bullet"
                            ilvl = int(ilvl_el.get(f"{_W}val") or 0) if ilvl_el is not None else 0
                            if ilvl > 0:
                                line_attrs["indent"] = min(4, ilvl)

                    jc_el = ppr.find(f"{_W}jc")
                    if jc_el is not None:
                        jc = str(jc_el.get(f"{_W}val") or "").lower()
                        jc_map = {"left": "left", "center": "center", "right": "right", "both": "justify", "justify": "justify"}
                        if jc in jc_map and jc_map[jc] != "left":
                            line_attrs["align"] = jc_map[jc]

                p_ops: List[Dict[str, Any]] = []

                def _walk_run(r_el: ET.Element, extra: Optional[Dict[str, Any]] = None) -> None:
                    r_attrs = _extract_run_attrs(r_el, extra)
                    for child in r_el:
                        if child.tag == f"{_W}t":
                            if child.text:
                                _append_text_op(p_ops, child.text, r_attrs)
                        elif child.tag == f"{_W}tab":
                            _append_text_op(p_ops, " ", r_attrs)
                        elif child.tag == f"{_W}br":
                            _append_text_op(p_ops, "\r", r_attrs)
                        elif child.tag in {f"{_W}drawing", f"{_W}pict"}:
                            for blip in child.iter(f"{_A}blip"):
                                rid = blip.get(f"{_R}embed") or blip.get(f"{_R}link") or ""
                                if not rid:
                                    continue
                                if allow_images:
                                    token = _resolve_docx_image(rid)
                                    if token:
                                        p_ops.append({"insert": {"image": token}})
                                else:
                                    p_ops.append({"insert": "[Изображение]"})

                for child in p_el:
                    if child.tag == f"{_W}r":
                        _walk_run(child)
                    elif child.tag == f"{_W}hyperlink":
                        rid = child.get(f"{_R}id", "")
                        link_url = None
                        if rid and rid in rels:
                            link_url = self.theory_service._sanitize_link_url(rels[rid][1])
                        extra = {"link": link_url} if link_url else None
                        for hr in child.findall(f"{_W}r"):
                            _walk_run(hr, extra=extra)
                return p_ops, line_attrs

            def _parse_table(tbl_el: ET.Element) -> Optional[Dict[str, Any]]:
                trs = tbl_el.findall(f"{_W}tr")
                if not trs:
                    return None
                grid: List[List[List[Dict[str, Any]]]] = []
                first_row_is_header = False
                max_cols = 0

                for r_idx, tr in enumerate(trs[: TheoryService.MAX_TABLE_ROWS]):
                    tr_pr = tr.find(f"{_W}trPr")
                    if r_idx == 0 and tr_pr is not None and tr_pr.find(f"{_W}tblHeader") is not None:
                        first_row_is_header = True
                    row_cells: List[List[Dict[str, Any]]] = []
                    for tc in tr.findall(f"{_W}tc"):
                        tc_pr = tc.find(f"{_W}tcPr")
                        span = 1
                        is_vmerge_cont = False
                        if tc_pr is not None:
                            gs = tc_pr.find(f"{_W}gridSpan")
                            if gs is not None:
                                try:
                                    span = max(1, min(int(gs.get(f"{_W}val", "1")), TheoryService.MAX_TABLE_COLS))
                                except ValueError:
                                    span = 1
                            vm = tc_pr.find(f"{_W}vMerge")
                            if vm is not None:
                                vval = vm.get(f"{_W}val")
                                if vval != "restart":
                                    is_vmerge_cont = True

                        cell_ops: List[Dict[str, Any]] = []
                        if not is_vmerge_cont:
                            p_items = [ch for ch in tc if ch.tag == f"{_W}p"]
                            if any(ch.tag == f"{_W}tbl" for ch in tc):
                                ctx.add_warning("nested_table_flattened", "the.import_warn_nested_table")
                            for p_idx, p_node in enumerate(p_items):
                                sub_ops, _ = _parse_paragraph(p_node, allow_images=False)
                                if sub_ops:
                                    if cell_ops:
                                        _append_text_op(cell_ops, "\r", {})
                                    cell_ops.extend(sub_ops)
                        row_cells.append(_ops_to_inline_segments(cell_ops))
                        for _ in range(span - 1):
                            row_cells.append([])
                    max_cols = max(max_cols, len(row_cells))
                    grid.append(row_cells)

                col_count = min(max_cols, TheoryService.MAX_TABLE_COLS)
                if col_count <= 0:
                    return None
                padded = [(r + [[]] * col_count)[:col_count] for r in grid]
                has_header = first_row_is_header or len(padded) >= 2
                if has_header:
                    headers = padded[0]
                    body_rows = padded[1:]
                else:
                    headers = []
                    body_rows = padded
                return {
                    "has_header": has_header,
                    "align": ["left"] * col_count,
                    "headers": headers,
                    "rows": body_rows,
                }

            ops: List[Dict[str, Any]] = []
            for el in body:
                if el.tag == f"{_W}p":
                    p_ops, line_attrs = _parse_paragraph(el, allow_images=True)
                    if not p_ops:
                        continue
                    if line_attrs.get("header") == 1 and not ctx.h1_title:
                        plain = "".join(op["insert"] for op in p_ops if isinstance(op.get("insert"), str)).strip()
                        if plain:
                            ctx.h1_title = plain
                            if ctx.extract_title and not ctx.h1_consumed:
                                ctx.h1_consumed = True
                                continue
                    ops.extend(p_ops)
                    if line_attrs:
                        ops.append({"insert": "\n", "attributes": line_attrs})
                    else:
                        ops.append({"insert": "\n"})
                elif el.tag == f"{_W}tbl":
                    table_obj = _parse_table(el)
                    if table_obj is not None:
                        ops.append({"insert": {"table": table_obj}})
                        ops.append({"insert": "\n"})
            return ops or [{"insert": "\n"}]

    @staticmethod
    def _replace_image_tokens(
        ops: List[Dict[str, Any]],
        token_to_ref: Dict[str, str],
        token_to_label: Dict[str, str],
    ) -> List[Dict[str, Any]]:
        out: List[Dict[str, Any]] = []
        for op in ops:
            insert = op.get("insert")
            if isinstance(insert, dict) and isinstance(insert.get("image"), str):
                img_val = insert["image"]
                if img_val.startswith("__ACTRA_IMPORT_IMG_"):
                    if img_val in token_to_ref:
                        new_op = dict(op)
                        new_op["insert"] = {"image": token_to_ref[img_val]}
                        out.append(new_op)
                    else:
                        out.append({"insert": token_to_label.get(img_val, "[Изображение]")})
                    continue
            out.append(op)
        return out

    @staticmethod
    def _count_delta_words(delta: Dict[str, Any]) -> int:
        chunks: List[str] = []
        for op in delta.get("ops") or []:
            ins = op.get("insert")
            if isinstance(ins, str):
                chunks.append(ins)
            elif isinstance(ins, dict):
                if "table" in ins and isinstance(ins["table"], dict):
                    t = ins["table"]
                    for cell in t.get("headers") or []:
                        for seg in cell:
                            if isinstance(seg, dict) and isinstance(seg.get("text"), str):
                                chunks.append(seg["text"])
                    for row in t.get("rows") or []:
                        for cell in row:
                            for seg in cell:
                                if isinstance(seg, dict) and isinstance(seg.get("text"), str):
                                    chunks.append(seg["text"])
                elif "code_block" in ins and isinstance(ins["code_block"], dict):
                    chunks.append(str(ins["code_block"].get("code") or ""))
                elif "callout" in ins and isinstance(ins["callout"], dict):
                    c = ins["callout"]
                    if c.get("title"):
                        chunks.append(str(c["title"]))
                    for seg in c.get("body") or []:
                        if isinstance(seg, dict) and isinstance(seg.get("text"), str):
                            chunks.append(seg["text"])
        text = " ".join(chunks).replace("\r", " ").replace("\n", " ").strip()
        if not text:
            return 0
        return len(re.findall(r"\S+", text))
