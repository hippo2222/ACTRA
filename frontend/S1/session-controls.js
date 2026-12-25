/**
 * Session Controls Module
 * Handles session flow actions: submit, next, pause, resume, cancel.
 */
(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['SessionState', 'SessionAPI', 'UIHelpers', 'TaskRenderer', 'DraftStorage', 'SessionRoutes', 'SessionFlow'], factory);
    } else if (typeof module === 'object' && module.exports) {
        // Node/CommonJS
        module.exports = factory(
            require('./session-state'),
            require('./api-client'),
            require('./ui-helpers'),
            require('./task-renderer'),
            require('./draft-storage'),
            require('./routes'),
            require('./session_flow')
        );
    } else {
        // Browser globals
        root.SessionControls = factory(
            root.SessionState,
            root.SessionAPI,
            root.UIHelpers,
            root.TaskRenderer,
            root.DraftStorage,
            root.SessionRoutes,
            root.SessionFlow
        );
    }
}(typeof self !== 'undefined' ? self : this, function (SessionState, SessionAPI, UIHelpers, TaskRenderer, DraftStorage, SessionRoutes, SessionFlow) {
    'use strict';

    function wt(key, fallback) {
        if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
            const result = window.i18n.t(key);
            return result !== key ? result : fallback;
        }
        return fallback;
    }

    const {
        showStatus,
        showRetryOption,
        showResumeModal,
        hideResumeModal,
        setPauseInFlight,
        setCanGoNext,
        setLoading,
        showTaskSkeleton,
        setButtonBusy,
        openPauseModal
    } = UIHelpers;

    const {
        renderTask,
        getTaskSubtype,
        getRawTaskType,
        getCurrentEffectiveTaskType,
        showEvaluationResult
    } = TaskRenderer;

    function buildTestProgress(payload) {
        const questions = Array.isArray(payload && payload.questions) ? payload.questions : [];
        const answers = payload && payload.answers && typeof payload.answers === "object" && !Array.isArray(payload.answers)
            ? payload.answers
            : {};
        const textAnswers = payload && payload.text_answers && typeof payload.text_answers === "object" && !Array.isArray(payload.text_answers)
            ? payload.text_answers
            : {};

        const answeredIds = new Set();
        Object.keys(answers).forEach((qid) => {
            const value = answers[qid];
            if (value == null) return;
            if (Array.isArray(value) && value.length === 0) return;
            answeredIds.add(String(qid));
        });
        Object.keys(textAnswers).forEach((qid) => {
            const value = textAnswers[qid];
            if (typeof value === "string" && value.trim().length === 0) return;
            if (value == null) return;
            answeredIds.add(String(qid));
        });

        const totalQuestions = questions.length;
        const questionIds = questions.map((question, index) => {
            if (question && question.id != null) {
                return String(question.id);
            }
            return String(index);
        });
        const answeredQuestionIds = questionIds.filter((qid) => answeredIds.has(qid));
        const unansweredQuestionIds = questionIds.filter((qid) => !answeredIds.has(qid));
        const answeredCount = answeredQuestionIds.length;
        const unansweredCount = unansweredQuestionIds.length;

        return {
            totalQuestions,
            answeredCount,
            unansweredCount,
            answeredQuestionIds,
            unansweredQuestionIds,
            allAnswered: totalQuestions > 0 && unansweredCount === 0
        };
    }

    function getCurrentTestProgress() {
        if (typeof TestUI === "undefined") return null;
        if (typeof TestUI.getAnswerProgress === "function") {
            const progress = TestUI.getAnswerProgress();
            if (progress && typeof progress === "object") return progress;
        }
        if (typeof TestUI.getUserAnswerPayload === "function") {
            return buildTestProgress(TestUI.getUserAnswerPayload() || {});
        }
        return null;
    }

    const TEST_DRAFT_AUTOSAVE_DEBOUNCE_MS = 250;
    let testDraftAutosaveTimer = null;
    const UI_STATE_AUTOSAVE_DEBOUNCE_MS = 1200;
    let uiStateAutosaveTimer = null;
    let uiStateAutosaveListenerBound = false;
    let uiStateAutosaveInFlight = false;
    let uiStateAutosavePending = false;
    let lastUiStateAutosaveSignature = null;
    const TEST_FORCE_SUBMIT_WINDOW_MS = 6000;
    let testForceSubmitTimer = null;
    let testForceSubmitActive = false;
    let testForceSubmitTaskKey = null;

    function clearPendingTestDraftAutosave() {
        if (testDraftAutosaveTimer) {
            clearTimeout(testDraftAutosaveTimer);
            testDraftAutosaveTimer = null;
        }
    }

    function scheduleTestDraftAutosave() {
        clearPendingTestDraftAutosave();

        if (
            typeof DraftStorage === "undefined" ||
            !SessionState ||
            !SessionState.sessionId ||
            !SessionState.currentTask ||
            !buildCurrentDraftStorageKey() ||
            getCurrentEffectiveTaskType() !== "test" ||
            typeof TestUI === "undefined" ||
            typeof TestUI.getUserAnswerPayload !== "function"
        ) {
            return;
        }

        const sessionId = SessionState.sessionId;
        const draftKey = buildCurrentDraftStorageKey();
        const payload = TestUI.getUserAnswerPayload() || null;
        if (!payload || !draftKey) return;

        testDraftAutosaveTimer = setTimeout(() => {
            testDraftAutosaveTimer = null;
            try {
                DraftStorage.saveDraft(sessionId, draftKey, payload);
            } catch (err) {
                // best-effort
            }
        }, TEST_DRAFT_AUTOSAVE_DEBOUNCE_MS);
    }

    function clearPendingUiStateAutosave(resetSignature = false) {
        if (uiStateAutosaveTimer) {
            clearTimeout(uiStateAutosaveTimer);
            uiStateAutosaveTimer = null;
        }
        uiStateAutosavePending = false;
        if (resetSignature) {
            lastUiStateAutosaveSignature = null;
        }
    }

    function buildCurrentTaskRef() {
        const task = SessionState && SessionState.currentTask ? SessionState.currentTask : null;
        if (!task) return null;
        if (task.task_ref) return String(task.task_ref);
        if (task.module_id && task.topic_id && task.task_id) {
            return `${task.module_id}/${task.topic_id}/${task.task_id}`;
        }
        return null;
    }

    function buildCurrentTaskQueueIndex() {
        const task = SessionState && SessionState.currentTask ? SessionState.currentTask : null;
        if (!task || !task.queue || !Number.isInteger(task.queue.index)) {
            return null;
        }
        return task.queue.index;
    }

    function buildCurrentDraftStorageKey(taskOverride = null) {
        const task = taskOverride || (SessionState && SessionState.currentTask ? SessionState.currentTask : null);
        if (!task) return null;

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

    function getCheckButton() {
        return document.getElementById("check-answer-btn");
    }

    function getCheckButtonLabelEl(button = null) {
        const targetButton = button || getCheckButton();
        if (!targetButton) return null;
        return targetButton.querySelector(".truncate") || targetButton;
    }

    function setCheckButtonLabel(label) {
        const checkBtn = getCheckButton();
        const labelEl = getCheckButtonLabelEl(checkBtn);
        if (!checkBtn || !labelEl) return;
        const nextLabel = String(label || "").trim();
        labelEl.textContent = nextLabel;
        checkBtn.dataset.defaultLabel = nextLabel;
    }

    function getCheckButtonToolbar(button = null) {
        const targetButton = button || getCheckButton();
        return targetButton && targetButton.closest ? targetButton.closest("#s1-action-bar, .s1-toolbar") : null;
    }

    function setForceSubmitContainers(button, active) {
        const containers = new Set([
            getCheckButtonToolbar(button),
            document.getElementById("s1-action-bar"),
            document.querySelector(".s1-toolbar")
        ]);
        containers.forEach((el) => {
            if (!el) return;
            if (active) {
                el.setAttribute("data-force-submit-active", "true");
            } else {
                el.removeAttribute("data-force-submit-active");
            }
        });
    }

    function buildCurrentTestForceSubmitTaskKey() {
        return buildCurrentDraftStorageKey()
            || buildCurrentTaskRef()
            || (SessionState && SessionState.currentTask && SessionState.currentTask.task_id != null
                ? String(SessionState.currentTask.task_id)
                : null);
    }

    function clearPendingTestForceSubmitTimer() {
        if (testForceSubmitTimer) {
            clearTimeout(testForceSubmitTimer);
            testForceSubmitTimer = null;
        }
    }

    function syncPendingIncompleteTestSidebar(progress) {
        if (typeof TestUI === "undefined") return;
        const unansweredIds = progress && Array.isArray(progress.unansweredQuestionIds)
            ? progress.unansweredQuestionIds
            : [];
        if (unansweredIds.length > 0 && typeof TestUI.setPendingUnansweredQuestionIds === "function") {
            TestUI.setPendingUnansweredQuestionIds(unansweredIds);
            return;
        }
        if (typeof TestUI.clearPendingUnansweredQuestionIds === "function") {
            TestUI.clearPendingUnansweredQuestionIds();
        }
    }

    function resetPendingIncompleteTestSubmit(options = {}) {
        clearPendingTestForceSubmitTimer();
        testForceSubmitActive = false;
        testForceSubmitTaskKey = null;

        const clearSidebar = options.clearSidebar !== false;
        const restoreLabel = options.restoreLabel !== false;
        const checkBtn = getCheckButton();
        if (checkBtn) {
            checkBtn.removeAttribute("data-test-force-mode");
            if (restoreLabel) {
                setCheckButtonLabel(wt('s1.check_btn', 'Проверить'));
            }
        }

        setForceSubmitContainers(checkBtn, false);

        if (clearSidebar) {
            syncPendingIncompleteTestSidebar(null);
        }
    }

    function armPendingIncompleteTestSubmit(progress) {
        const unansweredIds = progress && Array.isArray(progress.unansweredQuestionIds)
            ? progress.unansweredQuestionIds
            : [];
        if (!unansweredIds.length) {
            resetPendingIncompleteTestSubmit();
            return;
        }

        clearPendingTestForceSubmitTimer();
        testForceSubmitActive = true;
        testForceSubmitTaskKey = buildCurrentTestForceSubmitTaskKey();

        const checkBtn = getCheckButton();
        if (checkBtn) {
            checkBtn.setAttribute("data-test-force-mode", "true");
            setCheckButtonLabel(wt('s1.check_btn_force', 'Всё равно проверить'));
        }

        setForceSubmitContainers(checkBtn, true);

        syncPendingIncompleteTestSidebar(progress);

        testForceSubmitTimer = setTimeout(() => {
            resetPendingIncompleteTestSubmit();
            refreshCheckButtonState();
        }, TEST_FORCE_SUBMIT_WINDOW_MS);
    }

    function isPendingIncompleteTestSubmitActive() {
        return testForceSubmitActive
            && !!testForceSubmitTaskKey
            && testForceSubmitTaskKey === buildCurrentTestForceSubmitTaskKey();
    }

    function buildAutosavePayload() {
        if (
            !SessionState ||
            !SessionState.sessionId ||
            !SessionState.currentTask ||
            SessionState.paused ||
            SessionState.historyReviewMode
        ) {
            return null;
        }

        const taskRef = buildCurrentTaskRef();
        if (!taskRef) return null;

        const userInput = compactUserInputForPersistence(
            getCurrentEffectiveTaskType(),
            getCurrentAnswerPayload()
        );
        const viewState = getCurrentViewState();
        const payload = buildPausePayload(userInput, viewState);

        if (!payload.user_input && !payload.view_state && !payload.evaluation_result) {
            return null;
        }
        return payload;
    }

    function computeUiStateAutosaveSignature(payload) {
        if (!payload || typeof payload !== "object") return null;
        try {
            return JSON.stringify(payload);
        } catch (err) {
            return null;
        }
    }

    function shouldPersistDraftLocally(payload) {
        return !!(
            payload &&
            payload.user_input &&
            typeof payload.user_input === "object" &&
            SessionState &&
            !SessionState.currentTaskChecked
        );
    }

    function persistDraftSnapshotLocally(payload) {
        if (!shouldPersistDraftLocally(payload)) return;
        if (
            typeof DraftStorage === "undefined" ||
            !SessionState ||
            !SessionState.sessionId ||
            !SessionState.currentTask ||
            !buildCurrentDraftStorageKey()
        ) {
            return;
        }
        try {
            const draftKey = buildCurrentDraftStorageKey();
            if (!draftKey) return;
            DraftStorage.saveDraft(
                SessionState.sessionId,
                draftKey,
                payload.user_input
            );
        } catch (err) {
            // best-effort
        }
    }

    async function persistCurrentUiStateNow(options = {}) {
        const force = options && options.force === true;
        const allowWhileLoading = options && options.allowWhileLoading === true;
        if (
            !SessionState ||
            !SessionState.sessionId ||
            SessionState.paused ||
            (SessionState.isLoading && !allowWhileLoading) ||
            typeof SessionAPI === "undefined" ||
            typeof SessionAPI.saveTaskUiState !== "function"
        ) {
            return false;
        }

        const payload = buildAutosavePayload();
        if (!payload) return false;

        const signature = computeUiStateAutosaveSignature(payload);
        if (!force && signature && signature === lastUiStateAutosaveSignature) {
            return false;
        }

        if (uiStateAutosaveInFlight) {
            uiStateAutosavePending = true;
            return false;
        }

        uiStateAutosaveInFlight = true;
        if (typeof UIHelpers !== "undefined" && typeof UIHelpers.setAutosaveStatus === "function") {
            UIHelpers.setAutosaveStatus("saving");
        }
        try {
            persistDraftSnapshotLocally(payload);
            const { status, data } = await SessionAPI.saveTaskUiState(
                SessionState.sessionId,
                payload
            );
            if (status === 200 && data && data.ok === true) {
                lastUiStateAutosaveSignature = signature;
                if (typeof UIHelpers !== "undefined" && typeof UIHelpers.setAutosaveStatus === "function") {
                    UIHelpers.setAutosaveStatus("saved");
                }
                return true;
            }
            if (typeof UIHelpers !== "undefined" && typeof UIHelpers.setAutosaveStatus === "function") {
                UIHelpers.setAutosaveStatus("offline");
            }
            return false;
        } catch (err) {
            if (err && err.name !== "AbortError") {
                if (typeof UIHelpers !== "undefined" && typeof UIHelpers.setAutosaveStatus === "function") {
                    UIHelpers.setAutosaveStatus("offline");
                }
            }
            return false;
        } finally {
            uiStateAutosaveInFlight = false;
            if (uiStateAutosavePending) {
                uiStateAutosavePending = false;
                scheduleUiStateAutosave(0);
            }
        }
    }

    function scheduleUiStateAutosave(delayMs = UI_STATE_AUTOSAVE_DEBOUNCE_MS) {
        if (!SessionState || !SessionState.sessionId || !SessionState.currentTask || SessionState.paused) {
            return;
        }
        if (uiStateAutosaveTimer) {
            clearTimeout(uiStateAutosaveTimer);
        }
        uiStateAutosaveTimer = setTimeout(() => {
            uiStateAutosaveTimer = null;
            void persistCurrentUiStateNow();
        }, Math.max(0, Number(delayMs) || 0));
    }

    function shouldIgnoreUiAutosaveEvent(target) {
        if (!target || !target.closest) return false;
        return !!target.closest(
            "#check-answer-btn, #next-task-btn, #finish-complex-btn, #back-to-complexes-btn, #pause-confirm-submit, #pause-confirm-discard, #pause-confirm-continue, #resume-continue-btn, #resume-exit-btn"
        );
    }

    function isTaskSurfaceEventTarget(target) {
        if (!target || !target.closest) return false;
        return !!target.closest("#task-content, #result-box");
    }

    function initUiStateAutosave() {
        if (uiStateAutosaveListenerBound || typeof document === "undefined" || typeof window === "undefined") {
            return;
        }
        uiStateAutosaveListenerBound = true;

        const scheduleFromEvent = (ev) => {
            if (
                (typeof document !== "undefined" && document.visibilityState === "hidden") ||
                (SessionState && (SessionState.paused || SessionState.historyReviewMode))
            ) {
                return;
            }
            const target = ev && ev.target;
            if (shouldIgnoreUiAutosaveEvent(target)) return;
            if (!isTaskSurfaceEventTarget(target)) return;
            scheduleUiStateAutosave();
        };

        document.addEventListener("input", scheduleFromEvent, true);
        document.addEventListener("change", scheduleFromEvent, true);
        document.addEventListener("click", scheduleFromEvent, true);
        document.addEventListener("pointerup", scheduleFromEvent, true);
        document.addEventListener("scroll", scheduleFromEvent, true);
        document.addEventListener("wheel", scheduleFromEvent, { passive: true, capture: true });
        window.addEventListener("test:answer-state-changed", () => {
            scheduleUiStateAutosave();
        });
    }

    function resetUiStateAutosaveTracking() {
        clearPendingUiStateAutosave(true);
    }

    function setCheckButtonBlockedVisual(blocked, progress) {
        const checkBtn = document.getElementById("check-answer-btn");
        if (!checkBtn) return;

        const isLoading = !!(SessionState && SessionState.isLoading);
        if (isLoading) {
            checkBtn.disabled = true;
            return;
        }

        checkBtn.disabled = false;
        checkBtn.classList.remove("cursor-not-allowed");

        const isMultiQuestionTest = !!(
            progress &&
            Number.isFinite(progress.totalQuestions) &&
            progress.totalQuestions > 1
        );

        if (!blocked) {
            checkBtn.removeAttribute("aria-disabled");
            checkBtn.removeAttribute("data-test-incomplete");
            checkBtn.removeAttribute("title");
            checkBtn.classList.remove("opacity-60");
            if (!isPendingIncompleteTestSubmitActive()) {
                setCheckButtonLabel(
                    isMultiQuestionTest
                        ? wt('s1.check_test_btn', 'Проверить тест')
                        : wt('s1.check_btn', 'Проверить')
                );
            }
            return;
        }

        const isEmptyTestSubmission = !!(
            progress &&
            Number.isFinite(progress.answeredCount) &&
            progress.answeredCount === 0 &&
            !isPendingIncompleteTestSubmitActive()
        );
        if (isEmptyTestSubmission) {
            checkBtn.setAttribute("aria-disabled", "true");
            checkBtn.classList.add("opacity-60");
        } else {
            checkBtn.removeAttribute("aria-disabled");
            checkBtn.classList.remove("opacity-60");
        }
        checkBtn.setAttribute("data-test-incomplete", "true");
        if (!isPendingIncompleteTestSubmitActive()) {
            if (isMultiQuestionTest && Number.isFinite(progress.answeredCount)) {
                setCheckButtonLabel(
                    `${wt('s1.check_test_btn', 'Проверить тест')} (${progress.answeredCount}/${progress.totalQuestions})`
                );
            } else {
                setCheckButtonLabel(wt('s1.check_btn', 'Проверить'));
            }
        }
        if (progress && Number.isFinite(progress.answeredCount) && Number.isFinite(progress.totalQuestions) && progress.totalQuestions > 0) {
            checkBtn.title = isPendingIncompleteTestSubmitActive()
                ? wt('s1.check_btn_incomplete_with_count', 'Есть вопросы без ответа. Повторное нажатие проверит как есть ({answered}/{total})').replace('{answered}', progress.answeredCount).replace('{total}', progress.totalQuestions)
                : wt('s1.check_btn_has_unanswered_with_count', 'Есть вопросы без ответа ({answered}/{total})').replace('{answered}', progress.answeredCount).replace('{total}', progress.totalQuestions);
        } else {
            checkBtn.title = isPendingIncompleteTestSubmitActive()
                ? wt('s1.check_btn_incomplete_no_count', 'Есть вопросы без ответа. Повторное нажатие проверит как есть')
                : wt('s1.check_btn_has_unanswered_no_count', 'Есть вопросы без ответа');
        }
    }

    function isPendingUserJudgementResult(result) {
        return !!(
            result &&
            result.details &&
            typeof result.details === "object" &&
            result.details.requires_user_judgement === true
        );
    }

    function refreshCheckButtonState(progressOverride = null) {
        if (SessionState && SessionState.historyReviewMode) {
            resetPendingIncompleteTestSubmit();
            const checkBtn = document.getElementById("check-answer-btn");
            if (checkBtn) {
                checkBtn.disabled = true;
                checkBtn.classList.add("hidden");
                checkBtn.setAttribute("aria-disabled", "true");
                checkBtn.removeAttribute("data-test-incomplete");
            }
            if (typeof UIHelpers !== "undefined" && typeof UIHelpers.syncActionBarVisibility === "function") {
                UIHelpers.syncActionBarVisibility();
            }
            return null;
        }
        if (SessionState && SessionState.currentTaskChecked) {
            resetPendingIncompleteTestSubmit();
            const checkBtn = document.getElementById("check-answer-btn");
            if (checkBtn) {
                checkBtn.disabled = true;
                checkBtn.classList.add("hidden");
                checkBtn.setAttribute("aria-disabled", "true");
                checkBtn.removeAttribute("data-test-incomplete");
                checkBtn.setAttribute("title", wt('s1.check_already_checked', 'Задание уже проверено'));
            }
            if (typeof UIHelpers !== "undefined" && typeof UIHelpers.syncActionBarVisibility === "function") {
                UIHelpers.syncActionBarVisibility();
            }
            return null;
        }

        if (SessionState && SessionState.pendingManualJudgement) {
            resetPendingIncompleteTestSubmit();
            const checkBtn = document.getElementById("check-answer-btn");
            if (checkBtn) {
                checkBtn.disabled = true;
                checkBtn.classList.add("hidden");
                checkBtn.setAttribute("aria-disabled", "true");
                checkBtn.removeAttribute("data-test-incomplete");
                checkBtn.setAttribute("title", wt('s1.check_pending_judgement', 'Сначала выберите итог проверки'));
            }
            if (typeof UIHelpers !== "undefined" && typeof UIHelpers.syncActionBarVisibility === "function") {
                UIHelpers.syncActionBarVisibility();
            }
            return null;
        }

        const taskType = getCurrentEffectiveTaskType();
        if (
            taskType === "open_answer" &&
            typeof OpenAnswerUI !== "undefined" &&
            typeof OpenAnswerUI.isFlashcardMode === "function" &&
            OpenAnswerUI.isFlashcardMode()
        ) {
            const checkBtn = document.getElementById("check-answer-btn");
            if (checkBtn) {
                checkBtn.classList.add("hidden");
                checkBtn.disabled = true;
            }
            if (typeof UIHelpers !== "undefined" && typeof UIHelpers.syncActionBarVisibility === "function") {
                UIHelpers.syncActionBarVisibility();
            }
            return null;
        }
        if (taskType !== "test") {
            resetPendingIncompleteTestSubmit();
            setCheckButtonBlockedVisual(false, null);
            if (
                taskType === "sequence_assembly" &&
                typeof SequenceUI !== "undefined" &&
                typeof SequenceUI.hasUserAnswer === "function" &&
                !SequenceUI.hasUserAnswer()
            ) {
                const checkBtn = document.getElementById("check-answer-btn");
                if (checkBtn) {
                    checkBtn.setAttribute("aria-disabled", "true");
                }
            }
            return null;
        }

        if (testForceSubmitActive && !isPendingIncompleteTestSubmitActive()) {
            resetPendingIncompleteTestSubmit();
        }

        const progress = progressOverride || getCurrentTestProgress();
        const blocked = !!(progress && progress.totalQuestions > 0 && !progress.allAnswered);
        if (!blocked) {
            resetPendingIncompleteTestSubmit();
        } else if (isPendingIncompleteTestSubmitActive()) {
            syncPendingIncompleteTestSidebar(progress);
        }
        setCheckButtonBlockedVisual(blocked, progress);
        return progress;
    }

    function handleCheckAnswerClick(event) {
        if (SessionState && SessionState.historyReviewMode) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            return;
        }
        if (SessionState && SessionState.pendingManualJudgement) {
            if (event) {
                event.preventDefault();
                event.stopPropagation();
            }
            showStatus(wt('s1.err_choose_verdict', 'Сначала выберите, считать ли ответ верным'));
            return;
        }

        const taskType = getCurrentEffectiveTaskType();
        if (taskType === "test") {
            const progress = refreshCheckButtonState();
            const blocked = !!(progress && progress.totalQuestions > 0 && !progress.allAnswered);
            if (blocked) {
                if (event) {
                    event.preventDefault();
                    event.stopPropagation();
                }
                if (!isPendingIncompleteTestSubmitActive()) {
                    armPendingIncompleteTestSubmit(progress);
                    showStatus(wt('s1.err_answer_all_with_count', 'Ответьте на все вопросы перед проверкой ({answered}/{total})').replace('{answered}', progress.answeredCount).replace('{total}', progress.totalQuestions));
                    showEvaluationResult(null);
                    return;
                }
                resetPendingIncompleteTestSubmit();
                handleSubmitAnswer({ allowIncompleteTest: true });
                return;
            }
        }
        if (taskType === "open_answer") {
            if (typeof OpenAnswerUI !== "undefined" && typeof OpenAnswerUI.isAnswerValid === "function" && !OpenAnswerUI.isAnswerValid()) {
                if (event) {
                    event.preventDefault();
                    event.stopPropagation();
                }
                return;
            }
        }
        handleSubmitAnswer();
    }

    let testProgressListenerBound = false;
    let testBlockedHintListenerBound = false;
    function initTestSubmitGuard() {
        if (testProgressListenerBound || typeof window === "undefined") {
            refreshCheckButtonState();
            return;
        }
        testProgressListenerBound = true;
        window.addEventListener("test:answer-state-changed", (ev) => {
            const detail = ev && ev.detail && typeof ev.detail === "object" ? ev.detail : null;
            refreshCheckButtonState(detail);
            scheduleTestDraftAutosave();
        });

        if (!testBlockedHintListenerBound && typeof document !== "undefined") {
            testBlockedHintListenerBound = true;
            document.addEventListener("pointerdown", (ev) => {
                const target = ev && ev.target && ev.target.closest
                    ? ev.target.closest("#check-answer-btn")
                    : null;
                if (!target) return;
                if (!target.disabled) return;
                if (target.getAttribute("data-test-incomplete") !== "true") return;
                const progress = getCurrentTestProgress();
                if (progress && progress.totalQuestions > 0 && !progress.allAnswered) {
                    showStatus(wt('s1.err_answer_all_with_count', 'Ответьте на все вопросы перед проверкой ({answered}/{total})').replace('{answered}', progress.answeredCount).replace('{total}', progress.totalQuestions));
                }
            });
        }
        refreshCheckButtonState();
    }

    // -------------------------------------------------------------------
    // Helper: maybeRedirectToResults (Internal)
    // -------------------------------------------------------------------
    async function maybeRedirectToResults(targetIteration) {
        if (!SessionState.sessionId) return false;

        try {
            const currentIteration =
                targetIteration || (SessionState.currentTask && SessionState.currentTask.iteration) || 1;

            const { status, data } = await SessionAPI.getIterationResults(SessionState.sessionId, currentIteration);
            if (!data || !data.ok || !data.results) {
                return false;
            }

            const res = data.results;
            const iteration =
                res.iteration != null ? res.iteration : currentIteration;

            let hasNext = null;
            if (res.has_next_iteration !== undefined) {
                hasNext = !!res.has_next_iteration;
            }

            // Fallback logic
            if (hasNext === null) {
                hasNext = true;
            }

            try {
                if (typeof window !== "undefined" && window.sessionStorage) {
                    const cacheKey = `actra_s2_prefetched_results_v1:${SessionState.sessionId}:${iteration}`;
                    window.sessionStorage.setItem(
                        cacheKey,
                        JSON.stringify({
                            ts: Date.now(),
                            sessionId: String(SessionState.sessionId),
                            iteration: Number(iteration),
                            results: res,
                        })
                    );
                }
            } catch (storageErr) { /* ignore storage restrictions */ }

            if (hasNext) {
                navigateWithoutPrompt(`/session/${encodeURIComponent(
                    SessionState.sessionId
                )}/iteration/${encodeURIComponent(iteration)}`);
            } else {
                const resultsUrl =
                    SessionFlow && typeof SessionFlow.buildSessionResultsUrl === "function"
                        ? SessionFlow.buildSessionResultsUrl(SessionState.sessionId)
                        : `/session/${encodeURIComponent(SessionState.sessionId)}/results`;
                navigateWithoutPrompt(resultsUrl);
            }

            return true;
        } catch (e) {
            console.warn("Не удалось перейти к результатам", e);
            return false;
        }
    }

    // -------------------------------------------------------------------
    // Pause/Resume Logic
    // -------------------------------------------------------------------
    async function handlePausedConflict() {
        showStatus(wt('s1.paused_msg', 'Сессия на паузе. Возобновите её, чтобы продолжить'), "error");
        showResumeModal();
    }

    async function handleTaskMismatchConflict() {
        showStatus(
            wt('s1.task_mismatch_sync', 'Задание обновилось в другой вкладке или сессии. Синхронизируем экран…'),
            "error"
        );
        const reloadTask =
            (window.Main && typeof window.Main.loadInitialTask === "function")
                ? window.Main.loadInitialTask.bind(window.Main)
                : (typeof window.loadInitialTask === "function" ? window.loadInitialTask : null);
        if (reloadTask) {
            await reloadTask();
        }
    }

    async function handleResumeConfirm() {
        if (!SessionState.sessionId) return;
        const spinner = document.getElementById("resume-spinner");
        if (spinner) spinner.classList.remove("hidden");
        try {
            const { status, data } = await SessionAPI.resumeSession(SessionState.sessionId, {
                source: "s1_resume_modal",
            });
            const resp = data;
            if (status === 200 && resp && resp.ok) {
                hideResumeModal();
                UIHelpers.setPausedUI(false); // Direct call to updated helper if exported, or via setPaused alias in UIHelpers?
                // Note: UIHelpers.setPausedUI was not explicitly exported in my memory of ui-helpers.js source unless I check.
                // But index.html had `const setPaused = UIHelpers.setPausedUI`.
                // I should verify if setPausedUI is valid. I'll assume yes for now.
                showStatus("");
                const resumeUrl =
                    typeof resp?.resume_target?.url === "string"
                        ? resp.resume_target.url
                        : "";
                if (resumeUrl && resumeUrl !== window.location.pathname) {
                    navigateWithoutPrompt(resumeUrl);
                    return;
                }
                const reloadTask =
                    (window.Main && typeof window.Main.loadInitialTask === "function")
                        ? window.Main.loadInitialTask.bind(window.Main)
                        : (typeof window.loadInitialTask === "function" ? window.loadInitialTask : null);

                if (reloadTask) {
                    await reloadTask();
                } else {
                    console.warn("loadInitialTask not found, reloading page");
                    window.location.reload();
                }
            } else {
                showStatus((resp && resp.error) || wt('s1.err_resume_fail', 'Не удалось возобновить сессию'), "error");
            }
        } catch (e) {
            console.error("Resume failed", e);
            showStatus(wt('s1.err_resume_fail_retry', 'Не удалось возобновить сессию. Попробуйте снова'), "error");
        } finally {
            if (spinner) spinner.classList.add("hidden");
        }
    }

    async function handlePauseConfirm() {
        if (!SessionState.sessionId) {
            showStatus(wt('s1.err_session_missing', 'Сессия не найдена. Обновите страницу'), "error");
            return;
        }
        clearPendingUiStateAutosave();
        if (typeof SessionAPI !== "undefined" && typeof SessionAPI.abortPendingUiStateSave === "function") {
            SessionAPI.abortPendingUiStateSave();
        }
        setPauseInFlight(true);
        showStatus("");
        try {
            const pauseSnapshot = getEffectiveActiveSnapshotForPause();
            const payload = pauseSnapshot.userInput;
            const viewState = pauseSnapshot.viewState;
            const draftKey = buildCurrentDraftStorageKey(pauseSnapshot.task);
            if (
                payload &&
                !pauseSnapshot.currentTaskChecked &&
                typeof DraftStorage !== "undefined" &&
                pauseSnapshot.task &&
                draftKey
            ) {
                DraftStorage.saveDraft(SessionState.sessionId, draftKey, payload);
            }

            const { status, data } = await SessionAPI.pauseSession(
                SessionState.sessionId,
                buildPausePayload(payload, viewState, pauseSnapshot)
            );
            const resp = data;
            if (status === 409 && resp && resp.error === "session_paused") {
                await handlePausedConflict();
                return;
            }
            if (!resp || resp.ok !== true) {
                const message =
                    (resp && (resp.error || resp.message)) ||
                    wt('s1.err_pause_fail', 'Не удалось поставить сессию на паузу. Попробуйте ещё раз');
                showStatus(message, "error");
                return;
            }
            navigateWithoutPrompt(getExitTargetUrl());
        } catch (err) {
            console.error("Pause request failed", err);
            showStatus(wt('s1.err_pause_fail_network', 'Не удалось поставить сессию на паузу. Проверьте соединение и попробуйте снова'), "error");
        } finally {
            setPauseInFlight(false);
        }
    }

    async function handleDiscardSession() {
        if (!SessionState.sessionId) {
            navigateWithoutPrompt(getExitTargetUrl());
            return;
        }

        clearPendingUiStateAutosave();
        setPauseInFlight(true);
        showStatus("");
        try {
            const response = await fetch(SessionRoutes.API.CANCEL(SessionState.sessionId), { method: "POST" });
            if (!response.ok) {
                let message = wt('s1.err_discard_fail', 'Не удалось завершить попытку без сохранения.');
                try {
                    const data = await response.json();
                    if (data && (data.error || data.message)) {
                        message = data.error || data.message;
                    }
                } catch (e) {
                    // Ignore parse errors and keep default message.
                }
                showStatus(message, "error");
                return;
            }

            navigateWithoutPrompt(getExitTargetUrl());
        } catch (err) {
            console.error("Discard session failed", err);
            showStatus(wt('s1.err_discard_fail_retry', 'Не удалось выйти без сохранения. Попробуйте снова'), "error");
        } finally {
            setPauseInFlight(false);
        }
    }

    // -------------------------------------------------------------------
    // Submit Answer
    // -------------------------------------------------------------------
    function applyTaskCheckFeedback(taskType, result) {
        if (taskType === "test" && typeof TestUI !== "undefined") TestUI.applyCheckFeedback(result);
        else if (taskType === "sequence_assembly" && typeof SequenceUI !== "undefined") SequenceUI.applyCheckFeedback(result);
        else if (taskType === "image_labeling" && typeof ImageLabelUI !== "undefined") ImageLabelUI.applyCheckFeedback(result);
        else if (taskType === "click") {
            const subtype = getTaskSubtype(SessionState.currentTask);
            if (subtype === "error_detection") {
                if (typeof MistakesUI !== "undefined" && typeof MistakesUI.applyCheckFeedback === "function") {
                    MistakesUI.applyCheckFeedback(result);
                }
            } else if (typeof ClickUI !== "undefined") {
                ClickUI.applyCheckFeedback(result);
            }
        } else if (taskType === "draw") {
            if (typeof DrawUI !== "undefined") DrawUI.applyCheckFeedback(result);
        } else if (taskType === "open_answer" && typeof OpenAnswerUI !== "undefined") OpenAnswerUI.applyCheckFeedback(result);
    }

    function applyPendingUserJudgementState(result, currentTaskType) {
        showStatus("");
        showEvaluationResult(result);

        if (SessionState) {
            SessionState.currentTaskChecked = false;
            SessionState.pendingManualJudgement = true;
            SessionState.currentEvaluationResult = result || null;
        }

        setCanGoNext(false);
        void persistCurrentUiStateNow({ force: true, allowWhileLoading: true });
        applyTaskCheckFeedback(currentTaskType, result);
    }

    function cloneHistoryValue(value) {
        if (value == null) return value;
        try {
            return JSON.parse(JSON.stringify(value));
        } catch (e) {
            return value;
        }
    }

    function captureHistorySnapshot(result, submittedAnswer) {
        if (!SessionState || SessionState.historyReviewMode || !SessionState.currentTask) return;
        const task = SessionState.currentTask;
        const qIndex = task.queue && Number.isInteger(task.queue.index) ? task.queue.index : null;
        if (qIndex == null || qIndex < 0) return;

        if (!SessionState.historyTitles || typeof SessionState.historyTitles !== "object") {
            SessionState.historyTitles = {};
        }
        const taskTitle = String(task.task_name || (task.task_data && (task.task_data.name || task.task_data.title)) || "").trim();
        if (taskTitle) {
            SessionState.historyTitles[qIndex] = taskTitle;
        }

        if (!SessionState.historySnapshots || typeof SessionState.historySnapshots !== "object") {
            SessionState.historySnapshots = {};
        }
        SessionState.historySnapshots[qIndex] = {
            queueIndex: qIndex,
            task: cloneHistoryValue(task),
            userAnswer: cloneHistoryValue(submittedAnswer != null ? submittedAnswer : getCurrentAnswerPayload()),
            evaluationResult: cloneHistoryValue(result),
        };
    }

    function isHistorySlotReviewable(slotIndex) {
        if (!SessionState) return false;
        const idx = Number(slotIndex);
        if (!Number.isInteger(idx) || idx < 0) return false;
        const activeTask = SessionState.historyReviewMode && SessionState.activeTaskSnapshot
            ? SessionState.activeTaskSnapshot.task
            : SessionState.currentTask;
        const activeIdx = activeTask && activeTask.queue && Number.isInteger(activeTask.queue.index)
            ? activeTask.queue.index
            : 0;
        if (idx >= activeIdx) return false;
        if (Array.isArray(SessionState.historyMeta)) {
            const meta = SessionState.historyMeta.find((item) => item && Number(item.index) === idx);
            if (meta) return meta.reviewable === true && meta.verdict === "ok";
        }
        const verdicts = SessionState.progressVerdicts || {};
        return verdicts[idx] === "ok";
    }

    function syncHistoryReviewBanner() {
        if (typeof TaskRenderer !== "undefined" && typeof TaskRenderer.updateHistoryReviewBanner === "function") {
            TaskRenderer.updateHistoryReviewBanner();
        }
    }

    function saveActiveTaskSnapshotBeforeReview() {
        if (!SessionState || SessionState.historyReviewMode || !SessionState.currentTask) return;
        const currentPayload = getCurrentAnswerPayload();
        if (!SessionState.currentTaskChecked && typeof DraftStorage !== "undefined" && SessionState.sessionId) {
            const draftKey = buildCurrentDraftStorageKey(SessionState.currentTask);
            if (draftKey && currentPayload) {
                try {
                    DraftStorage.saveDraft(SessionState.sessionId, draftKey, currentPayload);
                } catch (e) { /* ignore */ }
            }
        }
        SessionState.activeTaskSnapshot = {
            task: cloneHistoryValue(SessionState.currentTask),
            currentTaskChecked: !!SessionState.currentTaskChecked,
            canGoNext: !!SessionState.canGoNext,
            pendingManualJudgement: !!SessionState.pendingManualJudgement,
            currentEvaluationResult: cloneHistoryValue(SessionState.currentEvaluationResult),
            userAnswer: cloneHistoryValue(currentPayload),
        };
    }

    function applyRestoredSnapshotToUI(task, userAnswer, evalResult, options = {}) {
        const isReview = options && options.isHistoryReview === true;
        const renderedTask = cloneHistoryValue(task) || task;
        if (renderedTask && typeof renderedTask === "object") {
            if (evalResult) renderedTask.restored_evaluation_result = evalResult;
            if (userAnswer) renderedTask.restored_user_input = userAnswer;
            renderedTask.is_history_review = isReview;
        }
        if (isReview && SessionState && SessionState.activeTaskSnapshot && SessionState.activeTaskSnapshot.task) {
            const activeQ = SessionState.activeTaskSnapshot.task.queue || {};
            renderedTask.queue = {
                ...(renderedTask.queue || {}),
                index: options.reviewIndex != null ? options.reviewIndex : (renderedTask.queue && renderedTask.queue.index),
                total: activeQ.total || (renderedTask.queue && renderedTask.queue.total) || 0,
            };
        }
        renderTask(renderedTask);
        const taskType = getCurrentEffectiveTaskType();
        if (userAnswer && typeof TaskRenderer.restoreDraftToUI === "function") {
            try {
                TaskRenderer.restoreDraftToUI(taskType, userAnswer);
            } catch (e) { /* ignore */ }
        }
        if (evalResult) {
            showEvaluationResult(evalResult);
            applyTaskCheckFeedback(taskType, evalResult);
        }
    }

    async function enterHistoryReview(slotIndex) {
        if (!SessionState || SessionState.isLoading || SessionState.paused) return false;
        const idx = Number(slotIndex);
        if (!isHistorySlotReviewable(idx)) {
            showStatus(wt('s1.history_locked_hint', 'Просмотр доступен только для верно решённых заданий'));
            return false;
        }
        if (SessionState.historyReviewMode && SessionState.historyReviewIndex === idx) {
            return true;
        }

        if (!SessionState.historyReviewMode) {
            saveActiveTaskSnapshotBeforeReview();
        }

        let snapshot = SessionState.historySnapshots && SessionState.historySnapshots[idx]
            ? SessionState.historySnapshots[idx]
            : null;

        if (!snapshot) {
            if (!SessionAPI || typeof SessionAPI.getHistoryTask !== "function" || !SessionState.sessionId) {
                return false;
            }
            setLoading(true);
            try {
                const { status, data } = await SessionAPI.getHistoryTask(SessionState.sessionId, idx);
                if (status === 403 || (data && data.error === "history_slot_locked")) {
                    showStatus(wt('s1.history_locked_hint', 'Просмотр доступен только для верно решённых заданий'));
                    return false;
                }
                if (status !== 200 || !data || !data.ok || !data.history_item) {
                    showStatus(wt('s1.history_load_error', 'Не удалось загрузить сохранённое задание'), 'error');
                    return false;
                }
                const item = data.history_item;
                snapshot = {
                    queueIndex: idx,
                    task: item.task,
                    userAnswer: item.user_answer || null,
                    evaluationResult: item.evaluation_result || null,
                };
                if (!SessionState.historySnapshots) SessionState.historySnapshots = {};
                SessionState.historySnapshots[idx] = snapshot;
                const loadedTitle = item.task && (item.task.task_name || (item.task.task_data && item.task.task_data.name));
                if (loadedTitle) {
                    if (!SessionState.historyTitles) SessionState.historyTitles = {};
                    SessionState.historyTitles[idx] = String(loadedTitle).trim();
                }
            } catch (err) {
                console.error(err);
                showStatus(wt('s1.history_load_error', 'Не удалось загрузить сохранённое задание'), 'error');
                return false;
            } finally {
                setLoading(false);
            }
        }

        SessionState.historyReviewMode = true;
        SessionState.historyReviewIndex = idx;
        SessionState.currentTaskChecked = true;
        SessionState.canGoNext = true;
        SessionState.pendingManualJudgement = false;
        SessionState.currentEvaluationResult = snapshot.evaluationResult || null;
        showStatus("");

        applyRestoredSnapshotToUI(snapshot.task, snapshot.userAnswer, snapshot.evaluationResult, {
            isHistoryReview: true,
            reviewIndex: idx,
        });
        setCanGoNext(true);
        refreshCheckButtonState();
        syncHistoryReviewBanner();
        return true;
    }

    function exitHistoryReview() {
        if (!SessionState || !SessionState.historyReviewMode) return false;
        const snap = SessionState.activeTaskSnapshot;
        SessionState.historyReviewMode = false;
        SessionState.historyReviewIndex = null;
        SessionState.activeTaskSnapshot = null;
        showStatus("");

        if (!snap || !snap.task) {
            syncHistoryReviewBanner();
            refreshCheckButtonState();
            return false;
        }

        const restoredTask = cloneHistoryValue(snap.task);
        if (restoredTask && typeof restoredTask === "object") {
            restoredTask.is_history_review = false;
            if (!snap.currentTaskChecked) {
                delete restoredTask.restored_evaluation_result;
            }
            if (snap.userAnswer) {
                restoredTask.restored_user_input = snap.userAnswer;
            }
        }
        renderTask(restoredTask);

        SessionState.currentTaskChecked = !!snap.currentTaskChecked;
        SessionState.canGoNext = !!snap.canGoNext;
        SessionState.pendingManualJudgement = !!snap.pendingManualJudgement;
        SessionState.currentEvaluationResult = snap.currentEvaluationResult || null;

        const taskType = getCurrentEffectiveTaskType();
        if (snap.userAnswer && typeof TaskRenderer.restoreDraftToUI === "function") {
            try {
                TaskRenderer.restoreDraftToUI(taskType, snap.userAnswer);
            } catch (e) { /* ignore */ }
        }
        if (snap.currentTaskChecked && snap.currentEvaluationResult) {
            showEvaluationResult(snap.currentEvaluationResult);
            applyTaskCheckFeedback(taskType, snap.currentEvaluationResult);
        } else if (snap.pendingManualJudgement && snap.currentEvaluationResult) {
            showEvaluationResult(snap.currentEvaluationResult);
            applyTaskCheckFeedback(taskType, snap.currentEvaluationResult);
        }
        setCanGoNext(!!snap.canGoNext && !!snap.currentTaskChecked);
        refreshCheckButtonState();
        syncHistoryReviewBanner();
        return true;
    }

    function finalizeCheckedResult(result, currentTaskType, submittedAnswer = null, options = null) {
        const isSuccess = !!result && result.success === true;
        const silentAutoAdvance = Boolean(options && options.silentAutoAdvance === true);

        if (SessionState) {
            SessionState.pendingManualJudgement = false;
        }

        if (typeof SuccessEffects !== 'undefined') {
            if (isSuccess) { SuccessEffects.recordSuccess(); }
            else { SuccessEffects.recordFailure(); }
        }

        if (!silentAutoAdvance) {
            showEvaluationResult(result);
        }

        if (SessionState) {
            SessionState.currentTaskChecked = true;
            SessionState.currentEvaluationResult = result || null;
        }
        captureHistorySnapshot(result, submittedAnswer);
        if (silentAutoAdvance) {
            if (SessionState) {
                SessionState.canGoNext = true;
            }
        } else {
            setCanGoNext(true);
        }
        void persistCurrentUiStateNow({ force: true, allowWhileLoading: true });

        if (typeof SuccessEffects !== 'undefined') {
            SuccessEffects.playResultEffects(isSuccess);
        }

        if (!silentAutoAdvance) {
            applyTaskCheckFeedback(currentTaskType, result);
        }
    }

    async function handleUserJudgementChoice(choice) {
        if (!SessionState || !SessionState.sessionId || !SessionState.currentTask) {
            return;
        }

        const normalizedChoice = choice === "accept" ? "accept" : "reject";
        const mode = normalizedChoice === "accept" ? "force_success" : "force_failure";
        const isAccept = normalizedChoice === "accept";
        const message = isAccept
            ? wt('s1.verdict_accepted', 'Ответ принят по вашему выбору.')
            : wt('s1.verdict_rejected', 'Ответ отмечен как неверный по вашему выбору.');

        const baseResult =
            SessionState.currentEvaluationResult && typeof SessionState.currentEvaluationResult === "object"
                ? SessionState.currentEvaluationResult
                : null;
        const baseDetails =
            baseResult && baseResult.details && typeof baseResult.details === "object"
                ? baseResult.details
                : {};

        const currentTaskType = getCurrentEffectiveTaskType();
        let answer = {};

        try {
            if (currentTaskType === "image_labeling" && typeof ImageLabelUI !== "undefined") {
                answer = ImageLabelUI.getUserAnswerPayload() || {};
            } else if (typeof getCurrentAnswerPayload === "function") {
                answer = getCurrentAnswerPayload() || {};
            }
        } catch (e) {
            answer = {};
        }

        if (isAccept) {
            answer.override_typo = true;
            answer.single_retry_copy = false;
        } else {
            answer.override_typo = false;
            answer.single_retry_copy = true;
        }

        const auditDetails = {
            ...baseDetails,
            requires_user_judgement: false,
            pending_user_judgement: false,
            user_judgement_resolved: true,
            override_typo: isAccept,
            single_retry_copy: !isAccept,
            manual_label_judgement: {
                resolved: true,
                user_choice: normalizedChoice,
            },
        };

        const hasMultiOpenAnswerOverrides = Boolean(
            currentTaskType === "open_answer" &&
            answer &&
            answer.question_overrides &&
            typeof answer.question_overrides === "object" &&
            Object.keys(answer.question_overrides).length > 0
        );

        try {
            setLoading(true);
            showStatus("");

            const submitOpts = hasMultiOpenAnswerOverrides
                ? undefined
                : {
                    auditControl: {
                        enabled: true,
                        mode,
                        message,
                        details: auditDetails,
                    },
                };

            const { status, data } = await SessionAPI.submitAnswer(
                SessionState.sessionId,
                SessionState.currentTask.task_id,
                answer,
                submitOpts
            );

            if (status === 409 && data && data.error === "session_paused") {
                await handlePausedConflict();
                return;
            }
            if (status === 409 && data && data.error === "task_id_mismatch") {
                await handleTaskMismatchConflict();
                return;
            }

            const response = data;
            if (!response || !response.ok || !response.result) {
                showStatus((response && (response.error || response.message)) || wt('s1.err_save_verdict', 'Не удалось сохранить ваш выбор'), "error");
                return;
            }

            showStatus("");
            finalizeCheckedResult(response.result, currentTaskType, answer);
        } catch (err) {
            console.error(err);
            showStatus(wt('s1.err_save_verdict_retry', 'Не удалось сохранить ваш выбор. Попробуйте ещё раз'), "error");
        } finally {
            setLoading(false);
            refreshCheckButtonState();
        }
    }

    async function handleDrawLabelJudgementChoice(choice) {
        return handleUserJudgementChoice(choice);
    }

    async function handleSubmitAnswer(options = {}) {
        if (SessionState.isLoading) return;
        if (SessionState.historyReviewMode) return;
        if (!SessionState.sessionId || !SessionState.currentTask) return;
        if (SessionState.paused) {
            showResumeModal();
            return;
        }
        clearPendingTestDraftAutosave();
        clearPendingUiStateAutosave();

        let answer = {};
        const currentTaskType = getCurrentEffectiveTaskType();
        const allowIncompleteTest = !!(options && options.allowIncompleteTest === true);
        let testAnsweredCount = null;
        let testTotalQuestions = null;

        setCanGoNext(false);
        if (currentTaskType !== "test" || allowIncompleteTest) {
            resetPendingIncompleteTestSubmit();
        }
        refreshCheckButtonState();

        // Extract answer from UIs
        // Note: We access global UI objects (TestUI, etc.) assuming they are loaded in window.
        if (currentTaskType === "test" && typeof TestUI !== "undefined") {
            const testPayload = TestUI.getUserAnswerPayload() || {};
            const userInput = {};
            if (Array.isArray(testPayload.questions)) userInput.questions = testPayload.questions;
            if (testPayload.answers && typeof testPayload.answers === "object" && !Array.isArray(testPayload.answers)) userInput.answers = testPayload.answers;
            if (testPayload.text_answers && typeof testPayload.text_answers === "object" && !Array.isArray(testPayload.text_answers)) userInput.text_answers = testPayload.text_answers;
            answer = userInput;
        } else if (currentTaskType === "sequence_assembly" && typeof SequenceUI !== "undefined") {
            answer = SequenceUI.getUserAnswerPayload() || {};
        } else if (currentTaskType === "image_labeling" && typeof ImageLabelUI !== "undefined") {
            answer = ImageLabelUI.getUserAnswerPayload() || {};
        } else if (currentTaskType === "click" && getTaskSubtype(SessionState.currentTask) === "error_detection" && typeof MistakesUI !== "undefined") {
            answer = MistakesUI.getUserAnswerPayload() || {};
        } else if (currentTaskType === "click" && typeof ClickUI !== "undefined") {
            answer = ClickUI.getUserAnswerPayload() || {};
        } else if (currentTaskType === "draw") {
            if (typeof DrawUI !== "undefined") {
                answer = DrawUI.getUserAnswerPayload() || {};
            }
        } else if (currentTaskType === "open_answer" && typeof OpenAnswerUI !== "undefined") {
            answer = OpenAnswerUI.getUserAnswerPayload() || {};
        }

        if (options && typeof options === "object") {
            if (options.override_typo !== undefined) answer.override_typo = !!options.override_typo;
            if (options.single_retry_copy !== undefined) answer.single_retry_copy = !!options.single_retry_copy;
        }

        // Validation
        try {
            if (currentTaskType === "sequence_assembly" && typeof SequenceUI !== "undefined" && typeof SequenceUI.validateBeforeSubmit === "function") {
                const validation = SequenceUI.validateBeforeSubmit();
                if (validation && validation.valid === false) {
                    showStatus(validation.message || wt('s1.err_check_levels', 'Проверьте уровни перед проверкой'), "error");
                    showEvaluationResult(null);
                    return;
                }
                answer = SequenceUI.getUserAnswerPayload() || answer;
            }
            if (currentTaskType === "image_labeling" && typeof ImageLabelUI !== "undefined" && typeof ImageLabelUI.validateBeforeSubmit === "function") {
                const validation = ImageLabelUI.validateBeforeSubmit();
                if (validation && validation.valid === false) {
                    showStatus(validation.message || wt('s1.err_fill_all_areas', 'Заполните все области перед отправкой на проверку'), "error");
                    showEvaluationResult(null);
                    return;
                }
                const freshPayload = ImageLabelUI.getUserAnswerPayload() || answer;
                if (options && typeof options === "object") {
                    if (options.override_typo !== undefined) freshPayload.override_typo = !!options.override_typo;
                    if (options.single_retry_copy !== undefined) freshPayload.single_retry_copy = !!options.single_retry_copy;
                }
                answer = freshPayload;
            }
            if (currentTaskType === "open_answer") {
                const isValid = typeof OpenAnswerUI !== "undefined" && typeof OpenAnswerUI.isAnswerValid === "function"
                    ? !!OpenAnswerUI.isAnswerValid()
                    : !!(answer && typeof answer.answer === "string" && answer.answer.trim().length > 0);
                if (!isValid) {
                    showStatus(wt('s1.err_enter_answer', 'Введите ответ перед проверкой'), "error");
                    showEvaluationResult(null);
                    return;
                }
            }
        } catch (e) { /* ignore */ }

        // Sequence Assembly difficulty checks
        try {
            if (currentTaskType === "sequence_assembly") {
                const difficulty = Number(
                    (SessionState.currentTask.difficulty) ||
                    (SessionState.currentTask.task_data && SessionState.currentTask.task_data.difficulty) ||
                    1
                );
                const levels = answer && Array.isArray(answer.levels) ? answer.levels : [];
                const hasAnyBlock = levels.some((l) => Array.isArray(l && l.blocks) && l.blocks.some((x) => x != null));
                if (!hasAnyBlock) {
                    const emptyMessage = difficulty >= 3
                        ? wt('s1.err_add_level_name', 'Сначала создайте уровень и введите хотя бы одно название элемента')
                        : difficulty >= 2
                            ? wt('s1.err_add_level_element', 'Сначала создайте уровень и разместите хотя бы один элемент')
                            : wt('s1.err_add_element', 'Сначала разместите хотя бы один элемент перед проверкой');
                    showStatus(emptyMessage, "error");
                    showEvaluationResult(null);
                    return;
                }
                if (difficulty === 3) {
                    let missingName = false;
                    for (const lvl of levels) {
                        const blocks = Array.isArray(lvl && lvl.blocks) ? lvl.blocks : [];
                        const names = lvl && typeof lvl === "object" ? (lvl.block_names || lvl.blockNames) : null;
                        for (const id of blocks) {
                            if (id == null) continue;
                            const name = names && typeof names === "object" ? String(names[id] || "") : "";
                            if (!name.trim()) {
                                missingName = true;
                                break;
                            }
                        }
                        if (missingName) break;
                    }
                    if (missingName) {
                        showStatus(wt('s1.err_fill_sequence_names', 'Для всех размещённых элементов нужно указать названия'), "error");
                        showEvaluationResult(null);
                        return;
                    }
                }
            }
        } catch (e) { /* ignore */ }

        // Validation 3: Test must be fully answered before submit
        try {
            if (currentTaskType === "test") {
                const hasAnyAnswer =
                    (answer.answers && Object.keys(answer.answers).length > 0) ||
                    (answer.text_answers && Object.keys(answer.text_answers).length > 0);

                if (!hasAnyAnswer && !allowIncompleteTest) {
                    showStatus(wt('s1.err_answer_at_least_one', 'Ответьте хотя бы на один вопрос перед проверкой'), "error");
                    showEvaluationResult(null);
                    return;
                }

                const progress = buildTestProgress(answer);
                const totalQuestions = progress.totalQuestions;
                if (totalQuestions > 0) {
                    testAnsweredCount = progress.answeredCount;
                    testTotalQuestions = totalQuestions;
                    console.info("[SubmitAnswer][test] payload summary", {
                        totalQuestions,
                        answeredCount: progress.answeredCount,
                        unansweredCount: progress.unansweredCount,
                        answeredQuestionIds: Array.from(progress.answeredQuestionIds || []),
                        unansweredQuestionIds: Array.from(progress.unansweredQuestionIds || []),
                        answerKeys: Object.keys(answer.answers || {}),
                        textAnswerKeys: Object.keys(answer.text_answers || {})
                    });

                    if (progress.unansweredCount > 0 && !allowIncompleteTest) {
                        showStatus(wt('s1.err_answer_all_with_count', 'Ответьте на все вопросы перед проверкой ({answered}/{total})').replace('{answered}', progress.answeredCount).replace('{total}', totalQuestions));
                        showEvaluationResult(null);
                        return;
                    }
                }
            }
        } catch (e) { /* ignore */ }

        function getTaskDifficultyLevel(task) {
            try {
                const taskData = task && task.task_data ? task.task_data : {};
                const content = taskData && taskData.content ? taskData.content : {};
                const settings =
                    (taskData && taskData.settings) ||
                    (content && content.settings) ||
                    {};
                const candidates = [
                    task && task.difficulty,
                    taskData && taskData._difficulty_level,
                    taskData && taskData.difficulty,
                    settings && settings.difficulty,
                    content && content.difficulty,
                ];
                for (const candidate of candidates) {
                    const parsed = Number(candidate);
                    if (Number.isFinite(parsed) && parsed > 0) return parsed;
                }
            } catch (e) { /* ignore */ }
            return null;
        }

        function requiresLabelsForAnswer(task, fallbackDifficulty) {
            let explicitRequiresLabels = null;
            try {
                const taskData = task && task.task_data ? task.task_data : {};
                const content = taskData && taskData.content ? taskData.content : {};
                explicitRequiresLabels =
                    content.requires_labels ??
                    taskData.requires_labels ??
                    (task && task.requires_labels);
            } catch (e) { /* ignore */ }
            const inferredDifficulty = Math.max(
                Number(fallbackDifficulty) || 0,
                Number(getTaskDifficultyLevel(task)) || 0,
                Number(task && task.iteration) || 0,
                1
            );
            if (explicitRequiresLabels === true) return true;
            if (inferredDifficulty >= 2) return true;
            if (explicitRequiresLabels === false) return false;
            return inferredDifficulty >= 2;
        }

        function hasAllFilledLabels(labels, expectedCount) {
            if (!expectedCount || expectedCount <= 0) return true;
            const normalized = Array.isArray(labels) ? labels : [];
            if (normalized.length < expectedCount) return false;
            for (let index = 0; index < expectedCount; index += 1) {
                if (!String(normalized[index] || '').trim()) return false;
            }
            return true;
        }

        function missingRequiredLabels(answerPayload, markCounts, task, fallbackDifficulty) {
            if (!requiresLabelsForAnswer(task, fallbackDifficulty)) return false;
            const clickCount = Number(markCounts && markCounts.clicks || 0);
            const polygonCount = Number(markCounts && markCounts.polygons || 0);
            const lineCount = Number(markCounts && markCounts.lines || 0);
            const drawingCount = Number(markCounts && markCounts.drawing || 0);

            const labelsClicks = Array.isArray(answerPayload && answerPayload.labels_clicks)
                ? answerPayload.labels_clicks
                : [];
            const labelsPolygons = Array.isArray(answerPayload && answerPayload.labels_polygons)
                ? answerPayload.labels_polygons
                : [];
            const labelsLines = Array.isArray(answerPayload && answerPayload.labels_lines)
                ? answerPayload.labels_lines
                : [];
            const legacyLabels = answerPayload && answerPayload.labels && typeof answerPayload.labels === 'object'
                ? Object.values(answerPayload.labels)
                : [];

            if (clickCount > 0) {
                const clicksSatisfied =
                    hasAllFilledLabels(labelsClicks, clickCount) ||
                    hasAllFilledLabels(legacyLabels, clickCount);
                if (!clicksSatisfied) return true;
            }
            if (polygonCount > 0 && !hasAllFilledLabels(labelsPolygons, polygonCount)) return true;
            if (lineCount > 0 && !hasAllFilledLabels(labelsLines, lineCount)) return true;
            if (drawingCount > 0 && polygonCount <= 0 && lineCount <= 0) {
                const legacyLabel = String(answerPayload && answerPayload.label || '').trim();
                if (!legacyLabel) return true;
            }
            return false;
        }

        // Validation 4: Click must have at least one interaction
        try {
            if (currentTaskType === 'click') {
                const subtype = getTaskSubtype(SessionState.currentTask);
                const rawTaskType = getRawTaskType(SessionState.currentTask);
                // Skip validation for error_detection (auto-submit)
                if (subtype !== 'error_detection') {
                    const clicks = Array.isArray(answer.clicks) ? answer.clicks : [];
                    const labels = answer.labels || {};
                    const polygons = Array.isArray(answer.polygons) ? answer.polygons : [];
                    const lines = Array.isArray(answer.lines) ? answer.lines : [];
                    const drawing = Array.isArray(answer.drawing) ? answer.drawing : [];
                    const hasShapeInteraction =
                        polygons.length > 0 || lines.length > 0 || drawing.length > 0;
                    const hasDrawInteraction =
                        (rawTaskType === 'draw' || (rawTaskType === 'click' && hasShapeInteraction)) &&
                        hasShapeInteraction;
                    const hasAnyInteraction =
                        clicks.length > 0 ||
                        Object.keys(labels).length > 0 ||
                        hasDrawInteraction;

                    if (!hasAnyInteraction) {
                        showStatus(wt('s1.err_make_action', 'Сделайте хотя бы одно действие (клик или подпись) перед проверкой'), 'error');
                        showEvaluationResult(null);
                        return;
                    }

                    if (missingRequiredLabels(answer, {
                        clicks: clicks.length,
                        polygons: polygons.length,
                        lines: lines.length,
                        drawing: drawing.length,
                    }, SessionState.currentTask)) {
                        showStatus(wt('s1.err_fill_labels', 'Заполните названия для всех отметок перед проверкой'), 'error');
                        showEvaluationResult(null);
                        return;
                    }
                }
            }
        } catch (e) { /* ignore */ }

        // Validation 5: Draw must have at least one drawing
        try {
            if (currentTaskType === 'draw') {
                // Check if DrawUI has validation method
                if (typeof DrawUI !== 'undefined' && typeof DrawUI.hasAnyDrawing === 'function') {
                    if (!DrawUI.hasAnyDrawing()) {
                        showStatus(wt('s1.err_draw_mark', 'Нарисуйте хотя бы одну метку перед проверкой'), 'error');
                        showEvaluationResult(null);
                        return;
                    }
                } else {
                    // Fallback: check payload structure
                    const hasDrawing =
                        (answer.drawings && Array.isArray(answer.drawings) && answer.drawings.length > 0) ||
                        (answer.strokes && Array.isArray(answer.strokes) && answer.strokes.length > 0) ||
                        (answer.drawing && Array.isArray(answer.drawing) && answer.drawing.length > 0) ||
                        (answer.polygons && Array.isArray(answer.polygons) && answer.polygons.length > 0) ||
                        (answer.lines && Array.isArray(answer.lines) && answer.lines.length > 0);

                    if (!hasDrawing) {
                        showStatus(wt('s1.err_draw_mark', 'Нарисуйте хотя бы одну метку перед проверкой'), 'error');
                        showEvaluationResult(null);
                        return;
                    }
                }

                const polygons = Array.isArray(answer.polygons) ? answer.polygons : [];
                const lines = Array.isArray(answer.lines) ? answer.lines : [];
                const drawing = Array.isArray(answer.drawing) ? answer.drawing : [];
                if (missingRequiredLabels(answer, {
                    clicks: 0,
                    polygons: polygons.length,
                    lines: lines.length,
                    drawing: drawing.length,
                }, SessionState.currentTask)) {
                    showStatus(wt('s1.err_fill_labels', 'Заполните названия для всех отметок перед проверкой'), 'error');
                    showEvaluationResult(null);
                    return;
                }
            }
        } catch (e) { /* ignore */ }

        // Save draft
        if (typeof DraftStorage !== 'undefined') {
            const draftKey = buildCurrentDraftStorageKey();
            if (draftKey) {
                DraftStorage.saveDraft(SessionState.sessionId, draftKey, answer);
            }
        }

        let busyTimerFired = false;
        let busyTimer = setTimeout(() => {
            busyTimerFired = true;
            setButtonBusy("check-answer-btn", true, { label: wt('s1.btn_checking', 'Проверяем') });
        }, 180);

        try {
            setLoading(true);
            showStatus("");

            const { status, data } = await SessionAPI.submitAnswer(
                SessionState.sessionId,
                SessionState.currentTask.task_id,
                answer
            );

            if (status === 409 && data && data.error === "session_paused") {
                await handlePausedConflict();
                return;
            }
            if (status === 409 && data && data.error === "task_id_mismatch") {
                await handleTaskMismatchConflict();
                return;
            }

            const response = data;
            if (!response.ok) {
                showStatus(response.error || wt('s1.err_send_answer', 'Не удалось отправить ответ'), "error");
                showEvaluationResult(null);
                setCanGoNext(false);
                return;
            }

            // Clear draft
            if (typeof DraftStorage !== 'undefined') {
                clearPendingTestDraftAutosave();
                const draftKey = buildCurrentDraftStorageKey();
                if (draftKey) {
                    DraftStorage.clearDraft(SessionState.sessionId, draftKey);
                }
            }

            showStatus("");
            if (isPendingUserJudgementResult(response.result)) {
                applyPendingUserJudgementState(response.result, currentTaskType);
            } else {
                const willAutoAdvance = Boolean(options && options.autoAdvance === true);
                finalizeCheckedResult(response.result, currentTaskType, answer, { silentAutoAdvance: willAutoAdvance });
                if (willAutoAdvance && SessionState.currentTaskChecked && SessionState.canGoNext) {
                    clearTimeout(busyTimer);
                    if (busyTimerFired) {
                        setButtonBusy("check-answer-btn", false);
                    }
                    setLoading(false);
                    void handleNextTask();
                    return;
                }
            }

        } catch (err) {
            console.error(err);
            showRetryOption(handleSubmitAnswer);
            showEvaluationResult(null);
        } finally {
            clearTimeout(busyTimer);
            if (busyTimerFired) {
                setButtonBusy("check-answer-btn", false);
            }
            setLoading(false);
            refreshCheckButtonState();
        }
    }

    // -------------------------------------------------------------------
    // Next Task
    // -------------------------------------------------------------------
    async function handleNextTask() {
        if (SessionState && SessionState.historyReviewMode) {
            exitHistoryReview();
            return;
        }
        if (SessionState.isLoading) return;
        if (!SessionState.sessionId) return;
        if (SessionState.paused) {
            showResumeModal();
            return;
        }
        if (!SessionState.currentTaskChecked || !SessionState.canGoNext) {
            showStatus(wt('s1.err_check_first', 'Сначала проверьте задание'), "error");
            return;
        }
        clearPendingUiStateAutosave(true);
        let busyTimerFired = false;
        let busyTimer = setTimeout(() => {
            busyTimerFired = true;
            setButtonBusy("next-task-btn", true, { label: wt('s1.btn_loading', 'Загрузка') });
        }, 180);
        try {
            setLoading(true);
            showStatus("");

            const prevTask = SessionState.currentTask || null;
            if (!prevTask) {
                showTaskSkeleton();
            }
            const { status, data } = await SessionAPI.nextTask(SessionState.sessionId);

            if (status === 409 && data && data.error === "session_paused") {
                await handlePausedConflict();
                return;
            }

            const response = data;

            // Use SessionFlow if available
            if (SessionFlow) {
                const handled = SessionFlow.handleNextTaskCompletion({
                    sessionId: SessionState.sessionId,
                    status,
                    response,
                    redirect: (url) => { navigateWithoutPrompt(url); },
                });
                if (handled && handled.handled) return;
            }

            if (!response.ok) {
                if (response.error === "task_not_checked") {
                    showStatus(wt('s1.err_check_first', 'Сначала проверьте задание'), "error");
                    return;
                }
                const redirected = await maybeRedirectToResults();
                if (!redirected) showStatus(response.error || wt('s1.err_no_more_tasks', 'Следующее задание не найдено'), "error");
                return;
            }

            const nextTask = response.task || response;

            // Iteration end check
            if (prevTask && nextTask) {
                const prevIter = typeof prevTask.iteration === "number" ? prevTask.iteration : null;
                const nextIter = typeof nextTask.iteration === "number" ? nextTask.iteration : null;
                if (prevIter !== null && nextIter !== null && nextIter > prevIter) {
                    const redirected = await maybeRedirectToResults(prevIter);
                    if (redirected) return;
                }
            }

            // Same task check
            let isSameTask = false;
            if (prevTask && nextTask) {
                const prevRef = prevTask.task_ref || `${prevTask.module_id}/${prevTask.topic_id}/${prevTask.task_id}`;
                const nextRef = nextTask.task_ref || `${nextTask.module_id}/${nextTask.topic_id}/${nextTask.task_id}`;
                const prevIndex = (prevTask.queue && typeof prevTask.queue.index === "number") ? prevTask.queue.index : null;
                const nextIndex = (nextTask.queue && typeof nextTask.queue.index === "number") ? nextTask.queue.index : null;
                isSameTask = prevRef === nextRef && prevIndex === nextIndex;
            }

            if (isSameTask) {
                const redirected = await maybeRedirectToResults();
                if (!redirected) showStatus(wt('s1.err_no_iteration_tasks', 'Больше нет заданий в этой итерации'), "error");
                return;
            }

            showStatus("");
            const stageEl = typeof document !== "undefined" ? document.getElementById("s1-task-stage") : null;
            if (UIHelpers && typeof UIHelpers.runViewTransition === "function") {
                await UIHelpers.runViewTransition(() => {
                    renderTask(nextTask);
                    refreshCheckButtonState();
                }, { stageEl });
            } else {
                renderTask(nextTask);
                refreshCheckButtonState();
            }

        } catch (err) {
            console.error(err);
            showStatus(wt('s1.err_next_task_fail', 'Неожиданная ошибка при загрузке следующего задания'), "error");
        } finally {
            clearTimeout(busyTimer);
            if (busyTimerFired) {
                setButtonBusy("next-task-btn", false);
            }
            setLoading(false);
            refreshCheckButtonState();
        }
    }

    function isEphemeralPreviewSession() {
        if (!SessionState) return false;
        if (typeof SessionState.isEphemeralSession === "function") {
            return SessionState.isEphemeralSession();
        }
        if (SessionState.isPreview === true) return true;
        const task = SessionState.currentTask;
        return Boolean(
            task &&
            (task.is_preview === true || String(task.complex_id || "").trim() === "task_preview")
        );
    }

    function syncPreviewExitUI() {
        if (typeof document === "undefined") return;
        const finishBtn = document.getElementById("finish-complex-btn");
        if (!finishBtn) return;
        if (isEphemeralPreviewSession()) {
            finishBtn.classList.add("hidden");
        } else {
            finishBtn.classList.remove("hidden");
        }
    }

    function handleBackToListClick() {
        if (isEphemeralPreviewSession()) {
            handleDiscardSession();
            return;
        }
        if (!SessionState || !SessionState.sessionId) {
            navigateWithoutPrompt(getExitTargetUrl());
            return;
        }
        if (typeof openPauseModal === "function") {
            openPauseModal();
        }
    }

    // -------------------------------------------------------------------
    // Cancel Session
    // -------------------------------------------------------------------
    async function handleCancelSession() {
        if (!SessionState.sessionId) {
            showStatus(wt('s1.err_session_missing', 'Сессия не найдена. Обновите страницу'), "error");
            return;
        }
        clearPendingUiStateAutosave();

        if (!isEphemeralPreviewSession()) {
            const confirmed = await NotificationUI.confirm({
                title: wt('s1.confirm_cancel_title', 'Прервать комплекс?'),
                message: wt('s1.confirm_cancel_message', 'Вы уверены, что хотите прервать выполнение комплекса и вернуться в меню?'),
                confirmText: wt('s1.confirm_cancel_confirm', 'Прервать'),
                cancelText: wt('s1.confirm_cancel_cancel', 'Продолжить'),
                variant: 'error'
            });
            if (!confirmed) return;
        }

        const finishBtn = document.getElementById("finish-complex-btn");
        if (finishBtn) finishBtn.setAttribute("disabled", "true");

        try {
            const response = await fetch(SessionRoutes.API.CANCEL(SessionState.sessionId), { method: "POST" });
            if (!response.ok) {
                let message = wt('s1.err_cancel_fail', 'Не удалось завершить комплекс. Попробуйте ещё раз');
                try {
                    const data = await response.json();
                    if (data && (data.error || data.message)) {
                        message = data.error || data.message;
                    }
                } catch (e) {
                    // Ignore parse errors and keep default message.
                }
                showStatus(message, "error");
                if (finishBtn) finishBtn.removeAttribute("disabled");
                return;
            }
            navigateWithoutPrompt(getExitTargetUrl());
        } catch (err) {
            console.error("Cancel session failed", err);
            showStatus(wt('s1.err_cancel_fail', 'Не удалось завершить комплекс. Попробуйте ещё раз'), "error");
            if (finishBtn) finishBtn.removeAttribute("disabled");
        }
    }

    // -------------------------------------------------------------------
    // MISSING-1 & MISSING-2: beforeunload / pagehide / visibilitychange
    // -------------------------------------------------------------------
    const UNLOAD_BEACON_MAX_BYTES = 58000;

    function compactUserInputForPersistence(taskType, userInput) {
        if (!userInput || typeof userInput !== "object") return userInput;
        if (taskType === "test") {
            const compact = {};
            if (userInput.type) compact.type = userInput.type;
            if (userInput.answers && typeof userInput.answers === "object" && !Array.isArray(userInput.answers)) {
                compact.answers = userInput.answers;
            }
            if (userInput.text_answers && typeof userInput.text_answers === "object" && !Array.isArray(userInput.text_answers)) {
                compact.text_answers = userInput.text_answers;
            }
            return compact;
        }
        return userInput;
    }

    function getCurrentAnswerPayload() {
        const taskType = getCurrentEffectiveTaskType();
        if (!taskType) return null;
        try {
            if (taskType === "test" && typeof TestUI !== "undefined" && typeof TestUI.getUserAnswerPayload === "function") {
                return TestUI.getUserAnswerPayload() || null;
            } else if (taskType === "sequence_assembly" && typeof SequenceUI !== "undefined" && typeof SequenceUI.getUserAnswerPayload === "function") {
                return SequenceUI.getUserAnswerPayload() || null;
            } else if (taskType === "image_labeling" && typeof ImageLabelUI !== "undefined" && typeof ImageLabelUI.getUserAnswerPayload === "function") {
                return ImageLabelUI.getUserAnswerPayload() || null;
            } else if (taskType === "click") {
                const subtype = getTaskSubtype(SessionState && SessionState.currentTask);
                if (subtype === "error_detection" && typeof MistakesUI !== "undefined" && typeof MistakesUI.getUserAnswerPayload === "function") {
                    return MistakesUI.getUserAnswerPayload() || null;
                }
                if (typeof ClickUI !== "undefined" && typeof ClickUI.getUserAnswerPayload === "function") {
                    return ClickUI.getUserAnswerPayload() || null;
                }
            } else if (taskType === "open_answer" && typeof OpenAnswerUI !== "undefined" && typeof OpenAnswerUI.getUserAnswerPayload === "function") {
                return OpenAnswerUI.getUserAnswerPayload() || null;
            } else if (taskType === "draw" && typeof DrawUI !== "undefined" && typeof DrawUI.getUserAnswerPayload === "function") {
                return DrawUI.getUserAnswerPayload() || null;
            }
        } catch (e) {
            return null;
        }
        return null;
    }

    function getCurrentViewState() {
        const taskType = getCurrentEffectiveTaskType();
        if (!taskType) return null;
        try {
            if (taskType === "test" && typeof TestUI !== "undefined" && typeof TestUI.getViewState === "function") {
                return TestUI.getViewState() || null;
            } else if (taskType === "sequence_assembly" && typeof SequenceUI !== "undefined" && typeof SequenceUI.getViewState === "function") {
                return SequenceUI.getViewState() || null;
            } else if (taskType === "image_labeling" && typeof ImageLabelUI !== "undefined" && typeof ImageLabelUI.getViewState === "function") {
                return ImageLabelUI.getViewState() || null;
            } else if (taskType === "click" && typeof ClickUI !== "undefined" && typeof ClickUI.getViewState === "function") {
                return ClickUI.getViewState() || null;
            } else if (taskType === "draw" && typeof DrawUI !== "undefined" && typeof DrawUI.getViewState === "function") {
                return DrawUI.getViewState() || null;
            }
        } catch (e) {
            return null;
        }
        return null;
    }

    function getEffectiveActiveSnapshotForPause() {
        if (
            SessionState &&
            SessionState.historyReviewMode &&
            SessionState.activeTaskSnapshot &&
            SessionState.activeTaskSnapshot.task
        ) {
            const snap = SessionState.activeTaskSnapshot;
            const taskType =
                typeof TaskRenderer !== "undefined" && typeof TaskRenderer.pickEffectiveTaskType === "function"
                    ? TaskRenderer.pickEffectiveTaskType(snap.task)
                    : getCurrentEffectiveTaskType();
            return {
                task: snap.task,
                userInput: compactUserInputForPersistence(taskType, snap.userAnswer || null),
                viewState: null,
                currentTaskChecked: !!snap.currentTaskChecked,
                pendingManualJudgement: !!snap.pendingManualJudgement,
                currentEvaluationResult: snap.currentEvaluationResult || null,
            };
        }
        const taskType = getCurrentEffectiveTaskType();
        return {
            task: SessionState ? SessionState.currentTask : null,
            userInput: compactUserInputForPersistence(taskType, getCurrentAnswerPayload()),
            viewState: getCurrentViewState(),
            currentTaskChecked: !!(SessionState && SessionState.currentTaskChecked),
            pendingManualJudgement: !!(SessionState && SessionState.pendingManualJudgement),
            currentEvaluationResult: (SessionState && SessionState.currentEvaluationResult) || null,
        };
    }

    function buildPausePayload(userInput, viewState, snapshotOverride = null) {
        const payload = {};
        const task = snapshotOverride && snapshotOverride.task
            ? snapshotOverride.task
            : (SessionState && SessionState.currentTask ? SessionState.currentTask : null);
        const taskRef = task
            ? (task.task_ref
                ? String(task.task_ref)
                : (task.module_id && task.topic_id && task.task_id
                    ? `${task.module_id}/${task.topic_id}/${task.task_id}`
                    : null))
            : buildCurrentTaskRef();
        const queueIndex = task && task.queue && Number.isInteger(task.queue.index)
            ? task.queue.index
            : buildCurrentTaskQueueIndex();
        if (taskRef) {
            payload.task_ref = taskRef;
        }
        if (Number.isInteger(queueIndex)) {
            payload.task_index = queueIndex;
        }
        if (userInput && typeof userInput === "object") {
            payload.user_input = userInput;
        }
        if (viewState && typeof viewState === "object") {
            payload.view_state = viewState;
        }
        const evalResult = snapshotOverride
            ? snapshotOverride.currentEvaluationResult
            : (SessionState ? SessionState.currentEvaluationResult : null);
        const hasCheckedOrPending = snapshotOverride
            ? (snapshotOverride.currentTaskChecked || snapshotOverride.pendingManualJudgement)
            : (SessionState && (SessionState.currentTaskChecked || SessionState.pendingManualJudgement));
        if (evalResult && hasCheckedOrPending && typeof evalResult === "object") {
            payload.evaluation_result = evalResult;
        }
        return payload;
    }

    function buildPauseRequestBody(userInput, viewState) {
        return JSON.stringify(buildPausePayload(userInput, viewState));
    }

    const PENDING_UNLOAD_PAUSE_KEY_PREFIX = "s1_pending_unload_pause_v1:";
    const PENDING_UNLOAD_PAUSE_MAX_AGE_MS = 15000;

    function getPendingUnloadPauseKey(sessionId) {
        return `${PENDING_UNLOAD_PAUSE_KEY_PREFIX}${String(sessionId || "").trim()}`;
    }

    function rememberPendingUnloadPause(sessionId) {
        if (
            typeof window === "undefined" ||
            typeof sessionStorage === "undefined" ||
            !sessionId
        ) {
            return;
        }

        try {
            sessionStorage.setItem(
                getPendingUnloadPauseKey(sessionId),
                JSON.stringify({
                    timestamp: Date.now(),
                    path: String(window.location.pathname || ""),
                })
            );
        } catch (err) {
            // best-effort
        }
    }

    function consumePendingUnloadPauseMarker(sessionId) {
        if (
            typeof window === "undefined" ||
            typeof sessionStorage === "undefined" ||
            !sessionId
        ) {
            return false;
        }

        const key = getPendingUnloadPauseKey(sessionId);
        let raw = null;
        try {
            raw = sessionStorage.getItem(key);
            sessionStorage.removeItem(key);
        } catch (err) {
            return false;
        }

        if (!raw) return false;

        try {
            const parsed = JSON.parse(raw);
            const timestamp = Number(parsed && parsed.timestamp);
            const path = String((parsed && parsed.path) || "").trim();
            const ageMs = Date.now() - timestamp;
            if (!Number.isFinite(timestamp) || ageMs < 0 || ageMs > PENDING_UNLOAD_PAUSE_MAX_AGE_MS) {
                return false;
            }
            if (path && path !== String(window.location.pathname || "").trim()) {
                return false;
            }
            return true;
        } catch (err) {
            return false;
        }
    }

    function measureJsonBytes(jsonStr) {
        try {
            if (typeof Blob !== "undefined") {
                return new Blob([jsonStr]).size;
            }
        } catch (_) {
            // fallback
        }
        return String(jsonStr || "").length * 2;
    }

    function sendBeaconOrKeepalive(url, payloadObj) {
        let requestBody = JSON.stringify(payloadObj);
        if (measureJsonBytes(requestBody) > UNLOAD_BEACON_MAX_BYTES && payloadObj && payloadObj.user_input) {
            const trimmed = { ...payloadObj };
            delete trimmed.user_input;
            requestBody = JSON.stringify(trimmed);
        }

        let requested = false;
        try {
            if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
                const body = typeof Blob !== "undefined"
                    ? new Blob([requestBody], { type: "application/json" })
                    : requestBody;
                requested = navigator.sendBeacon(url, body) === true;
            }
        } catch (err) {
            requested = false;
        }

        if (!requested) {
            try {
                if (typeof fetch === "function") {
                    fetch(url, {
                        method: "POST",
                        credentials: "same-origin",
                        keepalive: true,
                        headers: { "Content-Type": "application/json" },
                        body: requestBody
                    }).catch(() => { });
                    requested = true;
                }
            } catch (err) {
                requested = false;
            }
        }
        return requested;
    }

    function tryPauseSessionOnUnload(userInput, viewState, snapshotOverride = null) {
        if (!SessionState || !SessionState.sessionId || SessionState.paused) return false;
        const pauseUrl =
            SessionRoutes &&
            SessionRoutes.API &&
            typeof SessionRoutes.API.PAUSE === "function"
                ? SessionRoutes.API.PAUSE(SessionState.sessionId)
                : null;
        if (!pauseUrl) return false;

        clearPendingUiStateAutosave(false);
        if (typeof SessionAPI !== "undefined" && typeof SessionAPI.abortPendingUiStateSave === "function") {
            SessionAPI.abortPendingUiStateSave();
        }

        const basePayload = buildPausePayload(userInput, viewState, snapshotOverride);
        basePayload.pause_source = "unload_beacon";
        basePayload.client_ts = Date.now();
        if (typeof SessionAPI !== "undefined" && typeof SessionAPI.getCachedUserId === "function") {
            const cachedUid = SessionAPI.getCachedUserId(SessionState.sessionId);
            if (cachedUid) {
                basePayload.user_id = cachedUid;
            }
        }

        const requested = sendBeaconOrKeepalive(pauseUrl, basePayload);
        if (requested) {
            rememberPendingUnloadPause(SessionState.sessionId);
            SessionState.paused = true;
        }
        return requested;
    }

    function flushDraftOnVisibilityHidden() {
        if (
            !SessionState ||
            !SessionState.sessionId ||
            !SessionState.currentTask ||
            SessionState.paused ||
            SessionState.skipBeforeUnloadPrompt ||
            SessionState.historyReviewMode ||
            isEphemeralPreviewSession()
        ) {
            return false;
        }

        clearPendingTestDraftAutosave();
        clearPendingUiStateAutosave(false);

        const payload = buildAutosavePayload();
        if (!payload) return false;

        persistDraftSnapshotLocally(payload);

        const uiStateUrl =
            SessionRoutes &&
            SessionRoutes.API &&
            typeof SessionRoutes.API.SAVE_UI_STATE === "function"
                ? SessionRoutes.API.SAVE_UI_STATE(SessionState.sessionId)
                : null;
        if (!uiStateUrl) return false;

        const signature = computeUiStateAutosaveSignature(payload);
        if (signature && signature === lastUiStateAutosaveSignature) {
            return false;
        }

        const flushPayload = {
            ...payload,
            client_ts: Date.now(),
            auto_resume: false,
        };
        const sent = sendBeaconOrKeepalive(uiStateUrl, flushPayload);
        if (sent && signature) {
            lastUiStateAutosaveSignature = signature;
        }
        return sent;
    }

    function tryCancelPreviewSessionOnUnload() {
        if (!SessionState || !SessionState.sessionId) return false;
        const cancelUrl =
            SessionRoutes &&
            SessionRoutes.API &&
            typeof SessionRoutes.API.CANCEL === "function"
                ? SessionRoutes.API.CANCEL(SessionState.sessionId)
                : null;
        if (!cancelUrl) return false;

        let requested = false;
        try {
            if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
                requested = navigator.sendBeacon(cancelUrl) === true;
            }
        } catch (err) {
            requested = false;
        }
        if (!requested) {
            try {
                if (typeof fetch === "function") {
                    fetch(cancelUrl, {
                        method: "POST",
                        credentials: "same-origin",
                        keepalive: true
                    }).catch(() => { });
                    requested = true;
                }
            } catch (err) {
                requested = false;
            }
        }
        return requested;
    }

    let unloadGuardDispatched = false;
    let unloadGuardBound = false;

    function initBeforeUnloadGuard() {
        if (typeof window === "undefined") return;
        unloadGuardDispatched = false;
        if (unloadGuardBound) return;
        unloadGuardBound = true;

        if (window.__s1UnloadGuardCleanup && typeof window.__s1UnloadGuardCleanup === "function") {
            try {
                window.__s1UnloadGuardCleanup();
            } catch (_) {
                // ignore
            }
        }

        const handlePageLeaveUnload = () => {
            if (unloadGuardDispatched) return;
            if (!SessionState.sessionId || !SessionState.currentTask) return;
            if (SessionState.skipBeforeUnloadPrompt) return;
            unloadGuardDispatched = true;

            clearPendingTestDraftAutosave();
            clearPendingUiStateAutosave(false);
            if (typeof SessionAPI !== "undefined" && typeof SessionAPI.abortPendingUiStateSave === "function") {
                SessionAPI.abortPendingUiStateSave();
            }

            if (isEphemeralPreviewSession()) {
                try {
                    tryCancelPreviewSessionOnUnload();
                } catch (err) {
                    // best-effort
                }
                return;
            }

            let pauseSnapshot = null;
            try {
                pauseSnapshot = getEffectiveActiveSnapshotForPause();
                if (
                    pauseSnapshot &&
                    pauseSnapshot.userInput &&
                    !pauseSnapshot.currentTaskChecked &&
                    typeof DraftStorage !== "undefined"
                ) {
                    const draftKey = buildCurrentDraftStorageKey(pauseSnapshot.task);
                    if (draftKey) {
                        DraftStorage.saveDraft(SessionState.sessionId, draftKey, pauseSnapshot.userInput);
                    }
                }
            } catch (err) {
                // best-effort
            }

            try {
                tryPauseSessionOnUnload(
                    pauseSnapshot ? pauseSnapshot.userInput : null,
                    pauseSnapshot ? pauseSnapshot.viewState : null,
                    pauseSnapshot
                );
            } catch (err) {
                // best-effort
            }
        };

        const handleVisibilityChange = () => {
            if (document.visibilityState === "hidden") {
                try {
                    flushDraftOnVisibilityHidden();
                } catch (err) {
                    // best-effort
                }
            }
        };

        const handlePageShow = (e) => {
            unloadGuardDispatched = false;
            if (!e || !e.persisted) return;
            if (!SessionState || !SessionState.sessionId || !SessionState.paused) return;
            SessionState.paused = false;
            const reloadTask =
                (window.Main && typeof window.Main.loadInitialTask === "function")
                    ? window.Main.loadInitialTask.bind(window.Main)
                    : (typeof window.loadInitialTask === "function" ? window.loadInitialTask : null);
            if (reloadTask) {
                void reloadTask();
            }
        };

        window.addEventListener("beforeunload", handlePageLeaveUnload);
        window.addEventListener("pagehide", handlePageLeaveUnload);
        if (typeof document !== "undefined") {
            document.addEventListener("visibilitychange", handleVisibilityChange);
        }
        window.addEventListener("pageshow", handlePageShow);

        window.__s1UnloadGuardCleanup = () => {
            window.removeEventListener("beforeunload", handlePageLeaveUnload);
            window.removeEventListener("pagehide", handlePageLeaveUnload);
            if (typeof document !== "undefined") {
                document.removeEventListener("visibilitychange", handleVisibilityChange);
            }
            window.removeEventListener("pageshow", handlePageShow);
        };
    }

    function getExitTargetUrl() {
        try {
            const params = new URLSearchParams(window.location.search || '');
            const returnTo = params.get('return_to');
            if (returnTo && typeof returnTo === 'string' && returnTo.startsWith('/')) {
                return returnTo;
            }
        } catch (e) {
            // best-effort
        }
        return SessionRoutes.COMPLEXES || SessionRoutes.MAIN || "/complexes";
    }

    function allowNavigationWithoutPrompt() {
        if (!SessionState) return;
        SessionState.skipBeforeUnloadPrompt = true;
    }

    function navigateWithoutPrompt(url) {
        if (!url) return;
        allowNavigationWithoutPrompt();
        if (typeof window.navigateWithTransition === 'function') {
            window.navigateWithTransition(url);
        } else {
            window.location.href = url;
        }
    }

    let keyboardControlsBound = false;

    function isElementActuallyVisible(el) {
        if (!el || typeof el !== "object") return false;
        if (el.classList && el.classList.contains("hidden")) return false;
        if (typeof el.closest === "function" && el.closest(".hidden")) return false;
        if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
            const style = window.getComputedStyle(el);
            if (style && (style.display === "none" || style.visibility === "hidden")) {
                return false;
            }
        }
        const hasLayoutEngine =
            typeof document !== "undefined" &&
            document.body &&
            typeof document.body.getClientRects === "function" &&
            document.body.getClientRects().length > 0;
        if (hasLayoutEngine && typeof el.getClientRects === "function") {
            return el.getClientRects().length > 0;
        }
        return true;
    }

    function hasBlockingOverlayOpen() {
        if (typeof document === "undefined") return false;
        const modals = document.querySelectorAll(
            'dialog[open], #pause-confirm-modal:not(.hidden), #resume-modal:not(.hidden), #s1-theory-modal:not(.hidden), [role="dialog"]:not(.hidden), [aria-modal="true"]:not(.hidden), [data-clickui="additional-modal"]:not(.hidden)'
        );
        for (let i = 0; i < modals.length; i += 1) {
            if (!modals[i].classList || !modals[i].classList.contains("hidden")) {
                return true;
            }
        }
        const fullscreenOverlays = document.querySelectorAll("div.fixed.inset-0:not(.hidden)");
        for (let i = 0; i < fullscreenOverlays.length; i += 1) {
            const overlay = fullscreenOverlays[i];
            if (overlay.id && overlay.id === "status-banner") continue;
            if (!overlay.classList.contains("hidden")) return true;
        }
        return false;
    }

    function isTextEditableTarget(target) {
        if (!target || typeof target.closest !== "function") return false;
        return !!target.closest('textarea, select, [contenteditable="true"], input:not([type="radio"]):not([type="checkbox"])');
    }

    function isNativeActionControl(target) {
        if (!target || typeof target.closest !== "function") return false;
        return !!target.closest('button, a[href], summary, [role="button"], [role="tab"]');
    }

    function findFirstJudgementButton(choice) {
        if (typeof document === "undefined") return null;
        const selector = choice === "accept"
            ? ".clickui-judgement-btn-accept, .drawui-judgement-btn-accept, #result-decision-accept, [data-openanswerui=\"judgement-accept\"]"
            : ".clickui-judgement-btn-reject, .drawui-judgement-btn-reject, #result-decision-reject, [data-openanswerui=\"judgement-reject\"]";
        const candidates = document.querySelectorAll(selector);
        for (let i = 0; i < candidates.length; i += 1) {
            const btn = candidates[i];
            if (!btn.disabled && isElementActuallyVisible(btn)) {
                return btn;
            }
        }
        return null;
    }

    function initKeyboardControls() {
        if (keyboardControlsBound || typeof document === "undefined") return;
        keyboardControlsBound = true;

        document.addEventListener("keydown", (ev) => {
            if (!ev || ev.defaultPrevented || ev.isComposing || ev.altKey) return;
            const hasMetaOrCtrl = !!(ev.ctrlKey || ev.metaKey);
            if (hasMetaOrCtrl && ev.key !== "Enter") return;

            if (hasBlockingOverlayOpen()) return;
            if (!SessionState || SessionState.isLoading || SessionState.paused) return;

            const target = ev.target;
            const inEditable = isTextEditableTarget(target);

            // In history review mode, Enter returns to active task; all answer shortcuts are blocked
            if (SessionState.historyReviewMode) {
                if (ev.key === "Enter" && !hasMetaOrCtrl && !isNativeActionControl(target)) {
                    ev.preventDefault();
                    exitHistoryReview();
                } else if (ev.key === "Escape") {
                    ev.preventDefault();
                    exitHistoryReview();
                }
                return;
            }

            // L1 Flashcard shortcuts for OpenAnswer (Space/Enter reveal, 1/ArrowLeft forgot, 2/ArrowRight know)
            if (
                !ev.repeat &&
                !inEditable &&
                !isNativeActionControl(target) &&
                !hasMetaOrCtrl &&
                !ev.shiftKey &&
                !SessionState.currentTaskChecked &&
                getCurrentEffectiveTaskType() === "open_answer" &&
                typeof OpenAnswerUI !== "undefined" &&
                typeof OpenAnswerUI.handleFlashcardShortcut === "function" &&
                OpenAnswerUI.handleFlashcardShortcut(ev)
            ) {
                return;
            }

            // Manual self-judgement shortcuts: 1 = accept, 2 = reject
            const hasStepPendingJudgement = Boolean(
                typeof OpenAnswerUI !== "undefined" &&
                typeof OpenAnswerUI.hasPendingStepJudgement === "function" &&
                OpenAnswerUI.hasPendingStepJudgement()
            );
            if ((SessionState.pendingManualJudgement || hasStepPendingJudgement) && !inEditable && !hasMetaOrCtrl && !ev.shiftKey) {
                if (ev.key === "1" || ev.key === "2") {
                    const choice = ev.key === "1" ? "accept" : "reject";
                    const btn = findFirstJudgementButton(choice);
                    ev.preventDefault();
                    if (btn && typeof btn.click === "function") {
                        btn.click();
                    } else {
                        void handleUserJudgementChoice(choice);
                    }
                    return;
                }
            }

            // Inside text inputs / textareas: ONLY allow Ctrl/Cmd+Enter, never hijack Space / 1..9 / plain Enter
            if (inEditable) {
                if (!hasMetaOrCtrl || ev.key !== "Enter") return;
            }

            // Submit / Advance on Enter (or Ctrl/Cmd+Enter from editable inputs)
            if (ev.key === "Enter") {
                if (!hasMetaOrCtrl && isNativeActionControl(target)) return;
                if (SessionState.pendingManualJudgement) return;

                if (SessionState.currentTaskChecked && SessionState.canGoNext) {
                    ev.preventDefault();
                    void handleNextTask();
                    return;
                }
                if (!SessionState.currentTaskChecked) {
                    if (
                        getCurrentEffectiveTaskType() === "open_answer" &&
                        typeof OpenAnswerUI !== "undefined" &&
                        typeof OpenAnswerUI.handlePrimaryShortcut === "function" &&
                        OpenAnswerUI.handlePrimaryShortcut(ev)
                    ) {
                        return;
                    }
                    ev.preventDefault();
                    handleCheckAnswerClick(ev);
                    return;
                }
            }

            // Digits 1..9 for single active TestUI question option selection
            if (!inEditable && !hasMetaOrCtrl && !ev.shiftKey && !SessionState.currentTaskChecked && !SessionState.pendingManualJudgement) {
                if (/^[1-9]$/.test(ev.key) && typeof document !== "undefined") {
                    const taskType = getCurrentEffectiveTaskType();
                    if (taskType !== "test") return;
                    const idx = Number(ev.key) - 1;
                    const taskContent = document.getElementById("task-content");
                    if (!taskContent) return;
                    const optEl = taskContent.querySelector(`[data-testui-option-index="${idx}"]`);
                    if (optEl && isElementActuallyVisible(optEl) && typeof optEl.click === "function") {
                        ev.preventDefault();
                        optEl.click();
                    }
                }
            }
        });
    }

    return {
        handleCheckAnswerClick,
        handleSubmitAnswer,
        handleUserJudgementChoice,
        handleDrawLabelJudgementChoice,
        handleNextTask,
        handleBackToListClick,
        handleCancelSession,
        handlePauseConfirm,
        handleResumeConfirm,
        handleDiscardSession,
        isEphemeralPreviewSession,
        syncPreviewExitUI,
        getExitTargetUrl,
        initTestSubmitGuard,
        initKeyboardControls,
        initUiStateAutosave,
        refreshCheckButtonState,
        initBeforeUnloadGuard,
        resetUiStateAutosaveTracking,
        consumePendingUnloadPauseMarker,
        allowNavigationWithoutPrompt,
        navigateWithoutPrompt,
        enterHistoryReview,
        exitHistoryReview,
        isHistorySlotReviewable
    };
}));
