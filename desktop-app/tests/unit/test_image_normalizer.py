import io
import sys
from pathlib import Path

import pytest
from PIL import Image, ImageDraw

DESKTOP_APP_DIR = Path(__file__).resolve().parents[2]
if str(DESKTOP_APP_DIR) not in sys.path:
    sys.path.insert(0, str(DESKTOP_APP_DIR))

from services.image_normalizer import (
    ImageNormalizationError,
    normalize_uploaded_image,
    read_bounded_stream,
)


def _make_image_bytes(
    size=(100, 80),
    *,
    mode="RGB",
    color=(120, 180, 220),
    fmt="PNG",
    exif=None,
    draw_lines=False,
):
    img = Image.new(mode, size, color)
    if draw_lines:
        draw = ImageDraw.Draw(img)
        draw.line([(5, 5), (size[0] - 5, size[1] - 5)], fill=(220, 20, 20, 255) if "A" in mode else (220, 20, 20), width=1)
        draw.rectangle([(10, 10), (size[0] - 10, size[1] - 10)], outline=(0, 0, 0, 255) if "A" in mode else (0, 0, 0))
    buf = io.BytesIO()
    kwargs = {"format": fmt}
    if exif is not None:
        kwargs["exif"] = exif
    img.save(buf, **kwargs)
    return buf.getvalue()


def test_preserves_alpha_transparency_for_dark_theme_schematics():
    # Transparent PNG with black schematic lines — must NOT flatten to black/white RGB
    raw = _make_image_bytes((120, 90), mode="RGBA", color=(0, 0, 0, 0), fmt="PNG", draw_lines=True)
    result = normalize_uploaded_image(raw, "circuit.png")

    assert result.format == "WEBP"
    assert result.filename == "circuit.webp"
    assert result.mime_type == "image/webp"
    assert result.has_alpha is True
    assert result.lossless is True

    with Image.open(io.BytesIO(result.data)) as decoded:
        assert decoded.mode == "RGBA"
        # Top-left corner stays fully transparent
        assert decoded.getpixel((0, 0))[3] == 0
        # Drawn border pixel stays opaque
        assert decoded.getpixel((10, 10))[3] == 255


def test_drops_empty_alpha_when_rgba_is_fully_opaque():
    raw = _make_image_bytes((80, 60), mode="RGBA", color=(255, 255, 255, 255), fmt="PNG")
    result = normalize_uploaded_image(raw, "opaque.png")

    assert result.has_alpha is False
    assert result.format == "WEBP"


def test_strips_exif_and_applies_exif_orientation():
    # Create a 120x60 image tagged with EXIF Orientation=6 (90° CW -> becomes 60x120)
    img = Image.new("RGB", (120, 60), (40, 100, 180))
    exif = img.getexif()
    exif[274] = 6  # Orientation: Rotate 90 CW
    exif[271] = "SecretCameraMake"
    buf = io.BytesIO()
    img.save(buf, format="JPEG", exif=exif.tobytes())

    result = normalize_uploaded_image(buf.getvalue(), "photo.JPG")
    assert result.format == "WEBP"
    assert result.filename == "photo.webp"
    assert (result.width, result.height) == (60, 120)
    assert b"SecretCameraMake" not in result.data


def test_resizes_oversized_photo_but_keeps_wide_schematic_sharp():
    # 1) Wide schematic 2400x800 (1.92 MP <= 4.5 MP, max side 2400 <= 2400) -> NOT downscaled
    schematic_raw = _make_image_bytes((2400, 800), mode="RGB", color=(255, 255, 255), fmt="PNG", draw_lines=True)
    schematic = normalize_uploaded_image(schematic_raw, "rf_schematic.png")
    assert schematic.was_resized is False
    assert (schematic.width, schematic.height) == (2400, 800)

    # 2) Large phone photo 3600x2700 (9.72 MP) -> downscaled cleanly within 2400 side & 4.5 MP
    photo_raw = _make_image_bytes((3600, 2700), mode="RGB", color=(90, 140, 190), fmt="JPEG")
    photo = normalize_uploaded_image(photo_raw, "phone.jpeg")
    assert photo.was_resized is True
    assert max(photo.width, photo.height) <= 2400
    assert photo.width * photo.height <= 4_500_000


def test_preserves_animated_gif_frames():
    frames = [
        Image.new("P", (40, 40), color=1),
        Image.new("P", (40, 40), color=2),
        Image.new("P", (40, 40), color=3),
    ]
    buf = io.BytesIO()
    frames[0].save(buf, format="GIF", save_all=True, append_images=frames[1:], duration=100, loop=0)
    raw = buf.getvalue()

    result = normalize_uploaded_image(raw, "wave_propagation.gif")
    assert result.format == "GIF"
    assert result.filename == "wave_propagation.gif"
    assert result.mime_type == "image/gif"
    assert result.is_animated is True
    assert result.data == raw


def test_rejects_polyglot_and_corrupt_bytes():
    with pytest.raises(ImageNormalizationError) as exc_info:
        normalize_uploaded_image(b"<html><script>alert(1)</script></html>", "evil.png")
    assert exc_info.value.error_code == "invalid_image"
    assert exc_info.value.http_status == 400


def test_rejects_oversized_raw_payload_and_pixel_bomb():
    small_png = _make_image_bytes((20, 20), fmt="PNG")
    with pytest.raises(ImageNormalizationError) as exc_info:
        normalize_uploaded_image(small_png, "huge.png", max_raw_bytes=10)
    assert exc_info.value.error_code == "image_too_large"
    assert exc_info.value.http_status == 413

    with pytest.raises(ImageNormalizationError) as exc_px:
        normalize_uploaded_image(small_png, "bomb.png", max_input_pixels=100)
    assert exc_px.value.error_code == "image_dimensions_too_large"
    assert exc_px.value.http_status == 413


def test_read_bounded_stream_rejects_before_exhausting_memory():
    stream = io.BytesIO(b"A" * 2048)
    assert len(read_bounded_stream(stream, max_bytes=2048)) == 2048
    with pytest.raises(ImageNormalizationError) as exc_info:
        read_bounded_stream(io.BytesIO(b"A" * 2049), max_bytes=2048)
    assert exc_info.value.error_code == "image_too_large"
    assert exc_info.value.http_status == 413
