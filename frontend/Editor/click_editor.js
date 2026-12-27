function wt(key, fallback) {
  if (window.i18n && typeof window.i18n.t === 'function') {
    var v = window.i18n.t(key);
    if (v !== key) return v;
  }
  return fallback;
}

/**
 * ACTRA Click Task Editor
 */

const CLICK_EDITOR_HELPERS =
    (typeof window !== "undefined" && window.ClickEditorHelpers) ||
    (typeof globalThis !== "undefined" && globalThis.ClickEditorHelpers) ||
    null;

const LABEL_DISPLAY_MODES = ["compact", "off"];
const CONTOUR_DISPLAY_MODES = ["full", "dim", "off"];

function getCurrentLang() {
    try {
        if (typeof window !== "undefined") {
            if (window.i18n && typeof window.i18n.getLang === "function") {
                return window.i18n.getLang();
            }
            if (window.location && window.location.search) {
                const params = new URLSearchParams(window.location.search);
                const urlLang = params.get("lang");
                if (urlLang && ["ru", "en", "uk"].includes(urlLang)) return urlLang;
            }
            if (typeof localStorage !== "undefined") {
                const stored = localStorage.getItem("actra_lang");
                if (stored && ["ru", "en", "uk"].includes(stored)) return stored;
            }
        }
    } catch (_) {}
    return "ru";
}

const DEFAULT_CLICK_PROMPTS_BY_LANG = {
    ru: wt("ce.k001_click_ru", "Отметьте указанные области на изображении"),
    en: "Mark the indicated areas on the image",
    uk: wt("ce.k001_click_uk", "Позначте вказані області на зображенні")
};
const DEFAULT_ERRORS_PROMPTS_BY_LANG = {
    ru: wt("ce.k002_errors_ru", "Отметьте ошибки в тексте"),
    en: "Mark errors in the text",
    uk: wt("ce.k002_errors_uk", "Позначте помилки в тексті")
};
const DEFAULT_CHOICE_PROMPTS_BY_LANG = {
    ru: wt("ce.k003_choice_ru", "Выберите правильный вариант текста"),
    en: "Select the correct text variant",
    uk: wt("ce.k003_choice_uk", "Виберіть правильний варіант тексту")
};

const ALL_DEFAULT_CLICK_PROMPTS = Object.values(DEFAULT_CLICK_PROMPTS_BY_LANG);
const ALL_DEFAULT_ERRORS_PROMPTS = Object.values(DEFAULT_ERRORS_PROMPTS_BY_LANG);
const ALL_DEFAULT_CHOICE_PROMPTS = Object.values(DEFAULT_CHOICE_PROMPTS_BY_LANG);

const getDEFAULT_CLICK_PROMPT = () => {
    const lang = getCurrentLang();
    const fallback = DEFAULT_CLICK_PROMPTS_BY_LANG[lang] || DEFAULT_CLICK_PROMPTS_BY_LANG.ru;
    return wt("ce.k001_click", fallback);
};
const getDEFAULT_ERRORS_PROMPT = () => {
    const lang = getCurrentLang();
    const fallback = DEFAULT_ERRORS_PROMPTS_BY_LANG[lang] || DEFAULT_ERRORS_PROMPTS_BY_LANG.ru;
    return wt("ce.k001", fallback);
};
const getDEFAULT_PROMPT = (isErrorDetection = false) => isErrorDetection ? getDEFAULT_ERRORS_PROMPT() : getDEFAULT_CLICK_PROMPT();
// В режиме «Тексты» пользователь выбирает правильный текст (один вариант), поэтому даём отдельный дефолт
const getDEFAULT_CHOICE_PROMPT = () => {
    const lang = getCurrentLang();
    const fallback = DEFAULT_CHOICE_PROMPTS_BY_LANG[lang] || DEFAULT_CHOICE_PROMPTS_BY_LANG.ru;
    return wt("ce.k002", fallback);
};

function escapeHtml(str) {
    return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

class ClickEditor extends BaseEditor {
    constructor() {
        super(); // Call BaseEditor constructor

        // Note: this.task, this.moduleId, this.topicId, this.taskId, this.hasUnsavedChanges
        // are now inherited from BaseEditor

        // Click Editor specific fields
        // this.task = null; // Now inherited from BaseEditor
        this.taskType = "click";
        this.isDrawTask = false;
        this.annotations = [];
        this.requiredCorrectManuallySet = false;
        this.selectedAnnotationIndex = -1;
        this.selectedVertex = null;
        this.draggingVertex = null;
        this.vertexDragMoved = false;

        this.drawingPolygon = false;
        this.currentPolygonPoints = [];
        this.addingPartForAnnotationIndex = null;
        this.mergingSourceAnnotationIndex = null;
        this.imageMetrics = {
            naturalWidth: 0,
            naturalHeight: 0,
            displayWidth: 0,
            displayHeight: 0,
            left: 0,
            top: 0
        };

        this.palette = this.initAnnotationPalette();

        this.currentTool = "polygon";
        this.toolToggleButtons = [];
        this.drawingFreehand = false;
        this.freehandPoints = [];
        this.isMiddlePanning = false;
        this.middlePanStart = null;
        this.suppressNextClick = false;
        this.isFreehandMouseDown = false;
        this.additionalInfo = { type: "none", text: "", images: [] };
        this.additionalInfoDirty = false;
        this.maxAdditionalImages = 3;
        this.labelMeasureCanvas = null;
        this.labelMeasureCtx = null;
        this.helpers = CLICK_EDITOR_HELPERS;
        this.labelDisplayMode = this.loadLabelDisplayMode();
        this.contourDisplayMode = this.loadContourDisplayMode();
        this.showHiddenAnnotations = true;
        this.promptToggleBtn = null;
        this.promptAreaWrapper = null;
        this.promptToggleInitialized = false;
        this.choicePromptToggleBtn = null;
        this.choicePromptAreaWrapper = null;
        this.choicePromptToggleInitialized = false;
        this.choicePromptTextarea = null;
        this.activeColorPickerIndex = -1;
        this.activeColorPickerPopover = null;
        this.colorPickerDismissHandlers = null;
        this.additionalInfoToggleBtn = null;
        this.additionalInfoToggleCheckbox = null;
        this.additionalInfoContent = null;
        this.additionalInfoToggleIcon = null;
        this.additionalInfoToggleInitialized = false;
        this.additionalInfoSectionOpen = false;
        this.explanationTextarea = null;
        this.explanationToggleBtn = null;
        this.explanationToggleCheckbox = null;
        this.summaryToggleBtn = null;
        this.summaryToggleCheckbox = null;
        this.summaryToggleIcon = null;
        this.summaryContent = null;
        this.summaryLabelInput = null;
        this.summaryAnswerInput = null;
        this.summarySectionOpen = false;
        this.sidebarEl = null;
        this.sidebarResizerEl = null;
        this.sidebarResizerInitialized = false;
        this.explanationContent = null;
        this.explanationToggleIcon = null;
        this.explanationToggleInitialized = false;
        this.explanationSectionOpen = false;

        this.initialTaskSnapshot = null;
        // this.hasUnsavedChanges = false; // Now inherited from BaseEditor
        this.isNewTaskParam = false;
        this.currentMode = "text";
        this.errorsPaneLoaded = false;
        this.currentSubtaskMode = "text";
        this.errorDetection = {
            enabled: false,
            mode: "text_errors",
            text: "",
            errorSpans: [],
            options: [],
            requiredCorrect: 1,
            requiredCorrectManual: false
        };
        this.subtaskToggleInitialized = false;
        this.errorsPaneInitialized = false;
        this.errorsTextSelection = null;
        this.choiceOptionsIdCounter = 0;
        this.errorsRequiredCorrectInput = null;
        this.errorsRequiredCorrectInputListenerAttached = false;
        this.errorsHighlightLayer = null;
        this.errorsRequiredCurrentLabel = null;

        this.referenceData = {
            text: "",
            spans: []
        };
        this.referenceSelection = null;
        this.referencePaneInitialized = false;
        this.referenceCharLimit = 4000;
        this.referenceHighlightLayer = null;

        this.currentTextPane = "primary";
        this.textPaneToggleButtons = [];
        this.textPanes = [];

        this.zoomLevel = 1;
        this.minZoom = 0.4;
        this.maxZoom = 3;
        this.zoomStep = 0.2;
        this.panX = 0;
        this.panY = 0;
        this.initialPanX = null;
        this.initialPanY = null;
        this.baseImageWidth = 0;
        this.baseImageHeight = 0;
        this.hasCenteredImage = false;
        this.displayImageWidth = 0;
        this.displayImageHeight = 0;
        this.annotationHighlights = new Map();
        this.highlightTimers = new Map();
        this.statusBadgeTimer = null;
        this.toastHideTimer = null;
        this.toastDismissCallback = null;
        this.pendingDeletedAnnotationUndo = null;
        this.toolbarTooltipEl = null;
        this.toolbarTooltipTimer = null;
        this.toolbarTooltipTarget = null;
        this.toolbarTooltipDismissBound = false;
        this.clickEditorOnboardingErrorsVariantActive = false;
        this.clickEditorOnboardingErrorsMarkerTimer = 0;
        this.clickEditorOnboardingErrorsSnapshot = null;
        this.clickEditorOnboardingDemoSnapshot = null;
        this.clickEditorOnboardingDemoActive = false;
        this.clickEditorOnboardingAnnotationAnchor = null;

        // Additional info (legacy placeholder)
        this.additionalInfo = { type: "none", text: "", images: [] };
        this.additionalInfoDirty = false;

        this.debugLogBuffer = [];
        this._contrastMap = null;

        this.cacheDom();
        this.setupEventListeners();
        this.setupClickEditorOnboardingTourBridge();
        this.setupAuthoringOnboardingHelp();
        this.init().catch(err => {
            console.error("Critical initialization error:", err);
            this.showFatalError(wt("ce.k003", "Ошибка инициализации редактора: ") + err.message);
        });
    }

    getDifficultyAuthoringMountPoint() {
        return document.querySelector('aside .p-5.flex.flex-col.gap-4')
            || document.querySelector('aside .p-6.flex.flex-col.gap-8');
    }

    getDifficultyAuthoringLayoutVariant() {
        return 'sidebar-compact';
    }

    getDifficultyAuthoringInsertMode() {
        return 'append';
    }

    initAnnotationPalette() {
        const defaultPalette = [
            "#2563eb", "#ea580c", "#059669", "#9333ea", "#be123c",
            "#0f766e", "#b45309", "#6b21a8", "#1d4ed8", "#14b8a6"
        ];

        const rootStyles = getComputedStyle(document.documentElement);
        const palette = [];

        for (let i = 1; i <= 10; i++) {
            const color = rootStyles.getPropertyValue(`--annotation-color-${i}`).trim();
            palette.push(color || defaultPalette[i - 1]);
        }

        return palette;
    }

    pickColor(index) {
        if (!this.palette || !this.palette.length) return "#3b82f6";
        return this.palette[index % this.palette.length];
    }

    // ===== CONTOUR COLOR PICKER =====

    getContourPresetColors() {
        return [
            "#ef4444", "#f97316", "#f59e0b", "#eab308", "#84cc16", "#10b981",
            "#14b8a6", "#06b6d4", "#0ea5e9", "#3b82f6", "#6366f1", "#8b5cf6",
            "#a855f7", "#d946ef", "#ec4899", "#f43f5e", "#0284c7", "#059669"
        ];
    }

    normalizeHexColor(color) {
        if (typeof color !== "string") return "";
        const trimmed = color.trim().toLowerCase();
        if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
        if (/^#[0-9a-f]{3}$/.test(trimmed)) {
            return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
        }
        return trimmed;
    }

    hexToHue(hex) {
        const normalized = this.normalizeHexColor(hex);
        if (!/^#[0-9a-f]{6}$/.test(normalized)) return null;
        const r = parseInt(normalized.slice(1, 3), 16) / 255;
        const g = parseInt(normalized.slice(3, 5), 16) / 255;
        const b = parseInt(normalized.slice(5, 7), 16) / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if (max === min) return 0;
        const d = max - min;
        let h = 0;
        switch (max) {
            case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
            case g: h = ((b - r) / d + 2) / 6; break;
            case b: h = ((r - g) / d + 4) / 6; break;
        }
        return Math.round(h * 360);
    }

    hslToHex(h, s, l) {
        s /= 100;
        l /= 100;
        const k = n => (n + h / 30) % 12;
        const a = s * Math.min(l, 1 - l);
        const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
        const toHex = x => {
            const hex = Math.round(x * 255).toString(16);
            return hex.length === 1 ? "0" + hex : hex;
        };
        return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
    }

    isLightColor(hex) {
        const normalized = this.normalizeHexColor(hex);
        if (!/^#[0-9a-f]{6}$/.test(normalized)) return false;
        const r = parseInt(normalized.slice(1, 3), 16);
        const g = parseInt(normalized.slice(3, 5), 16);
        const b = parseInt(normalized.slice(5, 7), 16);
        const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        return luminance > 0.65;
    }

    // ===== CONTRAST EVALUATION & ADAPTATION =====

    hexToHsl(hex) {
        const normalized = this.normalizeHexColor(hex);
        if (!/^#[0-9a-f]{6}$/.test(normalized)) return null;
        const r = parseInt(normalized.slice(1, 3), 16) / 255;
        const g = parseInt(normalized.slice(3, 5), 16) / 255;
        const b = parseInt(normalized.slice(5, 7), 16) / 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        let h = 0;
        let s = 0;
        const l = (max + min) / 2;
        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            switch (max) {
                case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
                case g: h = ((b - r) / d + 2) / 6; break;
                case b: h = ((r - g) / d + 4) / 6; break;
            }
        }
        return {
            h: Math.round(h * 360),
            s: Math.round(s * 100),
            l: Math.round(l * 100)
        };
    }

    adjustColorLightness(hex, direction) {
        const hsl = this.hexToHsl(hex);
        if (!hsl) return direction > 0 ? "#ffffff" : "#000000";
        let newL;
        if (direction > 0) {
            newL = Math.min(88, Math.max(hsl.l + 25, 75));
        } else {
            newL = Math.max(15, Math.min(hsl.l - 25, 28));
        }
        return this.hslToHex(hsl.h, Math.max(40, hsl.s), newL);
    }

    getRelativeLuminance(hexOrRgb) {
        let r, g, b;
        if (typeof hexOrRgb === "string") {
            const normalized = this.normalizeHexColor(hexOrRgb);
            if (!/^#[0-9a-f]{6}$/.test(normalized)) return 0.5;
            r = parseInt(normalized.slice(1, 3), 16);
            g = parseInt(normalized.slice(3, 5), 16);
            b = parseInt(normalized.slice(5, 7), 16);
        } else if (Array.isArray(hexOrRgb)) {
            [r, g, b] = hexOrRgb;
        } else if (hexOrRgb && typeof hexOrRgb === "object") {
            ({ r, g, b } = hexOrRgb);
        } else {
            return 0.5;
        }
        const sRGB = [r / 255, g / 255, b / 255];
        const linear = sRGB.map(c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    }

    getContrastRatio(lum1, lum2) {
        const l1 = Math.max(lum1, lum2);
        const l2 = Math.min(lum1, lum2);
        return (l1 + 0.05) / (l2 + 0.05);
    }

    getContrastMap() {
        if (this._contrastMap) return this._contrastMap;
        if (!this.img || this.img.classList.contains("hidden") || !this.img.complete || !this.img.naturalWidth || !this.img.naturalHeight) {
            return null;
        }
        try {
            const naturalW = this.img.naturalWidth;
            const naturalH = this.img.naturalHeight;
            const maxDim = 400;
            const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
            const w = Math.max(1, Math.round(naturalW * scale));
            const h = Math.max(1, Math.round(naturalH * scale));

            let canvas;
            if (typeof OffscreenCanvas !== "undefined") {
                canvas = new OffscreenCanvas(w, h);
            } else {
                canvas = document.createElement("canvas");
                canvas.width = w;
                canvas.height = h;
            }
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (!ctx) return null;
            ctx.drawImage(this.img, 0, 0, w, h);
            const imgData = ctx.getImageData(0, 0, w, h);
            this._contrastMap = {
                data: imgData.data,
                width: w,
                height: h,
                naturalWidth: naturalW,
                naturalHeight: naturalH
            };
            return this._contrastMap;
        } catch (_) {
            this._contrastMap = null;
            return null;
        }
    }

    evaluateContourContrast(points, hexColor, isClosed = true) {
        if (!Array.isArray(points) || points.length < 2 || !hexColor) {
            return null;
        }
        const map = this.getContrastMap();
        if (!map) {
            return null;
        }

        const { data, width, height, naturalWidth, naturalHeight } = map;

        const segments = [];
        let totalLength = 0;
        const count = isClosed ? points.length : points.length - 1;
        for (let i = 0; i < count; i++) {
            const p1 = points[i];
            const p2 = points[(i + 1) % points.length];
            const dx = p2[0] - p1[0];
            const dy = p2[1] - p1[1];
            const len = Math.hypot(dx, dy);
            if (len > 0) {
                segments.push({ p1, p2, len });
                totalLength += len;
            }
        }
        if (totalLength <= 0 || segments.length === 0) return null;

        const sampleCount = Math.min(30, Math.max(12, Math.round(totalLength / 15)));
        const step = totalLength / sampleCount;

        let currentSegIdx = 0;
        let distInSeg = 0;
        let totalBgLuminance = 0;
        let validSamples = 0;

        for (let s = 0; s < sampleCount; s++) {
            const targetDist = s * step;
            while (currentSegIdx < segments.length && distInSeg + segments[currentSegIdx].len < targetDist) {
                distInSeg += segments[currentSegIdx].len;
                currentSegIdx++;
            }
            if (currentSegIdx >= segments.length) break;

            const seg = segments[currentSegIdx];
            const t = seg.len > 0 ? (targetDist - distInSeg) / seg.len : 0;
            const nx = seg.p1[0] + t * (seg.p2[0] - seg.p1[0]);
            const ny = seg.p1[1] + t * (seg.p2[1] - seg.p1[1]);

            const cx = Math.max(0, Math.min(width - 1, Math.round(nx * (width / naturalWidth))));
            const cy = Math.max(0, Math.min(height - 1, Math.round(ny * (height / naturalHeight))));
            const offset = (cy * width + cx) * 4;

            const r = data[offset];
            const g = data[offset + 1];
            const b = data[offset + 2];
            const lum = this.getRelativeLuminance([r, g, b]);
            totalBgLuminance += lum;
            validSamples++;
        }

        if (validSamples === 0) return null;
        const bgLuminance = totalBgLuminance / validSamples;
        const colorLuminance = this.getRelativeLuminance(hexColor);
        const ratio = this.getContrastRatio(colorLuminance, bgLuminance);
        const roundedRatio = Math.round(ratio * 10) / 10;

        return {
            ratio: roundedRatio,
            bgLuminance,
            colorLuminance,
            isLow: roundedRatio < 3.0
        };
    }

    isContourContrastLow(points, hexColor, isClosed = true) {
        const result = this.evaluateContourContrast(points, hexColor, isClosed);
        return Boolean(result && result.isLow);
    }

    generateRandomContourColor(targetIndex = -1, explicitPoints = null) {
        const currentAnn = this.annotations && targetIndex >= 0 ? this.annotations[targetIndex] : null;
        const currentColor = currentAnn?.color || (targetIndex >= 0 ? this.pickColor(targetIndex) : null);
        const currentHue = currentColor ? this.hexToHue(currentColor) : null;
        const points = explicitPoints || currentAnn?.points;
        const isClosed = currentAnn?.type !== "freehand";

        const otherHues = [];
        if (Array.isArray(this.annotations)) {
            this.annotations.forEach((ann, idx) => {
                if (idx !== targetIndex && ann && ann.color) {
                    const hue = this.hexToHue(ann.color);
                    if (hue !== null) otherHues.push(hue);
                }
            });
        }

        const minAngleStep = 45;
        const maxAngleRange = 360 - 2 * minAngleStep; // 270 degrees of fresh colors

        let bestHue;
        if (currentHue !== null) {
            // Generate candidates guaranteed to differ from current color by at least minAngleStep (45 deg)
            const candidates = [];
            for (let i = 0; i < 20; i++) {
                const candidate = (currentHue + minAngleStep + Math.floor(Math.random() * maxAngleRange)) % 360;
                candidates.push(candidate);
            }

            if (otherHues.length > 0) {
                // Among candidates distinct from current color, pick one that maximizes distance to other contours
                let bestScore = -1;
                bestHue = candidates[0];
                for (const cand of candidates) {
                    let minOtherDiff = 360;
                    for (const h of otherHues) {
                        const diff = Math.abs(cand - h);
                        const circ = Math.min(diff, 360 - diff);
                        if (circ < minOtherDiff) minOtherDiff = circ;
                    }
                    if (minOtherDiff > bestScore) {
                        bestScore = minOtherDiff;
                        bestHue = cand;
                    }
                }
            } else {
                // No other contours: pick a random candidate that distinctly differs from current color
                bestHue = candidates[Math.floor(Math.random() * candidates.length)];
            }
        } else {
            // No current hue available: pick farthest from other contours, or random
            bestHue = Math.floor(Math.random() * 360);
            if (otherHues.length > 0) {
                let maxMinDiff = -1;
                for (let i = 0; i < 24; i++) {
                    const candidate = Math.floor(Math.random() * 360);
                    let minDiff = 360;
                    for (const h of otherHues) {
                        const diff = Math.abs(candidate - h);
                        const circ = Math.min(diff, 360 - diff);
                        if (circ < minDiff) minDiff = circ;
                    }
                    if (minDiff > maxMinDiff) {
                        maxMinDiff = minDiff;
                        bestHue = candidate;
                    }
                }
            }
        }

        const saturation = 85 + Math.floor(Math.random() * 11);
        let lightness = 50 + Math.floor(Math.random() * 6);
        let candidateHex = this.hslToHex(bestHue, saturation, lightness);

        // Check contrast against background image along contour points: discard candidates with CR < 2.5:1
        if (Array.isArray(points) && points.length >= 2) {
            const contrast = this.evaluateContourContrast(points, candidateHex, isClosed);
            if (contrast && contrast.ratio < 2.5) {
                const targetL = contrast.bgLuminance > 0.5 ? 35 : 68;
                const adjustedHex = this.hslToHex(bestHue, saturation, targetL);
                const adjustedContrast = this.evaluateContourContrast(points, adjustedHex, isClosed);
                if (adjustedContrast && adjustedContrast.ratio >= contrast.ratio) {
                    candidateHex = adjustedHex;
                }
            }
        }

        return candidateHex;
    }

    toggleColorPickerPopover(index, triggerEl) {
        if (this.activeColorPickerIndex === index && this.activeColorPickerPopover) {
            this.closeColorPickerPopover();
            return;
        }
        this.openColorPickerPopover(index, triggerEl);
    }

    openColorPickerPopover(index, triggerEl) {
        this.closeColorPickerPopover();

        const ann = this.annotations[index];
        if (!ann) return;

        this.activeColorPickerIndex = index;
        if (triggerEl instanceof HTMLElement) {
            triggerEl.classList.add("is-active");
        }

        const currentColor = ann.color || this.pickColor(index);
        const normCurrentColor = this.normalizeHexColor(currentColor);

        const popover = document.createElement("div");
        popover.className = "annotation-color-picker-popover";
        popover.setAttribute("role", "dialog");
        popover.setAttribute("aria-modal", "false");
        popover.dataset.annotationIndex = String(index);

        // Header
        const header = document.createElement("div");
        header.className = "annotation-color-picker-popover__header";

        const title = document.createElement("span");
        title.className = "annotation-color-picker-popover__title";
        title.textContent = wt("pa.color_palette_title", "Цвет контура");

        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "annotation-color-picker-popover__close";
        closeBtn.title = wt("common.close", "Закрыть");
        closeBtn.setAttribute("aria-label", wt("common.close", "Закрыть"));
        closeBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">close</span>';
        closeBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            this.closeColorPickerPopover();
        });

        header.appendChild(title);
        header.appendChild(closeBtn);
        popover.appendChild(header);

        // Swatches
        const swatchesContainer = document.createElement("div");
        swatchesContainer.className = "annotation-color-picker-popover__swatches";

        const presets = this.getContourPresetColors();
        presets.forEach((presetColor) => {
            const swatch = document.createElement("button");
            swatch.type = "button";
            swatch.className = "annotation-color-picker-popover__swatch";
            swatch.style.backgroundColor = presetColor;
            swatch.title = presetColor;
            swatch.setAttribute("aria-label", presetColor);
            swatch.dataset.color = presetColor;

            const isCurrent = normCurrentColor === this.normalizeHexColor(presetColor);
            if (isCurrent) {
                swatch.classList.add("is-active");
                const check = document.createElement("span");
                check.className = "material-symbols-outlined annotation-color-picker-popover__swatch-check";
                check.textContent = "check";
                check.style.color = this.isLightColor(presetColor) ? "#0f172a" : "#ffffff";
                swatch.appendChild(check);
            }

            swatch.addEventListener("click", (e) => {
                e.stopPropagation();
                this.setAnnotationColor(index, presetColor);
                this.updateColorPickerActiveSwatch(presetColor);
                this.updateColorPickerContrastWarning(index, presetColor);
            });

            swatchesContainer.appendChild(swatch);
        });
        popover.appendChild(swatchesContainer);

        // Contrast warning container
        const warningContainer = document.createElement("div");
        warningContainer.className = "annotation-color-picker-popover__contrast-warning hidden";
        popover.appendChild(warningContainer);

        // Footer with Random & Custom Color buttons
        const footer = document.createElement("div");
        footer.className = "annotation-color-picker-popover__footer";

        // Random button
        const randomBtn = document.createElement("button");
        randomBtn.type = "button";
        randomBtn.className = "annotation-color-picker-popover__btn random-color-btn";
        randomBtn.title = wt("pa.random_color", "Случайный");
        randomBtn.innerHTML = `<span class="material-symbols-outlined text-[16px]">casino</span><span>${wt("pa.random_color", "Случайный")}</span>`;
        randomBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            const randomColor = this.generateRandomContourColor(index);
            this.setAnnotationColor(index, randomColor);
            this.updateColorPickerActiveSwatch(randomColor);
            this.updateColorPickerContrastWarning(index, randomColor);
        });

        // Custom color input button
        const customColorBtn = document.createElement("button");
        customColorBtn.type = "button";
        customColorBtn.className = "annotation-color-picker-popover__btn custom-color-btn";
        customColorBtn.title = wt("pa.custom_color", "Свой цвет");

        const nativeInput = document.createElement("input");
        nativeInput.type = "color";
        nativeInput.className = "annotation-color-picker-popover__native-input";
        nativeInput.value = (/^#[0-9a-f]{6}$/i.test(normCurrentColor) ? normCurrentColor : "#3b82f6");
        nativeInput.addEventListener("input", (e) => {
            const chosen = e.target.value;
            this.setAnnotationColor(index, chosen);
            this.updateColorPickerActiveSwatch(chosen);
            this.updateColorPickerContrastWarning(index, chosen);
        });
        nativeInput.addEventListener("change", (e) => {
            const chosen = e.target.value;
            this.setAnnotationColor(index, chosen);
            this.updateColorPickerActiveSwatch(chosen);
            this.updateColorPickerContrastWarning(index, chosen);
        });

        customColorBtn.innerHTML = `<span class="material-symbols-outlined text-[16px]">palette</span><span>${wt("pa.custom_color", "Свой цвет")}</span>`;
        customColorBtn.appendChild(nativeInput);
        customColorBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            nativeInput.click();
        });

        footer.appendChild(randomBtn);
        footer.appendChild(customColorBtn);
        popover.appendChild(footer);

        document.body.appendChild(popover);
        this.activeColorPickerPopover = popover;

        this.updateColorPickerContrastWarning(index, normCurrentColor);

        // Position popover
        if (triggerEl instanceof HTMLElement) {
            this.positionColorPickerPopover(triggerEl, popover);
        }

        // Attach dismiss handlers
        const onPointerDown = (event) => {
            if (
                this.activeColorPickerPopover &&
                !this.activeColorPickerPopover.contains(event.target) &&
                !(triggerEl instanceof HTMLElement && triggerEl.contains(event.target))
            ) {
                this.closeColorPickerPopover();
            }
        };

        const onKeyDown = (event) => {
            if (event.key === "Escape") {
                event.stopPropagation();
                this.closeColorPickerPopover();
            }
        };

        const onReposition = () => {
            if (this.activeColorPickerPopover && triggerEl instanceof HTMLElement && triggerEl.isConnected) {
                this.positionColorPickerPopover(triggerEl, this.activeColorPickerPopover);
            } else if (this.activeColorPickerPopover) {
                this.closeColorPickerPopover();
            }
        };

        this.colorPickerDismissHandlers = { onPointerDown, onKeyDown, onReposition };
        document.addEventListener("pointerdown", onPointerDown, true);
        document.addEventListener("keydown", onKeyDown, true);
        window.addEventListener("resize", onReposition);
        window.addEventListener("scroll", onReposition, true);
    }

    positionColorPickerPopover(triggerEl, popover) {
        if (!triggerEl || !popover) return;
        const rect = triggerEl.getBoundingClientRect();
        const popoverRect = popover.getBoundingClientRect();
        const margin = 8;
        const gap = 6;

        let left = rect.left + (rect.width / 2) - (popoverRect.width / 2);
        left = Math.max(margin, Math.min(left, window.innerWidth - popoverRect.width - margin));

        let top = rect.bottom + gap;
        if (top + popoverRect.height > window.innerHeight - margin) {
            const topAbove = rect.top - popoverRect.height - gap;
            if (topAbove >= margin) {
                top = topAbove;
            } else {
                top = Math.max(margin, window.innerHeight - popoverRect.height - margin);
            }
        }

        popover.style.left = `${Math.round(left)}px`;
        popover.style.top = `${Math.round(top)}px`;
    }

    updateColorPickerActiveSwatch(newColor) {
        if (!this.activeColorPickerPopover) return;
        const norm = this.normalizeHexColor(newColor);
        const swatches = this.activeColorPickerPopover.querySelectorAll(".annotation-color-picker-popover__swatch");
        swatches.forEach(swatch => {
            const swatchNorm = this.normalizeHexColor(swatch.dataset.color);
            const isActive = swatchNorm === norm;
            swatch.classList.toggle("is-active", isActive);
            const existingCheck = swatch.querySelector(".annotation-color-picker-popover__swatch-check");
            if (isActive && !existingCheck) {
                const check = document.createElement("span");
                check.className = "material-symbols-outlined annotation-color-picker-popover__swatch-check";
                check.textContent = "check";
                check.style.color = this.isLightColor(swatch.dataset.color) ? "#0f172a" : "#ffffff";
                swatch.appendChild(check);
            } else if (!isActive && existingCheck) {
                existingCheck.remove();
            }
        });

        const nativeInput = this.activeColorPickerPopover.querySelector(".annotation-color-picker-popover__native-input");
        if (nativeInput && /^#[0-9a-f]{6}$/i.test(norm)) {
            nativeInput.value = norm;
        }
    }

    updateColorPickerContrastWarning(index, currentColor) {
        if (!this.activeColorPickerPopover) return;
        const warningEl = this.activeColorPickerPopover.querySelector(".annotation-color-picker-popover__contrast-warning");
        const ann = this.annotations && this.annotations[index];
        const points = ann?.points;

        if (!points || points.length < 2) {
            if (warningEl) {
                warningEl.classList.add("hidden");
                warningEl.innerHTML = "";
            }
            return;
        }

        const isClosed = ann.type !== "freehand";
        const contrast = this.evaluateContourContrast(points, currentColor, isClosed);
        if (!contrast || !contrast.isLow) {
            if (warningEl) {
                warningEl.classList.add("hidden");
                warningEl.innerHTML = "";
                const trigger = this.annotationList?.querySelector?.(`.color-picker-trigger[data-annotation-index="${index}"]`);
                if (trigger instanceof HTMLElement) {
                    this.positionColorPickerPopover(trigger, this.activeColorPickerPopover);
                }
            }
            return;
        }

        if (!warningEl) return;

        const warningMsg = wt(
            "pa.contrast_warning_low",
            "Низкий контраст с фоном (~{ratio}:1). Контур может сливаться с изображением."
        ).replace("{ratio}", contrast.ratio);

        warningEl.classList.remove("hidden");
        warningEl.innerHTML = `
            <div class="annotation-color-picker-popover__contrast-text">
                <span class="material-symbols-outlined annotation-color-picker-popover__contrast-icon">warning</span>
                <span>${warningMsg}</span>
            </div>
            <div class="annotation-color-picker-popover__contrast-actions">
                <button type="button" class="annotation-color-picker-popover__contrast-btn contrast-lighten-btn">
                    ${wt("pa.contrast_action_lighten", "Осветлить")}
                </button>
                <button type="button" class="annotation-color-picker-popover__contrast-btn contrast-darken-btn">
                    ${wt("pa.contrast_action_darken", "Затемнить")}
                </button>
            </div>
        `;

        const lightenBtn = warningEl.querySelector(".contrast-lighten-btn");
        lightenBtn?.addEventListener("click", (e) => {
            e.stopPropagation();
            const adjusted = this.adjustColorLightness(currentColor, 1);
            this.setAnnotationColor(index, adjusted);
            this.updateColorPickerActiveSwatch(adjusted);
            this.updateColorPickerContrastWarning(index, adjusted);
        });

        const darkenBtn = warningEl.querySelector(".contrast-darken-btn");
        darkenBtn?.addEventListener("click", (e) => {
            e.stopPropagation();
            const adjusted = this.adjustColorLightness(currentColor, -1);
            this.setAnnotationColor(index, adjusted);
            this.updateColorPickerActiveSwatch(adjusted);
            this.updateColorPickerContrastWarning(index, adjusted);
        });

        const trigger = this.annotationList?.querySelector?.(`.color-picker-trigger[data-annotation-index="${index}"]`);
        if (trigger instanceof HTMLElement) {
            this.positionColorPickerPopover(trigger, this.activeColorPickerPopover);
        }
    }

    setAnnotationColor(index, newColor) {
        const ann = this.annotations[index];
        if (!ann) return;
        const normalizedColor = this.normalizeHexColor(newColor) || newColor;
        ann.color = normalizedColor;

        const trigger = this.annotationList?.querySelector?.(`.color-picker-trigger[data-annotation-index="${index}"]`);
        if (trigger instanceof HTMLElement) {
            trigger.style.backgroundColor = normalizedColor;
        }

        this.renderAnnotations();
        this.markUnsaved();

        if (typeof this.saveStateToHistory === "function") {
            this.saveStateToHistory();
        }
    }

    closeColorPickerPopover() {
        if (this.colorPickerDismissHandlers) {
            document.removeEventListener("pointerdown", this.colorPickerDismissHandlers.onPointerDown, true);
            document.removeEventListener("keydown", this.colorPickerDismissHandlers.onKeyDown, true);
            window.removeEventListener("resize", this.colorPickerDismissHandlers.onReposition);
            window.removeEventListener("scroll", this.colorPickerDismissHandlers.onReposition, true);
            this.colorPickerDismissHandlers = null;
        }

        if (this.activeColorPickerPopover) {
            this.activeColorPickerPopover.remove();
            this.activeColorPickerPopover = null;
        }

        if (this.annotationList) {
            this.annotationList.querySelectorAll(".color-picker-trigger.is-active").forEach(el => {
                el.classList.remove("is-active");
            });
        }

        this.activeColorPickerIndex = -1;
    }

    normalizeImageReference(raw) {
        if (!raw && raw !== 0) return null;

        if (typeof raw === "string") {
            const value = raw.trim();
            if (!value) return null;
            if (value.startsWith("/api/assets/") || /^(https?:|data:)/i.test(value)) {
                return { path: null, asset_id: null, asset_url: value };
            }
            return { path: value, asset_id: null, asset_url: null };
        }

        if (typeof raw !== "object") return null;

        const nested = raw.image && typeof raw.image === "object" ? raw.image : null;
        const path = String(
            raw.path ??
            raw.image_path ??
            (typeof raw.image === "string" ? raw.image : null) ??
            raw.src ??
            nested?.path ??
            nested?.image_path ??
            nested?.src ??
            ""
        ).trim();
        const asset_id = String(
            raw.asset_id ??
            raw.image_asset_id ??
            nested?.asset_id ??
            nested?.image_asset_id ??
            ""
        ).trim();
        const asset_url = String(
            raw.asset_url ??
            raw.image_asset_url ??
            raw.image_url ??
            raw.url ??
            nested?.asset_url ??
            nested?.image_asset_url ??
            nested?.image_url ??
            nested?.url ??
            ""
        ).trim();

        if (!path && !asset_id && !asset_url) return null;
        return {
            path: path || null,
            asset_id: asset_id || null,
            asset_url: asset_url || null,
        };
    }

    serializeImageReference(raw) {
        const normalized = this.normalizeImageReference(raw);
        if (!normalized) return null;

        if (normalized.asset_id || normalized.asset_url) {
            const payload = {};
            if (normalized.path) payload.path = normalized.path;
            if (normalized.asset_id) payload.asset_id = normalized.asset_id;
            if (normalized.asset_url) payload.asset_url = normalized.asset_url;
            return payload;
        }

        return normalized.path || null;
    }

    resolveLocalImagePreviewSrc(raw) {
        const normalized = this.normalizeImageReference(raw);
        if (!normalized) return "";
        if (normalized.asset_url) return normalized.asset_url;
        if (normalized.asset_id) {
            return `/api/assets/${encodeURIComponent(normalized.asset_id)}/content`;
        }
        const path = normalized.path || "";
        if (!path) return "";
        if (/^(https?:|data:)/i.test(path) || path.startsWith("/")) return path;
        return `/api/local-image?path=${encodeURIComponent(path)}`;
    }

    resolveEditorImagePreviewSrc(raw) {
        const normalized = this.normalizeImageReference(raw);
        if (!normalized) return "";
        if (normalized.asset_url) return normalized.asset_url;
        if (normalized.asset_id) {
            return `/api/editor/image?asset_id=${encodeURIComponent(normalized.asset_id)}`;
        }
        const path = normalized.path || "";
        if (!path) return "";
        if (/^(https?:|data:)/i.test(path) || path.startsWith("/api/")) return path;
        if (path.startsWith("/")) return path;
        const params = new URLSearchParams();
        params.set("path", path);
        if (this.moduleId) params.set("module", this.moduleId);
        if (this.topicId) params.set("topic", this.topicId);
        if (this.taskId) params.set("task", this.taskId);
        return `/api/editor/image?${params.toString()}`;
    }

    // ---------------------------------------------------------------------
    // Additional info helpers
    // ---------------------------------------------------------------------
    normalizeAdditionalInfo(raw, options = {}) {
        const { preserveEmptyType = false } = options;
        const empty = { type: "none", text: "", images: [] };
        if (!raw || typeof raw !== "object") return empty;

        let type = typeof raw.type === "string" ? raw.type.toLowerCase().trim() : "";
        if (!["none", "text", "image", "combined"].includes(type)) {
            type = "";
        }

        const textCandidates = [];
        if (typeof raw.text === "string") textCandidates.push(raw.text);
        if (typeof raw.content === "string") textCandidates.push(raw.content);
        const text = (textCandidates.find((v) => v && v.trim().length) || "").trim();

        const imageCandidates = [];
        const pushImage = (value) => {
            const serialized = this.serializeImageReference(value);
            if (!serialized) return;
            imageCandidates.push(serialized);
        };
        if (Array.isArray(raw.images)) raw.images.forEach(pushImage);
        if (raw.image) pushImage(raw.image);
        if (
            typeof raw.content === "string" &&
            (!raw.type || raw.type === "image" || raw.type === "combined")
        ) {
            pushImage(raw.content);
        }
        const uniqueImages = [];
        const seen = new Set();
        imageCandidates.forEach((img) => {
            const ref = this.normalizeImageReference(img);
            const key = ref
                ? `${ref.asset_url || ""}::${ref.asset_id || ""}::${ref.path || ""}`
                : String(img);
            if (seen.has(key)) return;
            seen.add(key);
            uniqueImages.push(img);
        });
        const images = uniqueImages.slice(0, this.maxAdditionalImages || 3);

        if (!type) {
            if (text && images.length) type = "combined";
            else if (images.length) type = "image";
            else if (text) type = "text";
            else type = "none";
        }

        if (!preserveEmptyType) {
            if (type === "text" && !text) return empty;
            if (type === "image" && !images.length) return empty;
            if (type === "combined" && !text && !images.length) return empty;
        }

        return { type, text, images };
    }

    serializeAdditionalInfo(source = this.additionalInfo) {
        if (this.additionalInfoToggleCheckbox && !this.additionalInfoSectionOpen) {
            return null;
        }
        const normalized = this.normalizeAdditionalInfo(source);
        if (!normalized || normalized.type === "none") return null;

        const payload = { type: normalized.type };
        if (normalized.type === "text") {
            payload.text = normalized.text;
        } else if (normalized.type === "image") {
            payload.images = normalized.images.slice(0, this.maxAdditionalImages || 3);
        } else if (normalized.type === "combined") {
            if (normalized.text) payload.text = normalized.text;
            if (normalized.images.length) payload.images = normalized.images.slice(0, this.maxAdditionalImages || 3);
        }
        return payload;
    }

    buildLiveAdditionalInfoState() {
        const live = this.normalizeAdditionalInfo(this.additionalInfo, { preserveEmptyType: true });

        if (this.additionalTypeSelect) {
            const value = String(this.additionalTypeSelect.value || "none").toLowerCase();
            live.type = ["none", "text", "image", "combined"].includes(value) ? value : "none";
        }

        if (this.additionalTextArea && (live.type === "text" || live.type === "combined")) {
            live.text = String(this.additionalTextArea.value || "");
        }

        if (live.type === "none") {
            live.text = "";
            live.images = [];
        } else if (live.type === "text") {
            live.images = [];
        } else if (live.type === "image") {
            live.text = "";
        }

        return this.normalizeAdditionalInfo(live, { preserveEmptyType: true });
    }

    // Legacy helper stubs to unblock error_detection flow
    getTaskContentForSave() {
        return this.ensureTaskContentObject();
    }

    buildLiveSettingsSnapshot() {
        const sourceSettings = this.task?.task_data?.settings;
        const snapshot =
            sourceSettings && typeof sourceSettings === "object"
                ? JSON.parse(JSON.stringify(sourceSettings))
                : {};

        if (this.isErrorDetectionTask()) {
            delete snapshot.success_threshold;
            delete snapshot.allowed_difficulties;
            delete snapshot.available_difficulties;
            return snapshot;
        }

        const rawThreshold = this.requiredCorrectInput
            ? parseInt(this.requiredCorrectInput.value, 10)
            : Number(
                this.task?.task_data?.settings?.success_threshold ??
                this.task?.task_data?.content?.required_correct
            );

        if (Number.isFinite(rawThreshold) && rawThreshold >= 1) {
            snapshot.success_threshold = rawThreshold;
            snapshot.manual_success_threshold = Boolean(this.requiredCorrectManuallySet);
        } else {
            delete snapshot.success_threshold;
            delete snapshot.manual_success_threshold;
        }

        return snapshot;
    }

    getTaskSettingsForSave() {
        return this.buildLiveSettingsSnapshot();
    }

    renderAdditionalInfo() {
        if (!this.additionalTypeSelect) return;

        const normalized = this.normalizeAdditionalInfo(this.additionalInfo, { preserveEmptyType: true });
        this.additionalInfo = normalized;

        this.additionalTypeSelect.value = normalized.type;
        if (this.additionalTextArea) {
            this.additionalTextArea.value = normalized.text || "";
        }

        const showText = normalized.type === "text" || normalized.type === "combined";
        const showImages = normalized.type === "image" || normalized.type === "combined";

        if (this.additionalTextGroup) {
            this.additionalTextGroup.classList.toggle("hidden", !showText);
        }
        if (this.additionalImagesGroup) {
            this.additionalImagesGroup.classList.toggle("hidden", !showImages);
        }

        if (this.additionalImagesGrid) {
            this.additionalImagesGrid.innerHTML = "";
            const images = Array.isArray(normalized.images) ? normalized.images : [];
            images.forEach((imageRef, idx) => {
                const previewSrc = this.resolveLocalImagePreviewSrc(imageRef);
                if (!previewSrc) return;
                const card = document.createElement("div");
                card.className = "group relative h-20 rounded-lg border border-border-subtle bg-surface-2 overflow-hidden";

                const previewBtn = document.createElement("button");
                previewBtn.type = "button";
                previewBtn.className = "h-full w-full";
                const img = document.createElement("img");
                img.src = previewSrc;
                img.alt = `additional-${idx + 1}`;
                img.className = "h-full w-full object-cover";
                previewBtn.appendChild(img);
                previewBtn.addEventListener("click", () => this.showImagePreview(img.src));

                const removeBtn = document.createElement("button");
                removeBtn.type = "button";
                removeBtn.className = "absolute top-1 right-1 hidden group-hover:flex items-center justify-center rounded-full bg-scrim text-white w-6 h-6";
                removeBtn.textContent = "x";
                removeBtn.addEventListener("click", (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    this.additionalInfo.images = (this.additionalInfo.images || []).filter((_, imageIdx) => imageIdx !== idx);
                    this.additionalInfoDirty = true;
                    this.markUnsaved();
                    this.renderAdditionalInfo();
                });

                card.appendChild(previewBtn);
                card.appendChild(removeBtn);
                this.additionalImagesGrid.appendChild(card);
            });
        }

        const imagesCount = Array.isArray(normalized.images) ? normalized.images.length : 0;
        if (this.additionalImagesEmpty) {
            this.additionalImagesEmpty.classList.toggle("hidden", imagesCount > 0);
        }
        if (this.additionalAddImageBtn) {
            const canAdd = imagesCount < (this.maxAdditionalImages || 3);
            this.additionalAddImageBtn.disabled = !canAdd;
            this.additionalAddImageBtn.classList.toggle("opacity-50", !canAdd);
            this.additionalAddImageBtn.classList.toggle("pointer-events-none", !canAdd);
        }
    }

    handleAdditionalTypeChange(event) {
        const value = String(event?.target?.value || "none").toLowerCase();
        const nextType = ["none", "text", "image", "combined"].includes(value) ? value : "none";
        this.additionalInfo.type = nextType;
        if (nextType === "none") {
            this.additionalInfo.text = "";
            this.additionalInfo.images = [];
        }
        if (nextType === "text") {
            this.additionalInfo.images = [];
        }
        if (nextType === "image") {
            this.additionalInfo.text = "";
        }
        this.additionalInfoDirty = true;
        this.markUnsaved();
        this.renderAdditionalInfo();
    }

    handleAdditionalTextInput(event) {
        this.additionalInfo.text = String(event?.target?.value || "");
        this.additionalInfoDirty = true;
        this.markUnsaved();
    }

    handleAdditionalAddImage() {
        if (!this.additionalImageInput) return;
        this.additionalImageInput.click();
    }

    async handleAdditionalImageUpload(event) {
        const file = event?.target?.files?.[0];
        if (!file || !this.task) return;

        const currentImages = Array.isArray(this.additionalInfo.images) ? this.additionalInfo.images : [];
        if (currentImages.length >= (this.maxAdditionalImages || 3)) {
            event.target.value = "";
            return;
        }

        const formData = new FormData();
        formData.append("file", file);
        formData.append("module", this.moduleId || this.task.task_data?.meta?.module || "");
        formData.append("topic", this.topicId || this.task.task_data?.meta?.topic || "");
        formData.append("task", this.taskId || this.task.metadata?.id || this.task.task_data?.meta?.id || "");

        try {
            const response = await fetch("/api/editor/upload-image", {
                method: "POST",
                body: formData
            });
            if (response.status === 413) {
                this.showToast(wt("editor_base.error_request_too_large", "Размер файла слишком велик. Пожалуйста, выберите файл меньшего размера."), "error");
                return;
            }
            if (response.ok === false) {
                this.showToast(`${wt('ce.k004', 'Ошибка загрузки дополнительного изображения: ')}${response.statusText || 'Unknown error'}`, "error");
                return;
            }
            const data = await response.json();
            if (!data?.ok || (!data?.path && !data?.asset_id && !data?.asset_url)) {
                this.showToast(`${wt('ce.k004', 'Ошибка загрузки дополнительного изображения: ')}${data?.error || "upload_failed"}`, "error");
                return;
            }

            const nextImageRef = this.serializeImageReference({
                path: data.path,
                asset_id: data.asset_id,
                asset_url: data.asset_url,
            });
            if (!nextImageRef) {
                this.showToast(wt("ce.k005", "Не удалось подготовить ссылку на изображение."), "error");
                return;
            }
            this.additionalInfo.images = [...currentImages, nextImageRef].slice(0, this.maxAdditionalImages || 3);
            if (this.additionalInfo.type === "none") {
                this.additionalInfo.type = "image";
            } else if (this.additionalInfo.type === "text") {
                this.additionalInfo.type = "combined";
            }
            this.additionalInfoDirty = true;
            this.markUnsaved();
            this.renderAdditionalInfo();
        } catch (error) {
            console.error("Failed to upload additional image:", error);
            this.showToast(wt("ce.k006", "Ошибка при загрузке дополнительного изображения."), "error");
        } finally {
            event.target.value = "";
        }
    }

    showImagePreview(src) {
        if (!this.imagePreviewModal || !this.imagePreviewImg) return;
        this.imagePreviewImg.src = src || "";
        this.imagePreviewModal.classList.remove("hidden");
    }

    hideImagePreview() {
        if (!this.imagePreviewModal || !this.imagePreviewImg) return;
        this.imagePreviewModal.classList.add("hidden");
        this.imagePreviewImg.src = "";
    }

    detectTaskType() {
        const candidate =
            this.task?.task_data?.type ||
            this.task?.task_data?.task_type ||
            this.task?.task_type ||
            this.task?.type ||
            "click";
        this.taskType = candidate;
        this.isDrawTask = candidate === "draw" || candidate === "draw_task";
        if (window.OnboardingTour && typeof window.OnboardingTour.refreshHelpButtons === "function") {
            window.OnboardingTour.refreshHelpButtons();
        }
    }

    resetVertexEditingState() {
        this.selectedVertex = null;
        this.draggingVertex = null;
        this.vertexDragMoved = false;
    }

    isClickOnboardingPreview() {
        const params = new URLSearchParams(window.location.search || "");
        const previewTourId = params.get("onboarding_preview") || params.get("onboarding_tour") || "";
        return previewTourId === "click-editor-authoring"
            || previewTourId === "draw-editor-authoring"
            || previewTourId === "click-editor-errors-authoring"
            || previewTourId === "click-editor-errors-texts-authoring";
    }

    getOnboardingPreviewTourId() {
        const params = new URLSearchParams(window.location.search || "");
        return params.get("onboarding_preview") || params.get("onboarding_tour") || "";
    }

    getAuthoringOnboardingTourId() {
        const previewTourId = this.getOnboardingPreviewTourId();
        if (previewTourId === "draw-editor-authoring" || previewTourId === "click-editor-authoring") {
            return previewTourId;
        }

        const params = new URLSearchParams(window.location.search || "");
        const candidate = String(
            this.task?.task_data?.type ||
            this.task?.task_data?.task_type ||
            this.task?.task_type ||
            this.task?.type ||
            this.taskTypeParam ||
            params.get("task_type") ||
            this.taskType ||
            ""
        ).trim();
        return candidate === "draw" || candidate === "draw_task" || this.isDrawTask
            ? "draw-editor-authoring"
            : "click-editor-authoring";
    }

    setupAuthoringOnboardingHelp() {
        window.ACTRA_ONBOARDING_HELP = {
            mode: "direct",
            getTourId: () => this.getAuthoringOnboardingTourId()
        };
        if (window.OnboardingTour && typeof window.OnboardingTour.refreshHelpButtons === "function") {
            window.OnboardingTour.refreshHelpButtons();
        }
        if (
            !this.isClickOnboardingPreview()
            && window.OnboardingTour
            && typeof window.OnboardingTour.startIfUnseen === "function"
        ) {
            window.setTimeout(() => {
                window.OnboardingTour.startIfUnseen(this.getAuthoringOnboardingTourId());
            }, 900);
        }
    }

    createClickOnboardingPreviewTask() {
        const svg = `
            <svg xmlns="http://www.w3.org/2000/svg" width="920" height="560" viewBox="0 0 920 560">
                <defs>
                    <linearGradient id="bg" x1="0" x2="1" y1="0" y2="1">
                        <stop offset="0" stop-color="#f8fafc"/>
                        <stop offset="1" stop-color="#dbeafe"/>
                    </linearGradient>
                    <radialGradient id="scan" cx="50%" cy="45%" r="65%">
                        <stop offset="0" stop-color="#ffffff"/>
                        <stop offset="0.58" stop-color="#cbd5e1"/>
                        <stop offset="1" stop-color="#64748b"/>
                    </radialGradient>
                </defs>
                <rect width="920" height="560" rx="28" fill="url(#bg)"/>
                <rect x="42" y="38" width="836" height="484" rx="22" fill="#e2e8f0" stroke="#94a3b8" stroke-width="2"/>
                <ellipse cx="460" cy="280" rx="300" ry="188" fill="url(#scan)" opacity="0.92"/>
                <path d="M260 276 C302 198 396 156 488 176 C575 194 642 255 661 336 C603 314 540 306 477 322 C394 343 324 326 260 276Z" fill="#94a3b8" opacity="0.65"/>
                <circle cx="395" cy="244" r="38" fill="#f87171" opacity="0.34"/>
                <circle cx="548" cy="318" r="42" fill="#22c55e" opacity="0.32"/>
                <path d="M190 116 H730" stroke="#cbd5e1" stroke-width="14" stroke-linecap="round" opacity="0.8"/>
                <path d="M176 444 H756" stroke="#cbd5e1" stroke-width="12" stroke-linecap="round" opacity="0.72"/>
            </svg>
        `;
        const image = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
        return {
            metadata: {
                id: "click-onboarding-preview",
                name: wt("editor_base.demo.click_title", "Демо Click-задание")
            },
            task_data: {
                id: "click-onboarding-preview",
                type: "click",
                name: wt("editor_base.demo.click_title", "Демо Click-задание"),
                meta: {
                    id: "click-onboarding-preview",
                    module: "onboarding-preview",
                    topic: "click",
                    title: wt("editor_base.demo.click_title", "Демо Click-задание")
                },
                content: {
                    prompt: wt("click_editor.demo.click_prompt", "Отметьте на изображении области, которые пользователь должен найти кликом."),
                    choice_prompt: wt("click_editor.demo.click_choice_prompt", "Выберите область на изображении."),
                    image: { asset_url: image },
                    required_correct: 1,
                    annotations: [
                        {
                            type: "polygon",
                            label: wt("editor_base.demo.region_1", "Область 1"),
                            color: "#ef4444",
                            labelVisible: true,
                            points: [[350, 208], [425, 190], [466, 236], [434, 294], [360, 284]]
                        },
                        {
                            type: "polygon",
                            label: wt("editor_base.demo.region_2", "Область 2"),
                            color: "#22c55e",
                            labelVisible: true,
                            points: [[512, 284], [578, 274], [610, 326], [568, 374], [506, 350]]
                        },
                        {
                            type: "freehand",
                            label: wt("editor_base.demo.contour", "Контур"),
                            color: "#8b5cf6",
                            labelVisible: true,
                            points: [[696, 166], [725, 194], [746, 224], [758, 254], [760, 282], [755, 314], [742, 346], [720, 378], [686, 410], [638, 440]]
                        }
                    ],
                    additionalInfo: {
                        type: "text",
                        text: wt("editor_base.demo.context", "Дополнительный контекст можно оставить здесь.")
                    }
                },
                settings: {
                    success_threshold: 1
                }
            }
        };
    }

    createDrawOnboardingPreviewTask() {
        const task = this.createClickOnboardingPreviewTask();
        task.metadata.id = "draw-onboarding-preview";
        task.metadata.name = wt("editor_base.demo.draw_title", "Демо задание «Рисование»");
        task.task_data.id = "draw-onboarding-preview";
        task.task_data.type = "draw";
        task.task_data.name = wt("editor_base.demo.draw_title", "Демо задание «Рисование»");
        task.task_data.meta.id = "draw-onboarding-preview";
        task.task_data.meta.topic = "draw";
        task.task_data.meta.title = wt("editor_base.demo.draw_title", "Демо задание «Рисование»");
        task.task_data.content.prompt = wt("click_editor.demo.draw_prompt", "Найдите красный и зелёный круги, а также отметьте правый контур овала.");
        task.task_data.content.choice_prompt = "";
        task.task_data.content.required_correct = 2;
        task.task_data.settings.success_threshold = 2;
        task.task_data.content.annotations = [
            {
                type: "polygon",
                label: wt("editor_base.demo.region_1", "Область 1"),
                color: "#ef4444",
                labelVisible: true,
                points: [[350, 208], [425, 190], [466, 236], [434, 294], [360, 284]]
            },
            {
                type: "polygon",
                label: wt("editor_base.demo.region_2", "Область 2"),
                color: "#22c55e",
                labelVisible: true,
                points: [[512, 284], [578, 274], [610, 326], [568, 374], [506, 350]]
            },
            {
                type: "freehand",
                label: wt("editor_base.demo.freehand_contour", "Свободный контур"),
                color: "#8b5cf6",
                labelVisible: true,
                points: [[696, 166], [725, 194], [746, 224], [758, 254], [760, 282], [755, 314], [742, 346], [720, 378], [686, 410], [638, 440]]
            }
        ];
        task.task_data.content.additionalInfo = {
            type: "text",
            text: wt("click_editor.demo.draw_context", "Здесь можно оставить контекст, который поможет автору точнее разметить изображение.")
        };
        return task;
    }


    getClickEditorOnboardingErrorsConfig() {
        return {
            tourId: "click-editor-errors-authoring",
            buttonSelector: '[data-onboarding-target="click-errors-mode-button"]',
            markerSelector: '.click-editor-onboarding-errors-marker',
            markerClass: 'click-editor-onboarding-errors-marker',
            datasetKey: 'onboardingErrorsTour',
            title: wt('ce.k007', 'Показать обучение по режиму ошибок'),
            calloutTitles: [wt('ce.k008', 'Режим ошибок'), wt('ce.k009', 'Текст с ошибками'), wt('ce.k010', 'Отметить ошибку'), wt('ce.k011', 'Условие прохождения')]
        };
    }

    removeClickEditorOnboardingErrorsMarker() {
        window.clearTimeout(this.clickEditorOnboardingErrorsMarkerTimer);
        this.clickEditorOnboardingErrorsMarkerTimer = 0;
        document.querySelectorAll(this.getClickEditorOnboardingErrorsConfig().markerSelector).forEach((node) => node.remove());
    }

    positionClickEditorOnboardingErrorsMarker() {
        const config = this.getClickEditorOnboardingErrorsConfig();
        const marker = document.querySelector(config.markerSelector);
        const button = marker?.__clickEditorErrorsButton || document.querySelector(config.buttonSelector);
        if (!marker || !button?.isConnected) return false;

        const rect = button.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) {
            marker.classList.remove("is-positioned", "is-visible");
            return false;
        }

        const markerSize = marker.offsetWidth || 24;
        const margin = 12;
        const left = Math.max(
            margin,
            Math.min(window.innerWidth - markerSize - margin, rect.left + (rect.width - markerSize) / 2)
        );
        const top = Math.max(
            margin,
            Math.min(window.innerHeight - markerSize - margin, rect.bottom + 5)
        );
        marker.style.left = `${left}px`;
        marker.style.top = `${top}px`;
        marker.classList.add("is-positioned");
        return true;
    }

    cloneClickEditorOnboardingSnapshotValue(value) {
        if (value == null) return value;
        try {
            return JSON.parse(JSON.stringify(value));
        } catch (_) {
            return value;
        }
    }

    async applyClickEditorOnboardingDemoState(tourId) {
        const normalizedTourId = String(tourId || this.getAuthoringOnboardingTourId() || "").trim();
        if (normalizedTourId !== "click-editor-authoring" && normalizedTourId !== "draw-editor-authoring") return;

        if (!this.clickEditorOnboardingDemoSnapshot && !this.isClickOnboardingPreview() && this.task?.task_data) {
            this.clickEditorOnboardingDemoSnapshot = {
                task: this.cloneClickEditorOnboardingSnapshotValue(this.task),
                state: this.captureState(),
                hasPersistedTask: this.hasPersistedTask,
                hasUnsavedChanges: this.hasUnsavedChanges,
                additionalInfoDirty: this.additionalInfoDirty,
                initialTaskSnapshot: this.initialTaskSnapshot,
                currentMode: this.currentMode,
                currentSubtaskMode: this.currentSubtaskMode,
                taskType: this.taskType,
                isDrawTask: this.isDrawTask,
            };
        }

        this.clickEditorOnboardingDemoActive = true;
        const demoTask = normalizedTourId === "draw-editor-authoring"
            ? this.createDrawOnboardingPreviewTask()
            : this.createClickOnboardingPreviewTask();
        await this.hydrateTask(demoTask, {
            persisted: false,
            skipAutosave: true
        });
        await this.setModeToggleActive("text");
        this.recalculateImageMetrics(true);
        this.centerImageInContainer();
        this.renderAnnotations();
    }

    restoreClickEditorOnboardingDemoState() {
        const snapshot = this.clickEditorOnboardingDemoSnapshot;
        this.clickEditorOnboardingDemoSnapshot = null;
        this.clickEditorOnboardingDemoActive = false;
        if (!snapshot?.task) return;

        this.task = this.cloneClickEditorOnboardingSnapshotValue(snapshot.task);
        this.hasPersistedTask = Boolean(snapshot.hasPersistedTask);
        this.taskType = snapshot.taskType || this.taskType;
        this.isDrawTask = Boolean(snapshot.isDrawTask);
        this.restoreState(this.cloneClickEditorOnboardingSnapshotValue(snapshot.state), { markUnsaved: false });
        this.currentMode = snapshot.currentMode || this.currentMode;
        this.currentSubtaskMode = snapshot.currentSubtaskMode || this.currentSubtaskMode;
        this.additionalInfoDirty = Boolean(snapshot.additionalInfoDirty);
        this.initialTaskSnapshot = snapshot.initialTaskSnapshot;
        this.hasUnsavedChanges = Boolean(snapshot.hasUnsavedChanges);
        this.updateSaveStatus(false);
        window.requestAnimationFrame(() => {
            void this.setModeToggleActive(this.currentMode || "text").then(() => {
                if (this.currentSubtaskMode) {
                    this.updateSubtaskButtons();
                    this.updateErrorsSubpaneVisibility();
                }
                this.updateSaveStatus(false);
            });
        });
    }

    captureClickEditorOnboardingErrorsSnapshot() {
        if (this.clickEditorOnboardingErrorsSnapshot || !this.task) return;
        this.clickEditorOnboardingErrorsSnapshot = {
            state: this.captureState(),
            hasUnsavedChanges: this.hasUnsavedChanges,
            additionalInfoDirty: this.additionalInfoDirty,
            initialTaskSnapshot: this.initialTaskSnapshot,
            currentMode: this.currentMode,
            currentSubtaskMode: this.currentSubtaskMode,
            errorsModePaneScrollTop: this.errorsModePane ? this.errorsModePane.scrollTop : 0
        };
    }

    restoreClickEditorOnboardingErrorsSnapshot(options = {}) {
        const snapshot = this.clickEditorOnboardingErrorsSnapshot;
        this.clickEditorOnboardingErrorsSnapshot = null;
        if (!snapshot?.state) return;
        const restoreMode = options.restoreMode !== false;

        this.restoreState(this.cloneClickEditorOnboardingSnapshotValue(snapshot.state), { markUnsaved: false });
        this.hasUnsavedChanges = Boolean(snapshot.hasUnsavedChanges);
        this.additionalInfoDirty = Boolean(snapshot.additionalInfoDirty);
        this.initialTaskSnapshot = snapshot.initialTaskSnapshot;
        this.updateSaveStatus(false);
        if (!restoreMode) return;
        const mode = snapshot.currentMode || (this.errorDetection.enabled ? "errors" : "text");
        const submode = snapshot.currentSubtaskMode || this.currentSubtaskMode;
        window.requestAnimationFrame(() => {
            if (submode) {
                this.currentSubtaskMode = submode;
                this.updateSubtaskButtons();
                this.updateErrorsSubpaneVisibility();
            }
            void this.setModeToggleActive(mode).then(() => {
                if (this.errorsModePane && Number.isFinite(Number(snapshot.errorsModePaneScrollTop))) {
                    this.errorsModePane.scrollTo({ top: Number(snapshot.errorsModePaneScrollTop), behavior: "auto" });
                }
                this.updateSaveStatus(false);
            });
        });
    }

    seedClickEditorOnboardingErrorsState() {
        if (!this.task?.task_data) return;
        this.captureClickEditorOnboardingErrorsSnapshot();
        const content = this.ensureTaskContentObject();
        const text = wt("click_editor.demo.prescription_error", "Пациенту рекомендовано принимать препарат три раза в неделю после еды.");
        const errorPhrase = wt("click_editor.demo.error_phrase", "в неделю");
        const errorStart = text.indexOf(errorPhrase);
        const errorEnd = errorStart + errorPhrase.length;
        const referenceText = wt("click_editor.demo.prescription_ref", "Пациенту рекомендовано принимать препарат три раза в день после еды.");
        const refPhrase = wt("click_editor.demo.ref_phrase", "в день");
        const referenceStart = referenceText.indexOf(refPhrase);
        const referenceEnd = referenceStart + refPhrase.length;
        content.mode = "text_errors";
        content.prompt = getDEFAULT_ERRORS_PROMPT();
        content.choice_prompt = getDEFAULT_CHOICE_PROMPT();
        content.text = text;
        content.error_spans = errorStart >= 0
            ? [{ start: errorStart, end: errorEnd, label: wt("click_editor.demo.error_label", "Неверная частота приёма") }]
            : [];
        content.reference_text = referenceText;
        content.reference_spans = referenceStart >= 0
            ? [{ start: referenceStart, end: referenceEnd }]
            : [];
        content.options = [
            {
                id: "click_onboarding_choice_correct",
                text: referenceText,
                is_correct: true
            },
            {
                id: "click_onboarding_choice_wrong",
                text: text,
                is_correct: false
            }
        ];
        content.required_correct = 1;
        content.require_all_errors = true;
        this.errorDetection.enabled = true;
        this.errorDetection.mode = "text_errors";
        this.errorDetection.text = content.text;
        this.errorDetection.errorSpans = content.error_spans;
        this.errorDetection.options = content.options;
        this.errorDetection.requiredCorrect = 1;
        this.errorDetection.requiredCorrectManual = true;
        this.loadReferenceDataFromContent(content);
    }

    setClickEditorOnboardingErrorsSubmode(submode) {
        const content = this.ensureTaskContentObject();
        const isTextsMode = submode === "texts";
        this.currentSubtaskMode = isTextsMode ? "errors" : "text";
        this.errorDetection.mode = isTextsMode ? "text_choice" : "text_errors";
        if (content) {
            content.mode = this.errorDetection.mode;
        }
        this.updateSubtaskButtons();
        this.updateErrorsSubpaneVisibility();
        if (isTextsMode) {
            if (this.choicePromptTextarea) {
                this.choicePromptTextarea.value = content.choice_prompt || getDEFAULT_CHOICE_PROMPT();
            }
            this.populateChoicePaneFromState();
        } else {
            this.populateErrorsPaneFromState();
            this.populateReferencePaneFromState();
        }
    }

    setClickEditorOnboardingTextPane(pane) {
        if (typeof this.setActiveTextPane === "function") {
            this.setActiveTextPane(pane === "reference" ? "reference" : "primary");
        }
    }

    setClickEditorOnboardingPromptOpen(open) {
        if (!this.promptAreaWrapper) return;
        this.promptAreaWrapper.classList.toggle("hidden", !open);
        const icon = this.promptToggleBtn?.querySelector("[data-prompt-icon]");
        const label = this.promptToggleBtn?.querySelector("[data-prompt-label]");
        if (icon) icon.textContent = open ? "expand_less" : "expand_more";
        if (label) label.textContent = open ? wt("ce.k012", "Скрыть") : wt("ce.k013", "Показать");
    }

    setClickEditorOnboardingChoicePromptOpen(open) {
        if (!this.choicePromptAreaWrapper) return;
        this.choicePromptAreaWrapper.classList.toggle("hidden", !open);
        const icon = this.choicePromptToggleBtn?.querySelector("[data-choice-prompt-icon]");
        const label = this.choicePromptToggleBtn?.querySelector("[data-choice-prompt-label]");
        if (icon) icon.textContent = open ? "expand_less" : "expand_more";
        if (label) label.textContent = open ? wt("ce.k012", "Скрыть") : wt("ce.k013", "Показать");
    }

    prepareClickEditorOnboardingErrorsStep(stepId) {
        if (!stepId) return;
        if (stepId === "click-errors-texts-mode" || stepId === "click-errors-texts-instruction") {
            this.setClickEditorOnboardingErrorsSubmode("texts");
            this.setClickEditorOnboardingChoicePromptOpen(true);
            return;
        }

        this.setClickEditorOnboardingErrorsSubmode("words");
        if (stepId === "click-errors-reference") {
            this.setClickEditorOnboardingTextPane("reference");
        } else {
            this.setClickEditorOnboardingTextPane("primary");
        }
        this.setClickEditorOnboardingPromptOpen(stepId === "click-errors-rules-instruction");
        this.setClickEditorOnboardingChoicePromptOpen(false);
    }

    prepareClickEditorOnboardingErrorsTour() {
        const config = this.getClickEditorOnboardingErrorsConfig();
        this.clickEditorOnboardingErrorsVariantActive = true;
        document.body.dataset[config.datasetKey] = config.tourId;
        this.removeClickEditorOnboardingErrorsMarker();
        this.seedClickEditorOnboardingErrorsState();
        return Promise.resolve(this.setModeToggleActive("errors")).then(() => {
            this.populateErrorsPaneFromState();
            this.populateReferencePaneFromState();
            this.renderErrorsSpanList();
            this.renderErrorsHighlightLayer();
            this.updateErrorsTotalCount();
            if (this.errorsTextEditor && this.errorDetection.text) {
                const selectionText = wt("click_editor.demo.error_phrase", "в неделю");
                const selectionStart = this.errorDetection.text.indexOf(selectionText);
                if (selectionStart >= 0 && typeof this.errorsTextEditor.setSelectionRange === "function") {
                    const selectionEnd = selectionStart + selectionText.length;
                    this.errorsTextEditor.focus({ preventScroll: true });
                    this.errorsTextEditor.setSelectionRange(selectionStart, selectionEnd);
                    this.handleErrorsTextSelection();
                }
            }
            if (this.errorsModePane) {
                this.errorsModePane.scrollTo({ top: 0, behavior: "auto" });
            }
            window.dispatchEvent(new Event("resize"));
        });
    }

    startClickEditorOnboardingErrorsTour() {
        const config = this.getClickEditorOnboardingErrorsConfig();
        this.prepareClickEditorOnboardingErrorsTour().then(() => {
            window.requestAnimationFrame(() => {
                if (window.OnboardingTour && typeof window.OnboardingTour.start === "function") {
                    window.OnboardingTour.start(config.tourId);
                }
            });
        });
    }

    ensureClickEditorOnboardingErrorsMarker() {
        const config = this.getClickEditorOnboardingErrorsConfig();
        const button = document.querySelector(config.buttonSelector);
        if (!button) return;
        const existing = document.querySelector(config.markerSelector);
        if (existing && existing.__clickEditorErrorsButton === button) {
            this.positionClickEditorOnboardingErrorsMarker();
            return;
        }

        this.removeClickEditorOnboardingErrorsMarker();
        const marker = document.createElement("button");
        marker.type = "button";
        marker.className = config.markerClass;
        marker.setAttribute("aria-label", config.title);
        marker.setAttribute("title", config.title);
        marker.setAttribute("data-onboarding-interactive", "click-errors-marker");
        marker.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">priority_high</span>';
        marker.__clickEditorErrorsButton = button;
        marker.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.startClickEditorOnboardingErrorsTour();
        });
        document.body.appendChild(marker);
        this.positionClickEditorOnboardingErrorsMarker();
        window.requestAnimationFrame(() => this.positionClickEditorOnboardingErrorsMarker());
        window.requestAnimationFrame(() => {
            if (this.positionClickEditorOnboardingErrorsMarker()) {
                marker.classList.add("is-visible");
            }
        });
        window.setTimeout(() => this.positionClickEditorOnboardingErrorsMarker(), 180);
        window.setTimeout(() => this.positionClickEditorOnboardingErrorsMarker(), 420);
    }

    scheduleClickEditorOnboardingErrorsMarker(delayMs = 260) {
        window.clearTimeout(this.clickEditorOnboardingErrorsMarkerTimer);
        this.clickEditorOnboardingErrorsMarkerTimer = window.setTimeout(() => {
            this.clickEditorOnboardingErrorsMarkerTimer = 0;
            if (
                document.body?.dataset?.onboardingTourId !== "click-editor-authoring"
                || document.body?.dataset?.onboardingStepId !== "click-header-save"
                || this.clickEditorOnboardingErrorsVariantActive
            ) {
                return;
            }
            this.ensureClickEditorOnboardingErrorsMarker();
        }, delayMs);
    }

    resetClickEditorOnboardingErrorsBranchState(options = {}) {
        this.clickEditorOnboardingErrorsVariantActive = false;
        delete document.body.dataset.onboardingErrorsTour;
        if (options.restoreSnapshot !== false) {
            this.restoreClickEditorOnboardingErrorsSnapshot(options);
        }
    }

    selectClickEditorOnboardingAnnotation() {
        if (!Array.isArray(this.annotations) || !this.annotations.length) return;
        const preferredIndex = this.annotations.findIndex((annotation) => {
            const label = String(annotation?.label || "").trim().toLowerCase();
            return label === wt("editor_base.demo.region_1", "Область 1").toLowerCase();
        });
        const index = preferredIndex >= 0 ? preferredIndex : 0;
        this.selectAnnotation(index);
        this.updateClickEditorOnboardingAnnotationAnchor();
    }

    removeClickEditorOnboardingAnnotationAnchor() {
        if (this.clickEditorOnboardingAnnotationAnchor?.parentNode) {
            this.clickEditorOnboardingAnnotationAnchor.parentNode.removeChild(this.clickEditorOnboardingAnnotationAnchor);
        }
        this.clickEditorOnboardingAnnotationAnchor = null;
    }

    updateClickEditorOnboardingAnnotationAnchor() {
        const index = this.selectedAnnotationIndex;
        if (!this.overlay || index < 0) {
            this.removeClickEditorOnboardingAnnotationAnchor();
            return;
        }
        const annotation = this.annotations[index];

        const shape = this.overlay.querySelector(`.annotation-shape.is-selected[data-annotation-index="${index}"]`);
        const handles = Array.from(this.overlay.querySelectorAll(`.vertex-handle[data-annotation-index="${index}"]`));
        const nodes = [shape, ...handles].filter(Boolean);
        if (!nodes.length) {
            this.removeClickEditorOnboardingAnnotationAnchor();
            return;
        }

        const rects = nodes
            .map((node) => node.getBoundingClientRect())
            .filter((rect) => rect.width > 0 && rect.height > 0);
        if (!rects.length) {
            this.removeClickEditorOnboardingAnnotationAnchor();
            return;
        }

        const pad = 14;
        const left = Math.max(0, Math.min(...rects.map((rect) => rect.left)) - pad);
        const top = Math.max(0, Math.min(...rects.map((rect) => rect.top)) - pad);
        const right = Math.min(window.innerWidth, Math.max(...rects.map((rect) => rect.right)) + pad);
        const bottom = Math.min(window.innerHeight, Math.max(...rects.map((rect) => rect.bottom)) + pad);
        const width = Math.max(1, right - left);
        const height = Math.max(1, bottom - top);

        if (!this.clickEditorOnboardingAnnotationAnchor) {
            const anchor = document.createElement("div");
            anchor.className = "click-onboarding-selected-annotation-anchor";
            anchor.setAttribute("data-onboarding-target", "click-selected-annotation");
            anchor.setAttribute("aria-hidden", "true");
            document.body.appendChild(anchor);
            this.clickEditorOnboardingAnnotationAnchor = anchor;
        }

        Object.assign(this.clickEditorOnboardingAnnotationAnchor.style, {
            left: `${left}px`,
            top: `${top}px`,
            width: `${width}px`,
            height: `${height}px`
        });

        const displayPoints = this.getDisplayPoints(annotation?.points || []);
        const overlayRect = this.overlay.getBoundingClientRect();
        const viewBox = this.overlay.viewBox?.baseVal || null;
        const viewBoxWidth = viewBox?.width || this.baseImageWidth || this.overlay.clientWidth || 1;
        const viewBoxHeight = viewBox?.height || this.baseImageHeight || this.overlay.clientHeight || 1;
        const scaleX = overlayRect.width / viewBoxWidth;
        const scaleY = overlayRect.height / viewBoxHeight;
        const localPoints = displayPoints.map(([x, y]) => [
            (overlayRect.left + x * scaleX) - left,
            (overlayRect.top + y * scaleY) - top
        ]);
        const pathData = localPoints.length
            ? localPoints.map(([x, y], pointIndex) => `${pointIndex === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`).join(" ") + (annotation?.type === "polygon" ? " Z" : "")
            : "";
        const color = annotation?.color || this.pickColor(index);
        const handlesHtml = localPoints.map(([x, y]) => (
            `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="5.5" fill="#ffffff" stroke="${this.escapeHtml(color)}" stroke-width="2.6"></circle>`
        )).join("");
        this.clickEditorOnboardingAnnotationAnchor.innerHTML = `
            <svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">
                ${pathData ? `<path d="${pathData}" fill="${this.escapeHtml(color)}" fill-opacity="0.28" stroke="${this.escapeHtml(color)}" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"></path>` : ""}
                ${handlesHtml}
            </svg>
        `;
    }

    async prepareDifficultyAuthoringForOnboarding() {
        this.setDifficultyAuthoringExpanded(true);
        const refreshed = await this.refreshDifficultyAuthoringControls({ force: true });
        this.setDifficultyAuthoringExpanded(true);
        await new Promise((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(resolve));
        });
        return refreshed;
    }

    setupClickEditorOnboardingTourBridge() {
        window.addEventListener("onboarding:step-ready", (event) => {
            const detail = event?.detail || {};
            if (detail.tourId === "click-editor-errors-authoring" || detail.tourId === "click-editor-errors-texts-authoring") {
                this.clickEditorOnboardingErrorsVariantActive = true;
                this.removeClickEditorOnboardingErrorsMarker();
                return;
            }
            if (detail.tourId !== "click-editor-authoring") return;
            if (detail.stepId === "click-header-save") {
                this.resetClickEditorOnboardingErrorsBranchState();
                void this.setModeToggleActive("text");
                this.scheduleClickEditorOnboardingErrorsMarker();
                return;
            }
            this.removeClickEditorOnboardingErrorsMarker();
        });

        window.addEventListener("onboarding:before-start", (event) => {
            const detail = event?.detail || {};
            if (detail.tourId === "click-editor-authoring" || detail.tourId === "draw-editor-authoring") {
                this.resetClickEditorOnboardingErrorsBranchState();
                this.restoreClickEditorOnboardingErrorsSnapshot({ restoreMode: false });
                const preparation = this.applyClickEditorOnboardingDemoState(detail.tourId);
                if (typeof detail.waitUntil === "function") {
                    detail.waitUntil(preparation);
                }
                return;
            }
            if (detail.tourId !== "click-editor-errors-authoring" && detail.tourId !== "click-editor-errors-texts-authoring") return;
            const preparation = this.prepareClickEditorOnboardingErrorsTour();
            if (typeof detail.waitUntil === "function") {
                detail.waitUntil(preparation);
            }
        });

        window.addEventListener("onboarding:before-step", (event) => {
            const detail = event?.detail || {};
            if (detail.tourId === "click-editor-authoring" || detail.tourId === "draw-editor-authoring") {
                if (detail.stepId === "click-annotations-manage") {
                    this.selectClickEditorOnboardingAnnotation();
                } else if (detail.stepId === "draw-regions-manage") {
                    this.selectClickEditorOnboardingAnnotation();
                } else {
                    this.removeClickEditorOnboardingAnnotationAnchor();
                }
                if (detail.stepId === "click-difficulty-levels" || detail.stepId === "draw-difficulty-levels") {
                    const preparation = this.prepareDifficultyAuthoringForOnboarding().catch((error) => {
                        console.warn("[ClickEditor] difficulty authoring onboarding refresh failed", error);
                    });
                    if (typeof detail.waitUntil === "function") {
                        detail.waitUntil(preparation);
                    }
                }
                return;
            }
            if (detail.tourId !== "click-editor-errors-authoring" && detail.tourId !== "click-editor-errors-texts-authoring") return;
            this.prepareClickEditorOnboardingErrorsStep(detail.stepId);
        });

        window.addEventListener("resize", () => {
            this.positionClickEditorOnboardingErrorsMarker();
        }, { passive: true });

        window.addEventListener("scroll", () => {
            this.positionClickEditorOnboardingErrorsMarker();
        }, { passive: true });

        window.addEventListener("onboarding:finish", (event) => {
            const detail = event?.detail || {};
            if (detail.tourId === "click-editor-errors-authoring" || detail.tourId === "click-editor-errors-texts-authoring") {
                this.resetClickEditorOnboardingErrorsBranchState({
                    restoreMode: detail.seen !== false,
                    restoreSnapshot: detail.seen !== false
                });
                this.removeClickEditorOnboardingErrorsMarker();
                return;
            }
            if (detail.tourId !== "click-editor-authoring" && detail.tourId !== "draw-editor-authoring") return;
            this.resetClickEditorOnboardingErrorsBranchState();
            this.removeClickEditorOnboardingErrorsMarker();
            this.removeClickEditorOnboardingAnnotationAnchor();
            if (!this.isClickOnboardingPreview()) {
                this.restoreClickEditorOnboardingDemoState();
            }
        });
    }

    cacheDom() {
        this.headerTitle = document.querySelector("header h2");
        if (this.headerTitle) {
            this.setupHeaderRenameTrigger(this.headerTitle, {
                onSuccess: (name) => {
                    if (this.headerTitle) {
                        this.headerTitle.textContent = `${wt('ce.k040', 'Редактирование задания: ')}${name}`;
                        this.headerTitle.title = String(name || '').trim();
                    }
                }
            });
        }
        this.promptArea = document.querySelector("#prompt-textarea");
        this.promptToggleBtn = document.querySelector("[data-prompt-toggle]");
        this.promptAreaWrapper = document.querySelector("[data-prompt-area]");
        this.choicePromptTextarea = document.querySelector("#choice-prompt-textarea");
        this.choicePromptToggleBtn = document.querySelector("[data-choice-prompt-toggle]");
        this.choicePromptAreaWrapper = document.querySelector("[data-choice-prompt-area]");
        this.requiredCorrectInput = document.querySelector("#required-correct-input");
        this.requiredCorrectContext = document.querySelector("#required-correct-context");
        this.requiredCorrectHint = document.querySelector("#required-correct-hint");
        this.modeSwitch = document.querySelector("#click-mode-switch");
        this.modeTextBtn = document.querySelector("#mode-text-btn");
        this.modeErrorsBtn = document.querySelector("#mode-errors-btn");
        this.subtaskToggle = document.querySelector("#subtask-toggle");
        this.clickModePane = document.querySelector("#click-mode-pane");
        this.errorsModePane = document.querySelector("#errors-mode-pane");
        this.choiceOptionsRadioName = `choice-variant-${Date.now()}`;

        this.img = document.querySelector("#main-image");
        this.imagePlaceholder = document.querySelector("#image-placeholder");
        this.canvasContainer = document.querySelector("#canvas-container");
        this.canvasStage = document.querySelector("#canvas-stage");
        this.overlay = document.querySelector("#annotation-overlay");
        this.overlayWrapper = document.querySelector("#canvas-layer");
        this.labelToggleBtn = document.querySelector("#toggle-label-visibility-btn");
        this.labelToggleText = document.querySelector("#label-visibility-mode-text");
        this.contourToggleBtn = document.querySelector("#toggle-contour-visibility-btn");
        this.contourToggleText = document.querySelector("#contour-visibility-mode-text");
        this.toolToggleButtons = Array.from(document.querySelectorAll(".tool-toggle"));
        this.freehandBtn = document.querySelector("#freehand-tool-btn");

        this.annotationList = document.querySelector("#annotation-list");
        this.annotationBadge = document.querySelector("[data-annotations-count]");
        this.statusBadge = document.querySelector("[data-drawing-status]");
        this.statusBadgeText = document.querySelector("[data-drawing-status-text]");
        this.statusBadgeIcon = document.querySelector("[data-drawing-status-icon]");
        this.toolbarRow = document.querySelector("#toolbar-row");
        this.toolbarStatusRow = document.querySelector("#toolbar-status-row");

        this.finishBtn = document.querySelector("#finish-polygon-btn");
        this.deleteLastPointBtn = document.querySelector("#delete-last-point-btn");
        this.cancelPolygonBtn = document.querySelector("#cancel-polygon-btn");
        this.clearAnnotationsBtn = document.querySelector("#clear-annotations-btn");
        this.lassoBtn = document.querySelector("#lasso-tool-btn");
        this.zoomInBtn = document.querySelector("#zoom-in-btn");
        this.zoomOutBtn = document.querySelector("#zoom-out-btn");
        this.zoomDisplay = document.querySelector("#zoom-level-display");

        this.publishBtn = document.querySelector("#save-task-btn");
        this.previewBtn = document.querySelector('header button');
        this.changeImageBtn = document.querySelector("#change-image-btn");
        this.imageUploadInput = document.querySelector("#main-image-upload");
        this.additionalTypeSelect = document.querySelector("#additional-type-select");
        this.additionalTextGroup = document.querySelector("#additional-text-group");
        this.additionalTextArea = document.querySelector("#additional-textarea");
        this.additionalImagesGroup = document.querySelector("#additional-images-group");
        this.additionalImagesGrid = document.querySelector("#additional-images-grid");
        this.additionalImagesEmpty = document.querySelector("#additional-images-empty");
        this.additionalAddImageBtn = document.querySelector("#additional-add-image-btn");
        this.additionalImageInput = document.querySelector("#additional-image-input");
        this.additionalInfoToggleBtn = document.querySelector("#additional-info-toggle-btn");
        this.additionalInfoToggleCheckbox = document.querySelector("#additional-info-toggle-checkbox");
        this.additionalInfoContent = document.querySelector("#additional-info-content");
        this.additionalInfoToggleIcon = document.querySelector("#additional-info-toggle-icon");
        this.explanationTextarea = document.querySelector("#explanation-textarea");
        this.explanationToggleBtn = document.querySelector("#explanation-toggle-btn");
        this.explanationToggleCheckbox = document.querySelector("#explanation-toggle-checkbox");
        this.summaryToggleBtn = document.querySelector("#summary-question-toggle-btn");
        this.summaryToggleCheckbox = document.querySelector("#summary-question-toggle-checkbox");
        this.summaryToggleIcon = document.querySelector("#summary-question-toggle-icon");
        this.summaryContent = document.querySelector("#summary-question-content");
        this.summaryLabelInput = document.querySelector("#summary-label-input");
        this.summaryAnswerInput = document.querySelector("#summary-answer-input");
        this.sidebarEl = document.querySelector("#click-editor-sidebar") || document.querySelector("[data-onboarding-target='click-sidebar']");
        this.sidebarResizerEl = document.querySelector("#click-sidebar-resizer") || document.querySelector("[data-sidebar-resizer]");
        this.explanationContent = document.querySelector("#explanation-content");
        this.explanationToggleIcon = document.querySelector("#explanation-toggle-icon");
        this.imagePreviewModal = document.querySelector("#image-preview-modal");
        this.imagePreviewImg = document.querySelector("#image-preview-img");
        this.imagePreviewClose = document.querySelector("#image-preview-close");
        this.saveButton = document.querySelector("#save-task-btn");
        this.saveStatusBadge = document.querySelector("[data-save-status]");
        this.saveStatusText = document.querySelector("[data-save-status-text]");
        this.saveStatusIcon = document.querySelector("[data-save-status-icon]");
    }

    async init() {
        if (this.isClickOnboardingPreview()) {
            const previewTourId = this.getOnboardingPreviewTourId();
            const isDrawPreview = previewTourId === "draw-editor-authoring";
            this.moduleId = "onboarding-preview";
            this.topicId = isDrawPreview ? "draw" : "click";
            this.taskId = isDrawPreview ? "draw-onboarding-preview" : "click-onboarding-preview";
            await this.hydrateTask(isDrawPreview ? this.createDrawOnboardingPreviewTask() : this.createClickOnboardingPreviewTask(), {
                persisted: false,
                skipAutosave: true
            });
            return;
        }

        const context = this.getTaskContext();
        this.moduleId = context.moduleId;
        this.topicId = context.topicId;
        this.taskId = context.taskId;
        this.isNewTaskParam = Boolean(context.isNewTask);
        this.restoreDraftIntent = Boolean(context.restoreDraft);
        this.taskTypeParam = String(context.taskType || "").trim();
        this.taskNameParam = String(context.taskName || "").trim();

        if (!this.moduleId || !this.topicId || !this.taskId) {
            console.error("Missing task parameters in URL");
            this.showFatalError(wt("ce.k014", "Неверная ссылка: отсутствуют параметры задания (module, topic, task)"));
            return;
        }

        if (this.isNewTaskParam) {
            try {
                const response = await fetch(`/api/editor/task/${this.moduleId}/${this.topicId}/${this.taskId}`);
                const data = await response.json();
                if (response.ok && data?.ok && data.task) {
                    await this.loadTask(this.moduleId, this.topicId, this.taskId);
                    this.cleanupPersistedTaskRoute();
                    return;
                }
            } catch (error) {
                console.warn("[ClickEditor] Existing task load failed, trying bootstrap", error);
            }

            const bootstrap =
                this.resolveLocalTaskFallback(this.moduleId, this.topicId, this.taskId) ||
                await this.fetchTaskBootstrap(this.moduleId, this.topicId, this.taskId, this.taskTypeParam, this.taskNameParam);

            if (!bootstrap) {
                this.showFatalError(wt("ce.k015", "Черновик не найден. Откройте создание задания заново."));
                return;
            }

            await this.hydrateTask(bootstrap, { persisted: false });
            return;
        }

        await this.loadTask(this.moduleId, this.topicId, this.taskId);
    }

    async loadTask(moduleId, topicId, taskId) {
        try {
            const response = await fetch(`/api/editor/task/${moduleId}/${topicId}/${taskId}`);
            const data = await response.json();
            if (
                (!data.ok || !data.task)
                && (
                    response.status === 404
                    || String(data?.error || "").trim().toLowerCase() === "task_not_found"
                )
            ) {
                const localTask = this.resolveLocalTaskFallback(moduleId, topicId, taskId);
                if (localTask) {
                    await this.hydrateTask(localTask, { persisted: false });
                    return;
                }
            }
            if (!data.ok || !data.task) {
                console.error("Failed to load task:", data.error);
                this.showFatalError(data.error || wt("ce.k016", "Не удалось загрузить задание"));
                return;
            }

            await this.hydrateTask(data.task, { persisted: true });
        } catch (error) {
            console.error("Error fetching task:", error);
            this.showFatalError(wt("ce.k017", "Ошибка сети или сервера: ") + error.message);
        }
    }

    async hydrateTask(task, options = {}) {
        const { persisted = true, skipAutosave = false } = options;
        this.task = task;
        this.hasPersistedTask = Boolean(persisted);

        if (!skipAutosave) {
            if (!this.autoSaveManager) {
                this.autoSaveManager = new AutoSaveManager(this, { interval: 30000 });
            }

            const lastSaved = persisted ? (
                this.task.task_data?.meta?.modified
                || this.task.metadata?.modified
                || this.task.task_data?.meta?.updated_at
                || this.task.metadata?.updated_at
                || 0
            ) : 0;
            const draft = this.autoSaveManager.loadDraft();

            if (this.restoreDraftIntent) {
                if (draft && draft.data) {
                    this.restoreState(draft.data);
                    this.initTheoryGroundingPanel();
                    this.bootstrapTheoryGroundingPanel().catch((error) => {
                        console.warn("[ClickEditor] theory grounding bootstrap failed", error);
                    });
                    this.showToast(this.getAutoRestoreDraftToastMessage(), "info");
                    this.autoSaveManager.start();
                    this.hasUnsavedChanges = true;
                    this.restoreDraftIntent = false;
                    this.cleanupPersistedTaskRoute();
                    return;
                }
                console.warn('[ClickEditor] restoreDraftIntent was set, but no local draft was found in storage');
                this.showToast(wt('editor_base.error_draft_not_found', 'Черновик не найден. Откройте создание задания заново.'), 'warning');
                this.restoreDraftIntent = false;
                this.cleanupPersistedTaskRoute();
            } else if (this.autoSaveManager.hasFresherDraft(lastSaved)) {
                if (this.shouldAutoRestoreDraft(draft)) {
                    this.restoreState(draft.data);
                    this.initTheoryGroundingPanel();
                    this.bootstrapTheoryGroundingPanel().catch((error) => {
                        console.warn("[ClickEditor] theory grounding bootstrap failed", error);
                    });
                    this.showToast(this.getAutoRestoreDraftToastMessage(), "info");
                    this.autoSaveManager.start();
                    this.hasUnsavedChanges = true;
                    return;
                }

                const recoveryCopy = this.buildDraftRecoveryCopy(draft, lastSaved);
                const shouldRestoreDraft = await this.confirmAction({
                    title: recoveryCopy.title,
                    message: recoveryCopy.message,
                    confirmText: recoveryCopy.confirmText,
                    cancelText: recoveryCopy.cancelText,
                    variant: "info"
                });
                if (shouldRestoreDraft) {
                    if (draft && draft.data) {
                        this.restoreState(draft.data);
                        this.initTheoryGroundingPanel();
                        this.bootstrapTheoryGroundingPanel().catch((error) => {
                            console.warn("[ClickEditor] theory grounding bootstrap failed", error);
                        });
                        this.autoSaveManager.start();
                        this.hasUnsavedChanges = true;
                        return;
                    }
                }
            }

            this.autoSaveManager.start();
        }
        this.detectTaskType();
        this.resetImageMetrics();
        this.resetHighlightState();
        this.resetErrorDetectionState();
        this.hydrateErrorDetectionStateFromTask();
        const rawAnnotations = this.extractAnnotationsFromContent();
        this.annotations = this.normalizeAnnotations(rawAnnotations);
        this.additionalInfo = this.normalizeAdditionalInfo(this.task.task_data?.content?.additionalInfo);
        this.additionalInfoDirty = false;
        this.setupModeSwitch();
        await this.applyInitialModeFromUrl();
        this.renderUI();
        if (!skipAutosave) {
            this.refreshDifficultyAuthoringControls().catch((error) => {
                console.warn("[ClickEditor] difficulty authoring refresh failed", error);
            });
            this.initTheoryGroundingPanel();
            this.bootstrapTheoryGroundingPanel().catch((error) => {
                console.warn("[ClickEditor] theory grounding bootstrap failed", error);
            });
        }
        setTimeout(() => {
            this.initialTaskSnapshot = this.captureTaskSnapshot();
            this.hasUnsavedChanges = false;
            this.updateSaveStatus(false);
        }, 0);
        this.updateErrorsSubpaneVisibility();
    }

    // ===== AUTOSAVE & UNDO/REDO SUPPORT =====

    buildLiveContentSnapshot() {
        const sourceContent = this.ensureTaskContentObject() || {};
        const snapshot = JSON.parse(JSON.stringify(sourceContent));
        
        // Ensure image is preserved even if stringification was flaky
        if (sourceContent.image) {
            snapshot.image = sourceContent.image;
        }
        
        const isErrorDetection = this.isErrorDetectionTask();

        if (this.promptArea) {
            snapshot.prompt = this.promptArea.value ?? "";
        }

        if (this.choicePromptTextarea) {
            const currentChoicePrompt = this.choicePromptTextarea.value ?? "";
            if (isErrorDetection) {
                const mode = this.errorDetection?.mode || snapshot.mode || "text_errors";
                if (mode === "text_choice") {
                    snapshot.choice_prompt = currentChoicePrompt || snapshot.prompt || "";
                } else {
                    delete snapshot.choice_prompt;
                }
            } else {
                snapshot.choice_prompt = currentChoicePrompt || snapshot.prompt || "";
            }
        }

        if (this.requiredCorrectInput && !isErrorDetection) {
            const requiredCorrect = parseInt(this.requiredCorrectInput.value, 10);
            if (Number.isFinite(requiredCorrect)) {
                snapshot.required_correct = requiredCorrect;
            }
        }

        if (!isErrorDetection) {
            snapshot.annotations = JSON.parse(JSON.stringify(this.annotations || []));
        }

        const liveAdditionalInfo = this.buildLiveAdditionalInfoState();
        const additionalPayload = this.serializeAdditionalInfo(liveAdditionalInfo);
        if (additionalPayload) {
            snapshot.additionalInfo = additionalPayload;
        } else {
            delete snapshot.additionalInfo;
        }

        if (this.explanationTextarea) {
            const explanationText = this.explanationSectionOpen
                ? String(this.explanationTextarea.value || "").trim()
                : "";
            if (explanationText) {
                snapshot.explanation = explanationText;
            } else {
                delete snapshot.explanation;
            }
        }
        this.applySummaryQuestionToContent(snapshot);

        return snapshot;
    }

    captureState() {
        return {
            // Core task data
            content: this.buildLiveContentSnapshot(),
            settings: this.getTaskSettingsForSave(),

            // Editor specific state
            annotations: JSON.parse(JSON.stringify(this.annotations)),
            requiredCorrectManuallySet: Boolean(this.requiredCorrectManuallySet),
            additionalInfo: JSON.parse(JSON.stringify(
                this.buildLiveAdditionalInfoState()
            )),

            // Error detection state
            errorDetection: JSON.parse(JSON.stringify(this.errorDetection)),

            // View state (optional but helpful)
            zoomLevel: this.zoomLevel,
            panX: this.panX,
            panY: this.panY
        };
    }

    restoreState(state, options = {}) {
        if (!state) return;
        const shouldMarkUnsaved = options.markUnsaved !== false;

        // Restore core task data
        if (state.content) {
            this.task.task_data.content = state.content;
        }
        if (state.settings) {
            if (!this.task.task_data.settings) this.task.task_data.settings = {};
            Object.assign(this.task.task_data.settings, state.settings);
        }

        // Restore annotations
        if (state.annotations) {
            this.annotations = state.annotations;
        }
        if (typeof state.requiredCorrectManuallySet === "boolean") {
            this.requiredCorrectManuallySet = state.requiredCorrectManuallySet;
        }

        // Restore additional info
        this.additionalInfo = this.normalizeAdditionalInfo(state.additionalInfo, { preserveEmptyType: true });

        // Restore Error detection state
        if (state.errorDetection) {
            this.errorDetection = state.errorDetection;
            // Re-hydrate UI for error detection
            if (this.errorsPaneInitialized) {
                this.populateErrorsPaneFromState();
            }
            this.updateErrorsSubpaneVisibility();
        }

        // Restore view state
        if (typeof state.zoomLevel === 'number') this.zoomLevel = state.zoomLevel;
        if (typeof state.panX === 'number') this.panX = state.panX;
        if (typeof state.panY === 'number') this.panY = state.panY;

        // Re-render everything
        this.detectTaskType();
        this.renderUI();
        if (!this.isClickOnboardingPreview()) {
            this.refreshDifficultyAuthoringControls().catch((error) => {
                console.warn("[ClickEditor] difficulty authoring refresh failed", error);
            });
        }
        if (shouldMarkUnsaved) {
            this.markUnsaved();
        }
    }

    isErrorDetectionTask() {
        return Boolean(this.errorDetection.enabled || this.task?.task_data?.subtype === "error_detection");
    }

    validateErrorDetectionBeforeSave() {
        if (!this.isErrorDetectionTask()) {
            return true;
        }
        const mode = this.errorDetection.mode || (this.task?.task_data?.content?.mode ?? "text_errors");
        if (mode === "text_choice") {
            return this.validateChoiceModeBeforeSave();
        }
        return this.validateTextErrorsBeforeSave();
    }

    validateTextErrorsBeforeSave() {
        const text = (this.errorDetection.text || "").trim();
        if (!text) {
            this.showToast(wt("ce.k018", "Для режима «Ошибки в тексте» необходимо заполнить текст."), "error");
            this.ensureErrorsPaneLoaded();
            return false;
        }
        const spans = this.getErrorSpansArray();
        if (!Array.isArray(spans) || !spans.length) {
            this.showToast(wt("ce.k019", "Добавьте хотя бы одну ошибку (выделенный диапазон)."), "error");
            return false;
        }
        const maxLen = text.length;
        for (let i = 0; i < spans.length; i += 1) {
            const { start, end } = spans[i];
            if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start) {
                this.showToast(`${wt('ce.k020', 'Неверные границы у ошибки №')}${i + 1}${wt('ce.k020b', '. Проверьте выделения.')}`, "error");
                return false;
            }
            if (end > maxLen) {
                this.showToast(`${wt('ce.k021', 'Ошибка №')}${i + 1}${wt('ce.k021b', ' выходит за пределы текста. Исправьте диапазон.')}`, "error");
                return false;
            }
        }
        return true;
    }

    validateChoiceModeBeforeSave() {
        const options = this.getChoiceOptionsArray();
        if (!Array.isArray(options) || options.length < 2) {
            this.showToast(wt("ce.k022", "Для режима выбора текста нужно минимум два варианта."), "error");
            return false;
        }
        const trimmedOptions = options.map((opt) => ({
            ...opt,
            text: (opt.text || "").trim()
        }));
        const emptyOption = trimmedOptions.findIndex((opt) => !opt.text.length);
        if (emptyOption !== -1) {
            this.showToast(`${wt('ce.k023', 'Заполните текст у варианта №')}${emptyOption + 1}${wt('ce.k023b', '.')}`, "error");
            return false;
        }
        const correctCount = trimmedOptions.filter((opt) => opt.is_correct).length;
        if (correctCount !== 1) {
            this.showToast(wt("ce.k024", "Должен быть ровно один правильный вариант."), "error");
            return false;
        }
        return true;
    }

    resetErrorDetectionState() {
        this.errorDetection = {
            enabled: false,
            mode: "text_errors",
            text: "",
            errorSpans: [],
            options: [],
            requiredCorrect: 1,
            requiredCorrectManual: false
        };
        this.currentSubtaskMode = "text";
        if (this.errorsPaneInitialized) {
            this.populateErrorsPaneFromState();
        }
        this.referenceData = {
            text: "",
            spans: []
        };
        this.referenceSelection = null;
        if (this.referencePaneInitialized) {
            this.populateReferencePaneFromState();
        }
    }

    hydrateErrorDetectionStateFromTask() {
        this.resetErrorDetectionState();
        const taskData = this.task?.task_data || {};
        const content = taskData.content || {};
        const metadataSubtype = this.task?.metadata?.subtype;
        const inferredSubtype =
            taskData.subtype ||
            content.subtype ||
            metadataSubtype ||
            (content.mode === "text_errors" ? "error_detection" : null) ||
            (Array.isArray(content.error_spans) && content.error_spans.length ? "error_detection" : null);
        const isErrorDetection = inferredSubtype === "error_detection";

        console.log('[DEBUG] hydrateErrorDetectionStateFromTask:', {
            taskData_subtype: taskData.subtype,
            content_subtype: content.subtype,
            content_mode: content.mode,
            metadataSubtype,
            inferredSubtype,
            isErrorDetection
        });

        if (!isErrorDetection) {
            console.log('[DEBUG] Not error detection task, returning early');
            return;
        }

        console.log('[DEBUG] Setting errorDetection.enabled = true, currentMode = "errors"');
        this.errorDetection.enabled = true;
        this.errorDetection.mode = content.mode === "text_choice" ? "text_choice" : "text_errors";
        this.errorDetection.text = typeof content.text === "string" ? content.text : "";
        this.errorDetection.errorSpans = Array.isArray(content.error_spans) ? [...content.error_spans] : [];
        this.errorDetection.options = Array.isArray(content.options) ? content.options.map((opt) => ({ ...opt })) : [];
        this.choiceOptionsIdCounter = Math.max(
            this.choiceOptionsIdCounter,
            this.errorDetection.options.reduce((max, opt) => {
                const match = String(opt?.id ?? "").match(/(\d+)$/);
                return Math.max(max, match ? Number(match[1]) : max);
            }, 0)
        );
        const { value: requiredCorrect, manual } = this.deriveErrorsRequiredCorrect(content);
        this.errorDetection.requiredCorrect = requiredCorrect;
        this.errorDetection.requiredCorrectManual = manual;
        this.applyErrorsRequiredCorrectToContent(content);
        this.currentMode = "errors";
        this.currentSubtaskMode = this.getSubpaneKeyForMode(this.errorDetection.mode);
        // Normalize subtype back into task_data for consistency
        this.task.task_data.subtype = "error_detection";
        content.subtype = "error_detection";
        this.loadReferenceDataFromContent(content);
        this.populateErrorsPaneFromState();
        this.populateReferencePaneFromState();
    }

    isErrorsRequireAllEnabled() {
        if (this.errorsRequireAllCheckbox) {
            return Boolean(this.errorsRequireAllCheckbox.checked);
        }
        const content = this.task?.task_data?.content;
        return content ? content.require_all_errors !== false : true;
    }

    deriveErrorsRequiredCorrect(content) {
        const spans = Array.isArray(content.error_spans) ? content.error_spans : [];
        const total = Math.max(0, spans.length || 0);
        const requireAll = content.require_all_errors !== false;
        if (requireAll) {
            return { value: total, manual: false };
        }
        const raw = Number(content.required_correct);
        if (Number.isFinite(raw) && raw >= 1) {
            const cappedTotal = Math.max(total, 1);
            return { value: Math.min(raw, cappedTotal), manual: true };
        }
        return { value: total, manual: false };
    }

    applyErrorsRequiredCorrectToContent(content) {
        if (!content) return;
        const spans = Array.isArray(content.error_spans) ? content.error_spans : [];
        const maxAllowed = Math.max(0, spans.length || 0);
        let value = Number(this.errorDetection?.requiredCorrect);
        if (!Number.isFinite(value) || value < 0) {
            value = maxAllowed;
        } else if (value > maxAllowed) {
            value = maxAllowed;
            this.errorDetection.requiredCorrect = value;
        }
        content.required_correct = value;
    }

    refreshErrorsRequiredCorrectUI(forceInputUpdate = false) {
        if (!this.errorsPaneInitialized) return;
        const spans = this.getErrorSpansArray();
        this.syncErrorsRequiredCorrectWithTotal(spans.length, { forceInputUpdate });
        this.updateErrorsRequiredCurrentLabel();
    }

    syncErrorsRequiredCorrectWithTotal(total, options = {}) {
        const { forceInputUpdate = false } = options;
        const maxAllowed = Math.max(total, 0);
        const minAllowed = total === 0 ? 0 : 1;
        const requireAll = this.isErrorsRequireAllEnabled();
        let changed = false;
        if (requireAll || !this.errorDetection.requiredCorrectManual) {
            if (this.errorDetection.requiredCorrect !== maxAllowed) {
                this.errorDetection.requiredCorrect = maxAllowed;
                changed = true;
            }
        } else if (this.errorDetection.requiredCorrect > maxAllowed) {
            this.errorDetection.requiredCorrect = maxAllowed;
            changed = true;
        } else if (this.errorDetection.requiredCorrect < minAllowed) {
            this.errorDetection.requiredCorrect = minAllowed;
            changed = true;
        }
        if (this.errorsRequiredCorrectInput) {
            this.errorsRequiredCorrectInput.min = String(minAllowed);
            this.errorsRequiredCorrectInput.max = String(Math.max(maxAllowed, 1));
            this.errorsRequiredCorrectInput.disabled = requireAll;
            this.errorsRequiredCorrectInput.classList.toggle("opacity-60", requireAll);
            this.errorsRequiredCorrectInput.classList.toggle("cursor-not-allowed", requireAll);
            if (requireAll || forceInputUpdate || changed) {
                this.errorsRequiredCorrectInput.value = String(
                    Number.isFinite(this.errorDetection.requiredCorrect) ? this.errorDetection.requiredCorrect : minAllowed
                );
            }
        }
        if (changed) {
            const content = this.ensureTaskContentObject();
            if (content) {
                this.applyErrorsRequiredCorrectToContent(content);
            }
        }
        this.updateErrorsRequiredCurrentLabel();
    }

    updateErrorsRequiredCurrentLabel() {
        if (!this.errorsPaneInitialized || !this.errorsRequiredCurrentLabel) return;
        const value = Number.isFinite(this.errorDetection.requiredCorrect) ? this.errorDetection.requiredCorrect : 0;
        this.errorsRequiredCurrentLabel.textContent = String(value);
    }

    ensureTaskContentObject() {
        if (!this.task) return null;
        if (!this.task.task_data) {
            this.task.task_data = {};
        }
        if (!this.task.task_data.content || typeof this.task.task_data.content !== "object") {
            this.task.task_data.content = {};
        }
        return this.task.task_data.content;
    }

    loadReferenceDataFromContent(content) {
        if (!content) return;
        const text =
            typeof content.reference_text === "string"
                ? content.reference_text.slice(0, this.referenceCharLimit)
                : "";
        const spans = Array.isArray(content.reference_spans) ? content.reference_spans : [];
        this.referenceData = {
            text,
            spans: spans
                .map((span) => ({
                    start: Number(span?.start ?? 0),
                    end: Number(span?.end ?? 0)
                }))
                .filter((span) => Number.isFinite(span.start) && Number.isFinite(span.end))
        };
        this.sanitizeReferenceSpansAgainstText({ skipRender: true, referenceText: text });
        content.reference_text = this.referenceData.text;
        content.reference_spans = this.referenceData.spans.map((span) => ({ ...span }));
    }

    applyReferenceDataToContent(content) {
        if (!content || !this.isErrorDetectionTask()) return;
        const referenceText = this.referenceData?.text ?? "";
        const spans = Array.isArray(this.referenceData?.spans) ? this.referenceData.spans : [];
        content.reference_text = referenceText;
        content.reference_spans = spans.map((span) => ({
            start: span.start,
            end: span.end
        }));
    }

    sanitizeReferenceSpansAgainstText(options = {}) {
        const referenceText = typeof options.referenceText === "string" ? options.referenceText : this.referenceData?.text || "";
        const maxLen = referenceText.length;
        const spans = Array.isArray(this.referenceData?.spans) ? this.referenceData.spans : [];
        let changed = false;
        for (let i = spans.length - 1; i >= 0; i -= 1) {
            const span = spans[i];
            if (!span || !Number.isFinite(span.start) || !Number.isFinite(span.end)) {
                spans.splice(i, 1);
                changed = true;
                continue;
            }
            const start = Math.max(0, Math.min(span.start, maxLen));
            const end = Math.max(start, Math.min(span.end, maxLen));
            if (end <= start) {
                spans.splice(i, 1);
                changed = true;
                continue;
            }
            if (start !== span.start || end !== span.end) {
                span.start = start;
                span.end = end;
                changed = true;
            }
        }
        if (changed && !options.skipRender) {
            this.renderReferenceSpanList?.();
            this.renderReferencePreview?.();
        }
    }

    enableErrorDetectionEditor() {
        const content = this.getTaskContentForSave();
        this.applyReferenceDataToContent(content);
        const settings = this.getTaskSettingsForSave();
        const wasEnabled = this.errorDetection.enabled;
        this.errorDetection.enabled = true;
        this.task.task_data.subtype = "error_detection";

        if (typeof content.mode !== "string") {
            content.mode = this.errorDetection.mode || "text_errors";
        }
        this.errorDetection.mode = content.mode === "text_choice" ? "text_choice" : "text_errors";
        this.currentSubtaskMode = this.getSubpaneKeyForMode(this.errorDetection.mode);

        if (typeof content.text !== "string") {
            content.text = this.errorDetection.text || "";
        }
        this.errorDetection.text = content.text;

        const derived = this.deriveErrorsRequiredCorrect(content);
        this.errorDetection.requiredCorrect = derived.value;
        this.errorDetection.requiredCorrectManual = derived.manual;
        this.applyErrorsRequiredCorrectToContent(content);
        this.loadReferenceDataFromContent(content);

        if (!Array.isArray(content.error_spans)) {
            content.error_spans = [...this.errorDetection.errorSpans];
        } else {
            this.errorDetection.errorSpans = content.error_spans;
        }

        if (!Array.isArray(content.options)) {
            content.options = [...this.errorDetection.options];
        }
        this.populateErrorsPaneFromState();
        this.populateReferencePaneFromState();
        this.refreshDifficultyAuthoringControls().catch((error) => {
            console.warn("[ClickEditor] difficulty authoring refresh failed", error);
        });
    }

    initErrorsPaneComponents() {
        if (this.errorsPaneInitialized || !this.errorsModePane) return;
        const scope = this.errorsModePane;
        this.errorsPromptPreviewEl = scope.querySelector("[data-errors-prompt-preview]");
        this.errorsTextEditor = scope.querySelector("[data-errors-text-editor]");
        this.errorsHighlightLayer = scope.querySelector("[data-errors-highlight-layer]");
        this.errorsAddSpanBtn = scope.querySelector("[data-errors-add-span-btn]");
        this.errorsSelectionHint = scope.querySelector("[data-errors-selection-hint]");
        this.errorsRequiredCorrectInput = scope.querySelector("[data-errors-required-correct]");
        this.errorsRequiredCurrentLabel = scope.querySelector("[data-errors-required-current]");
        this.errorsTotalCountLabel = scope.querySelector("[data-errors-total-count]");
        this.errorsRequireAllCheckbox = scope.querySelector("[data-errors-require-all]");
        this.errorsClearAllBtn = scope.querySelector("[data-errors-clear-all]");
        this.errorsSpanList = scope.querySelector("[data-errors-span-list]");
        this.errorsSpanEmptyState = scope.querySelector("[data-errors-spans-empty]");
        this.choicePromptPreviewEl = scope.querySelector("[data-choice-prompt-preview]");
        this.choiceOptionsList = scope.querySelector("[data-choice-options-list]");
        this.choiceOptionsEmptyState = scope.querySelector("[data-choice-options-empty]");
        this.choiceAddOptionBtn = scope.querySelector("[data-choice-add-option]");
        this.choiceWarning = scope.querySelector("[data-choice-warning]");
        this.promptToggleBtn = scope.querySelector("[data-prompt-toggle]") || this.promptToggleBtn;
        this.promptAreaWrapper = scope.querySelector("[data-prompt-area]") || this.promptAreaWrapper;
        this.choicePromptToggleBtn = scope.querySelector("[data-choice-prompt-toggle]") || this.choicePromptToggleBtn;
        this.choicePromptAreaWrapper = scope.querySelector("[data-choice-prompt-area]") || this.choicePromptAreaWrapper;
        this.choicePromptTextarea = scope.querySelector("#choice-prompt-textarea") || this.choicePromptTextarea;

        this.referenceSection = scope.querySelector("[data-reference-section]");
        this.referenceTextEditor = scope.querySelector("[data-reference-text-editor]");
        this.referenceHighlightLayer = scope.querySelector("[data-reference-highlight-layer]");
        this.referenceAddSpanBtn = scope.querySelector("[data-reference-add-span-btn]");
        this.referenceSelectionHint = scope.querySelector("[data-reference-selection-hint]");
        this.referenceSpanList = scope.querySelector("[data-reference-span-list]");
        this.referenceSpanEmptyState = scope.querySelector("[data-reference-spans-empty]");
        this.referenceCopyBtn = scope.querySelector("[data-reference-copy-btn]");
        this.referenceClearAllBtn = scope.querySelector("[data-reference-clear-all]");
        this.referenceCharCounter = scope.querySelector("[data-reference-char-counter]");
        this.textPaneToggleButtons = Array.from(scope.querySelectorAll("[data-pane-toggle]"));
        this.textPanes = Array.from(scope.querySelectorAll("[data-pane]"));

        this.errorsPaneInitialized = true;

        if (this.errorsTextEditor) {
            this.errorsTextEditor.addEventListener("input", () => this.handleErrorsTextInput());
            ["select", "keyup", "click"].forEach((eventName) => {
                this.errorsTextEditor.addEventListener(eventName, () => this.handleErrorsTextSelection());
            });
            this.errorsTextEditor.addEventListener("scroll", () => this.syncErrorsHighlightScroll());
        }

        if (this.errorsAddSpanBtn) {
            this.errorsAddSpanBtn.addEventListener("click", () => this.handleErrorsAddSpan());
        }

        if (this.errorsRequiredCorrectInput && !this.errorsRequiredCorrectInputListenerAttached) {
            this.errorsRequiredCorrectInputListenerAttached = true;
            this.errorsRequiredCorrectInput.addEventListener("input", () => this.handleErrorsRequiredCorrectInput());
            this.errorsRequiredCorrectInput.addEventListener("blur", () => this.handleErrorsRequiredCorrectInput());
        }

        if (this.errorsRequireAllCheckbox && !this.errorsRequireAllListenerAttached) {
            this.errorsRequireAllListenerAttached = true;
            this.errorsRequireAllCheckbox.addEventListener("change", () => this.handleErrorsRequireAllChange());
        }

        if (this.choicePromptTextarea && !this.choicePromptInputListenerAttached) {
            this.choicePromptInputListenerAttached = true;
            this.choicePromptTextarea.addEventListener("input", () => {
                const content = this.ensureTaskContentObject();
                if (content) {
                    const val = this.choicePromptTextarea.value ?? "";
                    content.choice_prompt = val;
                    if (this.errorDetection.mode === "text_choice") {
                        content.prompt = val;
                    }
                }
                this.markUnsaved();
                this.updateChoicePromptPreview();
            });
        }

        if (this.errorsClearAllBtn) {
            this.errorsClearAllBtn.addEventListener("click", () => this.handleErrorsClearAll());
        }

        if (this.choiceAddOptionBtn) {
            this.choiceAddOptionBtn.addEventListener("click", () => this.handleChoiceAddOption());
        }

        this.populateErrorsPaneFromState();
        this.initReferencePaneComponents();
        this.initTextPaneToggle();
        this.initPromptToggle();
        this.initChoicePromptToggle();
    }

    populateErrorsPaneFromState() {
        if (!this.errorsPaneInitialized) {
            return;
        }
        if (this.errorsPromptPreviewEl) {
            const prompt = this.task?.task_data?.content?.prompt || "";
            this.errorsPromptPreviewEl.textContent = prompt ? prompt : "—";
        }
        if (this.choicePromptTextarea) {
            const content = this.task?.task_data?.content || {};
            const savedChoicePrompt = content.choice_prompt || content.prompt || "";
            this.choicePromptTextarea.value = savedChoicePrompt;
        }
        if (this.errorsTextEditor) {
            this.errorsTextEditor.value = this.errorDetection.text || "";
        }
        if (this.errorsRequireAllCheckbox) {
            const requireAll = this.task?.task_data?.content?.require_all_errors ?? true;
            this.errorsRequireAllCheckbox.checked = requireAll;
        }
        this.updateErrorsTotalCount();
        this.refreshErrorsRequiredCorrectUI(true);
        this.renderErrorsHighlightLayer();
        this.renderErrorsSpanList();
        this.updateErrorsAddButtonState();
        this.populateChoicePaneFromState();
    }

    renderErrorsHighlightLayer() {
        if (!this.errorsPaneInitialized || !this.errorsHighlightLayer || !this.errorsTextEditor) {
            return;
        }
        const text = this.errorDetection.text || "";
        if (!text) {
            this.errorsHighlightLayer.innerHTML = "";
            this.syncErrorsHighlightScroll();
            return;
        }
        const spans = [...this.getErrorSpansArray()];
        const html = this.renderSpansToHtml(text, spans, "highlight-error");

        this.errorsHighlightLayer.innerHTML = html;
        this.syncErrorsHighlightScroll();
    }

    syncErrorsHighlightScroll() {
        if (!this.errorsHighlightLayer || !this.errorsTextEditor) return;
        const scrollTop = this.errorsTextEditor.scrollTop || 0;
        const scrollLeft = this.errorsTextEditor.scrollLeft || 0;
        this.errorsHighlightLayer.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
    }

    // --- Helper for processing spans (handles overlaps) ---
    renderSpansToHtml(text, spans, highlightClass) {
        if (!text) return "";
        const len = text.length;

        // 1. Collect all boundary points (start and end)
        const points = new Set([0, len]);
        spans.forEach(span => {
            const start = Math.max(0, Math.min(span.start ?? 0, len));
            const end = Math.max(start, Math.min(span.end ?? start, len));
            if (end > start) {
                points.add(start);
                points.add(end);
            }
        });

        // 2. Sort points to create atomic intervals
        const sortedPoints = Array.from(points).sort((a, b) => a - b);

        const segments = [];

        // 3. Iterate intervals and determine if highlighted
        for (let i = 0; i < sortedPoints.length - 1; i++) {
            const start = sortedPoints[i];
            const end = sortedPoints[i + 1];
            const mid = (start + end) / 2; // Sample point to check overlap

            // Check if this interval is covered by ANY span
            const isHighlighted = spans.some(span => {
                const s = Math.max(0, Math.min(span.start ?? 0, len));
                const e = Math.max(s, Math.min(span.end ?? s, len));
                return s <= mid && e >= mid;
            });

            segments.push({ start, end, isHighlighted });
        }

        // 4. Build HTML
        return segments.map(seg => {
            const content = text.slice(seg.start, seg.end);
            if (!content) return "";
            const escaped = escapeHtml(content);
            if (seg.isHighlighted) {
                return `<span class="${highlightClass}">${escaped}</span>`;
            }
            return `<span>${escaped}</span>`;
        }).join("");
    }

    initReferencePaneComponents() {
        if (this.referencePaneInitialized || !this.errorsModePane) return;
        const scope = this.errorsModePane;
        this.referenceSection = scope.querySelector("[data-reference-section]");
        this.referenceTextEditor = scope.querySelector("[data-reference-text-editor]");
        this.referenceHighlightLayer = scope.querySelector("[data-reference-highlight-layer]");
        this.referenceAddSpanBtn = scope.querySelector("[data-reference-add-span-btn]");
        this.referenceSelectionHint = scope.querySelector("[data-reference-selection-hint]");
        this.referenceSpanList = scope.querySelector("[data-reference-span-list]");
        this.referenceSpanEmptyState = scope.querySelector("[data-reference-spans-empty]");
        this.referenceCopyBtn = scope.querySelector("[data-reference-copy-btn]");
        this.referenceClearAllBtn = scope.querySelector("[data-reference-clear-all]");
        this.referenceCharCounter = scope.querySelector("[data-reference-char-counter]");

        if (!this.referenceSection) {
            this.referencePaneInitialized = true;
            return;
        }

        if (this.referenceTextEditor) {
            this.referenceTextEditor.addEventListener("input", () => this.handleReferenceTextInput());
            ["select", "click", "keyup"].forEach((eventName) => {
                this.referenceTextEditor.addEventListener(eventName, () => this.handleReferenceTextSelection());
            });
            this.referenceTextEditor.addEventListener("scroll", () => this.syncReferenceHighlightScroll());
        }

        if (this.referenceAddSpanBtn) {
            this.referenceAddSpanBtn.addEventListener("click", () => this.handleReferenceAddSpan());
        }

        if (this.referenceCopyBtn) {
            this.referenceCopyBtn.addEventListener("click", () => this.handleReferenceCopyFromErrors());
        }

        if (this.referenceClearAllBtn) {
            this.referenceClearAllBtn.addEventListener("click", () => this.handleReferenceClearAll());
        }

        this.referencePaneInitialized = true;
        this.populateReferencePaneFromState();
    }

    populateReferencePaneFromState() {
        if (!this.referencePaneInitialized) {
            return;
        }
        if (this.referenceTextEditor) {
            this.referenceTextEditor.value = this.referenceData.text || "";
        }
        this.updateReferenceCharCounter();
        this.updateReferenceAddButtonState();
        this.renderReferencePreview();
        this.renderReferenceSpanList();
    }

    initTextPaneToggle() {
        if (!this.textPaneToggleButtons?.length || !this.textPanes?.length) return;
        this.textPaneToggleButtons.forEach((btn) => {
            btn.addEventListener("click", () => {
                const key = btn.dataset.paneToggle || "primary";
                this.setActiveTextPane(key);
            });
        });
        const initial =
            this.textPaneToggleButtons.find((btn) => btn.classList.contains("pane-active"))?.dataset.paneToggle ||
            this.currentTextPane ||
            "primary";
        this.setActiveTextPane(initial);
    }

    setActiveTextPane(key) {
        this.currentTextPane = key === "reference" ? "reference" : "primary";
        this.updateTextPaneVisibility();
    }

    updateTextPaneVisibility() {
        if (!this.textPanes?.length || !this.textPaneToggleButtons?.length) return;
        this.textPanes.forEach((pane) => {
            const shouldShow = pane.dataset.pane === this.currentTextPane;
            pane.classList.toggle("hidden", !shouldShow);
        });
        this.textPaneToggleButtons.forEach((btn) => {
            const isActive = btn.dataset.paneToggle === this.currentTextPane;
            this.currentTextPane = isActive ? btn.dataset.paneToggle : this.currentTextPane;
        });
        this.textPaneToggleButtons.forEach((btn) => {
            const isActive = btn.dataset.paneToggle === this.currentTextPane;
            const icon = btn.querySelector(".material-symbols-outlined");
            btn.classList.toggle("pane-active", isActive);
            btn.classList.toggle("pane-inactive", !isActive);

            // Clean up any inline styles
            btn.style.cssText = "";
            if (icon) {
                icon.style.cssText = "";
            }

            if (isActive) {
                btn.classList.add("bg-primary", "text-primary-contrast", "border-primary");
                btn.classList.remove("bg-surface-1", "text-text-main", "border-border-subtle", "bg-text-main");
            } else {
                btn.classList.remove("bg-primary", "text-primary-contrast", "border-primary", "bg-text-main");
                btn.classList.add("bg-surface-1", "text-text-main", "border", "border-border-subtle");
            }
        });
    }

    updateReferenceCharCounter() {
        if (!this.referenceCharCounter) return;
        const len = (this.referenceData.text || "").length;
        this.referenceCharCounter.textContent = `${len}`;
    }

    handleReferenceTextInput() {
        if (!this.referenceTextEditor) return;
        const newValue = this.referenceTextEditor.value ?? "";
        if (this.referenceData.text === newValue) {
            this.handleReferenceTextSelection();
            return;
        }
        this.referenceData.text = newValue.slice(0, this.referenceCharLimit);
        if (this.referenceTextEditor.value !== this.referenceData.text) {
            this.referenceTextEditor.value = this.referenceData.text;
        }
        this.updateReferenceCharCounter();
        this.sanitizeReferenceSpansAgainstText({ referenceText: this.referenceData.text });
        this.renderReferencePreview();
        this.renderReferenceSpanList();
        this.updateReferenceAddButtonState();
        this.markUnsaved();
    }

    handleReferenceTextSelection() {
        if (!this.referenceTextEditor) return;
        const start = this.referenceTextEditor.selectionStart ?? 0;
        const end = this.referenceTextEditor.selectionEnd ?? start;
        if (typeof start !== "number" || typeof end !== "number" || start === end) {
            this.referenceSelection = null;
        } else {
            const rawStart = Math.max(0, Math.min(start, end));
            const rawEnd = Math.max(0, Math.max(start, end));
            const text = this.referenceTextEditor.value ?? "";
            let trimmedStart = rawStart;
            let trimmedEnd = rawEnd;
            while (trimmedStart < trimmedEnd && /\s/.test(text.charAt(trimmedStart))) {
                trimmedStart += 1;
            }
            while (trimmedEnd > trimmedStart && /\s/.test(text.charAt(trimmedEnd - 1))) {
                trimmedEnd -= 1;
            }
            if (trimmedEnd <= trimmedStart) {
                this.referenceSelection = null;
            } else {
                this.referenceSelection = { start: trimmedStart, end: trimmedEnd };
            }
        }
        this.updateReferenceAddButtonState();
    }

    updateReferenceAddButtonState() {
        if (!this.referenceAddSpanBtn) return;
        const hasSelection = Boolean(this.referenceSelection && this.referenceSelection.end > this.referenceSelection.start);
        this.referenceAddSpanBtn.disabled = !hasSelection;
        if (this.referenceSelectionHint) {
            this.referenceSelectionHint.classList.toggle("text-text-muted", hasSelection);
            this.referenceSelectionHint.classList.toggle("text-text-muted", !hasSelection);
        }
    }

    getReferenceSpansArray() {
        if (!Array.isArray(this.referenceData.spans)) {
            this.referenceData.spans = [];
        }
        return this.referenceData.spans;
    }

    handleReferenceAddSpan() {
        if (!this.referenceSelection) return;
        const text = this.referenceData.text || "";
        if (!text) return;
        const { start, end } = this.referenceSelection;
        if (end <= start) return;
        const spans = this.getReferenceSpansArray();
        spans.push({ start, end });
        this.referenceSelection = null;
        this.sanitizeReferenceSpansAgainstText({ referenceText: text });
        this.renderReferenceSpanList();
        this.renderReferencePreview();
        this.updateReferenceAddButtonState();
        this.markUnsaved();
    }

    handleReferenceDeleteSpan(index) {
        const spans = this.getReferenceSpansArray();
        if (index < 0 || index >= spans.length) return;
        spans.splice(index, 1);
        this.renderReferenceSpanList();
        this.renderReferencePreview();
        this.markUnsaved();
    }

    handleReferenceJumpToSpan(index) {
        if (!this.referenceTextEditor) return;
        const spans = this.getReferenceSpansArray();
        if (index < 0 || index >= spans.length) return;
        const text = this.referenceData.text || "";
        const start = Math.max(0, Math.min(spans[index].start ?? 0, text.length));
        const end = Math.max(start, Math.min(spans[index].end ?? start, text.length));
        this.referenceTextEditor.focus();
        this.referenceTextEditor.setSelectionRange(start, end);
        this.handleReferenceTextSelection();
    }

    handleReferenceClearAll() {
        const spans = this.getReferenceSpansArray();
        if (!spans.length) return;
        spans.splice(0, spans.length);
        this.renderReferenceSpanList();
        this.renderReferencePreview();
        this.markUnsaved();
    }

    handleReferenceCopyFromErrors() {
        const sourceText = this.errorDetection?.text || this.task?.task_data?.content?.text || "";
        if (!sourceText) return;
        this.referenceData.text = sourceText.slice(0, this.referenceCharLimit);
        this.referenceData.spans = [];
        if (this.referenceTextEditor) {
            this.referenceTextEditor.value = this.referenceData.text;
        }
        this.updateReferenceCharCounter();
        this.sanitizeReferenceSpansAgainstText({ referenceText: this.referenceData.text });
        this.renderReferencePreview();
        this.renderReferenceSpanList();
        this.markUnsaved();
    }

    renderReferencePreview() {
        if (!this.referencePaneInitialized || !this.referenceHighlightLayer || !this.referenceTextEditor) return;
        const text = this.referenceData.text || "";
        if (!text) {
            this.referenceHighlightLayer.innerHTML = "";
            this.referenceHighlightLayer.classList.add("text-text-disabled");
            return;
        }
        const spans = [...this.getReferenceSpansArray()];
        const html = this.renderSpansToHtml(text, spans, "highlight-reference");

        this.referenceHighlightLayer.innerHTML = html;
        this.referenceHighlightLayer.classList.remove("text-text-disabled");
        this.syncReferenceHighlightScroll();
    }

    syncReferenceHighlightScroll() {
        if (!this.referenceHighlightLayer || !this.referenceTextEditor) return;
        const scrollTop = this.referenceTextEditor.scrollTop || 0;
        const scrollLeft = this.referenceTextEditor.scrollLeft || 0;
        this.referenceHighlightLayer.style.transform = `translate(${-scrollLeft}px, ${-scrollTop}px)`;
    }

    renderReferenceSpanList() {
        if (!this.referencePaneInitialized || !this.referenceSpanList || !this.referenceSpanEmptyState) return;
        const spans = this.getReferenceSpansArray();
        if (!spans.length) {
            this.referenceSpanEmptyState.classList.remove("hidden");
            this.referenceSpanList.innerHTML = "";
            return;
        }
        this.referenceSpanEmptyState.classList.add("hidden");
        const text = this.referenceData.text || "";
        const rows = spans
            .map((span, index) => {
                const start = span.start ?? 0;
                const end = span.end ?? start;
                const snippet = text.slice(start, end) || "";
                return `
                    <tr data-reference-span-row data-span-index="${index}">
                        <td class="px-4 py-3 text-xs font-semibold text-text-secondary align-top">${index + 1}</td>
                        <td class="px-4 py-3 align-top">
                            <div class="text-sm font-mono bg-surface-1 rounded border border-dashed border-border-subtle px-2 py-1">
                                ${snippet ? escapeHtml(snippet) : `<span class="text-text-disabled">${wt('ce.k025', 'Пусто')}</span>`}
                            </div>
                            <div class="mt-2 text-xs text-text-secondary>${wt('ce.k026', 'Диапазон: ')}${start}–${end}</div>
                        </td>
                        <td class="px-4 py-3 align-top">
                            <div class="flex flex-col gap-2 items-end">
                                <button type="button" class="click-reference-span-action click-reference-span-action--jump px-3 py-1.5 text-xs font-semibold text-success-dark border border-success-light rounded-lg transition" data-reference-action="jump">
                                    ${wt('ce.k027', 'Перейти')}
                                </button>
                                <button type="button" class="click-reference-span-action click-reference-span-action--delete px-3 py-1.5 text-xs font-semibold text-error border border-error-light rounded-lg transition" data-reference-action="delete">
                                    ${wt('ce.k028', 'Удалить')}
                                </button>
                            </div>
                        </td>
                    </tr>
                `;
            })
            .join("");
        this.referenceSpanList.innerHTML = rows;
        this.attachReferenceSpanListEvents();
    }

    attachReferenceSpanListEvents() {
        if (!this.referenceSpanList) return;
        this.referenceSpanList.querySelectorAll("[data-reference-action='jump']").forEach((button) => {
            button.addEventListener("click", (event) => {
                const row = event.currentTarget.closest("[data-span-index]");
                const index = Number(row?.dataset?.spanIndex ?? "-1");
                this.handleReferenceJumpToSpan(index);
            });
        });
        this.referenceSpanList.querySelectorAll("[data-reference-action='delete']").forEach((button) => {
            button.addEventListener("click", (event) => {
                const row = event.currentTarget.closest("[data-span-index]");
                const index = Number(row?.dataset?.spanIndex ?? "-1");
                this.handleReferenceDeleteSpan(index);
            });
        });
    }

    updateErrorsPromptPreview() {
        if (!this.errorsPaneInitialized || !this.errorsPromptPreviewEl) return;
        const promptInput = this.promptArea ? this.promptArea.value.trim() : "";
        const prompt = promptInput || this.task?.task_data?.content?.prompt || "";
        const value = prompt || getDEFAULT_ERRORS_PROMPT();
        this.errorsPromptPreviewEl.textContent = value;
    }

    updateChoicePromptPreview() {
        if (!this.errorsPaneInitialized || !this.choicePromptPreviewEl) return;
        const promptInput = this.choicePromptTextarea ? this.choicePromptTextarea.value.trim() : "";
        const fallbackPromptInput = this.promptArea ? this.promptArea.value.trim() : "";
        const content = this.task?.task_data?.content || {};
        const promptFromContent = content.choice_prompt || content.prompt || "";
        const prompt = promptInput || fallbackPromptInput || promptFromContent || "";
        const value = prompt || getDEFAULT_CHOICE_PROMPT();
        this.choicePromptPreviewEl.textContent = value;
    }

    populateChoicePaneFromState() {
        if (!this.errorsPaneInitialized) return;
        this.updateChoicePromptPreview();
        this.renderChoiceOptionsList();
        this.updateChoiceValidationWarning();
    }

    getChoiceOptionsArray() {
        if (!Array.isArray(this.errorDetection.options)) {
            this.errorDetection.options = [];
        }
        const content = this.ensureTaskContentObject();
        if (content && !Array.isArray(content.options)) {
            content.options = this.errorDetection.options;
        }
        return this.errorDetection.options;
    }

    generateChoiceOptionId() {
        this.choiceOptionsIdCounter += 1;
        return `choice_option_${this.choiceOptionsIdCounter}`;
    }

    handleChoiceAddOption() {
        const options = this.getChoiceOptionsArray();
        const newOption = {
            id: this.generateChoiceOptionId(),
            text: "",
            is_correct: options.length === 0
        };
        options.push(newOption);
        const content = this.ensureTaskContentObject();
        if (content) {
            content.options = options;
        }
        this.ensureSingleCorrectOption();
        this.renderChoiceOptionsList();
        this.updateChoiceValidationWarning();
        this.markUnsaved();
    }

    handleChoiceDeleteOption(optionId) {
        const options = this.getChoiceOptionsArray();
        const index = options.findIndex((opt) => opt.id === optionId);
        if (index === -1) return;
        options.splice(index, 1);
        if (options.length && !options.some((opt) => opt.is_correct)) {
            options[0].is_correct = true;
        }
        this.renderChoiceOptionsList();
        this.updateChoiceValidationWarning();
        this.markUnsaved();
    }

    handleChoiceTextInput(optionId, value) {
        const options = this.getChoiceOptionsArray();
        const option = options.find((opt) => opt.id === optionId);
        if (!option) return;
        const next = value ?? "";
        if (option.text === next) return;
        option.text = next;
        this.markUnsaved();
    }

    handleChoiceCorrectToggle(optionId) {
        const options = this.getChoiceOptionsArray();
        let changed = false;
        options.forEach((opt) => {
            const shouldBeCorrect = opt.id === optionId;
            if (opt.is_correct !== shouldBeCorrect) {
                opt.is_correct = shouldBeCorrect;
                changed = true;
            }
        });
        if (changed) {
            this.renderChoiceOptionsList();
            this.updateChoiceValidationWarning();
            this.markUnsaved();
        }
    }

    ensureSingleCorrectOption() {
        const options = this.getChoiceOptionsArray();
        if (!options.length) return;
        const correct = options.filter((opt) => opt.is_correct);
        if (correct.length === 1) return;
        options.forEach((opt, index) => {
            opt.is_correct = index === 0;
        });
    }

    renderChoiceOptionsList() {
        if (!this.errorsPaneInitialized || !this.choiceOptionsList || !this.choiceOptionsEmptyState) return;
        const options = this.getChoiceOptionsArray();
        if (!options.length) {
            this.choiceOptionsEmptyState.classList.remove("hidden");
            this.choiceOptionsList.innerHTML = "";
            this.updateChoiceValidationWarning();
            return;
        }

        this.choiceOptionsEmptyState.classList.add("hidden");
        const rows = options
            .map((option) => {
                const isCorrect = Boolean(option.is_correct);
                const borderClass = isCorrect ? "border-2 border-primary" : "border border-border-subtle";
                const badge = isCorrect
                    ? `<div class="absolute -top-2.5 left-4 px-2 py-0.5 bg-primary text-primary-contrast text-[10px] uppercase font-bold tracking-wider rounded">
                            ${wt('ce.k029', 'Правильный')}
                       </div>`
                    : "";
                return `
                    <div class="relative flex items-start gap-4 p-4 rounded-xl ${borderClass} bg-surface-1 shadow-sm hover:border-border-color transition-colors" data-choice-option-id="${option.id}">
                        <div class="pt-1.5">
                            <input type="radio" name="${this.choiceOptionsRadioName}" class="w-5 h-5 text-primary border-border-subtle bg-surface-2 focus:ring-primary cursor-pointer"
                                data-action="choice-correct" data-option-id="${option.id}" ${isCorrect ? "checked" : ""}/>
                        </div>
                        <div class="flex-1">
                            <textarea class="w-full bg-transparent border-0 p-0 text-sm leading-relaxed text-text-main placeholder-text-disabled focus:ring-0 resize-none custom-scrollbar h-24" spellcheck="false"
                                data-action="choice-text" data-option-id="${option.id}">${escapeHtml(option.text || "")}</textarea>
                        </div>
                        <button class="text-text-disabled hover:text-error transition-colors p-1.5 rounded-lg hover:bg-error-lighter" type="button" data-action="choice-delete" data-option-id="${option.id}">
                            <span class="material-symbols-outlined text-[20px]">delete</span>
                        </button>
                        ${badge}
                    </div>
                `;
            })
            .join("");
        this.choiceOptionsList.innerHTML = rows;
        this.attachChoiceOptionEvents();
        this.updateChoiceValidationWarning();
    }

    attachChoiceOptionEvents() {
        if (!this.choiceOptionsList) return;
        this.choiceOptionsList.querySelectorAll("[data-action='choice-delete']").forEach((button) => {
            button.addEventListener("click", (event) => {
                const optionId = event.currentTarget.dataset.optionId;
                this.handleChoiceDeleteOption(optionId);
            });
        });
        this.choiceOptionsList.querySelectorAll("[data-action='choice-text']").forEach((textarea) => {
            textarea.addEventListener("input", (event) => {
                const optionId = event.currentTarget.dataset.optionId;
                this.handleChoiceTextInput(optionId, event.currentTarget.value);
            });
        });
        this.choiceOptionsList.querySelectorAll("[data-action='choice-correct']").forEach((radio) => {
            radio.addEventListener("change", (event) => {
                if (!event.currentTarget.checked) return;
                const optionId = event.currentTarget.dataset.optionId;
                this.handleChoiceCorrectToggle(optionId);
            });
        });
    }

    updateChoiceValidationWarning() {
        if (!this.choiceWarning) return;
        const options = this.getChoiceOptionsArray();
        const hasEnoughOptions = options.length >= 2;
        const correctCount = options.filter((opt) => opt.is_correct).length;
        const isValid = hasEnoughOptions && correctCount === 1;
        this.choiceWarning.classList.toggle("hidden", isValid || !options.length);
    }

    handleErrorsTextInput() {
        const textarea = this.errorsTextEditor;
        if (!textarea) return;
        const newValue = textarea.value ?? "";
        if (this.errorDetection.text === newValue) {
            this.handleErrorsTextSelection();
            return;
        }
        this.errorDetection.text = newValue;
        const content = this.ensureTaskContentObject();
        if (content) {
            content.text = newValue;
        }
        this.errorsTextSelection = null;
        this.sanitizeErrorSpansAgainstText();
        this.renderErrorsHighlightLayer();
        this.renderErrorsSpanList();
        this.updateErrorsAddButtonState();
        this.markUnsaved();
    }

    handleErrorsTextSelection() {
        const textarea = this.errorsTextEditor;
        if (!textarea) return;
        const start = textarea.selectionStart ?? 0;
        const end = textarea.selectionEnd ?? start;
        if (typeof start !== "number" || typeof end !== "number" || start === end) {
            this.errorsTextSelection = null;
        } else {
            const rawStart = Math.max(0, Math.min(start, end));
            const rawEnd = Math.max(0, Math.max(start, end));
            const text = textarea.value ?? "";
            let trimmedStart = rawStart;
            let trimmedEnd = rawEnd;
            while (trimmedStart < trimmedEnd && /\s/.test(text.charAt(trimmedStart))) {
                trimmedStart += 1;
            }
            while (trimmedEnd > trimmedStart && /\s/.test(text.charAt(trimmedEnd - 1))) {
                trimmedEnd -= 1;
            }
            if (trimmedEnd <= trimmedStart) {
                this.errorsTextSelection = null;
            } else {
                this.errorsTextSelection = { start: trimmedStart, end: trimmedEnd };
            }
        }
        this.updateErrorsAddButtonState();
    }

    updateErrorsAddButtonState() {
        if (!this.errorsAddSpanBtn) return;
        const hasSelection = Boolean(this.errorsTextSelection && this.errorsTextSelection.end > this.errorsTextSelection.start);
        this.errorsAddSpanBtn.disabled = !hasSelection;
        if (this.errorsSelectionHint) {
            this.errorsSelectionHint.classList.toggle("text-text-muted", hasSelection);
            this.errorsSelectionHint.classList.toggle("text-text-disabled", !hasSelection);
        }
    }

    getErrorSpansArray() {
        if (!Array.isArray(this.errorDetection.errorSpans)) {
            this.errorDetection.errorSpans = [];
        }
        const content = this.ensureTaskContentObject();
        if (content && !Array.isArray(content.error_spans)) {
            content.error_spans = this.errorDetection.errorSpans;
        }
        return this.errorDetection.errorSpans;
    }

    handleErrorsAddSpan() {
        if (!this.errorsTextSelection) return;
        const text = this.errorDetection.text || "";
        if (!text) return;
        const { start, end } = this.errorsTextSelection;
        if (end <= start) return;
        const spans = this.getErrorSpansArray();
        spans.push({
            start,
            end,
            label: null,
            is_correct: false
        });
        const content = this.ensureTaskContentObject();
        if (content) {
            content.error_spans = spans;
        }
        this.errorsTextSelection = null;
        this.renderErrorsSpanList();
        this.renderErrorsHighlightLayer();
        this.updateErrorsAddButtonState();
        this.updateErrorsTotalCount();
        this.markUnsaved();
    }

    handleErrorsDeleteSpan(index) {
        const spans = this.getErrorSpansArray();
        if (index < 0 || index >= spans.length) return;
        spans.splice(index, 1);
        this.renderErrorsSpanList();
        this.renderErrorsHighlightLayer();
        this.updateErrorsTotalCount();
        this.markUnsaved();
    }

    handleErrorsJumpToSpan(index) {
        const spans = this.getErrorSpansArray();
        if (index < 0 || index >= spans.length) return;
        const textarea = this.errorsTextEditor;
        if (!textarea) return;
        const text = textarea.value || "";
        const start = Math.max(0, Math.min(spans[index].start ?? 0, text.length));
        const end = Math.max(start, Math.min(spans[index].end ?? start, text.length));
        textarea.focus();
        textarea.setSelectionRange(start, end);
        this.handleErrorsTextSelection();
    }

    handleErrorsLabelInput(index, value) {
        const spans = this.getErrorSpansArray();
        if (index < 0 || index >= spans.length) return;
        const label = value?.trim() || null;
        if (spans[index].label === label) {
            return;
        }
        spans[index].label = label;
        this.markUnsaved();
    }

    async handleErrorsClearAll() {
        const spans = this.getErrorSpansArray();
        if (!spans.length) return;
        const confirmed = await this.confirmAction({
            title: wt("ce.k030", "Очистить ошибки?"),
            message: wt("ce.k031", "Все отмеченные ошибки будут удалены."),
            confirmText: wt("ce.k032", "Очистить"),
            cancelText: wt("ce.k033", "Отмена"),
            variant: "error"
        });
        if (!confirmed) return;
        spans.splice(0, spans.length);
        this.errorsTextSelection = null;
        if (this.errorsTextEditor) {
            this.errorsTextEditor.setSelectionRange(0, 0);
        }
        this.renderErrorsSpanList();
        this.renderErrorsTextPreview();
        this.renderErrorsHighlightLayer();
        this.updateErrorsAddButtonState();
        this.updateErrorsTotalCount();
        this.refreshErrorsRequiredCorrectUI(true);
        this.markUnsaved();
    }

    sanitizeErrorSpansAgainstText() {
        const text = this.errorDetection.text || "";
        const len = text.length;
        const spans = this.getErrorSpansArray();
        let changed = false;
        for (let i = spans.length - 1; i >= 0; i -= 1) {
            const span = spans[i];
            const start = Math.max(0, Math.min(span.start ?? 0, len));
            const end = Math.max(start, Math.min(span.end ?? start, len));
            if (end <= start) {
                spans.splice(i, 1);
                changed = true;
                continue;
            }
            if (start !== span.start || end !== span.end) {
                span.start = start;
                span.end = end;
                changed = true;
            }
        }
        if (changed) {
            this.markUnsaved();
        }
        this.updateErrorsTotalCount();
    }

    handleErrorsRequireAllChange() {
        if (!this.errorsRequireAllCheckbox) return;
        const requireAll = Boolean(this.errorsRequireAllCheckbox.checked);
        const spans = this.getErrorSpansArray();
        const total = Math.max(spans.length, 0);
        const content = this.ensureTaskContentObject();
        if (content) {
            content.require_all_errors = requireAll;
        }
        if (requireAll) {
            this.errorDetection.requiredCorrectManual = false;
            this.errorDetection.requiredCorrect = total;
        } else {
            this.errorDetection.requiredCorrectManual = true;
            const minAllowed = total === 0 ? 0 : 1;
            if (!Number.isFinite(this.errorDetection.requiredCorrect) || this.errorDetection.requiredCorrect < minAllowed) {
                this.errorDetection.requiredCorrect = total;
            }
        }
        if (content) {
            this.applyErrorsRequiredCorrectToContent(content);
        }
        this.refreshErrorsRequiredCorrectUI(true);
        this.markUnsaved();
    }

    handleErrorsRequiredCorrectInput() {
        if (!this.errorsRequiredCorrectInput || this.isErrorsRequireAllEnabled()) return;
        const spans = this.getErrorSpansArray();
        const total = Math.max(spans.length, 0);
        const minAllowed = total === 0 ? 0 : 1;
        let value = parseInt(this.errorsRequiredCorrectInput.value, 10);
        if (!Number.isFinite(value) || value < minAllowed) {
            value = minAllowed;
        } else if (value > total) {
            value = total;
        }
        this.errorsRequiredCorrectInput.value = String(value);
        this.errorDetection.requiredCorrectManual = value >= minAllowed;
        const previous = this.errorDetection.requiredCorrect;
        if (previous === value) {
            return;
        }
        this.errorDetection.requiredCorrect = value;
        const content = this.ensureTaskContentObject();
        if (content) {
            this.applyErrorsRequiredCorrectToContent(content);
        }
        this.refreshErrorsRequiredCorrectUI(true);
        this.markUnsaved();
    }

    renderErrorsTextPreview() {
        if (!this.errorsPaneInitialized || !this.errorsTextPreview) return;
        const text = this.errorDetection.text || "";
        if (!text) {
            this.errorsTextPreview.innerHTML = `<span class="text-text-disabled text-xs">${wt('ce.k034', 'Нет текста')}</span>`;
            return;
        }
        const spans = [...this.getErrorSpansArray()].sort((a, b) => a.start - b.start);
        let cursor = 0;
        const len = text.length;
        const parts = [];

        const pushPlain = (segment) => {
            if (!segment) return;
            parts.push(`<span>${escapeHtml(segment)}</span>`);
        };

        spans.forEach((span, index) => {
            const start = Math.max(0, Math.min(span.start ?? 0, len));
            const end = Math.max(start, Math.min(span.end ?? start, len));
            if (end <= start) {
                return;
            }
            if (start > cursor) {
                pushPlain(text.slice(cursor, start));
            }
            const snippet = text.slice(start, end) || "";
            parts.push(
                `<span class="inline-flex items-center gap-1 bg-error-lighter text-error-text px-1.5 py-0.5 rounded border border-error-light cursor-pointer text-xs font-mono tracking-tight" data-errors-preview-span="${index}">${escapeHtml(snippet)}</span>`
            );
            cursor = end;
        });
        if (cursor < len) {
            pushPlain(text.slice(cursor));
        }
        this.errorsTextPreview.innerHTML = parts.join("");
    }

    renderErrorsSpanList() {
        if (!this.errorsPaneInitialized || !this.errorsSpanList || !this.errorsSpanEmptyState) return;
        const spans = this.getErrorSpansArray();
        if (!spans.length) {
            this.errorsSpanEmptyState.classList.remove("hidden");
            this.errorsSpanList.innerHTML = "";
            return;
        }
        this.errorsSpanEmptyState.classList.add("hidden");
        const text = this.errorDetection.text || "";
        const rows = spans
            .map((span, index) => {
                const start = span.start ?? 0;
                const end = span.end ?? start;
                const snippet = text.slice(start, end) || "";
                return `
                    <tr data-errors-span-row data-span-index="${index}">
                        <td class="px-4 py-3 text-xs font-semibold text-text-muted align-top">${index + 1}</td>
                        <td class="px-4 py-3 align-top">
                            <div class="text-sm font-mono bg-surface-2 rounded border border-dashed border-subtle px-2 py-1">
                                ${snippet ? escapeHtml(snippet) : `<span class="text-text-disabled">${wt('ce.k025', 'Пусто')}</span>`}
                            </div>
                            <div class="mt-2 text-xs text-text-muted>${wt('ce.k026', 'Диапазон: ')}${start}–${end}</div>
                        </td>
                        <td class="px-4 py-3 align-top">
                            <div class="flex flex-col gap-2 items-end">
                                <button type="button" class="px-3 py-1.5 text-xs font-semibold text-primary border border-primary rounded-lg hover:bg-primary-lighter transition" data-action="jump-span">
                                    ${wt('ce.k027', 'Перейти')}
                                </button>
                                <button type="button" class="px-3 py-1.5 text-xs font-semibold text-error border border-error-light rounded-lg hover:bg-error-lighter transition" data-action="delete-span">
                                    ${wt('ce.k028', 'Удалить')}
                                </button>
                            </div>
                        </td>
                    </tr>
                `;
            })
            .join("");
        this.errorsSpanList.innerHTML = rows;
        this.attachErrorsSpanListEvents();
    }

    attachErrorsSpanListEvents() {
        if (!this.errorsSpanList) return;
        this.errorsSpanList.querySelectorAll("[data-action='jump-span']").forEach((button) => {
            button.addEventListener("click", (event) => {
                const row = event.currentTarget.closest("[data-span-index]");
                const index = Number(row?.dataset?.spanIndex ?? "-1");
                this.handleErrorsJumpToSpan(index);
            });
        });
        this.errorsSpanList.querySelectorAll("[data-action='delete-span']").forEach((button) => {
            button.addEventListener("click", (event) => {
                const row = event.currentTarget.closest("[data-span-index]");
                const index = Number(row?.dataset?.spanIndex ?? "-1");
                this.handleErrorsDeleteSpan(index);
            });
        });
        this.errorsSpanList.querySelectorAll("[data-action='span-label']").forEach((input) => {
            input.addEventListener("input", (event) => {
                const target = event.currentTarget;
                const index = Number(target.dataset.spanIndex ?? "-1");
                this.handleErrorsLabelInput(index, target.value);
            });
        });
    }

    updateErrorsTotalCount() {
        if (!this.errorsPaneInitialized || !this.errorsTotalCountLabel) return;
        const spans = this.getErrorSpansArray();
        this.errorsTotalCountLabel.textContent = String(spans.length);
        this.syncErrorsRequiredCorrectWithTotal(spans.length);
    }

    async applyInitialModeFromUrl() {
        if (typeof window === 'undefined') return;
        const params = new URLSearchParams(window.location.search || '');
        const modeParam = (params.get('initial_mode') || params.get('subtype') || '').toLowerCase().trim();
        if (!modeParam) return;

        this.subtype = modeParam;
        if (!this.task) this.task = {};
        if (!this.task.task_data) this.task.task_data = {};
        this.task.task_data.subtype = modeParam;
        if (!this.task.task_data.content) this.task.task_data.content = {};
        this.task.task_data.content.subtype = modeParam;
        if (this.task.metadata) {
            this.task.metadata.subtype = modeParam;
        }

        if (modeParam === 'freehand' || modeParam === 'polygon') {
            this.task.task_data.type = 'draw';
            if (this.task.metadata) this.task.metadata.type = 'draw';
        }

        if (modeParam === 'errors_words' || modeParam === 'words' || modeParam === 'text_errors') {
            await this.setModeToggleActive('errors');
            this.handleSubtaskModeClick('text');
        } else if (modeParam === 'errors_texts' || modeParam === 'texts' || modeParam === 'text_choice') {
            await this.setModeToggleActive('errors');
            this.handleSubtaskModeClick('errors');
        } else if (modeParam === 'regions' || modeParam === 'image' || modeParam === 'point') {
            await this.setModeToggleActive('text');
            this.setTool('polygon');
        } else if (modeParam === 'freehand') {
            await this.setModeToggleActive('text');
            this.setTool('freehand');
        } else if (modeParam === 'polygon') {
            await this.setModeToggleActive('text');
            this.setTool('polygon');
        }
    }

    setupModeSwitch() {
        if (!this.modeSwitch || !this.modeTextBtn || !this.modeErrorsBtn) return;

        // Активное состояние по умолчанию выбираем по состоянию задания
        const defaultMode = this.errorDetection.enabled ? "errors" : "text";
        console.log('[DEBUG] setupModeSwitch: defaultMode =', defaultMode, 'errorDetection.enabled =', this.errorDetection.enabled);
        // Don't await here - let it load async in background
        this.setModeToggleActive(defaultMode);

        // Переключение только если не заблокировано
        const onClick = (mode) => {
            if (this.modeSwitchDisabled) return;
            this.setModeToggleActive(mode);
        };

        this.modeTextBtn.addEventListener("click", () => onClick("text"));
        this.modeErrorsBtn.addEventListener("click", () => onClick("errors"));

        // Блокируем переключатель для сохранённых заданий (открытых из БД)
        // Признак: задача загружена с task_data и имеет id
        const isExistingTask = Boolean(this.task?.task_data?.id || this.task?.task_data?.task_id || this.task?.task_id || this.task?.id);
        const isMarkedNew = this.isNewTaskParam || this.task?.task_data?.is_new === true || this.task?.is_new === true;
        this.setModeToggleDisabled(isExistingTask && !isMarkedNew);
    }

    async setModeToggleActive(mode) {
        if (!this.modeTextBtn || !this.modeErrorsBtn) return;
        const activeClasses = "bg-surface-1 text-text-main shadow-sm";
        const inactiveClasses = "text-text-muted hover:text-text-secondary";

        const normalized = mode === "errors" ? "errors" : "text";
        if (normalized === "errors") {
            this.enableErrorDetectionEditor();
        }
        this.currentMode = normalized;

        if (mode === "errors") {
            this.modeErrorsBtn.classList.add(...activeClasses.split(" "));
            this.modeErrorsBtn.classList.remove(...inactiveClasses.split(" "));
            this.modeTextBtn.classList.add(...inactiveClasses.split(" "));
            this.modeTextBtn.classList.remove(...activeClasses.split(" "));
        } else {
            this.modeTextBtn.classList.add(...activeClasses.split(" "));
            this.modeTextBtn.classList.remove(...inactiveClasses.split(" "));
            this.modeErrorsBtn.classList.add(...inactiveClasses.split(" "));
            this.modeErrorsBtn.classList.remove(...activeClasses.split(" "));
        }

        await this.updateModePaneVisibility();
        this.updateSubtaskToggleVisibility();
    }

    setModeToggleDisabled(disabled) {
        const btns = [this.modeTextBtn, this.modeErrorsBtn].filter(Boolean);
        btns.forEach((btn) => {
            if (disabled) {
                btn.setAttribute("aria-disabled", "true");
                btn.setAttribute("title", wt("ce.k035", "Переключатель доступен только при создании нового задания"));
                btn.classList.add("opacity-60", "cursor-not-allowed");
            } else {
                btn.removeAttribute("aria-disabled");
                btn.removeAttribute("title");
                btn.classList.remove("opacity-60", "cursor-not-allowed");
            }
        });
    }

    async ensureErrorsPaneLoaded() {
        if (this.errorsPaneLoaded || !this.errorsModePane) return;
        const tpl = document.querySelector("#errors-mode-template");
        if (tpl) {
            this.errorsModePane.innerHTML = tpl.innerHTML;
            this.errorsPaneLoaded = true;
            this.initErrorsPaneComponents();
            this.updateErrorsSubpaneVisibility();
            return;
        }

        try {
            const candidates = [
                "../MistakesClickUI/Main.html",
                "./MistakesClickUI/Main.html",
                "MistakesClickUI/Main.html",
                "/Plan UI and Smth/MistakesClickUI/Main.html",
                "/Plan%20UI%20and%20Smth/MistakesClickUI/Main.html",
                "/MistakesClickUI/Main.html"
            ];

            let html = null;
            let lastError = null;

            for (const path of candidates) {
                try {
                    const response = await fetch(path);
                    if (!response.ok) {
                        throw new Error(`HTTP ${response.status}`);
                    }
                    html = await response.text();
                    break;
                } catch (e) {
                    lastError = e;
                    continue;
                }
            }

            if (!html) {
                throw lastError || new Error("Failed to load errors UI");
            }

            const parser = new DOMParser();
            const doc = parser.parseFromString(html, "text/html");
            const main = doc.querySelector("main");
            const styleBlocks = Array.from(doc.querySelectorAll("style"));
            this.errorsModePane.innerHTML = main ? main.outerHTML : html;

            const inlineCss = styleBlocks.map((s) => s.textContent || "").join("\n").trim();
            if (inlineCss && !document.querySelector("#errors-mode-inline-styles")) {
                const styleEl = document.createElement("style");
                styleEl.id = "errors-mode-inline-styles";
                styleEl.textContent = inlineCss;
                document.head.appendChild(styleEl);
            }

            this.errorsPaneLoaded = true;
            this.initErrorsPaneComponents();
        } catch (error) {
            console.error("Failed to load errors UI:", error);
            this.errorsModePane.innerHTML =
                `<div class="p-6 text-sm text-error">${wt('ce.k036', 'Не удалось загрузить интерфейс «Ошибки».')}</div>`;
        }
    }

    initSubtaskToggle() {
        if (!this.subtaskToggle || this.subtaskToggleInitialized) return;
        this.subtaskToggleButtons = Array.from(this.subtaskToggle.querySelectorAll(".subtask-toggle-btn"));
        if (!this.subtaskToggleButtons.length) return;

        this.subtaskToggleButtons.forEach((btn) => {
            btn.addEventListener("click", () => {
                this.handleSubtaskModeClick(btn.dataset.subtaskMode);
            });
        });

        this.subtaskToggleInitialized = true;
        this.syncSubtaskButtons();
        this.updateErrorsSubpaneVisibility();
    }

    updateSubtaskButtons() {
        if (!this.subtaskToggleButtons || !this.subtaskToggleButtons.length) return;
        const activeClasses = ["bg-surface-1", "text-text-main", "shadow-sm"];
        const inactiveClasses = ["text-text-muted", "hover:text-text-secondary"];
        this.subtaskToggleButtons.forEach((btn) => {
            const isActive = btn.dataset.subtaskMode === this.currentSubtaskMode;
            btn.classList.toggle("active", isActive);
            activeClasses.forEach((cls) => btn.classList.toggle(cls, isActive));
            inactiveClasses.forEach((cls) => btn.classList.toggle(cls, !isActive));
        });
    }

    updateErrorsSubpaneVisibility() {
        if (!this.errorsModePane) return;
        const subpanes = Array.from(this.errorsModePane.querySelectorAll("[data-errors-subpane]"));
        if (!subpanes.length) return;
        subpanes.forEach((pane) => {
            const shouldShow = pane.dataset.errorsSubpane === this.currentSubtaskMode;
            pane.classList.toggle("hidden", !shouldShow);
        });
    }

    async updateModePaneVisibility() {
        const isErrors = this.currentMode === "errors";
        console.log('[DEBUG] updateModePaneVisibility: currentMode =', this.currentMode, 'isErrors =', isErrors);
        if (isErrors) {
            console.log('[DEBUG] Loading errors pane...');
            await this.ensureErrorsPaneLoaded();
            this.currentSubtaskMode = this.getSubpaneKeyForMode(this.errorDetection.mode);
            this.updateSubtaskButtons();
            this.updateErrorsSubpaneVisibility();
        }
        if (this.clickModePane) {
            console.log('[DEBUG] Setting clickModePane hidden =', isErrors);
            this.clickModePane.classList.toggle("hidden", isErrors);
        }
        if (this.errorsModePane) {
            console.log('[DEBUG] Setting errorsModePane hidden =', !isErrors);
            this.errorsModePane.classList.toggle("hidden", !isErrors);
        }
        this.updateSubtaskToggleVisibility();
        if (!isErrors) {
            const syncMetrics = () => {
                this.recalculateImageMetrics(true);
                this.centerImageInContainer();
                this.renderAnnotations();
            };
            if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
                window.requestAnimationFrame(syncMetrics);
            } else {
                syncMetrics();
            }
        }
    }

    updateSubtaskToggleVisibility() {
        if (!this.subtaskToggle) return;
        const shouldShow = this.currentMode === "errors" && this.errorDetection.enabled;
        this.subtaskToggle.classList.toggle("hidden", !shouldShow);
        if (shouldShow) {
            this.initSubtaskToggle();
        } else {
            this.currentSubtaskMode = this.getSubpaneKeyForMode("text_errors");
        }
        this.updateErrorsSubpaneVisibility();
    }

    getSubpaneKeyForMode(mode) {
        return mode === "text_choice" ? "errors" : "text";
    }

    getModeForSubpane(subpaneKey) {
        return subpaneKey === "errors" ? "text_choice" : "text_errors";
    }

    handleSubtaskModeClick(subpaneKey) {
        if (!this.errorDetection.enabled) {
            return;
        }
        const normalizedKey = subpaneKey === "errors" ? "errors" : "text";
        if (this.currentSubtaskMode === normalizedKey) {
            return;
        }
        const nextMode = this.getModeForSubpane(normalizedKey);
        const content = this.ensureTaskContentObject();
        if (!content) return;

        this.currentSubtaskMode = normalizedKey;
        this.errorDetection.mode = nextMode;
        content.mode = nextMode;

        if (nextMode === "text_choice" && !Array.isArray(content.options)) {
            content.options = [];
            this.errorDetection.options = content.options;
        } else if (nextMode === "text_errors" && !Array.isArray(content.error_spans)) {
            content.error_spans = [];
            this.errorDetection.errorSpans = content.error_spans;
        }

        this.updateSubtaskButtons();
        this.updateErrorsSubpaneVisibility();
    }

    syncSubtaskButtons() {
        this.currentSubtaskMode = this.getSubpaneKeyForMode(this.errorDetection.mode);
        this.updateSubtaskButtons();
    }

    extractAnnotationsFromContent() {
        const content = this.task?.task_data?.content || {};
        const annotations = Array.isArray(content.annotations) ? content.annotations : [];
        if (annotations.length) {
            return annotations;
        }
        const regions = this.convertLegacyRegionsToAnnotations(content.regions);
        if (regions.length && this.task?.task_data?.content) {
            this.task.task_data.content.annotations = regions;
        }
        return regions;
    }

    convertLegacyRegionsToAnnotations(regions) {
        if (!Array.isArray(regions)) return [];
        return regions
            .map((region, index) => {
                if (!region) return null;
                const rawPoints = Array.isArray(region.points) ? region.points : [];
                const sanitizedPoints = rawPoints
                    .map((point) => {
                        if (Array.isArray(point) && point.length >= 2) {
                            const [x, y] = point;
                            const fx = Number(x);
                            const fy = Number(y);
                            if (Number.isFinite(fx) && Number.isFinite(fy)) {
                                return [fx, fy];
                            }
                        } else if (point && typeof point === "object") {
                            const fx = Number(point.x);
                            const fy = Number(point.y);
                            if (Number.isFinite(fx) && Number.isFinite(fy)) {
                                return [fx, fy];
                            }
                        }
                        return null;
                    })
                    .filter(Boolean);
                if (sanitizedPoints.length < 3) return null;
                return {
                    type: "polygon",
                    label: region.label || region.name || wt("click_editor.region_n", "Область {n}").replace("{n}", index + 1),
                    points: sanitizedPoints,
                    color: region.color,
                    hidden: region.hidden ?? false
                };
            })
            .filter(Boolean);
    }

    getAnnotationPolygons(ann) {
        if (!ann || ann.type === "freehand") return [];
        if (Array.isArray(ann.polygons) && ann.polygons.length > 0) {
            const valid = ann.polygons.filter((poly) => Array.isArray(poly) && poly.length >= 3);
            if (valid.length > 0) return valid;
        }
        if (Array.isArray(ann.points) && ann.points.length >= 3) {
            return [ann.points];
        }
        return [];
    }

    cancelCompositeModes(options = {}) {
        const hadMode = this.addingPartForAnnotationIndex !== null || this.mergingSourceAnnotationIndex !== null;
        this.addingPartForAnnotationIndex = null;
        this.mergingSourceAnnotationIndex = null;
        if (hadMode && options.rerender !== false) {
            this.renderAnnotations();
            this.renderAnnotationList();
        }
    }

    startAddPolygonPart(index) {
        const ann = this.annotations[index];
        if (!ann || ann.type !== "polygon") return;
        if (this.addingPartForAnnotationIndex === index) {
            this.addingPartForAnnotationIndex = null;
            this.cancelPolygonDrawing();
            this.updateStatusBadge(wt("ce.composite_add_cancelled", "Добавление части отменено."), { tone: "info" });
            this.renderAnnotationList();
            return;
        }
        this.mergingSourceAnnotationIndex = null;
        if (this.currentTool !== "polygon") {
            this.setTool("polygon");
        }
        this.addingPartForAnnotationIndex = index;
        this.selectedAnnotationIndex = index;
        this.resetVertexEditingState();
        this.renderAnnotations();
        this.renderAnnotationList();
        this.updateStatusBadge(
            wt("ce.composite_add_hint", "Нарисуйте ещё один контур для цели №{n} («{label}»).")
                .replace("{n}", String(index + 1))
                .replace("{label}", ann.label || ""),
            { tone: "info" }
        );
    }

    startMergeAnnotation(index) {
        const ann = this.annotations[index];
        if (!ann || ann.type !== "polygon") return;
        if (this.mergingSourceAnnotationIndex === index) {
            this.mergingSourceAnnotationIndex = null;
            this.updateStatusBadge(wt("ce.composite_merge_cancelled", "Объединение отменено."), { tone: "info" });
            this.renderAnnotationList();
            return;
        }
        this.addingPartForAnnotationIndex = null;
        this.cancelPolygonDrawing();
        this.mergingSourceAnnotationIndex = index;
        this.selectedAnnotationIndex = index;
        this.renderAnnotations();
        this.renderAnnotationList();
        this.updateStatusBadge(
            wt("ce.composite_merge_hint", "Выберите второй контур в списке или на снимке для объединения с №{n}.")
                .replace("{n}", String(index + 1)),
            { tone: "info" }
        );
    }

    completeMergeAnnotation(sourceIdx, targetIdx) {
        if (sourceIdx === targetIdx) {
            this.cancelCompositeModes();
            return;
        }
        const sourceAnn = this.annotations[sourceIdx];
        const targetAnn = this.annotations[targetIdx];
        if (!sourceAnn || !targetAnn || sourceAnn.type !== "polygon" || targetAnn.type !== "polygon") {
            this.cancelCompositeModes();
            return;
        }
        const combinedPolygons = [
            ...this.getAnnotationPolygons(sourceAnn),
            ...this.getAnnotationPolygons(targetAnn),
        ];
        if (combinedPolygons.length < 2) {
            this.cancelCompositeModes();
            return;
        }
        const prevAnnotations = JSON.parse(JSON.stringify(this.annotations));
        const prevSelectedIndex = this.selectedAnnotationIndex;
        const prevRequiredCorrect = this.requiredCorrectInput ? this.requiredCorrectInput.value : null;

        sourceAnn.polygons = combinedPolygons;
        sourceAnn.points = combinedPolygons[0];

        this.annotations.splice(targetIdx, 1);
        const nextSelected = targetIdx < sourceIdx ? sourceIdx - 1 : sourceIdx;
        this.mergingSourceAnnotationIndex = null;
        this.addingPartForAnnotationIndex = null;
        this.selectedAnnotationIndex = nextSelected;
        this.resetVertexEditingState();
        this.updateAnnotationCount();
        this.syncRequiredCorrectThreshold({ clampToMax: true });
        this.renderAnnotations();
        this.renderAnnotationList();
        this.updateStatusBadge(
            wt("ce.composite_merged", "Контуры объединены в одну цель ({count} ч.).").replace("{count}", String(combinedPolygons.length)),
            { tone: "success" }
        );
        this.markUnsaved();
        this.showToast(
            wt("ce.composite_merged_toast", "Контуры объединены успешно"),
            "success",
            4000,
            {
                actionLabel: wt("ce.composite_cancel_short", "Отмена"),
                onAction: () => {
                    this.annotations = prevAnnotations;
                    this.selectedAnnotationIndex = prevSelectedIndex;
                    this.addingPartForAnnotationIndex = null;
                    this.mergingSourceAnnotationIndex = null;
                    this.resetVertexEditingState();
                    this.updateAnnotationCount();
                    if (this.requiredCorrectInput && prevRequiredCorrect !== null) {
                        this.requiredCorrectInput.value = prevRequiredCorrect;
                    }
                    this.syncRequiredCorrectThreshold({ clampToMax: true });
                    this.renderAnnotations();
                    this.renderAnnotationList();
                    this.updateStatusBadge(wt("ce.composite_merge_undone", "Объединение отменено."), { tone: "info" });
                    this.markUnsaved();
                },
            }
        );
    }

    selectPolygonPart(annIndex, partIndex) {
        const ann = this.annotations[annIndex];
        if (!ann || ann.type !== "polygon") return;
        const parts = this.getAnnotationPolygons(ann);
        if (partIndex < 0 || partIndex >= parts.length) return;
        ann.polygons = parts;
        ann.activePartIndex = partIndex;
        ann.points = parts[partIndex];
        this.selectedAnnotationIndex = annIndex;
        this.resetVertexEditingState();
        this.renderAnnotations();
        this.renderAnnotationList();
    }

    removePolygonPart(annIndex, partIndex) {
        const ann = this.annotations[annIndex];
        if (!ann || ann.type !== "polygon") return;
        const parts = this.getAnnotationPolygons(ann);
        if (parts.length <= 1 || partIndex < 0 || partIndex >= parts.length) return;
        const nextParts = parts.filter((_, idx) => idx !== partIndex);
        ann.activePartIndex = 0;
        ann.points = nextParts[0];
        if (nextParts.length > 1) {
            ann.polygons = nextParts;
        } else {
            delete ann.polygons;
            delete ann.activePartIndex;
        }
        this.resetVertexEditingState();
        this.renderAnnotations();
        this.renderAnnotationList();
        this.updateStatusBadge(wt("ce.composite_part_removed", "Часть контура удалена."), { tone: "info" });
        this.markUnsaved();
    }

    normalizeAnnotations(rawList) {
        if (!Array.isArray(rawList)) return [];
        const sanitizePointList = (pts) => {
            if (!Array.isArray(pts)) return [];
            return pts
                .map((point) => {
                    const [x, y] = Array.isArray(point) ? point : [point?.x, point?.y];
                    const nx = Number.isFinite(Number(point?.x)) ? Number(point.x) : Number(x);
                    const ny = Number.isFinite(Number(point?.y)) ? Number(point.y) : Number(y);
                    const fx = Number(nx);
                    const fy = Number(ny);
                    if (Number.isFinite(fx) && Number.isFinite(fy)) {
                        return [fx, fy];
                    }
                    return null;
                })
                .filter(Boolean);
        };
        return rawList
            .filter(Boolean)
            .map((ann, index) => {
                const rawType = ann.type || "polygon";
                const annType = rawType === "multi_polygon" ? "polygon" : rawType;
                if (!["polygon", "freehand"].includes(annType)) {
                    return null;
                }
                const sanitizedPolygons =
                    annType === "polygon" && Array.isArray(ann.polygons)
                        ? ann.polygons.map(sanitizePointList).filter((p) => p.length >= 3)
                        : [];
                const sanitizedPoints = Array.isArray(ann.points)
                    ? sanitizePointList(ann.points)
                    : (sanitizedPolygons[0] || []);
                const minPoints = annType === "polygon" ? 3 : 2;
                if (sanitizedPoints.length < minPoints && sanitizedPolygons.length === 0) return null;

                const primaryPoints = sanitizedPoints.length >= minPoints ? sanitizedPoints : sanitizedPolygons[0];
                const color = ann.color || this.pickColor(index);
                const normalized = {
                    type: annType,
                    label: ann.label || (annType === "freehand" ? wt("click_editor.line_n", "Линия {n}").replace("{n}", index + 1) : wt("click_editor.region_n", "Область {n}").replace("{n}", index + 1)),
                    points: primaryPoints,
                    color,
                    hidden: ann.hidden ?? false,
                    labelVisible: Boolean(ann.labelVisible)
                };
                if (sanitizedPolygons.length > 1) {
                    normalized.polygons = sanitizedPolygons;
                }
                return normalized;
            })
            .filter(Boolean);
    }

    renderUI() {
        if (!this.task) return;
        
        const content = this.task.task_data?.content || {};

        if (this.modeSwitch) {
            this.modeSwitch.classList.toggle("hidden", this.isDrawTask);
        }

        if (this.headerTitle) {
            const humanName =
                this.task.task_data?.name ||
                this.task.task_data?.title ||
                this.task.task_data?.meta?.title ||
                this.task.metadata?.title ||
                this.task.metadata?.name ||
                this.task.metadata?.id ||
                wt("ce.k039", "Задание");
            this.headerTitle.textContent = `${wt('ce.k040', 'Редактирование задания: ')}${humanName}`;
            this.headerTitle.title = String(humanName || '').trim();
        }

        if (this.promptArea) {
            let savedPrompt = this.task.task_data?.content?.prompt || "";
            if (!this.isErrorDetectionTask()) {
                if (ALL_DEFAULT_ERRORS_PROMPTS.includes(savedPrompt.trim()) || ALL_DEFAULT_CLICK_PROMPTS.includes(savedPrompt.trim())) {
                    savedPrompt = "";
                }
            } else {
                if (ALL_DEFAULT_ERRORS_PROMPTS.includes(savedPrompt.trim())) {
                    savedPrompt = "";
                }
            }
            this.promptArea.value = savedPrompt || "";
        }
        if (this.choicePromptTextarea) {
            const content = this.task.task_data?.content || {};
            const isTextChoice = this.isErrorDetectionTask() && (this.errorDetection?.mode === "text_choice" || content.mode === "text_choice");
            let choicePrompt = content.choice_prompt || (isTextChoice ? (content.prompt || "") : "");
            if (ALL_DEFAULT_CHOICE_PROMPTS.includes(choicePrompt.trim())) {
                choicePrompt = "";
            }
            this.choicePromptTextarea.value = choicePrompt || "";
        }

        if (this.requiredCorrectInput) {
            const content = this.task.task_data?.content || {};
            const settings = this.task.task_data?.settings || {};
            const rawThreshold = Number(settings.success_threshold);
            const fallbackThreshold = Number(content.required_correct);
            const resolvedThreshold =
                Number.isFinite(rawThreshold) && rawThreshold >= 1
                    ? rawThreshold
                    : (Number.isFinite(fallbackThreshold) && fallbackThreshold >= 1 ? fallbackThreshold : null);

            if (typeof settings.manual_success_threshold === "boolean") {
                this.requiredCorrectManuallySet = settings.manual_success_threshold;
            } else if (resolvedThreshold !== null && this.annotations.length > 0 && resolvedThreshold < this.annotations.length) {
                this.requiredCorrectManuallySet = true;
            } else {
                this.requiredCorrectManuallySet = false;
            }

            if (!this.requiredCorrectManuallySet && this.annotations.length > 0) {
                this.requiredCorrectInput.value = String(this.annotations.length);
            } else {
                this.requiredCorrectInput.value = String(resolvedThreshold || (this.annotations.length > 0 ? this.annotations.length : 1));
            }
            this.enforceRequiredCorrectBounds({ clampToMax: true });
        }
        const normalizedAdditionalForOpen = this.normalizeAdditionalInfo(this.additionalInfo);
        this.additionalInfoSectionOpen = Boolean(normalizedAdditionalForOpen && normalizedAdditionalForOpen.type !== "none");
        this.initAdditionalInfoToggle();
        this.renderAdditionalInfo();
        const savedExplanation = this.task.task_data?.content?.explanation;
        const normalizedExplanation = typeof savedExplanation === "string" ? savedExplanation : "";
        if (this.explanationTextarea) {
            this.explanationTextarea.value = normalizedExplanation;
        }
        this.explanationSectionOpen = Boolean(normalizedExplanation.trim());
        this.initExplanationToggle();
        this.hydrateSummaryQuestionInputs();
        this.initSummaryQuestionToggle();
        this.initSidebarResizer();

        const imageRef = this.task.task_data?.content?.image;
        const imageSrc = this.resolveEditorImagePreviewSrc(imageRef);
        if (imageSrc && this.img) {
            this.imagePlaceholder?.classList.add("hidden");
            this.img.classList.remove("hidden");
            this.img.onload = () => {
                this._contrastMap = null;
                this.captureBaseImageMetrics({ forceBase: true });
                this.resetViewport();
                this.renderAnnotations();
            };
            this.img.onerror = () => this.handleImageError();
            this.img.src = imageSrc;
        } else if (this.img) {
            this.img.classList.add("hidden");
            this.imagePlaceholder?.classList.remove("hidden");
            this.resetImageMetrics();
            this.applyEmptyCanvasStageSize();
            this.resetViewport();
            this.renderAnnotations();
        }

        if (!this.additionalInfoDirty) {
            this.additionalInfo = this.normalizeAdditionalInfo(this.task.task_data?.content?.additionalInfo);
        }
        this.renderAnnotationList();
        this.updateAnnotationCount();
        this.updateDrawingControlsState();
        this.renderAdditionalInfo();
        this.updateSaveStatus(this.hasUnsavedChanges);
        this.updateLabelVisibilityUI();
        this.updateContourVisibilityUI();
        
        // Ensure correct pane is visible based on currentMode set by setupModeSwitch
        // This is async but won't block rendering
        this.updateModePaneVisibility();
    }

    setupEventListeners() {
        this.initToolbarTooltips();

        if (this.previewBtn) {
            this.previewBtn.onclick = (event) => {
                event.preventDefault();
                event.stopPropagation();
                this.goBack();
            };
        }

        if (this.canvasContainer) {
            this.canvasContainer.addEventListener("click", (event) => {
                const before = this.captureTaskSnapshot();
                this.handleCanvasClick(event);
                this.handlePotentialChange(before);
            });
            this.canvasContainer.addEventListener("dblclick", (event) => {
                event.preventDefault();
                if (this.currentTool === "polygon") {
                    this.finishCurrentPolygon();
                }
            });
            this.canvasContainer.addEventListener("wheel", (event) => this.handleCanvasWheel(event), { passive: false });
            this.canvasContainer.addEventListener("mousedown", (event) => {
                const before = this.captureTaskSnapshot();
                this.handleCanvasMouseDown(event);
                this.handlePotentialChange(before);
            });
        }

        if (this.overlay) {
            this.overlay.addEventListener("mousedown", (event) => {
                const before = this.captureTaskSnapshot();
                this.handleOverlayMouseDown(event);
                this.handlePotentialChange(before);
            });
        }

        if (this.labelToggleBtn) {
            this.labelToggleBtn.addEventListener("click", () => {
                this.cycleLabelDisplayMode();
            });
        }

        if (this.contourToggleBtn) {
            this.contourToggleBtn.addEventListener("click", () => {
                this.cycleContourDisplayMode();
            });
        }

        window.addEventListener("mousemove", (event) => {
            const before = this.captureTaskSnapshot();
            this.handleCanvasMouseMove(event);
            this.handlePotentialChange(before, { skipIfSame: true });
        });
        window.addEventListener("mouseup", (event) => {
            const before = this.captureTaskSnapshot();
            this.handleCanvasMouseUp(event);
            this.handlePotentialChange(before);
        });

        if (this.finishBtn) {
            this.finishBtn.addEventListener("click", () => this.finishCurrentPolygon());
        }
        if (this.deleteLastPointBtn) {
            this.deleteLastPointBtn.addEventListener("click", () => this.handleDeletePointAction());
        }
        if (this.cancelPolygonBtn) {
            this.cancelPolygonBtn.addEventListener("click", () => this.cancelPolygonDrawing());
        }
        if (this.clearAnnotationsBtn) {
            this.clearAnnotationsBtn.addEventListener("click", () => this.clearAnnotations());
        }

        this.toolToggleButtons.forEach((button) => {
            button.addEventListener("click", () => {
                const { tool } = button.dataset;
                if (tool) {
                    if (this.currentTool === tool && this.selectedAnnotationIndex !== -1) {
                        this.selectedAnnotationIndex = -1;
                        this.resetVertexEditingState();
                        this.renderAnnotations();
                        this.renderAnnotationList();
                    }
                    this.setTool(tool);
                }
            });
        });

        if (this.zoomInBtn) {
            this.zoomInBtn.addEventListener("click", () => this.adjustZoom(1));
        }
        if (this.zoomOutBtn) {
            this.zoomOutBtn.addEventListener("click", () => this.adjustZoom(-1));
        }

        if (this.publishBtn) {
            this.publishBtn.addEventListener("click", () => this.saveTask());
        }
        if (this.additionalTypeSelect) {
            this.additionalTypeSelect.addEventListener("change", (event) => this.handleAdditionalTypeChange(event));
        }
        if (this.additionalTextArea) {
            this.additionalTextArea.addEventListener("input", (event) => this.handleAdditionalTextInput(event));
        }
        if (this.explanationTextarea) {
            this.explanationTextarea.addEventListener("input", () => {
                if (this.task?.task_data) {
                    if (!this.task.task_data.content) {
                        this.task.task_data.content = {};
                    }
                    const nextExplanation = String(this.explanationTextarea.value || "").trim();
                    if (nextExplanation) {
                        this.task.task_data.content.explanation = nextExplanation;
                    } else {
                        delete this.task.task_data.content.explanation;
                    }
                }
                this.markUnsaved();
            });
        }
        const syncSummaryInputs = () => {
            if (this.task?.task_data) {
                if (!this.task.task_data.content) {
                    this.task.task_data.content = {};
                }
                this.applySummaryQuestionToContent(this.task.task_data.content);
            }
            this.markUnsaved();
        };
        if (this.summaryLabelInput) {
            this.summaryLabelInput.addEventListener("input", syncSummaryInputs);
        }
        if (this.summaryAnswerInput) {
            this.summaryAnswerInput.addEventListener("input", syncSummaryInputs);
        }
        if (this.additionalAddImageBtn) {
            this.additionalAddImageBtn.addEventListener("click", () => this.handleAdditionalAddImage());
        }
        if (this.additionalImageInput) {
            this.additionalImageInput.addEventListener("change", (event) => this.handleAdditionalImageUpload(event));
        }
        if (this.imagePreviewClose) {
            this.imagePreviewClose.addEventListener("click", () => this.hideImagePreview());
        }
        if (this.imagePreviewModal) {
            this.imagePreviewModal.addEventListener("click", (event) => {
                if (event.target === this.imagePreviewModal) {
                    this.hideImagePreview();
                }
            });
        }
        if (this.changeImageBtn && this.imageUploadInput) {
            this.changeImageBtn.addEventListener("click", () => this.imageUploadInput.click());
            this.imageUploadInput.addEventListener("change", (event) => this.handleMainImageUpload(event));
        }

        document.addEventListener('paste', (e) => {
            this.handleClipboardPaste(e).catch((error) => {
                console.error('Clipboard image paste failed', error);
                this.showToast(error.message || wt('xt.k074', 'Не удалось вставить изображение'), 'error');
            });
        });

        if (this.promptArea) {
            this.promptArea.addEventListener("input", () => {
                this.markUnsaved();
                this.updateErrorsPromptPreview();
                this.updateChoicePromptPreview();
            });
        }
        if (this.choicePromptTextarea) {
            this.choicePromptTextarea.addEventListener("input", () => {
                this.markUnsaved();
                this.updateChoicePromptPreview();
            });
        }
        this.initPromptToggle();
        this.initChoicePromptToggle();
        if (this.requiredCorrectInput) {
            const handleRequiredCorrectInput = () => {
                this.requiredCorrectManuallySet = true;
                this.enforceRequiredCorrectBounds({ clampToMax: true });
                this.markUnsaved();
            };
            this.requiredCorrectInput.addEventListener("input", handleRequiredCorrectInput);
            this.requiredCorrectInput.addEventListener("change", handleRequiredCorrectInput);
            this.requiredCorrectInput.addEventListener("blur", () => this.enforceRequiredCorrectBounds({ clampToMax: true }));
        }

        window.addEventListener("resize", () => {
            this.hasCenteredImage = false;
            if (this.img && !this.img.classList.contains("hidden")) {
                this.recalculateImageMetrics(true);
            } else {
                this.resetImageMetrics();
                this.applyEmptyCanvasStageSize();
                this.resetViewport();
            }
            this.renderAnnotations();
        });

        if (typeof window !== "undefined") {
            if (window.__ACTIVE_CLICK_EDITOR_KEY_DOWN__) {
                window.removeEventListener("keydown", window.__ACTIVE_CLICK_EDITOR_KEY_DOWN__);
            }
            window.__ACTIVE_CLICK_EDITOR_KEY_DOWN__ = (event) => this.handleKeyDown(event);
            window.addEventListener("keydown", window.__ACTIVE_CLICK_EDITOR_KEY_DOWN__);

            if (window.__ACTIVE_CLICK_EDITOR_I18N_CHANGED__) {
                window.removeEventListener("i18n:changed", window.__ACTIVE_CLICK_EDITOR_I18N_CHANGED__);
                window.removeEventListener("i18n:ready", window.__ACTIVE_CLICK_EDITOR_I18N_CHANGED__);
            }
            window.__ACTIVE_CLICK_EDITOR_I18N_CHANGED__ = () => this.handleLocaleChanged();
            window.addEventListener("i18n:changed", window.__ACTIVE_CLICK_EDITOR_I18N_CHANGED__);
            window.addEventListener("i18n:ready", window.__ACTIVE_CLICK_EDITOR_I18N_CHANGED__);
        }

        this.updateStatusBadge(wt("ce.k041", "Режим ожидания"));

        this.updateToolButtons();
        this.updateCursorState();
    }

    initPromptToggle() {
        if (this.promptToggleInitialized) return;
        if (!this.promptToggleBtn || !this.promptAreaWrapper) return;
        let open = false;
        const icon = this.promptToggleBtn.querySelector("[data-prompt-icon]");
        const label = this.promptToggleBtn.querySelector("[data-prompt-label]");
        const update = () => {
            this.promptAreaWrapper.classList.toggle("hidden", !open);
            if (label) label.textContent = open ? wt("ce.k012", "Скрыть") : wt("ce.k013", "Показать");
            if (icon) icon.textContent = open ? "expand_less" : "expand_more";
        };
        this.promptToggleBtn.addEventListener("click", () => {
            open = !open;
            update();
        });
        update();
        this.promptToggleInitialized = true;
    }

    initChoicePromptToggle() {
        if (this.choicePromptToggleInitialized) return;
        if (!this.choicePromptToggleBtn || !this.choicePromptAreaWrapper) return;
        let open = false;
        const icon = this.choicePromptToggleBtn.querySelector("[data-choice-prompt-icon]");
        const label = this.choicePromptToggleBtn.querySelector("[data-choice-prompt-label]");
        const update = () => {
            this.choicePromptAreaWrapper.classList.toggle("hidden", !open);
            if (label) label.textContent = open ? wt("ce.k012", "Скрыть") : wt("ce.k013", "Показать");
            if (icon) icon.textContent = open ? "expand_less" : "expand_more";
        };
        this.choicePromptToggleBtn.addEventListener("click", () => {
            open = !open;
            update();
        });
        update();
        this.choicePromptToggleInitialized = true;
    }

    updateAdditionalInfoToggleUi() {
        if (this.additionalInfoContent) {
            this.additionalInfoContent.classList.toggle("hidden", !this.additionalInfoSectionOpen);
        }
        if (this.additionalInfoToggleCheckbox) {
            this.additionalInfoToggleCheckbox.checked = Boolean(this.additionalInfoSectionOpen);
        }
        if (this.additionalInfoToggleIcon) {
            this.additionalInfoToggleIcon.textContent = this.additionalInfoSectionOpen ? "expand_less" : "expand_more";
        }
        if (this.additionalInfoToggleBtn) {
            this.additionalInfoToggleBtn.setAttribute("aria-expanded", this.additionalInfoSectionOpen ? "true" : "false");
        }
    }

    initAdditionalInfoToggle() {
        const trigger = this.additionalInfoToggleCheckbox || this.additionalInfoToggleBtn;
        if (!trigger || !this.additionalInfoContent) return;
        if (!this.additionalInfoToggleInitialized) {
            if (this.additionalInfoToggleCheckbox) {
                this.additionalInfoToggleCheckbox.addEventListener("change", () => {
                    this.additionalInfoSectionOpen = Boolean(this.additionalInfoToggleCheckbox.checked);
                    if (
                        this.additionalInfoSectionOpen &&
                        this.additionalTypeSelect &&
                        String(this.additionalTypeSelect.value || "none").toLowerCase() === "none"
                    ) {
                        this.additionalTypeSelect.value = "text";
                        this.handleAdditionalTypeChange({ target: { value: "text" } });
                    } else if (!this.additionalInfoSectionOpen && this.task?.task_data?.content) {
                        delete this.task.task_data.content.additionalInfo;
                    }
                    this.updateAdditionalInfoToggleUi();
                    this.markUnsaved();
                });
            } else if (this.additionalInfoToggleBtn) {
                this.additionalInfoToggleBtn.addEventListener("click", () => {
                    this.additionalInfoSectionOpen = !this.additionalInfoSectionOpen;
                    this.updateAdditionalInfoToggleUi();
                });
            }
            this.additionalInfoToggleInitialized = true;
        }
        this.updateAdditionalInfoToggleUi();
    }

    updateExplanationToggleUi() {
        if (this.explanationContent) {
            this.explanationContent.classList.toggle("hidden", !this.explanationSectionOpen);
        }
        if (this.explanationToggleCheckbox) {
            this.explanationToggleCheckbox.checked = Boolean(this.explanationSectionOpen);
        }
        if (this.explanationToggleIcon) {
            this.explanationToggleIcon.textContent = this.explanationSectionOpen ? "expand_less" : "expand_more";
        }
        if (this.explanationToggleBtn) {
            this.explanationToggleBtn.setAttribute("aria-expanded", this.explanationSectionOpen ? "true" : "false");
        }
    }

    initExplanationToggle() {
        const trigger = this.explanationToggleCheckbox || this.explanationToggleBtn;
        if (!trigger || !this.explanationContent) return;
        if (!this.explanationToggleInitialized) {
            if (this.explanationToggleCheckbox) {
                this.explanationToggleCheckbox.addEventListener("change", () => {
                    this.explanationSectionOpen = Boolean(this.explanationToggleCheckbox.checked);
                    if (this.task?.task_data?.content) {
                        const text = this.explanationSectionOpen
                            ? String(this.explanationTextarea?.value || "").trim()
                            : "";
                        if (text) {
                            this.task.task_data.content.explanation = text;
                        } else {
                            delete this.task.task_data.content.explanation;
                        }
                    }
                    this.updateExplanationToggleUi();
                    this.markUnsaved();
                });
            } else if (this.explanationToggleBtn) {
                this.explanationToggleBtn.addEventListener("click", () => {
                    this.explanationSectionOpen = !this.explanationSectionOpen;
                    this.updateExplanationToggleUi();
                });
            }
            this.explanationToggleInitialized = true;
        }
        this.updateExplanationToggleUi();
    }

    hydrateSummaryQuestionInputs() {
        const sq = this.task?.task_data?.content?.summary_question;
        const label = sq && typeof sq.label === "string" ? sq.label : "";
        const answer = sq && typeof sq.answer === "string" ? sq.answer : "";
        if (this.summaryLabelInput) {
            this.summaryLabelInput.value = label;
        }
        if (this.summaryAnswerInput) {
            this.summaryAnswerInput.value = answer;
        }
        this.summarySectionOpen = Boolean(answer.trim() || label.trim());
    }

    applySummaryQuestionToContent(content) {
        if (!content || typeof content !== "object") return;
        if (!this.summaryAnswerInput && !this.summaryLabelInput) return;
        if (this.summaryToggleCheckbox && !this.summarySectionOpen) {
            delete content.summary_question;
            return;
        }
        const label = String(this.summaryLabelInput?.value || "").trim();
        const answer = String(this.summaryAnswerInput?.value || "").trim();
        if (answer) {
            content.summary_question = { label, answer };
        } else {
            delete content.summary_question;
        }
    }

    updateSummaryQuestionToggleUi() {
        if (this.summaryContent) {
            this.summaryContent.classList.toggle("hidden", !this.summarySectionOpen);
        }
        if (this.summaryToggleCheckbox) {
            this.summaryToggleCheckbox.checked = Boolean(this.summarySectionOpen);
        }
        if (this.summaryToggleIcon) {
            this.summaryToggleIcon.textContent = this.summarySectionOpen ? "expand_less" : "expand_more";
        }
        if (this.summaryToggleBtn) {
            this.summaryToggleBtn.setAttribute("aria-expanded", this.summarySectionOpen ? "true" : "false");
        }
    }

    initSummaryQuestionToggle() {
        const trigger = this.summaryToggleCheckbox || this.summaryToggleBtn;
        if (!trigger || !this.summaryContent) return;
        if (!this.summaryToggleInitialized) {
            if (this.summaryToggleCheckbox) {
                this.summaryToggleCheckbox.addEventListener("change", () => {
                    this.summarySectionOpen = Boolean(this.summaryToggleCheckbox.checked);
                    if (this.task?.task_data?.content) {
                        this.applySummaryQuestionToContent(this.task.task_data.content);
                    }
                    this.updateSummaryQuestionToggleUi();
                    this.markUnsaved();
                });
            } else if (this.summaryToggleBtn) {
                this.summaryToggleBtn.addEventListener("click", () => {
                    this.summarySectionOpen = !this.summarySectionOpen;
                    this.updateSummaryQuestionToggleUi();
                });
            }
            this.summaryToggleInitialized = true;
        }
        this.updateSummaryQuestionToggleUi();
    }

    applySidebarWidth(widthPx, persist = false) {
        if (!this.sidebarEl) return 320;
        const viewportMax = typeof window !== "undefined" && Number.isFinite(window.innerWidth) && window.innerWidth > 0
            ? Math.floor(window.innerWidth * 0.5)
            : 620;
        const maxWidth = Math.max(320, Math.min(620, viewportMax));
        const clamped = Math.max(280, Math.min(maxWidth, Math.round(Number(widthPx) || 320)));
        this.sidebarEl.style.width = `${clamped}px`;
        if (persist) {
            try {
                localStorage.setItem("actra_click_editor_sidebar_width", String(clamped));
            } catch (_) {
                // ignore storage quota errors
            }
        }
        return clamped;
    }

    initSidebarResizer() {
        if (!this.sidebarEl || !this.sidebarResizerEl || this.sidebarResizerInitialized) return;
        this.sidebarResizerInitialized = true;

        try {
            const saved = parseInt(localStorage.getItem("actra_click_editor_sidebar_width") || "", 10);
            if (Number.isFinite(saved) && saved >= 280) {
                this.applySidebarWidth(saved, false);
            }
        } catch (_) {
            // ignore storage errors
        }

        let isDragging = false;
        let startX = 0;
        let startWidth = 320;
        let rafId = null;

        const scheduleCanvasRefresh = () => {
            if (rafId !== null) return;
            rafId = requestAnimationFrame(() => {
                rafId = null;
                if (this.img && !this.img.classList.contains("hidden")) {
                    this.recalculateImageMetrics(true);
                    this.renderAnnotations();
                }
            });
        };

        const onPointerMove = (event) => {
            if (!isDragging) return;
            const deltaX = startX - event.clientX;
            this.applySidebarWidth(startWidth + deltaX, false);
            scheduleCanvasRefresh();
        };

        const stopDragging = (event) => {
            if (!isDragging) return;
            isDragging = false;
            document.body.style.cursor = "";
            document.body.style.userSelect = "";
            this.sidebarResizerEl.classList.remove("is-dragging");
            if (event && typeof this.sidebarResizerEl.releasePointerCapture === "function" && event.pointerId != null) {
                try { this.sidebarResizerEl.releasePointerCapture(event.pointerId); } catch (_) {}
            }
            const currentWidth = parseInt(this.sidebarEl.style.width || "320", 10);
            this.applySidebarWidth(currentWidth, true);
            scheduleCanvasRefresh();
        };

        this.sidebarResizerEl.addEventListener("pointerdown", (event) => {
            if (event.button !== undefined && event.button !== 0) return;
            isDragging = true;
            startX = event.clientX;
            startWidth = this.sidebarEl.getBoundingClientRect().width || parseInt(this.sidebarEl.style.width || "320", 10) || 320;
            document.body.style.cursor = "col-resize";
            document.body.style.userSelect = "none";
            this.sidebarResizerEl.classList.add("is-dragging");
            if (typeof this.sidebarResizerEl.setPointerCapture === "function" && event.pointerId != null) {
                try { this.sidebarResizerEl.setPointerCapture(event.pointerId); } catch (_) {}
            }
            event.preventDefault();
        });

        window.addEventListener("pointermove", onPointerMove);
        window.addEventListener("pointerup", stopDragging);
        window.addEventListener("pointercancel", stopDragging);

        this.sidebarResizerEl.addEventListener("dblclick", () => {
            this.applySidebarWidth(320, true);
            scheduleCanvasRefresh();
        });
    }

    scrollAnnotationItemIntoView(index) {
        if (!this.annotationList || !Number.isInteger(index) || index < 0) return;
        const item = this.annotationList.querySelector(`[data-annotation-index="${index}"]`);
        if (!item) return;
        if (typeof item.scrollIntoView === "function") {
            item.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }
    }

    loadLabelDisplayMode() {
        try {
            const stored = localStorage.getItem("click_editor_label_mode");
            if (LABEL_DISPLAY_MODES.includes(stored)) {
                return stored;
            }
        } catch (error) {
            console.warn("Failed to load label display mode:", error);
        }
        return LABEL_DISPLAY_MODES[0];
    }

    saveLabelDisplayMode(mode) {
        try {
            localStorage.setItem("click_editor_label_mode", mode);
        } catch (error) {
            console.warn("Failed to save label display mode:", error);
        }
    }

    cycleLabelDisplayMode() {
        const currentIndex = LABEL_DISPLAY_MODES.indexOf(this.labelDisplayMode);
        const nextIndex = (currentIndex + 1) % LABEL_DISPLAY_MODES.length;
        this.labelDisplayMode = LABEL_DISPLAY_MODES[nextIndex];
        this.saveLabelDisplayMode(this.labelDisplayMode);
        this.updateLabelVisibilityUI();
        this.updateContourVisibilityUI();
        this.renderAnnotations();
    }

    updateLabelVisibilityUI() {
        if (!this.labelToggleText) {
            return;
        }
        const modeTitleMap = {
            compact: wt("ce.k042", "Компактно"),
            off: wt("ce.k043", "Выкл")
        };
        const iconMap = {
            compact: "visibility",
            off: "visibility_off"
        };
        const mode = LABEL_DISPLAY_MODES.includes(this.labelDisplayMode) ? this.labelDisplayMode : LABEL_DISPLAY_MODES[0];
        this.labelToggleText.textContent = modeTitleMap[mode] || wt("ce.k042", "Компактно");
        if (this.labelToggleBtn) {
            const icon = this.labelToggleBtn.querySelector(".material-symbols-outlined");
            if (icon) {
                icon.textContent = iconMap[mode] || "visibility";
            }
            this.labelToggleBtn.setAttribute("data-label-mode", mode);
        }
    }

    loadContourDisplayMode() {
        try {
            const stored = localStorage.getItem("click_editor_contour_mode");
            if (CONTOUR_DISPLAY_MODES.includes(stored)) {
                return stored;
            }
        } catch (error) {
            console.warn("Failed to load contour display mode:", error);
        }
        return CONTOUR_DISPLAY_MODES[0];
    }

    saveContourDisplayMode(mode) {
        try {
            localStorage.setItem("click_editor_contour_mode", mode);
        } catch (error) {
            console.warn("Failed to save contour display mode:", error);
        }
    }

    cycleContourDisplayMode() {
        const currentIndex = CONTOUR_DISPLAY_MODES.indexOf(this.contourDisplayMode);
        const nextIndex = (currentIndex + 1) % CONTOUR_DISPLAY_MODES.length;
        this.contourDisplayMode = CONTOUR_DISPLAY_MODES[nextIndex];
        this.saveContourDisplayMode(this.contourDisplayMode);
        this.updateContourVisibilityUI();
        this.renderAnnotations();
    }

    updateContourVisibilityUI() {
        const mode = CONTOUR_DISPLAY_MODES.includes(this.contourDisplayMode)
            ? this.contourDisplayMode
            : CONTOUR_DISPLAY_MODES[0];
        const modeTitleMap = {
            full: wt("ce.contours_full", "Контуры"),
            dim: wt("ce.contours_dim", "Контуры 20%"),
            off: wt("ce.contours_off", "Контуры: выкл")
        };
        const iconMap = {
            full: "layers",
            dim: "opacity",
            off: "layers_clear"
        };
        if (this.contourToggleText) {
            this.contourToggleText.textContent = modeTitleMap[mode] || wt("ce.contours_full", "Контуры");
        }
        if (this.contourToggleBtn) {
            const icon = this.contourToggleBtn.querySelector(".material-symbols-outlined");
            if (icon) {
                icon.textContent = iconMap[mode] || "layers";
            }
            this.contourToggleBtn.setAttribute("data-contour-mode", mode);
            this.contourToggleBtn.setAttribute(
                "aria-pressed",
                mode === "full" ? "true" : mode === "dim" ? "mixed" : "false"
            );
            this.contourToggleBtn.classList.toggle("border-primary", mode !== "off");
            this.contourToggleBtn.classList.toggle("text-primary", mode === "dim");
            this.contourToggleBtn.classList.toggle("opacity-75", mode === "off");
        }
    }

    getBaseLabelFontSize() {
        if (this.helpers?.getBaseLabelFontSize) {
            return this.helpers.getBaseLabelFontSize(1, { baseFontSize: 12 });
        }
        return 12;
    }

    getLabelScaleFactor() {
        if (this.helpers?.getLabelScaleFactor) {
            return this.helpers.getLabelScaleFactor(1);
        }
        return 1;
    }

    getLabelMaxWidth(canvasWidth) {
        if (this.helpers?.getLabelMaxWidth) {
            return this.helpers.getLabelMaxWidth(canvasWidth, { zoomLevel: 1 });
        }
        const safeWidth = Math.max(canvasWidth || 0, 160);
        return Math.max(120, Math.min(220, safeWidth - 40));
    }

    getAdaptiveHandleRadius(baseRadius = 5, options = {}) {
        if (this.helpers?.getAdaptiveHandleRadius) {
            return this.helpers.getAdaptiveHandleRadius(baseRadius, this.zoomLevel, options);
        }
        const zoom = Math.max(0.2, Number(this.zoomLevel) || 1);
        return Number((baseRadius / zoom).toFixed(2));
    }

    getAdaptiveStrokeWidth(baseWidth = 2, options = {}) {
        if (this.helpers?.getAdaptiveStrokeWidth) {
            return this.helpers.getAdaptiveStrokeWidth(baseWidth, this.zoomLevel, options);
        }
        const zoom = Math.max(0.2, Number(this.zoomLevel) || 1);
        return Number((baseWidth / zoom).toFixed(2));
    }

    shouldRenderLabel(annotation, index) {
        if (annotation?.labelVisible) {
            return true;
        }
        const mode = LABEL_DISPLAY_MODES.includes(this.labelDisplayMode) ? this.labelDisplayMode : LABEL_DISPLAY_MODES[0];
        if (mode === "off") {
            return false;
        }
        if (this.helpers?.shouldRenderLabelWithContext) {
            const bounds = annotation?.boundingBox || this.getAnnotationBounds(annotation);
            const thresholds = mode === "compact" ? { minZoom: 0.4, minSize: 10 } : undefined;
            return this.helpers.shouldRenderLabelWithContext({
                mode: "all",
                zoomLevel: this.zoomLevel,
                bounds,
                annotationType: annotation?.type || "polygon",
                forceVisible: index === this.selectedAnnotationIndex,
                thresholds
            });
        }
        return Boolean(annotation?.label);
    }

    getAnnotationBounds(annotation) {
        const points = annotation?.points;
        if (!Array.isArray(points) || !points.length) {
            return null;
        }
        const xs = points.map(([x]) => x);
        const ys = points.map(([, y]) => y);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        return {
            width: maxX - minX,
            height: maxY - minY
        };
    }

    setTool(tool) {
        if (!["polygon", "freehand"].includes(tool)) return;
        if (this.currentTool === tool) return;
        this.currentTool = tool;
        this.cancelPolygonDrawing();
        this.cancelFreehandDrawing();
        this.updateToolButtons();
        this.updateCursorState();
        this.updateDrawingControlsState();
        this.updateStatusBadge(
            tool === "polygon" ? wt("ce.k044", "Режим: прямолинейное лассо") : wt("ce.k045", "Режим: линии и линейные контуры")
        );
    }

    updateToolButtons() {
        if (!this.toolToggleButtons?.length) return;
        this.toolToggleButtons.forEach((button) => {
            const isActive = button.dataset.tool === this.currentTool;
            button.classList.toggle("active", isActive);
            button.setAttribute("aria-pressed", String(isActive));
        });
    }

    updateCursorState() {
        if (!this.canvasContainer) return;
        const crosshair = !this.isMiddlePanning && ["polygon", "freehand"].includes(this.currentTool);
        this.canvasContainer.classList.toggle("drawing-crosshair", crosshair);
        this.canvasContainer.classList.toggle("grabbing", this.isMiddlePanning);
    }

    validateTask() {
        if (!this.annotations || this.annotations.length === 0) {
            return wt("ce.k046", "Необходимо добавить хотя бы одну область или линию");
        }
        for (let i = 0; i < this.annotations.length; i++) {
            const label = (this.annotations[i].label || "").trim();
            if (!label) {
                return `${wt('ce.k047', 'У объекта #')}${i + 1}${wt('ce.k047b', ' отсутствует подпись. Пожалуйста, укажите её в списке справа.')}`;
            }
        }
        return null;
    }

    logScaleEvent(event, payload = {}) {
        const timestamp = new Date().toISOString();
        const entry = {
            event,
            zoom: Number(this.zoomLevel?.toFixed?.(4) ?? this.zoomLevel),
            panX: Number(this.panX?.toFixed?.(2) ?? this.panX),
            panY: Number(this.panY?.toFixed?.(2) ?? this.panY),
            payload,
            timestamp
        };
        this.debugLogBuffer.push(entry);
        if (this.debugLogBuffer.length > 200) {
            this.debugLogBuffer.shift();
        }
        if (typeof window !== "undefined") {
            window.__CLICK_EDITOR_DEBUG__ = window.__CLICK_EDITOR_DEBUG__ || [];
            window.__CLICK_EDITOR_DEBUG__.push(entry);
        }
        if (console?.debug) {
            console.debug("[ClickEditor]", event, entry);
        }
    }

    async exportScaleLog() {
        console.warn("exportScaleLog is deprecated and should not be called.");
    }

    syncDrawingActiveState() {
        const isDrawing = Boolean(
            this.drawingPolygon ||
            (this.currentPolygonPoints && this.currentPolygonPoints.length > 0) ||
            this.drawingFreehand
        );
        this.overlay?.classList.toggle("is-drawing-active", isDrawing);
    }

    isOverlayInteractiveTarget(element) {
        if (!element) return false;
        if (
            this.drawingPolygon ||
            (this.currentPolygonPoints && this.currentPolygonPoints.length > 0) ||
            this.drawingFreehand ||
            this.isFreehandMouseDown
        ) {
            return false;
        }
        return Boolean(
            element.closest(".vertex-handle") ||
            element.closest(".annotation-shape") ||
            element.closest(".annotation-label")
        );
    }

    handleOverlayMouseDown(event) {
        if (event.button !== 0) return;
        if (
            this.drawingPolygon ||
            (this.currentPolygonPoints && this.currentPolygonPoints.length > 0) ||
            this.drawingFreehand ||
            this.isFreehandMouseDown
        ) {
            return;
        }
        const vertexTarget = event.target.closest(".vertex-handle");
        if (vertexTarget) {
            event.preventDefault();
            const annotationIndex = Number(vertexTarget.dataset.annotationIndex ?? -1);
            const vertexIndex = Number(vertexTarget.dataset.vertexIndex ?? -1);
            if (annotationIndex >= 0 && vertexIndex >= 0) {
                this.selectAnnotation(annotationIndex, { preserveVertex: true });
                this.selectVertex(annotationIndex, vertexIndex);
                this.draggingVertex = { annotationIndex, vertexIndex };
                this.vertexDragMoved = false;
            }
            return;
        }

        const annotationTarget = event.target.closest(".annotation-shape, .annotation-label");
        if (annotationTarget) {
            event.preventDefault();
            const annotationIndex = Number(annotationTarget.dataset.annotationIndex ?? -1);
            if (annotationIndex >= 0) {
                this.selectAnnotation(annotationIndex);
            }
        }
    }

    handleCanvasClick(event) {
        if (this.suppressNextClick) {
            this.suppressNextClick = false;
            return;
        }
        if (this.isOverlayInteractiveTarget(event.target)) {
            return;
        }
        if (!this.img || this.img.classList.contains("hidden")) return;
        if (this.currentTool !== "polygon" || event.button !== 0) return;

        const coords = this.clientToNatural(event.clientX, event.clientY);
        if (!coords) return;

        if (!this.drawingPolygon) {
            this.startPolygon();
        }

        this.currentPolygonPoints.push(coords);
        this.updateDrawingControlsState();
        this.updateStatusBadge(this.getPolygonProgressMessage(), { tone: "info" });
        this.renderAnnotations();
    }

    handleCanvasMouseDown(event) {
        if (!this.canvasContainer || !this.img || this.img.classList.contains("hidden")) return;
        if (this.isOverlayInteractiveTarget(event.target)) return;

        if (event.button === 1) {
            event.preventDefault();
            this.isMiddlePanning = true;
            this.middlePanStart = {
                x: event.clientX,
                y: event.clientY,
                panX: this.panX,
                panY: this.panY
            };
            this.updateCursorState();
            return;
        }

        if (event.button === 0 && this.currentTool === "freehand") {
            const coords = this.clientToNatural(event.clientX, event.clientY);
            if (!coords) return;
            event.preventDefault();
            this.isFreehandMouseDown = true;
            this.startFreehandDrawing(coords);
        }
    }

    handleCanvasMouseMove(event) {
        if (this.isMiddlePanning && this.middlePanStart) {
            event.preventDefault();
            const dx = event.clientX - this.middlePanStart.x;
            const dy = event.clientY - this.middlePanStart.y;
            this.panX = this.middlePanStart.panX + dx;
            this.panY = this.middlePanStart.panY + dy;
            this.updateStageTransform();
            if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
                this.suppressNextClick = true;
            }
            return;
        }

        if (this.draggingVertex) {
            event.preventDefault();
            const coords = this.clientToNatural(event.clientX, event.clientY);
            if (!coords) return;
            const { annotationIndex, vertexIndex } = this.draggingVertex;
            const annotation = this.annotations[annotationIndex];
            if (!annotation || !annotation.points[vertexIndex]) return;
            annotation.points[vertexIndex] = coords;
            this.vertexDragMoved = true;
            this.renderAnnotations();
            return;
        }

        if (this.isFreehandMouseDown && this.currentTool === "freehand" && this.drawingFreehand) {
            const coords = this.clientToNatural(event.clientX, event.clientY);
            if (coords) {
                this.addFreehandPoint(coords);
            }
        }
    }

    handleCanvasMouseUp(event) {
        if (event.button === 1 && this.isMiddlePanning) {
            this.isMiddlePanning = false;
            this.middlePanStart = null;
            this.updateCursorState();
        }

        if (event.button === 0 && this.currentTool === "freehand") {
            if (this.isFreehandMouseDown && this.drawingFreehand) {
                this.finishFreehandDrawing();
            }
            this.isFreehandMouseDown = false;
        }

        if (event.button === 0 && this.draggingVertex) {
            if (this.vertexDragMoved) {
                this.renderAnnotationList();
            }
            this.draggingVertex = null;
            this.vertexDragMoved = false;
        }
    }

    handleKeyDown(event) {
        if (this._imageReplaceDialogOpen) {
            return;
        }
        const tagName = event.target?.tagName?.toLowerCase();
        if (tagName === "input" || tagName === "textarea" || tagName === "select" || event.target?.isContentEditable) {
            return;
        }

        if (event.key === "Delete" || event.key === "Backspace") {
            event.preventDefault();
            this.handleDeletePointAction();
            return;
        }

        if (event.key === "Escape") {
            event.preventDefault();
            if (this.activeColorPickerPopover) {
                this.closeColorPickerPopover();
                return;
            }
            if (this.drawingPolygon || (this.currentPolygonPoints && this.currentPolygonPoints.length > 0)) {
                this.cancelPolygonDrawing();
                return;
            }
            if (this.drawingFreehand) {
                this.cancelFreehandDrawing();
                this.updateStatusBadge(wt("ce.k041", "Режим ожидания"));
                return;
            }
            if (this.selectedVertex) {
                this.resetVertexEditingState();
                this.renderAnnotations();
                this.updateDrawingControlsState();
                return;
            }
            if (this.selectedAnnotationIndex !== -1) {
                this.selectedAnnotationIndex = -1;
                this.resetVertexEditingState();
                this.renderAnnotations();
                this.renderAnnotationList();
                this.updateDrawingControlsState();
                return;
            }
        }
    }

    startPolygon() {
        this.drawingPolygon = true;
        this.currentPolygonPoints = [];
        this.selectedAnnotationIndex = -1;
        this.resetVertexEditingState();
        this.syncDrawingActiveState();
        this.updateDrawingControlsState();
        this.updateStatusBadge(this.getPolygonProgressMessage(), { tone: "info" });
    }

    removeLastPoint() {
        if (!this.currentPolygonPoints.length) return;
        this.currentPolygonPoints.pop();
        if (!this.currentPolygonPoints.length) {
            this.drawingPolygon = false;
            this.syncDrawingActiveState();
            this.resetVertexEditingState();
            this.updateStatusBadge(wt("ce.k041", "Режим ожидания"));
        } else {
            this.updateStatusBadge(this.getPolygonProgressMessage(), { tone: "info" });
        }
        this.updateDrawingControlsState();
        this.renderAnnotations();
    }

    getPolygonProgressMessage() {
        const pointsCount = this.currentPolygonPoints.length;
        if (pointsCount <= 0) {
            return wt("ce.k049", "Нужно минимум 3 точки");
        }
        if (pointsCount < 3) {
            return `${wt('ce.k050', 'Точек: ')}${pointsCount}${wt('ce.k050b', '/3')}`;
        }
        return wt("ce.k051", "Контур готов");
    }

    cloneAnnotation(annotation) {
        if (!annotation || typeof annotation !== "object") return null;
        try {
            return JSON.parse(JSON.stringify(annotation));
        } catch (error) {
            console.warn("[ClickEditor] Failed to clone annotation", error);
            return null;
        }
    }

    queueDeletedAnnotationUndo(annotation, index) {
        const annotationCopy = this.cloneAnnotation(annotation);
        if (!annotationCopy) return;

        this.pendingDeletedAnnotationUndo = {
            annotation: annotationCopy,
            index: Number.isInteger(index) ? index : this.annotations.length
        };

        const kindLabel = annotationCopy.type === "freehand" ? wt("ce.k052", "Линия") : wt("ce.k053", "Контур");
        const customLabel = String(annotationCopy.label || "").trim();
        const message = customLabel
            ? `${kindLabel}${wt('ce.k054', ' «')}${customLabel}${wt('ce.k054b', '» удалён.')}`
            : `${kindLabel}${wt('ce.k055', ' удалён.')}`;

        this.showToast(message, "warning", 5000, {
            actionLabel: wt("ce.k056", "Отменить"),
            onAction: () => this.restoreDeletedAnnotation(),
            onDismiss: () => {
                this.pendingDeletedAnnotationUndo = null;
            }
        });
    }

    restoreDeletedAnnotation() {
        if (!this.pendingDeletedAnnotationUndo) {
            return false;
        }

        const { annotation, index } = this.pendingDeletedAnnotationUndo;
        this.pendingDeletedAnnotationUndo = null;

        const restoreIndex = Math.max(0, Math.min(index, this.annotations.length));
        this.annotations.splice(restoreIndex, 0, annotation);

        if (this.selectedAnnotationIndex >= restoreIndex) {
            this.selectedAnnotationIndex += 1;
        }
        if (this.selectedVertex && this.selectedVertex.annotationIndex >= restoreIndex) {
            this.selectedVertex = {
                ...this.selectedVertex,
                annotationIndex: this.selectedVertex.annotationIndex + 1
            };
        }

        this.renderAnnotations();
        this.renderAnnotationList();
        this.updateAnnotationCount();
        this.syncRequiredCorrectThreshold({ clampToMax: true });
        this.updateDrawingControlsState();
        this.highlightAnnotation(restoreIndex);
        this.updateStatusBadge(wt("ce.k057", "Контур восстановлен."), { tone: "success" });
        this.markUnsaved();
        return true;
    }

    deleteAnnotation(annotationIndex, options = {}) {
        const index = Number(annotationIndex);
        if (!Number.isInteger(index) || index < 0 || index >= this.annotations.length) {
            return false;
        }

        const { skipStatus = false, allowUndo = true } = options;
        if (this.activeColorPickerPopover) {
            this.closeColorPickerPopover();
        }
        const removedAnnotation = this.annotations[index];
        this.annotations.splice(index, 1);
        this.clearHighlightForAnnotation(removedAnnotation, { silent: true });

        if (this.selectedAnnotationIndex === index) {
            this.selectedAnnotationIndex = -1;
        } else if (this.selectedAnnotationIndex > index) {
            this.selectedAnnotationIndex -= 1;
        }

        if (this.selectedVertex) {
            if (this.selectedVertex.annotationIndex === index) {
                this.resetVertexEditingState();
            } else if (this.selectedVertex.annotationIndex > index) {
                this.selectedVertex = {
                    ...this.selectedVertex,
                    annotationIndex: this.selectedVertex.annotationIndex - 1
                };
            }
        }

        this.renderAnnotations();
        this.renderAnnotationList();
        this.updateAnnotationCount();
        const requiredCorrectMeta = this.syncRequiredCorrectThreshold({ clampToMax: true });
        this.updateDrawingControlsState();
        this.markUnsaved();

        if (allowUndo) {
            this.queueDeletedAnnotationUndo(removedAnnotation, index);
        }

        if (!skipStatus) {
            const kindLabel = removedAnnotation?.type === "freehand" ? wt("ce.k052", "Линия") : wt("ce.k053", "Контур");
            this.updateStatusBadge(`${kindLabel}${wt("ce.k058", " удалён")}`, { tone: "warning" });
            if (requiredCorrectMeta?.autoLowered) {
                this.updateStatusBadge(
                    `${wt('ce.k059', 'Порог: ')}${requiredCorrectMeta.value}/${this.formatContourCount(requiredCorrectMeta.annotationsCount)}`,
                    { tone: "warning" }
                );
            }
        }

        return true;
    }

    handleDeletePointAction() {
        if (this.selectedVertex) {
            const { annotationIndex, vertexIndex } = this.selectedVertex;
            const annotation = this.annotations[annotationIndex];
            if (!annotation) {
                this.resetVertexEditingState();
                this.updateDrawingControlsState();
                return;
            }
            const minPoints = annotation.type === "polygon" ? 3 : 2;
            if (annotation.points.length <= minPoints) {
                this.updateStatusBadge(
                    `${wt('ce.k060', 'Минимум точек: ')}${minPoints}`,
                    { tone: "warning" }
                );
                return;
            }
            annotation.points.splice(vertexIndex, 1);
            if (!annotation.points.length) {
                this.deleteAnnotation(annotationIndex, { skipStatus: true });
                this.updateStatusBadge(wt("ce.k061", "Контур удалён."), { tone: "warning" });
                return;
            }
            const nextVertexIndex = Math.min(vertexIndex, annotation.points.length - 1);
            this.selectedVertex =
                annotation.points.length > 0 ? { annotationIndex, vertexIndex: nextVertexIndex } : null;
            this.renderAnnotations();
            this.renderAnnotationList();
            this.updateStatusBadge(`${wt('ce.k062', 'Осталось точек: ')}${annotation.points.length}`, { tone: "info" });
            this.updateDrawingControlsState();
            this.markUnsaved();
            return;
        }

        if (this.currentTool === "polygon" && this.currentPolygonPoints.length) {
            this.removeLastPoint();
        }
    }

    cancelPolygonDrawing() {
        this.drawingPolygon = false;
        this.currentPolygonPoints = [];
        this.addingPartForAnnotationIndex = null;
        this.mergingSourceAnnotationIndex = null;
        this.resetVertexEditingState();
        this.syncDrawingActiveState();
        this.updateDrawingControlsState();
        this.updateStatusBadge(wt("ce.k041", "Режим ожидания"));
        this.renderAnnotations();
    }

    finishCurrentPolygon() {
        if (!this.drawingPolygon || this.currentPolygonPoints.length < 3) {
            return;
        }

        const roundedPoints = this.currentPolygonPoints.map(([x, y]) => [
            Number(x.toFixed(2)),
            Number(y.toFixed(2))
        ]);

        if (
            this.addingPartForAnnotationIndex !== null &&
            this.annotations[this.addingPartForAnnotationIndex] &&
            this.annotations[this.addingPartForAnnotationIndex].type === "polygon"
        ) {
            const targetIdx = this.addingPartForAnnotationIndex;
            const targetAnn = this.annotations[targetIdx];
            const existingParts = this.getAnnotationPolygons(targetAnn);
            const nextParts = [...existingParts, roundedPoints];
            targetAnn.polygons = nextParts;
            targetAnn.points = nextParts[0];

            this.addingPartForAnnotationIndex = null;
            this.drawingPolygon = false;
            this.currentPolygonPoints = [];
            this.selectedAnnotationIndex = targetIdx;
            this.syncDrawingActiveState();
            this.updateAnnotationCount();
            this.updateDrawingControlsState();
            this.updateStatusBadge(
                wt("ce.composite_part_added", "Добавлена часть {part} к цели №{n}.")
                    .replace("{part}", String(nextParts.length))
                    .replace("{n}", String(targetIdx + 1)),
                { tone: "success" }
            );
            this.renderAnnotations();
            this.renderAnnotationList();
            this.markUnsaved();
            return;
        }

        let color = this.pickColor(this.annotations.length);
        if (this.isContourContrastLow(this.currentPolygonPoints, color, true)) {
            color = this.generateRandomContourColor(-1, this.currentPolygonPoints);
        }

        const polygon = {
            type: "polygon",
            label: this.generateAnnotationLabel(wt("click_editor.contour", "Контур"), "polygon"),
            points: roundedPoints,
            color,
            labelVisible: false
        };

        this.annotations.push(polygon);
        this.drawingPolygon = false;
        this.currentPolygonPoints = [];
        this.addingPartForAnnotationIndex = null;
        this.mergingSourceAnnotationIndex = null;
        this.syncDrawingActiveState();
        this.updateAnnotationCount();
        this.updateDrawingControlsState();
        this.updateStatusBadge(wt("ce.k066", "Контур добавлен"), { tone: "success" });
        this.renderAnnotations();
        this.renderAnnotationList();
        this.syncRequiredCorrectThreshold({ clampToMax: true });
        this.markUnsaved();
    }

    generateAnnotationLabel(prefix, type) {
        const existing = this.annotations.filter((ann) => ann.type === type).length;
        return `${prefix} ${existing + 1}`;
    }

    startFreehandDrawing(startCoords) {
        this.drawingFreehand = true;
        this.freehandPoints = [startCoords];
        this.selectedAnnotationIndex = -1;
        this.resetVertexEditingState();
        this.syncDrawingActiveState();
        this.updateStatusBadge(wt("ce.k063", "Рисуйте с зажатой ЛКМ"), { tone: "info" });
        this.renderAnnotations();
    }

    addFreehandPoint(coords) {
        if (!this.drawingFreehand || !Array.isArray(coords)) return;
        const lastPoint = this.freehandPoints[this.freehandPoints.length - 1];
        if (lastPoint) {
            const dx = coords[0] - lastPoint[0];
            const dy = coords[1] - lastPoint[1];
            if (dx * dx + dy * dy < 0.5) {
                return;
            }
        }
        this.freehandPoints.push(coords);
        this.renderAnnotations();
    }

    finishFreehandDrawing() {
        if (!this.drawingFreehand) return;
        if (this.freehandPoints.length < 2) {
            this.cancelFreehandDrawing();
            this.updateStatusBadge(wt("ce.k064", "Линия слишком короткая"), { tone: "warning" });
            return;
        }

        let color = this.pickColor(this.annotations.length);
        if (this.isContourContrastLow(this.freehandPoints, color, false)) {
            color = this.generateRandomContourColor(-1, this.freehandPoints);
        }

        const line = {
            type: "freehand",
            label: this.generateAnnotationLabel(wt("click_editor.line", "Линия"), "freehand"),
            points: this.freehandPoints.map(([x, y]) => [
                Number(x.toFixed(2)),
                Number(y.toFixed(2))
            ]),
            color,
            labelVisible: false
        };

        this.annotations.push(line);
        this.drawingFreehand = false;
        this.freehandPoints = [];
        this.syncDrawingActiveState();
        this.updateAnnotationCount();
        this.renderAnnotations();
        this.renderAnnotationList();
        this.updateStatusBadge(wt("ce.k065", "Линия добавлена"), { tone: "success" });
        this.syncRequiredCorrectThreshold({ clampToMax: true });
        this.markUnsaved();
    }

    cancelFreehandDrawing() {
        this.drawingFreehand = false;
        this.freehandPoints = [];
        this.resetVertexEditingState();
        this.syncDrawingActiveState();
        this.renderAnnotations();
    }

    selectAnnotation(index, options = {}) {
        if (index < 0 || index >= this.annotations.length) return;
        if (
            this.mergingSourceAnnotationIndex !== null &&
            this.mergingSourceAnnotationIndex !== index &&
            this.annotations[index]?.type === "polygon"
        ) {
            this.completeMergeAnnotation(this.mergingSourceAnnotationIndex, index);
            return;
        }
        this.selectedAnnotationIndex = index;
        if (!options.preserveVertex) {
            this.resetVertexEditingState();
        }
        this.renderAnnotations();
        this.renderAnnotationList();
        if (options.scrollIntoView !== false) {
            this.scrollAnnotationItemIntoView(index);
        }
    }

    selectVertex(annotationIndex, vertexIndex) {
        if (annotationIndex < 0 || annotationIndex >= this.annotations.length) return;
        const annotation = this.annotations[annotationIndex];
        if (!annotation || !annotation.points || vertexIndex < 0 || vertexIndex >= annotation.points.length) return;
        this.selectedVertex = { annotationIndex, vertexIndex };
        this.renderAnnotations();
    }

    async clearAnnotations() {
        if (!this.annotations.length && !this.currentPolygonPoints.length) return;
        const confirmed = await this.confirmAction({
            title: wt("ce.k067", "Удалить все контуры?"),
            message: wt("ce.k068", "Это удалит все текущие аннотации на изображении."),
            confirmText: wt("ce.k028", "Удалить"),
            cancelText: wt("ce.k033", "Отмена"),
            variant: "error"
        });
        if (!confirmed) return;
        this.annotations = [];
        this.currentPolygonPoints = [];
        this.selectedAnnotationIndex = -1;
        this.addingPartForAnnotationIndex = null;
        this.mergingSourceAnnotationIndex = null;
        this.resetVertexEditingState();
        this.cancelPolygonDrawing();
        this.cancelFreehandDrawing();
        this.renderAnnotations();
        this.renderAnnotationList();
        this.updateAnnotationCount();
        this.syncRequiredCorrectThreshold({ clampToMax: true });
        this.updateDrawingControlsState();
        this.updateStatusBadge(wt("ce.k069", "Все контуры очищены."), { tone: "warning" });
        this.markUnsaved();
    }

    renderAnnotations() {
        if (!this.overlay) return;
        this.syncDrawingActiveState();

        const width = this.baseImageWidth || this.img?.offsetWidth || 0;
        const height = this.baseImageHeight || this.img?.offsetHeight || 0;


        if (!width || !height) {
            this.overlay.innerHTML = "";
            return;
        }

        this.overlay.setAttribute("viewBox", `0 0 ${width} ${height}`);
        this.overlay.setAttribute("width", width);
        this.overlay.setAttribute("height", height);

        while (this.overlay.firstChild) {
            this.overlay.removeChild(this.overlay.firstChild);
        }

        const layers = {
            draft: this.createSvgElement("g", { class: "annotation-layer annotation-layer--draft" }),
            shapes: this.createSvgElement("g", { class: "annotation-layer annotation-layer--shapes" }),
            handles: this.createSvgElement("g", { class: "annotation-layer annotation-layer--handles" }),
            labels: this.createSvgElement("g", { class: "annotation-layer annotation-layer--labels" })
        };

        const selectedIndex = this.selectedAnnotationIndex;
        const activeVertex = this.selectedVertex;
        const labelBaseFontSize = this.getBaseLabelFontSize();
        const labelLayoutScale = this.getLabelScaleFactor();
        const labelVariant = this.labelDisplayMode === "compact" ? "compact" : "default";
        this.logScaleEvent("renderAnnotations", {
            annotations: this.annotations.length,
            width,
            height,
            labelBaseFontSize,
            labelLayoutScale,
            labelVariant,
            labelMode: this.labelDisplayMode
        });

        const appendLabel = (annotation, anchor, index, options = {}) => {
            if (!this.shouldRenderLabel(annotation, index)) {
                return;
            }
            const baseOptions = {
                annotationIndex: index,
                canvasWidth: width,
                canvasHeight: height,
                maxWidth: this.getLabelMaxWidth(width),
                baseFontSize: labelBaseFontSize,
                layoutScale: labelLayoutScale,
                variant: labelVariant
            };
            if (baseOptions.variant === "compact") {
                baseOptions.maxWidth = Math.min(baseOptions.maxWidth, 150);
                baseOptions.baseFontSize = Math.max(9, Math.round(labelBaseFontSize * 0.9));
                baseOptions.layoutScale = Math.max(0.7, labelLayoutScale * 0.85);
                baseOptions.maxLines = 2;
            }
            const labelGroup = this.drawLabel(annotation, anchor, {
                ...baseOptions,
                ...options
            });
            if (labelGroup) {
                layers.labels.appendChild(labelGroup);
            }
        };

        const computeArea = (ann) => {
            if (!ann || ann.type === "freehand" || !Array.isArray(ann.points) || ann.points.length < 3) return 0;
            let sum = 0;
            const pts = ann.points;
            for (let i = 0; i < pts.length; i++) {
                const p1 = pts[i];
                const p2 = pts[(i + 1) % pts.length];
                const x1 = Array.isArray(p1) ? Number(p1[0]) : Number(p1 && p1.x);
                const y1 = Array.isArray(p1) ? Number(p1[1]) : Number(p1 && p1.y);
                const x2 = Array.isArray(p2) ? Number(p2[0]) : Number(p2 && p2.x);
                const y2 = Array.isArray(p2) ? Number(p2[1]) : Number(p2 && p2.y);
                if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) continue;
                sum += x1 * y2 - x2 * y1;
            }
            return Math.abs(sum) / 2;
        };

        // Render larger polygons underneath smaller nested polygons (selected contour stays on top)
        const hasActiveHighlight = this.annotationHighlights && this.annotationHighlights.size > 0;
        const orderedAnnotations = this.annotations
            .map((annotation, index) => ({
                annotation,
                index,
                isSelected: index === this.selectedAnnotationIndex,
                isHighlighted: this.annotationHighlights.has(annotation),
                area: computeArea(annotation),
            }))
            .sort((a, b) => {
                if (a.isHighlighted !== b.isHighlighted) return a.isHighlighted ? 1 : -1;
                if (a.isSelected !== b.isSelected) return a.isSelected ? 1 : -1;
                return b.area !== a.area ? b.area - a.area : a.index - b.index;
            });

        orderedAnnotations.forEach(({ annotation, index }) => {
            if (!annotation || (annotation.hidden && !this.showHiddenAnnotations)) {
                return;
            }

            const color = annotation.color || this.pickColor(index);
            if (!annotation.color) {
                this.annotations[index].color = color;
            }

            const isSelected = index === this.selectedAnnotationIndex;
            const isHighlighted = this.annotationHighlights.has(annotation);
            const isDimmedByHighlight = hasActiveHighlight && !isHighlighted;
            const isFreehand = annotation.type === "freehand";
            const points = annotation.points || [];
            const displayPoints = this.getDisplayPoints(points);

            const shapeClass = ["annotation-shape", `annotation-shape--${annotation.type || "unknown"}`];
            if (isSelected) {
                shapeClass.push("is-selected");
            }
            if (isHighlighted) {
                shapeClass.push("is-highlighted");
            }
            if (isDimmedByHighlight) {
                shapeClass.push("is-dimmed");
            }

            if (annotation.type === "polygon" && displayPoints.length >= 2) {
                const baseStrokeWidth = isSelected ? 2.6 : 1.8;
                const strokeColor = isHighlighted ? "#facc15" : color;
                const fillOpacity = isHighlighted ? 0.26 : isSelected ? 0.18 : 0.12;
                const strokeWidth = this.getAdaptiveStrokeWidth(isHighlighted ? Math.max(baseStrokeWidth, 3) : baseStrokeWidth);
                const polyParts = this.getAnnotationPolygons(annotation);

                polyParts.forEach((partPts, partIdx) => {
                    const partDisplay = this.getDisplayPoints(partPts);
                    if (partDisplay.length < 2) return;
                    const polygon = this.createSvgElement("path", {
                        d: this.buildPathData(partDisplay, true),
                        fill: color,
                        "fill-opacity": fillOpacity,
                        stroke: strokeColor,
                        "stroke-opacity": 0.92,
                        "stroke-width": strokeWidth,
                        "stroke-linejoin": "round",
                        "stroke-linecap": "round",
                        class: shapeClass.join(" "),
                        "data-annotation-index": index,
                        "data-part-index": partIdx
                    });
                    layers.shapes.appendChild(polygon);
                    if (isHighlighted && polygon.parentNode) {
                        polygon.parentNode.appendChild(polygon);
                    }

                    if (polyParts.length > 1) {
                        const pCentroid = this.getCentroid(partPts);
                        const pDisp = Array.isArray(pCentroid) ? this.naturalToDisplay(pCentroid) : partDisplay[0];
                        if (pDisp) {
                            const badgeClasses = ["annotation-part-badge"];
                            if (isHighlighted) badgeClasses.push("is-highlighted");
                            if (isDimmedByHighlight) badgeClasses.push("is-dimmed");
                            const badgeG = this.createSvgElement("g", {
                                class: badgeClasses.join(" "),
                                "data-annotation-index": index,
                                "data-part-index": partIdx
                            });
                            const badgeR = this.getAdaptiveHandleRadius(9);
                            const badgeCircle = this.createSvgElement("circle", {
                                cx: pDisp[0],
                                cy: pDisp[1],
                                r: badgeR,
                                fill: strokeColor,
                                stroke: "#ffffff",
                                "stroke-width": this.getAdaptiveStrokeWidth(1.6)
                            });
                            const badgeText = this.createSvgElement("text", {
                                x: pDisp[0],
                                y: pDisp[1] + Math.max(3, badgeR * 0.36),
                                "text-anchor": "middle",
                                fill: "#ffffff",
                                "font-size": Math.max(9, Math.round(badgeR * 1.05)),
                                "font-weight": "700",
                                "pointer-events": "none"
                            });
                            badgeText.textContent = `${index + 1}.${partIdx + 1}`;
                            badgeG.appendChild(badgeCircle);
                            badgeG.appendChild(badgeText);
                            layers.labels.appendChild(badgeG);
                        }
                    }
                });

                if (isSelected) {
                    displayPoints.forEach(([x, y], vertexIndex) => {
                        const isVertexSelected =
                            activeVertex &&
                            activeVertex.annotationIndex === index &&
                            activeVertex.vertexIndex === vertexIndex;
                        const handle = this.createSvgElement("circle", {
                            cx: x,
                            cy: y,
                            r: this.getAdaptiveHandleRadius(isVertexSelected ? 6 : 5),
                            fill: "#ffffff",
                            stroke: color,
                            "stroke-width": this.getAdaptiveStrokeWidth(isVertexSelected ? 3 : 2),
                            class: `vertex-handle${isVertexSelected ? " is-active" : ""}${isDimmedByHighlight ? " is-dimmed" : ""}`,
                            "data-annotation-index": index,
                            "data-vertex-index": vertexIndex
                        });
                        layers.handles.appendChild(handle);
                    });
                }

                const centroid = Array.isArray(points) && points.length ? this.getCentroid(points) : null;
                const centroidDisplay = Array.isArray(centroid) ? this.naturalToDisplay(centroid) : null;
                const fallbackAnchor =
                    displayPoints.length > 0
                        ? [
                            displayPoints.reduce((sum, [x]) => sum + x, 0) / displayPoints.length,
                            displayPoints.reduce((sum, [, y]) => sum + y, 0) / displayPoints.length
                        ]
                        : null;

                if (centroidDisplay || fallbackAnchor) {
                    appendLabel(annotation, centroidDisplay || fallbackAnchor, index);
                }
                return;
            }

            if (annotation.type === "freehand" && displayPoints.length >= 2) {
                const polyline = this.createSvgElement("polyline", {
                    points: displayPoints.map(([x, y]) => `${x},${y}`).join(" "),
                    fill: "none",
                    stroke: color,
                    "stroke-opacity": 0.95,
                    "stroke-width": this.getAdaptiveStrokeWidth(isSelected ? 3 : 2),
                    "stroke-linejoin": "round",
                    "stroke-linecap": "round",
                    class: shapeClass.join(" "),
                    "data-annotation-index": index
                });
                layers.shapes.appendChild(polyline);
                if (isHighlighted && polyline.parentNode) {
                    polyline.parentNode.appendChild(polyline);
                }

                if (isSelected) {
                    const endpoints = [displayPoints[0], displayPoints[displayPoints.length - 1]];
                    endpoints.forEach(([x, y], vertexIndex) => {
                        const handle = this.createSvgElement("circle", {
                            cx: x,
                            cy: y,
                            r: this.getAdaptiveHandleRadius(5),
                            fill: "#ffffff",
                            stroke: color,
                            "stroke-width": this.getAdaptiveStrokeWidth(2),
                            class: `vertex-handle vertex-handle--endpoint${isDimmedByHighlight ? " is-dimmed" : ""}`,
                            "data-annotation-index": index,
                            "data-vertex-index": vertexIndex === 0 ? 0 : displayPoints.length - 1
                        });
                        layers.handles.appendChild(handle);
                    });
                }

                const midpoint = this.getPolylineMidpoint(displayPoints);
                if (midpoint) {
                    appendLabel(annotation, midpoint, index, { maxWidth: 260 });
                }
                return;
            }

            if (annotation.type === "point") {
                const sourcePoint =
                    (Array.isArray(points) && points.length && points[0]) || annotation.point || null;
                const displayPoint = sourcePoint ? this.naturalToDisplay(sourcePoint) : null;
                if (!displayPoint) {
                    return;
                }

                const marker = this.createSvgElement("circle", {
                    cx: Number(displayPoint[0].toFixed(2)),
                    cy: Number(displayPoint[1].toFixed(2)),
                    r: this.getAdaptiveHandleRadius(isSelected ? 6 : 5),
                    fill: color,
                    stroke: "#ffffff",
                    "stroke-width": this.getAdaptiveStrokeWidth(2),
                    class: shapeClass.join(" "),
                    "data-annotation-index": index
                });
                layers.shapes.appendChild(marker);
                if (isHighlighted && marker.parentNode) {
                    marker.parentNode.appendChild(marker);
                }

                appendLabel(annotation, displayPoint, index, { maxWidth: 200 });
            }
        });

        if (this.currentPolygonPoints.length) {
            const draftPoints = this.getDisplayPoints(this.currentPolygonPoints);
            if (draftPoints.length) {
                const polygon = this.createSvgElement("path", {
                    d: this.buildPathData(draftPoints, true),
                    fill: "none",
                    stroke: "#f97316",
                    "stroke-width": this.getAdaptiveStrokeWidth(1.5),
                    "stroke-linejoin": "round",
                    "stroke-linecap": "round",
                    "stroke-dasharray": "6 4",
                    class: "annotation-draft annotation-draft--polygon"
                });
                layers.draft.appendChild(polygon);

                draftPoints.forEach(([x, y]) => {
                    const marker = this.createSvgElement("circle", {
                        cx: x,
                        cy: y,
                        r: this.getAdaptiveHandleRadius(4.5),
                        fill: "#ffffff",
                        stroke: "#f97316",
                        "stroke-width": this.getAdaptiveStrokeWidth(1.5),
                        class: "draft-handle"
                    });
                    layers.draft.appendChild(marker);
                });
            }
        }

        if (this.drawingFreehand && this.freehandPoints.length) {
            const draftFreehand = this.getDisplayPoints(this.freehandPoints);
            if (draftFreehand.length >= 2) {
                const previewLine = this.createSvgElement("polyline", {
                    points: draftFreehand.map(([x, y]) => `${x},${y}`).join(" "),
                    fill: "none",
                    stroke: "#fb923c",
                    "stroke-width": this.getAdaptiveStrokeWidth(2),
                    "stroke-dasharray": "4 4",
                    class: "annotation-draft annotation-draft--freehand"
                });
                layers.draft.appendChild(previewLine);
            }
        }

        const contourMode = CONTOUR_DISPLAY_MODES.includes(this.contourDisplayMode)
            ? this.contourDisplayMode
            : "full";
        if (contourMode === "off") {
            layers.shapes.style.display = "none";
            layers.shapes.style.pointerEvents = "none";
            layers.handles.style.display = "none";
            layers.handles.style.pointerEvents = "none";
            layers.labels.style.display = "none";
            layers.labels.style.pointerEvents = "none";
        } else if (contourMode === "dim") {
            if (hasActiveHighlight) {
                layers.shapes.querySelectorAll(".annotation-shape:not(.is-highlighted)").forEach((el) => {
                    el.style.opacity = "0.2";
                });
                layers.handles.querySelectorAll(".vertex-handle.is-dimmed").forEach((el) => {
                    el.style.opacity = "0.2";
                });
            } else {
                layers.shapes.style.opacity = "0.2";
                layers.handles.style.opacity = "0.2";
            }
        }

        this.overlay.appendChild(layers.draft);
        this.overlay.appendChild(layers.shapes);
        this.overlay.appendChild(layers.handles);
        this.overlay.appendChild(layers.labels);
    }

    ensureLabelMeasureContext() {
        if (this.labelMeasureCtx) {
            return this.labelMeasureCtx;
        }
        if (!this.labelMeasureCanvas && typeof document !== "undefined") {
            this.labelMeasureCanvas = document.createElement("canvas");
            this.labelMeasureCanvas.width = 512;
            this.labelMeasureCanvas.height = 128;
        }
        if (this.labelMeasureCanvas) {
            this.labelMeasureCtx = this.labelMeasureCanvas.getContext("2d");
        }
        return this.labelMeasureCtx;
    }

    measureLabelTextWidth(text, fontSize = 14) {
        const ctx = this.ensureLabelMeasureContext();
        if (!ctx) {
            return (text || "").length * fontSize * 0.6;
        }
        ctx.font = `600 ${fontSize}px "Inter","Segoe UI",system-ui,sans-serif`;
        const metrics = ctx.measureText(text || "");
        return (metrics && metrics.width) || (text || "").length * fontSize * 0.6;
    }

    createSvgElement(tag, attrs = {}) {
        const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
        Object.entries(attrs).forEach(([key, value]) => {
            if (value === null || value === undefined) return;
            element.setAttribute(key, String(value));
        });
        return element;
    }

    getDisplayPoints(points) {
        if (!Array.isArray(points)) return [];
        return points
            .map((point) => this.naturalToDisplay(point))
            .filter((coords) => Array.isArray(coords))
            .map(([x, y]) => [Number(x.toFixed(2)), Number(y.toFixed(2))]);
    }

    buildPathData(points, closePath = false) {
        if (!Array.isArray(points) || !points.length) return "";
        const commands = points.map(([x, y], index) => {
            const prefix = index === 0 ? "M" : "L";
            return `${prefix}${x.toFixed(2)} ${y.toFixed(2)}`;
        });
        if (closePath && points.length > 2) {
            commands.push("Z");
        }
        return commands.join(" ");
    }

    getPolylineMidpoint(points) {
        if (!Array.isArray(points) || points.length === 0) return null;
        if (points.length === 1) return points[0];

        let totalLength = 0;
        const segments = [];
        for (let i = 1; i < points.length; i += 1) {
            const prev = points[i - 1];
            const current = points[i];
            const length = Math.hypot(current[0] - prev[0], current[1] - prev[1]);
            totalLength += length;
            segments.push({ prev, current, length });
        }

        if (totalLength === 0) {
            return points[0];
        }

        const halfLength = totalLength / 2;
        let traversed = 0;

        for (const segment of segments) {
            if (traversed + segment.length >= halfLength) {
                const delta = (halfLength - traversed) / (segment.length || 1);
                return [
                    segment.prev[0] + (segment.current[0] - segment.prev[0]) * delta,
                    segment.prev[1] + (segment.current[1] - segment.prev[1]) * delta
                ];
            }
            traversed += segment.length;
        }

        return points[points.length - 1];
    }

    drawLabel(annotation, anchor, options = {}) {
        const textSource = (annotation?.label ?? "").trim();
        const defaultTitle =
            options.fallbackText ||
            (annotation?.label?.trim()
                ? annotation.label.trim()
                : annotation?.type === "freehand"
                    ? wt("ce.k052", "Линия")
                    : wt("ce.k053", "Контур"));
        const labelText = textSource || defaultTitle;
        if (!anchor || !labelText) {
            return null;
        }

        const canvasWidth = options.canvasWidth || this.baseImageWidth || this.img?.offsetWidth || 0;
        const canvasHeight = options.canvasHeight || this.baseImageHeight || this.img?.offsetHeight || 0;

        const variant = options.variant || "default";
        const layout = this.computeLabelLayout(labelText, {
            baseFontSize: options.baseFontSize || 12,
            maxWidth: Math.max(110, Math.min(options.maxWidth || 220, canvasWidth - 24)),
            maxLines: options.maxLines || (variant === "compact" ? 2 : 6),
            paddingScale: options.layoutScale ?? 1
        });

        const safePadding = 8;
        let labelX = anchor[0] - layout.width / 2;
        let labelY = anchor[1] - layout.height - 12;

        if (labelY < safePadding) {
            labelY = anchor[1] + 12;
        }

        labelX = Math.min(Math.max(labelX, safePadding), Math.max(safePadding, canvasWidth - layout.width - safePadding));
        labelY = Math.min(
            Math.max(labelY, safePadding),
            Math.max(safePadding, canvasHeight - layout.height - safePadding)
        );

        const groupClasses = ["annotation-label"];
        if (variant === "compact" || layout.lines.length >= 3) {
            groupClasses.push("annotation-label--compact");
        }
        const labelHighlighted = this.annotationHighlights && this.annotationHighlights.has(annotation);
        if (labelHighlighted) {
            groupClasses.push("is-highlighted");
        } else if (this.annotationHighlights && this.annotationHighlights.size > 0) {
            groupClasses.push("is-dimmed");
        }

        const group = this.createSvgElement("g", {
            class: groupClasses.join(" "),
            "data-annotation-index": options.annotationIndex ?? ""
        });

        let connector = null;
        if ((options.showConnector ?? variant !== "compact")) {
            const connectorTargetY = anchor[1] < labelY ? labelY : labelY + layout.height;
            const connectorTargetX = Math.min(Math.max(anchor[0], labelX + 12), labelX + layout.width - 12);
            connector = this.createSvgElement("line", {
                x1: anchor[0],
                y1: anchor[1],
                x2: connectorTargetX,
                y2: connectorTargetY,
                stroke: "rgba(15,23,42,0.55)",
                "stroke-width": 1.3,
                class: "annotation-label__connector"
            });
        }

        const rect = this.createSvgElement("rect", {
            x: labelX,
            y: labelY,
            width: layout.width,
            height: layout.height,
            rx: 10,
            ry: 10,
            fill: "rgba(15,23,42,0.92)",
            stroke: "rgba(15,23,42,0.25)",
            "stroke-width": 1.2,
            class: "annotation-label__bg"
        });

        const text = this.createSvgElement("text", {
            x: labelX + layout.paddingX,
            y: labelY + layout.paddingY,
            fill: "#f1f5f9",
            "font-size": layout.fontSize,
            "font-weight": 600,
            "font-family": '"Inter","Segoe UI",system-ui,sans-serif',
            "dominant-baseline": "hanging",
            class: "annotation-label__text"
        });

        layout.lines.forEach((line, index) => {
            const tspan = this.createSvgElement("tspan", {
                x: labelX + layout.paddingX,
                dy: index === 0 ? 0 : layout.lineHeight
            });
            tspan.textContent = line || "\u00A0";
            text.appendChild(tspan);
        });

        if (connector) {
            group.appendChild(connector);
        }
        group.appendChild(rect);
        group.appendChild(text);
        return group;
    }

    breakWordIntoChunks(word, fontSize, maxLineWidth) {
        if (!word) return [];
        const chunks = [];
        let buffer = "";
        word.split("").forEach((char) => {
            const candidate = buffer + char;
            const width = this.measureLabelTextWidth(candidate, fontSize);
            if (width <= maxLineWidth || !buffer) {
                buffer = candidate;
            } else {
                chunks.push(buffer);
                buffer = char;
            }
        });
        if (buffer) {
            chunks.push(buffer);
        }
        return chunks;
    }

    buildLabelLayout(text, options = {}) {
        const { fontSize = 14, maxWidth = 220 } = options;
        const paddingX = 14;
        const paddingY = 10;
        const lineHeight = Math.round(fontSize * 1.3);
        const maxLineWidth = Math.max(60, maxWidth - paddingX * 2);
        const sanitized = (text ?? "").toString().trim() || wt("ce.k073", "Без названия");
        const paragraphs = sanitized.replace(/\r/g, "").split(/\n+/);
        const lines = [];
        let widest = 0;
        let currentLine = "";

        const pushLine = (line) => {
            const content = line.trim();
            const width = content ? this.measureLabelTextWidth(content, fontSize) : 0;
            widest = Math.max(widest, width);
            lines.push(content);
        };

        const flushCurrentLine = () => {
            if (currentLine) {
                pushLine(currentLine);
                currentLine = "";
            }
        };

        paragraphs.forEach((paragraph, paragraphIndex) => {
            const words = paragraph.split(/\s+/).filter(Boolean);
            if (!words.length) {
                flushCurrentLine();
                lines.push("");
                return;
            }
            words.forEach((word) => {
                const candidate = currentLine ? `${currentLine} ${word}` : word;
                const candidateWidth = this.measureLabelTextWidth(candidate, fontSize);
                if (candidateWidth <= maxLineWidth) {
                    currentLine = candidate;
                    return;
                }

                if (currentLine) {
                    pushLine(currentLine);
                    currentLine = "";
                }

                const wordWidth = this.measureLabelTextWidth(word, fontSize);
                if (wordWidth <= maxLineWidth) {
                    currentLine = word;
                    return;
                }

                const chunks = this.breakWordIntoChunks(word, fontSize, maxLineWidth);
                chunks.forEach((chunk) => {
                    if (!chunk) return;
                    if (this.measureLabelTextWidth(chunk, fontSize) > maxLineWidth && chunk.length > 1) {
                        const nestedChunks = this.breakWordIntoChunks(chunk, fontSize, maxLineWidth);
                        nestedChunks.forEach((nestedChunk) => {
                            if (!nestedChunk) return;
                            pushLine(nestedChunk);
                        });
                        currentLine = "";
                    } else {
                        if (currentLine) {
                            pushLine(currentLine);
                        }
                        currentLine = chunk;
                        pushLine(currentLine);
                        currentLine = "";
                    }
                });
            });

            flushCurrentLine();
            if (paragraphIndex < paragraphs.length - 1) {
                lines.push("");
            }
        });

        if (!lines.length) {
            const fallback = sanitized || wt("ce.k053", "Контур");
            lines.push(fallback);
            widest = this.measureLabelTextWidth(fallback, fontSize);
        }

        const width = Math.min(
            maxWidth,
            Math.max(paddingX * 2 + widest, paddingX * 2 + fontSize * 2, 90)
        );
        const height = Math.max(lineHeight + paddingY * 2, lines.length * lineHeight + paddingY * 2);

        return {
            fontSize,
            lineHeight,
            width: Math.round(width),
            height: Math.round(height),
            lines,
            paddingX,
            paddingY
        };
    }

    computeLabelLayout(text, options = {}) {
        if (this.helpers?.computeLabelLayout) {
            return this.helpers.computeLabelLayout(text, options);
        }
        const maxWidth = options.maxWidth || 240;
        const maxLines = options.maxLines || 6;
        const maxFontSize = options.maxFontSize || 16;
        const minFontSize = options.minFontSize || 11;
        let fontSize = options.baseFontSize || 14;
        fontSize = Math.max(minFontSize, Math.min(maxFontSize, fontSize));
        let layout = null;

        while (fontSize >= minFontSize) {
            layout = this.buildLabelLayout(text, { fontSize, maxWidth });
            if (layout.lines.length <= maxLines && layout.width <= maxWidth) {
                break;
            }
            fontSize -= 1;
        }

        if (!layout) {
            layout = this.buildLabelLayout(text, { fontSize: minFontSize, maxWidth });
        }

        return layout;
    }

    renderAnnotationList() {
        if (!this.annotationList) return;
        this.annotationList.innerHTML = "";

        this.annotations.forEach((ann, index) => {
            const isSelected = index === this.selectedAnnotationIndex;
            const isHighlighted = this.annotationHighlights.has(ann);
            const isFreehand = ann.type === "freehand";
            const li = document.createElement("li");
            li.dataset.annotationIndex = String(index);
            li.className = `flex flex-col gap-2 p-3 rounded-lg border transition ${isSelected ? "border-primary bg-primary-lighter shadow-sm" : "border-subtle hover:border-strong bg-surface-1"
                }`;
            li.classList.add("annotation-list-item");

            const header = document.createElement("div");
            header.className = "flex items-center gap-2";

            const colorDot = document.createElement("button");
            colorDot.type = "button";
            colorDot.className = "color-picker-trigger";
            colorDot.dataset.annotationIndex = String(index);
            const currentColor = ann.color || this.pickColor(index);
            colorDot.style.backgroundColor = currentColor;
            const colorTitle = wt("pa.choose_color", "Выбрать цвет контура");
            colorDot.setAttribute("aria-label", colorTitle);
            colorDot.setAttribute("data-i18n-title", "pa.choose_color");
            colorDot.dataset.toolbarTooltip = colorTitle;
            if (this.activeColorPickerIndex === index) {
                colorDot.classList.add("is-active");
            }
            this.bindToolbarTooltipTarget(colorDot);
            colorDot.addEventListener("click", (event) => {
                event.stopPropagation();
                this.hideToolbarTooltip({ immediate: true });
                this.toggleColorPickerPopover(index, colorDot);
            });

            const badge = document.createElement("div");
            badge.className = `w-7 h-7 text-xs font-bold rounded-full flex items-center justify-center shrink-0 ${isSelected
                ? "bg-surface-1 text-primary border-2 border-primary shadow-sm"
                : "bg-surface-2 text-text-main border border-subtle"
                }`;
            badge.textContent = index + 1;

            const polyParts = isFreehand ? [] : this.getAnnotationPolygons(ann);
            const totalPolyPoints = isFreehand
                ? ann.points.length
                : polyParts.reduce((sum, pts) => sum + pts.length, 0);
            const polygonCountInList = this.annotations.filter((a) => a && a.type === "polygon").length;

            const meta = document.createElement("div");
            meta.className = "flex items-center gap-1.5 flex-1 min-w-0";
            const stats = document.createElement("span");
            stats.className = "text-xs font-medium text-text-secondary truncate";
            if (isFreehand) {
                stats.textContent = `${wt("ce.k052", "Линия")} · ${totalPolyPoints}${wt('ce.k083', ' точек')}`;
            } else if (polyParts.length > 1) {
                stats.textContent = `${polyParts.length} ${wt("ce.composite_parts_short", "ч.")} · ${totalPolyPoints}${wt('ce.k083', ' точек')}`;
            } else {
                stats.textContent = `${totalPolyPoints}${wt('ce.k083', ' точек')}`;
            }
            stats.title = stats.textContent;
            meta.appendChild(stats);

            const deleteBtn = document.createElement("button");
            deleteBtn.type = "button";
            deleteBtn.title = wt("ce.k084", "Удалить контур");
            deleteBtn.className = "delete-annotation-btn text-text-disabled hover:text-error transition-colors p-1.5 rounded-lg hover:bg-error-lighter";
            deleteBtn.innerHTML = '<span class="material-symbols-outlined text-[18px]">delete</span>';
            deleteBtn.addEventListener("click", (event) => {
                event.stopPropagation();
                this.deleteAnnotation(index);
            });

            header.appendChild(badge);
            header.appendChild(colorDot);
            header.appendChild(meta);
            header.appendChild(deleteBtn);

            const labelToggleBtn = document.createElement("button");
            labelToggleBtn.type = "button";
            labelToggleBtn.className = `flex-1 inline-flex items-center justify-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg border transition min-w-[90px] ${ann.labelVisible ? "border-primary text-primary bg-primary-lighter" : "border-subtle text-text-muted"
                }`;
            labelToggleBtn.innerHTML = `
                <span class="material-symbols-outlined text-[16px]">
                    ${ann.labelVisible ? "visibility" : "visibility_off"}
                </span>
                ${ann.labelVisible ? wt('ce.k078', 'Подпись') : wt('ce.k013', 'Показать')}
            `;
            labelToggleBtn.addEventListener("click", (event) => {
                event.stopPropagation();
                this.annotations[index].labelVisible = !this.annotations[index].labelVisible;
                this.renderAnnotations();
                this.renderAnnotationList();
                this.markUnsaved();
            });

            const highlightBtn = document.createElement("button");
            highlightBtn.type = "button";
            highlightBtn.className =
                "flex-1 inline-flex items-center justify-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg border min-w-[90px] transition border-accent-light text-accent bg-accent-lighter hover:bg-accent-light";
            highlightBtn.innerHTML = `
                <span class="material-symbols-outlined text-[16px]">auto_awesome</span>
                ${isHighlighted ? wt('ce.k079', 'Мигает') : wt('ce.k080', 'Подсветить')}
            `;
            if (isHighlighted) {
                highlightBtn.disabled = true;
                highlightBtn.classList.add("opacity-60", "cursor-not-allowed");
            }
            highlightBtn.addEventListener("click", (event) => {
                event.stopPropagation();
                this.highlightAnnotation(index);
            });

            const actionsRow = document.createElement("div");
            actionsRow.className = "flex items-center gap-2";
            actionsRow.appendChild(labelToggleBtn);
            actionsRow.appendChild(highlightBtn);

            const input = document.createElement("textarea");
            input.rows = 1;
            input.value = ann.label || "";
            input.title = ann.label || "";
            input.placeholder = isFreehand ? wt("ce.k081", "Название линии") : wt("ce.k082", "Название области");
            input.className =
                "annotation-label-input w-full border border-subtle bg-surface-1 text-text-main rounded-lg px-3 py-1.5 text-sm leading-snug resize-none overflow-hidden focus:border-primary focus:ring-1 focus:ring-primary-light";
            const syncTextareaHeight = () => {
                input.style.height = "auto";
                if (input.scrollHeight > 0) {
                    input.style.height = `${input.scrollHeight}px`;
                }
            };
            input.addEventListener("pointerdown", (event) => {
                event.stopPropagation();
                if (this.selectedAnnotationIndex !== index) {
                    event.preventDefault();
                    this.selectAnnotation(index);
                    this.focusAnnotationLabelInput(index);
                }
            });
            input.addEventListener("click", (event) => {
                event.stopPropagation();
            });
            input.addEventListener("focus", (event) => {
                event.stopPropagation();
            });
            input.addEventListener("keydown", (event) => {
                event.stopPropagation();
                if (event.key === "Enter") {
                    event.preventDefault();
                    input.blur();
                }
            });
            input.addEventListener("input", (event) => {
                const cleanVal = event.target.value.replace(/[\r\n]+/g, " ");
                if (cleanVal !== event.target.value) {
                    event.target.value = cleanVal;
                }
                this.annotations[index].label = cleanVal;
                input.title = cleanVal;
                syncTextareaHeight();
                this.renderAnnotations();
                this.markUnsaved();
            });
            if (typeof requestAnimationFrame === "function") {
                requestAnimationFrame(syncTextareaHeight);
            } else {
                syncTextareaHeight();
            }

            li.addEventListener("click", (event) => {
                if (event.target.closest("textarea,input,button")) return;
                this.selectAnnotation(index);
            });

            li.appendChild(header);
            li.appendChild(input);
            li.appendChild(actionsRow);

            if (!isFreehand) {
                const compositeRow = document.createElement("div");
                compositeRow.className = "flex items-center gap-2";

                const isAddingHere = this.addingPartForAnnotationIndex === index;
                const addPartBtn = document.createElement("button");
                addPartBtn.type = "button";
                addPartBtn.className = `flex-1 inline-flex items-center justify-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg border transition ${
                    isAddingHere
                        ? "border-primary bg-primary text-white"
                        : "border-dashed border-primary text-primary bg-surface-1 hover:bg-primary-lighter"
                }`;
                addPartBtn.innerHTML = `<span class="material-symbols-outlined text-[15px]">${isAddingHere ? "close" : "add"}</span>${
                    isAddingHere
                        ? wt("ce.composite_cancel_short", "Отмена")
                        : (polygonCountInList >= 2
                            ? wt("ce.composite_part_btn", "Часть")
                            : wt("ce.composite_add_part_full", "Добавить часть"))
                }`;
                addPartBtn.title = wt("ce.composite_add_part_title", "Дорисовать ещё один контур к этой же цели");
                addPartBtn.addEventListener("click", (event) => {
                    event.stopPropagation();
                    this.startAddPolygonPart(index);
                });
                compositeRow.appendChild(addPartBtn);

                if (polygonCountInList >= 2) {
                    const isMergeSource = this.mergingSourceAnnotationIndex === index;
                    const isMergeTarget = this.mergingSourceAnnotationIndex !== null && this.mergingSourceAnnotationIndex !== index;
                    const mergeBtn = document.createElement("button");
                    mergeBtn.type = "button";
                    mergeBtn.className = `flex-1 inline-flex items-center justify-center gap-1 text-xs font-semibold px-2 py-1 rounded-lg border transition ${
                        isMergeTarget
                            ? "border-primary bg-primary text-white"
                            : isMergeSource
                                ? "border-warning text-warning-darker bg-warning-lighter"
                                : "border-subtle text-text-secondary bg-surface-1 hover:border-strong hover:text-text-main"
                    }`;
                    if (isMergeTarget) {
                        mergeBtn.innerHTML = `<span class="material-symbols-outlined text-[15px]">merge</span>${
                            wt("ce.composite_merge_with_n", "Слить с №{n}").replace("{n}", String(this.mergingSourceAnnotationIndex + 1))
                        }`;
                        mergeBtn.addEventListener("click", (event) => {
                            event.stopPropagation();
                            this.completeMergeAnnotation(this.mergingSourceAnnotationIndex, index);
                        });
                    } else {
                        mergeBtn.innerHTML = `<span class="material-symbols-outlined text-[15px]">merge</span>${
                            isMergeSource ? wt("ce.composite_cancel_short", "Отмена") : wt("ce.composite_merge", "Объединить")
                        }`;
                        mergeBtn.title = wt("ce.composite_merge_title", "Объединить с другим контуром в одну цель");
                        mergeBtn.addEventListener("click", (event) => {
                            event.stopPropagation();
                            this.startMergeAnnotation(index);
                        });
                    }
                    compositeRow.appendChild(mergeBtn);
                }

                li.appendChild(compositeRow);

                if (polyParts.length > 1) {
                    const activePartIdx = Number.isInteger(ann.activePartIndex) && ann.activePartIndex >= 0 && ann.activePartIndex < polyParts.length
                        ? ann.activePartIndex
                        : 0;
                    const partsWrap = document.createElement("div");
                    partsWrap.className = "flex flex-wrap gap-1.5";
                    polyParts.forEach((partPts, partIdx) => {
                        const isPartActive = isSelected && partIdx === activePartIdx;
                        const chip = document.createElement("div");
                        chip.className = `inline-flex items-center rounded-md border text-[11px] font-medium transition ${
                            isPartActive
                                ? "border-primary bg-surface-1 text-primary font-semibold shadow-sm"
                                : "border-subtle bg-surface-2 text-text-secondary hover:border-strong"
                        }`;
                        const selectPartBtn = document.createElement("button");
                        selectPartBtn.type = "button";
                        selectPartBtn.className = "px-2 py-0.5 text-left";
                        selectPartBtn.textContent = `${wt("ce.composite_part_n", "Часть")} ${index + 1}.${partIdx + 1} (${partPts.length})`;
                        selectPartBtn.addEventListener("click", (event) => {
                            event.stopPropagation();
                            this.selectPolygonPart(index, partIdx);
                        });
                        const rmBtn = document.createElement("button");
                        rmBtn.type = "button";
                        rmBtn.className = "px-1.5 py-0.5 border-l border-subtle text-text-muted hover:text-error hover:bg-error-lighter rounded-r-md font-bold leading-none transition-colors";
                        rmBtn.textContent = "×";
                        rmBtn.title = wt("ce.composite_remove_part", "Удалить эту часть контура");
                        rmBtn.addEventListener("click", (event) => {
                            event.stopPropagation();
                            this.removePolygonPart(index, partIdx);
                        });
                        chip.appendChild(selectPartBtn);
                        chip.appendChild(rmBtn);
                        partsWrap.appendChild(chip);
                    });
                    li.appendChild(partsWrap);
                }
            }

            this.annotationList.appendChild(li);
        });
    }

    focusAnnotationLabelInput(index) {
        const runFocus = () => {
            const selector = `#annotation-list [data-annotation-index="${index}"] .annotation-label-input`;
            const input = document.querySelector(selector);
            if (!input) return;
            input.focus({ preventScroll: true });
            const length = input.value.length;
            if (typeof input.setSelectionRange === "function") {
                input.setSelectionRange(length, length);
            }
        };
        if (typeof requestAnimationFrame === "function") {
            requestAnimationFrame(runFocus);
        } else {
            runFocus();
        }
    }

    highlightAnnotation(index) {
        const annotation = this.annotations[index];
        if (!annotation) return;
        if (this.annotationHighlights.has(annotation)) {
            return;
        }

        // Single spotlight focus: clear any previous highlight before highlighting the requested contour
        this.resetHighlightState({ silent: true });

        this.annotationHighlights.set(annotation, true);
        this.renderAnnotations();
        this.renderAnnotationList();
        this.scrollAnnotationIntoView(index);

        if (this.highlightTimers.has(annotation)) {
            clearTimeout(this.highlightTimers.get(annotation));
        }

        const timer = setTimeout(() => {
            this.clearHighlightForAnnotation(annotation);
        }, 2500);

        this.highlightTimers.set(annotation, timer);
    }

    clearHighlightForAnnotation(annotation, options = {}) {
        if (!annotation) return;
        const { silent = false } = options;
        let updated = false;

        if (this.annotationHighlights.has(annotation)) {
            this.annotationHighlights.delete(annotation);
            updated = true;
        }
        if (this.highlightTimers.has(annotation)) {
            clearTimeout(this.highlightTimers.get(annotation));
            this.highlightTimers.delete(annotation);
            updated = true;
        }

        if (updated && !silent) {
            this.renderAnnotations();
            this.renderAnnotationList();
        }
    }

    resetHighlightState(options = {}) {
        const { silent = false } = options;
        if (this.highlightTimers) {
            this.highlightTimers.forEach((timer) => clearTimeout(timer));
        }
        this.annotationHighlights.clear();
        this.highlightTimers.clear();

        if (!silent) {
            this.renderAnnotations();
            this.renderAnnotationList();
        }
    }

    scrollAnnotationIntoView(index) {
        if (!this.annotationList) return;
        const item = this.annotationList.children[index];
        if (!item) return;
        item.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }

    updateAnnotationCount() {
        if (!this.annotationBadge) return;
        const count = this.annotations.length;
        this.annotationBadge.removeAttribute("data-i18n");
        this.annotationBadge.textContent = this.formatContourCount(count);
    }

    getContourWord(count) {
        const n = Math.abs(Number(count) || 0);
        const mod10 = n % 10;
        const mod100 = n % 100;
        if (mod10 === 1 && mod100 !== 11) return wt("ce.k070", "контур");
        if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return wt("ce.k071", "контура");
        return wt("ce.k072", "контуров");
    }

    getContourWordGenitive(count) {
        const n = Math.abs(Number(count) || 0);
        const mod10 = n % 10;
        const mod100 = n % 100;
        if (mod10 === 1 && mod100 !== 11) return wt("ce.contour_gen_one", "контура");
        return wt("ce.contour_gen_many", "контуров");
    }

    formatContourCount(count) {
        return `${count} ${this.getContourWord(count)}`;
    }

    formatContourCountGenitive(count) {
        return `${count} ${this.getContourWordGenitive(count)}`;
    }

    updateRequiredCorrectUi(meta = {}) {
        if (!this.requiredCorrectInput) return;

        const annotationsCount = Number.isFinite(meta.annotationsCount) ? meta.annotationsCount : this.annotations.length;
        const hasContours = annotationsCount > 0;
        const currentValue = parseInt(this.requiredCorrectInput.value, 10);
        const value = Number.isFinite(meta.value) ? meta.value : (Number.isFinite(currentValue) ? currentValue : 0);
        const contourCountGenText = this.formatContourCountGenitive(annotationsCount);

        this.requiredCorrectInput.disabled = !hasContours;
        if (this.requiredCorrectContext) {
            this.requiredCorrectContext.removeAttribute("data-i18n");
            this.requiredCorrectContext.textContent = `${wt('ce.k074', 'из ')}${contourCountGenText}`;
        }
        if (this.requiredCorrectHint) {
            this.requiredCorrectHint.removeAttribute("data-i18n");
            if (!hasContours) {
                this.requiredCorrectHint.textContent = wt("ce.k075", "Сначала добавьте хотя бы один контур.");
            } else if (meta.autoLowered) {
                this.requiredCorrectHint.textContent =
                    `${wt('ce.k076', 'Порог автоматически снижен до ')}${value}${wt('ce.k076b', ' из ')}${contourCountGenText}${wt('ce.k076c', ', потому что контуров стало меньше.')}`;
            } else {
                this.requiredCorrectHint.textContent = `${wt('ce.k077', 'Нужно отметить ')}${value}${wt('ce.k076b', ' из ')}${contourCountGenText}.`;
            }
        }
    }

    syncRequiredCorrectThreshold(options = {}) {
        if (!this.requiredCorrectInput) return null;
        const annotationsCount = this.annotations.length;
        if (!this.requiredCorrectManuallySet) {
            if (annotationsCount > 0) {
                this.requiredCorrectInput.value = String(annotationsCount);
            } else {
                this.requiredCorrectInput.value = "1";
            }
        }
        return this.enforceRequiredCorrectBounds({ clampToMax: true, ...options });
    }

    enforceRequiredCorrectBounds(options = {}) {
        const { clampToMax = false, markIfAdjusted = false } = options;
        if (!this.requiredCorrectInput) return null;
        const annotationsCount = this.annotations.length;
        const previousValue = parseInt(this.requiredCorrectInput.value, 10);

        if (this.helpers?.clampRequiredCorrectValue) {
            const result = this.helpers.clampRequiredCorrectValue(
                this.requiredCorrectInput.value,
                annotationsCount,
                { clampToMax }
            );
            this.requiredCorrectInput.min = String(result.min);
            this.requiredCorrectInput.max = String(result.max);
            this.requiredCorrectInput.value = String(result.value);
            const meta = {
                annotationsCount,
                value: result.value,
                min: result.min,
                max: result.max,
                adjusted: result.adjusted,
                autoLowered:
                    clampToMax && annotationsCount > 0 && Number.isFinite(previousValue) && previousValue > result.value
            };
            this.updateRequiredCorrectUi(meta);
            if (markIfAdjusted && result.adjusted) {
                this.markUnsaved();
            }
            return meta;
        }

        const minAllowed = annotationsCount === 0 ? 0 : 1;
        const maxAllowed = annotationsCount;
        this.requiredCorrectInput.min = String(minAllowed);
        this.requiredCorrectInput.max = String(Math.max(annotationsCount, minAllowed || 1));

        let value = parseInt(this.requiredCorrectInput.value, 10);
        if (!Number.isFinite(value)) {
            value = minAllowed;
        }

        let adjusted = false;
        if (value < minAllowed) {
            value = minAllowed;
            adjusted = true;
        }

        if (clampToMax) {
            if (annotationsCount === 0) {
                value = 0;
                adjusted = true;
            } else if (value > annotationsCount) {
                value = annotationsCount;
                adjusted = true;
            }
        }

        this.requiredCorrectInput.value = String(value);
        const meta = {
            annotationsCount,
            value,
            min: minAllowed,
            max: Math.max(annotationsCount, minAllowed || 1),
            adjusted,
            autoLowered: clampToMax && annotationsCount > 0 && Number.isFinite(previousValue) && previousValue > value
        };
        this.updateRequiredCorrectUi(meta);
        if (markIfAdjusted && adjusted) {
            this.markUnsaved();
        }
        return meta;
    }

    updateDrawingControlsState() {
        const polygonActive = this.currentTool === "polygon";
        const hasPoints = polygonActive && this.currentPolygonPoints.length > 0;
        if (this.finishBtn) {
            const canFinishPolygon = polygonActive && this.currentPolygonPoints.length >= 3;
            this.finishBtn.disabled = !canFinishPolygon;
            this.finishBtn.classList.toggle("bg-primary", canFinishPolygon);
            this.finishBtn.classList.toggle("text-primary-contrast", canFinishPolygon);
            this.finishBtn.classList.toggle("hover:bg-primary-dark", canFinishPolygon);
            this.finishBtn.classList.toggle("shadow-md", canFinishPolygon);
            this.finishBtn.classList.toggle("bg-primary-lighter", !canFinishPolygon);
            this.finishBtn.classList.toggle("text-primary", !canFinishPolygon);
            this.finishBtn.classList.toggle("hover:bg-primary", !canFinishPolygon);
        }
        if (this.deleteLastPointBtn) {
            const hasVertexSelection = Boolean(this.selectedVertex);
            this.deleteLastPointBtn.disabled = !hasPoints && !hasVertexSelection;
        }
        if (this.cancelPolygonBtn) {
            this.cancelPolygonBtn.disabled = !hasPoints;
        }
    }

    updateStatusBadge(message = "", options = {}) {
        if (!this.statusBadge) return;
        const statusTextEl = this.statusBadgeText || this.statusBadge;
        if (this.statusBadgeTimer) {
            clearTimeout(this.statusBadgeTimer);
            this.statusBadgeTimer = null;
        }

        this.statusBadge.classList.remove(
            "bg-surface-2",
            "bg-primary-lighter",
            "bg-success-lighter",
            "bg-warning-lighter",
            "bg-error-lighter",
            "text-text-secondary",
            "text-primary-darker",
            "text-success-text",
            "text-warning-text",
            "text-error-text",
            "border-transparent",
            "border-primary-light",
            "border-success-light",
            "border-warning-light",
            "border-error-light"
        );

        if (!message) {
            statusTextEl.textContent = wt("ce.k041", "Режим ожидания");
            if (this.statusBadgeIcon) {
                this.statusBadgeIcon.textContent = "info";
            }
            this.statusBadge.classList.add("bg-surface-2", "text-text-secondary", "border-border-subtle");
            return;
        }

        const { tone = "neutral" } = options;
        const toneClasses = {
            neutral: ["bg-surface-2", "text-text-secondary", "border-border-subtle"],
            info: ["bg-primary-lighter", "text-primary-darker", "border-primary-light"],
            success: ["bg-success-lighter", "text-success-text", "border-success-light"],
            warning: ["bg-warning-lighter", "text-warning-text", "border-warning-light"],
            error: ["bg-error-lighter", "text-error-text", "border-error-light"]
        };

        const iconByTone = {
            neutral: "info",
            info: "tips_and_updates",
            success: "check_circle",
            warning: "warning",
            error: "error"
        };

        statusTextEl.textContent = message;
        if (this.statusBadgeIcon) {
            this.statusBadgeIcon.textContent = iconByTone[tone] || iconByTone.neutral;
        }
        this.statusBadge.classList.add(...(toneClasses[tone] || toneClasses.neutral));
    }

    clampZoom(value) {
        return Math.min(this.maxZoom, Math.max(this.minZoom, value));
    }

    resetViewport() {
        this.zoomLevel = 1;
        if (typeof this.initialPanX === "number" && typeof this.initialPanY === "number") {
            this.panX = this.initialPanX;
            this.panY = this.initialPanY;
        } else {
            this.panX = 0;
            this.panY = 0;
        }
        this.updateStageTransform();
        this.updateZoomDisplay();
        this.renderAnnotations();
        this.logScaleEvent("resetViewport");
    }

    updateStageTransform() {
        const scaleValue = `scale(${this.zoomLevel})`;
        if (this.canvasStage) {
            this.canvasStage.style.transformOrigin = "0 0";
            this.canvasStage.style.transform = `translate(${this.panX}px, ${this.panY}px) ${scaleValue}`;
        }
        const resetTransform = (el) => {
            if (!el) return;
            el.style.transformOrigin = "";
            el.style.transform = "";
        };
        resetTransform(this.img);
        resetTransform(this.imagePlaceholder);
        resetTransform(this.overlayWrapper);
        this.logScaleEvent("updateStageTransform", { scaleValue, appliedTo: "stage" });
    }

    updateZoomDisplay() {
        if (this.zoomDisplay) {
            this.zoomDisplay.textContent = `${Math.round(this.zoomLevel * 100)}%`;
        }
    }

    adjustZoom(direction) {
        const delta = direction > 0 ? this.zoomStep : -this.zoomStep;
        const containerRect = this.canvasContainer?.getBoundingClientRect();
        let focal = null;
        if (containerRect) {
            focal = {
                x: containerRect.width / 2,
                y: containerRect.height / 2
            };
        }
        this.logScaleEvent("adjustZoom", {
            direction,
            delta,
            targetZoom: this.zoomLevel + delta,
            focal
        });
        this.applyZoom(this.zoomLevel + delta, focal);
    }

    handleCanvasWheel(event) {
        if (!this.canvasContainer) return;
        event.preventDefault();
        const delta = event.deltaY > 0 ? -this.zoomStep : this.zoomStep;
        const containerRect = this.canvasContainer.getBoundingClientRect();
        const focal = {
            x: event.clientX - containerRect.left,
            y: event.clientY - containerRect.top
        };
        this.logScaleEvent("wheelZoom", {
            deltaY: event.deltaY,
            delta,
            targetZoom: this.zoomLevel + delta,
            focal
        });
        this.applyZoom(this.zoomLevel + delta, focal);
    }

    applyZoom(targetZoom, focalPoint = null) {
        if (!this.canvasContainer) return;
        const newZoom = this.clampZoom(targetZoom);
        if (Math.abs(newZoom - this.zoomLevel) < 0.001) return;

        const containerRect = this.canvasContainer.getBoundingClientRect();
        const focal = focalPoint || {
            x: containerRect.width / 2,
            y: containerRect.height / 2
        };

        const worldX = (focal.x - this.panX) / this.zoomLevel;
        const worldY = (focal.y - this.panY) / this.zoomLevel;

        this.logScaleEvent("applyZoom:before", {
            targetZoom,
            clampedZoom: newZoom,
            focal,
            worldX,
            worldY
        });

        this.zoomLevel = newZoom;
        this.panX = focal.x - worldX * this.zoomLevel;
        this.panY = focal.y - worldY * this.zoomLevel;

        this.updateStageTransform();
        this.updateZoomDisplay();
        this.recalculateImageMetrics();
        this.renderAnnotations();

        this.logScaleEvent("applyZoom:after", {
            focal,
            worldX,
            worldY
        });
    }

    resetImageMetrics() {
        this.baseImageWidth = 0;
        this.baseImageHeight = 0;
        this.displayImageWidth = 0;
        this.displayImageHeight = 0;
        this.hasCenteredImage = false;
        this._contrastMap = null;
    }

    applyEmptyCanvasStageSize() {
        if (!this.canvasContainer || !this.canvasStage) return;

        const containerRect = this.canvasContainer.getBoundingClientRect();
        const width = Math.min(720, Math.max(240, Math.floor(containerRect.width - 32)));
        const height = Math.min(420, Math.max(220, Math.floor(containerRect.height - 32)));

        this.baseImageWidth = width;
        this.baseImageHeight = height;
        this.displayImageWidth = width;
        this.displayImageHeight = height;

        this.canvasStage.style.width = `${width}px`;
        this.canvasStage.style.height = `${height}px`;

        if (this.overlay) {
            this.overlay.setAttribute("viewBox", `0 0 ${width} ${height}`);
            this.overlay.setAttribute("width", width);
            this.overlay.setAttribute("height", height);
        }

        if (this.overlayWrapper) {
            this.overlayWrapper.style.width = `${width}px`;
            this.overlayWrapper.style.height = `${height}px`;
        }

        this.centerImageInContainer();
        this.hasCenteredImage = true;
    }

    recalculateImageMetrics(forceBase = false) {
        this.captureBaseImageMetrics({ forceBase });
    }

    captureBaseImageMetrics(options = {}) {
        const { forceBase = false } = options;
        if (!this.img || this.img.classList.contains("hidden")) return;
        const width = this.img.offsetWidth || this.img.clientWidth || this.img.naturalWidth;
        const height = this.img.offsetHeight || this.img.clientHeight || this.img.naturalHeight;
        if (!width || !height) return;

        this.displayImageWidth = width;
        this.displayImageHeight = height;

        const shouldUpdateBase =
            forceBase || !this.baseImageWidth || !this.baseImageHeight;

        if (shouldUpdateBase) {
            this.baseImageWidth = width;
            this.baseImageHeight = height;

            if (this.canvasStage) {
                this.canvasStage.style.width = `${width}px`;
                this.canvasStage.style.height = `${height}px`;
            }

            if (this.overlay) {
                this.overlay.setAttribute("viewBox", `0 0 ${width} ${height}`);
                this.overlay.setAttribute("width", width);
                this.overlay.setAttribute("height", height);
            }

            if (this.overlayWrapper) {
                this.overlayWrapper.style.width = `${width}px`;
                this.overlayWrapper.style.height = `${height}px`;
            }
        }

        if (!this.hasCenteredImage && shouldUpdateBase) {
            this.centerImageInContainer();
            this.hasCenteredImage = true;
        }
    }

    centerImageInContainer() {
        if (!this.canvasContainer) return;
        const containerRect = this.canvasContainer.getBoundingClientRect();
        const width = this.baseImageWidth || this.img?.offsetWidth || 0;
        const height = this.baseImageHeight || this.img?.offsetHeight || 0;
        if (!width || !height || !containerRect.width || !containerRect.height) return;

        this.initialPanX = (containerRect.width - width) / 2;
        this.initialPanY = (containerRect.height - height) / 2;
        this.panX = this.initialPanX;
        this.panY = this.initialPanY;
        this.updateStageTransform();
    }

    clientToNatural(clientX, clientY) {
        if (!this.canvasContainer || !this.img) return null;
        const containerRect = this.canvasContainer.getBoundingClientRect();
        const screenX = clientX - containerRect.left;
        const screenY = clientY - containerRect.top;

        const baseWidth = this.baseImageWidth || this.img.offsetWidth || 1;
        const baseHeight = this.baseImageHeight || this.img.offsetHeight || 1;

        const localX = (screenX - this.panX) / this.zoomLevel;
        const localY = (screenY - this.panY) / this.zoomLevel;

        if (localX < 0 || localY < 0 || localX > baseWidth || localY > baseHeight) {
            return null;
        }

        const naturalWidth = this.img.naturalWidth || baseWidth;
        const naturalHeight = this.img.naturalHeight || baseHeight;

        const naturalX = (localX / baseWidth) * naturalWidth;
        const naturalY = (localY / baseHeight) * naturalHeight;
        return [naturalX, naturalY];
    }

    naturalToDisplay([x, y]) {
        const baseWidth = this.baseImageWidth || this.img?.offsetWidth || 1;
        const baseHeight = this.baseImageHeight || this.img?.offsetHeight || 1;
        const naturalWidth = this.img?.naturalWidth || baseWidth;
        const naturalHeight = this.img?.naturalHeight || baseHeight;
        const displayX = (x / naturalWidth) * baseWidth;
        const displayY = (y / naturalHeight) * baseHeight;
        return [displayX, displayY];
    }

    getCentroid(points) {
        if (!points.length) return null;
        const sum = points.reduce(
            (acc, [x, y]) => {
                acc.x += x;
                acc.y += y;
                return acc;
            },
            { x: 0, y: 0 }
        );
        return [sum.x / points.length, sum.y / points.length];
    }

    getDisplayBounds(points) {
        if (!Array.isArray(points) || !points.length) return null;
        const displayPoints = points
            .map((point) => this.naturalToDisplay(point))
            .filter((coord) => Array.isArray(coord));
        if (!displayPoints.length) return null;
        let minX = Number.POSITIVE_INFINITY;
        let maxX = Number.NEGATIVE_INFINITY;
        let minY = Number.POSITIVE_INFINITY;
        let maxY = Number.NEGATIVE_INFINITY;
        displayPoints.forEach(([dx, dy]) => {
            if (dx < minX) minX = dx;
            if (dx > maxX) maxX = dx;
            if (dy < minY) minY = dy;
            if (dy > maxY) maxY = dy;
        });
        return {
            width: Math.max(0, maxX - minX),
            height: Math.max(0, maxY - minY),
            centerX: (minX + maxX) / 2,
            centerY: (minY + maxY) / 2
        };
    }

    truncateLabelText(text, maxLength = 22) {
        const source = (text ?? "").toString().trim();
        if (!source) return "";
        if (source.length <= maxLength) {
            return source;
        }
        return `${source.slice(0, Math.max(3, maxLength - 1)).trimEnd()}…`;
    }

    hasMainImage() {
        const imageRef = this.task?.task_data?.content?.image;
        if (!imageRef) return false;
        const resolved = this.resolveEditorImagePreviewSrc(imageRef);
        return Boolean(String(resolved || "").trim());
    }

    getCurrentMainImageSize() {
        const w = Number(this.img?.naturalWidth || 0);
        const h = Number(this.img?.naturalHeight || 0);
        if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
            return { width: w, height: h };
        }
        return null;
    }

    async readImageFileDimensions(file) {
        if (!file) return null;
        if (typeof createImageBitmap === "function") {
            try {
                const bitmap = await createImageBitmap(file);
                const width = Number(bitmap?.width || 0);
                const height = Number(bitmap?.height || 0);
                if (typeof bitmap?.close === "function") {
                    bitmap.close();
                }
                if (width > 0 && height > 0) {
                    return { width, height };
                }
            } catch (_) {
                // Fallback to Image + objectURL below
            }
        }
        if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function" || typeof Image === "undefined") {
            return null;
        }
        let objectUrl = "";
        try {
            objectUrl = URL.createObjectURL(file);
            return await new Promise((resolve) => {
                const probe = new Image();
                let settled = false;
                const finish = (dims) => {
                    if (settled) return;
                    settled = true;
                    resolve(dims);
                };
                const timer = setTimeout(() => finish(null), 2000);
                probe.onload = () => {
                    clearTimeout(timer);
                    const width = Number(probe.naturalWidth || 0);
                    const height = Number(probe.naturalHeight || 0);
                    finish(width > 0 && height > 0 ? { width, height } : null);
                };
                probe.onerror = () => {
                    clearTimeout(timer);
                    finish(null);
                };
                probe.src = objectUrl;
            });
        } catch (_) {
            return null;
        } finally {
            if (objectUrl && typeof URL.revokeObjectURL === "function") {
                try {
                    URL.revokeObjectURL(objectUrl);
                } catch (_) {}
            }
        }
    }

    ensureUndoSnapshotBeforeMutation() {
        if (!this.undoManager || typeof this.saveStateToHistory !== "function") {
            return;
        }
        const currentState = this.captureState();
        const hasHistory = typeof this.undoManager.getHistorySize === "function"
            ? this.undoManager.getHistorySize() > 0
            : Array.isArray(this.undoManager.history) && this.undoManager.history.length > 0;
        if (!hasHistory) {
            this.undoManager.pushState(currentState);
            this.updateUndoRedoButtons?.();
            return;
        }
        const lastState = this.undoManager.history?.[this.undoManager.currentIndex];
        if (!lastState || JSON.stringify(lastState) !== JSON.stringify(currentState)) {
            this.undoManager.pushState(currentState);
            this.updateUndoRedoButtons?.();
        }
    }

    async confirmMainImageReplace({ source = "button", annotationsCount = 0, hasDraftContour = false, dimInfo = null } = {}) {
        const info = dimInfo || {
            kind: "unknown",
            sameSize: false,
            sameAspect: false,
            defaultPreserveAnnotations: false,
            oldSize: null,
            newSize: null
        };
        const title = source === "paste"
            ? wt("ce.replace_img_paste_title", "Заменить изображение из буфера обмена?")
            : wt("ce.replace_img_title", "Заменить текущее изображение?");
        let description = source === "paste"
            ? wt("ce.replace_img_paste_desc", "На рабочей области уже загружено изображение. Вставка из буфера (Ctrl+V) заменит его.")
            : wt("ce.replace_img_desc", "Текущее изображение на рабочей области будет заменено новым файлом.");
        if (hasDraftContour && annotationsCount === 0) {
            description += ` ${wt("ce.replace_img_draft_contour_note", "Незавершённый контур будет сброшен.")}`;
        }

        const formatSize = (s) => (s && s.width > 0 && s.height > 0 ? `${Math.round(s.width)}×${Math.round(s.height)}` : "");
        const oldText = formatSize(info.oldSize);
        const newText = formatSize(info.newSize);
        let dimsText = "";
        if (oldText && newText) {
            dimsText = info.sameSize
                ? wt("ce.replace_img_dims_same", "Размер совпадает: {size}").replace("{size}", newText)
                : wt("ce.replace_img_dims_diff", "Размер: {old} → {new}").replace("{old}", oldText).replace("{new}", newText);
        }

        const resolveNoteState = (preserveChecked) => {
            if (!preserveChecked) {
                return {
                    text: wt("ce.replace_img_clear_note", "Созданные аннотации ({n}) будут удалены. Замену можно отменить через Ctrl+Z.")
                        .replace("{n}", String(annotationsCount)),
                    isWarning: false,
                    showModes: false
                };
            }
            if (info.kind === "exact") {
                return {
                    text: wt("ce.replace_img_exact_note", "Размеры совпадают — аннотации перенесутся на новое изображение без изменений."),
                    isWarning: false,
                    showModes: false
                };
            }
            if (info.kind === "proportional") {
                return {
                    text: wt("ce.replace_img_proportional_note", "Разрешение изменилось ({old} → {new}), но пропорции совпадают — аннотации будут пропорционально масштабированы.")
                        .replace("{old}", oldText)
                        .replace("{new}", newText),
                    isWarning: false,
                    showModes: false
                };
            }
            if (info.kind === "aspect_mismatch") {
                return {
                    text: wt("ce.replace_img_mismatch_note", "Соотношение сторон изменилось ({old} → {new}). Выберите способ переноса и проверьте точность контуров после замены:")
                        .replace("{old}", oldText)
                        .replace("{new}", newText),
                    isWarning: true,
                    showModes: true
                };
            }
            return {
                text: wt("ce.replace_img_unknown_note", "Исходный размер изображения недоступен — координаты аннотаций останутся без масштабирования, проверьте их положение."),
                isWarning: true,
                showModes: false
            };
        };

        return new Promise((resolve) => {
            this._imageReplaceDialogOpen = true;
            const prevActive = document.activeElement instanceof HTMLElement ? document.activeElement : null;

            const overlay = document.createElement("div");
            overlay.id = "click-image-replace-modal";
            overlay.className = "click-image-replace-overlay";
            overlay.setAttribute("role", "dialog");
            overlay.setAttribute("aria-modal", "true");
            overlay.setAttribute("aria-labelledby", "click-image-replace-title");

            const defaultPreserve = annotationsCount > 0 ? Boolean(info.defaultPreserveAnnotations) : false;
            const initialNote = annotationsCount > 0 ? resolveNoteState(defaultPreserve) : null;

            const checkboxLabel = wt("ce.replace_img_preserve_checkbox", "Сохранить созданные аннотации ({n})")
                .replace("{n}", String(annotationsCount));
            const stretchTitle = wt("ce.replace_img_mode_stretch_title", "Подогнать по размеру (растянуть по X и Y)");
            const stretchDesc = wt("ce.replace_img_mode_stretch_desc", "Контуры заполнят новую область пропорционально ширине и высоте");
            const containTitle = wt("ce.replace_img_mode_contain_title", "Сохранить пропорции контуров (вписать по центру)");
            const containDesc = wt("ce.replace_img_mode_contain_desc", "Форма контуров не исказится, при необходимости их можно подправить вручную");
            const cancelLabel = wt("ce.k033", "Отмена");
            const confirmLabel = wt("ce.replace_img_confirm_btn", "Заменить");

            overlay.innerHTML = `
                <div class="click-image-replace-card" data-role="image-replace-card">
                    <div class="click-image-replace-head">
                        <span class="click-image-replace-icon" aria-hidden="true">
                            <span class="material-symbols-outlined">swap_horiz</span>
                        </span>
                        <div class="min-w-0 flex-1">
                            <h3 id="click-image-replace-title" class="click-image-replace-title">${this.escapeHtml(title)}</h3>
                            <p class="click-image-replace-desc">${this.escapeHtml(description)}</p>
                        </div>
                    </div>
                    ${dimsText ? `
                        <div class="click-image-replace-dims" data-role="image-replace-dims">
                            <span class="material-symbols-outlined" aria-hidden="true">aspect_ratio</span>
                            <span>${this.escapeHtml(dimsText)}</span>
                        </div>
                    ` : ""}
                    ${annotationsCount > 0 ? `
                        <div class="click-image-replace-option-box">
                            <label class="click-image-replace-checkbox-row">
                                <input type="checkbox" id="click-replace-preserve-annotations" ${defaultPreserve ? "checked" : ""} />
                                <span class="click-image-replace-checkbox-label">${this.escapeHtml(checkboxLabel)}</span>
                            </label>
                            <p id="click-replace-annotations-note" class="click-image-replace-note ${initialNote?.isWarning ? "click-image-replace-note--warning" : ""}">
                                ${this.escapeHtml(initialNote?.text || "")}
                            </p>
                            <div id="click-replace-resize-modes" class="click-image-replace-modes ${initialNote?.showModes ? "" : "hidden"}">
                                <label class="click-image-replace-mode-item">
                                    <input type="radio" name="click-replace-resize-mode" value="stretch" checked />
                                    <span class="min-w-0 flex-1">
                                        <span class="click-image-replace-mode-title">${this.escapeHtml(stretchTitle)}</span>
                                        <span class="click-image-replace-mode-desc">${this.escapeHtml(stretchDesc)}</span>
                                    </span>
                                </label>
                                <label class="click-image-replace-mode-item">
                                    <input type="radio" name="click-replace-resize-mode" value="contain" />
                                    <span class="min-w-0 flex-1">
                                        <span class="click-image-replace-mode-title">${this.escapeHtml(containTitle)}</span>
                                        <span class="click-image-replace-mode-desc">${this.escapeHtml(containDesc)}</span>
                                    </span>
                                </label>
                            </div>
                        </div>
                    ` : ""}
                    <div class="click-image-replace-actions">
                        <button type="button" data-role="cancel" class="click-image-replace-btn-cancel">${this.escapeHtml(cancelLabel)}</button>
                        <button type="button" data-role="confirm" class="click-image-replace-btn-confirm">${this.escapeHtml(confirmLabel)}</button>
                    </div>
                </div>
            `;

            document.body.appendChild(overlay);

            const checkboxEl = overlay.querySelector("#click-replace-preserve-annotations");
            const noteEl = overlay.querySelector("#click-replace-annotations-note");
            const modesEl = overlay.querySelector("#click-replace-resize-modes");
            const cancelBtn = overlay.querySelector('[data-role="cancel"]');
            const confirmBtn = overlay.querySelector('[data-role="confirm"]');

            if (checkboxEl && noteEl && modesEl) {
                checkboxEl.addEventListener("change", () => {
                    const nextState = resolveNoteState(Boolean(checkboxEl.checked));
                    noteEl.textContent = nextState.text;
                    noteEl.classList.toggle("click-image-replace-note--warning", Boolean(nextState.isWarning));
                    modesEl.classList.toggle("hidden", !nextState.showModes);
                });
            }

            let settled = false;
            const finish = (confirmed) => {
                if (settled) return;
                settled = true;
                this._imageReplaceDialogOpen = false;
                document.removeEventListener("keydown", onKeyDown, true);
                const preserveAnnotations = checkboxEl ? Boolean(checkboxEl.checked) : false;
                const checkedModeEl = overlay.querySelector('input[name="click-replace-resize-mode"]:checked');
                const resizeMode = checkedModeEl?.value === "contain" ? "contain" : "stretch";
                overlay.remove();
                if (prevActive && typeof prevActive.focus === "function") {
                    try {
                        prevActive.focus({ preventScroll: true });
                    } catch (_) {}
                }
                resolve({ confirmed: Boolean(confirmed), preserveAnnotations, resizeMode });
            };

            const onKeyDown = (ev) => {
                if (ev.key === "Escape") {
                    ev.preventDefault();
                    ev.stopPropagation();
                    finish(false);
                }
            };

            document.addEventListener("keydown", onKeyDown, true);
            cancelBtn?.addEventListener("click", () => finish(false));
            confirmBtn?.addEventListener("click", () => finish(true));
            overlay.addEventListener("click", (ev) => {
                if (ev.target === overlay) finish(false);
            });
            confirmBtn?.focus({ preventScroll: true });
        });
    }

    async handleMainImageUpload(event, options = {}) {
        const file = event?.target?.files?.[0];
        if (!file || !this.task) return;
        if (this._imageReplaceDialogOpen) {
            if (event?.target) event.target.value = "";
            return;
        }

        const source = options?.source || (event?.source === "paste" ? "paste" : "button");
        const hasExistingImage = this.hasMainImage();
        const annotationsCount = Array.isArray(this.annotations) ? this.annotations.length : 0;
        const hasDraftContour =
            (Array.isArray(this.currentPolygonPoints) && this.currentPolygonPoints.length > 0) ||
            (Array.isArray(this.freehandPoints) && this.freehandPoints.length > 0);

        let oldSize = null;
        let newSize = null;
        let dimInfo = null;
        let decision = {
            confirmed: true,
            preserveAnnotations: annotationsCount > 0,
            resizeMode: "stretch"
        };

        try {
            if (hasExistingImage) {
                oldSize = this.getCurrentMainImageSize();
                newSize = await this.readImageFileDimensions(file);
                const helpers = (typeof window !== "undefined" && window.ClickEditorHelpers) || {};
                dimInfo = typeof helpers.classifyImageDimensionChange === "function"
                    ? helpers.classifyImageDimensionChange(oldSize, newSize)
                    : { kind: "unknown", sameSize: false, sameAspect: false, defaultPreserveAnnotations: false, oldSize, newSize };

                const needsConfirm = source === "paste" || annotationsCount > 0 || hasDraftContour;
                if (needsConfirm) {
                    decision = await this.confirmMainImageReplace({
                        source,
                        annotationsCount,
                        hasDraftContour,
                        dimInfo
                    });
                    if (!decision.confirmed) {
                        return;
                    }
                }
            }

            const formData = new FormData();
            formData.append("file", file);
            formData.append("module", this.task.task_data?.meta?.module);
            formData.append("topic", this.task.task_data?.meta?.topic);
            formData.append("task", this.task.metadata?.id);

            const response = await fetch("/api/editor/upload-image", {
                method: "POST",
                body: formData
            });
            if (response.status === 413) {
                this.showToast(wt("editor_base.error_request_too_large", "Размер файла слишком велик. Пожалуйста, выберите файл меньшего размера."), "error");
                return;
            }
            if (response.ok === false) {
                this.showToast(`${wt('ce.k108', 'Ошибка загрузки: ')}${response.statusText || 'Unknown error'}`, "error");
                return;
            }
            const data = await response.json();
            if (!data.ok) {
                this.showToast(`${wt('ce.k108', 'Ошибка загрузки: ')}${data.error || "upload_failed"}`, "error");
                return;
            }
            if (!this.task.task_data) {
                this.task.task_data = {};
            }
            if (!this.task.task_data.content || typeof this.task.task_data.content !== "object") {
                this.task.task_data.content = {};
            }

            if (hasExistingImage) {
                this.ensureUndoSnapshotBeforeMutation();
            }

            // Always reset transient drawing state on image replacement
            this.currentPolygonPoints = [];
            this.freehandPoints = [];
            this.drawingPolygon = false;
            this.drawingFreehand = false;
            this.selectedAnnotationIndex = -1;
            this.addingPartForAnnotationIndex = null;
            this.mergingSourceAnnotationIndex = null;
            this.resetVertexEditingState?.();
            this.syncDrawingActiveState?.();

            let annotationsWereCleared = false;
            let annotationsWereScaled = false;
            if (hasExistingImage && annotationsCount > 0) {
                if (!decision.preserveAnnotations) {
                    this.annotations = [];
                    annotationsWereCleared = true;
                    this.syncRequiredCorrectThreshold({ clampToMax: true });
                } else {
                    const helpers = (typeof window !== "undefined" && window.ClickEditorHelpers) || {};
                    if (typeof helpers.transformAnnotationsForImageResize === "function" && dimInfo && !dimInfo.sameSize && newSize) {
                        this.annotations = helpers.transformAnnotationsForImageResize(
                            this.annotations,
                            oldSize,
                            newSize,
                            { mode: decision.resizeMode }
                        );
                        annotationsWereScaled = Boolean(oldSize);
                    }
                }
            }

            // Capture live UI state (e.g. prompt, additional info, updated annotations) before re-rendering
            const snapshot = this.buildLiveContentSnapshot();

            // Merge: preserve everything in current content, then overwrite with live snapshot, then set new image
            this.task.task_data.content = {
                ...(this.task.task_data.content || {}),
                ...snapshot,
                image: this.serializeImageReference({
                    path: data.path,
                    asset_id: data.asset_id,
                    asset_url: data.asset_url,
                }) || data.path
            };

            this.renderUI();
            this.markUnsaved();
            if (typeof this.saveStateToHistory === "function") {
                this.saveStateToHistory();
            }

            if (annotationsWereScaled) {
                this.showToast(
                    wt("ce.replace_img_scaled_toast", "Изображение заменено. Аннотации масштабированы под новый размер — проверьте точность контуров."),
                    "warning",
                    5200
                );
            } else if (annotationsWereCleared) {
                this.showToast(
                    wt("ce.replace_img_cleared_toast", "Изображение заменено, прежние аннотации удалены. Отменить можно через Ctrl+Z."),
                    "info"
                );
            } else if (hasExistingImage) {
                this.updateStatusBadge(wt("ce.replace_img_done", "Изображение заменено."), { tone: "success" });
            }
        } catch (error) {
            console.error("Ошибка загрузки изображения:", error);
            this.showToast(wt("ce.k106", "Ошибка при загрузке изображения. Подробности в консоли."), "error");
        } finally {
            if (event?.target) {
                event.target.value = "";
            }
        }
    }

    shouldSuppressImagePasteForElement(element) {
        if (!element || element.nodeType !== 1 || typeof element.closest !== 'function') {
            return false;
        }
        if (element.closest('.modal') || element.closest('[role="dialog"]')) {
            return true;
        }
        return false;
    }

    async handleClipboardPaste(event) {
        if (this._imageReplaceDialogOpen) {
            return;
        }
        const eventTarget = event?.target?.nodeType === 1 ? event.target : document.activeElement;
        if (this.shouldSuppressImagePasteForElement(eventTarget)) {
            return;
        }

        const imageFile = await this.extractImageFileFromClipboardEvent(event);
        if (!imageFile) return;

        const isAdditionalTarget = eventTarget && (
            eventTarget.id === 'additional-textarea' ||
            eventTarget.closest('#additional-info-content') ||
            eventTarget.closest('#additional-images-group')
        );

        if (!isAdditionalTarget && this.isErrorDetectionTask()) {
            return;
        }

        event.preventDefault();

        if (isAdditionalTarget) {
            await this.handleAdditionalImageUpload({
                target: {
                    files: [imageFile],
                    value: ''
                }
            });
        } else {
            await this.handleMainImageUpload({
                target: {
                    files: [imageFile],
                    value: ''
                },
                source: 'paste'
            }, { source: 'paste' });
        }
    }

    handleImageError() {
        if (!this.imagePlaceholder || !this.img) return;
        this.resetImageMetrics();
        this.imagePlaceholder.classList.remove("hidden");
        this.img.classList.add("hidden");
        this.applyEmptyCanvasStageSize();
        this.resetViewport();
        this.renderAnnotations();
        this.updateStatusBadge(wt("ce.k107", "Не удалось загрузить изображение"));
    }

    countOverlappingErrorPairs(spans = []) {
        if (!Array.isArray(spans) || spans.length < 2) return 0;
        const normalized = spans
            .map((span) => {
                const start = Number.isFinite(span?.start) ? span.start : 0;
                const end = Number.isFinite(span?.end) ? span.end : start;
                return { start: Math.min(start, end), end: Math.max(start, end) };
            })
            .sort((a, b) => a.start - b.start || a.end - b.end);

        let overlaps = 0;
        for (let i = 1; i < normalized.length; i += 1) {
            if (normalized[i].start < normalized[i - 1].end) {
                overlaps += 1;
            }
        }
        return overlaps;
    }

    collectDuplicateLabels(values = []) {
        const duplicates = [];
        const seen = new Set();
        values.forEach((value) => {
            const text = String(value || "").trim();
            if (!text) return;
            const key = text.toLowerCase();
            if (seen.has(key)) {
                if (!duplicates.includes(text)) {
                    duplicates.push(text);
                }
                return;
            }
            seen.add(key);
        });
        return duplicates;
    }

    isGeneratedAnnotationLabel(label) {
        const normalized = String(label || "").trim().toLowerCase();
        return /^(контур|линия)\s+\d+$/i.test(normalized);
    }

    getSemanticWarnings() {
        const warnings = [];

        if (this.isErrorDetectionTask()) {
            const mode = this.errorDetection.mode || (this.task?.task_data?.content?.mode ?? "text_errors");
            if (mode === "text_choice") {
                const options = this.getChoiceOptionsArray().map((opt) => opt?.text || "");
                const duplicates = this.collectDuplicateLabels(options);
                if (duplicates.length) {
                    warnings.push(`${wt('ce.k085', 'Повторяются варианты ответа: ')}${duplicates.slice(0, 2).join(", ")}.`);
                }
            } else {
                const overlaps = this.countOverlappingErrorPairs(this.getErrorSpansArray());
                if (overlaps > 0) {
                    warnings.push(`${wt('ce.k086', 'Есть ')}${overlaps}${wt('ce.k086b', ' пересечений между диапазонами ошибок. Пользователь может получить неоднозначную разметку.')}`);
                }
            }
            return warnings;
        }

        const labels = this.annotations.map((annotation) => annotation?.label || "");
        const duplicates = this.collectDuplicateLabels(labels);
        if (duplicates.length) {
            warnings.push(`${wt('ce.k087', 'Повторяются названия контуров: ')}${duplicates.slice(0, 2).join(", ")}.`);
        }

        const generatedLabels = this.annotations.filter((annotation) => this.isGeneratedAnnotationLabel(annotation?.label)).length;
        if (generatedLabels > 0) {
            warnings.push(`${wt('ce.k088', 'У ')}${generatedLabels}${wt('ce.k088b', ' контуров осталось автосгенерированное имя. Лучше заменить его на содержательную подпись.')}`);
        }

        return warnings;
    }

    async saveTask() {
        if (!this.task) return;

        const prompt = this.promptArea ? this.promptArea.value.trim() : "";
        const choicePrompt = this.choicePromptTextarea ? this.choicePromptTextarea.value.trim() : "";
        const isErrorDetection = this.isErrorDetectionTask();
        const requiredCorrect = this.requiredCorrectInput ? parseInt(this.requiredCorrectInput.value, 10) : 1;

        const effectivePrompt = prompt || (isErrorDetection ? getDEFAULT_ERRORS_PROMPT() : getDEFAULT_CLICK_PROMPT());
        const effectiveChoicePrompt = choicePrompt || prompt || getDEFAULT_CHOICE_PROMPT();
        
        if (isErrorDetection && !this.validateErrorDetectionBeforeSave()) {
            return;
        }

        if (!isErrorDetection) {
            const validationError = this.validateTask();
            if (validationError) {
                this.showToast(validationError, "warning");
                return;
            }
        }
        if (!isErrorDetection && !this.task.task_data?.content?.image) {
            this.showToast(wt("ce.k090", "Загрузите основное изображение задания."), "error");
            return;
        }

        if (!isErrorDetection) {
            if (!this.annotations.length) {
                this.showToast(wt("ce.k091", "Добавьте минимум один контур."), "error");
                return;
            }
            if (!Number.isFinite(requiredCorrect) || requiredCorrect < 1) {
                this.showToast(wt("ce.k092", "Количество необходимых правильных аннотаций должно быть положительным числом."), "error");
                this.requiredCorrectInput?.focus();
                return;
            }
            if (requiredCorrect > this.annotations.length) {
                this.showToast(wt("ce.k093", "Количество нужных аннотаций не может превышать общее число контуров."), "error");
                this.requiredCorrectInput?.focus();
                return;
            }
        }

        if (!this.task.task_data) {
            this.task.task_data = {};
        }
        if (!this.task.task_data.meta || typeof this.task.task_data.meta !== "object") {
            this.task.task_data.meta = {};
        }
        if (!this.task.task_data.content) {
            this.task.task_data.content = {};
        }
        if (!this.task.task_data.settings || typeof this.task.task_data.settings !== "object") {
            this.task.task_data.settings = {};
        }
        this.task.task_data.id = this.taskId || this.task.task_data.id;
        if (!this.task.task_data.type) {
            this.task.task_data.type = this.taskTypeParam || this.task.task_data?.type || "click";
        }
        const currentSubtype = this.task?.task_data?.subtype || this.task?.metadata?.subtype || this.subtype || '';
        if (currentSubtype) {
            this.task.task_data.subtype = currentSubtype;
            if (this.task.task_data.content) {
                this.task.task_data.content.subtype = currentSubtype;
            }
        }
        this.task.task_data.meta.id = this.taskId || this.task.task_data.meta.id;
        this.task.task_data.meta.module = this.moduleId || this.task.task_data.meta.module;
        this.task.task_data.meta.topic = this.topicId || this.task.task_data.meta.topic;
        this.task.task_data.meta.name = this.taskNameParam || this.task.metadata?.name || this.task.metadata?.id || this.taskId;
        this.task.task_data.name = this.task.task_data.meta.name;
        this.task.task_data.settings = this.buildLiveSettingsSnapshot();
        const difficultySettingsOk = await this.applyDifficultyAuthoringSettings(this.task.task_data, { showValidationToast: true });
        if (!difficultySettingsOk) {
            const blockingState = this.getBlockingEditorState(this.task.task_data);
            if (blockingState) {
                this.updateSaveStatus(this.getBlockingSaveStatusOptions(blockingState));
            } else {
                this.updateSaveStatus();
            }
            return;
        }
        this.task.task_data.content.prompt = effectivePrompt;
        const additionalPayload = this.serializeAdditionalInfo();
        if (isErrorDetection) {
            this.enableErrorDetectionEditor();
            this.applyErrorsRequiredCorrectToContent(this.task.task_data.content);
            this.applyReferenceDataToContent(this.task.task_data.content);
            this.task.task_data.subtype = "error_detection";
            this.task.task_data.content.subtype = "error_detection";
            delete this.task.task_data.settings.success_threshold;
            delete this.task.task_data.content.annotations;
            delete this.task.task_data.content.image;
            const edMode = this.errorDetection.mode || this.task.task_data.content.mode || "text_errors";
            if (edMode === "text_choice") {
                this.task.task_data.content.choice_prompt = effectiveChoicePrompt;
            } else {
                delete this.task.task_data.content.choice_prompt;
                if (this.errorsRequireAllCheckbox) {
                    this.task.task_data.content.require_all_errors = this.errorsRequireAllCheckbox.checked;
                }
            }
        } else {
            this.task.task_data.content.choice_prompt = effectiveChoicePrompt;
            this.task.task_data.content.required_correct = requiredCorrect;
            this.task.task_data.settings.success_threshold = requiredCorrect;
            this.task.task_data.settings.manual_success_threshold = Boolean(this.requiredCorrectManuallySet);
            this.task.task_data.content.annotations = this.annotations;
        }
        if (additionalPayload) {
            this.task.task_data.content.additionalInfo = additionalPayload;
        } else {
            delete this.task.task_data.content.additionalInfo;
        }
        if (this.explanationTextarea) {
            const explanationText = this.explanationSectionOpen
                ? String(this.explanationTextarea.value || "").trim()
                : "";
            if (explanationText) {
                this.task.task_data.content.explanation = explanationText;
            } else {
                delete this.task.task_data.content.explanation;
            }
        }
        this.applySummaryQuestionToContent(this.task.task_data.content);

        const moduleId = this.moduleId || this.task.task_data?.meta?.module || this.task.metadata?.module;
        const topicId = this.topicId || this.task.task_data?.meta?.topic || this.task.metadata?.topic;
        const taskId = this.taskId || this.task.metadata?.id || this.task.task_data?.meta?.id;
        if (!moduleId || !topicId || !taskId) {
            this.showToast(wt("ce.k094", "Не удалось определить идентификаторы задания (module/topic/task). Перезагрузите редактор из списка задач."), "error");
            return;
        }

        try {
            const nowIso = new Date().toISOString();
            if (this.task.task_data?.meta) {
                this.task.task_data.meta.modified = nowIso;
                if (!this.task.task_data.meta.created_at) {
                    this.task.task_data.meta.created_at = nowIso;
                }
            }
            const payload = this._cloneSerializable(this.task.task_data);
            this.sanitizeDifficultyAuthoringPayload(payload, this.difficultyAuthoring.activeMeta);
            const response = await fetch(`/api/editor/task/${moduleId}/${topicId}/${taskId}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            const data = await response.json();
            if (response.status === 409 && data?.error === 'workspace_limit_reached') {
                this.updateSaveStatus({
                    type: "warning",
                    message: wt("ce.k095", "Лимит заданий достигнут"),
                    detail: wt("ce.k096", "Черновик можно продолжать редактировать, но сохранить новый task.json пока нельзя."),
                });
                this.showToast(wt("ce.k097", "Лимит заданий достигнут. Черновик можно продолжать редактировать, но сохранить новый task.json пока нельзя."), "warning");
            } else if (data.ok) {
                const semanticWarnings = this.getSemanticWarnings();
                if (!semanticWarnings.length) {
                    this.showToast(wt("ce.k098", "Задание сохранено."), "success");
                }
                this.hasPersistedTask = true;
                this.isNewTaskParam = false;
                this.initialTaskSnapshot = this.captureTaskSnapshot();
                this.hasUnsavedChanges = false;
                this.additionalInfoDirty = false;
                this.updateSaveStatus(false);
                if (this.autoSaveManager) {
                    this.autoSaveManager.clearDraft();
                }
                this.clearTaskBootstrap();
                this.cleanupPersistedTaskRoute();
                if (semanticWarnings.length) {
                    this.updateSaveStatus({
                        type: "warning",
                        message: wt("ce.k099", "Сохранено с предупреждениями"),
                        detail: this.buildSemanticWarningsDetail(semanticWarnings)
                    });
                    this.showToast(this.buildSemanticWarningsToast(semanticWarnings), "warning", 5200);
                }
            } else {
                this.showToast(`${wt('ce.k100', 'Ошибка сохранения: ')}${data.error || "save_failed"}`, "error");
            }
        } catch (error) {
            console.error("Error saving task:", error);
            this.showToast(wt("ce.k101", "Ошибка при сохранении. Проверьте консоль."), "error");
        }
    }

    markUnsaved() {
        this.hasUnsavedChanges = true;
        BaseEditor.prototype.updateSaveStatus.call(this);
    }

    captureTaskSnapshot() {
        if (!this.task) return null;
        const prompt = this.promptArea ? this.promptArea.value.trim() : "";
        const choicePrompt = this.choicePromptTextarea ? this.choicePromptTextarea.value.trim() : "";
        const required = this.requiredCorrectInput ? String(this.requiredCorrectInput.value).trim() : "";
        const image = JSON.stringify(this.serializeImageReference(this.task.task_data?.content?.image) || null);
        const annotationsHash = JSON.stringify(this.annotations);
        const additionalHash = JSON.stringify(this.serializeAdditionalInfo());
        const explanation = this.explanationTextarea && this.explanationSectionOpen
            ? this.explanationTextarea.value.trim()
            : "";
        const summaryHash = this.summarySectionOpen
            ? `${String(this.summaryLabelInput?.value || "").trim()}::${String(this.summaryAnswerInput?.value || "").trim()}`
            : "";
        return `${prompt}|${choicePrompt}|${required}|${image}|${annotationsHash}|${additionalHash}|${explanation}|${summaryHash}`;
    }

    handlePotentialChange(previousSnapshot, options = {}) {
        if (!previousSnapshot || options?.skipIfSame) {
            const currentSnapshot = this.captureTaskSnapshot();
            if (!currentSnapshot || !previousSnapshot) return;
            if (currentSnapshot !== previousSnapshot) {
                this.markUnsaved();
            }
            return;
        }
        const currentSnapshot = this.captureTaskSnapshot();
        if (currentSnapshot && currentSnapshot !== previousSnapshot) {
            this.markUnsaved();
        }
    }

    updateSaveStatus(state) {
        const options = (typeof state === "object" && state !== null) ? state : {};
        BaseEditor.prototype.updateSaveStatus.call(this, options);
    }

    async confirmAction({
        title = wt("ce.k102", "Подтверждение"),
        message = wt("ce.k103", "Вы уверены?"),
        confirmText = wt("ce.k104", "Подтвердить"),
        cancelText = wt("ce.k033", "Отмена"),
        variant = "error"
    } = {}) {
        if (typeof this.showConfirmModal === "function") {
            return new Promise((resolve) => {
                this.showConfirmModal({
                    title,
                    message,
                    confirmText,
                    cancelText,
                    variant,
                    onConfirm: () => resolve(true),
                    onCancel: () => resolve(false),
                });
            });
        }
        if (typeof NotificationUI !== "undefined" && typeof NotificationUI.confirm === "function") {
            return NotificationUI.confirm({ title, message, confirmText, cancelText, variant });
        }
        return window.confirm(message);
    }

    initToolbarTooltips() {
        const containers = [this.toolbarRow, this.toolbarStatusRow].filter(Boolean);
        if (!containers.length) {
            return;
        }

        const targets = new Set();
        containers.forEach((container) => {
            container.querySelectorAll("[data-toolbar-tooltip]").forEach((el) => {
                targets.add(el);
            });
        });

        targets.forEach((target) => {
            if (!(target instanceof HTMLElement) || target.dataset.toolbarTooltipBound === "1") {
                return;
            }

            const tooltipText = this.getToolbarTooltipText(target);
            if (!tooltipText.trim()) {
                return;
            }

            target.dataset.toolbarTooltip = tooltipText.trim();
            target.removeAttribute("title");
            target.querySelectorAll?.("button, [tabindex], a, input, select, textarea").forEach((child) => {
                if (child instanceof HTMLElement) {
                    child.removeAttribute("title");
                    child.setAttribute("aria-label", tooltipText.trim());
                }
            });
            target.dataset.toolbarTooltipBound = "1";
            this.bindToolbarTooltipTarget(target);
        });

        containers.forEach((container) => {
            if (!(container instanceof HTMLElement) || container.dataset.toolbarTooltipEventsBound === "1") {
                return;
            }

            container.addEventListener("pointerover", (event) => {
                const target = this.resolveToolbarTooltipTarget(event.target);
                if (!target) {
                    return;
                }
                const relatedTarget = this.resolveToolbarTooltipTarget(event.relatedTarget);
                if (relatedTarget === target) {
                    return;
                }
                this.scheduleToolbarTooltip(target);
            });

            container.addEventListener("pointerout", (event) => {
                const target = this.resolveToolbarTooltipTarget(event.target);
                if (!target) {
                    return;
                }
                const relatedTarget = this.resolveToolbarTooltipTarget(event.relatedTarget);
                if (relatedTarget === target) {
                    return;
                }
                this.hideToolbarTooltip({ immediate: true });
            });

            container.addEventListener("focusin", (event) => {
                const target = this.resolveToolbarTooltipTarget(event.target);
                if (target) {
                    this.showToolbarTooltip(target, { immediate: true });
                }
            });

            container.addEventListener("focusout", (event) => {
                const target = this.resolveToolbarTooltipTarget(event.target);
                if (!target) {
                    return;
                }
                const relatedTarget = this.resolveToolbarTooltipTarget(event.relatedTarget);
                if (relatedTarget === target) {
                    return;
                }
                this.hideToolbarTooltip({ immediate: true });
            });

            container.addEventListener("pointerdown", () => {
                this.hideToolbarTooltip({ immediate: true });
            });

            container.dataset.toolbarTooltipEventsBound = "1";
        });

        if (!this.toolbarTooltipDismissBound) {
            this.toolbarTooltipDismissBound = true;
            window.addEventListener("scroll", () => this.hideToolbarTooltip({ immediate: true }), true);
            window.addEventListener("resize", () => this.hideToolbarTooltip({ immediate: true }));
        }
    }

    resolveToolbarTooltipTarget(node) {
        if (!(node instanceof HTMLElement)) {
            return null;
        }
        return node.closest?.("[data-toolbar-tooltip]") || null;
    }

    bindToolbarTooltipTarget(target) {
        if (!(target instanceof HTMLElement)) {
            return;
        }

        const bindableNodes = [target, ...target.querySelectorAll("button, [tabindex], a, input, select, textarea")];
        bindableNodes.forEach((node) => {
            if (node instanceof HTMLElement && node.hasAttribute("title")) {
                node.removeAttribute("title");
            }
            if (!(node instanceof HTMLElement) || node.dataset.toolbarTooltipNodeBound === "1") {
                return;
            }

            node.addEventListener("mouseenter", () => {
                this.scheduleToolbarTooltip(target);
            });
            node.addEventListener("mouseleave", () => {
                this.hideToolbarTooltip({ immediate: true });
            });
            node.addEventListener("focus", () => {
                this.showToolbarTooltip(target, { immediate: true });
            });
            node.addEventListener("blur", () => {
                this.hideToolbarTooltip({ immediate: true });
            });
            node.addEventListener("pointerdown", () => {
                this.hideToolbarTooltip({ immediate: true });
            });

            node.dataset.toolbarTooltipNodeBound = "1";
        });
    }

    scheduleToolbarTooltip(target) {
        if (!(target instanceof HTMLElement)) {
            return;
        }
        if (this.toolbarTooltipTimer) {
            clearTimeout(this.toolbarTooltipTimer);
            this.toolbarTooltipTimer = null;
        }
        this.toolbarTooltipTimer = setTimeout(() => {
            this.showToolbarTooltip(target);
        }, 450);
    }

    ensureToolbarTooltip() {
        if (this.toolbarTooltipEl) {
            return this.toolbarTooltipEl;
        }
        const tooltip = document.createElement("div");
        tooltip.id = "editor-toolbar-tooltip";
        tooltip.className = "fixed z-[2100] pointer-events-none max-w-[18rem] rounded-xl px-3 py-2 text-xs font-medium leading-snug shadow-2xl border border-white/10 opacity-0 transition-opacity duration-150";
        tooltip.style.background = "rgba(15, 23, 42, 0.94)";
        tooltip.style.color = "#ffffff";
        tooltip.style.backdropFilter = "blur(8px)";
        document.body.appendChild(tooltip);
        this.toolbarTooltipEl = tooltip;
        return tooltip;
    }

    getToolbarTooltipText(target) {
        if (!(target instanceof HTMLElement)) return "";
        const i18nKey = target.dataset.i18nTitle || target.querySelector?.("[data-i18n-title]")?.dataset.i18nTitle;
        if (i18nKey && typeof wt === "function") {
            const translated = wt(i18nKey);
            if (translated && translated !== i18nKey) {
                return translated;
            }
        }
        return (target.dataset.toolbarTooltip || target.getAttribute("title") || target.getAttribute("aria-label") || "").trim();
    }

    handleLocaleChanged() {
        this.updateLabelVisibilityUI();
        this.updateContourVisibilityUI();
        this.updateDrawingControlsState();
        this.updateStatusBadge();
        this.updateErrorsPromptPreview();
        this.updateChoicePromptPreview();
        this.refreshToolbarTooltips();
    }

    refreshToolbarTooltips() {
        document.querySelectorAll("[data-toolbar-tooltip]").forEach((target) => {
            if (target instanceof HTMLElement) {
                const text = this.getToolbarTooltipText(target);
                if (text) {
                    target.dataset.toolbarTooltip = text;
                    target.removeAttribute("title");
                    target.querySelectorAll?.("button, [tabindex], a, input, select, textarea").forEach((child) => {
                        if (child instanceof HTMLElement) {
                            child.removeAttribute("title");
                            child.setAttribute("aria-label", text);
                        }
                    });
                }
            }
        });
    }

    showToolbarTooltip(target, options = {}) {
        if (!(target instanceof HTMLElement)) {
            return;
        }
        const tooltipText = this.getToolbarTooltipText(target);
        if (!tooltipText) {
            return;
        }
        if (this.toolbarTooltipTimer) {
            clearTimeout(this.toolbarTooltipTimer);
            this.toolbarTooltipTimer = null;
        }

        const tooltip = this.ensureToolbarTooltip();
        tooltip.textContent = tooltipText;
        tooltip.classList.remove("opacity-0");
        this.toolbarTooltipTarget = target;
        this.positionToolbarTooltip(target);
    }

    positionToolbarTooltip(target) {
        if (!this.toolbarTooltipEl || !(target instanceof HTMLElement)) {
            return;
        }
        const rect = target.getBoundingClientRect();
        const tooltipRect = this.toolbarTooltipEl.getBoundingClientRect();
        const margin = 12;
        let left = rect.left + (rect.width / 2) - (tooltipRect.width / 2);
        left = Math.max(margin, Math.min(left, window.innerWidth - tooltipRect.width - margin));

        let top = rect.top - tooltipRect.height - 10;
        if (top < margin) {
            top = rect.bottom + 10;
        }

        this.toolbarTooltipEl.style.left = `${Math.round(left)}px`;
        this.toolbarTooltipEl.style.top = `${Math.round(top)}px`;
    }

    hideToolbarTooltip({ immediate = false } = {}) {
        if (this.toolbarTooltipTimer) {
            clearTimeout(this.toolbarTooltipTimer);
            this.toolbarTooltipTimer = null;
        }
        this.toolbarTooltipTarget = null;
        if (!this.toolbarTooltipEl) {
            return;
        }
        if (immediate) {
            this.toolbarTooltipEl.classList.add("opacity-0");
            return;
        }
        const scheduleHide = typeof requestAnimationFrame === "function"
            ? requestAnimationFrame.bind(window)
            : (callback) => setTimeout(callback, 0);
        scheduleHide(() => {
            this.toolbarTooltipEl?.classList.add("opacity-0");
        });
    }

    showToast(message, variant = "success", duration = 2500, options = {}) {
        if (typeof document === "undefined") return;
        const existing = document.querySelector("#click-editor-toast");
        if (existing) existing.remove();
        if (this.toastHideTimer) {
            clearTimeout(this.toastHideTimer);
            this.toastHideTimer = null;
        }
        if (typeof this.toastDismissCallback === "function") {
            this.toastDismissCallback("replaced");
            this.toastDismissCallback = null;
        }

        const palette = {
            success: { bg: "bg-success-lighter", border: "border-success-light", text: "text-success-text" },
            error: { bg: "bg-error-lighter", border: "border-error-light", text: "text-error-text" },
            warning: { bg: "bg-warning-lighter", border: "border-warning-light", text: "text-warning-text" },
            info: { bg: "bg-info-lighter", border: "border-info-light", text: "text-info-text" }
        };
        const theme = palette[variant] || palette.info;

        const toast = document.createElement("div");
        toast.id = "click-editor-toast";
        toast.className = `fixed bottom-4 left-4 z-[2000] max-w-[min(32rem,calc(100vw-1.5rem))] px-4 py-3 rounded-xl shadow-xl border ${theme.bg} ${theme.border} ${theme.text} flex items-start gap-3 animate-fade-in`;
        const icon = document.createElement("span");
        icon.className = "material-symbols-outlined text-[20px] mt-0.5 shrink-0";
        icon.textContent = variant === "error" ? "error" : (variant === "warning" ? "warning" : "check_circle");
        const content = document.createElement("div");
        content.className = "min-w-0 flex-1";
        const text = document.createElement("span");
        text.className = "text-sm font-medium leading-snug";
        text.textContent = message;
        content.appendChild(text);
        toast.appendChild(icon);
        toast.appendChild(content);
        const controls = document.createElement("div");
        controls.className = "flex items-start gap-2 shrink-0";

        let dismissed = false;
        const cleanup = () => {
            if (this.toastHideTimer) {
                clearTimeout(this.toastHideTimer);
                this.toastHideTimer = null;
            }
            this.toastDismissCallback = null;
            if (toast.parentNode) {
                toast.parentNode.removeChild(toast);
            }
        };
        const dismiss = (reason = "timeout") => {
            if (dismissed) return;
            dismissed = true;
            toast.classList.add("opacity-0", "transition-opacity", "duration-300");
            this.toastDismissCallback = null;
            setTimeout(cleanup, 320);
            if (typeof options?.onDismiss === "function") {
                options.onDismiss(reason);
            }
        };

        if (options?.actionLabel && typeof options.onAction === "function") {
            const actionBtn = document.createElement("button");
            actionBtn.type = "button";
            actionBtn.className = "shrink-0 inline-flex items-center justify-center rounded-md border border-current/20 px-3 py-1.5 text-xs font-bold hover:bg-surface-1/70 transition-colors";
            actionBtn.setAttribute("data-toast-action", "undo");
            actionBtn.textContent = options.actionLabel;
            actionBtn.addEventListener("click", () => {
                if (dismissed) return;
                dismissed = true;
                this.toastDismissCallback = null;
                cleanup();
                options.onAction();
            });
            controls.appendChild(actionBtn);
        }

        const closeBtn = document.createElement("button");
        closeBtn.type = "button";
        closeBtn.className = "inline-flex h-7 w-7 items-center justify-center rounded-md border border-current/15 text-current/80 hover:bg-surface-1/70 hover:text-current transition-colors";
        closeBtn.setAttribute("data-toast-action", "close");
        closeBtn.setAttribute("aria-label", wt("ce.k105", "Закрыть уведомление"));
        closeBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">close</span>';
        closeBtn.addEventListener("click", () => dismiss("manual"));
        controls.appendChild(closeBtn);

        toast.appendChild(controls);

        document.body.appendChild(toast);
        this.toastDismissCallback = typeof options?.onDismiss === "function" ? options.onDismiss : null;
        this.toastHideTimer = setTimeout(() => dismiss("timeout"), duration);
    }
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('DOMContentLoaded', () => {
        if (typeof window !== 'undefined' && window.__CLICK_EDITOR_AUTO_INIT_DISABLED__) {
            return;
        }
        window.editor = new ClickEditor();
    });
}
