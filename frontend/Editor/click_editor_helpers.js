(function (globalScope, factory) {
    if (typeof module === "object" && typeof module.exports === "object") {
        module.exports = factory();
    } else {
        const globalTarget = typeof globalThis !== "undefined" ? globalThis : globalScope;
        globalTarget.ClickEditorHelpers = factory();
    }
})(this, function factory() {
    let measureCanvas = null;
    let measureCtx = null;

    function wt(key, fallback) {
        if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
            const v = window.i18n.t(key);
            return v !== key ? v : fallback;
        }
        return fallback;
    }

    function getMeasureContext() {
        if (measureCtx) return measureCtx;

        if (typeof document !== "undefined" && typeof document.createElement === "function") {
            measureCanvas = document.createElement("canvas");
            measureCanvas.width = 512;
            measureCanvas.height = 128;
        } else if (typeof OffscreenCanvas !== "undefined") {
            measureCanvas = new OffscreenCanvas(512, 128);
        }

        if (measureCanvas && typeof measureCanvas.getContext === "function") {
            measureCtx = measureCanvas.getContext("2d");
        }

        return measureCtx;
    }

    function measureTextWidth(text, fontSize) {
        const ctx = getMeasureContext();
        if (!ctx) {
            return text.length * fontSize * 0.6;
        }
        ctx.font = `600 ${fontSize}px "Inter","Segoe UI",system-ui,sans-serif`;
        const metrics = ctx.measureText(text);
        return (metrics && metrics.width) || text.length * fontSize * 0.6;
    }

    function breakWord(word, fontSize, maxLineWidth) {
        if (!word) return [];
        const chunks = [];
        let buffer = "";
        for (const char of word.split("")) {
            const next = buffer + char;
            if (measureTextWidth(next, fontSize) <= maxLineWidth || buffer.length === 0) {
                buffer = next;
            } else {
                chunks.push(buffer);
                buffer = char;
            }
        }
        if (buffer) {
            chunks.push(buffer);
        }
        return chunks;
    }

    function buildLabelLayout(text, options = {}) {
        const {
            fontSize = 14,
            maxWidth = 220,
            paddingScale = 1
        } = options;
        const normalizedPaddingScale = Math.max(0.65, Math.min(1.2, paddingScale));
        const paddingX = 14 * normalizedPaddingScale;
        const paddingY = 10 * normalizedPaddingScale;
        const lineHeight = Math.round(fontSize * 1.3);
        const sanitized = (text ?? "").toString().trim() || wt('drawui.no_name', 'Без названия');
        const paragraphs = sanitized.replace(/\r/g, "").split(/\n+/);
        const lines = [];
        let widest = 0;
        let workingLine = "";
        const maxLineWidth = Math.max(60, maxWidth - paddingX * 2);

        const pushLine = (line) => {
            const content = line.trim();
            const width = content ? measureTextWidth(content, fontSize) : 0;
            widest = Math.max(widest, width);
            lines.push(content);
        };

        const flushLine = () => {
            if (workingLine) {
                pushLine(workingLine);
                workingLine = "";
            }
        };

        paragraphs.forEach((paragraph, index) => {
            const words = paragraph.split(/\s+/).filter(Boolean);
            if (!words.length) {
                flushLine();
                lines.push("");
                return;
            }

            words.forEach((word) => {
                const candidate = workingLine ? `${workingLine} ${word}` : word;
                if (measureTextWidth(candidate, fontSize) <= maxLineWidth) {
                    workingLine = candidate;
                    return;
                }

                flushLine();
                if (measureTextWidth(word, fontSize) <= maxLineWidth) {
                    workingLine = word;
                    return;
                }

                const segments = breakWord(word, fontSize, maxLineWidth);
                segments.forEach((segment) => {
                    if (!segment) return;
                    if (measureTextWidth(segment, fontSize) > maxLineWidth && segment.length > 1) {
                        breakWord(segment, fontSize, maxLineWidth).forEach((nested) => {
                            if (nested) {
                                pushLine(nested);
                            }
                        });
                        workingLine = "";
                    } else {
                        pushLine(segment);
                    }
                });
                workingLine = "";
            });

            flushLine();
            if (index < paragraphs.length - 1) {
                lines.push("");
            }
        });

        if (!lines.length) {
            lines.push(sanitized);
            widest = measureTextWidth(sanitized, fontSize);
        }

        const width = Math.min(maxWidth, Math.max(paddingX * 2 + widest, paddingX * 2 + fontSize * 2, 90));
        const height = Math.max(lineHeight + paddingY * 2, lines.length * lineHeight + paddingY * 2);

        return {
            fontSize,
            lineHeight,
            width: Math.round(width),
            height: Math.round(height),
            lines,
            paddingX,
            paddingY,
            paddingScale: normalizedPaddingScale
        };
    }

    function computeLabelLayout(text, options = {}) {
        const {
            maxWidth = 240,
            maxLines = 6,
            baseFontSize = 14,
            minFontSize = 11,
            maxFontSize = 16
        } = options;
        let fontSize = Math.max(minFontSize, Math.min(maxFontSize, baseFontSize));
        let layout = null;

        const paddingScale = Math.max(0.65, Math.min(1.2, options.paddingScale ?? 1));

        while (fontSize >= minFontSize) {
            layout = buildLabelLayout(text, { fontSize, maxWidth, paddingScale });
            if (layout.lines.length <= maxLines && layout.width <= maxWidth) {
                break;
            }
            fontSize -= 1;
        }

        if (!layout) {
            layout = buildLabelLayout(text, { fontSize: minFontSize, maxWidth, paddingScale });
        }

        return layout;
    }

    function clampRequiredCorrectValue(rawValue, annotationsCount, options = {}) {
        const { clampToMax = true } = options;
        const minAllowed = annotationsCount === 0 ? 0 : 1;
        const maxAllowed = annotationsCount;
        let value = parseInt(rawValue, 10);
        let adjusted = false;
        if (!Number.isFinite(value)) {
            value = minAllowed;
            adjusted = true;
        }

        if (value < minAllowed) {
            value = minAllowed;
            adjusted = true;
        }

        if (clampToMax) {
            if (annotationsCount === 0) {
                if (value !== 0) {
                    value = 0;
                    adjusted = true;
                }
            } else if (value > maxAllowed) {
                value = maxAllowed;
                adjusted = true;
            }
        }

        return {
            value,
            min: minAllowed,
            max: Math.max(maxAllowed, minAllowed || 1),
            adjusted
        };
    }

    function normalizeZoom(value) {
        return Math.max(0.25, Math.min(4, Number(value) || 1));
    }

    function getBaseLabelFontSize(zoomLevel = 1, options = {}) {
        const baseFontSize = options.baseFontSize ?? 12;
        const minFontSize = options.minFontSize ?? 8;
        const maxFontSize = options.maxFontSize ?? 16;
        const normalizedZoom = normalizeZoom(zoomLevel);
        const zoomFactor =
            normalizedZoom >= 1
                ? 1 / Math.pow(normalizedZoom, 0.85)
                : Math.pow(normalizedZoom, 0.85);
        const sized = baseFontSize * zoomFactor;
        return Math.round(Math.max(minFontSize, Math.min(maxFontSize, sized)));
    }

    function getLabelScaleFactor(zoomLevel = 1) {
        const normalizedZoom = normalizeZoom(zoomLevel);
        const scale =
            normalizedZoom >= 1
                ? 1 / Math.pow(normalizedZoom, 0.6)
                : Math.pow(normalizedZoom, 0.6);
        return Number(Math.max(0.6, Math.min(1.3, scale)));
    }

    function getLabelMaxWidth(canvasWidth = 0, options = {}) {
        const hardMax = options.hardMax ?? 240;
        const hardMin = options.hardMin ?? 110;
        const normalizedZoom = normalizeZoom(options.zoomLevel ?? 1);
        const baseWidth = Math.max(canvasWidth || 0, hardMin + 32) * 0.35;
        const zoomFactor =
            normalizedZoom >= 1
                ? 1 / Math.pow(normalizedZoom, 0.5)
                : Math.pow(normalizedZoom, 0.5);
        const computed = baseWidth * zoomFactor;
        return Math.max(hardMin, Math.min(hardMax, Math.round(computed)));
    }

    function shouldRenderLabelWithContext(context = {}) {
        const {
            mode = "smart",
            forceVisible = false,
            zoomLevel = 1,
            bounds = null,
            thresholds = {},
            annotationType = "polygon"
        } = context;

        if (mode === "off") {
            return false;
        }

        if (mode === "all" || forceVisible) {
            return true;
        }

        const minZoom = thresholds.minZoom ?? 0.65;
        const minSize = thresholds.minSize ?? 22;
        const skipSmallTypes = thresholds.skipSmallPointLabels ?? false;
        const normalizedZoom = Math.max(0.1, Number(zoomLevel) || 1);

        if (normalizedZoom < minZoom) {
            return false;
        }

        if (bounds) {
            if (bounds.width < minSize && bounds.height < minSize) {
                if (!(annotationType === "point" && !skipSmallTypes)) {
                    return false;
                }
            }
        }

        return true;
    }

    function getAdaptiveHandleRadius(baseRadius = 5, zoomLevel = 1, options = {}) {
        const normalizedZoom = Math.max(0.2, Math.min(5, Number(zoomLevel) || 1));
        const minRadius = options.minRadius ?? 1.5;
        const maxRadius = options.maxRadius ?? 12;
        const rawSvgRadius = (Number(baseRadius) || 5) / normalizedZoom;
        const clamped = Math.max(minRadius, Math.min(maxRadius, rawSvgRadius));
        return Number(clamped.toFixed(2));
    }

    function getAdaptiveStrokeWidth(baseWidth = 2, zoomLevel = 1, options = {}) {
        const normalizedZoom = Math.max(0.2, Math.min(5, Number(zoomLevel) || 1));
        const minWidth = options.minWidth ?? 0.6;
        const maxWidth = options.maxWidth ?? 6;
        const rawSvgWidth = (Number(baseWidth) || 2) / normalizedZoom;
        const clamped = Math.max(minWidth, Math.min(maxWidth, rawSvgWidth));
        return Number(clamped.toFixed(2));
    }

    function normalizeImageSize(size) {
        if (!size || typeof size !== "object") return null;
        const width = Number(size.width ?? size.naturalWidth);
        const height = Number(size.height ?? size.naturalHeight);
        if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
            return null;
        }
        return { width, height };
    }

    function classifyImageDimensionChange(oldSizeRaw, newSizeRaw, options = {}) {
        const oldSize = normalizeImageSize(oldSizeRaw);
        const newSize = normalizeImageSize(newSizeRaw);
        const aspectTolerance = Number.isFinite(Number(options.aspectTolerance))
            ? Math.max(0, Number(options.aspectTolerance))
            : 0.01;

        if (!oldSize || !newSize) {
            return {
                kind: "unknown",
                sameSize: false,
                sameAspect: false,
                defaultPreserveAnnotations: false,
                scaleX: 1,
                scaleY: 1,
                oldSize,
                newSize
            };
        }

        const scaleX = newSize.width / oldSize.width;
        const scaleY = newSize.height / oldSize.height;
        const sameSize =
            Math.round(oldSize.width) === Math.round(newSize.width) &&
            Math.round(oldSize.height) === Math.round(newSize.height);

        if (sameSize) {
            return {
                kind: "exact",
                sameSize: true,
                sameAspect: true,
                defaultPreserveAnnotations: true,
                scaleX: 1,
                scaleY: 1,
                oldSize,
                newSize
            };
        }

        const oldAspect = oldSize.width / oldSize.height;
        const newAspect = newSize.width / newSize.height;
        const aspectDiff = Math.abs(oldAspect - newAspect) / Math.max(oldAspect, newAspect);
        const sameAspect = aspectDiff <= aspectTolerance;

        return {
            kind: sameAspect ? "proportional" : "aspect_mismatch",
            sameSize: false,
            sameAspect,
            defaultPreserveAnnotations: sameAspect,
            scaleX,
            scaleY,
            oldSize,
            newSize
        };
    }

    function transformAnnotationsForImageResize(annotations, oldSizeRaw, newSizeRaw, options = {}) {
        if (!Array.isArray(annotations) || annotations.length === 0) {
            return [];
        }

        const cloned = JSON.parse(JSON.stringify(annotations));
        const oldSize = normalizeImageSize(oldSizeRaw);
        const newSize = normalizeImageSize(newSizeRaw);
        const mode = options.mode === "contain" ? "contain" : "stretch";

        if (!newSize) {
            return cloned;
        }

        const clampCoord = (value, maxVal) => {
            const num = Number(value);
            if (!Number.isFinite(num)) return 0;
            const clamped = Math.max(0, Math.min(maxVal, num));
            return Number(clamped.toFixed(2));
        };

        const dimInfo = classifyImageDimensionChange(oldSize, newSize, options);

        const mapPoint = (point) => {
            const rawX = Array.isArray(point) ? point[0] : point?.x;
            const rawY = Array.isArray(point) ? point[1] : point?.y;
            const x = Number(rawX);
            const y = Number(rawY);
            if (!Number.isFinite(x) || !Number.isFinite(y)) {
                return null;
            }
            if (!oldSize || dimInfo.sameSize) {
                return [clampCoord(x, newSize.width), clampCoord(y, newSize.height)];
            }
            if (mode === "contain" && !dimInfo.sameAspect) {
                const uniformScale = Math.min(newSize.width / oldSize.width, newSize.height / oldSize.height);
                const offsetX = (newSize.width - oldSize.width * uniformScale) / 2;
                const offsetY = (newSize.height - oldSize.height * uniformScale) / 2;
                return [
                    clampCoord(x * uniformScale + offsetX, newSize.width),
                    clampCoord(y * uniformScale + offsetY, newSize.height)
                ];
            }
            return [
                clampCoord(x * (newSize.width / oldSize.width), newSize.width),
                clampCoord(y * (newSize.height / oldSize.height), newSize.height)
            ];
        };

        const mapPointList = (pts) => {
            if (!Array.isArray(pts)) return [];
            return pts.map(mapPoint).filter(Boolean);
        };

        return cloned.map((ann) => {
            if (!ann || typeof ann !== "object") return ann;
            if (Array.isArray(ann.polygons) && ann.polygons.length > 0) {
                const nextPolygons = ann.polygons.map(mapPointList).filter((poly) => poly.length >= 3);
                ann.polygons = nextPolygons;
                if (nextPolygons.length > 0) {
                    ann.points = nextPolygons[0].map(([px, py]) => [px, py]);
                } else if (Array.isArray(ann.points)) {
                    ann.points = mapPointList(ann.points);
                }
            } else if (Array.isArray(ann.points)) {
                ann.points = mapPointList(ann.points);
            }
            return ann;
        });
    }

    return {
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
    };
});
