import { describe, it, expect } from "vitest";
import helpers from "../frontend/Editor/click_editor_helpers.js";

const {
    computeLabelLayout,
    clampRequiredCorrectValue,
    getBaseLabelFontSize,
    getLabelScaleFactor,
    getLabelMaxWidth,
    shouldRenderLabelWithContext,
    getAdaptiveHandleRadius,
    getAdaptiveStrokeWidth,
    classifyImageDimensionChange,
    transformAnnotationsForImageResize
} = helpers;

describe("computeLabelLayout", () => {
    it("wraps extremely long words without overflowing max width", () => {
        const text = "кардиодиафрагмальныйкупол".repeat(4);
        const layout = computeLabelLayout(text, { maxWidth: 180, maxLines: 10 });
        expect(layout.lines.length).toBeGreaterThan(1);
        expect(layout.width).toBeLessThanOrEqual(180);
        layout.lines.forEach((line) => {
            expect(line.length).toBeGreaterThan(0);
        });
    });

    it("preserves blank lines and trims whitespace", () => {
        const text = "Первая строка\n\n   Вторая   часть";
        const layout = computeLabelLayout(text, { maxWidth: 220 });
        expect(layout.lines).toContain("Первая строка");
        expect(layout.lines).toContain("Вторая часть");
        const blankLineCount = layout.lines.filter((line) => line === "").length;
        expect(blankLineCount).toBeGreaterThan(0);
    });

    it("shrinks font size when текст почти не помещается по высоте", () => {
        const text = Array.from({ length: 18 }, (_, idx) => `Сегмент${idx}`).join(" ");
        const layout = computeLabelLayout(text, {
            maxWidth: 150,
            maxLines: 3,
            baseFontSize: 16,
            maxFontSize: 18,
            minFontSize: 10
        });
        expect(layout.fontSize).toBeLessThan(16);
        expect(layout.lines.length).toBeGreaterThanOrEqual(3);
    });

    it("handles multi-paragraph hints with varying whitespace", () => {
        const text =
            "Шаг 1: Найдите область.\n\nШаг 2:\n - Укажите границы\n - Проверьте соседние структуры\n\n\nПримечание: ориентируйтесь на сосуды.";
        const layout = computeLabelLayout(text, { maxWidth: 260, maxLines: 8 });
        const contains = (needle) => layout.lines.some((line) => line === needle);
        expect(contains("Шаг 1: Найдите область.")).toBe(true);
        expect(contains("Шаг 2:")).toBe(true);
        expect(layout.lines.filter((line) => line === "").length).toBeGreaterThanOrEqual(2);
        expect(layout.lines.some((line) => line.includes("Укажите границы"))).toBe(true);
        expect(layout.lines.some((line) => line.includes("Проверьте соседние структуры"))).toBe(true);
        expect(layout.lines.some((line) => line.includes("Примечание"))).toBe(true);
    });
});

describe("clampRequiredCorrectValue", () => {
    it("allows zero when нет контуров", () => {
        const result = clampRequiredCorrectValue("5", 0, { clampToMax: true });
        expect(result.value).toBe(0);
        expect(result.min).toBe(0);
        expect(result.max).toBe(1);
        expect(result.adjusted).toBe(true);
    });

    it("clamps значение к количеству контуров", () => {
        const result = clampRequiredCorrectValue("10", 3, { clampToMax: true });
        expect(result.value).toBe(3);
        expect(result.min).toBe(1);
        expect(result.max).toBe(3);
        expect(result.adjusted).toBe(true);
    });

    it("normalizes нечисловые значения", () => {
        const result = clampRequiredCorrectValue("not-a-number", 2, { clampToMax: true });
        expect(result.value).toBe(1);
        expect(result.adjusted).toBe(true);
    });
});

describe("getBaseLabelFontSize", () => {
    it("scales down when zoomed in tightly", () => {
        const size = getBaseLabelFontSize(2.5, { baseFontSize: 16 });
        expect(size).toBeLessThan(16);
        expect(size).toBeGreaterThanOrEqual(8);
    });

    it("never goes below configured minimum even when zoomed far out", () => {
        const size = getBaseLabelFontSize(0.4, { baseFontSize: 13, minFontSize: 8 });
        expect(size).toBeGreaterThanOrEqual(8);
        expect(size).toBeLessThanOrEqual(13);
    });
});

describe("getLabelScaleFactor", () => {
    it("returns value within clamp range", () => {
        const values = [getLabelScaleFactor(0.25), getLabelScaleFactor(1), getLabelScaleFactor(3)];
        values.forEach((val) => {
            expect(val).toBeGreaterThanOrEqual(0.6);
            expect(val).toBeLessThanOrEqual(1.3);
        });
    });
});

describe("getLabelMaxWidth", () => {
    it("never exceeds hard max and respects canvas width", () => {
        const narrow = getLabelMaxWidth(160, { hardMax: 260, hardMin: 120 });
        const wide = getLabelMaxWidth(1200, { hardMax: 260, hardMin: 120 });
        expect(narrow).toBeGreaterThanOrEqual(120);
        expect(wide).toBe(260);
    });
});

describe("shouldRenderLabelWithContext", () => {
    it("forces visibility when mode is 'all' or forced", () => {
        expect(shouldRenderLabelWithContext({ mode: "all" })).toBe(true);
        expect(shouldRenderLabelWithContext({ mode: "smart", forceVisible: true })).toBe(true);
    });

    it("hides labels when zoom is below threshold", () => {
        const result = shouldRenderLabelWithContext({
            mode: "smart",
            zoomLevel: 0.4,
            thresholds: { minZoom: 0.7 }
        });
        expect(result).toBe(false);
    });

    it("hides tiny shapes unless they are points and skipping is disabled", () => {
        const hidden = shouldRenderLabelWithContext({
            mode: "smart",
            zoomLevel: 1,
            bounds: { width: 10, height: 9 },
            thresholds: { minSize: 20, skipSmallPointLabels: true }
        });
        expect(hidden).toBe(false);

        const pointVisible = shouldRenderLabelWithContext({
            mode: "smart",
            zoomLevel: 1,
            bounds: { width: 10, height: 9 },
            annotationType: "point",
            thresholds: { minSize: 20, skipSmallPointLabels: false }
        });
        expect(pointVisible).toBe(true);
    });
});

describe("getAdaptiveHandleRadius", () => {
    it("returns baseRadius when zoomLevel is 1", () => {
        expect(getAdaptiveHandleRadius(5, 1)).toBe(5);
        expect(getAdaptiveHandleRadius(6, 1)).toBe(6);
    });

    it("scales radius down inversely when zoomed in to keep constant screen size", () => {
        // At 2x zoom, SVG radius must be halved so screen radius (r_svg * 2) remains baseRadius
        expect(getAdaptiveHandleRadius(5, 2)).toBe(2.5);
        expect(getAdaptiveHandleRadius(6, 3)).toBe(2);
    });

    it("scales radius up when zoomed out so points do not vanish", () => {
        // At 0.5x zoom, SVG radius is doubled
        expect(getAdaptiveHandleRadius(5, 0.5)).toBe(10);
    });

    it("respects minRadius and maxRadius bounds", () => {
        // High zoom with minRadius
        expect(getAdaptiveHandleRadius(5, 5, { minRadius: 2 })).toBe(2);
        // Low zoom with maxRadius
        expect(getAdaptiveHandleRadius(5, 0.2, { maxRadius: 12 })).toBe(12);
    });
});

describe("getAdaptiveStrokeWidth", () => {
    it("returns baseWidth when zoomLevel is 1", () => {
        expect(getAdaptiveStrokeWidth(2, 1)).toBe(2);
    });

    it("scales stroke width down inversely when zoomed in", () => {
        expect(getAdaptiveStrokeWidth(2, 2)).toBe(1);
        expect(getAdaptiveStrokeWidth(3, 3)).toBe(1);
    });

    it("respects minWidth and maxWidth bounds", () => {
        expect(getAdaptiveStrokeWidth(2, 5, { minWidth: 0.8 })).toBe(0.8);
        expect(getAdaptiveStrokeWidth(2, 0.2, { maxWidth: 5 })).toBe(5);
    });
});

describe("classifyImageDimensionChange", () => {
    it("detects exact match with preserve default = true", () => {
        const res = classifyImageDimensionChange({ width: 1000, height: 800 }, { width: 1000, height: 800 });
        expect(res.kind).toBe("exact");
        expect(res.sameSize).toBe(true);
        expect(res.sameAspect).toBe(true);
        expect(res.defaultPreserveAnnotations).toBe(true);
    });

    it("detects proportional resize with preserve default = true", () => {
        const res = classifyImageDimensionChange({ width: 800, height: 600 }, { width: 1600, height: 1200 });
        expect(res.kind).toBe("proportional");
        expect(res.sameSize).toBe(false);
        expect(res.sameAspect).toBe(true);
        expect(res.defaultPreserveAnnotations).toBe(true);
        expect(res.scaleX).toBe(2);
        expect(res.scaleY).toBe(2);
    });

    it("detects aspect mismatch with preserve default = false", () => {
        const res = classifyImageDimensionChange({ width: 1600, height: 900 }, { width: 800, height: 800 });
        expect(res.kind).toBe("aspect_mismatch");
        expect(res.sameSize).toBe(false);
        expect(res.sameAspect).toBe(false);
        expect(res.defaultPreserveAnnotations).toBe(false);
    });

    it("handles missing or zero dimensions safely as unknown", () => {
        const res = classifyImageDimensionChange(null, { width: 800, height: 600 });
        expect(res.kind).toBe("unknown");
        expect(res.defaultPreserveAnnotations).toBe(false);
    });
});

describe("transformAnnotationsForImageResize", () => {
    it("scales single polygon, freehand, and multi-polygon proportionally without mutating input", () => {
        const original = [
            {
                type: "polygon",
                label: "Орган",
                points: [[100, 50], [200, 50], [200, 150]],
                polygons: [
                    [[100, 50], [200, 50], [200, 150]],
                    [[300, 100], [400, 100], [350, 200]]
                ]
            },
            {
                type: "freehand",
                label: "Линия",
                points: [[50, 100], [150, 200]]
            }
        ];

        const resized = transformAnnotationsForImageResize(
            original,
            { width: 400, height: 200 },
            { width: 800, height: 400 },
            { mode: "stretch" }
        );

        // Input untouched
        expect(original[0].points[0]).toEqual([100, 50]);
        // Multi-polygon parts + synced primary points scaled 2x
        expect(resized[0].polygons[0]).toEqual([[200, 100], [400, 100], [400, 300]]);
        expect(resized[0].polygons[1]).toEqual([[600, 200], [800, 200], [700, 400]]);
        expect(resized[0].points).toEqual([[200, 100], [400, 100], [400, 300]]);
        // Freehand scaled 2x
        expect(resized[1].points).toEqual([[100, 200], [300, 400]]);
    });

    it("preserves contour aspect ratio centered in 'contain' mode on aspect mismatch", () => {
        // 1000x500 -> 500x500: uniform scale = 0.5, rendered height = 250, offsetY = 125
        const original = [
            { type: "polygon", label: "Квадрат", points: [[200, 100], [400, 100], [400, 300], [200, 300]] }
        ];
        const contained = transformAnnotationsForImageResize(
            original,
            { width: 1000, height: 500 },
            { width: 500, height: 500 },
            { mode: "contain" }
        );
        expect(contained[0].points).toEqual([
            [100, 175],
            [200, 175],
            [200, 275],
            [100, 275]
        ]);
        // Width and height remain equal (100x100 square, no distortion)
        const w = contained[0].points[1][0] - contained[0].points[0][0];
        const h = contained[0].points[2][1] - contained[0].points[1][1];
        expect(w).toBe(100);
        expect(h).toBe(100);
    });

    it("stretches independently along X/Y in 'stretch' mode on aspect mismatch", () => {
        const original = [
            { type: "polygon", label: "Квадрат", points: [[200, 100], [400, 100], [400, 300], [200, 300]] }
        ];
        const stretched = transformAnnotationsForImageResize(
            original,
            { width: 1000, height: 500 },
            { width: 500, height: 500 },
            { mode: "stretch" }
        );
        expect(stretched[0].points).toEqual([
            [100, 100],
            [200, 100],
            [200, 300],
            [100, 300]
        ]);
    });

    it("clamps coordinates into new image bounds when oldSize is unknown", () => {
        const original = [
            { type: "polygon", label: "A", points: [[100, 50], [950, 50], [950, 700]] }
        ];
        const clamped = transformAnnotationsForImageResize(original, null, { width: 500, height: 400 });
        expect(clamped[0].points).toEqual([[100, 50], [500, 50], [500, 400]]);
    });
});
