/**
 * Task Renderer Module
 * Handles task rendering, type determination, and result display.
 */
(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./session-state', './ui-helpers', './draft-storage'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./session-state'), require('./ui-helpers'), require('./draft-storage'));
    } else {
        root.TaskRenderer = factory(root.SessionState, root.UIHelpers, root.DraftStorage);
    }
}(typeof self !== 'undefined' ? self : this, function (SessionState, UIHelpers, DraftStorage) {
    'use strict';

    function wt(key, fallback) {
        if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.wt === 'function') {
            return window.i18n.wt(key, fallback);
        }
        if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
            const result = window.i18n.t(key);
            return result !== key ? result : fallback;
        }
        return fallback;
    }

    /** Like wt(), but replaces {placeholder} tokens with values from the `vars` object. */
    function wtf(key, fallback, vars) {
        let tpl = wt(key, fallback);
        if (vars && typeof tpl === 'string') {
            tpl = tpl.replace(/\{(\w+)\}/g, function (_, k) {
                return vars[k] !== undefined ? vars[k] : '{' + k + '}';
            });
        }
        return tpl;
    }

    // Constants
    const VALID_TASK_TYPES = new Set([
        "click",
        "draw",
        "test",
        "sequence_assembly",
        "open_answer",
        "image_labeling"
    ]);

    // Helper Functions regarding Task Type

    /**
     * Utility function to find a field in a task object by searching multiple paths
     * @param {Object} task - Task object to search in
     * @param {string[]} paths - Array of dot-notation paths to search (e.g., ['task_type', 'task_data.type'])
     * @returns {*} First non-null/undefined value found, or null
     */
    function findFieldInTask(task, paths) {
        if (!task) return null;

        for (const path of paths) {
            const value = path.split('.').reduce((obj, key) => {
                return (obj && obj[key] !== undefined) ? obj[key] : null;
            }, task);

            if (value !== null && value !== undefined) {
                return value;
            }
        }

        return null;
    }

    function resolveTaskImageUrl(rawValue) {
        if (!rawValue && rawValue !== 0) return "";

        if (Array.isArray(rawValue)) {
            for (const item of rawValue) {
                const resolved = resolveTaskImageUrl(item);
                if (resolved) return resolved;
            }
            return "";
        }

        if (rawValue && typeof rawValue === "object") {
            const nested = rawValue.image && typeof rawValue.image === "object" ? rawValue.image : null;
            const directUrl =
                rawValue.asset_url ||
                rawValue.image_asset_url ||
                rawValue.image_url ||
                rawValue.url ||
                rawValue.src ||
                (nested &&
                    (nested.asset_url ||
                        nested.image_asset_url ||
                        nested.image_url ||
                        nested.url ||
                        nested.src)) ||
                "";
            if (directUrl) return resolveTaskImageUrl(directUrl);

            const assetId =
                rawValue.asset_id ||
                rawValue.image_asset_id ||
                (nested && (nested.asset_id || nested.image_asset_id)) ||
                "";
            if (assetId) {
                return `/api/assets/${encodeURIComponent(String(assetId))}/content`;
            }
            const legacyPath =
                rawValue.image_path ||
                rawValue.path ||
                (nested && (nested.image_path || nested.path)) ||
                "";
            if (legacyPath) return resolveTaskImageUrl(legacyPath);
            return "";
        }

        const raw = String(rawValue).trim();
        if (!raw) return "";
        if (/^(https?:|data:)/i.test(raw) || raw.startsWith("/")) return raw;
        return `/api/local-image?path=${encodeURIComponent(raw)}`;
    }

    function getTaskImageUrl(task) {
        if (!task || !task.task_data) return "";
        const td = task.task_data || {};
        const content = td.content || {};
        const directUrl =
            td.image_asset_url ||
            content.image_asset_url ||
            td.image_url ||
            content.image_url ||
            "";
        if (directUrl) return resolveTaskImageUrl(directUrl);

        const directAssetId =
            td.image_asset_id ||
            content.image_asset_id ||
            td.asset_id ||
            content.asset_id ||
            "";
        if (directAssetId) return resolveTaskImageUrl({ asset_id: directAssetId });

        return resolveTaskImageUrl(
            td.image_path ||
            content.image_path ||
            td.image ||
            content.image ||
            content.images ||
            ""
        );
    }

    function getTaskSubtype(task) {
        if (!task) return null;
        const td = task.task_data || task.taskData || {};
        const content = td.content || task.content || {};
        const metadata = task.metadata || td.metadata || {};

        // 1. Check for direct subtype specification (highest priority)
        const direct = findFieldInTask(task, [
            'subtype',
            'task_data.subtype',
            'taskData.subtype',
            'task_data.content.subtype',
            'content.subtype',
            'metadata.subtype',
            'task_data.metadata.subtype'
        ]);
        if (direct) return direct;

        // 2. Get task type for type-specific inference
        const taskType = getRawTaskType(task);

        // 3. Inference for Click tasks (error_detection)
        if (taskType === "click") {
            const mode = content.mode || td.mode || task.mode;
            if (mode === "text_errors" || mode === "text_choice") return "error_detection";

            if (Array.isArray(content.error_spans) || Array.isArray(content.errorSpans)) {
                return "error_detection";
            }
        }

        // 4. Inference for Test tasks (single_choice / multiple_choice)
        if (taskType === "test") {
            // Check explicit test_type field
            const testType = content.test_type || td.test_type || content.testType;
            if (testType === "single_choice" || testType === "multiple_choice") {
                return testType;
            }

            // Fallback: infer from correct_answers count in first question
            const questions = content.questions || [];
            if (questions.length > 0) {
                const firstQ = questions[0];
                const correctAnswers = firstQ.correct_answers || firstQ.correctAnswers || [];
                if (correctAnswers.length > 1) {
                    return "multiple_choice";
                } else if (correctAnswers.length === 1) {
                    return "single_choice";
                }
            }
        }

        // 5. Inference for Draw tasks (region_segmentation)
        if (taskType === "draw") {
            const regions = content.regions || [];
            if (regions.length > 1) {
                return "region_segmentation";
            }
        }

        return null;
    }

    function getRawTaskType(task) {
        if (!task) return null;

        let type = findFieldInTask(task, [
            'task_type',
            'type',
            'task_data.task_type',
            'task_data.type'
        ]);

        // Auto-detect image_labeling if display_mode is set or zones are present without levels
        const displayMode = findFieldInTask(task, [
            'task_data.content.display_mode',
            'content.display_mode',
            'task_data.display_mode',
            'display_mode'
        ]);
        if (displayMode === 'image_labeling') {
            type = 'image_labeling';
        } else if (type === 'sequence_assembly' || !type) {
            const td = task.task_data || task.taskData || {};
            const content = td.content || task.content || {};
            if (Array.isArray(content.zones) && content.zones.length > 0 && !Array.isArray(content.levels)) {
                type = 'image_labeling';
            }
        }

        // Validate task type
        if (type && !VALID_TASK_TYPES.has(type)) {
            console.warn(
                `[TaskRecognition] Unknown task type: "${type}"`,
                {
                    task_id: task.task_id,
                    module_id: task.module_id,
                    topic_id: task.topic_id,
                    validTypes: Array.from(VALID_TASK_TYPES)
                }
            );
        }

        return type;
    }

    function isValidTaskType(type) {
        return VALID_TASK_TYPES.has(type);
    }

    function pickEffectiveTaskType(task) {
        const rawType = getRawTaskType(task);
        if (
            typeof TaskRendererSelector !== "undefined" &&
            TaskRendererSelector &&
            typeof TaskRendererSelector.pickTaskType === "function"
        ) {
            try {
                // Use FeatureConfig if available, fallback to window.RP_FEATURES for backward compatibility
                const features = (typeof FeatureConfig !== 'undefined' && FeatureConfig)
                    ? FeatureConfig.getFeatureFlags()
                    : (window.RP_FEATURES || {});
                return TaskRendererSelector.pickTaskType(rawType, features);
            } catch (e) {
                return rawType;
            }
        }
        return rawType;
    }

    function getCurrentEffectiveTaskType() {
        if (!SessionState || !SessionState.currentTask) return null;
        return pickEffectiveTaskType(SessionState.currentTask);
    }

    function buildTaskDraftStorageKey(task) {
        if (!task || typeof task !== "object") return null;

        const taskRef =
            task.task_ref
                ? String(task.task_ref)
                : (task.module_id && task.topic_id && task.task_id)
                    ? `${task.module_id}/${task.topic_id}/${task.task_id}`
                    : null;
        const queueIndex =
            task.queue && Number.isInteger(task.queue.index)
                ? task.queue.index
                : null;
        const iteration =
            Number.isInteger(task.iteration)
                ? task.iteration
                : null;
        const iterationSuffix = iteration != null ? `#iter${iteration}` : "";

        if (taskRef && queueIndex != null) {
            return `${taskRef}@${queueIndex}${iterationSuffix}`;
        }
        if (task.task_id != null) {
            return `${String(task.task_id)}${iterationSuffix}`;
        }
        return taskRef ? `${taskRef}${iterationSuffix}` : null;
    }

    // Restore Draft Helper

    function restoreDraftToUI(taskType, draft) {
        try {
            if (taskType === "test" && typeof TestUI !== "undefined" && typeof TestUI.restoreInput === "function") {
                TestUI.restoreInput(draft);
            } else if (taskType === "sequence_assembly" && typeof SequenceUI !== "undefined" && typeof SequenceUI.restoreInput === "function") {
                SequenceUI.restoreInput(draft);
            } else if (taskType === "image_labeling" && typeof ImageLabelUI !== "undefined" && typeof ImageLabelUI.restoreInput === "function") {
                ImageLabelUI.restoreInput(draft);
            } else if (taskType === "click") {
                const subtype = getTaskSubtype(SessionState && SessionState.currentTask);
                if (subtype === "error_detection" && typeof MistakesUI !== "undefined" && typeof MistakesUI.restoreInput === "function") {
                    MistakesUI.restoreInput(draft);
                } else if (typeof ClickUI !== "undefined" && typeof ClickUI.restoreInput === "function") {
                    ClickUI.restoreInput(draft);
                }
            } else if (taskType === "draw" && typeof DrawUI !== "undefined" && typeof DrawUI.restoreInput === "function") {
                DrawUI.restoreInput(draft);
            } else if (taskType === "open_answer" && typeof OpenAnswerUI !== "undefined" && typeof OpenAnswerUI.restoreInput === "function") {
                OpenAnswerUI.restoreInput(draft);
            }
        } catch (e) {
            console.error("Failed to restore draft:", e);
        }
    }

    function restoreViewStateToUI(taskType, viewState) {
        try {
            if (taskType === "test" && typeof TestUI !== "undefined" && typeof TestUI.restoreViewState === "function") {
                TestUI.restoreViewState(viewState);
            } else if (taskType === "sequence_assembly" && typeof SequenceUI !== "undefined" && typeof SequenceUI.restoreViewState === "function") {
                SequenceUI.restoreViewState(viewState);
            } else if (taskType === "image_labeling" && typeof ImageLabelUI !== "undefined" && typeof ImageLabelUI.restoreViewState === "function") {
                ImageLabelUI.restoreViewState(viewState);
            } else if (taskType === "click" && typeof ClickUI !== "undefined" && typeof ClickUI.restoreViewState === "function") {
                ClickUI.restoreViewState(viewState);
            } else if (taskType === "draw" && typeof DrawUI !== "undefined" && typeof DrawUI.restoreViewState === "function") {
                DrawUI.restoreViewState(viewState);
            }
        } catch (e) {
            console.error("Failed to restore view state:", e);
        }
    }

    function clearElementChildren(el) {
        if (!el) return;
        if (typeof el.replaceChildren === "function") {
            el.replaceChildren();
        } else {
            el.textContent = "";
        }
    }

    function getTaskTypeLabel(task, effectiveTaskType) {
        const rawType = getRawTaskType(task);
        const visibleTaskType = rawType || effectiveTaskType;
        const subtype = getTaskSubtype(task);
        if (visibleTaskType === "click" && subtype === "error_detection") {
            return wt('s1.task_type_error_detection', 'Поиск ошибок');
        }
        switch (visibleTaskType) {
            case "test":
                return wt('s1.task_type_test', 'Тест');
            case "sequence_assembly":
                return wt('s1.task_type_sequence', 'Последовательность');
            case "image_labeling":
                return wt('s1.task_type_image_labeling', 'Подписи на рисунке');
            case "click":
                return wt('s1.task_type_click', 'Клик');
            case "draw":
                return wt('s1.task_type_draw', 'Рисование');
            case "open_answer":
                return wt('s1.task_type_open_answer', 'Открытый ответ');
            default:
                return wt('s1.task_type_default', 'Задание');
        }
    }

    function getHeaderTitleControls() {
        return {
            titleEl: document.getElementById("current-task-title"),
            toggleEl: document.getElementById("current-task-title-toggle"),
        };
    }

    function syncHeaderTitleTooltip() {
        const { titleEl, toggleEl } = getHeaderTitleControls();
        if (titleEl) {
            titleEl.classList.remove("is-expanded");
        }
        if (toggleEl) {
            toggleEl.classList.add("hidden");
            toggleEl.hidden = true;
            toggleEl.style.display = "none";
            toggleEl.textContent = "";
            toggleEl.setAttribute("aria-expanded", "false");
            toggleEl.setAttribute("aria-hidden", "true");
        }
    }

    function updateHeaderTitleElement(titleEl, displayTitle, fullTitle) {
        if (!titleEl) return;
        titleEl.textContent = displayTitle;
        titleEl.setAttribute("title", fullTitle || displayTitle);
        titleEl.setAttribute("aria-label", fullTitle || displayTitle);
    }

    function bindHeaderTitleToggle() {
        syncHeaderTitleTooltip();
    }

    function normalizeHeaderTitle(title) {
        return String(title || "").replace(/\s+/g, " ").trim();
    }

    function animateCurrentTaskHeaderTitle(titleEl) {
        if (!titleEl || typeof titleEl.classList === "undefined") return;
        titleEl.classList.remove("s1-title-updated");
        try {
            void titleEl.offsetWidth;
        } catch (e) {
            // ignore
        }
        titleEl.classList.add("s1-title-updated");
        if (typeof titleEl.addEventListener === "function") {
            titleEl.addEventListener(
                "animationend",
                () => titleEl.classList.remove("s1-title-updated"),
                { once: true }
            );
        }
    }

    function setCurrentTaskHeaderTitle(title, options) {
        const nextTitle = String(title || "").trim();
        if (!nextTitle) return false;

        const titleEl = document.getElementById("current-task-title") || document.getElementById("complex-title");
        if (!titleEl) return false;

        const currentTitle = normalizeHeaderTitle(titleEl.textContent || titleEl.getAttribute("title") || "");
        const normalizedNextTitle = normalizeHeaderTitle(nextTitle);
        if (currentTitle === normalizedNextTitle) return false;

        const fullTitle = (options && options.fullTitle) ? String(options.fullTitle).trim() : nextTitle;

        updateHeaderTitleElement(titleEl, nextTitle, fullTitle);
        if (options && options.animate) {
            animateCurrentTaskHeaderTitle(titleEl);
        }
        scheduleHeaderTitleToggleSync();
        return true;
    }

    function handleTestCurrentQuestionChanged(event) {
        const task = SessionState && SessionState.currentTask;
        if (!task || pickEffectiveTaskType(task) !== "test") return;

        const taskTitle = String(
            (event && event.detail && (event.detail.taskTitle || event.detail.sourceTaskTitle)) || ""
        ).trim();
        if (!taskTitle) return;

        const fullTitle = String(
            (event && event.detail && (event.detail.fullTaskTitle || event.detail.fullTitle)) || taskTitle
        ).trim();

        setCurrentTaskHeaderTitle(taskTitle, { fullTitle, animate: true });
    }

    if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
        window.addEventListener("test:current-question-changed", handleTestCurrentQuestionChanged);
    }

    function scheduleHeaderTitleToggleSync() {
        const runSync = () => syncHeaderTitleTooltip();

        if (typeof requestAnimationFrame === "function") {
            requestAnimationFrame(runSync);
        } else {
            runSync();
        }
    }

    function resetExtendedResultBlocks(parts) {
        const {
            keywordsBox,
            userAnswerBox,
            referenceWrap,
            referenceText,
            referenceTitle,
            decisionContext,
            decisionActions,
            decisionAcceptBtn,
            decisionRejectBtn
        } = parts || {};

        if (keywordsBox) {
            clearElementChildren(keywordsBox);
            keywordsBox.classList.add("hidden");
        }

        if (userAnswerBox) {
            clearElementChildren(userAnswerBox);
            userAnswerBox.classList.add("hidden");
        }

        if (referenceText) referenceText.textContent = "";
        if (referenceTitle) referenceTitle.textContent = "";
        if (referenceWrap) referenceWrap.classList.add("hidden");

        if (decisionContext) {
            clearElementChildren(decisionContext);
            decisionContext.classList.add("hidden");
        }

        if (decisionAcceptBtn) decisionAcceptBtn.onclick = null;
        if (decisionRejectBtn) decisionRejectBtn.onclick = null;
        if (decisionActions) decisionActions.classList.add("hidden");
    }

    function renderDrawManualJudgementContext(parts, detailsObj) {
        const {
            decisionContext,
            decisionActions,
            decisionAcceptBtn,
            decisionRejectBtn
        } = parts || {};

        const review =
            detailsObj && detailsObj.manual_label_judgement && typeof detailsObj.manual_label_judgement === "object"
                ? detailsObj.manual_label_judgement
                : null;
        const mismatches = review && Array.isArray(review.soft_mismatches)
            ? review.soft_mismatches
            : [];

        if (!decisionContext || !mismatches.length) return false;

        const list = document.createElement("div");
        list.className = "flex flex-col gap-3";

        mismatches.forEach((item, mismatchIdx) => {
            const userAnswer = String(item && item.user_answer != null ? item.user_answer : "").trim();
            const correctAnswer = String(item && item.correct_answer != null ? item.correct_answer : "").trim();
            const omittedPhrase = String(item && item.omitted_phrase != null ? item.omitted_phrase : "").trim();

            const card = document.createElement("div");
            card.className = "rounded-lg border border-warning-light bg-surface-1 px-4 py-3 shadow-sm";

            const heading = document.createElement("p");
            heading.className = "text-xs font-bold uppercase tracking-wider text-warning-dark";
            heading.textContent = wt('s1.mismatch_name', 'Название {n}').replace('{n}', mismatchIdx + 1);
            card.appendChild(heading);

            const userLine = document.createElement("p");
            userLine.className = "mt-2 text-sm font-medium text-text-main";
            userLine.textContent = wt('s1.mismatch_your_answer', 'Ваш ответ: {answer}').replace('{answer}', userAnswer || '—');
            card.appendChild(userLine);

            const referenceLine = document.createElement("p");
            referenceLine.className = "mt-1 text-sm text-text-secondary leading-relaxed";
            referenceLine.textContent = wt('s1.mismatch_reference', 'Эталон: {ref}').replace('{ref}', correctAnswer || '—');
            card.appendChild(referenceLine);

            if (omittedPhrase) {
                const omittedLine = document.createElement("p");
                omittedLine.className = "mt-2 text-sm text-warning-darker leading-relaxed";
                omittedLine.textContent = wt('s1.mismatch_omitted', 'Пропущено: {phrase}').replace('{phrase}', omittedPhrase);
                card.appendChild(omittedLine);
            }

            list.appendChild(card);
        });

        decisionContext.appendChild(list);
        decisionContext.classList.remove("hidden");

        if (decisionAcceptBtn) {
            decisionAcceptBtn.onclick = function () {
                if (
                    typeof SessionControls !== "undefined" &&
                    SessionControls &&
                    typeof SessionControls.handleDrawLabelJudgementChoice === "function"
                ) {
                    SessionControls.handleDrawLabelJudgementChoice("accept");
                }
            };
        }

        if (decisionRejectBtn) {
            decisionRejectBtn.onclick = function () {
                if (
                    typeof SessionControls !== "undefined" &&
                    SessionControls &&
                    typeof SessionControls.handleDrawLabelJudgementChoice === "function"
                ) {
                    SessionControls.handleDrawLabelJudgementChoice("reject");
                }
            };
        }

        if (decisionActions) {
            decisionActions.classList.remove("hidden");
        }

        return true;
    }

    function renderUnsupportedTaskFallback(taskContent, taskType, taskId) {
        if (!taskContent) return;

        clearElementChildren(taskContent);

        const wrap = document.createElement("div");
        wrap.className =
            "rounded-lg border-2 border-error bg-error-light p-6 text-center dark:border-error-dark dark:bg-error-light";

        const icon = document.createElement("span");
        icon.className =
            "material-symbols-outlined text-4xl text-error dark:text-error";
        icon.textContent = "error";

        const title = document.createElement("h3");
        title.className =
            "mt-3 text-lg font-semibold text-error-darker dark:text-error-lighter";
        title.textContent = wt('s1.unsupported_task_title', 'Ошибка отображения задания');

        const text = document.createElement("p");
        text.className = "mt-2 text-sm text-error-text dark:text-error";
        text.textContent =
            wt('s1.unsupported_task_msg', 'Тип задания "{type}" не поддерживается или UI-компонент не загружен.').replace('{type}', taskType || 'unknown');

        const idLine = document.createElement("p");
        idLine.className = "mt-1 text-xs text-error dark:text-error";
        idLine.textContent = `ID: ${taskId || "unknown"}`;

        wrap.appendChild(icon);
        wrap.appendChild(title);
        wrap.appendChild(text);
        wrap.appendChild(idLine);
        taskContent.appendChild(wrap);
    }

    function buildBackgroundImageValue(url) {
        const raw = String(url || "");
        const escaped = raw.replace(/["\\\n\r\f]/g, "\\$&");
        return `url("${escaped}")`;
    }

    function escapeHtml(value) {
        return String(value == null ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function escapeRegex(value) {
        return String(value == null ? "" : value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }

    function renderReferenceAnswerWithKeywordHighlights(referenceAnswerText, detailsObj) {
        const rawText = String(referenceAnswerText == null ? "" : referenceAnswerText);
        const keywords = Array.isArray(detailsObj && detailsObj.keywords)
            ? detailsObj.keywords
                .map((keyword) => String(keyword || "").trim())
                .filter(Boolean)
            : [];
        if (!rawText || keywords.length === 0) {
            return escapeHtml(rawText);
        }

        const foundSet = new Set(
            (Array.isArray(detailsObj && detailsObj.found_keywords) ? detailsObj.found_keywords : [])
                .map((keyword) => String(keyword || "").trim().toLowerCase())
                .filter(Boolean)
        );
        const normalizedText = rawText.toLowerCase();
        const highlights = [];
        let cursor = 0;

        function isRangeFree(start, end) {
            return !highlights.some((item) => start < item.end && end > item.start);
        }

        function findOccurrence(keyword, startIndex) {
            const normalizedKeyword = keyword.toLowerCase();
            let index = normalizedText.indexOf(normalizedKeyword, startIndex);
            while (index !== -1) {
                const end = index + normalizedKeyword.length;
                if (isRangeFree(index, end)) {
                    return { start: index, end };
                }
                index = normalizedText.indexOf(normalizedKeyword, index + normalizedKeyword.length);
            }
            return null;
        }

        for (const keyword of keywords) {
            const normalizedKeyword = keyword.toLowerCase();
            const sequentialMatch = findOccurrence(keyword, cursor);
            const fallbackMatch = sequentialMatch || findOccurrence(keyword, 0);
            if (!fallbackMatch) continue;

            highlights.push({
                ...fallbackMatch,
                normalizedKeyword,
                isFound: foundSet.has(normalizedKeyword),
            });
            cursor = fallbackMatch.end;
        }

        if (highlights.length === 0) {
            return escapeHtml(rawText);
        }

        highlights.sort((left, right) => left.start - right.start);
        let html = "";
        let lastIndex = 0;

        for (const highlight of highlights) {
            if (highlight.start > lastIndex) {
                html += escapeHtml(rawText.slice(lastIndex, highlight.start));
            }
            const className = highlight.isFound
                ? "rounded-md border border-success/30 bg-success-light/35 px-1 py-0.5 font-semibold text-success-darker"
                : "rounded-md border border-error/30 bg-error-light/30 px-1 py-0.5 font-semibold text-error-darker";
            html += `<span class="${className}">${escapeHtml(rawText.slice(highlight.start, highlight.end))}</span>`;
            lastIndex = highlight.end;
        }

        if (lastIndex < rawText.length) {
            html += escapeHtml(rawText.slice(lastIndex));
        }

        return html;
    }

    // Result Display Helper

    function normalizeSequenceEvaluationMessage(messageText, detailsObj) {
        if (!messageText || !detailsObj || detailsObj.levels_order_correct !== true) {
            return messageText;
        }

        const totalLevelsRaw =
            Number(detailsObj.total_levels) ||
            (Array.isArray(detailsObj.correct_levels_data) ? detailsObj.correct_levels_data.length : 0);
        const totalLevels = Number.isFinite(totalLevelsRaw) && totalLevelsRaw > 0 ? totalLevelsRaw : 0;
        if (!totalLevels) {
            return messageText;
        }

        return messageText.replace(
            /(\()(\d+)\/(\d+)(\s+уровней\s+правильно)/u,
            (match, open, shownCount, totalFromText, suffix) => {
                const shown = Number(shownCount);
                const total = Number(totalFromText);
                if (!Number.isFinite(shown) || !Number.isFinite(total)) {
                    return match;
                }
                if (shown === total && total === totalLevels) {
                    return match;
                }
                return `${open}${totalLevels}/${totalLevels}${suffix}`;
            }
        );
    }

    function getHistorySlotMeta(slotIdx) {
        const idx = Number(slotIdx);
        const titles = (typeof SessionState !== "undefined" && SessionState && SessionState.historyTitles)
            ? SessionState.historyTitles
            : {};
        const verdictsMap = (typeof SessionState !== "undefined" && SessionState && SessionState.progressVerdicts)
            ? SessionState.progressVerdicts
            : {};
        const metaList = (typeof SessionState !== "undefined" && SessionState && Array.isArray(SessionState.historyMeta))
            ? SessionState.historyMeta
            : [];
        const serverMeta = metaList.find((item) => item && Number(item.index) === idx) || null;
        const verdict = (serverMeta && serverMeta.verdict) || verdictsMap[idx] || null;
        const reviewable = serverMeta
            ? (serverMeta.reviewable === true && serverMeta.verdict === "ok")
            : verdict === "ok";
        const fallbackTitle = wt("s1.history_task_fallback", "Задание #{num}").replace("{num}", String(idx + 1));
        const title = String(titles[idx] || (serverMeta && serverMeta.title) || fallbackTitle).trim();
        return { index: idx, verdict, reviewable, title };
    }

    function closeHistoryPopover() {
        const pop = document.getElementById("s1-history-popover");
        if (!pop) return;
        pop.classList.add("hidden");
        pop.setAttribute("hidden", "hidden");
    }

    function renderHistoryPopover(activeTotal, activeIdx) {
        const pop = document.getElementById("s1-history-popover");
        if (!pop) return;
        pop.innerHTML = "";

        const header = document.createElement("div");
        header.className = "s1-history-popover-header";
        const titleEl = document.createElement("span");
        titleEl.textContent = wt("s1.history_list_title", "Пройденные задания");
        const countEl = document.createElement("span");
        countEl.textContent = `${Math.max(0, activeIdx)}/${Math.max(0, activeTotal)}`;
        header.appendChild(titleEl);
        header.appendChild(countEl);
        pop.appendChild(header);

        const list = document.createElement("div");
        list.className = "s1-history-popover-list";

        const isReview = Boolean(typeof SessionState !== "undefined" && SessionState && SessionState.historyReviewMode);
        const reviewIdx = isReview ? Number(SessionState.historyReviewIndex) : null;

        if (activeIdx <= 0) {
            const empty = document.createElement("div");
            empty.className = "px-2 py-3 text-xs text-text-secondary";
            empty.textContent = wt("s1.history_list_empty", "Пока нет пройденных заданий");
            list.appendChild(empty);
        } else {
            for (let i = 0; i < activeIdx; i += 1) {
                const info = getHistorySlotMeta(i);
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "s1-history-popover-item";
                btn.setAttribute("data-reviewable", info.reviewable ? "true" : "false");
                btn.setAttribute("data-history-index", String(i));
                if (isReview && reviewIdx === i) {
                    btn.setAttribute("data-reviewing", "true");
                }
                btn.disabled = !info.reviewable;
                btn.title = info.reviewable
                    ? `#${i + 1} · ${info.title}`
                    : wt("s1.history_locked_hint", "Доступно только для верно решённых заданий");

                const dot = document.createElement("span");
                dot.className = "s1-history-dot";
                if (info.verdict) dot.setAttribute("data-verdict", info.verdict);

                const num = document.createElement("span");
                num.style.fontWeight = "700";
                num.style.flexShrink = "0";
                num.textContent = `#${i + 1}`;

                const label = document.createElement("span");
                label.className = "truncate";
                label.style.flex = "1 1 auto";
                label.style.minWidth = "0";
                label.textContent = info.title;

                btn.appendChild(dot);
                btn.appendChild(num);
                btn.appendChild(label);
                if (!info.reviewable) {
                    const lock = document.createElement("span");
                    lock.className = "material-symbols-outlined text-[14px] text-text-secondary shrink-0";
                    lock.setAttribute("aria-hidden", "true");
                    lock.textContent = "lock";
                    btn.appendChild(lock);
                }

                btn.addEventListener("click", (ev) => {
                    ev.stopPropagation();
                    if (!info.reviewable) return;
                    closeHistoryPopover();
                    if (typeof window !== "undefined" && window.SessionControls && typeof window.SessionControls.enterHistoryReview === "function") {
                        void window.SessionControls.enterHistoryReview(i);
                    }
                });
                list.appendChild(btn);
            }
        }
        pop.appendChild(list);
    }

    function bindHistoryPopoverDismiss() {
        if (typeof document === "undefined" || document._s1HistoryPopoverBound) return;
        document._s1HistoryPopoverBound = true;
        document.addEventListener("click", (ev) => {
            const pop = document.getElementById("s1-history-popover");
            const track = document.getElementById("progress-track");
            if (!pop || pop.classList.contains("hidden")) return;
            if (pop.contains(ev.target) || (track && track.contains(ev.target))) return;
            closeHistoryPopover();
        });
        document.addEventListener("keydown", (ev) => {
            if (ev.key === "Escape") closeHistoryPopover();
        });
    }

    function updateHistoryReviewBanner() {
        const banner = document.getElementById("s1-history-review-banner");
        const bannerText = document.getElementById("s1-history-review-banner-text");
        const returnBtn = document.getElementById("s1-history-return-btn");
        const returnBtnText = document.getElementById("s1-history-return-btn-text");
        if (!banner) return;

        const isReview = Boolean(typeof SessionState !== "undefined" && SessionState && SessionState.historyReviewMode);
        if (!isReview) {
            banner.classList.add("hidden");
            return;
        }
        const reviewIdx = Number(SessionState.historyReviewIndex || 0);
        const activeSnapTask = SessionState.activeTaskSnapshot && SessionState.activeTaskSnapshot.task;
        const activeIdx = activeSnapTask && activeSnapTask.queue && Number.isInteger(activeSnapTask.queue.index)
            ? activeSnapTask.queue.index
            : 0;

        if (bannerText) {
            bannerText.textContent = wt("s1.history_review_banner", "Просмотр пройденного задания #{num}")
                .replace("{num}", String(reviewIdx + 1));
        }
        if (returnBtnText) {
            returnBtnText.textContent = wt("s1.history_return_btn", "К текущему (#{num})")
                .replace("{num}", String(activeIdx + 1));
        }
        if (returnBtn && !returnBtn._s1Bound) {
            returnBtn._s1Bound = true;
            returnBtn.addEventListener("click", () => {
                if (typeof window !== "undefined" && window.SessionControls && typeof window.SessionControls.exitHistoryReview === "function") {
                    window.SessionControls.exitHistoryReview();
                }
            });
        }
        banner.classList.remove("hidden");
    }

    function syncSegmentedProgressTrack(opts) {
        const track = document.getElementById("progress-track");
        if (!track) return;
        const isReviewMode = Boolean(typeof SessionState !== "undefined" && SessionState && SessionState.historyReviewMode);
        const activeSnapTask = isReviewMode && SessionState.activeTaskSnapshot && SessionState.activeTaskSnapshot.task
            ? SessionState.activeTaskSnapshot.task
            : null;

        const task = activeSnapTask || (opts && opts.task) || null;
        const total = Number(activeSnapTask && activeSnapTask.queue ? activeSnapTask.queue.total : (opts && opts.total)) || 0;
        const index = Number(activeSnapTask && activeSnapTask.queue ? activeSnapTask.queue.index : (opts && opts.index));
        const safeIndex = Number.isFinite(index) && index >= 0 ? Math.floor(index) : 0;
        const checked = isReviewMode
            ? Boolean(SessionState.activeTaskSnapshot && SessionState.activeTaskSnapshot.currentTaskChecked)
            : Boolean(opts && opts.checked);
        const verdict = isReviewMode
            ? null
            : (opts && (opts.verdict === "ok" || opts.verdict === "fail") ? opts.verdict : null);
        const pendingJudgement = isReviewMode
            ? Boolean(SessionState.activeTaskSnapshot && SessionState.activeTaskSnapshot.pendingManualJudgement)
            : Boolean(opts && opts.pendingJudgement);
        const isWarmup = Boolean(task && task.is_warmup);
        const reviewIndex = isReviewMode ? Number(SessionState.historyReviewIndex) : null;

        if (typeof SessionState !== "undefined" && SessionState && !isReviewMode) {
            if (!SessionState.historyTitles || typeof SessionState.historyTitles !== "object") {
                SessionState.historyTitles = {};
            }
            const curTitle = String((task && (task.task_name || (task.task_data && (task.task_data.name || task.task_data.title)))) || "").trim();
            if (curTitle) {
                SessionState.historyTitles[safeIndex] = curTitle;
            }
            if (task && task.queue && Array.isArray(task.queue.history_meta)) {
                SessionState.historyMeta = task.queue.history_meta;
            }
        }

        // Fallback to standard continuous #progress-bar for single-task or ultra-long (>48) sessions
        if (total <= 1 || total > 48) {
            track.classList.remove("has-segments");
            const existing = track.querySelector("#progress-segments");
            if (existing) existing.remove();
            if (total > 48) {
                track.classList.add("has-history-popover");
                track.setAttribute("role", "button");
                track.setAttribute("tabindex", "0");
                track.setAttribute("title", wt("s1.history_open_list_title", "Открыть список пройденных заданий"));
                bindHistoryPopoverDismiss();
                if (!track._s1PopoverBound) {
                    track._s1PopoverBound = true;
                    const togglePop = (ev) => {
                        if (!track.classList.contains("has-history-popover")) return;
                        if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
                        const pop = document.getElementById("s1-history-popover");
                        if (!pop) return;
                        const willOpen = pop.classList.contains("hidden");
                        if (willOpen) {
                            const curTask = (SessionState && SessionState.historyReviewMode && SessionState.activeTaskSnapshot)
                                ? SessionState.activeTaskSnapshot.task
                                : (SessionState && SessionState.currentTask);
                            const curTot = Number(curTask && curTask.queue ? curTask.queue.total : total) || 0;
                            const curIdx = Number(curTask && curTask.queue ? curTask.queue.index : safeIndex) || 0;
                            renderHistoryPopover(curTot, curIdx);
                            pop.classList.remove("hidden");
                            pop.removeAttribute("hidden");
                        } else {
                            closeHistoryPopover();
                        }
                    };
                    track.addEventListener("click", togglePop);
                    track.addEventListener("keydown", (ev) => {
                        if (ev.key === "Enter" || ev.key === " ") {
                            ev.preventDefault();
                            togglePop(ev);
                        }
                    });
                }
            } else {
                track.classList.remove("has-history-popover");
                track.removeAttribute("role");
                track.removeAttribute("tabindex");
                closeHistoryPopover();
            }
            return;
        }

        track.classList.remove("has-history-popover");
        track.removeAttribute("role");
        track.removeAttribute("tabindex");
        closeHistoryPopover();

        if (typeof SessionState !== "undefined" && SessionState) {
            const iterKey = [
                SessionState.sessionId || "",
                task && task.iteration != null ? task.iteration : "",
                task && task.part_index != null ? task.part_index : "",
                isWarmup ? "w" : "m"
            ].join("|");
            if (SessionState.progressSegmentKey !== iterKey) {
                SessionState.progressSegmentKey = iterKey;
                SessionState.progressVerdicts = {};
            }
            if (!SessionState.progressVerdicts || typeof SessionState.progressVerdicts !== "object") {
                SessionState.progressVerdicts = {};
            }
            const serverVerdicts = task && task.queue && Array.isArray(task.queue.verdicts)
                ? task.queue.verdicts
                : null;
            if (serverVerdicts) {
                for (let i = 0; i < serverVerdicts.length; i += 1) {
                    const sv = serverVerdicts[i];
                    if ((sv === "ok" || sv === "fail") && !SessionState.progressVerdicts[i]) {
                        SessionState.progressVerdicts[i] = sv;
                    }
                }
            }
            if (!isReviewMode && checked && verdict) {
                SessionState.progressVerdicts[safeIndex] = verdict;
            }
        }

        const verdictsMap = (typeof SessionState !== "undefined" && SessionState && SessionState.progressVerdicts)
            ? SessionState.progressVerdicts
            : {};

        track.classList.add("has-segments");
        let segContainer = track.querySelector("#progress-segments");
        if (!segContainer) {
            segContainer = document.createElement("div");
            segContainer.id = "progress-segments";
            segContainer.className = "s1-progress-segments";
            track.appendChild(segContainer);
        }
        if (!segContainer._s1HistoryBound) {
            segContainer._s1HistoryBound = true;
            const handleActivate = (target) => {
                const segEl = target && typeof target.closest === "function" ? target.closest(".s1-progress-seg") : null;
                if (!segEl) return;
                if (segEl.getAttribute("data-seg-return-current") === "true") {
                    if (typeof window !== "undefined" && window.SessionControls && typeof window.SessionControls.exitHistoryReview === "function") {
                        window.SessionControls.exitHistoryReview();
                    }
                    return;
                }
                if (segEl.getAttribute("data-seg-reviewable") !== "true") return;
                const slotIdx = Number(segEl.getAttribute("data-seg-index"));
                if (!Number.isInteger(slotIdx) || slotIdx < 0) return;
                if (typeof window !== "undefined" && window.SessionControls && typeof window.SessionControls.enterHistoryReview === "function") {
                    void window.SessionControls.enterHistoryReview(slotIdx);
                }
            };
            segContainer.addEventListener("click", (ev) => handleActivate(ev.target));
            segContainer.addEventListener("keydown", (ev) => {
                if (ev.key === "Enter" || ev.key === " ") {
                    const segEl = ev.target && typeof ev.target.closest === "function" ? ev.target.closest(".s1-progress-seg") : null;
                    if (
                        segEl &&
                        (segEl.getAttribute("data-seg-reviewable") === "true" ||
                            segEl.getAttribute("data-seg-return-current") === "true")
                    ) {
                        ev.preventDefault();
                        handleActivate(segEl);
                    }
                }
            });
        }

        const existingSegs = segContainer.children;
        if (existingSegs.length !== total) {
            segContainer.innerHTML = "";
            for (let i = 0; i < total; i += 1) {
                const seg = document.createElement("span");
                seg.className = "s1-progress-seg";
                seg.setAttribute("data-seg-index", String(i));
                segContainer.appendChild(seg);
            }
        }

        for (let i = 0; i < total; i += 1) {
            const seg = segContainer.children[i];
            if (!seg) continue;
            let stateName = "upcoming";
            if (i < safeIndex) {
                stateName = verdictsMap[i] || (isWarmup ? "warmup" : "done");
                const info = getHistorySlotMeta(i);
                seg.removeAttribute("data-seg-return-current");
                if (info.reviewable) {
                    seg.setAttribute("data-seg-reviewable", "true");
                    seg.setAttribute("role", "button");
                    seg.setAttribute("tabindex", "0");
                    seg.setAttribute("title", info.title);
                    seg.setAttribute("aria-label", info.title);
                } else {
                    seg.setAttribute("data-seg-reviewable", "false");
                    seg.removeAttribute("role");
                    seg.removeAttribute("tabindex");
                    seg.setAttribute("title", wt("s1.history_locked_hint", "Доступно только для верно решённых заданий"));
                    seg.removeAttribute("aria-label");
                }
            } else {
                seg.removeAttribute("data-seg-reviewable");
                seg.removeAttribute("data-seg-return-current");
                seg.removeAttribute("role");
                seg.removeAttribute("tabindex");
                seg.removeAttribute("title");
                seg.removeAttribute("aria-label");
                if (i === safeIndex) {
                    if (pendingJudgement) {
                        stateName = "pending";
                    } else if (checked && verdict) {
                        stateName = verdict;
                    } else {
                        stateName = isWarmup ? "warmup" : "current";
                    }
                    if (isReviewMode) {
                        const activeTitle = getHistorySlotMeta(i).title;
                        const returnLabel = wt("s1.history_return_segment_title", "Вернуться к текущему: {title}")
                            .replace("{title}", activeTitle);
                        seg.setAttribute("data-seg-return-current", "true");
                        seg.setAttribute("role", "button");
                        seg.setAttribute("tabindex", "0");
                        seg.setAttribute("title", returnLabel);
                        seg.setAttribute("aria-label", returnLabel);
                    }
                }
            }
            seg.setAttribute("data-seg-state", stateName);
            if (isReviewMode && reviewIndex === i) {
                seg.setAttribute("data-seg-reviewing", "true");
            } else {
                seg.removeAttribute("data-seg-reviewing");
            }
        }
    }

    function showEvaluationResult(result) {
        function buildToleranceExplanation(candidate) {
            if (!candidate || typeof candidate !== "object") return "";

            const toleranceType =
                candidate.tolerance_type != null
                    ? String(candidate.tolerance_type).trim().toLowerCase()
                    : "";
            const rawKinds = Array.isArray(candidate.normalization_kinds)
                ? candidate.normalization_kinds
                : [];
            const kindLabels = [];
            rawKinds.forEach((kind) => {
                const key = String(kind || "").trim().toLowerCase();
                const labelMap = { layout: wt('s1.norm_layout', 'раскладки'), yo: wt('s1.norm_yo', 'е/ё'), y_i: wt('s1.norm_y_i', 'ы/і') };
                const label = labelMap[key];
                if (label && !kindLabels.includes(label)) kindLabels.push(label);
            });
            const normalizedSuffix = kindLabels.length
                ? kindLabels.length === 1
                    ? kindLabels[0]
                    : kindLabels.length === 2
                        ? `${kindLabels[0]}${wt('s1.and_conjunction', ' и ')}${kindLabels[1]}`
                        : `${kindLabels.slice(0, -1).join(", ")}${wt('s1.and_conjunction', ' и ')}${kindLabels[kindLabels.length - 1]}`
                : wt('s1.norm_text', 'текста');

            if (toleranceType === "typo") return wt('s1.tolerance_typo', 'Ответ засчитан с учетом опечатки.');
            if (toleranceType === "ending") return wt('s1.tolerance_ending', 'Ответ засчитан с учетом формы слова.');
            if (toleranceType === "both") return wt('s1.tolerance_both', 'Ответ засчитан с учетом формы слова и опечатки.');
            if (toleranceType === "normalized") return wt('s1.tolerance_normalized', 'Ответ засчитан после нормализации {suffix}.').replace('{suffix}', normalizedSuffix);

            if (candidate.tolerance_explanation != null) {
                const direct = String(candidate.tolerance_explanation).trim();
                if (direct) {
                    if (/раскладки/.test(direct)) {
                        return wt('s1.tolerance_normalized', 'Ответ засчитан после нормализации {suffix}.').replace('{suffix}', wt('s1.norm_layout', 'раскладки'));
                    }
                    if (/е\/ё/.test(direct)) {
                        return wt('s1.tolerance_normalized', 'Ответ засчитан после нормализации {suffix}.').replace('{suffix}', wt('s1.norm_yo', 'е/ё'));
                    }
                    if (/опечатки/.test(direct) && /формы/.test(direct)) {
                        return wt('s1.tolerance_both', 'Ответ засчитан с учетом формы слова и опечатки.');
                    }
                    if (/опечатки/.test(direct)) {
                        return wt('s1.tolerance_typo', 'Ответ засчитан с учетом опечатки.');
                    }
                    if (/формы слова/.test(direct)) {
                        return wt('s1.tolerance_ending', 'Ответ засчитан с учетом формы слова.');
                    }
                    return direct;
                }
            }
            return "";
        }

        function extractToleranceExplanation(detailsObj) {
            if (!detailsObj || typeof detailsObj !== "object") return "";
            const candidates = [
                detailsObj,
                detailsObj.label,
                detailsObj.labels,
                detailsObj.level_names,
                detailsObj.block_names,
            ];
            for (const candidate of candidates) {
                const explanation = buildToleranceExplanation(candidate);
                if (explanation) return explanation;
            }
            return "";
        }

        const box = document.getElementById("result-box");
        const inner = document.getElementById("result-inner");
        const header = document.getElementById("result-header");
        const iconWrap = document.getElementById("result-icon-wrap");
        const icon = document.getElementById("result-icon");
        const title = document.getElementById("result-title");
        const msg = document.getElementById("result-message");
        const details = document.getElementById("result-details");
        const keywordsBox = document.getElementById("result-keywords");
        const userAnswerBox = document.getElementById("result-user-answer");
        const decisionContext = document.getElementById("result-decision-context");
        const decisionActions = document.getElementById("result-decision-actions");
        const decisionAcceptBtn = document.getElementById("result-decision-accept");
        const decisionRejectBtn = document.getElementById("result-decision-reject");
        const referenceWrap = document.getElementById("result-reference");
        const referenceText = document.getElementById("result-reference-text");
        const referenceTitle = document.getElementById("result-reference-title");
        const referenceCard = document.getElementById("result-reference-card");



        if (!result) {
            if (box) box.classList.add("hidden");
            const verdictPill = document.getElementById("toolbar-verdict-pill");
            if (verdictPill) {
                verdictPill.className = "hidden";
            }
            const retryCue = document.getElementById("toolbar-retry-cue");
            if (retryCue) {
                retryCue.className = "hidden";
                const cueText = retryCue.querySelector(".retry-cue-text");
                if (cueText) cueText.textContent = "";
            }
            const doneBar = document.getElementById("progress-bar");
            if (doneBar) {
                doneBar.removeAttribute("data-verdict");
            }
            if (title) title.textContent = "";
            if (icon) icon.textContent = "";
            if (msg) msg.textContent = "";
            if (details) details.textContent = "";
            resetExtendedResultBlocks({
                keywordsBox,
                userAnswerBox,
                decisionContext,
                decisionActions,
                decisionAcceptBtn,
                decisionRejectBtn,
                referenceWrap,
                referenceText,
                referenceTitle
            });
            if (inner) inner.className = "flex flex-col rounded-lg border border-border-strong bg-surface-2 dark:bg-surface-2 overflow-hidden";
            syncActionBarHost();
        syncActionBarVisibilitySafe();
            return;
        }

        if (box) {
            box.classList.add("hidden");
        }

        const checkBtn = document.getElementById("check-answer-btn");
        if (checkBtn) {
            checkBtn.disabled = true;
            checkBtn.classList.add("hidden");
        }

        const detailsObj = result && result.details && typeof result.details === "object" ? result.details : null;
        const pendingUserJudgement = !!(detailsObj && detailsObj.requires_user_judgement === true);
        const success = result.success === true;

        if (SessionState) {
            SessionState.currentTaskChecked = !pendingUserJudgement;
            SessionState.currentEvaluationResult = result;
            SessionState.pendingManualJudgement = pendingUserJudgement;
            const doneBar = document.getElementById("progress-bar");
            if (doneBar && !SessionState.historyReviewMode) {
                if (pendingUserJudgement) {
                    doneBar.removeAttribute("data-verdict");
                } else {
                    doneBar.setAttribute("data-verdict", success ? "success" : "fail");
                }
            }
            if (SessionState.currentTask && !SessionState.historyReviewMode) {
                const idx = SessionState.currentTask.queue?.index ?? SessionState.currentTaskIndex ?? SessionState.currentTask.index ?? 0;
                const tot = SessionState.currentTask.queue?.total ?? SessionState.totalTasks ?? SessionState.currentTask.total ?? 0;
                if (!pendingUserJudgement && doneBar && tot > 0) {
                    doneBar.style.width = `${Math.min(100, ((idx + 1) / tot) * 100)}%`;
                }
                syncSegmentedProgressTrack({
                    task: SessionState.currentTask,
                    total: tot,
                    index: idx,
                    checked: !pendingUserJudgement,
                    verdict: pendingUserJudgement ? null : (success ? "ok" : "fail"),
                    pendingJudgement: pendingUserJudgement
                });
            }
        }
        if (typeof UIHelpers !== "undefined" && typeof UIHelpers.setCanGoNext === "function") {
            UIHelpers.setCanGoNext(!pendingUserJudgement);
        }

        function extractMultiQuestionTestScore(candidate) {
            if (!candidate || typeof candidate !== "object") return null;
            const totalNum = Number(candidate.total_questions);
            const correctNum = Number(candidate.correct_count);
            if (Number.isFinite(totalNum) && totalNum > 1 && Number.isFinite(correctNum)) {
                return { correct: Math.max(0, Math.round(correctNum)), total: Math.round(totalNum) };
            }
            if (Array.isArray(candidate.question_results) && candidate.question_results.length > 1) {
                const correct = candidate.question_results.filter(
                    (item) => item && (item.is_correct === true || item.correct === true || item.status === "correct")
                ).length;
                return { correct, total: candidate.question_results.length };
            }
            const perQ = candidate.per_question_ui || candidate.per_question;
            if (perQ && typeof perQ === "object" && !Array.isArray(perQ)) {
                const entries = Object.values(perQ);
                if (entries.length > 1) {
                    const correct = entries.filter(
                        (v) => v && (v.status === "correct" || v.is_correct === true || v.correct === true)
                    ).length;
                    return { correct, total: entries.length };
                }
            }
            return null;
        }

        const verdictPill = document.getElementById("toolbar-verdict-pill");
        if (verdictPill) {
            const pillIcon = verdictPill.querySelector(".verdict-icon");
            const pillText = verdictPill.querySelector(".verdict-text");
            const currentTaskType = typeof SessionState !== "undefined" && SessionState && SessionState.currentTask
                ? pickEffectiveTaskType(SessionState.currentTask)
                : null;
            const multiTestScore = (!pendingUserJudgement && (currentTaskType === "test" || extractMultiQuestionTestScore(detailsObj)))
                ? extractMultiQuestionTestScore(detailsObj)
                : null;
            verdictPill.className = "s1-feedback-enter flex items-center gap-1.5 text-xs font-semibold transition-colors duration-150 ";
            verdictPill.setAttribute("role", "status");
            if (pendingUserJudgement) {
                if (currentTaskType === "open_answer") {
                    verdictPill.className = "hidden";
                } else {
                    verdictPill.className += "text-amber-800 dark:text-amber-300";
                    if (pillIcon) pillIcon.textContent = "help";
                    if (pillText) pillText.textContent = wt("s1.verdict_pending_pill", "Требуется оценка");
                }
            } else if (multiTestScore && multiTestScore.total > 1) {
                if (success) {
                    verdictPill.className += "text-emerald-700 dark:text-emerald-400";
                    if (pillIcon) pillIcon.textContent = "check_circle";
                    if (pillText) {
                        pillText.textContent = wt("s1.verdict_test_passed_score", "Тест: {correct} из {total} верно")
                            .replace("{correct}", multiTestScore.correct)
                            .replace("{total}", multiTestScore.total);
                    }
                } else {
                    const isPartialTest = multiTestScore.correct > 0;
                    verdictPill.className += isPartialTest
                        ? "text-amber-800 dark:text-amber-300"
                        : "text-rose-700 dark:text-rose-400";
                    if (pillIcon) pillIcon.textContent = isPartialTest ? "info" : "cancel";
                    if (pillText) {
                        pillText.textContent = wt("s1.verdict_test_score", "Тест: {correct} из {total} верно")
                            .replace("{correct}", multiTestScore.correct)
                            .replace("{total}", multiTestScore.total);
                    }
                }
            } else if (success) {
                verdictPill.className += "text-emerald-700 dark:text-emerald-400";
                if (pillIcon) pillIcon.textContent = "check_circle";
                if (pillText) pillText.textContent = wt("s1.verdict_success_pill", "Верно");
            } else {
                const ilOk = currentTaskType === "image_labeling" && detailsObj ? Number(detailsObj.correct_count) : NaN;
                const ilTot = currentTaskType === "image_labeling" && detailsObj ? Number(detailsObj.total_count) : NaN;
                const seqOkRaw = detailsObj ? (detailsObj.total_correct_blocks ?? detailsObj.correct_blocks_count ?? detailsObj.correct_count) : null;
                const seqTotRaw = detailsObj ? (detailsObj.total_blocks_in_levels ?? detailsObj.total_blocks ?? detailsObj.total_count) : null;
                const seqOk = currentTaskType === "sequence_assembly" && seqOkRaw != null ? Number(seqOkRaw) : NaN;
                const seqTot = currentTaskType === "sequence_assembly" && seqTotRaw != null ? Number(seqTotRaw) : NaN;
                const oaMultiArr =
                    currentTaskType === "open_answer" && detailsObj && Array.isArray(detailsObj.question_results)
                        ? detailsObj.question_results
                        : currentTaskType === "open_answer" && detailsObj && detailsObj.questions && typeof detailsObj.questions === "object"
                          ? Object.values(detailsObj.questions)
                          : null;
                const oaPartial =
                    currentTaskType === "open_answer" &&
                    detailsObj &&
                    ((Array.isArray(detailsObj.found_keywords) &&
                        Array.isArray(detailsObj.missing_keywords) &&
                        detailsObj.found_keywords.length > 0 &&
                        detailsObj.missing_keywords.length > 0) ||
                        (Array.isArray(oaMultiArr) &&
                            oaMultiArr.some((qr) => qr && qr.success) &&
                            oaMultiArr.some((qr) => qr && !qr.success)) ||
                        (Number(result && result.score) > 0 && Number(result && result.score) < 1));

                let clickLabelCorrect = NaN;
                let clickLabelTotal = NaN;
                let clickFoundTargets = NaN;
                let clickTotalTargets = NaN;
                if (currentTaskType === "click" && detailsObj) {
                    const labelResultsArr = Array.isArray(detailsObj.label_results)
                        ? detailsObj.label_results
                        : (detailsObj.labels && Array.isArray(detailsObj.labels.label_results) ? detailsObj.labels.label_results : null);
                    if (labelResultsArr && labelResultsArr.length > 0) {
                        clickLabelTotal = labelResultsArr.length;
                        clickLabelCorrect = labelResultsArr.filter((l) => l && (l.is_correct === true || l.status === "correct" || l.status === "matched" || l.status === "exact" || l.status === "typo")).length;
                    } else if (detailsObj.labels && (Array.isArray(detailsObj.labels.matched_labels) || Array.isArray(detailsObj.labels.unmatched_labels))) {
                        const mCount = Array.isArray(detailsObj.labels.matched_labels) ? detailsObj.labels.matched_labels.length : 0;
                        const uCount = Array.isArray(detailsObj.labels.unmatched_labels) ? detailsObj.labels.unmatched_labels.length : 0;
                        if (mCount + uCount > 0) {
                            clickLabelCorrect = mCount;
                            clickLabelTotal = mCount + uCount;
                        }
                    }
                    clickFoundTargets = Array.isArray(detailsObj.found_targets)
                        ? detailsObj.found_targets.length
                        : Number(detailsObj.found_count);
                    clickTotalTargets = Number(detailsObj.total_targets ?? detailsObj.expected_count ?? detailsObj.total_count);
                }
                const clickLabelsPartial = Number.isFinite(clickLabelCorrect) && Number.isFinite(clickLabelTotal) && clickLabelTotal > 1 && clickLabelCorrect > 0 && clickLabelCorrect < clickLabelTotal;
                const clickTargetsPartial = Number.isFinite(clickFoundTargets) && Number.isFinite(clickTotalTargets) && clickTotalTargets > 1 && clickFoundTargets > 0 && clickFoundTargets < clickTotalTargets;
                const clickFoundTargetsMissedLabels = Number.isFinite(clickLabelTotal) && clickLabelTotal > 0 && Number.isFinite(clickFoundTargets) && clickFoundTargets > 0 && clickLabelCorrect === 0;

                if (Number.isFinite(ilOk) && Number.isFinite(ilTot) && ilOk > 0 && ilTot > 1 && ilOk < ilTot) {
                    verdictPill.className += "text-amber-800 dark:text-amber-300";
                    if (pillIcon) pillIcon.textContent = "info";
                    if (pillText) {
                        pillText.textContent = wt("s1.verdict_labels_score", "Метки: {correct} из {total} верно")
                            .replace("{correct}", Math.round(ilOk))
                            .replace("{total}", Math.round(ilTot));
                    }
                } else if (Number.isFinite(seqOk) && Number.isFinite(seqTot) && seqOk > 0 && seqTot > 1 && seqOk < seqTot) {
                    verdictPill.className += "text-amber-800 dark:text-amber-300";
                    if (pillIcon) pillIcon.textContent = "info";
                    if (pillText) {
                        pillText.textContent = wt("s1.verdict_sequence_score", "Верно: {correct} из {total}")
                            .replace("{correct}", Math.round(seqOk))
                            .replace("{total}", Math.round(seqTot));
                    }
                } else if (clickLabelsPartial) {
                    verdictPill.className += "text-amber-800 dark:text-amber-300";
                    if (pillIcon) pillIcon.textContent = "info";
                    if (pillText) {
                        if (Number.isFinite(clickFoundTargets) && Number.isFinite(clickTotalTargets) && clickTotalTargets > 0) {
                            pillText.textContent = wt("s1.verdict_click_combined_partial", "Цели: {found}/{total} · Названия: {correct}/{labelTotal}")
                                .replace("{found}", Math.round(clickFoundTargets))
                                .replace("{total}", Math.round(clickTotalTargets))
                                .replace("{correct}", Math.round(clickLabelCorrect))
                                .replace("{labelTotal}", Math.round(clickLabelTotal));
                        } else {
                            pillText.textContent = wt("s1.verdict_click_labels_score", "Названия: {correct} из {total} верно")
                                .replace("{correct}", Math.round(clickLabelCorrect))
                                .replace("{total}", Math.round(clickLabelTotal));
                        }
                    }
                } else if (clickTargetsPartial) {
                    verdictPill.className += "text-amber-800 dark:text-amber-300";
                    if (pillIcon) pillIcon.textContent = "info";
                    if (pillText) {
                        pillText.textContent = wt("s1.verdict_click_targets_score", "Цели: {correct} из {total} найдено")
                            .replace("{correct}", Math.round(clickFoundTargets))
                            .replace("{total}", Math.round(clickTotalTargets));
                    }
                } else if (oaPartial || clickFoundTargetsMissedLabels) {
                    verdictPill.className += "text-amber-800 dark:text-amber-300";
                    if (pillIcon) pillIcon.textContent = "info";
                    if (pillText) pillText.textContent = wt("s1.verdict_partial_pill", "Частично верно");
                } else {
                    verdictPill.className += "text-rose-700 dark:text-rose-400";
                    if (pillIcon) pillIcon.textContent = "cancel";
                    if (pillText) pillText.textContent = wt("s1.verdict_fail_pill", "Неверно");
                }
            }
        }
        const retryCue = document.getElementById("toolbar-retry-cue");
        if (retryCue) {
            const scheduled = !pendingUserJudgement && !!(detailsObj && detailsObj.smart_retry && detailsObj.smart_retry.scheduled === true);
            const cueText = retryCue.querySelector(".retry-cue-text");
            if (scheduled) {
                retryCue.className = "pointer-events-auto s1-feedback-enter flex items-center gap-1.5 text-xs font-semibold text-text-secondary dark:text-text-muted";
                if (cueText) {
                    cueText.textContent = wt("s1.smart_retry_scheduled_cue", "Вернёмся к этому заданию позже в этой сессии");
                }
            } else {
                retryCue.className = "hidden";
                if (cueText) cueText.textContent = "";
            }
        }
        syncActionBarHost();
        syncActionBarVisibilitySafe();
        if (inner) {
            inner.className =
                "flex flex-col rounded-xl border-l-4 border overflow-hidden shadow-sm " +
                (pendingUserJudgement
                    ? "border-l-warning border-border-strong bg-surface-2"
                    : success
                        ? "border-l-success border-border-strong bg-surface-2"
                        : "border-l-error border-border-strong bg-surface-2");
        }

        if (header) {
            header.className =
                "flex items-center gap-3 px-5 py-3.5 border-b border-border-subtle " +
                (pendingUserJudgement
                    ? "bg-warning-lighter"
                    : success
                        ? "bg-success-light/30"
                        : "bg-error-light/30");
        }

        if (iconWrap) {
            iconWrap.className =
                "flex items-center justify-center size-9 rounded-full shrink-0 border border-border-strong " +
                (pendingUserJudgement
                    ? "bg-surface-1 text-warning-dark"
                    : success
                        ? "bg-surface-1 text-success-dark"
                        : "bg-surface-1 text-error-dark");
        }

        // Animated SVG icons via SuccessEffects
        if (pendingUserJudgement && iconWrap) {
            if (typeof iconWrap.replaceChildren === "function") {
                iconWrap.replaceChildren();
            } else {
                iconWrap.textContent = "";
            }
            const pendingIcon = icon || document.createElement("span");
            pendingIcon.id = pendingIcon.id || "result-icon";
            pendingIcon.className = "material-symbols-outlined text-[20px]";
            pendingIcon.textContent = "help";
            iconWrap.appendChild(pendingIcon);
        } else if (typeof SuccessEffects !== 'undefined' && iconWrap) {
            if (success) {
                SuccessEffects.renderAnimatedCheckmark(iconWrap);
            } else {
                SuccessEffects.renderAnimatedCross(iconWrap);
            }
        } else if (icon) {
            icon.textContent = pendingUserJudgement ? "help" : success ? "check" : "close";
        }

        if (title) {
            title.textContent = pendingUserJudgement
                ? wt('s1.result_pending_judgement', 'Нужно ваше решение')
                : success
                    ? wt('s1.result_accepted', 'Ответ принят')
                    : wt('s1.result_wrong', 'Ответ неверный');
            title.className =
                "text-sm font-bold leading-tight " +
                "text-text-main dark:text-text-on-dark";
        }

        // Streak badge (only on success)
        if (typeof SuccessEffects !== 'undefined' && header) {
            SuccessEffects.renderStreakBadge(
                header,
                !pendingUserJudgement && success ? SuccessEffects.getStreak() : 0
            );
        }

        function translateLabelsMessage(rawLabelsMsg, labelsDetails) {
            if (!rawLabelsMsg && !labelsDetails) return "";
            const msg = String(rawLabelsMsg || "");
            const matched = labelsDetails && Number.isFinite(Number(labelsDetails.matched_count))
                ? Number(labelsDetails.matched_count)
                : (Array.isArray(labelsDetails && labelsDetails.matched_labels) ? labelsDetails.matched_labels.length : null);
            const total = labelsDetails && Number.isFinite(Number(labelsDetails.total_labels))
                ? Number(labelsDetails.total_labels)
                : (Array.isArray(labelsDetails && labelsDetails.matched_labels)
                    ? labelsDetails.matched_labels.length + (Array.isArray(labelsDetails.unmatched_labels) ? labelsDetails.unmatched_labels.length : 0)
                    : null);
            const score = labelsDetails && Number.isFinite(Number(labelsDetails.score))
                ? Number(labelsDetails.score).toFixed(1)
                : null;

            const countMatch = msg.match(/\((\d+)\/(\d+)\)/);
            const mCount = matched != null ? matched : (countMatch ? Number(countMatch[1]) : 0);
            const tCount = total != null ? total : (countMatch ? Number(countMatch[2]) : 0);

            if (/толерантност/.test(msg) || msg.includes("tolerance") || (labelsDetails && (labelsDetails.has_tolerance || labelsDetails.tolerance_type))) {
                return wtf('s1.labels_success_tolerance',
                    `✅ Все названия правильные (${mCount}/${tCount}) ⚠️ (с учетом толерантности)`,
                    { matched_count: mCount, total_labels: tCount });
            }
            if (/Все названия правильные/.test(msg) || msg.includes("All names are correct") || (labelsDetails && labelsDetails.success)) {
                return wtf('s1.labels_success_all',
                    `✅ Все названия правильные (${mCount}/${tCount})`,
                    { matched_count: mCount, total_labels: tCount });
            }
            if (/Верно названо/.test(msg) || msg.includes("Correctly named") || score != null) {
                const sc = score != null ? score : (msg.match(/\(([\d.]+)%\)/) ? msg.match(/\(([\d.]+)%\)/)[1] : "0.0");
                return wtf('s1.labels_fail_score',
                    `❌ Верно названо: ${mCount}/${tCount} (${sc}%)`,
                    { matched_count: mCount, total_labels: tCount, score: sc });
            }
            if (/Не все названия правильные/.test(msg) || msg.includes("Not all names are correct") || (labelsDetails && !labelsDetails.success)) {
                return wtf('s1.labels_fail',
                    `❌ Не все названия правильные (${mCount}/${tCount})`,
                    { matched_count: mCount, total_labels: tCount });
            }
            return msg;
        }

        function translateClickCombinedMessage(msgText, detailsObj, isSuccess) {
            if (!msgText && !detailsObj) return null;
            const text = String(msgText || "");

            // 1. Labels missing
            if (/^click_labels_missing\b/i.test(text) || /Введите названия для найденных областей/i.test(text) || /Enter names for the found areas/i.test(text)) {
                let foundCount = detailsObj && detailsObj.found_count != null ? detailsObj.found_count : null;
                if (foundCount == null) {
                    const m = text.match(/\((\d+)\//);
                    foundCount = m ? m[1] : 0;
                }
                let reqCount = detailsObj && detailsObj.required_correct != null ? detailsObj.required_correct : null;
                if (reqCount == null) {
                    const m = text.match(/\/(\d+)\s*(?:требуется|required)/i);
                    reqCount = m ? m[1] : null;
                }
                let totalCount = detailsObj && detailsObj.total_targets != null ? detailsObj.total_targets : null;
                if (totalCount == null) {
                    const m1 = text.match(/(?:из|of)\s*(\d+)\)/i);
                    const m2 = text.match(/\/(\d+)\)/);
                    totalCount = m1 ? m1[1] : (m2 ? m2[1] : null);
                }

                if (reqCount != null && totalCount != null && reqCount !== totalCount) {
                    return wtf('s1.click_labels_missing_threshold',
                        `❌ Введите названия для найденных областей (${foundCount}/${reqCount} требуется из ${totalCount})`,
                        { found_count: foundCount, required_correct: reqCount, total_count: totalCount });
                }
                if (totalCount != null) {
                    return wtf('s1.click_labels_missing_all',
                        `❌ Введите названия для найденных областей (${foundCount}/${totalCount})`,
                        { found_count: foundCount, total_count: totalCount });
                }
                return wt('s1.click_labels_missing', "❌ Введите названия для найденных областей");
            }

            // 2. Combined message
            const isCombined = /^click_combined/i.test(text) || /Найдено областей:/i.test(text) || /Areas found:/i.test(text);
            if (isCombined) {
                const foundMatch = text.match(/(?:Найдено областей:|Areas found:)?\s*(\d+)(?:\/(\d+)\s*(?:требуется\s*\(из\s*(\d+)\)|required\s*\(of\s*(\d+)\)|\/(\d+)))?/i);
                let foundCount = detailsObj && detailsObj.found_count != null ? detailsObj.found_count : (foundMatch ? foundMatch[1] : 0);
                let reqCount = detailsObj && detailsObj.required_correct != null ? detailsObj.required_correct : (foundMatch && (foundMatch[2] || foundMatch[4]) ? (foundMatch[2] || foundMatch[4]) : null);
                let totalCount = detailsObj && detailsObj.total_targets != null ? detailsObj.total_targets : (foundMatch && (foundMatch[3] || foundMatch[5]) ? (foundMatch[3] || foundMatch[5]) : null);

                const labelsObj = detailsObj && detailsObj.labels;
                const commaSplit = text.split(/,\s*(?:но\s*|but\s*)?/i);
                const rawLabelsMsg = commaSplit.length > 1 ? commaSplit.slice(1).join(", ") : (labelsObj && labelsObj.message ? labelsObj.message : "");
                const translatedLabelsMsg = translateLabelsMessage(rawLabelsMsg, labelsObj);

                const success = isSuccess !== undefined ? isSuccess : (text.includes("✅") || !text.includes("❌"));
                if (success) {
                    if (reqCount != null && totalCount != null && reqCount !== totalCount) {
                        return wtf('s1.click_combined_success_threshold',
                            `✅ Правильно! Найдено областей: ${foundCount}/${reqCount} требуется (из ${totalCount}), ${translatedLabelsMsg}`,
                            { found_count: foundCount, required_correct: reqCount, total_count: totalCount, labels_message: translatedLabelsMsg });
                    }
                    return wtf('s1.click_combined_success',
                        `✅ Правильно! Найдено областей: ${foundCount}/${totalCount || foundCount}, ${translatedLabelsMsg}`,
                        { found_count: foundCount, total_count: totalCount || foundCount, labels_message: translatedLabelsMsg });
                } else {
                    if (reqCount != null && totalCount != null && reqCount !== totalCount) {
                        return wtf('s1.click_combined_fail_threshold',
                            `❌ Найдено областей: ${foundCount}/${reqCount} требуется (из ${totalCount}), но ${translatedLabelsMsg}`,
                            { found_count: foundCount, required_correct: reqCount, total_count: totalCount, labels_message: translatedLabelsMsg });
                    }
                    return wtf('s1.click_combined_fail',
                        `❌ Найдено областей: ${foundCount}/${totalCount || foundCount}, но ${translatedLabelsMsg}`,
                        { found_count: foundCount, total_count: totalCount || foundCount, labels_message: translatedLabelsMsg });
                }
            }
            return null;
        }

        function translateStructuredMessage(result, detailsObj) {
            const messageKey = (detailsObj && detailsObj.message_key) || (result && result.message_key);
            const rawParams = (detailsObj && detailsObj.message_params) || (result && result.message_params) || {};
            if (!messageKey) return null;

            const params = { ...rawParams };
            if (params.labels_message) {
                const labelsObj = detailsObj && detailsObj.labels;
                params.labels_message = translateLabelsMessage(params.labels_message, labelsObj);
            }
            const localeKey = `s1.${messageKey}`;
            const fallback = result && result.message ? String(result.message) : "";
            let tpl = wt(localeKey, "");
            if (!tpl || tpl === localeKey) {
                tpl = wt(messageKey, "");
            }
            if (!tpl || tpl === messageKey) {
                tpl = fallback;
            }
            if (tpl && typeof tpl === "string" && params) {
                tpl = tpl.replace(/\{(\w+)\}/g, function (_, k) {
                    return params[k] !== undefined ? params[k] : '{' + k + '}';
                });
            }
            return tpl;
        }

        let messageText = result && result.message ? String(result.message) : "";
        const structuredCandidate = translateStructuredMessage(result, detailsObj);
        const combinedCandidate = !structuredCandidate && translateClickCombinedMessage(messageText, detailsObj, result ? result.success : undefined);
        if (structuredCandidate) {
            messageText = structuredCandidate;
        } else if (combinedCandidate) {
            messageText = combinedCandidate;
        } else if (messageText && /^click_fail_(partial|threshold)\b/.test(messageText)) {
            const remainder = messageText.replace(/^click_fail_(partial|threshold)[^\S\r\n]*/, "").trim();
            const foundCount = detailsObj && Number.isFinite(Number(detailsObj.found_count)) ? Number(detailsObj.found_count) : 0;
            const reqCount = detailsObj && Number.isFinite(Number(detailsObj.required_correct))
                ? Number(detailsObj.required_correct)
                : (detailsObj && Number.isFinite(Number(detailsObj.total_targets)) ? Number(detailsObj.total_targets) : null);
            const totalCount = detailsObj && Number.isFinite(Number(detailsObj.total_targets)) ? Number(detailsObj.total_targets) : null;

            let prefix = "";
            if (reqCount != null && totalCount != null && reqCount !== totalCount) {
                prefix = wtf('s1.click_fail_threshold',
                    `❌ Вы нашли ${foundCount} из ${reqCount} требуемых аннотаций (всего ${totalCount}). Попробуйте еще раз!`,
                    { found_count: foundCount, required_correct: reqCount, total_count: totalCount });
            } else if (totalCount != null) {
                prefix = wtf('s1.click_fail_basic',
                    `❌ Вы нашли ${foundCount} из ${totalCount} аннотаций. Попробуйте еще раз!`,
                    { found_count: foundCount, total_count: totalCount });
            } else {
                prefix = wt('s1.click_fail_incomplete', "❌ Ответ неполный. Попробуйте еще раз!");
            }
            messageText = remainder ? `${prefix}\n${remainder}` : prefix;
        } else if (messageText && /^click_fail_basic\b/.test(messageText)) {
            const remainder = messageText.replace(/^click_fail_basic[^\S\r\n]*/, "").trim();
            const foundCount = detailsObj && Number.isFinite(Number(detailsObj.found_count)) ? Number(detailsObj.found_count) : 0;
            const totalCount = detailsObj && Number.isFinite(Number(detailsObj.total_targets)) ? Number(detailsObj.total_targets) : null;
            const prefix = totalCount != null
                ? wtf('s1.click_fail_basic',
                    `❌ Вы нашли ${foundCount} из ${totalCount} аннотаций. Попробуйте еще раз!`,
                    { found_count: foundCount, total_count: totalCount })
                : wt('s1.click_fail_wrong', "❌ Ответ неверный. Попробуйте еще раз!");
            messageText = remainder ? `${prefix}\n${remainder}` : prefix;
        } else if (messageText && /^click_success_(all|partial_threshold|partial|threshold)\b/.test(messageText)) {
            const foundCount = detailsObj && Number.isFinite(Number(detailsObj.found_count)) ? Number(detailsObj.found_count) : "";
            const reqCount = detailsObj && Number.isFinite(Number(detailsObj.required_correct)) ? Number(detailsObj.required_correct) : "";
            const totalCount = detailsObj && Number.isFinite(Number(detailsObj.total_targets)) ? Number(detailsObj.total_targets) : "";
            if (reqCount && totalCount && reqCount !== totalCount) {
                messageText = wtf('s1.click_success_partial_threshold',
                    `✅ Правильно! Вы правильно указали на ${foundCount} из ${reqCount} требуемых аннотаций (всего ${totalCount})`,
                    { found_count: foundCount, required_correct: reqCount, total_count: totalCount });
            } else if (foundCount) {
                messageText = wtf('s1.click_success_all',
                    `✅ Правильно! Вы правильно указали на все ${foundCount} аннотаций`,
                    { found_count: foundCount });
            } else {
                messageText = wt('s1.click_success_generic', "✅ Правильно!");
            }
        }


        // Logic for Sequence Assembly Hints
        try {
            const currentTaskType = getCurrentEffectiveTaskType();
            const difficulty = Number(
                (SessionState && SessionState.currentTask && SessionState.currentTask.difficulty) || 1
                // simplified lookup
            );
            if (
                currentTaskType === "test" &&
                detailsObj &&
                Number.isFinite(Number(detailsObj.correct_count)) &&
                Number.isFinite(Number(detailsObj.total_count))
            ) {
                const correctCount = Number(detailsObj.correct_count);
                const totalCount = Number(detailsObj.total_count);
                const incorrectCount = Math.max(0, totalCount - correctCount);
                if (totalCount > 0) {
                    if (correctCount >= totalCount) {
                        messageText = wt('s1.test_result_correct', '✅ Правильно! {correct}/{total} ответов').replace('{correct}', correctCount).replace('{total}', totalCount);
                    } else {
                        messageText = wt('s1.test_result_errors', '❌ Есть ошибки: {incorrect} из {total} с ошибкой, верно {correct}').replace('{incorrect}', incorrectCount).replace('{total}', totalCount).replace('{correct}', correctCount);
                    }
                }
            }
            if (currentTaskType === "sequence_assembly") {
                messageText = normalizeSequenceEvaluationMessage(messageText, detailsObj);
            }
            if (currentTaskType === "sequence_assembly" && difficulty === 2) {
                if (messageText && (/неверное количество уровней/i.test(messageText) || messageText.toLowerCase().includes("incorrect number of levels"))) {
                    messageText = wt('s1.seq_struct_mismatch', 'Структура уровней пока не совпадает. Продолжайте группировать элементы по уровням и проверьте снова.');
                }
            }
            if (currentTaskType === "image_labeling" && detailsObj) {
                const zoneResults = detailsObj.zone_results || detailsObj || {};
                const totalCount = Number(detailsObj.total_count) || Object.keys(zoneResults).length;
                const correctCount = Number(detailsObj.correct_count) !== undefined 
                    ? Number(detailsObj.correct_count) 
                    : Object.values(zoneResults).filter(z => (typeof z === 'object' ? z.is_correct === true : z === true)).length;
                const incorrectCount = Math.max(0, totalCount - correctCount);
                if (totalCount > 0) {
                    if (correctCount >= totalCount) {
                        messageText = wtf('s1.image_labeling_all_correct',
                            `✅ Все подписи расставлены верно (${correctCount}/${totalCount})`,
                            { correct_count: correctCount, total_count: totalCount });
                    } else {
                        messageText = wtf('s1.image_labeling_has_errors',
                            `Есть ошибки: ${incorrectCount} из ${totalCount} с ошибкой, верно ${correctCount}`,
                            { incorrect_count: incorrectCount, total_count: totalCount, correct_count: correctCount });
                    }
                }
            }
        } catch (e) {
            // ignore
        }
        try {
            const currentTaskType = getCurrentEffectiveTaskType();
            const rawTaskType = SessionState && SessionState.currentTask
                ? getRawTaskType(SessionState.currentTask)
                : null;
            const isDrawTask =
                currentTaskType === "draw" ||
                (rawTaskType === "draw" && currentTaskType === "click");
            if (pendingUserJudgement && isDrawTask && detailsObj) {
                const review =
                    detailsObj.manual_label_judgement && typeof detailsObj.manual_label_judgement === "object"
                        ? detailsObj.manual_label_judgement
                        : null;
                if (!messageText) {
                    messageText = review && review.message
                        ? String(review.message)
                        : wt('s1.draw_judgement_message', 'В одном или нескольких названиях пропущено 1–2 слова. Решите, считать ли ответ верным.');
                }
            }
        } catch (e) {
            // ignore
        }
        if (msg) msg.textContent = messageText;

        let extra =
            (detailsObj && (detailsObj.explanation != null ? String(detailsObj.explanation) : "")) ||
            (detailsObj && (detailsObj.raw != null ? String(detailsObj.raw) : "")) ||
            extractToleranceExplanation(detailsObj) ||
            "";

        if (details) details.textContent = extra;

        resetExtendedResultBlocks({
            keywordsBox,
            userAnswerBox,
            decisionContext,
            decisionActions,
            decisionAcceptBtn,
            decisionRejectBtn,
            referenceWrap,
            referenceText,
            referenceTitle
        });

        // Render visual error comparison chips for image_labeling
        try {
            if (getCurrentEffectiveTaskType() === "image_labeling" && userAnswerBox && detailsObj && detailsObj.zone_results) {
                const incorrectEntries = Object.entries(detailsObj.zone_results).filter(([zId, zRes]) => typeof zRes === 'object' && zRes.is_correct === false);
                
                if (incorrectEntries.length > 0) {
                    userAnswerBox.classList.remove('hidden');
                    userAnswerBox.innerHTML = '';

                    const errTitle = document.createElement('h4');
                    errTitle.className = 'text-xs font-bold uppercase tracking-wider text-text-secondary mb-2.5 flex items-center gap-1.5';
                    errTitle.innerHTML = `<span class="material-symbols-outlined text-[16px] text-rose-500">error</span><span>${wt('s1.image_labeling_error_review_title', 'Разбор ошибок')}</span>`;
                    userAnswerBox.appendChild(errTitle);

                    const grid = document.createElement('div');
                    grid.className = 'flex flex-col gap-2';

                    incorrectEntries.forEach(([zId, zRes]) => {
                        const zoneLabel = zRes.label || zRes.expected || zId;
                        const userVal = zRes.actual || wt('s1.not_specified', 'не указано');
                        const expectedVal = zRes.expected || zoneLabel;

                        const row = document.createElement('div');
                        row.className = 'flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-surface-1 border border-border-subtle shadow-sm text-xs';
                        row.innerHTML = `
                            <span class="font-semibold text-text-main flex items-center gap-1.5">
                                <span class="material-symbols-outlined text-[15px] text-primary">label</span>
                                ${zoneLabel}
                            </span>
                            <div class="flex items-center gap-2 flex-wrap">
                                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-600 border border-rose-500/30 font-bold">
                                    <span class="text-[10px] opacity-80">${wt('s1.image_labeling_your_answer', 'Ваш ответ:')}</span> ${userVal}
                                </span>
                                <span class="material-symbols-outlined text-[14px] text-text-tertiary">arrow_forward</span>
                                <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 border border-emerald-500/30 font-bold">
                                    <span class="text-[10px] opacity-80">${wt('s1.image_labeling_should_be', 'Должно быть:')}</span> ${expectedVal}
                                </span>
                            </div>
                        `;
                        grid.appendChild(row);
                    });
                    userAnswerBox.appendChild(grid);
                }
            }
        } catch (e) { /* ignore */ }

        // D-4 fix: Render Keywords, UserAnswer, Reference for open_answer
        try {
            const currentTaskType = getCurrentEffectiveTaskType();
            if (currentTaskType === "open_answer" && detailsObj) {
                const userAnswerText =
                    detailsObj.user_answer != null ? String(detailsObj.user_answer) : "";
                if (userAnswerBox && userAnswerText) {
                    userAnswerBox.classList.remove("hidden");

                    const uaTitle = document.createElement("h4");
                    uaTitle.className = "text-xs font-bold uppercase tracking-wider text-text-secondary";
                    uaTitle.textContent = wt('s1.your_answer_title', 'Ваш ответ');
                    userAnswerBox.appendChild(uaTitle);

                    const uaCard = document.createElement("div");
                    uaCard.className = "rounded-lg border border-border-strong bg-surface-1 p-3 text-sm text-text-main leading-relaxed";
                    uaCard.textContent = userAnswerText;
                    userAnswerBox.appendChild(uaCard);
                }

                const referenceAnswerText =
                    detailsObj.reference_answer != null ? String(detailsObj.reference_answer) : "";
                if (referenceWrap && referenceAnswerText) {
                    referenceWrap.classList.remove("hidden");
                    if (referenceTitle) referenceTitle.textContent = wt('s1.reference_answer_title', 'Эталонный ответ');
                    if (referenceText) {
                        referenceText.innerHTML = renderReferenceAnswerWithKeywordHighlights(referenceAnswerText, detailsObj);
                    }
                }
            }
        } catch (e) {
            console.warn("[TaskRenderer] Keywords/reference render error:", e);
        }

        try {
            const currentTaskType = getCurrentEffectiveTaskType();
            const rawTaskType = SessionState && SessionState.currentTask
                ? getRawTaskType(SessionState.currentTask)
                : null;
            const isDrawTask =
                currentTaskType === "draw" ||
                (rawTaskType === "draw" && currentTaskType === "click");
            if (isDrawTask && pendingUserJudgement && detailsObj) {
                renderDrawManualJudgementContext({
                    decisionContext,
                    decisionActions,
                    decisionAcceptBtn,
                    decisionRejectBtn
                }, detailsObj);
            } else if (pendingUserJudgement && detailsObj) {
                if (decisionActions) {
                    decisionActions.classList.remove("hidden");
                }
                if (decisionAcceptBtn) {
                    decisionAcceptBtn.textContent = wt('s1.result_accept_typo', wt('s1.result_accept', 'Засчитать как верное'));
                    decisionAcceptBtn.setAttribute('data-i18n', 's1.result_accept_typo');
                    decisionAcceptBtn.onclick = function () {
                        if (typeof SessionControls !== 'undefined' && typeof SessionControls.handleUserJudgementChoice === 'function') {
                            SessionControls.handleUserJudgementChoice('accept');
                        } else if (typeof window.handleUserJudgementChoice === 'function') {
                            window.handleUserJudgementChoice('accept');
                        } else if (typeof window.handleSubmitAnswer === 'function') {
                            window.handleSubmitAnswer({ override_typo: true, single_retry_copy: false });
                        }
                    };
                }
                if (decisionRejectBtn) {
                    decisionRejectBtn.textContent = wt('s1.result_retry_typo', 'Повторить (1 копия)');
                    decisionRejectBtn.setAttribute('data-i18n', 's1.result_retry_typo');
                    decisionRejectBtn.onclick = function () {
                        if (typeof SessionControls !== 'undefined' && typeof SessionControls.handleUserJudgementChoice === 'function') {
                            SessionControls.handleUserJudgementChoice('reject');
                        } else if (typeof window.handleUserJudgementChoice === 'function') {
                            window.handleUserJudgementChoice('reject');
                        } else if (typeof window.handleSubmitAnswer === 'function') {
                            window.handleSubmitAnswer({ override_typo: false, single_retry_copy: true });
                        }
                    };
                }
            }
        } catch (e) {
            console.warn("[TaskRenderer] Draw/Judgement render error:", e);
        }

        try {
            const currentTaskType = getCurrentEffectiveTaskType();
            const currentTask = SessionState ? SessionState.currentTask : null;
            const isClickTask = currentTaskType === "click" || isHandledByClickUI(currentTask);
            if (isClickTask && !pendingUserJudgement) {
                if (box) {
                    box.classList.add("hidden");
                    box.style.minHeight = "0";
                }
            }
        } catch (e) {
            // ignore
        }
    }

    // Main Render Function

    function syncSequenceCheckButton(hasAnswer) {
        const checkBtn = document.getElementById("check-answer-btn");
        if (!checkBtn) return;
        if (SessionState && (SessionState.currentTaskChecked || SessionState.pendingManualJudgement)) return;
        if (hasAnswer) {
            checkBtn.removeAttribute("aria-disabled");
            checkBtn.removeAttribute("title");
        } else {
            checkBtn.setAttribute("aria-disabled", "true");
            checkBtn.setAttribute("title", wt('s1.err_add_element', 'Сначала разместите хотя бы один элемент перед проверкой'));
        }
    }

    function reclaimActionBar() {
        const actionBar = document.getElementById("s1-action-bar");
        const stage = document.getElementById("s1-task-stage");
        if (!actionBar || !stage) return;
        if (actionBar.parentElement !== stage) {
            stage.appendChild(actionBar);
        }
        actionBar.removeAttribute("data-docked");
    }

    function syncActionBarHost() {
        const actionBar = document.getElementById("s1-action-bar");
        const taskContent = document.getElementById("task-content");
        if (!actionBar) return;
        const slot = taskContent ? taskContent.querySelector("[data-s1-action-slot]") : null;
        if (slot) {
            if (actionBar.parentElement !== slot) {
                slot.appendChild(actionBar);
            }
            actionBar.setAttribute("data-docked", slot.getAttribute("data-s1-action-slot") || "card-footer");
            slot.classList.toggle("hidden", actionBar.classList.contains("hidden"));
            return;
        }
        reclaimActionBar();
    }

    function syncActionBarVisibilitySafe() {
        if (typeof UIHelpers !== "undefined" && typeof UIHelpers.syncActionBarVisibility === "function") {
            UIHelpers.syncActionBarVisibility();
            return;
        }
        const actionBar = document.getElementById("s1-action-bar");
        if (!actionBar) return;
        const hasVisibleControl = ["check-answer-btn", "next-task-btn", "toolbar-verdict-pill"].some((id) => {
            const el = document.getElementById(id);
            return Boolean(el && !el.classList.contains("hidden"));
        });
        actionBar.classList.toggle("hidden", !hasVisibleControl);
        actionBar.setAttribute("aria-hidden", hasVisibleControl ? "false" : "true");
        const slotParent = actionBar.parentElement;
        if (slotParent && slotParent.hasAttribute("data-s1-action-slot")) {
            slotParent.classList.toggle("hidden", !hasVisibleControl);
        }
    }

    function syncShellWidthClass(el, targetWidthClass) {
        if (!el || !el.classList) return;
        ["max-w-4xl", "max-w-5xl", "max-w-6xl"].forEach((cls) => el.classList.remove(cls));
        if (targetWidthClass) {
            el.classList.add(targetWidthClass);
        }
        el.classList.add("mx-auto");
    }

    function syncTaskStageLayout(task) {
        const stage = document.getElementById("s1-task-stage");
        const toolbar = document.querySelector(".s1-toolbar");
        if (!stage) return;
        const enterCls = stage._initialEntered ? "" : " s1-page-enter";
        let widthClass = "max-w-6xl";
        let paddingClass = `pt-2 pb-8 px-1 @container${enterCls} w-full`;
        if (task) {
            const effType = pickEffectiveTaskType(task);
            const effSubtype = getTaskSubtype(task);
            if ((effType === "click" && effSubtype === "error_detection") || effType === "open_answer") {
                const td = task.task_data && typeof task.task_data === "object" ? task.task_data : {};
                const cnt = td.content && typeof td.content === "object" ? td.content : {};
                const hasOpenAnswerMedia = effType === "open_answer" && Boolean(
                    cnt.image_url || cnt.image_path || cnt.image_asset_url || cnt.image_asset_id || cnt.image ||
                    td.image_url || td.image_path || task.image_url || task.image_path
                );
                widthClass = hasOpenAnswerMedia ? "max-w-6xl" : "max-w-4xl";
                paddingClass = `pt-2 pb-8 px-1 @container${enterCls} w-full`;
            } else if (effType === "sequence_assembly") {
                const td = (task.task_data && typeof task.task_data === "object") ? task.task_data : {};
                const content = (td.content && typeof td.content === "object") ? td.content : td;
                const seqLevels = Array.isArray(content.levels) ? content.levels : [];
                const seqDifficulty = Number(task.difficulty ?? td._difficulty_level ?? content.settings?.difficulty ?? task.settings?.difficulty ?? 1);
                const seqDisplayMode = String(content.display_mode || td.display_mode || "").toLowerCase();
                const isHierarchyTask = seqDisplayMode === "hierarchy" || Boolean(content.hierarchy || content.nodes);
                if (!isHierarchyTask && seqDifficulty === 1 && seqLevels.length <= 1) {
                    widthClass = "max-w-5xl";
                    paddingClass = `pt-2 pb-8 px-1 @container${enterCls} w-full`;
                } else if (!isHierarchyTask && seqLevels.length > 1) {
                    widthClass = "max-w-6xl";
                    paddingClass = `pt-2 pb-8 px-1 @container${enterCls} w-full`;
                }
            }
        }
        stage.className = `${paddingClass} ${widthClass} mx-auto`;
        stage._initialEntered = true;
        // Keep the top session toolbar width stable across task types & history review so progress segments never resize/morph
        syncShellWidthClass(toolbar, "max-w-6xl");
    }

    function renderTask(task) {
        const preSwapContent = typeof document !== "undefined" ? document.getElementById("task-content") : null;
        const hadPreviousTask = Boolean(preSwapContent && preSwapContent.childElementCount > 0);
        const prevContentHeight = hadPreviousTask ? (preSwapContent.offsetHeight || 0) : 0;

        // Reclaim docked action bar before previous UI cleanup or taskContent wipe
        reclaimActionBar();

        // Phase 2: Cleanup previous task to prevent memory leaks
        try {
            if (SessionState && SessionState.currentTask) {
                const prevTask = SessionState.currentTask;
                const prevType = pickEffectiveTaskType(prevTask);
                const prevSubtype = getTaskSubtype(prevTask);

                if (prevType === "click" && prevSubtype === "error_detection") {
                    if (typeof MistakesUI !== "undefined" && typeof MistakesUI.cleanup === "function") {
                        MistakesUI.cleanup();
                    }
                } else if (prevType === "test") {
                    if (typeof TestUI !== "undefined" && typeof TestUI.cleanup === "function") {
                        TestUI.cleanup();
                    }
                } else if (prevType === "sequence_assembly") {
                    if (typeof SequenceUI !== "undefined" && typeof SequenceUI.cleanup === "function") {
                        SequenceUI.cleanup();
                    }
                } else if (prevType === "image_labeling") {
                    if (typeof ImageLabelUI !== "undefined" && typeof ImageLabelUI.cleanup === "function") {
                        ImageLabelUI.cleanup();
                    }
                } else if (prevType === "click") {
                    if (typeof ClickUI !== "undefined" && typeof ClickUI.cleanup === "function") {
                        ClickUI.cleanup();
                    }
                } else if (prevType === "draw") {
                    if (typeof DrawUI !== "undefined" && typeof DrawUI.cleanup === "function") {
                        DrawUI.cleanup();
                    }
                } else if (prevType === "open_answer") {
                    if (typeof OpenAnswerUI !== "undefined" && typeof OpenAnswerUI.cleanup === "function") {
                        OpenAnswerUI.cleanup();
                    }
                }
            }
        } catch (e) {
            console.warn("[TaskRenderer] Cleanup error:", e);
        }

        if (SessionState) SessionState.currentTask = task;
        syncTaskStageLayout(task);

        const titleEl = document.getElementById("task-title");
        const metaEl = document.getElementById("task-meta");
        const refEl = document.getElementById("task-ref-label");
        const descEl = document.getElementById("task-description");
        const imgEl = document.getElementById("task-image");
        const currentTaskTitleEl =
            document.getElementById("current-task-title") || document.getElementById("complex-title");
        const currentTaskTypeEl =
            document.getElementById("current-task-type") || document.getElementById("session-subtitle");
        const taskProgressMetaEl =
            document.getElementById("task-progress-meta") || document.getElementById("task-header-meta");
        const taskHeaderBlock = document.getElementById("task-header-block");
        const taskHeaderLabelEl = document.getElementById("task-header-label");
        const progressLabel = document.getElementById("progress-label");
        const difficultyLabel = document.getElementById("difficulty-label");
        const progressBar = document.getElementById("progress-bar");
        const currentTaskTitleToggleEl = document.getElementById("current-task-title-toggle");

        if (!task) {
            if (typeof AuthorNoteUI !== "undefined" && typeof AuthorNoteUI.syncAuthorNoteButton === "function") {
                AuthorNoteUI.syncAuthorNoteButton(null);
            }
            if (SessionState) SessionState.currentTask = null;
            if (SessionState) SessionState.currentTaskChecked = false;
            if (SessionState) SessionState.currentEvaluationResult = null;
            if (SessionState) SessionState.pendingManualJudgement = false;
            UIHelpers.setCanGoNext(false);
            if (titleEl) titleEl.textContent = wt('s1.no_available_tasks', 'Нет доступных заданий');
            if (metaEl) metaEl.textContent = "";
            if (refEl) refEl.textContent = "";
            if (descEl) descEl.textContent = "";
            if (currentTaskTitleEl) {
                currentTaskTitleEl.textContent = wt('s1.no_available_tasks', 'Нет доступных заданий');
                currentTaskTitleEl.classList.remove("is-expanded");
            }
            if (currentTaskTypeEl) currentTaskTypeEl.textContent = "\u2013";
            if (taskProgressMetaEl) taskProgressMetaEl.textContent = "";
            if (currentTaskTitleToggleEl) {
                currentTaskTitleToggleEl.classList.add("hidden");
                currentTaskTitleToggleEl.setAttribute("aria-expanded", "false");
            }
            if (taskHeaderLabelEl) taskHeaderLabelEl.textContent = wt('s1.task_instruction_label', 'Что нужно сделать');
            if (imgEl) {
                imgEl.style.backgroundImage = "none";
            }
            if (progressLabel) {
                progressLabel.textContent = "";
                progressLabel.classList.add("hidden");
            }
            const progressTrackEmpty = document.getElementById("progress-track");
            if (progressTrackEmpty) {
                progressTrackEmpty.classList.add("hidden");
                progressTrackEmpty.classList.remove("has-segments");
                const segEmpty = progressTrackEmpty.querySelector("#progress-segments");
                if (segEmpty) segEmpty.remove();
            }
            const progressClusterEmpty = document.querySelector(".s1-progress-cluster");
            if (progressClusterEmpty) progressClusterEmpty.setAttribute("data-single-task", "true");
            if (difficultyLabel) {
                difficultyLabel.textContent = wt('s1.difficulty_dash', 'Уровень: -');
                difficultyLabel.classList.add("hidden");
            }
            const modeAnchorEmpty = document.getElementById("s1-mode-tooltip-anchor");
            if (modeAnchorEmpty) modeAnchorEmpty.hidden = true;
            if (progressBar) {
                progressBar.style.width = "0%";
                progressBar.classList.remove("is-warmup-bar");
            }
            const checkBtn = document.getElementById("check-answer-btn");
            if (checkBtn) {
                checkBtn.disabled = true;
                checkBtn.classList.add("hidden");
            }
            syncActionBarHost();
        syncActionBarVisibilitySafe();
            const taskHeaderMeta = document.getElementById("task-header-meta");
            if (taskHeaderMeta) taskHeaderMeta.classList.add("hidden");
            if (taskHeaderBlock) taskHeaderBlock.classList.add("hidden");
            const statusBanner = document.getElementById("status-banner");
            if (statusBanner) {
                statusBanner.classList.add("hidden");
                statusBanner.textContent = "";
            }
            showEvaluationResult(null);
            const taskContent = document.getElementById("task-content");
            if (taskContent) {
                clearElementChildren(taskContent);
                const emptyState = document.createElement("div");
                emptyState.className =
                    "rounded-lg border border-border-strong bg-surface-2 p-6 text-center text-sm text-text-secondary";
                emptyState.textContent =
                    wt('s1.no_more_session_tasks', 'Для этой сессии больше нет доступных заданий.');
                taskContent.appendChild(emptyState);
            }
            return;
        }

        const titleFromData =
            task.task_name ||
            task.name ||
            (task.task_data &&
                (task.task_data.meta?.name ||
                    task.task_data.meta?.title ||
                    task.task_data.name ||
                    task.task_data.title ||
                    task.task_data.content?.task_name ||
                    task.task_data.content?.title)) ||
            "";

        const questionFromData =
            (task.task_data &&
                (task.task_data.content?.question ||
                    task.task_data.question ||
                    task.task_data.content?.prompt ||
                    task.task_data.prompt ||
                    "")) || "";

        const descriptionFromData =
            (task.task_data &&
                (task.task_data.description ||
                    task.task_data.content?.description ||
                    task.task_data.content?.prompt ||
                    "")) || "";

        const imageUrlFromData = getTaskImageUrl(task);

        const currentTaskType = pickEffectiveTaskType(task);
        const rawTaskType = getRawTaskType(task);
        const taskSubtype = getTaskSubtype(task);
        const taskTypeLabel = getTaskTypeLabel(task, currentTaskType);
        const fullNameFromData =
            task.full_name ||
            (task.task_data &&
                (task.task_data.full_name ||
                    task.task_data.meta?.full_name ||
                    task.task_data.content?.full_name)) ||
            "";

        const normalizedTitle = String(titleFromData || "").trim();
        const normalizedQuestion = String(questionFromData || "").trim();
        const normalizedDescription = String(descriptionFromData || "").trim();
        const isOpenAnswerTask = currentTaskType === "open_answer";
        const keepPromptInsideTaskSurface =
            currentTaskType === "sequence_assembly" || currentTaskType === "open_answer" || currentTaskType === "image_labeling";
        const preferredTitle =
            normalizedTitle ||
            (!keepPromptInsideTaskSurface ? normalizedQuestion : "") ||
            String(task.task_name || task.name || task.task_id || "").trim() ||
            wt('s1.task_type_default', 'Задание');
        const headerTitle = preferredTitle;

        let fullHeaderTitle = String(fullNameFromData || "").trim();
        if (!fullHeaderTitle) {
            const isLegacyTruncated = /(?:\.\.\.|…)$/.test(normalizedTitle);
            if (isLegacyTruncated && normalizedQuestion) {
                if (normalizedTitle.includes(" - ")) {
                    const prefix = normalizedTitle.split(" - ")[0].trim();
                    fullHeaderTitle = `${prefix} - ${normalizedQuestion}`;
                } else {
                    fullHeaderTitle = normalizedQuestion;
                }
            } else {
                fullHeaderTitle = normalizedTitle || normalizedQuestion || preferredTitle;
            }
        }
        const headerMeta = isOpenAnswerTask
            ? (normalizedTitle && normalizedTitle !== normalizedQuestion
                ? normalizedTitle
                : wt('s1.open_answer_label', 'Открытый ответ'))
            : wt('s1.iteration_label', 'Проход {iter}').replace('{iter}', task.iteration ?? '?');
        const headerDescription = isOpenAnswerTask
            ? ((normalizedDescription && normalizedDescription !== normalizedQuestion)
                ? normalizedDescription
                : "")
            : descriptionFromData;
        const shouldShowInstructionBlock = (
            !!normalizedQuestion &&
            normalizedQuestion !== headerTitle &&
            rawTaskType === "click" &&
            taskSubtype !== "error_detection"
        );
        const shouldInlineClickInstruction = rawTaskType === "click";
        const instructionMeta = normalizedTitle && normalizedTitle !== normalizedQuestion
            ? normalizedTitle
            : "";
        const instructionDescription = normalizedDescription &&
            normalizedDescription !== normalizedQuestion &&
            normalizedDescription !== instructionMeta
            ? normalizedDescription
            : "";

        if (titleEl) titleEl.textContent = headerTitle;
        if (descEl) descEl.textContent = headerDescription;
        if (refEl)
            refEl.textContent = `${task.module_id}/${task.topic_id}/${task.task_id}`;
        if (metaEl) metaEl.textContent = headerMeta;
        if (currentTaskTitleEl) {
            updateHeaderTitleElement(currentTaskTitleEl, headerTitle, fullHeaderTitle || headerTitle);
        }
        if (currentTaskTypeEl) currentTaskTypeEl.textContent = taskTypeLabel;
        if (typeof AuthorNoteUI !== "undefined" && typeof AuthorNoteUI.syncAuthorNoteButton === "function") {
            AuthorNoteUI.syncAuthorNoteButton(task);
        }
        bindHeaderTitleToggle();

        if (imgEl) {
            if (imageUrlFromData) {
                imgEl.style.backgroundImage = buildBackgroundImageValue(imageUrlFromData);
                imgEl.style.display = "block";
            } else {
                imgEl.style.backgroundImage = "none";
                imgEl.style.display = "none";
            }
        }

        const isHistoryReviewRender = Boolean(typeof SessionState !== "undefined" && SessionState && SessionState.historyReviewMode);
        const frontierTask = isHistoryReviewRender && SessionState.activeTaskSnapshot && SessionState.activeTaskSnapshot.task
            ? SessionState.activeTaskSnapshot.task
            : task;
        const index = frontierTask.queue?.index ?? (typeof SessionState !== 'undefined' && SessionState?.currentTaskIndex != null ? SessionState.currentTaskIndex : null) ?? frontierTask.index ?? 0;
        const total = frontierTask.queue?.total ?? (typeof SessionState !== 'undefined' && SessionState?.totalTasks != null ? SessionState.totalTasks : null) ?? frontierTask.total ?? 0;
        const progressCluster = document.querySelector(".s1-progress-cluster");
        const progressTrack = document.getElementById("progress-track");
        const isSingleTaskProgress = !total || total <= 1;
        const iterVal = Number(task.iteration ?? task.task_data?._iteration ?? task.task_data?.iteration ?? 1);
        const hasMultipleIterations = Number.isFinite(iterVal) && iterVal > 1;
        if (progressLabel) {
            if (isSingleTaskProgress) {
                progressLabel.textContent = hasMultipleIterations
                    ? wt('s1.iteration_label', 'Проход {iter}').replace('{iter}', iterVal)
                    : "";
                progressLabel.classList.toggle("hidden", !hasMultipleIterations);
            } else {
                const progressParts = [];
                progressParts.push(
                    total && index != null
                        ? wt('s1.task_n_of_total_short', 'Задание {n}/{total}').replace('{n}', index + 1).replace('{total}', total)
                        : wt('s1.task_indicator_dash', 'Задание –')
                );
                if (hasMultipleIterations) {
                    progressParts.push(wt('s1.iteration_label', 'Проход {iter}').replace('{iter}', iterVal));
                }
                progressLabel.textContent = progressParts.join(" \u2022 ");
                progressLabel.classList.remove("hidden");
            }
        }
        if (progressTrack) {
            progressTrack.classList.toggle("hidden", isSingleTaskProgress);
        }
        if (progressCluster) {
            if (isSingleTaskProgress) {
                progressCluster.setAttribute("data-single-task", "true");
            } else {
                progressCluster.removeAttribute("data-single-task");
            }
        }

        const difficulty = task.difficulty ?? task.task_data?._difficulty_level ?? task.task_data?.difficulty ?? (task.settings && (task.settings.difficulty_level || task.settings.difficulty)) ?? null;
        const availableLevels = Array.isArray(task.available_levels)
            ? task.available_levels.map(Number).filter((n) => Number.isFinite(n) && n > 0)
            : [];
        const maxLevel = availableLevels.length > 0
            ? Math.max(Number(difficulty) || 0, ...availableLevels)
            : 0;
        const hasMultipleLevels = availableLevels.length > 1 || (maxLevel > 1 && availableLevels.length > 0);
        const showDifficultyLabel =
            difficulty != null && (
                task.adaptive_difficulty === true
                || (task.adaptive_difficulty == null && hasMultipleLevels)
            );
        if (difficultyLabel) {
            if (difficulty != null) {
                difficultyLabel.textContent = hasMultipleLevels && maxLevel > 1
                    ? wt('s1.difficulty_of_total', 'Уровень {n}/{total}')
                        .replace('{n}', difficulty)
                        .replace('{total}', maxLevel)
                    : wt('s1.difficulty_label', 'Уровень {n}').replace('{n}', difficulty);
            } else {
                difficultyLabel.textContent = wt('s1.difficulty_unknown', 'Уровень: -');
            }
            difficultyLabel.classList.toggle("hidden", !showDifficultyLabel);
        }

        const taskHeaderMeta = document.getElementById("task-header-meta");
        if (taskHeaderMeta) {
            const qInfo =
                total && index != null
                    ? wt('s1.question_n_of_total', 'Вопрос {n} из {total}').replace('{n}', index + 1).replace('{total}', total)
                    : wt('s1.question_label', 'Вопрос');
            const iterInfo = wt('s1.iteration_label', 'Проход {iter}').replace('{iter}', task.iteration ?? '?');
            taskHeaderMeta.textContent = `${qInfo} - ${iterInfo}`;
            taskHeaderMeta.classList.remove("hidden");
        }
        if (taskProgressMetaEl) {
            const metaParts = [];
            if (total && index != null) metaParts.push(wt('s1.task_n_of_total', 'Задание {n} из {total}').replace('{n}', index + 1).replace('{total}', total));
            metaParts.push(wt('s1.iteration_label', 'Проход {iter}').replace('{iter}', task.iteration ?? '?'));
            taskProgressMetaEl.textContent = metaParts.join(" • ");
            taskProgressMetaEl.textContent = "";
            taskProgressMetaEl.classList.add("hidden");
        }

        if (taskHeaderBlock) {
            taskHeaderBlock.classList.toggle("hidden", !shouldShowInstructionBlock || shouldInlineClickInstruction);
        }
        if (taskHeaderLabelEl) {
            taskHeaderLabelEl.textContent = shouldShowInstructionBlock ? wt('s1.task_instruction_label', 'Что нужно сделать') : wt('s1.task_type_default', 'Задание');
        }
        if (shouldShowInstructionBlock) {
            if (titleEl) titleEl.textContent = normalizedQuestion;
            if (metaEl) {
                metaEl.textContent = instructionMeta;
                metaEl.classList.toggle("hidden", !instructionMeta);
            }
            if (descEl) {
                descEl.textContent = instructionDescription;
                descEl.classList.toggle("hidden", !instructionDescription);
            }
            if (refEl) refEl.textContent = "";
        } else {
            if (metaEl) metaEl.classList.toggle("hidden", !headerMeta);
            if (descEl) descEl.classList.toggle("hidden", !headerDescription);
        }

        scheduleHeaderTitleToggleSync();

        if (SessionState && !isHistoryReviewRender) {
            SessionState.currentTaskChecked = false;
            SessionState.currentEvaluationResult = null;
            SessionState.pendingManualJudgement = false;
        }
        const completedCount = isHistoryReviewRender
            ? (SessionState.activeTaskSnapshot && SessionState.activeTaskSnapshot.currentTaskChecked ? (index + 1) : index)
            : ((typeof SessionState !== 'undefined' && SessionState?.currentTaskChecked) ? (index + 1) : index);
        const percent = total > 0 ? Math.min(100, Math.max(0, (completedCount / total) * 100)) : 0;
        if (progressBar) {
            progressBar.style.width = `${percent}%`;
            if (!isHistoryReviewRender) {
                progressBar.removeAttribute("data-verdict");
            }
            progressBar.classList.toggle("is-warmup-bar", Boolean(frontierTask.is_warmup));
        }
        syncSegmentedProgressTrack({
            task,
            total,
            index,
            checked: false,
            verdict: null,
            pendingJudgement: false
        });

        // LTM-2B Stage / Part / Memory Warmup header chip (always pinned to active frontier during history review)
        const modeAnchor = document.getElementById("s1-mode-tooltip-anchor");
        const modeChip = document.getElementById("s1-mode-chip");
        const modeIcon = document.getElementById("s1-mode-icon");
        const modeText = document.getElementById("s1-mode-chip-text");
        const modePopover = document.getElementById("s1-mode-popover");
        const sessionMode = String(frontierTask.session_mode || "legacy").toLowerCase();
        if (modeAnchor && modeChip && modeIcon && modeText && modePopover) {
            if (sessionMode === "stage" || sessionMode === "review") {
                const sprint = frontierTask.sprint && typeof frontierTask.sprint === "object" ? frontierTask.sprint : {};
                const stageNum = Math.max(1, Math.min(3, Number(frontierTask.target_stage || frontierTask.difficulty || 1)));
                const sprintIdx = Math.max(1, Number(sprint.index || 1));
                const sprintTotal = Math.max(1, Number(sprint.total || 1));
                const warmupCount = Math.max(0, Number(sprint.warmup_count || 0));
                const isWarmup = Boolean(frontierTask.is_warmup);

                const tierName = stageNum >= 3
                    ? wt('s1.ltm_tier_gold', 'Золото')
                    : stageNum === 2
                        ? wt('s1.ltm_tier_silver', 'Серебро')
                        : wt('s1.ltm_tier_bronze', 'Бронза');
                const tierCls = stageNum >= 3 ? "ltm-s1-mode-chip--gold" : stageNum === 2 ? "ltm-s1-mode-chip--silver" : "ltm-s1-mode-chip--bronze";
                const tierIcon = stageNum >= 3 ? "military_tech" : stageNum === 2 ? "workspace_premium" : "star";

                if (isWarmup) {
                    modeChip.className = "ltm-s1-mode-chip ltm-s1-mode-chip--warmup";
                    modeIcon.textContent = "bolt";
                    modeText.textContent = wt('s1.ltm_warmup_badge', 'Разминка памяти');
                    modePopover.textContent = wt('s1.ltm_warmup_tooltip', 'Ослабшие задания перед основной частью ({count} шт.), затем {tier} · Часть {part}.')
                        .replace('{count}', String(warmupCount || 1))
                        .replace('{tier}', tierName)
                        .replace('{part}', String(sprintIdx));
                    if (difficultyLabel) {
                        difficultyLabel.textContent = sprintTotal > 1
                            ? wt('s1.ltm_next_part_label', 'Далее: Часть {part} из {total}')
                                .replace('{part}', String(sprintIdx))
                                .replace('{total}', String(sprintTotal))
                            : wt('s1.ltm_next_stage_label', 'Далее: {tier}').replace('{tier}', tierName);
                        difficultyLabel.classList.remove("hidden");
                    }
                } else if (sessionMode === "review") {
                    modeChip.className = "ltm-s1-mode-chip ltm-s1-mode-chip--review";
                    modeIcon.textContent = "replay";
                    modeText.textContent = wt('s1.ltm_review_badge', 'Повторение');
                    modePopover.textContent = wt('s1.ltm_review_tooltip', 'Повторение ослабших заданий. Прогресс основной ступени сохранится.');
                    if (difficultyLabel) {
                        difficultyLabel.textContent = wt('s1.ltm_review_meta', 'Ослабшие задания');
                        difficultyLabel.classList.remove("hidden");
                    }
                } else {
                    modeChip.className = `ltm-s1-mode-chip ${tierCls}`;
                    modeIcon.textContent = tierIcon;
                    modeText.textContent = sprintTotal > 1
                        ? wt('s1.ltm_stage_part_chip', '{tier} · Часть {part} из {total}')
                            .replace('{tier}', tierName)
                            .replace('{part}', String(sprintIdx))
                            .replace('{total}', String(sprintTotal))
                        : tierName;
                    modePopover.textContent = sprintTotal > 1
                        ? wt('s1.ltm_stage_part_tooltip', 'Ступень «{tier}», часть {part} из {total}.')
                            .replace('{tier}', tierName)
                            .replace('{part}', String(sprintIdx))
                            .replace('{total}', String(sprintTotal))
                        : wt('s1.ltm_stage_single_tooltip', 'Ступень «{tier}» (уровень сложности {level}).')
                            .replace('{tier}', tierName)
                            .replace('{level}', String(stageNum));
                    if (difficultyLabel && sprintTotal > 1) {
                        difficultyLabel.textContent = wt('s1.ltm_part_of_total', 'Часть {part} из {total}')
                            .replace('{part}', String(sprintIdx))
                            .replace('{total}', String(sprintTotal));
                        difficultyLabel.classList.remove("hidden");
                    }
                }
                modeAnchor.hidden = false;
            } else {
                modeAnchor.hidden = true;
            }
        }

        const taskContent = document.getElementById("task-content");
        if (taskContent) {
            if (prevContentHeight > 0) {
                taskContent.style.minHeight = `${prevContentHeight}px`;
            }
            UIHelpers.setCanGoNext(false);
            taskContent.innerHTML = "";
            taskContent.classList.remove("opacity-50", "pointer-events-none"); // Ensure interactable
            taskContent.style.opacity = "";

            const taskType = pickEffectiveTaskType(task);
            const subtype = getTaskSubtype(task);

            const resultBox = document.getElementById("result-box");
            if (taskType === "click" && subtype === "error_detection" && resultBox) {
                resultBox.classList.add("hidden");
                resultBox.style.minHeight = "0";
                const bannerEl = document.getElementById("status-banner");
                if (bannerEl) {
                    bannerEl.classList.add("hidden");
                    bannerEl.textContent = "";
                }
            }

            const checkBtn = document.getElementById("check-answer-btn");
            if (checkBtn && taskType !== "open_answer") {
                checkBtn.disabled = false;
                checkBtn.classList.remove("hidden");
                checkBtn.removeAttribute("aria-disabled");
                checkBtn.removeAttribute("title");
            } else if (checkBtn && taskType === "open_answer") {
                // D-10 fix: ensure button is visible for open_answer
                // (OpenAnswerUI._syncCheckButtonState will manage disabled state)
                checkBtn.classList.remove("hidden");
                checkBtn.removeAttribute("aria-disabled");
            }

            let handled = false;
            if (typeof window !== "undefined") {
                window.__S1_TASK_MOUNTING = true;
            }
            try {
            if (taskType === "click" && subtype === "error_detection" && typeof MistakesUI !== "undefined") {
                handled = true;
                if (checkBtn) {
                    checkBtn.classList.add("hidden");
                    checkBtn.disabled = true;
                }
                MistakesUI.render(taskContent, task, {
                    onStateChange: (detail) => {
                        if (detail && detail.completed && SessionState && !SessionState.autoSubmitting) {
                            SessionState.autoSubmitting = true;
                            UIHelpers.setCanGoNext(false);
                            // Assuming handleSubmitAnswer is global or we dispatch event
                            if (typeof window.handleSubmitAnswer === 'function') {
                                window.handleSubmitAnswer().finally(() => {
                                    SessionState.autoSubmitting = false;
                                });
                            } else {
                                if (UIHelpers && typeof UIHelpers.showStatus === "function") {
                                    UIHelpers.showStatus(
                                        wt('s1.err_auto_submit_failed', 'Не удалось отправить ответ автоматически. Перезагрузите экран и попробуйте снова.'),
                                        "error"
                                    );
                                }
                                console.warn("handleSubmitAnswer not found");
                                SessionState.autoSubmitting = false;
                            }
                        } else {
                            UIHelpers.setCanGoNext(false);
                        }
                    },
                });
            }

            if (!handled && taskType === "test" && typeof TestUI !== "undefined") {
                handled = true;
                TestUI.render(taskContent, task);
            } else if (!handled && taskType === "sequence_assembly" && typeof SequenceUI !== "undefined") {
                handled = true;
                SequenceUI.render(taskContent, task, {
                    onStateChange: (detail) => {
                        syncSequenceCheckButton(Boolean(detail && detail.hasAnswer));
                    },
                });
                const hasInitialAnswer =
                    typeof SequenceUI.hasUserAnswer === "function" ? SequenceUI.hasUserAnswer() : false;
                syncSequenceCheckButton(hasInitialAnswer);
            } else if (!handled && taskType === "image_labeling" && typeof ImageLabelUI !== "undefined") {
                handled = true;
                ImageLabelUI.render(taskContent, task);
            } else if (!handled && taskType === "click" && typeof ClickUI !== "undefined") {
                handled = true;
                ClickUI.render(taskContent, task, { runtimeMode: true });
            } else if (!handled && taskType === "draw" && typeof DrawUI !== "undefined") {
                handled = true;
                DrawUI.render(taskContent, task);
            } else if (!handled && taskType === "open_answer" && typeof OpenAnswerUI !== "undefined") {
                handled = true;
                OpenAnswerUI.render(taskContent, task);
            }
            } finally {
                if (typeof window !== "undefined") {
                    window.__S1_TASK_MOUNTING = false;
                }
            }

            // Error telemetry - log and display when no UI component found
            if (!handled) {
                const errorInfo = {
                    taskType: taskType,
                    subtype: subtype,
                    task_id: task.task_id,
                    module_id: task.module_id,
                    topic_id: task.topic_id,
                    availableUIs: {
                        TestUI: typeof TestUI !== "undefined",
                        SequenceUI: typeof SequenceUI !== "undefined",
                        ImageLabelUI: typeof ImageLabelUI !== "undefined",
                        ClickUI: typeof ClickUI !== "undefined",
                        DrawUI: typeof DrawUI !== "undefined",
                        OpenAnswerUI: typeof OpenAnswerUI !== "undefined",
                        MistakesUI: typeof MistakesUI !== "undefined"
                    }
                };

                console.error(
                    `[TaskRecognition] No UI component found for task`,
                    errorInfo
                );

                // Show user-friendly error message
                if (UIHelpers && typeof UIHelpers.showStatus === 'function') {
                    UIHelpers.showStatus(wt('s1.err_unsupported_task_type', 'Неподдерживаемый тип задания: {type}. Обратитесь к администратору.').replace('{type}', taskType || 'unknown'), "error");
                }

                // Display fallback error UI
                renderUnsupportedTaskFallback(taskContent, taskType, task.task_id);
            }

            const subtypeForResult = subtype;
            if (taskType === "click" && subtypeForResult === "error_detection") {
                if (resultBox) {
                    resultBox.classList.add("hidden");
                    resultBox.style.minHeight = "0";
                }
            } else {
                showEvaluationResult(null);
            }
        } else {
            showEvaluationResult(null);
        }

        syncActionBarHost();
        syncActionBarVisibilitySafe();

        if (taskContent && prevContentHeight > 0) {
            const releaseMinHeight = () => {
                if (taskContent) taskContent.style.minHeight = "";
            };
            if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
                window.requestAnimationFrame(releaseMinHeight);
            } else {
                releaseMinHeight();
            }
        }

        // UX-17: Compositor-only Web Animations API entrance (skips under ViewTransition, reduced motion, initial boot, or JSDOM)
        const stageEl = typeof document !== "undefined" ? document.getElementById("s1-task-stage") : null;
        const inViewTransition = Boolean(stageEl && stageEl._inViewTransition);
        if (task && taskContent && hadPreviousTask && !inViewTransition && typeof taskContent.animate === "function") {
            try {
                const reduceMotion =
                    typeof window !== "undefined" &&
                    typeof window.matchMedia === "function" &&
                    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
                if (!reduceMotion) {
                    if (taskContent._entranceAnim && typeof taskContent._entranceAnim.cancel === "function") {
                        taskContent._entranceAnim.cancel();
                    }
                    // Start from 0.82 instead of 0 to avoid blinding blank-background flash between tasks
                    taskContent._entranceAnim = taskContent.animate(
                        [
                            { opacity: 0.82, transform: "translateY(4px)" },
                            { opacity: 1, transform: "translateY(0)" }
                        ],
                        {
                            duration: 150,
                            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
                            fill: "none"
                        }
                    );
                }
            } catch (e) { /* ignore WAAPI failures */ }
        }

        // Restore draft
        try {
            const hasServerRestoredInput =
                !!(task && task.restored_user_input && typeof task.restored_user_input === "object");
            if (!hasServerRestoredInput && task && DraftStorage && SessionState && SessionState.sessionId) {
                const draftKey = buildTaskDraftStorageKey(task);
                const draft = draftKey ? DraftStorage.loadDraft(SessionState.sessionId, draftKey) : null;
                if (draft) {
                    setTimeout(() => {
                        const type = pickEffectiveTaskType(task);
                        restoreDraftToUI(type, draft);
                        UIHelpers.showStatus(
                            wt('s1.restored_user_input', 'Восстановлен сохранённый ответ'),
                            "info",
                            { dismissible: true, autoHideMs: 8000 }
                        );
                    }, 100);
                }
            }
        } catch (e) {
            console.error("Draft restore error", e);
        }

        if (typeof window !== "undefined" && typeof window.syncTheoryButtonState === "function") {
            window.syncTheoryButtonState(task);
        }
    }

    function isHandledByClickUI(task) {
        const raw = getRawTaskType(task);
        const effective = pickEffectiveTaskType(task);
        return effective === "click" && raw === "draw";
    }

    function currentTaskHandledByClickUI() {
        if (!SessionState) return false;
        return isHandledByClickUI(SessionState.currentTask);
    }

    function restoreCheckedTaskState(task, result) {
        showEvaluationResult(result);
        if (!task || !result) return;
        const pendingUserJudgement = !!(
            result.details &&
            typeof result.details === "object" &&
            result.details.requires_user_judgement === true
        );
        if (SessionState) {
            SessionState.currentTaskChecked = !pendingUserJudgement;
            SessionState.currentEvaluationResult = result;
            SessionState.pendingManualJudgement = pendingUserJudgement;
        }

        const checkBtn = document.getElementById("check-answer-btn");
        if (checkBtn) {
            checkBtn.disabled = true;
            checkBtn.classList.add("hidden");
            checkBtn.setAttribute("aria-disabled", "true");
            checkBtn.setAttribute("title", pendingUserJudgement ? wt('s1.check_pending_judgement', 'Сначала выберите итог проверки') : wt('s1.check_already_checked', 'Задание уже проверено'));
        }
        syncActionBarHost();
        syncActionBarVisibilitySafe();

        try {
            const taskType = pickEffectiveTaskType(task);
            const subtype = getTaskSubtype(task);

            if (taskType === "test" && typeof TestUI !== "undefined" && typeof TestUI.applyCheckFeedback === "function") {
                TestUI.applyCheckFeedback(result);
            } else if (taskType === "sequence_assembly" && typeof SequenceUI !== "undefined" && typeof SequenceUI.applyCheckFeedback === "function") {
                SequenceUI.applyCheckFeedback(result);
            } else if (taskType === "image_labeling" && typeof ImageLabelUI !== "undefined" && typeof ImageLabelUI.applyCheckFeedback === "function") {
                ImageLabelUI.applyCheckFeedback(result);
            } else if (taskType === "click") {
                if (subtype === "error_detection") {
                    if (typeof MistakesUI !== "undefined" && typeof MistakesUI.applyCheckFeedback === "function") {
                        MistakesUI.applyCheckFeedback(result);
                    }
                } else if (typeof ClickUI !== "undefined" && typeof ClickUI.applyCheckFeedback === "function") {
                    ClickUI.applyCheckFeedback(result);
                }
            } else if (taskType === "draw" && typeof DrawUI !== "undefined" && typeof DrawUI.applyCheckFeedback === "function") {
                DrawUI.applyCheckFeedback(result);
            } else if (taskType === "open_answer" && typeof OpenAnswerUI !== "undefined" && typeof OpenAnswerUI.applyCheckFeedback === "function") {
                OpenAnswerUI.applyCheckFeedback(result);
            }
        } catch (e) {
            console.error("Failed to restore checked task state", e);
        }
    }

    return {
        renderTask: renderTask,
        reclaimActionBar: reclaimActionBar,
        syncActionBarHost: syncActionBarHost,
        getTaskSubtype: getTaskSubtype,
        getRawTaskType: getRawTaskType,
        isValidTaskType: isValidTaskType,
        pickEffectiveTaskType: pickEffectiveTaskType,
        showEvaluationResult: showEvaluationResult,
        restoreCheckedTaskState: restoreCheckedTaskState,
        restoreDraftToUI: restoreDraftToUI,
        restoreViewStateToUI: restoreViewStateToUI,
        updateHistoryReviewBanner: updateHistoryReviewBanner,
        getCurrentEffectiveTaskType: getCurrentEffectiveTaskType,
        isHandledByClickUI: isHandledByClickUI,
        currentTaskHandledByClickUI: currentTaskHandledByClickUI
    };
}));
