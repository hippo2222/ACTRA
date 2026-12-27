"""Smart server-side image validation and normalization for ACTRA uploads.

Validates magic bytes via Pillow (preventing polyglot/arbitrary payloads and
decompression bombs), strips EXIF metadata, applies EXIF orientation, preserves
alpha transparency for dark/light theme compatibility, preserves animated GIFs,
and encodes static images into compact WebP (lossless for crisp schematics/plots
with limited palettes, lossy for photographic inputs).
"""

from __future__ import annotations

import hashlib
import io
import math
import warnings
from dataclasses import dataclass
from pathlib import Path
from typing import Any, BinaryIO, Dict, Optional, Tuple

from PIL import Image, ImageOps
from werkzeug.utils import secure_filename


ALLOWED_INPUT_FORMATS = frozenset({"PNG", "JPEG", "WEBP", "GIF"})
ALLOWED_IMAGE_EXTENSIONS = frozenset({".png", ".jpg", ".jpeg", ".gif", ".webp"})

MAX_RAW_IMAGE_BYTES = 10 * 1024 * 1024        # 10 MB raw upload cap
MAX_INPUT_PIXELS = 25_000_000                 # 25 MP decompression bomb cap
MAX_OUTPUT_SIDE = 2400                        # Keeps wide engineering schematics crisp
MAX_OUTPUT_PIXELS = 4_500_000                 # ~4.5 MP area cap (e.g. 2400x1875)
MAX_OUTPUT_BYTES = 2 * 1024 * 1024            # 2 MB post-encode cap

MAX_ANIMATED_GIF_BYTES = 5 * 1024 * 1024      # 5 MB cap for animated GIFs
MAX_ANIMATED_GIF_TOTAL_PIXELS = 80_000_000    # Sum of frame pixels cap
MAX_ANIMATED_GIF_FRAMES = 300

_LOSSLESS_FAST_ACCEPT_BYTES = 128 * 1024      # Keep lossless immediately if <= 128 KB
_LOSSLESS_GRAPHIC_RATIO = 1.25                # Allow up to 1.25x over lossy for <=256-color schematics
_LOSSLESS_RICH_MAX_PIXELS = 2_500_000         # Compare lossless on rich PNGs up to 2.5 MP
_LOSSLESS_RICH_RATIO = 1.10


class ImageNormalizationError(ValueError):
    """Structured validation/normalization error with i18n contract."""

    def __init__(
        self,
        error_code: str,
        message_key: str = "the.import_err_invalid_image",
        *,
        message_params: Optional[Dict[str, Any]] = None,
        http_status: int = 400,
    ) -> None:
        super().__init__(error_code)
        self.error_code = str(error_code or "invalid_image")
        self.message_key = str(message_key or "the.import_err_invalid_image")
        self.message_params = dict(message_params or {})
        self.http_status = int(http_status)

    def to_payload(self) -> Dict[str, Any]:
        return {
            "ok": False,
            "error": self.error_code,
            "message_key": self.message_key,
            "message_params": self.message_params,
        }


@dataclass(frozen=True)
class NormalizedImage:
    """Result of validating and normalizing an uploaded image."""

    data: bytes
    filename: str
    mime_type: str
    sha256: str
    width: int
    height: int
    format: str
    has_alpha: bool
    is_animated: bool
    original_size_bytes: int
    size_bytes: int
    was_resized: bool
    lossless: bool


def read_bounded_stream(
    stream: BinaryIO,
    max_bytes: int = MAX_RAW_IMAGE_BYTES,
    *,
    chunk_size: int = 65536,
) -> bytes:
    """Read bytes from a stream while enforcing a strict upper byte bound."""
    if stream is None:
        raise ImageNormalizationError("file_required", "the.import_err_no_file", http_status=400)
    try:
        if hasattr(stream, "seekable") and stream.seekable():
            stream.seek(0)
        elif hasattr(stream, "seek"):
            stream.seek(0)
    except Exception:
        pass

    chunks = []
    total = 0
    limit = int(max_bytes)
    while True:
        chunk = stream.read(min(chunk_size, limit - total + 1))
        if not chunk:
            break
        total += len(chunk)
        if total > limit:
            raise ImageNormalizationError(
                "image_too_large",
                "the.import_err_image_too_large",
                message_params={"limit_mb": max(1, round(limit / (1024 * 1024)))},
                http_status=413,
            )
        chunks.append(chunk)
    return b"".join(chunks)


def _safe_stem(filename: str) -> str:
    clean = secure_filename(str(filename or "").strip())
    stem = Path(clean).stem if clean else ""
    stem = stem.strip("._-")
    return stem[:120] if stem else "image"


def _normalize_color_and_alpha(img: Image.Image) -> Tuple[Image.Image, bool]:
    """Convert image to RGB or RGBA, preserving transparency when actually used."""
    mode = str(img.mode or "").upper()
    if mode == "P":
        if "transparency" in img.info:
            rgba = img.convert("RGBA")
            alpha_min, _ = rgba.getchannel("A").getextrema()
            if alpha_min < 255:
                return rgba, True
            return rgba.convert("RGB"), False
        return img.convert("RGB"), False

    if mode in {"RGBA", "LA", "PA"} or (mode == "RGB" and "transparency" in img.info):
        rgba = img.convert("RGBA")
        alpha_min, _ = rgba.getchannel("A").getextrema()
        if alpha_min < 255:
            return rgba, True
        return rgba.convert("RGB"), False

    if mode == "RGB":
        return img, False

    if mode.startswith("I;16") or mode == "I":
        # Down-convert 16/32-bit integer grayscale safely to 8-bit RGB
        converted = img.point(lambda p: max(0, min(255, int(p) >> 8))).convert("L") if mode.startswith("I;16") else img.convert("L")
        return converted.convert("RGB"), False

    return img.convert("RGB"), False


def _resize_if_needed(
    img: Image.Image,
    *,
    max_side: int,
    max_pixels: int,
) -> Tuple[Image.Image, bool]:
    width, height = img.size
    if width <= 0 or height <= 0:
        raise ImageNormalizationError("invalid_image", "the.import_err_invalid_image", http_status=400)

    scale = 1.0
    longest = max(width, height)
    if longest > max_side:
        scale = min(scale, max_side / float(longest))

    area = width * height
    if area > max_pixels:
        scale = min(scale, math.sqrt(max_pixels / float(area)))

    if scale >= 1.0:
        return img, False

    new_w = max(1, int(round(width * scale)))
    new_h = max(1, int(round(height * scale)))
    resampling = getattr(Image, "Resampling", Image)
    resized = img.resize((new_w, new_h), resampling.LANCZOS)
    return resized, True


def _encode_webp(
    img: Image.Image,
    *,
    lossless: bool,
    quality: int,
    has_alpha: bool,
) -> bytes:
    buf = io.BytesIO()
    save_kwargs: Dict[str, Any] = {
        "format": "WEBP",
        "method": 4,
        "lossless": lossless,
        "quality": quality,
    }
    if lossless and has_alpha:
        save_kwargs["exact"] = True
    img.save(buf, **save_kwargs)
    return buf.getvalue()


def _is_limited_palette_graphic(img: Image.Image, max_colors: int = 256) -> bool:
    """Fast C-level check: returns True if image has <= max_colors unique colors."""
    try:
        return img.getcolors(maxcolors=max_colors) is not None
    except Exception:
        return False


def _choose_static_webp_encoding(
    img: Image.Image,
    *,
    source_format: str,
    has_alpha: bool,
    max_output_bytes: int,
    lossy_quality: int = 80,
) -> Tuple[bytes, bool]:
    """Encode static image into WebP, preserving crisp lines on schematics."""
    src_fmt = str(source_format or "").upper()
    pixels = img.width * img.height

    if src_fmt == "JPEG":
        encoded = _encode_webp(img, lossless=False, quality=lossy_quality, has_alpha=False)
        lossless_used = False
    else:
        is_graphic = _is_limited_palette_graphic(img, max_colors=256)
        try_lossless = is_graphic or (pixels <= _LOSSLESS_RICH_MAX_PIXELS)

        if try_lossless:
            lossless_bytes = _encode_webp(img, lossless=True, quality=80, has_alpha=has_alpha)
            if is_graphic and len(lossless_bytes) <= min(_LOSSLESS_FAST_ACCEPT_BYTES, max_output_bytes):
                return lossless_bytes, True

            lossy_q = max(lossy_quality, 82)
            lossy_bytes = _encode_webp(img, lossless=False, quality=lossy_q, has_alpha=has_alpha)
            ratio = _LOSSLESS_GRAPHIC_RATIO if is_graphic else _LOSSLESS_RICH_RATIO
            if len(lossless_bytes) <= max_output_bytes and len(lossless_bytes) <= int(len(lossy_bytes) * ratio):
                return lossless_bytes, True
            encoded = lossy_bytes
            lossless_used = False
        else:
            encoded = _encode_webp(img, lossless=False, quality=max(lossy_quality, 82), has_alpha=has_alpha)
            lossless_used = False

    if len(encoded) <= max_output_bytes:
        return encoded, lossless_used

    for fallback_quality in (72, 60, 50):
        candidate = _encode_webp(img, lossless=False, quality=fallback_quality, has_alpha=has_alpha)
        if len(candidate) <= max_output_bytes:
            return candidate, False

    raise ImageNormalizationError(
        "image_too_large_after_compression",
        "the.import_err_image_too_large",
        message_params={"limit_mb": max(1, round(max_output_bytes / (1024 * 1024)))},
        http_status=413,
    )


def normalize_uploaded_image(
    raw_bytes: bytes,
    filename: str,
    *,
    max_raw_bytes: int = MAX_RAW_IMAGE_BYTES,
    max_input_pixels: int = MAX_INPUT_PIXELS,
    max_output_side: int = MAX_OUTPUT_SIDE,
    max_output_pixels: int = MAX_OUTPUT_PIXELS,
    max_output_bytes: int = MAX_OUTPUT_BYTES,
    max_animated_gif_bytes: int = MAX_ANIMATED_GIF_BYTES,
    lossy_quality: int = 80,
) -> NormalizedImage:
    """Validate and normalize uploaded image bytes for storage.

    Returns a ``NormalizedImage`` containing validated bytes (WebP for static
    images, original GIF for animated GIFs), normalized filename, MIME type,
    dimensions, and SHA-256 hash.
    """
    if not raw_bytes:
        raise ImageNormalizationError("file_empty", "the.import_err_empty_file", http_status=400)

    original_size = len(raw_bytes)
    if original_size > max_raw_bytes:
        raise ImageNormalizationError(
            "image_too_large",
            "the.import_err_image_too_large",
            message_params={"limit_mb": max(1, round(max_raw_bytes / (1024 * 1024)))},
            http_status=413,
        )

    stem = _safe_stem(filename)

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(raw_bytes)) as src:
                detected_format = str(src.format or "").upper()
                if detected_format not in ALLOWED_INPUT_FORMATS:
                    raise ImageNormalizationError(
                        "unsupported_image_format",
                        "the.import_err_invalid_image",
                        http_status=400,
                    )

                width, height = src.size
                if width <= 0 or height <= 0:
                    raise ImageNormalizationError(
                        "invalid_image",
                        "the.import_err_invalid_image",
                        http_status=400,
                    )
                if width * height > max_input_pixels:
                    raise ImageNormalizationError(
                        "image_dimensions_too_large",
                        "the.import_err_image_too_large",
                        message_params={"limit_mb": max(1, round(max_raw_bytes / (1024 * 1024)))},
                        http_status=413,
                    )

                # Preserve animated GIFs safely without flattening to frame 0
                is_animated_gif = (
                    detected_format == "GIF"
                    and bool(getattr(src, "is_animated", False))
                    and int(getattr(src, "n_frames", 1) or 1) > 1
                )
                if is_animated_gif:
                    n_frames = int(getattr(src, "n_frames", 1) or 1)
                    if n_frames > MAX_ANIMATED_GIF_FRAMES or (n_frames * width * height) > MAX_ANIMATED_GIF_TOTAL_PIXELS:
                        raise ImageNormalizationError(
                            "image_dimensions_too_large",
                            "the.import_err_image_too_large",
                            message_params={"limit_mb": max(1, round(max_animated_gif_bytes / (1024 * 1024)))},
                            http_status=413,
                        )
                    if original_size > max_animated_gif_bytes:
                        raise ImageNormalizationError(
                            "image_too_large",
                            "the.import_err_image_too_large",
                            message_params={"limit_mb": max(1, round(max_animated_gif_bytes / (1024 * 1024)))},
                            http_status=413,
                        )
                    # Force full frame decode verification on first & last frame
                    src.seek(0)
                    src.load()
                    src.seek(n_frames - 1)
                    src.load()
                    digest = hashlib.sha256(raw_bytes).hexdigest()
                    return NormalizedImage(
                        data=raw_bytes,
                        filename=f"{stem}.gif",
                        mime_type="image/gif",
                        sha256=digest,
                        width=width,
                        height=height,
                        format="GIF",
                        has_alpha="transparency" in src.info,
                        is_animated=True,
                        original_size_bytes=original_size,
                        size_bytes=original_size,
                        was_resized=False,
                        lossless=True,
                    )

                # Decode pixel data explicitly and apply EXIF orientation
                src.load()
                transposed = ImageOps.exif_transpose(src)
                normalized_img, has_alpha = _normalize_color_and_alpha(transposed)
                resized_img, was_resized = _resize_if_needed(
                    normalized_img,
                    max_side=max_output_side,
                    max_pixels=max_output_pixels,
                )
                encoded_bytes, lossless_used = _choose_static_webp_encoding(
                    resized_img,
                    source_format=detected_format,
                    has_alpha=has_alpha,
                    max_output_bytes=max_output_bytes,
                    lossy_quality=lossy_quality,
                )
                out_w, out_h = resized_img.size
    except ImageNormalizationError:
        raise
    except (Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise ImageNormalizationError(
            "image_dimensions_too_large",
            "the.import_err_image_too_large",
            message_params={"limit_mb": max(1, round(max_raw_bytes / (1024 * 1024)))},
            http_status=413,
        )
    except Exception as exc:
        raise ImageNormalizationError(
            "invalid_image",
            "the.import_err_invalid_image",
            http_status=400,
        ) from exc

    digest = hashlib.sha256(encoded_bytes).hexdigest()
    return NormalizedImage(
        data=encoded_bytes,
        filename=f"{stem}.webp",
        mime_type="image/webp",
        sha256=digest,
        width=out_w,
        height=out_h,
        format="WEBP",
        has_alpha=has_alpha,
        is_animated=False,
        original_size_bytes=original_size,
        size_bytes=len(encoded_bytes),
        was_resized=was_resized,
        lossless=lossless_used,
    )
