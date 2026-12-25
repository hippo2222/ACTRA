/**
 * UI Helpers Module
 * Handles DOM manipulations, status messages, modals, and loading states.
 */
(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['./session-state'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(require('./session-state'));
    } else {
        root.UIHelpers = factory(root.SessionState);
    }
}(typeof self !== 'undefined' ? self : this, function (SessionState) {
    'use strict';

    function wt(key, fallback) {
        if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
            const result = window.i18n.t(key);
            return result !== key ? result : fallback;
        }
        return fallback;
    }

    let statusAutoHideTimer = null;

    function ensureState() {
        if (!SessionState) console.warn('SessionState not found in UIHelpers');
    }

    function clearStatusAutoHideTimer() {
        if (statusAutoHideTimer) {
            clearTimeout(statusAutoHideTimer);
            statusAutoHideTimer = null;
        }
    }

    function setButtonBusy(buttonId, busy, options = {}) {
        const button = typeof buttonId === "string" ? document.getElementById(buttonId) : buttonId;
        if (!button) return;

        const labelEl = button.querySelector(".truncate") || button;
        const defaultLabel =
            button.dataset.defaultLabel ||
            (labelEl ? String(labelEl.textContent || "").trim() : "");

        if (!button.dataset.defaultLabel) {
            button.dataset.defaultLabel = defaultLabel;
        }

        let spinner = button.querySelector('[data-role="busy-indicator"]');

        if (!busy) {
            if (labelEl) {
                labelEl.textContent = button.dataset.defaultLabel || defaultLabel;
            }
            if (spinner) spinner.remove();
            button.removeAttribute("aria-busy");
            button.classList.remove("pointer-events-none");
            return;
        }

        const busyLabel = String(options && options.label ? options.label : wt('s1.busy_loading', 'Загрузка'));
        if (labelEl) {
            labelEl.textContent = busyLabel;
        }

        if (!spinner) {
            spinner = document.createElement("span");
            spinner.setAttribute("data-role", "busy-indicator");
            spinner.setAttribute("aria-hidden", "true");
            spinner.className = "material-symbols-outlined text-[16px] leading-none animate-spin";
            spinner.textContent = "progress_activity";
            button.insertBefore(spinner, button.firstChild);
        }

        button.setAttribute("aria-busy", "true");
        button.classList.add("pointer-events-none");
    }

    // --- Status & feedback ---

    function showStatus(message, type = "info", options = {}) {
        clearStatusAutoHideTimer();

        // Check pause state from SessionState if available
        if (SessionState && SessionState.paused && type !== "error") {
            const bannerEl = document.getElementById("status-banner");
            if (bannerEl) bannerEl.classList.add("hidden");
            return;
        }

        const banner = document.getElementById("status-banner");
        if (!banner) return;

        if (!message) {
            banner.classList.add("hidden");
            banner.replaceChildren();
            return;
        }

        banner.replaceChildren();
        banner.classList.remove("hidden");

        // Reset classes (compositor-only transition, no layout transition-all)
        banner.className = "fixed bottom-6 right-6 z-60 max-w-md min-w-[280px] rounded-xl border-2 px-4 py-3 flex items-center gap-3 break-words shadow-lg transition-opacity transition-transform duration-200 pointer-events-auto";

        if (type === "error") {
            banner.classList.add(
                "border-error", "bg-surface-1", "text-text-main",
                "dark:border-error-light", "dark:bg-surface-2", "dark:text-text-on-dark"
            );
        } else if (type === "success") {
            banner.classList.add(
                "border-success", "bg-surface-1", "text-text-main",
                "dark:border-success-light", "dark:bg-surface-2", "dark:text-text-on-dark"
            );
        } else {
            banner.classList.add(
                "border-warning", "bg-surface-1", "text-text-main",
                "dark:border-warning-light", "dark:bg-surface-2", "dark:text-text-on-dark"
            );
        }

        const dismissible = options && options.dismissible === false ? false : true;
        const content = document.createElement("div");
        content.className = dismissible
            ? "flex w-full min-w-0 items-center justify-between gap-2"
            : "w-full min-w-0";

        const text = document.createElement("div");
        text.className = "min-w-0 flex-1 whitespace-pre-wrap leading-snug";
        text.textContent = message;
        content.appendChild(text);

        if (dismissible) {
            const closeBtn = document.createElement("button");
            closeBtn.type = "button";
            closeBtn.className =
                "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border-subtle bg-transparent text-text-secondary transition-colors hover:bg-bg-hover";
            closeBtn.setAttribute("aria-label", wt('s1.close_notification', 'Закрыть уведомление'));
            closeBtn.title = wt('s1.close_notification', 'Закрыть уведомление');

            const icon = document.createElement("span");
            icon.className = "material-symbols-outlined text-[14px] leading-none";
            icon.textContent = "close";
            closeBtn.appendChild(icon);

            closeBtn.addEventListener("click", () => {
                clearStatusAutoHideTimer();
                banner.classList.add("hidden");
                banner.replaceChildren();
            });

            content.appendChild(closeBtn);
        }

        banner.appendChild(content);

        const autoHideMs = Number(options && options.autoHideMs);
        if (Number.isFinite(autoHideMs) && autoHideMs > 0) {
            statusAutoHideTimer = setTimeout(() => {
                banner.classList.add("hidden");
                banner.replaceChildren();
                statusAutoHideTimer = null;
            }, autoHideMs);
        }
    }

    function showRetryOption(retryCallback) {
        clearStatusAutoHideTimer();
        const banner = document.getElementById("status-banner");
        if (!banner) return;

        banner.replaceChildren();

        const row = document.createElement("div");
        row.className = "flex w-full min-w-0 flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between";

        const textWrap = document.createElement("div");
        const title = document.createElement("p");
        title.className = "font-semibold";
        title.textContent = wt('s1.retry_title', 'Ошибка отправки ответа');
        const text = document.createElement("p");
        text.className = "text-sm mt-1";
        text.textContent = wt('s1.retry_message', 'Проверьте подключение к сети и попробуйте снова');
        textWrap.appendChild(title);
        textWrap.appendChild(text);

        const btn = document.createElement("button");
        btn.type = "button";
        btn.id = "retry-submit-btn";
        btn.className =
            "shrink-0 px-4 py-2 bg-surface-1 dark:bg-surface-2 border border-current rounded-lg font-semibold hover:bg-bg-hover dark:hover:bg-bg-hover transition disabled:opacity-60 disabled:cursor-not-allowed";
        btn.textContent = wt('s1.retry_btn', 'Повторить');
        btn.disabled = typeof retryCallback !== "function";

        row.appendChild(textWrap);
        row.appendChild(btn);
        banner.appendChild(row);

        banner.classList.remove("hidden");
        banner.className = "mb-4 w-full min-w-0 rounded-lg border-2 p-4 flex items-start gap-3 break-words border-error bg-surface-1 text-text-main dark:border-error-light dark:bg-surface-2 dark:text-text-on-dark";

        if (retryCallback) {
            btn.onclick = (e) => {
                e.stopPropagation();
                retryCallback();
            };
        }
    }

    // --- Modals ---

    function openPauseModal() {
        const modal = document.getElementById("pause-confirm-modal");
        if (!modal) return;

        // Reset visual state
        const spinner = document.getElementById("pause-confirm-spinner");
        if (spinner) spinner.classList.add("hidden");

        modal.classList.remove("hidden");
        modal.classList.add("flex");

        if (SessionState) SessionState.pauseModalOpen = true;
    }

    function closePauseModal() {
        const modal = document.getElementById("pause-confirm-modal");
        if (!modal) return;
        modal.classList.add("hidden");
        modal.classList.remove("flex");

        if (SessionState) {
            SessionState.pauseModalOpen = false;
            SessionState.pauseInFlight = false;
        }
    }

    function setPauseInFlight(inFlight) {
        if (SessionState) SessionState.pauseInFlight = !!inFlight;
        const pauseBtn = document.getElementById("pause-confirm-submit");
        const discardBtn = document.getElementById("pause-confirm-discard");
        const continueBtn = document.getElementById("pause-confirm-continue");
        const spinner = document.getElementById("pause-confirm-spinner");
        if (pauseBtn) pauseBtn.disabled = inFlight;
        if (discardBtn) discardBtn.disabled = inFlight;
        if (continueBtn) continueBtn.disabled = inFlight;
        if (spinner) spinner.classList.toggle("hidden", !inFlight);
    }

    function showResumeModal() {
        const modal = document.getElementById("resume-modal");
        if (!modal) return;
        modal.classList.remove("hidden");
        modal.classList.add("flex");
        const spinner = document.getElementById("resume-spinner");
        if (spinner) spinner.classList.add("hidden");
    }

    function hideResumeModal() {
        const modal = document.getElementById("resume-modal");
        if (!modal) return;
        modal.classList.add("hidden");
        modal.classList.remove("flex");
        const spinner = document.getElementById("resume-spinner");
        if (spinner) spinner.classList.add("hidden");
    }

    function setPausedUI(paused) {
        if (SessionState) SessionState.paused = !!paused;
        // Could update UI indicators if any
    }

    function setAutosaveStatus(status = "saved") {
        const indicator = document.getElementById("s1-autosave-indicator");
        if (!indicator) return;
        const icon = indicator.querySelector(".material-symbols-outlined");
        const isPreview = Boolean(
            SessionState && (
                (typeof SessionState.isEphemeralSession === "function" && SessionState.isEphemeralSession()) ||
                SessionState.isPreview === true
            )
        );
        if (status === "hidden" || isPreview) {
            indicator.classList.add("hidden");
            return;
        }
        indicator.classList.remove("hidden");
        indicator.classList.remove("text-text-secondary", "text-warning", "text-primary");
        if (status === "offline") {
            indicator.classList.add("text-warning");
            if (icon) {
                icon.textContent = "cloud_off";
                icon.classList.remove("animate-spin");
            }
            const offlineTitle = wt(
                "s1.autosave_offline_title",
                "Нет связи с сервером — черновик сохранён локально в браузере"
            );
            indicator.title = offlineTitle;
            indicator.setAttribute("aria-label", offlineTitle);
            return;
        }
        if (status === "saving") {
            indicator.classList.add("text-primary");
            if (icon) {
                icon.textContent = "sync";
                icon.classList.add("animate-spin");
            }
            const savingTitle = wt("s1.autosave_saving_title", "Сохраняем прогресс…");
            indicator.title = savingTitle;
            indicator.setAttribute("aria-label", savingTitle);
            return;
        }
        indicator.classList.add("text-text-secondary");
        if (icon) {
            icon.textContent = "cloud_done";
            icon.classList.remove("animate-spin");
        }
        const syncedTitle = wt(
            "s1.autosave_synced_title",
            "Прогресс сохраняется автоматически — можно безопасно закрыть вкладку"
        );
        indicator.title = syncedTitle;
        indicator.setAttribute("aria-label", syncedTitle);
    }

    // --- Navigation Buttons ---

    function syncActionBarVisibility() {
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

    function updateNextButtonState() {
        if (!SessionState) return;
        const nextBtn = document.getElementById("next-task-btn");
        if (!nextBtn) {
            syncActionBarVisibility();
            return;
        }
        const isHistoryReview = Boolean(SessionState.historyReviewMode);
        const canShowNext = isHistoryReview || (!!SessionState.canGoNext && !!SessionState.currentTaskChecked);
        const task = SessionState.currentTask || null;
        const activeSnapshotTask = isHistoryReview && SessionState.activeTaskSnapshot && SessionState.activeTaskSnapshot.task
            ? SessionState.activeTaskSnapshot.task
            : task;
        const qIndex = activeSnapshotTask?.queue?.index ?? SessionState.currentTaskIndex ?? activeSnapshotTask?.index ?? 0;
        const qTotal = activeSnapshotTask?.queue?.total ?? SessionState.totalTasks ?? activeSnapshotTask?.total ?? 0;
        const smartRetryScheduled = !!(
            !isHistoryReview &&
            SessionState.currentEvaluationResult &&
            SessionState.currentEvaluationResult.details &&
            SessionState.currentEvaluationResult.details.smart_retry &&
            SessionState.currentEvaluationResult.details.smart_retry.scheduled === true
        );
        const isLastInQueue = !isHistoryReview && !smartRetryScheduled && qTotal > 0 && qIndex + 1 >= qTotal;
        const isSingleTaskSession = qTotal === 1;

        const nextLabelEl = nextBtn.querySelector(".truncate");
        if (nextLabelEl) {
            let label;
            if (isHistoryReview) {
                const targetNum = Number.isFinite(Number(qIndex)) ? Number(qIndex) + 1 : 1;
                label = wt("s1.history_return_btn", "К текущему (#{num})").replace("{num}", String(targetNum));
            } else {
                const td = task && task.task_data && typeof task.task_data === "object" ? task.task_data : null;
                const nestedQuestions = td?.content?.questions || td?.questions || task?.questions;
                const isMultiQuestionTask = Array.isArray(nestedQuestions) && nestedQuestions.length > 1;
                label = isLastInQueue
                    ? wt("s1.finish_and_results_btn", "К результатам")
                    : isMultiQuestionTask
                        ? wt("s1.next_task_explicit_btn", "Следующее задание")
                        : wt("s1.next_btn", "Следующее");
            }
            nextLabelEl.textContent = label;
            nextBtn.dataset.defaultLabel = label;
        }

        const finishBtn = document.getElementById("finish-complex-btn");
        if (finishBtn) {
            finishBtn.classList.toggle("hidden", isSingleTaskSession || (canShowNext && isLastInQueue));
        }

        const wasHidden = nextBtn.classList.contains("hidden");
        nextBtn.disabled = SessionState.isLoading || !canShowNext;
        nextBtn.classList.toggle("hidden", !canShowNext);
        if (wasHidden && canShowNext) {
            nextBtn.classList.add("next-btn-glow");
        } else if (!canShowNext) {
            nextBtn.classList.remove("next-btn-glow");
        }
        const checkBtn = document.getElementById("check-answer-btn");
        if (canShowNext) {
            nextBtn.classList.remove("bg-surface-2", "text-text-main", "border-2", "border-border-strong");
            nextBtn.classList.add("bg-primary", "text-primary-fg", "hover:bg-primary/90", "shadow-sm");
            if (checkBtn) {
                checkBtn.classList.remove("bg-primary", "text-primary-fg", "hover:bg-primary/90", "shadow-sm");
                checkBtn.classList.add("bg-surface-2", "text-text-muted", "border", "border-border-subtle");
            }
        } else {
            nextBtn.classList.remove("bg-primary", "text-primary-fg", "hover:bg-primary/90", "shadow-sm");
            nextBtn.classList.add("bg-surface-2", "text-text-main", "border-2", "border-border-strong");
            if (checkBtn) {
                checkBtn.classList.remove("bg-surface-2", "text-text-muted", "border", "border-border-subtle");
                checkBtn.classList.add("bg-primary", "text-primary-fg", "hover:bg-primary/90", "shadow-sm");
            }
        }
        syncActionBarVisibility();
    }

    function setCanGoNext(enabled) {
        if (SessionState) SessionState.canGoNext = !!enabled;
        updateNextButtonState();
    }

    let slowLoadingTimer = null;

    function prefersReducedMotion() {
        return Boolean(
            typeof window !== "undefined" &&
            typeof window.matchMedia === "function" &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches
        );
    }

    function canUseViewTransition() {
        return Boolean(
            !prefersReducedMotion() &&
            typeof document !== "undefined" &&
            typeof document.startViewTransition === "function" &&
            typeof window !== "undefined" &&
            window.CSS &&
            typeof window.CSS.supports === "function" &&
            window.CSS.supports("view-transition-name", "none")
        );
    }

    async function runViewTransition(mutateFn, options) {
        if (typeof mutateFn !== "function") return;
        const opts = options && typeof options === "object" ? options : {};
        const stageEl = opts.stageEl || null;
        if (!canUseViewTransition()) {
            mutateFn();
            return;
        }
        let executed = false;
        if (stageEl) {
            stageEl._inViewTransition = true;
        }
        try {
            const vt = document.startViewTransition(() => {
                executed = true;
                return mutateFn();
            });
            if (vt && vt.updateCallbackDone && typeof vt.updateCallbackDone.then === "function") {
                await vt.updateCallbackDone.catch(() => {});
            }
            if (vt && vt.finished && typeof vt.finished.catch === "function") {
                vt.finished.catch(() => {});
            }
        } catch (_err) {
            if (!executed) {
                mutateFn();
            }
        } finally {
            if (stageEl) {
                stageEl._inViewTransition = false;
            }
        }
    }

    function setLoading(isLoading) {
        if (SessionState) SessionState.isLoading = !!isLoading;

        const checkBtn = document.getElementById("check-answer-btn");
        if (checkBtn) checkBtn.disabled = !!isLoading;
        updateNextButtonState();

        const spinner = document.getElementById("loading-spinner");
        const content = document.getElementById("task-content");
        if (slowLoadingTimer) {
            clearTimeout(slowLoadingTimer);
            slowLoadingTimer = null;
        }

        if (isLoading) {
            if (content) {
                content.classList.remove("opacity-50");
                content.classList.add("pointer-events-none", "actra-color-smooth");
                content.setAttribute("aria-busy", "true");
            }
            // Avoid 0ms 1.0 -> 0.5 -> 1.0 strobe on fast requests; dim gently only on slow RTT (> 450ms)
            slowLoadingTimer = setTimeout(() => {
                slowLoadingTimer = null;
                if (!SessionState || !SessionState.isLoading) return;
                const liveContent = document.getElementById("task-content");
                if (liveContent && !prefersReducedMotion()) {
                    liveContent.style.opacity = "0.78";
                }
                const liveSpinner = document.getElementById("loading-spinner");
                if (liveSpinner) liveSpinner.classList.remove("hidden");
            }, 450);
        } else {
            if (spinner) spinner.classList.add("hidden");
            if (content) {
                content.classList.remove("opacity-50", "pointer-events-none");
                content.removeAttribute("aria-busy");
                content.style.opacity = "";
            }
        }
    }

    // --- Skeletons (Problem 6) ---

    function showTaskSkeleton() {
        const taskContent = document.getElementById("task-content");
        if (!taskContent) return;

        taskContent.innerHTML = `
      <div class="animate-pulse space-y-6 pt-4">
        <!-- Title & Meta -->
        <div class="space-y-2">
            <div class="h-8 bg-bg-tertiary dark:bg-surface-2 rounded w-1/3"></div>
            <div class="h-4 bg-bg-tertiary dark:bg-surface-2 rounded w-1/4"></div>
        </div>
        
        <!-- Description -->
        <div class="space-y-2">
            <div class="h-4 bg-bg-tertiary dark:bg-surface-2 rounded w-full"></div>
            <div class="h-4 bg-bg-tertiary dark:bg-surface-2 rounded w-5/6"></div>
            <div class="h-4 bg-bg-tertiary dark:bg-surface-2 rounded w-4/6"></div>
        </div>
        
        <!-- Content Area -->
        <div class="h-64 bg-surface-2 dark:bg-surface-2 rounded-lg border border-border-subtle dark:border-border-strong"></div>
        
        <!-- Controls -->
        <div class="flex gap-4 pt-4">
            <div class="h-10 bg-bg-tertiary dark:bg-surface-2 rounded w-32"></div>
        </div>
      </div>
    `;

        // Also clear title etc to avoid mixed state
        const titleEl = document.getElementById("task-title");
        if (titleEl) titleEl.textContent = wt('s1.skeleton_loading', 'Загрузка...');
    }

    return {
        showStatus,
        showRetryOption,
        setButtonBusy,
        openPauseModal,
        closePauseModal,
        setPauseInFlight,
        showResumeModal,
        hideResumeModal,
        setPausedUI,
        setPaused: setPausedUI,
        setAutosaveStatus,
        setCanGoNext,
        setLoading,
        updateNextButtonState,
        syncActionBarVisibility,
        showTaskSkeleton,
        prefersReducedMotion,
        canUseViewTransition,
        runViewTransition
    };
}));

