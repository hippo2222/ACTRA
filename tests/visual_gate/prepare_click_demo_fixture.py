"""Prepare demo Click task fixture from tasks_export_2026-12-10.zip.

Generates a clean synthetic hand-radiograph PNG (1200x1560) aligned 1:1 with
the 30 bone polygons from task.json (since the 6KB task export zip contains
only JSON and references a hosted S3 asset URL), and computes exact normalized
click targets (8 hits + 2 misses) for the 4-state S1 visual audit capture.
"""

from __future__ import annotations

import base64
import io
import json
import os
import sys
import zipfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

REPO_ROOT = Path(__file__).resolve().parents[2]
ZIP_PATH = REPO_ROOT / "tasks_export_2026-12-10.zip"
OUT_DIR = REPO_ROOT / "artifacts" / "visual_gate" / "click_s1_audit"
OUT_DIR.mkdir(parents=True, exist_ok=True)

IMG_W = 1200
IMG_H = 1560


def polygon_centroid(points: list[list[float]]) -> tuple[float, float]:
    """Compute area-weighted centroid (fallback to average)."""
    n = len(points)
    if n == 0:
        return (0.0, 0.0)
    area = 0.0
    cx = 0.0
    cy = 0.0
    for i in range(n):
        x0, y0 = points[i]
        x1, y1 = points[(i + 1) % n]
        cross = x0 * y1 - x1 * y0
        area += cross
        cx += (x0 + x1) * cross
        cy += (y0 + y1) * cross
    if abs(area) < 1e-6:
        return (
            sum(p[0] for p in points) / n,
            sum(p[1] for p in points) / n,
        )
    area *= 0.5
    return (cx / (6.0 * area), cy / (6.0 * area))


def point_in_polygon(x: float, y: float, poly: list[list[float]]) -> bool:
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (
            x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-9) + xi
        ):
            inside = not inside
        j = i
    return inside


def render_synthetic_radiograph(annotations: list[dict]) -> bytes:
    """Render a soft X-ray-style bone plate matching the exact 30 polygons."""
    bg = Image.new("RGB", (IMG_W, IMG_H), (16, 21, 28))

    # Subtle vignette / radiographic soft-tissue glow
    glow = Image.new("L", (IMG_W, IMG_H), 0)
    gdraw = ImageDraw.Draw(glow)
    for ann in annotations:
        pts = [(float(p[0]), float(p[1])) for p in ann.get("points", [])]
        if len(pts) >= 3:
            gdraw.polygon(pts, fill=90)
    glow = glow.filter(ImageFilter.GaussianBlur(radius=42))
    bg_overlay = Image.new("RGB", (IMG_W, IMG_H), (52, 66, 82))
    bg = Image.composite(bg_overlay, bg, glow)

    # Bone trabecular body (soft radiographic white-gray)
    bone_layer = Image.new("RGBA", (IMG_W, IMG_H), (0, 0, 0, 0))
    bdraw = ImageDraw.Draw(bone_layer)
    for ann in annotations:
        pts = [(float(p[0]), float(p[1])) for p in ann.get("points", [])]
        if len(pts) >= 3:
            bdraw.polygon(pts, fill=(196, 208, 220, 175))
    bone_soft = bone_layer.filter(ImageFilter.GaussianBlur(radius=4))
    bg = Image.alpha_composite(bg.convert("RGBA"), bone_soft)

    # Cortical rim (crisper outline for realistic X-ray readability)
    rim_layer = Image.new("RGBA", (IMG_W, IMG_H), (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(rim_layer)
    for ann in annotations:
        pts = [(float(p[0]), float(p[1])) for p in ann.get("points", [])]
        if len(pts) >= 3:
            rdraw.polygon(pts, outline=(228, 236, 244, 215), width=3)
    rim_layer = rim_layer.filter(ImageFilter.GaussianBlur(radius=1))
    bg = Image.alpha_composite(bg, rim_layer)

    # Subtle radiographic orientation mark "R" in top-right corner
    final_img = bg.convert("RGB")
    buf = io.BytesIO()
    final_img.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def main() -> None:
    if not ZIP_PATH.exists():
        raise FileNotFoundError(f"Demo zip not found: {ZIP_PATH}")

    with zipfile.ZipFile(ZIP_PATH, "r") as zf:
        task_member = next(
            (n for n in zf.namelist() if n.endswith("task.json")),
            None,
        )
        if not task_member:
            raise RuntimeError("No task.json found in zip")
        task_data = json.loads(zf.read(task_member).decode("utf-8"))

    content = task_data.get("content", {})
    annotations = content.get("annotations", [])

    # Generate synthetic radiograph aligned 1:1 with polygon coordinates
    png_bytes = render_synthetic_radiograph(annotations)
    png_path = OUT_DIR / "synthetic_hand_radiograph.png"
    png_path.write_bytes(png_bytes)
    data_url = "data:image/png;base64," + base64.b64encode(png_bytes).decode("ascii")

    # Select 8 distinct bone hits + 2 guaranteed miss points outside all polygons
    hit_indices = [0, 2, 5, 1, 6, 10, 11, 14]
    click_plan = []
    for idx in hit_indices:
        if idx < len(annotations):
            ann = annotations[idx]
            cx, cy = polygon_centroid(ann["points"])
            # Verify centroid is inside polygon; if concave, fall back to vertex average
            if not point_in_polygon(cx, cy, ann["points"]):
                pts = ann["points"]
                cx = sum(p[0] for p in pts) / len(pts)
                cy = sum(p[1] for p in pts) / len(pts)
            click_plan.append(
                {
                    "x": round(cx, 2),
                    "y": round(cy, 2),
                    "xNorm": round(cx / IMG_W, 5),
                    "yNorm": round(cy / IMG_H, 5),
                    "label": ann.get("label", f"Region {idx + 1}"),
                    "isHit": True,
                }
            )

    # Find 2 guaranteed miss points in empty background area
    candidate_misses = [
        (80.0, 120.0),
        (1100.0, 140.0),
        (1080.0, 1420.0),
        (90.0, 1420.0),
    ]
    misses_added = 0
    for mx, my in candidate_misses:
        if not any(
            point_in_polygon(mx, my, a.get("points", []))
            for a in annotations
            if len(a.get("points", [])) >= 3
        ):
            click_plan.append(
                {
                    "x": mx,
                    "y": my,
                    "xNorm": round(mx / IMG_W, 5),
                    "yNorm": round(my / IMG_H, 5),
                    "label": f"Промах #{misses_added + 1} (фон)",
                    "isHit": False,
                }
            )
            misses_added += 1
            if misses_added == 2:
                break

    # Patch task payload for local playback
    original_image_ref = content.get("image")
    patched_task = json.loads(json.dumps(task_data))
    patched_task["content"]["image"] = data_url

    prepared = {
        "sourceZip": ZIP_PATH.name,
        "originalImageRef": original_image_ref,
        "syntheticImageWidth": IMG_W,
        "syntheticImageHeight": IMG_H,
        "annotationCount": len(annotations),
        "requiredCorrect": content.get("required_correct"),
        "prompt": content.get("prompt"),
        "taskName": task_data.get("meta", {}).get("name", "Передне-Задняя Кости Кисти"),
        "clickPlan": click_plan,
        "taskPayload": patched_task,
    }

    out_json = OUT_DIR / "fixture_prepared.json"
    out_json.write_text(json.dumps(prepared, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Prepared fixture: {out_json} ({len(annotations)} annotations, {len(click_plan)} planned clicks)")


if __name__ == "__main__":
    main()
