// TestUIQuestion: responsible for rendering question body for test tasks
// This module plugs into TestUI.web.js via TestUIQuestion.createQuestionRenderer(state, main)

(function (global) {
  function wt(key, fallback) {
    if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
      var v = window.i18n.t(key);
      if (v !== key) return v;
    }
    return fallback;
  }

  // Inject TestUI animation styles once
  (function _injectTestUIStyles() {
    if (document.getElementById("testui-anim-style")) return;
    const s = document.createElement("style");
    s.id = "testui-anim-style";
    s.textContent =
      "@keyframes tuiSlideUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }" +
      "@keyframes tuiNavNext { from { opacity: 0.72; transform: translateX(8px); } to { opacity: 1; transform: translateX(0); } }" +
      "@keyframes tuiNavPrev { from { opacity: 0.72; transform: translateX(-8px); } to { opacity: 1; transform: translateX(0); } }" +
      ".tui-question-enter { animation: tuiSlideUp 220ms ease-out forwards; }" +
      ".tui-option-enter { animation: tuiSlideUp 180ms ease-out both; }" +
      ".tui-nav-next { animation: tuiNavNext 150ms cubic-bezier(0.22, 1, 0.36, 1); }" +
      ".tui-nav-prev { animation: tuiNavPrev 150ms cubic-bezier(0.22, 1, 0.36, 1); }" +
      ".tui-choice-icon { width: 20px; height: 20px; min-width: 20px; min-height: 20px; max-width: 20px; max-height: 20px; border-width: 2px; border-style: solid; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; margin-top: 2px; box-sizing: border-box; transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease; }" +
      "details[data-testui=\"sidebar-legend\"] summary::-webkit-details-marker { display: none; }" +
      ".tui-choice-icon--radio { border-radius: 9999px; }" +
      ".tui-choice-icon--checkbox { border-radius: 5px; }" +
      ".tui-choice-icon--neutral { border-color: var(--color-border-strong, #94a3b8); background-color: var(--color-surface-1, #ffffff); }" +
      ".tui-choice-icon--muted { border-color: var(--color-border-subtle, #cbd5e1); background-color: var(--color-surface-2, #f1f5f9); opacity: 0.45; }" +
      ".tui-choice-icon--selected { border-color: var(--color-primary, #4338ca); background-color: var(--color-primary, #4338ca); color: #ffffff; }" +
      ".tui-choice-icon--success { border-color: var(--color-success, #10b981); background-color: var(--color-success, #10b981); color: #ffffff; }" +
      ".tui-choice-icon--reference { border-color: var(--color-success, #10b981); border-style: dashed; background-color: var(--color-surface-1, #ffffff); color: var(--color-success, #10b981); }" +
      ".tui-choice-icon--error { border-color: var(--color-error, #ef4444); background-color: var(--color-error, #ef4444); color: #ffffff; }" +
      ".tui-choice-dot { width: 8px; height: 8px; border-radius: 9999px; background-color: currentColor; display: block; flex-shrink: 0; }" +
      ".tui-choice-check { width: 13px; height: 13px; stroke-width: 2.5; stroke: currentColor; fill: none; display: block; flex-shrink: 0; }" +
      "mark[data-testui=\"l2-reference-diff\"] { background-color: color-mix(in srgb, var(--color-warning-light, #fde68a) 55%, transparent); color: inherit; padding: 0; border: 0; border-radius: 2px; font-weight: 600; text-decoration: underline; text-decoration-color: var(--color-warning-darker, #b45309); text-decoration-thickness: 2px; text-underline-offset: 3px; }" +
      ".tui-card-with-rails { position: relative; padding-left: 3.15rem !important; padding-right: 3.15rem !important; }" +
      ".tui-side-rail { position: absolute; top: 1px; bottom: 1px; width: 40px; z-index: 4; display: inline-flex; align-items: center; justify-content: center; border: none; background: transparent; color: var(--color-text-muted, #64748b); cursor: pointer; transition: background-color 160ms ease, border-color 160ms ease, color 160ms ease, opacity 160ms ease; }" +
      ".tui-side-rail--prev { left: 1px; border-radius: 15px 0 0 15px; border-right: 1px solid transparent; }" +
      ".tui-side-rail--next { right: 1px; border-radius: 0 15px 15px 0; border-left: 1px solid transparent; }" +
      ".tui-side-rail:hover:not(:disabled) { background-color: color-mix(in srgb, var(--color-primary, #27187e) 7%, transparent); border-color: color-mix(in srgb, var(--color-primary, #27187e) 18%, transparent); color: var(--color-primary, #27187e); }" +
      ".tui-side-rail:focus-visible { outline: 2px solid var(--color-primary, #27187e); outline-offset: -2px; }" +
      ".tui-side-rail .material-symbols-outlined { font-size: 24px; transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1); }" +
      ".tui-side-rail--prev:hover:not(:disabled) .material-symbols-outlined { transform: translateX(-4px); }" +
      ".tui-side-rail--next:hover:not(:disabled) .material-symbols-outlined { transform: translateX(4px); }" +
      ".tui-side-rail:disabled { opacity: 0.22; cursor: default; pointer-events: none; }" +
      "@media (max-width: 640px) { .tui-card-with-rails { padding-left: 2.65rem !important; padding-right: 2.65rem !important; } .tui-side-rail { width: 34px; } }" +
      "@media (prefers-reduced-motion: reduce) { .tui-question-enter, .tui-option-enter, .tui-nav-next, .tui-nav-prev { animation: none !important; } .tui-choice-icon, .tui-side-rail, .tui-side-rail .material-symbols-outlined { transition: none !important; } }";
    document.head.appendChild(s);
  })();

  const CLASSMAP = {
    l1: {
      textOption: {
        neutral:
          "flex cursor-pointer items-start gap-3 rounded-xl border-2 border-border-strong/75 hover:border-primary/45 bg-surface-1 px-4 py-3.5 text-sm text-text-main dark:border-border-strong dark:bg-surface-1 dark:text-text-on-dark actra-color-smooth transition-colors hover:bg-surface-2/60 active:scale-[.99]",
        selected:
          "flex cursor-pointer items-start gap-3 rounded-xl border-2 border-primary bg-primary/5 dark:bg-primary/10 px-4 py-3.5 text-sm font-medium text-text-main dark:text-text-on-dark ring-2 ring-primary/15 shadow-xs actra-color-smooth transition-colors active:scale-[.99]",
        reviewNeutral:
          "flex cursor-default items-start gap-3 rounded-xl border-2 border-border-subtle/85 bg-surface-1 px-4 py-3.5 text-sm text-text-main dark:border-border-strong dark:bg-surface-1 dark:text-text-on-dark actra-color-smooth transition-colors",
        reviewCorrectChosen:
          "flex cursor-default items-start gap-3 rounded-xl border-2 border-success bg-success-light px-4 py-3.5 text-sm text-success-text shadow-sm actra-color-smooth transition-colors dark:border-success dark:bg-success-light dark:text-success-lighter",
        reviewCorrectMissed:
          "flex cursor-default items-start gap-3 rounded-xl border-2 border-dashed border-success bg-surface-1 px-4 py-3.5 text-sm text-success-text shadow-sm actra-color-smooth transition-colors dark:border-success dark:bg-surface-1 dark:text-success-lighter",
        reviewWrongChosen:
          "flex cursor-default items-start gap-3 rounded-xl border-2 border-error bg-error-light px-4 py-3.5 text-sm text-error-dark shadow-sm actra-color-smooth transition-colors dark:border-error dark:bg-error-light dark:text-error-lighter",
      },
    },
    l2: {
      open: {
        textareaAnswering:
          "w-full rounded-xl border-2 border-border-strong dark:border-border-strong bg-surface-1 dark:bg-bg-hover px-3.5 py-3 text-sm text-text-main dark:text-text-on-dark placeholder:text-text-secondary dark:placeholder:text-text-secondary focus:ring-2 focus:ring-primary focus:border-primary actra-color-smooth transition-colors min-h-[112px] leading-relaxed",
        textareaReviewCorrect:
          "w-full rounded-xl border-2 border-success bg-surface-1 dark:bg-surface-1 px-3.5 py-3 text-sm text-text-main dark:text-text-on-dark cursor-not-allowed actra-color-smooth transition-colors min-h-[112px] leading-relaxed resize-none",
        textareaReviewIncorrect:
          "w-full rounded-xl border-2 border-error bg-surface-1 dark:bg-surface-1 px-3.5 py-3 text-sm text-text-main dark:text-text-on-dark cursor-not-allowed actra-color-smooth transition-colors min-h-[112px] leading-relaxed resize-none",
      },
    },
  };

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function hasMeaningfulAnswerValue(value) {
    if (Array.isArray(value)) return value.length > 0;
    if (typeof value === "string") return value.trim().length > 0;
    return value != null;
  }


  function isMultipleChoiceQuestion(raw, state) {
    if (!raw) return false;
    const correctCount = Array.isArray(raw.answers)
      ? raw.answers.filter((a) => a && a.correct).length
      : 0;
    if (correctCount > 1) return true;
    if (Array.isArray(raw.correct_answers) && raw.correct_answers.length > 1) return true;
    if (raw.test_type === "multiple_choice") return true;
    if (state && state.data && state.data.test_type === "multiple_choice") return true;
    return false;
  }

  function createChoiceControlIcon(isMultiple, isSelected, reviewTone, isLocked) {
    const icon = document.createElement("span");
    icon.dataset.testui = isMultiple ? "choice-checkbox" : "choice-radio";
    updateChoiceControlIcon(icon, isMultiple, isSelected, reviewTone, isLocked);
    return icon;
  }

  function updateChoiceControlIcon(icon, isMultiple, isSelected, reviewTone, isLocked) {
    if (!icon) return;
    const baseShape = isMultiple ? "tui-choice-icon--checkbox" : "tui-choice-icon--radio";
    let toneClass = isLocked ? "tui-choice-icon--muted" : "tui-choice-icon--neutral";
    let innerContent = "";

    if (reviewTone === "success") {
      if (isSelected) {
        toneClass = "tui-choice-icon--success";
        innerContent = isMultiple
          ? '<svg class="tui-choice-check" viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" stroke-linecap="round" stroke-linejoin="round"/></svg>'
          : '<span class="tui-choice-dot"></span>';
        icon.dataset.reviewState = "chosen-correct";
      } else {
        toneClass = "tui-choice-icon--reference";
        innerContent = "";
        icon.dataset.reviewState = "missed-correct";
      }
    } else if (reviewTone === "error") {
      toneClass = "tui-choice-icon--error";
      innerContent = isMultiple
        ? '<svg class="tui-choice-check" viewBox="0 0 16 16"><path d="M4 4l8 8M12 4L4 12" stroke-linecap="round" stroke-linejoin="round"/></svg>'
        : '<span class="tui-choice-dot"></span>';
      icon.dataset.reviewState = "chosen-wrong";
    } else if (isSelected) {
      toneClass = "tui-choice-icon--selected";
      innerContent = isMultiple
        ? '<svg class="tui-choice-check" viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7" stroke-linecap="round" stroke-linejoin="round"/></svg>'
        : '<span class="tui-choice-dot"></span>';
      delete icon.dataset.reviewState;
    } else {
      toneClass = isLocked ? "tui-choice-icon--muted" : "tui-choice-icon--neutral";
      innerContent = "";
      delete icon.dataset.reviewState;
    }

    const isImageOption = icon.classList && (icon.classList.contains("absolute") || (icon.parentElement && icon.parentElement.classList.contains("image-box")));
    const extraClasses = isImageOption ? " absolute right-2 top-2 z-10" : "";
    icon.className = `tui-choice-icon ${baseShape} ${toneClass}${extraClasses}`;
    icon.innerHTML = innerContent;
  }

  function createInstructionBadge(isMultiple) {
    const badge = document.createElement("div");
    badge.className =
      "mt-2 inline-flex items-center gap-1.5 text-xs font-semibold " +
      (isMultiple
        ? "text-primary-dark dark:text-primary-light"
        : "text-text-secondary dark:text-text-muted");
    badge.dataset.testui = "choice-instruction-badge";
    const icon = document.createElement("span");
    icon.className = "material-symbols-outlined text-[16px] shrink-0 opacity-85";
    icon.textContent = isMultiple ? "checklist" : "info";
    const badgeText = document.createElement("span");
    badgeText.textContent = isMultiple
      ? wt('testui_q.instruction_select_multiple', 'Выберите все верные варианты')
      : wt('testui_q.instruction_select_single', 'Выберите один верный вариант');
    badge.appendChild(icon);
    badge.appendChild(badgeText);
    return badge;
  }

  function createQuestionRenderer(state, main) {
    const rerenderSidebar =
      typeof state._rerenderSidebar === "function"
        ? state._rerenderSidebar
        : null;
    const syncSidebarQuestion =
      typeof state._syncSidebarQuestion === "function"
        ? state._syncSidebarQuestion
        : null;
    const rerenderQuestion =
      typeof state._rerenderQuestion === "function"
        ? state._rerenderQuestion
        : null;

    function toOptionIndexSet(ids) {
      const out = new Set();
      if (!Array.isArray(ids)) return out;
      ids.forEach((value) => {
        if (typeof value === "number" && Number.isInteger(value)) {
          out.add(value);
          return;
        }
        if (typeof value === "string") {
          const trimmed = value.trim();
          if (/^-?\d+$/.test(trimmed)) {
            out.add(Number(trimmed));
          }
        }
      });
      return out;
    }

    function getNormalizedFeedbackStatus(feedback) {
      if (!feedback || typeof feedback !== "object") return null;

      const rawStatus = String(feedback.status || "").trim().toLowerCase();
      if (
        rawStatus === "correct" ||
        rawStatus === "incorrect" ||
        rawStatus === "unanswered"
      ) {
        return rawStatus;
      }

      const details =
        feedback.details && typeof feedback.details === "object"
          ? feedback.details
          : {};
      const correctIds = toOptionIndexSet(
        Array.isArray(feedback.correct_option_ids)
          ? feedback.correct_option_ids
          : details.correct_option_ids
      );
      const userIds = toOptionIndexSet(
        Array.isArray(feedback.user_option_ids)
          ? feedback.user_option_ids
          : details.user_option_ids
      );
      const hasUserAnswer =
        userIds.size > 0 ||
        hasMeaningfulAnswerValue(feedback.user_answer) ||
        hasMeaningfulAnswerValue(details.user_answer);

      if (feedback.correct === true || feedback.is_correct === true) {
        return "correct";
      }
      if (feedback.correct === false || feedback.is_correct === false) {
        return hasUserAnswer ? "incorrect" : "unanswered";
      }

      const reason = String(feedback.reason || details.reason || "")
        .trim()
        .toLowerCase();
      if (reason === "not_answered" || reason === "no_answers") {
        return "unanswered";
      }

      if (correctIds.size > 0 || userIds.size > 0) {
        if (userIds.size === 0) return "unanswered";
        const isCorrect =
          correctIds.size === userIds.size &&
          Array.from(userIds).every((id) => correctIds.has(id));
        return isCorrect ? "correct" : "incorrect";
      }

      if (hasUserAnswer) {
        return "incorrect";
      }

      return null;
    }

    function hasToleranceAcceptance(feedback) {
      if (!feedback || typeof feedback !== "object") return false;
      const details =
        feedback.details && typeof feedback.details === "object"
          ? feedback.details
          : {};
      const toleranceType = String(
        feedback.tolerance_type || details.tolerance_type || ""
      )
        .trim()
        .toLowerCase();
      const toleranceExplanation = String(
        feedback.tolerance_explanation || details.tolerance_explanation || ""
      ).trim();
      return Boolean(toleranceType || toleranceExplanation);
    }

    function buildReferenceAnswerDiff(referenceAnswer, userAnswer) {
      const referenceChars = Array.from(String(referenceAnswer || ""));
      const userChars = Array.from(String(userAnswer || ""));
      if (referenceChars.length === 0) {
        return { html: "", hasHighlights: false };
      }
      if (userChars.length === 0) {
        return { html: escapeHtml(referenceChars.join("")), hasHighlights: false };
      }

      const normalizedReference = referenceChars.map((char) => char.toLowerCase());
      const normalizedUser = userChars.map((char) => char.toLowerCase());
      const dp = Array.from({ length: referenceChars.length + 1 }, () =>
        Array(userChars.length + 1).fill(0)
      );

      for (let i = referenceChars.length - 1; i >= 0; i -= 1) {
        for (let j = userChars.length - 1; j >= 0; j -= 1) {
          if (normalizedReference[i] === normalizedUser[j]) {
            dp[i][j] = dp[i + 1][j + 1] + 1;
          } else {
            dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
          }
        }
      }

      const matchedReference = Array(referenceChars.length).fill(false);
      let refIndex = 0;
      let userIndex = 0;
      while (refIndex < referenceChars.length && userIndex < userChars.length) {
        if (normalizedReference[refIndex] === normalizedUser[userIndex]) {
          matchedReference[refIndex] =
            referenceChars[refIndex] === userChars[userIndex];
          refIndex += 1;
          userIndex += 1;
        } else if (dp[refIndex + 1][userIndex] >= dp[refIndex][userIndex + 1]) {
          refIndex += 1;
        } else {
          userIndex += 1;
        }
      }

      let html = "";
      let hasHighlights = false;
      let chunk = "";
      let currentChanged = null;

      function flushChunk() {
        if (!chunk) return;
        const escapedChunk = escapeHtml(chunk);
        if (currentChanged) {
          hasHighlights = true;
          html += `<mark data-testui="l2-reference-diff" class="bg-warning-lighter font-semibold text-warning-darker underline decoration-amber-500 decoration-2 underline-offset-2 dark:bg-warning-light dark:text-warning-lighter">${escapedChunk}</mark>`;
        } else {
          html += escapedChunk;
        }
        chunk = "";
      }

      referenceChars.forEach((char, index) => {
        const isChanged = !matchedReference[index];
        if (currentChanged === null) {
          currentChanged = isChanged;
          chunk = char;
          return;
        }
        if (currentChanged === isChanged) {
          chunk += char;
          return;
        }
        flushChunk();
        currentChanged = isChanged;
        chunk = char;
      });
      flushChunk();

      return { html, hasHighlights };
    }

    function appendReferenceAnswerCard(body, options = {}) {
      const title = String(options.title || wt('testui_q.reference_answer', 'Эталонный ответ'));
      const html = String(options.html || "");
      const hintText = String(options.hintText || "").trim();
      const dataTestUi = String(options.dataTestUi || "l2-reference-answer");

      const referenceWrapper = document.createElement("div");
      referenceWrapper.dataset.testui = dataTestUi;
      referenceWrapper.className =
        "mt-1 rounded-xl bg-success-lighter/45 dark:bg-success-light/15 px-3.5 py-2.5 space-y-1.5";

      const referenceHeader = document.createElement("div");
      referenceHeader.className =
        "flex items-center gap-1.5 text-xs font-semibold text-success-text dark:text-success-lighter";

      const referenceIcon = document.createElement("span");
      referenceIcon.className =
        "material-symbols-outlined text-[16px] shrink-0 select-none";
      referenceIcon.setAttribute("aria-hidden", "true");
      referenceIcon.textContent = "check_circle";

      const referenceLabel = document.createElement("div");
      referenceLabel.className =
        "text-xs font-semibold text-success-text dark:text-success-lighter";
      referenceLabel.textContent = title;

      referenceHeader.appendChild(referenceIcon);
      referenceHeader.appendChild(referenceLabel);
      referenceWrapper.appendChild(referenceHeader);

      if (hintText) {
        const hint = document.createElement("div");
        hint.dataset.testui = `${dataTestUi}-hint`;
        hint.className =
          "text-xs font-medium leading-relaxed text-warning-darker dark:text-warning-lighter";
        hint.textContent = hintText;
        referenceWrapper.appendChild(hint);
      }

      const referenceText = document.createElement("div");
      referenceText.className =
        "text-sm leading-relaxed text-text-main dark:text-text-on-dark whitespace-pre-wrap";
      referenceText.innerHTML = html;
      referenceWrapper.appendChild(referenceText);

      body.appendChild(referenceWrapper);
      return { wrapper: referenceWrapper, content: referenceText };
    }

    function createCompactStatusBadge(label, tone = "neutral") {
      const badge = document.createElement("span");
      let badgeClass =
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-[0.02em] ";

      if (tone === "success") {
        badgeClass +=
          "border-success bg-success-light text-success-text dark:border-success dark:bg-success-light dark:text-success-lighter";
      } else if (tone === "error") {
        badgeClass +=
          "border-error bg-error-light text-error-dark dark:border-error dark:bg-error-light dark:text-error-lighter";
      } else if (tone === "warning") {
        badgeClass +=
          "border-warning-light bg-warning-lighter text-warning-darker dark:border-warning-light dark:bg-warning-light dark:text-warning-lighter";
      } else {
        badgeClass +=
          "border-border-strong bg-bg-main text-text-main dark:border-border-strong dark:bg-surface-2 dark:text-text-on-dark";
      }

      badge.className = badgeClass;
      badge.textContent = label;
      return badge;
    }

    function appendSectionHeaderToShell(wrapper, options = {}, animateEntrance = false) {
      if (!wrapper || wrapper.querySelector('[data-testui="choice-section-header"]')) return;
      const title = String(options.title || "").trim();
      const description = String(options.description || "").trim();
      const headerClass = String(options.headerClass || "").trim();
      const badge = options.badge || null;

      if (!title && !description && !badge) return;

      const header = document.createElement("div");
      header.dataset.testui = "choice-section-header";
      header.className = (
        "mt-4 px-3.5 py-2.5 rounded-lg flex items-center justify-between gap-3 " +
        (animateEntrance ? "s1-feedback-enter " : "") +
        headerClass
      ).trim();

      const textBlock = document.createElement("div");
      textBlock.className = "min-w-0 space-y-0.5";

      if (title) {
        const titleEl = document.createElement("div");
        titleEl.className =
          "text-xs font-semibold text-text-main dark:text-text-on-dark";
        titleEl.textContent = title;
        textBlock.appendChild(titleEl);
      }

      if (description) {
        const descriptionEl = document.createElement("p");
        descriptionEl.className =
          "text-sm leading-relaxed text-text-main dark:text-text-on-dark";
        descriptionEl.textContent = description;
        textBlock.appendChild(descriptionEl);
      }

      header.appendChild(textBlock);
      if (badge) {
        header.appendChild(badge);
      }
      wrapper.appendChild(header);
    }

    function appendSectionShell(body, options = {}) {
      const wrapper = document.createElement("section");
      wrapper.dataset.testui = "choice-section";
      wrapper.className = (
        "mt-3 " +
        String(options.wrapperClass || "")
      ).trim();

      const content = document.createElement("div");
      content.className = String(options.contentClass || "space-y-3");
      wrapper.appendChild(content);

      appendSectionHeaderToShell(wrapper, options, false);

      body.appendChild(wrapper);
      return { wrapper, content };
    }

    function getChoiceReviewMeta(questionFeedback, isMultiple) {
      const status = getNormalizedFeedbackStatus(questionFeedback) || "unknown";

      // For answered choice questions (correct / incorrect), the option cards themselves
      // (Правильный / Ваш выбор), sidebar chip color, and footer status badge already
      // communicate the outcome — omit the redundant "Разбор ответа" summary banner.
      if (status === "correct" || status === "incorrect") {
        return {
          title: "",
          description: "",
          badge: null,
          headerClass: "",
        };
      }

      if (status === "unanswered") {
        return {
          title: "",
          description: wt('testui_q.unanswered_description', 'Ответ на этот вопрос не был выбран.'),
          badge: createCompactStatusBadge(wt('testui_q.badge_unanswered', 'Без ответа')),
          headerClass: "bg-bg-secondary dark:bg-surface-2",
        };
      }

      return {
        title: "",
        description: "",
        badge: null,
        headerClass: "",
      };
    }

    function appendExplanationIfPresent(host, currentMeta, raw, animateEntrance) {
      if (state.mode !== "review" || !currentMeta) return;
      if (host.querySelector('[data-testui="question-explanation"]')) return;
      const questionFeedback =
        state.questionResults && state.questionResults[currentMeta.id];
      const explanation =
        (raw && typeof raw.explanation === "string" && raw.explanation.trim()) ||
        (questionFeedback && typeof questionFeedback.explanation === "string" && questionFeedback.explanation.trim()) ||
        (questionFeedback && questionFeedback.details && typeof questionFeedback.details.explanation === "string" && questionFeedback.details.explanation.trim());

      if (explanation) {
        const expCard = document.createElement("div");
        expCard.dataset.testui = "question-explanation";
        expCard.className =
          "mt-3 rounded-xl bg-surface-2/60 dark:bg-surface-2/40 p-4" +
          (animateEntrance ? " s1-feedback-enter" : "");
        const expHeader = document.createElement("div");
        expHeader.className = "mb-1.5 text-xs font-semibold text-text-secondary dark:text-text-muted";
        expHeader.textContent = wt('testui_q.explanation_title', 'Пояснение');
        const expBody = document.createElement("div");
        expBody.className = "text-sm text-text-main dark:text-text-on-dark leading-relaxed whitespace-pre-wrap";
        expBody.textContent = explanation;
        expCard.appendChild(expHeader);
        expCard.appendChild(expBody);
        host.appendChild(expCard);
      }
    }

    function syncPersistentCardRails(cardEl) {
      if (!cardEl) return;
      const total = Array.isArray(state.questions) ? state.questions.length : 0;
      const currentIndex = state.currentIndex || 0;
      const prevBtn = cardEl.querySelector('[data-testui-nav="prev"]');
      const nextBtn = cardEl.querySelector('[data-testui-nav="next"]');
      if (prevBtn) prevBtn.disabled = currentIndex <= 0;
      if (nextBtn) nextBtn.disabled = currentIndex >= total - 1;
    }

    function renderQuestionView() {
      const reason = state._lastTransitionReason || "rerender";
      const navDir = state._navDirection || 0;
      state._lastTransitionReason = "rerender";
      state._navDirection = 0;

      const currentMeta =
        (Array.isArray(state.questions) && (state.questions[state.currentIndex] || state.questions[0])) || null;
      const hasMultiQuestions = Boolean(state.questions && state.questions.length > 1);
      const hasQuestions = Boolean(currentMeta && state.questions && state.questions.length > 0);
      const hasS1ActionBar = Boolean(
        typeof document !== "undefined" && document.getElementById("s1-action-bar")
      );
      const topologyKey = `${hasMultiQuestions ? "multi" : "single"}:${hasQuestions ? "q" : "empty"}:${hasS1ActionBar ? "bar" : "nobar"}`;

      const existingCard =
        main &&
        main.firstElementChild &&
        main.firstElementChild.dataset &&
        main.firstElementChild.dataset.testui === "question-card"
          ? main.firstElementChild
          : null;

      if (existingCard && existingCard.dataset.topology === topologyKey) {
        syncPersistentCardRails(existingCard);

        const canTryInPlaceReviewMorph =
          hasQuestions &&
          existingCard.dataset.questionId === String(currentMeta.id) &&
          existingCard.dataset.questionMode === "answering" &&
          state.mode === "review" &&
          typeof existingCard._morphToReview === "function";

        if (canTryInPlaceReviewMorph) {
          const morphed = existingCard._morphToReview();
          if (morphed) {
            existingCard.dataset.questionMode = "review";
            existingCard._morphToReview = null;
            return;
          }
        }

        const contentHost = existingCard.querySelector('[data-testui="question-content"]');
        if (contentHost) {
          existingCard.classList.remove("tui-question-enter");
          existingCard._morphToReview = null;
          contentHost.innerHTML = "";
          populateQuestionContent(contentHost, existingCard, currentMeta, {
            allowOptionStagger: false,
          });
          existingCard.dataset.questionId = currentMeta ? String(currentMeta.id) : "";
          existingCard.dataset.questionMode = String(state.mode || "answering");

          contentHost.classList.remove("tui-nav-next", "tui-nav-prev");
          if (reason === "navigate" && navDir !== 0) {
            void contentHost.offsetWidth;
            contentHost.classList.add(navDir > 0 ? "tui-nav-next" : "tui-nav-prev");
          }
          return;
        }
      }

      if (typeof window !== "undefined" && window.TaskRenderer && typeof window.TaskRenderer.reclaimActionBar === "function") {
        window.TaskRenderer.reclaimActionBar();
      }
      main.innerHTML = "";
      const allowInitialEnter =
        reason === "initial" &&
        !(typeof window !== "undefined" && window.__S1_TASK_MOUNTING);
      const body = renderQuestionBody(currentMeta, {
        topologyKey,
        allowInitialEnter,
      });
      main.appendChild(body);
      if (typeof window !== "undefined" && window.TaskRenderer && typeof window.TaskRenderer.syncActionBarHost === "function") {
        window.TaskRenderer.syncActionBarHost();
      }
    }

    function renderQuestionBody(currentMeta, opts = {}) {
      const hasMultiQuestions = Boolean(state.questions && state.questions.length > 1);
      const allowInitialEnter = Boolean(opts.allowInitialEnter);
      const body = document.createElement("div");
      body.dataset.testui = "question-card";
      body.dataset.topology = String(opts.topologyKey || "");
      body.dataset.questionId = currentMeta ? String(currentMeta.id) : "";
      body.dataset.questionMode = String(state.mode || "answering");
      body.className =
        "space-y-3 rounded-2xl border border-border-subtle bg-surface-1 px-6 py-5 text-sm text-text-main shadow-sm dark:border-border-strong dark:bg-surface-2 dark:text-text-on-dark lg:px-7 lg:py-6" +
        (allowInitialEnter ? " tui-question-enter" : "") +
        (hasMultiQuestions ? " tui-card-with-rails" : "");

      const contentHost = document.createElement("div");
      contentHost.dataset.testui = "question-content";
      contentHost.className = "space-y-3";
      body.appendChild(contentHost);

      populateQuestionContent(contentHost, body, currentMeta, {
        allowOptionStagger: allowInitialEnter,
      });

      // Навигация между вопросами (стрелки или слот под вариантами / полем ответа)
      renderQuestionNavigation(body);

      return body;
    }

    function populateQuestionContent(body, cardHost, currentMeta, renderOpts = {}) {
      const allowOptionStagger = Boolean(renderOpts.allowOptionStagger);

      if (!currentMeta || !state.questions.length) {
        const empty = document.createElement("p");
        empty.textContent = wt('testui_q.no_questions', 'В задании нет вопросов');
        body.appendChild(empty);
        return;
      }

      const raw =
        (state.rawQuestions &&
          state.rawQuestions[currentMeta.index ?? state.currentIndex]) ||
        null;

      // Question heading (counter omitted: question grid in sidebar already displays current index & total)
      const qHeader = document.createElement("div");
      qHeader.className = "space-y-1";

      const qText = document.createElement("h3");
      qText.className =
        "max-w-3xl text-base font-semibold leading-snug text-text-main dark:text-text-on-dark";
      const promptText = (currentMeta && (currentMeta.text || currentMeta.question || currentMeta.prompt)) || (raw && (raw.question || raw.prompt || raw.text)) || wt('testui_q.question_fallback', 'Вопрос теста');
      qText.textContent = promptText;
      qHeader.appendChild(qText);
      body.appendChild(qHeader);

      // Optional question images (L1.C / L2)
      if (raw) {
        const questionImages = collectQuestionImageRefs(raw);

        if (questionImages.length) {
          const imgWrapper = document.createElement("div");
          imgWrapper.className = questionImages.length === 1
            ? "mt-3 mb-3 flex justify-center"
            : "mt-3 mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3";

          questionImages.forEach((questionImagePath, index) => {
            const img = document.createElement("img");
            img.src = questionImagePath;
            img.alt = wt('testui_q.question_image_alt', 'Изображение вопроса {n}').replace('{n}', index + 1);
            img.className = questionImages.length === 1
              ? "max-h-[260px] w-auto object-contain rounded-lg border border-border-strong dark:border-border-strong shadow-sm cursor-pointer"
              : "max-h-[260px] w-full object-contain rounded-lg border border-border-strong dark:border-border-strong shadow-sm cursor-pointer";

            img.addEventListener("click", (ev) => {
              ev.preventDefault();
              openImageLightbox(questionImagePath, currentMeta.text || wt('testui_q.question_image_fallback', 'Изображение вопроса'));
            });

            imgWrapper.appendChild(img);
          });
          body.appendChild(imgWrapper);
        }
      }

      // Open-mode (L2) vs options (L1)
      const hasOptions = raw && Array.isArray(raw.answers) && raw.answers.length > 0;
      let hasImageOptions = false;
      let allImageOptions = false;
      if (hasOptions) {
        hasImageOptions = raw.answers.some(
          (a) => Boolean(resolveImageUrlForWeb(a))
        );
        allImageOptions = hasImageOptions && raw.answers.every(
          (a) => Boolean(resolveImageUrlForWeb(a))
        );
      }

      // Специальное правило для чисто картинных вопросов: если ВСЕ варианты имеют
      // изображение, то даже на 2 уровне сложности отображаем как L1 (варианты-картинки),
      // а не как open-text.
      const forceClosedForImageOnly = hasOptions && allImageOptions;

      if (state.isOpenMode && !forceClosedForImageOnly) {
        renderOpenQuestion(body, currentMeta, raw, cardHost);
      } else if (hasOptions) {
        if (hasImageOptions) {
          renderImageOptions(body, currentMeta, raw, cardHost, allowOptionStagger);
        } else {
          renderTextOptions(body, currentMeta, raw, cardHost, allowOptionStagger);
        }
      }

      appendExplanationIfPresent(body, currentMeta, raw, false);
    }

    function renderOpenQuestion(body, currentMeta, raw, cardHost) {
      const qId = currentMeta.id;
      const existing =
        typeof state.answers[qId] === "string" ? state.answers[qId] : "";

      const feedback = state.questionResults && state.questionResults[qId];

      // В review-режиме используем отдельный L2 open-review рендер
      if (state.mode === "review" && feedback) {
        renderOpenReviewL2(body, currentMeta, feedback, existing);
        return;
      }

      const isMultiple = isMultipleChoiceQuestion(raw, state);

      const textWrapper = document.createElement("div");
      textWrapper.dataset.testui = "open-question-wrapper";
      textWrapper.className = "mt-2 space-y-3";

      let multiHint = null;
      if (isMultiple) {
        multiHint = document.createElement("div");
        multiHint.dataset.testui = "open-multiple-hint";
        multiHint.className =
          "flex items-center gap-2 rounded-xl bg-primary/10 px-3.5 py-2.5 text-xs font-medium text-primary-dark dark:text-primary-light";
        const hintIcon = document.createElement("span");
        hintIcon.className = "material-symbols-outlined text-[18px] shrink-0";
        hintIcon.textContent = "checklist";
        const hintText = document.createElement("span");
        hintText.textContent = wt('testui_q.open_multiple_hint', 'Вопрос предполагает несколько ответов: перечислите все верные варианты');
        multiHint.appendChild(hintIcon);
        multiHint.appendChild(hintText);
        textWrapper.appendChild(multiHint);
      }

      const labelRow = document.createElement("div");
      labelRow.dataset.testui = "open-label-row";
      labelRow.className = "flex items-center justify-between gap-3";

      const label = document.createElement("label");
      label.className =
        "text-xs font-semibold text-text-secondary dark:text-text-secondary";
      label.textContent = wt('testui_q.your_answer', 'Ваш ответ:');

      labelRow.appendChild(label);
      textWrapper.appendChild(labelRow);

      const textarea = document.createElement("textarea");
      textarea.className = CLASSMAP.l2.open.textareaAnswering;
      textarea.value = existing;
      textarea.placeholder = isMultiple
        ? wt('testui_q.placeholder_enter_multiple', 'Перечислите верные ответы (через запятую или точку с запятой)...')
        : wt('testui_q.enter_answer', 'Введите точный ответ');

      textarea.addEventListener("input", () => {
        if (state.mode !== "answering") return;
        const val = textarea.value || "";
        if (val.trim()) {
          state.answers[qId] = val;
          state.selections[qId] = true;
        } else {
          delete state.answers[qId];
          delete state.selections[qId];
        }

        if (typeof syncSidebarQuestion === "function") {
          syncSidebarQuestion(state.currentIndex);
        } else if (typeof rerenderSidebar === "function") {
          rerenderSidebar();
        }
        if (typeof state._notifyAnswerStateChanged === "function") {
          state._notifyAnswerStateChanged();
        }
      });

      textWrapper.appendChild(textarea);
      body.appendChild(textWrapper);

      if (cardHost) {
        cardHost._morphToReview = () => {
          const liveFeedback = state.questionResults && state.questionResults[qId];
          if (!liveFeedback) return false;
          if (multiHint && multiHint.parentNode) {
            multiHint.remove();
          }
          populateOpenReviewArtifacts(
            textWrapper,
            labelRow,
            textarea,
            currentMeta,
            liveFeedback,
            textarea.value,
            true
          );
          appendExplanationIfPresent(body, currentMeta, raw, true);
          return true;
        };
      }
    }

    function populateOpenReviewArtifacts(
      textWrapper,
      labelRow,
      textarea,
      currentMeta,
      feedback,
      existingText,
      animateEntrance
    ) {
      const qId = currentMeta.id;
      const referenceAnswer = getOpenQuestionReferenceAnswer(currentMeta, feedback);

      const existingBadge = labelRow.querySelector("#l2-status-badge");
      if (existingBadge) existingBadge.remove();

      const badge = document.createElement("div");
      badge.id = "l2-status-badge";

      const status = getNormalizedFeedbackStatus(feedback) || "unknown"; // correct / incorrect / unanswered
      const tolType = feedback.tolerance_type || feedback.tolerance || null; // typo / ending / both / normalized
      const tolKinds = Array.isArray(feedback.normalization_kinds)
        ? feedback.normalization_kinds
        : Array.isArray(feedback.details && feedback.details.normalization_kinds)
          ? feedback.details.normalization_kinds
          : [];

      function describeNormalizationKinds(kinds) {
        const labelMap = { layout: wt('s1.norm_layout', 'раскладки'), yo: wt('s1.norm_yo', 'е/ё'), y_i: wt('s1.norm_y_i', 'ы/і') };
        const labels = [];
        (Array.isArray(kinds) ? kinds : []).forEach((kind) => {
          const key = String(kind || '').trim().toLowerCase();
          const label = labelMap[key];
          if (label && !labels.includes(label)) labels.push(label);
        });
        if (!labels.length) return wt('s1.norm_text', 'текста');
        if (labels.length === 1) return labels[0];
        if (labels.length === 2) return `${labels[0]}${wt('s1.and_conjunction', ' и ')}${labels[1]}`;
        return `${labels.slice(0, -1).join(', ')}${wt('s1.and_conjunction', ' и ')}${labels[labels.length - 1]}`;
      }

      let badgeClass =
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ";
      let badgeText = "";

      if (status === "correct") {
        badgeClass +=
          "bg-success-light text-success-text border-success dark:bg-success-light dark:text-success-light dark:border-success";
        if (tolType === "typo") {
          badgeText = wt('testui_q.badge_correct_typo', 'Верно (опечатка)');
        } else if (tolType === "ending") {
          badgeText = wt('testui_q.badge_correct_ending', 'Верно (окончание)');
        } else if (tolType === "both") {
          badgeText = wt('testui_q.badge_correct_both', 'Верно (опечатка + окончание)');
        } else if (tolType === "normalized") {
          badgeText = wt('testui_q.badge_correct_normalized', 'Верно (нормализация)');
        } else {
          badgeText = wt('testui_q.badge_correct', 'Верно');
        }
      } else if (status === "incorrect") {
        badgeClass +=
          "bg-error-light text-error-text border-error-light dark:bg-error-light dark:text-error-light dark:border-error";
        badgeText = wt('testui_q.badge_wrong', 'Неверно');
      } else {
        badgeClass +=
          "bg-bg-main text-text-main border-border-strong dark:bg-surface-2 dark:text-text-on-dark dark:border-border-strong";
        badgeText = wt('testui_q.badge_unanswered', 'Без ответа');
      }

      const isToleranceBadge =
        status === "correct" &&
        (tolType === "typo" || tolType === "ending" || tolType === "both" || tolType === "normalized");
      const caveatMatch = isToleranceBadge ? badgeText.match(/^(.+?)\s*\(([^)]+)\)\s*$/) : null;

      if (caveatMatch) {
        badge.className =
          "inline-flex items-center overflow-hidden rounded-full border border-amber-300 dark:border-amber-600/70 text-xs font-semibold" +
          (animateEntrance ? " actra-pop" : "");
        badge.dataset.toleranceCaveat = String(tolType);
        const okSeg = document.createElement("span");
        okSeg.className =
          "bg-success-light text-success-text dark:bg-success-light dark:text-success-light px-2.5 py-0.5";
        okSeg.textContent = caveatMatch[1];
        const warnSeg = document.createElement("span");
        warnSeg.className =
          "bg-amber-100 text-amber-900 border-l border-amber-300 dark:bg-amber-500/25 dark:text-amber-200 dark:border-amber-500/40 px-2.5 py-0.5";
        warnSeg.dataset.testui = "l2-badge-caveat";
        const srOpen = document.createElement("span");
        srOpen.className = "sr-only";
        srOpen.textContent = " (";
        const srClose = document.createElement("span");
        srClose.className = "sr-only";
        srClose.textContent = ")";
        warnSeg.appendChild(srOpen);
        warnSeg.appendChild(document.createTextNode(caveatMatch[2]));
        warnSeg.appendChild(srClose);
        badge.appendChild(okSeg);
        badge.appendChild(warnSeg);
      } else {
        badge.className = badgeClass + (animateEntrance ? " actra-pop" : "");
        badge.textContent = badgeText;
      }

      labelRow.appendChild(badge);

      const textValue =
        existingText ||
        (typeof state.answers[qId] === "string" ? state.answers[qId] : "") ||
        "";
      textarea.value = textValue;
      textarea.readOnly = true;
      textarea.className =
        status === "incorrect"
          ? CLASSMAP.l2.open.textareaReviewIncorrect
          : CLASSMAP.l2.open.textareaReviewCorrect;

      let statusLineText = "";
      let statusLineClass = "";
      const hasTolerance = status === "correct" && hasToleranceAcceptance(feedback);

      if (status === "correct") {
        statusLineClass = hasTolerance
          ? "text-text-secondary dark:text-text-muted"
          : "text-success-text dark:text-success";
        if (tolType === "typo") {
          statusLineText = "";
        } else if (tolType === "ending") {
          statusLineText = wt('testui_q.status_correct_ending', 'Ответ засчитан как верный с учетом окончания слова.');
        } else if (tolType === "both") {
          statusLineText = wt('testui_q.status_correct_both', 'Ответ засчитан как верный с учетом опечатки и окончания слова.');
        } else if (tolType === "normalized") {
          statusLineText = wt('testui_q.status_correct_normalized', 'Ответ засчитан после нормализации {kinds}.').replace('{kinds}', describeNormalizationKinds(tolKinds));
        } else {
          statusLineText = wt('testui_q.status_correct', 'Ответ на этот вопрос засчитан как верный.');
        }
      } else if (status === "unanswered") {
        statusLineClass = "text-text-muted dark:text-text-muted";
        statusLineText = wt('testui_q.status_unanswered', 'Ответ на этот вопрос отсутствует.');
      }

      if (statusLineText) {
        const statusLineWrapper = document.createElement("div");
        statusLineWrapper.id = "l2-status-line";
        statusLineWrapper.className =
          (hasTolerance
            ? "flex items-center gap-1.5 text-xs text-text-secondary dark:text-text-muted pt-0.5"
            : "flex items-start gap-2.5 rounded-xl bg-surface-2/60 px-3.5 py-2.5 dark:bg-surface-2/40") +
          (animateEntrance ? " s1-feedback-enter" : "");

        const statusIcon = document.createElement("span");
        statusIcon.className = hasTolerance
          ? "material-symbols-outlined text-[15px] text-warning-text dark:text-warning-light shrink-0 select-none"
          : "material-symbols-outlined mt-0.5 text-base text-success-text dark:text-success";
        statusIcon.textContent = hasTolerance ? "info" : "check_circle";

        const p = document.createElement("p");
        p.className = hasTolerance
          ? `flex-1 text-xs font-medium leading-relaxed ${statusLineClass}`.trim()
          : `flex-1 text-sm font-normal leading-relaxed ${statusLineClass}`.trim();
        p.textContent = statusLineText;

        statusLineWrapper.appendChild(statusIcon);
        statusLineWrapper.appendChild(p);
        textWrapper.appendChild(statusLineWrapper);
      }

      if (status === "incorrect" && referenceAnswer) {
        const refObj = appendReferenceAnswerCard(textWrapper, {
          dataTestUi: "l2-reference-answer",
          title: wt('testui_q.reference_answer', 'Эталонный ответ'),
          html: escapeHtml(referenceAnswer),
        });
        if (animateEntrance && refObj && refObj.wrapper) {
          refObj.wrapper.classList.add("s1-feedback-enter");
        }
      }

      if (
        status === "correct" &&
        referenceAnswer &&
        hasToleranceAcceptance(feedback)
      ) {
        const diffResult = buildReferenceAnswerDiff(referenceAnswer, textValue);
        const refObj = appendReferenceAnswerCard(textWrapper, {
          dataTestUi: "l2-reference-answer",
          title: wt('testui_q.reference_answer', 'Эталонный ответ'),
          html: diffResult.html || escapeHtml(referenceAnswer),
          hintText: "",
        });
        if (animateEntrance && refObj && refObj.wrapper) {
          refObj.wrapper.classList.add("s1-feedback-enter");
        }
      }
    }

    function renderOpenReviewL2(body, currentMeta, feedback, existingText) {
      const textWrapper = document.createElement("div");
      textWrapper.dataset.testui = "open-question-wrapper";
      textWrapper.className = "mt-2 space-y-3";

      const labelRow = document.createElement("div");
      labelRow.dataset.testui = "open-label-row";
      labelRow.className = "flex items-center justify-between gap-3";

      const label = document.createElement("span");
      label.className =
        "text-xs font-semibold text-text-secondary dark:text-text-secondary";
      label.textContent = wt('testui_q.your_answer', 'Ваш ответ:');
      labelRow.appendChild(label);
      textWrapper.appendChild(labelRow);

      const textarea = document.createElement("textarea");
      textWrapper.appendChild(textarea);

      populateOpenReviewArtifacts(
        textWrapper,
        labelRow,
        textarea,
        currentMeta,
        feedback,
        existingText,
        false
      );

      body.appendChild(textWrapper);
    }

    function getOpenQuestionReferenceAnswer(currentMeta, feedback) {
      function collectCorrectAnswerTexts(questionLike, fallbackIds = []) {
        if (!questionLike || typeof questionLike !== "object") return [];
        const sources = [
          questionLike.answers,
          questionLike.content && questionLike.content.answers,
        ];
        const normalizedFallbackIds = Array.isArray(fallbackIds)
          ? fallbackIds
              .map((value) => Number(value))
              .filter((value) => Number.isInteger(value))
          : [];
        const collected = [];

        sources.forEach((answers) => {
          if (!Array.isArray(answers)) return;
          answers.forEach((answer, index) => {
            if (!answer || typeof answer !== "object") return;
            const isCorrect =
              answer.correct === true ||
              normalizedFallbackIds.includes(index);
            if (!isCorrect) return;
            const text = String(answer.text || answer.label || "").trim();
            if (text && !collected.includes(text)) {
              collected.push(text);
            }
          });
        });

        return collected;
      }

      const detailReference =
        feedback &&
        feedback.reference_answer != null
          ? String(feedback.reference_answer).trim()
          : "";
      if (detailReference) {
        return detailReference;
      }

      const nestedReference =
        feedback &&
        feedback.details &&
        feedback.details.reference_answer != null
          ? String(feedback.details.reference_answer).trim()
          : "";
      if (nestedReference) {
        return nestedReference;
      }

      const raw =
        (state.rawQuestions &&
          state.rawQuestions[currentMeta.index ?? state.currentIndex]) ||
        null;
      const fallbackOptionIds =
        feedback && Array.isArray(feedback.correct_option_ids)
          ? feedback.correct_option_ids
          : feedback &&
              feedback.details &&
              Array.isArray(feedback.details.correct_option_ids)
            ? feedback.details.correct_option_ids
            : [];
      const fallbackSources = [
        raw && raw.reference_answer,
        raw && raw.content && raw.content.reference_answer,
        currentMeta && currentMeta.reference_answer,
        currentMeta && currentMeta.content && currentMeta.content.reference_answer,
      ];

      for (const candidate of fallbackSources) {
        if (candidate == null) continue;
        const normalized = String(candidate).trim();
        if (normalized) {
          return normalized;
        }
      }

      const fallbackAnswers = [
        ...collectCorrectAnswerTexts(raw, fallbackOptionIds),
        ...collectCorrectAnswerTexts(currentMeta, fallbackOptionIds),
      ].filter((value, index, self) => value && self.indexOf(value) === index);

      if (fallbackAnswers.length === 1) {
        return fallbackAnswers[0];
      }
      if (fallbackAnswers.length > 1) {
        return fallbackAnswers.join("; ");
      }

      return "";
    }

    function getChoiceReferenceOptions(currentMeta, feedback) {
      function collectOptionsByIds(questionLike, optionIds = [], mode = "correct") {
        if (!questionLike || typeof questionLike !== "object") return [];
        const sources = [
          questionLike.answers,
          questionLike.content && questionLike.content.answers,
        ];
        const normalizedOptionIds = Array.isArray(optionIds)
          ? optionIds
              .map((value) => Number(value))
              .filter((value) => Number.isInteger(value))
          : [];
        const seen = new Set();
        const collected = [];

        sources.forEach((answers) => {
          if (!Array.isArray(answers)) return;
          answers.forEach((answer, index) => {
            if (!answer || typeof answer !== "object") return;
            const isCorrect =
              mode === "selected"
                ? normalizedOptionIds.includes(index)
                : answer.correct === true || normalizedOptionIds.includes(index);
            if (!isCorrect) return;

            const imageSource = resolveImageUrlForWeb(answer);
            const rawText = String(
              answer.text || answer.label || answer.title || ""
            ).trim();
            const text =
              imageSource && /^вариант\s+\d+$/i.test(rawText) ? "" : rawText;
            const dedupeKey = `${rawText}::${imageSource || ""}`;
            if (seen.has(dedupeKey)) return;
            seen.add(dedupeKey);
            collected.push({ text, rawText, imageSource });
          });
        });

        return collected;
      }

      const fallbackOptionIds =
        feedback && Array.isArray(feedback.correct_option_ids)
          ? feedback.correct_option_ids
          : feedback &&
              feedback.details &&
              Array.isArray(feedback.details.correct_option_ids)
            ? feedback.details.correct_option_ids
            : [];
      const raw =
        (state.rawQuestions &&
          state.rawQuestions[currentMeta.index ?? state.currentIndex]) ||
        null;
      return [
        ...collectOptionsByIds(raw, fallbackOptionIds, "correct"),
        ...collectOptionsByIds(currentMeta, fallbackOptionIds, "correct"),
      ].filter((option, index, self) => {
        const dedupeKey = `${option.rawText || option.text}::${option.imageSource || ""}`;
        return (
          option.imageSource ||
          option.text
        ) && self.findIndex((candidate) => `${candidate.rawText || candidate.text}::${candidate.imageSource || ""}` === dedupeKey) === index;
      });
    }

    function getChoiceUserOptions(currentMeta, feedback) {
      function collectOptionsByIds(questionLike, optionIds = []) {
        if (!questionLike || typeof questionLike !== "object") return [];
        const sources = [
          questionLike.answers,
          questionLike.content && questionLike.content.answers,
        ];
        const normalizedOptionIds = Array.isArray(optionIds)
          ? optionIds
              .map((value) => Number(value))
              .filter((value) => Number.isInteger(value))
          : [];
        const seen = new Set();
        const collected = [];

        sources.forEach((answers) => {
          if (!Array.isArray(answers)) return;
          answers.forEach((answer, index) => {
            if (!answer || typeof answer !== "object") return;
            if (!normalizedOptionIds.includes(index)) return;

            const imageSource = resolveImageUrlForWeb(answer);
            const rawText = String(
              answer.text || answer.label || answer.title || ""
            ).trim();
            const text =
              imageSource && /^вариант\s+\d+$/i.test(rawText) ? "" : rawText;
            const dedupeKey = `${rawText}::${imageSource || ""}`;
            if (seen.has(dedupeKey)) return;
            seen.add(dedupeKey);
            collected.push({ text, rawText, imageSource });
          });
        });

        return collected;
      }

      const selectedOptionIds =
        feedback && Array.isArray(feedback.user_option_ids)
          ? feedback.user_option_ids
          : feedback &&
              feedback.details &&
              Array.isArray(feedback.details.user_option_ids)
            ? feedback.details.user_option_ids
            : [];
      const raw =
        (state.rawQuestions &&
          state.rawQuestions[currentMeta.index ?? state.currentIndex]) ||
        null;
      return [
        ...collectOptionsByIds(raw, selectedOptionIds),
        ...collectOptionsByIds(currentMeta, selectedOptionIds),
      ].filter((option, index, self) => {
        const dedupeKey = `${option.rawText || option.text}::${option.imageSource || ""}`;
        return (
          option.imageSource ||
          option.text
        ) && self.findIndex((candidate) => `${candidate.rawText || candidate.text}::${candidate.imageSource || ""}` === dedupeKey) === index;
      });
    }

    function appendChoiceOptionCollectionCard(body, options = {}) {
      const tone = String(options.tone || "neutral");
      const items = Array.isArray(options.options) ? options.options : [];
      const title = String(options.title || wt('testui_q.options_title', 'Варианты')).trim();
      const dataTestUi = String(options.dataTestUi || "choice-option-collection");

      const toneConfig =
        tone === "error"
          ? {
              badge: createCompactStatusBadge(wt('testui_q.your_choice_badge', 'Ваш выбор'), "error"),
              headerClass: "bg-error-light dark:bg-error-light",
              cardClass:
                "overflow-hidden rounded-2xl border border-error-light bg-surface-2 shadow-sm dark:border-error dark:bg-surface-2",
              mediaClass:
                "relative aspect-[4/3] overflow-hidden border-b border-error-light bg-surface-1 dark:border-error dark:bg-surface-1",
            }
          : tone === "success"
            ? {
                badge: createCompactStatusBadge(wt('testui_q.reference_badge', 'Эталон'), "success"),
                headerClass: "bg-success-light dark:bg-success-light",
                cardClass:
                  "overflow-hidden rounded-2xl border border-success-light bg-surface-2 shadow-sm dark:border-success dark:bg-surface-2",
                mediaClass:
                  "relative aspect-[4/3] overflow-hidden border-b border-success-light bg-surface-1 dark:border-success dark:bg-surface-1",
              }
            : {
                badge: null,
                headerClass: "bg-bg-secondary dark:bg-surface-2",
                cardClass:
                  "overflow-hidden rounded-2xl border border-border-strong bg-surface-2 shadow-sm dark:border-border-strong dark:bg-surface-2",
                mediaClass:
                  "relative aspect-[4/3] overflow-hidden border-b border-border-strong bg-surface-1 dark:border-border-strong dark:bg-surface-1",
              };

      const shell = appendSectionShell(body, {
        title,
        badge: toneConfig.badge,
        headerClass: toneConfig.headerClass,
        contentClass: "px-4 py-4",
      });
      shell.wrapper.dataset.testui = dataTestUi;

      if (!items.length) {
        const empty = document.createElement("p");
        empty.className =
          "text-sm leading-relaxed text-text-secondary dark:text-text-muted";
        empty.textContent = String(options.emptyText || wt('testui_q.no_data', 'Нет данных для отображения.'));
        shell.content.appendChild(empty);
        return shell;
      }

      const grid = document.createElement("div");
      grid.className = "grid gap-3 sm:grid-cols-2";

      items.forEach((option) => {
        const optionCard = document.createElement("div");
        optionCard.className = toneConfig.cardClass;
        optionCard.dataset.testui = `${dataTestUi}-option`;

        if (option.imageSource) {
          const media = document.createElement("div");
          media.className = toneConfig.mediaClass;

          const finalSrc = resolveImageUrlForWeb(option.imageSource);
          const img = document.createElement("img");
          img.src = finalSrc;
          img.alt = option.text || option.rawText || title;
          img.className = "h-full w-full object-contain";
          media.appendChild(img);

          const zoomBtn = createImageZoomButton(() => {
            openSharedImageLightbox(
              finalSrc,
              option.text || option.rawText || title
            );
          });
          media.appendChild(zoomBtn);

          optionCard.appendChild(media);
        }

        if (option.text || option.rawText) {
          const caption = document.createElement("div");
          caption.className =
            "px-4 py-3 text-sm font-medium leading-relaxed text-text-main dark:text-text-on-dark";
          caption.textContent = option.text || option.rawText;
          optionCard.appendChild(caption);
        }

        grid.appendChild(optionCard);
      });

      shell.content.appendChild(grid);
      return shell;
    }

    function openImageLightbox(imgSrc, caption) {
      if (!imgSrc) return;

      const overlay = document.createElement("div");
      overlay.className =
        "fixed inset-0 z-[60] bg-scrim-strong flex items-center justify-center px-4";
      overlay.tabIndex = -1;
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-modal", "true");

      const container = document.createElement("div");
      container.className =
        "relative flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-surface-1 shadow-2xl";

      const topBar = document.createElement("div");
      topBar.className =
        "flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle bg-surface-1 px-3 py-2 backdrop-blur";

      const title = document.createElement("div");
      title.className =
        "min-w-0 flex-1 truncate text-xs font-semibold text-text-secondary";
      title.textContent = String(caption || "").trim();

      const btnRow = document.createElement("div");
      btnRow.className = "flex flex-wrap items-center justify-end gap-2";

      function makeToolbarButton(label, className, ariaLabel) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className =
          className ||
          "inline-flex items-center justify-center rounded-lg border border-border-subtle bg-surface-1 px-3 py-1.5 text-xs font-semibold text-text-secondary shadow-sm transition-colors hover:bg-bg-hover";
        btn.textContent = label;
        btn.setAttribute("aria-label", ariaLabel || label);
        btn.title = ariaLabel || label;
        return btn;
      }

      const zoomOutBtn = makeToolbarButton(
        "\u2212",
        "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-surface-1 text-lg font-semibold leading-none text-text-secondary shadow-sm transition-colors hover:bg-bg-hover",
        "Zoom out"
      );

      const scaleBadge = document.createElement("div");
      scaleBadge.className =
        "inline-flex min-w-[68px] items-center justify-center rounded-lg border border-border-subtle bg-surface-2 px-3 py-1.5 text-xs font-semibold text-text-main";
      scaleBadge.textContent = "100%";

      const zoomInBtn = makeToolbarButton(
        "+",
        "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border-subtle bg-surface-1 text-lg font-semibold leading-none text-text-secondary shadow-sm transition-colors hover:bg-bg-hover",
        "Zoom in"
      );

      const fitBtn = makeToolbarButton(
        wt('testui_q.fit_btn', 'Подогнать'),
        "",
        "Fit to screen"
      );

      const closeBtn = makeToolbarButton(wt('testui_q.close_btn', 'Закрыть'), "", "Close image viewer");
      closeBtn.className =
        "inline-flex items-center justify-center rounded-lg border border-border-subtle bg-surface-1 px-3 py-1.5 text-xs font-semibold text-text-secondary shadow-sm transition-colors hover:bg-bg-hover";

      btnRow.appendChild(zoomOutBtn);
      btnRow.appendChild(scaleBadge);
      btnRow.appendChild(zoomInBtn);
      btnRow.appendChild(fitBtn);
      btnRow.appendChild(closeBtn);
      topBar.appendChild(title);
      topBar.appendChild(btnRow);

      const viewport = document.createElement("div");
      viewport.className =
        "relative h-[min(82vh,720px)] min-h-[320px] w-full overflow-hidden bg-surface-2";
      viewport.style.backgroundImage =
        "radial-gradient(circle at top, color-mix(in srgb, var(--color-primary-light) 12%, transparent), transparent 42%), linear-gradient(180deg, color-mix(in srgb, var(--color-surface-1) 92%, var(--color-bg-secondary, #e5e7eb) 8%), color-mix(in srgb, var(--color-surface-2) 88%, var(--color-bg-secondary, #d1d5db) 12%))";

      const img = document.createElement("img");
      img.src = imgSrc;
      img.alt = caption || wt('testui_q.answer_option_alt', 'Вариант ответа');
      img.draggable = false;
      img.className = "absolute left-0 top-0 select-none rounded-lg shadow-2xl";
      img.style.maxWidth = "none";
      img.style.maxHeight = "none";
      img.style.transformOrigin = "0 0";
      img.style.cursor = "grab";

      let naturalWidth = 0;
      let naturalHeight = 0;
      let scale = 1;
      let fittedScale = 1;
      let translateX = 0;
      let translateY = 0;
      let isDragging = false;
      let dragStartX = 0;
      let dragStartY = 0;
      let startTranslateX = 0;
      let startTranslateY = 0;

      function clamp(value, min, max) {
        return Math.min(max, Math.max(min, value));
      }

      function getViewportRect() {
        return viewport.getBoundingClientRect();
      }

      function computeFittedScale() {
        const rect = getViewportRect();
        if (!rect.width || !rect.height || !naturalWidth || !naturalHeight) {
          return 1;
        }
        return Math.min(rect.width / naturalWidth, rect.height / naturalHeight, 1);
      }

      function clampTranslation() {
        const rect = getViewportRect();
        const renderedWidth = naturalWidth * scale;
        const renderedHeight = naturalHeight * scale;

        if (!rect.width || !rect.height || !renderedWidth || !renderedHeight) {
          return;
        }

        if (renderedWidth <= rect.width) {
          translateX = (rect.width - renderedWidth) / 2;
        } else {
          translateX = clamp(translateX, rect.width - renderedWidth, 0);
        }

        if (renderedHeight <= rect.height) {
          translateY = (rect.height - renderedHeight) / 2;
        } else {
          translateY = clamp(translateY, rect.height - renderedHeight, 0);
        }
      }

      function updateToolbarState() {
        scaleBadge.textContent = `${Math.round(scale * 100)}%`;
        zoomOutBtn.disabled = scale <= 0.2;
        zoomInBtn.disabled = scale >= 8;
      }

      function applyTransform() {
        clampTranslation();
        img.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scale})`;
        updateToolbarState();
      }

      function fitToViewport() {
        if (!naturalWidth || !naturalHeight) return;
        fittedScale = computeFittedScale();
        scale = fittedScale;
        translateX = 0;
        translateY = 0;
        applyTransform();
      }

      function setScaleAroundPoint(nextScale, pointX, pointY) {
        if (!naturalWidth || !naturalHeight) return;

        const rect = getViewportRect();
        const localX = pointX - rect.left;
        const localY = pointY - rect.top;
        const clampedScale = clamp(nextScale, 0.2, 8);

        if (clampedScale === scale) return;

        const imageLocalX = (localX - translateX) / scale;
        const imageLocalY = (localY - translateY) / scale;

        scale = clampedScale;
        fittedScale = computeFittedScale();
        translateX = localX - imageLocalX * scale;
        translateY = localY - imageLocalY * scale;
        applyTransform();
      }

      function stepZoom(multiplier) {
        const rect = getViewportRect();
        setScaleAroundPoint(
          scale * multiplier,
          rect.left + rect.width / 2,
          rect.top + rect.height / 2
        );
      }

      function onDragStart(ev) {
        if (ev.button !== 0) return;
        isDragging = true;
        dragStartX = ev.clientX;
        dragStartY = ev.clientY;
        startTranslateX = translateX;
        startTranslateY = translateY;
        img.style.cursor = "grabbing";
      }

      function onDragMove(ev) {
        if (!isDragging) return;
        translateX = startTranslateX + (ev.clientX - dragStartX);
        translateY = startTranslateY + (ev.clientY - dragStartY);
        applyTransform();
      }

      function onDragEnd() {
        isDragging = false;
        img.style.cursor = "grab";
      }

      function onResize() {
        const wasNearFit = Math.abs(scale - fittedScale) < 0.05;
        fittedScale = computeFittedScale();
        if (wasNearFit) {
          fitToViewport();
          return;
        }
        scale = Math.max(scale, fittedScale);
        applyTransform();
      }

      function syncImageMetrics() {
        naturalWidth = img.naturalWidth || 0;
        naturalHeight = img.naturalHeight || 0;
        if (!naturalWidth || !naturalHeight) return;
        fitToViewport();
      }

      function onKeyDown(ev) {
        if (ev.key === "Escape") {
          ev.preventDefault();
          handleClose();
          return;
        }
        if (ev.key === "0") {
          ev.preventDefault();
          fitToViewport();
          return;
        }
        if (ev.key === "+" || ev.key === "=") {
          ev.preventDefault();
          stepZoom(1.15);
          return;
        }
        if (ev.key === "-" || ev.key === "_") {
          ev.preventDefault();
          stepZoom(0.85);
        }
      }

      const handleClose = () => {
        try {
          window.removeEventListener("mousemove", onDragMove);
          window.removeEventListener("mouseup", onDragEnd);
          window.removeEventListener("resize", onResize);
          window.removeEventListener("keydown", onKeyDown);
        } catch (e) {
          // ignore
        }
        overlay.remove();
      };

      viewport.addEventListener(
        "wheel",
        (ev) => {
          ev.preventDefault();
          const zoomFactor = ev.deltaY < 0 ? 1.1 : 0.9;
          setScaleAroundPoint(scale * zoomFactor, ev.clientX, ev.clientY);
        },
        { passive: false }
      );

      viewport.addEventListener("mousedown", (ev) => {
        ev.preventDefault();
        onDragStart(ev);
      });

      viewport.addEventListener("dblclick", (ev) => {
        ev.preventDefault();
        if (Math.abs(scale - fittedScale) < 0.05) {
          setScaleAroundPoint(
            Math.max(fittedScale * 2, 1.75),
            ev.clientX,
            ev.clientY
          );
          return;
        }
        fitToViewport();
      });

      zoomOutBtn.addEventListener("click", () => stepZoom(0.85));
      zoomInBtn.addEventListener("click", () => stepZoom(1.15));
      fitBtn.addEventListener("click", fitToViewport);
      closeBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        handleClose();
      });

      overlay.addEventListener("click", handleClose);
      container.addEventListener("click", (ev) => ev.stopPropagation());
      img.addEventListener("load", syncImageMetrics);
      window.addEventListener("mousemove", onDragMove);
      window.addEventListener("mouseup", onDragEnd);
      window.addEventListener("resize", onResize);
      window.addEventListener("keydown", onKeyDown);

      viewport.appendChild(img);
      container.appendChild(topBar);
      container.appendChild(viewport);
      overlay.appendChild(container);
      document.body.appendChild(overlay);

      if (img.complete) {
        syncImageMetrics();
      } else {
        applyTransform();
      }

      overlay.focus();
    }

    function openSharedImageLightbox(imgSrc, caption) {
      if (!imgSrc) return;

      const sharedLightbox =
        typeof window !== "undefined" &&
        window.OpenAnswerUIImageLightbox &&
        typeof window.OpenAnswerUIImageLightbox.open === "function"
          ? window.OpenAnswerUIImageLightbox
          : null;

      if (sharedLightbox) {
        sharedLightbox.open(imgSrc, caption);
        return;
      }

      openImageLightbox(imgSrc, caption);
    }

    function createImageZoomButton(onClick) {
      const zoomBtn = document.createElement("button");
      zoomBtn.type = "button";
      zoomBtn.className =
        "absolute bottom-3 right-3 z-10 inline-flex h-11 w-11 items-center justify-center rounded-xl p-2 text-text-on-dark shadow-sm transition-transform hover:scale-[1.03]";
      zoomBtn.style.background = "rgba(15, 23, 42, 0.48)";
      zoomBtn.style.border = "1px solid rgba(255, 255, 255, 0.28)";
      zoomBtn.style.outline = "1px solid rgba(255, 255, 255, 0.1)";
      zoomBtn.style.outlineOffset = "0";
      zoomBtn.style.backdropFilter = "blur(6px)";
      zoomBtn.style.WebkitBackdropFilter = "blur(6px)";
      zoomBtn.style.boxShadow = "0 8px 18px rgba(15, 23, 42, 0.2)";
      const zoomAria = wt("testui_q.zoom_image_aria", "Увеличить изображение");
      zoomBtn.setAttribute("aria-label", zoomAria);
      zoomBtn.title = zoomAria;

      const icon = document.createElement("span");
      icon.setAttribute("aria-hidden", "true");
      icon.style.display = "inline-flex";
      icon.style.width = "22px";
      icon.style.height = "22px";
      icon.innerHTML =
        '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 20l-4.35-4.35" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M11 8.5v5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M8.5 11h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
      zoomBtn.appendChild(icon);

      zoomBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        if (typeof onClick === "function") {
          onClick();
        }
      });

      return zoomBtn;
    }

    function collectQuestionImageRefs(raw) {
      const images = [];
      const seen = new Set();

      const push = (candidate) => {
        if (images.length >= 3) return;
        const src = resolveImageUrlForWeb(candidate);
        if (!src || seen.has(src)) return;
        seen.add(src);
        images.push(src);
      };

      if (raw && Array.isArray(raw.images)) {
        raw.images.forEach(push);
      }

      if (raw && images.length === 0) {
        push(raw);
      }

      return images;
    }

    function resolveImageUrlForWeb(imgSrc) {
      if (!imgSrc) return null;
      if (typeof imgSrc === "object") {
        const nestedImage =
          imgSrc.image && typeof imgSrc.image === "object" ? imgSrc.image : null;
        const directUrl =
          imgSrc.asset_url ||
          imgSrc.image_asset_url ||
          imgSrc.image_url ||
          imgSrc.url ||
          imgSrc.src ||
          null;
        if (directUrl) return resolveImageUrlForWeb(directUrl);
        const directAssetId =
          imgSrc.asset_id ||
          imgSrc.image_asset_id ||
          (nestedImage && (nestedImage.asset_id || nestedImage.image_asset_id)) ||
          null;
        if (directAssetId) {
          return `/api/assets/${encodeURIComponent(String(directAssetId))}/content`;
        }
        const legacyPath =
          imgSrc.image_path ||
          imgSrc.path ||
          (nestedImage && (nestedImage.image_path || nestedImage.path)) ||
          null;
        if (legacyPath) return resolveImageUrlForWeb(legacyPath);
        if (nestedImage) return resolveImageUrlForWeb(nestedImage);
        return null;
      }
      if (typeof imgSrc !== "string") return null;
      imgSrc = String(imgSrc || "").trim();
      if (!imgSrc) return null;

      // Уже HTTP/HTTPS или абсолютный web-путь — не трогаем
      if (/^https?:\/\//i.test(imgSrc)) return imgSrc;
      if (imgSrc.startsWith("/")) return imgSrc;

      // Всё остальное считаем локальным путём (относительным или абсолютным)
      // и пробрасываем через backend-эндпоинт, который отдаёт файл из data_dir.
      return "/api/local-image?path=" + encodeURIComponent(imgSrc);
    }

    function renderTextOptions(body, currentMeta, raw, cardHost, allowOptionStagger) {
      const isMultiple = isMultipleChoiceQuestion(raw, state);

      const currentAnswer = state.answers[currentMeta.id];
      const questionFeedback =
        state.questionResults && state.questionResults[currentMeta.id];
      const sectionShell = appendSectionShell(body, {
        ...(state.mode === "review" && questionFeedback
          ? getChoiceReviewMeta(questionFeedback, isMultiple)
          : {}),
        contentClass: "space-y-3",
      });

      const optionsWrapper = document.createElement("div");
      optionsWrapper.className = "space-y-3";
      const optionRows = [];

      function computeTextOptionReviewPresentation(idx, fb) {
        const correctIds = toOptionIndexSet(fb.correct_option_ids);
        const userIds = toOptionIndexSet(fb.user_option_ids);
        const isCorrect = correctIds.has(idx);
        const isChosen = userIds.has(idx);
        let optionClass = CLASSMAP.l1.textOption.reviewNeutral;
        let reviewTagText = "";
        let reviewTagTone = "neutral";

        if (isCorrect && isChosen) {
          optionClass = CLASSMAP.l1.textOption.reviewCorrectChosen;
          reviewTagText = wt('testui_q.review_selected_correct', 'Выбрано верно');
          reviewTagTone = "success";
        } else if (isCorrect && !isChosen) {
          optionClass = CLASSMAP.l1.textOption.reviewCorrectMissed;
          reviewTagText = isMultiple
            ? wt('testui_q.review_correct_missed', 'Правильный (не выбран)')
            : wt('testui_q.review_correct_option', 'Правильный');
          reviewTagTone = "success";
        } else if (!isCorrect && isChosen) {
          optionClass = CLASSMAP.l1.textOption.reviewWrongChosen;
          reviewTagText = wt('testui_q.your_choice_badge', 'Ваш выбор');
          reviewTagTone = "error";
        }

        return { optionClass, reviewTagText, reviewTagTone, isChosen };
      }

      function syncTextOptionSelectionState() {
        const liveAnswer = state.answers[currentMeta.id];
        optionRows.forEach(({ idx, input, optionRow, iconEl }) => {
          const isSelected = isMultiple
            ? Array.isArray(liveAnswer) && liveAnswer.includes(idx)
            : typeof liveAnswer === "number" && liveAnswer === idx;
          input.checked = isSelected;
          optionRow.className = isSelected
            ? CLASSMAP.l1.textOption.selected
            : CLASSMAP.l1.textOption.neutral;
          updateChoiceControlIcon(iconEl, isMultiple, isSelected, null);
        });
      }

      raw.answers.forEach((ans, idx) => {
        const optionRow = document.createElement("label");

        const isSelected = isMultiple
          ? Array.isArray(currentAnswer) && currentAnswer.includes(idx)
          : typeof currentAnswer === "number" && currentAnswer === idx;

        let optionClass = CLASSMAP.l1.textOption.neutral;
        let reviewTagText = "";
        let reviewTagTone = "neutral";
        let isChosenInReview = false;

        if (state.mode === "answering" && isSelected) {
          optionClass = CLASSMAP.l1.textOption.selected;
        }

        if (state.mode === "review" && questionFeedback) {
          const rev = computeTextOptionReviewPresentation(idx, questionFeedback);
          optionClass = rev.optionClass;
          reviewTagText = rev.reviewTagText;
          reviewTagTone = rev.reviewTagTone;
          isChosenInReview = rev.isChosen;
        }

        optionRow.className = optionClass + (allowOptionStagger ? " tui-option-enter" : "");
        if (allowOptionStagger) {
          optionRow.style.animationDelay = `${idx * 0.04}s`;
        }
        optionRow.setAttribute("data-testui-option-index", String(idx));

        const input = document.createElement("input");
        input.type = isMultiple ? "checkbox" : "radio";
        input.name = `q_${currentMeta.id}`;
        input.className = "hidden";

        if (isMultiple) {
          if (Array.isArray(currentAnswer) && currentAnswer.includes(idx)) {
            input.checked = true;
          }
        } else if (typeof currentAnswer === "number" && currentAnswer === idx) {
          input.checked = true;
        }

        const applySelection = (checked) => {
          let updated = state.answers[currentMeta.id];
          if (isMultiple) {
            if (!Array.isArray(updated)) {
              updated = [];
            }
            if (checked) {
              if (!updated.includes(idx)) updated.push(idx);
            } else {
              updated = updated.filter((v) => v !== idx);
            }
            if (updated.length === 0) {
              delete state.answers[currentMeta.id];
            } else {
              state.answers[currentMeta.id] = updated;
            }
          } else {
            if (checked) {
              state.answers[currentMeta.id] = idx;
            } else {
              delete state.answers[currentMeta.id];
            }
          }

          const hasAnswer =
            (isMultiple &&
              Array.isArray(state.answers[currentMeta.id]) &&
              state.answers[currentMeta.id].length > 0) ||
            (!isMultiple && typeof state.answers[currentMeta.id] === "number");

          if (hasAnswer) {
            state.selections[currentMeta.id] = true;
          } else {
            delete state.selections[currentMeta.id];
          }

          syncTextOptionSelectionState();
          if (typeof syncSidebarQuestion === "function") {
            syncSidebarQuestion(state.currentIndex);
          } else if (typeof rerenderSidebar === "function") {
            rerenderSidebar();
          }
          if (typeof state._notifyAnswerStateChanged === "function") {
            state._notifyAnswerStateChanged();
          }
        };

        input.addEventListener("change", () => {
          if (state.mode !== "answering") return;
          applySelection(!!input.checked);
        });

        // Single-choice: second click on selected option clears it.
        optionRow.addEventListener("click", (ev) => {
          if (state.mode !== "answering") return;
          ev.preventDefault();
          const isCurrentlySelected =
            !isMultiple &&
            typeof state.answers[currentMeta.id] === "number" &&
            state.answers[currentMeta.id] === idx;
          if (isMultiple) {
            applySelection(!(Array.isArray(state.answers[currentMeta.id]) && state.answers[currentMeta.id].includes(idx)));
          } else {
            applySelection(!isCurrentlySelected);
          }
        });

        const textWrapper = document.createElement("div");
        textWrapper.className = "flex min-w-0 flex-1 items-start justify-between gap-3";
        const txt = document.createElement("span");
        txt.className = "min-w-0 flex-1 text-sm leading-relaxed";
        txt.textContent = ans.text || "Option";
        textWrapper.appendChild(txt);

        if (reviewTagText) {
          const tagBadge = createCompactStatusBadge(reviewTagText, reviewTagTone);
          tagBadge.dataset.testui = "option-review-tag";
          textWrapper.appendChild(tagBadge);
        }

        const iconEl = createChoiceControlIcon(
          isMultiple,
          state.mode === "review" ? isChosenInReview : isSelected,
          reviewTagTone !== "neutral" ? reviewTagTone : null,
          state.mode !== "answering"
        );
        optionRow.appendChild(input);
        optionRow.appendChild(iconEl);
        optionRow.appendChild(textWrapper);
        optionsWrapper.appendChild(optionRow);
        optionRows.push({ idx, input, optionRow, iconEl, textWrapper });
      });

      sectionShell.content.appendChild(optionsWrapper);
      let instructionBadgeEl = null;
      if (state.mode === "answering" && isMultiple) {
        instructionBadgeEl = createInstructionBadge(true);
        body.appendChild(instructionBadgeEl);
      }

      if (cardHost && state.mode === "answering") {
        cardHost._morphToReview = () => {
          const liveFeedback = state.questionResults && state.questionResults[currentMeta.id];
          if (!liveFeedback) return false;
          if (instructionBadgeEl && instructionBadgeEl.parentNode) {
            instructionBadgeEl.remove();
          }
          optionRows.forEach(({ idx, input, optionRow, iconEl, textWrapper }) => {
            input.disabled = true;
            optionRow.style.animationDelay = "";
            const rev = computeTextOptionReviewPresentation(idx, liveFeedback);
            optionRow.className = rev.optionClass;
            const oldTag = textWrapper.querySelector('[data-testui="option-review-tag"]');
            if (oldTag) oldTag.remove();
            if (rev.reviewTagText) {
              const tagBadge = createCompactStatusBadge(rev.reviewTagText, rev.reviewTagTone);
              tagBadge.dataset.testui = "option-review-tag";
              tagBadge.classList.add("actra-pop");
              textWrapper.appendChild(tagBadge);
            }
            updateChoiceControlIcon(
              iconEl,
              isMultiple,
              rev.isChosen,
              rev.reviewTagTone !== "neutral" ? rev.reviewTagTone : null,
              true
            );
          });
          appendSectionHeaderToShell(
            sectionShell.wrapper,
            getChoiceReviewMeta(liveFeedback, isMultiple),
            true
          );
          appendExplanationIfPresent(body, currentMeta, raw, true);
          return true;
        };
      }
    }

    function renderImageOptions(body, currentMeta, raw, cardHost, allowOptionStagger) {
      // Используем компактную адаптивную сетку для вариантов с изображениями.
      const isMultiple = isMultipleChoiceQuestion(raw, state);
      const currentAnswer = state.answers[currentMeta.id];
      const questionFeedback =
        state.questionResults && state.questionResults[currentMeta.id];
      const sectionShell = appendSectionShell(body, {
        ...(state.mode === "review" && questionFeedback
          ? getChoiceReviewMeta(questionFeedback, isMultiple)
          : {}),
        contentClass: "",
      });

      const optionCount = Array.isArray(raw.answers) ? raw.answers.length : 0;
      const grid = document.createElement("div");
      grid.className =
        optionCount <= 1
          ? "grid grid-cols-1 gap-3 max-w-md"
          : optionCount === 2
            ? "grid grid-cols-1 gap-3 sm:grid-cols-2"
            : optionCount === 3
              ? "grid grid-cols-1 gap-3 sm:grid-cols-3"
              : "grid grid-cols-2 gap-3 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4";
      const optionCards = [];

      const IMAGE_CARD_CLASSES = {
        neutral:
          "flex flex-col gap-2.5 rounded-2xl border-2 border-border-subtle bg-surface-1 p-3 shadow-xs actra-color-smooth transition-colors transition-transform active:scale-[.99] cursor-pointer group hover:-translate-y-[1px] hover:border-border-strong hover:bg-bg-hover dark:border-border-strong dark:bg-surface-1 dark:hover:bg-bg-hover",
        selected:
          "flex flex-col gap-2.5 rounded-2xl border-2 border-primary bg-primary/5 dark:bg-primary/10 p-3 ring-2 ring-primary/20 shadow-xs actra-color-smooth transition-colors transition-transform active:scale-[.99] cursor-pointer group",
        reviewNeutral:
          "flex flex-col gap-2.5 rounded-2xl border-2 border-border-subtle bg-surface-1 p-3 shadow-xs actra-color-smooth transition-colors cursor-default group dark:border-border-strong dark:bg-surface-1",
        reviewCorrectChosen:
          "flex flex-col gap-2.5 rounded-2xl border-2 border-success bg-success-light p-3 shadow-sm text-success-text dark:border-success dark:bg-success-light dark:text-success-lighter actra-color-smooth transition-colors cursor-default group",
        reviewCorrectMissed:
          "flex flex-col gap-2.5 rounded-2xl border-2 border-dashed border-success bg-surface-1 p-3 shadow-sm text-success-text dark:border-success dark:bg-surface-1 dark:text-success-lighter actra-color-smooth transition-colors cursor-default group",
        reviewWrongChosen:
          "flex flex-col gap-2.5 rounded-2xl border-2 border-error bg-error-light p-3 shadow-sm text-error-dark dark:border-error dark:bg-error-light dark:text-error-lighter actra-color-smooth transition-colors cursor-default group",
      };

      function computeImageOptionReviewPresentation(idx, fb) {
        const correctIds = toOptionIndexSet(fb.correct_option_ids);
        const userIds = toOptionIndexSet(fb.user_option_ids);
        const isCorrect = correctIds.has(idx);
        const isChosen = userIds.has(idx);
        let cardClass = IMAGE_CARD_CLASSES.reviewNeutral;
        let reviewTagText = "";
        let reviewTagTone = "neutral";

        if (isCorrect && isChosen) {
          cardClass = IMAGE_CARD_CLASSES.reviewCorrectChosen;
          reviewTagText = wt('testui_q.review_selected_correct', 'Выбрано верно');
          reviewTagTone = "success";
        } else if (isCorrect && !isChosen) {
          cardClass = IMAGE_CARD_CLASSES.reviewCorrectMissed;
          reviewTagText = isMultiple
            ? wt('testui_q.review_correct_missed', 'Правильный (не выбран)')
            : wt('testui_q.review_correct_option', 'Правильный');
          reviewTagTone = "success";
        } else if (!isCorrect && isChosen) {
          cardClass = IMAGE_CARD_CLASSES.reviewWrongChosen;
          reviewTagText = wt('testui_q.your_choice_badge', 'Ваш выбор');
          reviewTagTone = "error";
        }
        return { cardClass, reviewTagText, reviewTagTone, isChosen };
      }

      function syncImageOptionSelectionState() {
        const liveAnswer = state.answers[currentMeta.id];
        optionCards.forEach(({ idx, input, card, captionEl, iconEl }) => {
          const isSelected = isMultiple
            ? Array.isArray(liveAnswer) && liveAnswer.includes(idx)
            : typeof liveAnswer === "number" && liveAnswer === idx;
          input.checked = isSelected;
          card.className = isSelected
            ? IMAGE_CARD_CLASSES.selected
            : IMAGE_CARD_CLASSES.neutral;
          captionEl.className = isSelected
            ? "text-sm text-text-main dark:text-text-on-dark text-center font-bold leading-relaxed"
            : "text-sm text-text-secondary dark:text-text-muted text-center font-medium leading-relaxed";
          updateChoiceControlIcon(iconEl, isMultiple, isSelected, null);
        });
      }

      raw.answers.forEach((ans, idx) => {
        const imgSrc = resolveImageUrlForWeb(ans);
        const caption = ans && ans.text ? ans.text : "";

        const wrapper = document.createElement("div");
        wrapper.className = "relative group";

        const card = document.createElement("label");
        let cardClass = IMAGE_CARD_CLASSES.neutral;
        let reviewTagText = "";
        let reviewTagTone = "neutral";
        let isChosenInReview = false;

        const isSelected = isMultiple
          ? Array.isArray(currentAnswer) && currentAnswer.includes(idx)
          : typeof currentAnswer === "number" && currentAnswer === idx;

        if (state.mode === "answering" && isSelected) {
          cardClass = IMAGE_CARD_CLASSES.selected;
        }

        if (state.mode === "review" && questionFeedback) {
          const rev = computeImageOptionReviewPresentation(idx, questionFeedback);
          cardClass = rev.cardClass;
          reviewTagText = rev.reviewTagText;
          reviewTagTone = rev.reviewTagTone;
          isChosenInReview = rev.isChosen;
        }

        card.className = cardClass + (allowOptionStagger ? " tui-option-enter" : "");
        if (allowOptionStagger) {
          card.style.animationDelay = `${idx * 0.04}s`;
        }
        card.setAttribute("data-testui-option-index", String(idx));

        const imgBox = document.createElement("div");
        imgBox.className =
          "relative w-full aspect-[4/3] overflow-hidden rounded-xl bg-surface-2/60 p-2 dark:bg-surface-2";
        if (imgSrc) {
          const finalSrc = resolveImageUrlForWeb(imgSrc);
          const img = document.createElement("img");
          img.src = finalSrc;
          img.alt = caption || wt('testui_q.answer_option_alt', 'Вариант ответа');
          img.className = "w-full h-full object-contain";
          imgBox.appendChild(img);
        }

        const captionEl = document.createElement("p");
        if (state.mode === "answering" && isSelected) {
          captionEl.className =
            "text-sm text-text-main dark:text-text-on-dark text-center font-bold leading-relaxed";
        } else {
          captionEl.className =
            "text-sm text-text-secondary dark:text-text-muted text-center font-medium leading-relaxed";
        }
        captionEl.textContent = caption || "";

        const input = document.createElement("input");
        input.type = isMultiple ? "checkbox" : "radio";
        input.name = `q_${currentMeta.id}`;
        input.className = "hidden";
        if (isSelected) input.checked = true;

        const applySelection = (checked) => {
          let updated = state.answers[currentMeta.id];
          if (isMultiple) {
            if (!Array.isArray(updated)) updated = [];
            if (checked) {
              if (!updated.includes(idx)) updated.push(idx);
            } else {
              updated = updated.filter((v) => v !== idx);
            }
            if (updated.length === 0) {
              delete state.answers[currentMeta.id];
            } else {
              state.answers[currentMeta.id] = updated;
            }
          } else {
            if (checked) {
              state.answers[currentMeta.id] = idx;
            } else {
              delete state.answers[currentMeta.id];
            }
          }

          const hasAnswer =
            (isMultiple &&
              Array.isArray(state.answers[currentMeta.id]) &&
              state.answers[currentMeta.id].length > 0) ||
            (!isMultiple && typeof state.answers[currentMeta.id] === "number");

          if (hasAnswer) {
            state.selections[currentMeta.id] = true;
          } else {
            delete state.selections[currentMeta.id];
          }

          syncImageOptionSelectionState();
          if (typeof syncSidebarQuestion === "function") {
            syncSidebarQuestion(state.currentIndex);
          } else if (typeof rerenderSidebar === "function") {
            rerenderSidebar();
          }
          if (typeof state._notifyAnswerStateChanged === "function") {
            state._notifyAnswerStateChanged();
          }
        };

        input.addEventListener("change", () => {
          if (state.mode !== "answering") return;
          applySelection(!!input.checked);
        });

        card.addEventListener("click", (ev) => {
          if (ev.defaultPrevented) return;
          if (state.mode !== "answering") return;
          if (ev.target === input) return;
          ev.preventDefault();
          const isCurrentlySelected =
            !isMultiple &&
            typeof state.answers[currentMeta.id] === "number" &&
            state.answers[currentMeta.id] === idx;
          if (isMultiple) {
            applySelection(!(Array.isArray(state.answers[currentMeta.id]) && state.answers[currentMeta.id].includes(idx)));
          } else {
            applySelection(!isCurrentlySelected);
          }
        });

        const iconEl = createChoiceControlIcon(
          isMultiple,
          state.mode === "review" ? isChosenInReview : isSelected,
          reviewTagTone !== "neutral" ? reviewTagTone : null,
          state.mode !== "answering"
        );
        const cardTopBar = document.createElement("div");
        cardTopBar.className = "flex items-center justify-between gap-2 min-h-[28px] pr-9";
        cardTopBar.setAttribute("data-testui", "image-option-header");
        const topLeftGroup = document.createElement("div");
        topLeftGroup.className = "flex items-center gap-2 min-w-0";
        topLeftGroup.appendChild(iconEl);
        if (reviewTagText) {
          const reviewTag = createCompactStatusBadge(reviewTagText, reviewTagTone);
          reviewTag.dataset.testui = "option-review-tag";
          topLeftGroup.appendChild(reviewTag);
        }
        cardTopBar.appendChild(topLeftGroup);

        card.appendChild(cardTopBar);
        card.appendChild(imgBox);
        card.appendChild(captionEl);
        card.appendChild(input);
        optionCards.push({ idx, input, card, captionEl, iconEl, topLeftGroup });

        wrapper.appendChild(card);

        if (imgSrc) {
          const finalSrc = resolveImageUrlForWeb(imgSrc);
          const zoomBtn = document.createElement("button");
          zoomBtn.type = "button";
          zoomBtn.dataset.testui = "image-option-zoom";
          const zoomAria = wt("testui_q.zoom_image_aria", "Увеличить изображение");
          zoomBtn.className =
            "absolute top-3 right-3 z-20 inline-flex h-7 w-7 items-center justify-center rounded-lg border border-transparent bg-transparent text-text-secondary hover:bg-surface-2 hover:text-text-main transition-colors";
          zoomBtn.setAttribute("aria-label", zoomAria);
          zoomBtn.title = zoomAria;
          zoomBtn.innerHTML = '<span class="material-symbols-outlined text-[18px]" aria-hidden="true">zoom_in</span>';
          zoomBtn.addEventListener("click", (ev) => {
            ev.preventDefault();
            ev.stopPropagation();
            openSharedImageLightbox(finalSrc, caption);
          });
          wrapper.appendChild(zoomBtn);
        }

        grid.appendChild(wrapper);
      });

      sectionShell.content.appendChild(grid);
      let instructionBadgeEl = null;
      if (state.mode === "answering" && isMultiple) {
        instructionBadgeEl = createInstructionBadge(true);
        body.appendChild(instructionBadgeEl);
      }

      if (cardHost && state.mode === "answering") {
        cardHost._morphToReview = () => {
          const liveFeedback = state.questionResults && state.questionResults[currentMeta.id];
          if (!liveFeedback) return false;
          if (instructionBadgeEl && instructionBadgeEl.parentNode) {
            instructionBadgeEl.remove();
          }
          optionCards.forEach(({ idx, input, card, captionEl, iconEl, topLeftGroup }) => {
            input.disabled = true;
            card.style.animationDelay = "";
            const rev = computeImageOptionReviewPresentation(idx, liveFeedback);
            card.className = rev.cardClass;
            captionEl.className =
              "text-sm text-text-secondary dark:text-text-muted text-center font-medium leading-relaxed";
            const oldTag = topLeftGroup.querySelector('[data-testui="option-review-tag"]');
            if (oldTag) oldTag.remove();
            if (rev.reviewTagText) {
              const reviewTag = createCompactStatusBadge(rev.reviewTagText, rev.reviewTagTone);
              reviewTag.dataset.testui = "option-review-tag";
              reviewTag.classList.add("actra-pop");
              topLeftGroup.appendChild(reviewTag);
            }
            updateChoiceControlIcon(
              iconEl,
              isMultiple,
              rev.isChosen,
              rev.reviewTagTone !== "neutral" ? rev.reviewTagTone : null,
              true
            );
          });
          appendSectionHeaderToShell(
            sectionShell.wrapper,
            getChoiceReviewMeta(liveFeedback, isMultiple),
            true
          );
          appendExplanationIfPresent(body, currentMeta, raw, true);
          return true;
        };
      }
    }

    function renderQuestionNavigation(body) {
      const hasS1ActionBar = Boolean(
        typeof document !== "undefined" && document.getElementById("s1-action-bar")
      );
      if (!state.questions || state.questions.length <= 1) {
        if (!hasS1ActionBar) {
          return;
        }
        const singleDivider = document.createElement("div");
        singleDivider.className = "mt-5 h-px w-full bg-border-subtle dark:bg-border-strong";
        singleDivider.setAttribute("aria-hidden", "true");
        body.appendChild(singleDivider);
        const singleFooter = document.createElement("div");
        singleFooter.className =
          "mt-3.5 flex w-full flex-wrap items-center justify-end gap-3";
        const actionSlot = document.createElement("div");
        actionSlot.className = "s1-action-slot";
        actionSlot.setAttribute("data-s1-action-slot", "inline");
        singleFooter.appendChild(actionSlot);
        body.appendChild(singleFooter);
        return;
      }

      const total = state.questions.length;
      const currentIndex = state.currentIndex || 0;

      // R2: Inner vertical edge rails flush to left/right borders of the question card
      const prevBtn = document.createElement("button");
      prevBtn.type = "button";
      prevBtn.className = "tui-side-rail tui-side-rail--prev";
      prevBtn.dataset.testuiNav = "prev";
      const prevAria = wt("testui_q.prev_question_aria", "Предыдущий вопрос");
      prevBtn.setAttribute("aria-label", prevAria);
      prevBtn.title = prevAria;
      prevBtn.disabled = currentIndex <= 0;

      const nextBtn = document.createElement("button");
      nextBtn.type = "button";
      nextBtn.className = "tui-side-rail tui-side-rail--next";
      nextBtn.dataset.testuiNav = "next";
      const nextAria = wt("testui_q.next_question_aria", "Следующий вопрос");
      nextBtn.setAttribute("aria-label", nextAria);
      nextBtn.title = nextAria;
      nextBtn.disabled = currentIndex >= total - 1;

      const prevIcon = document.createElement("span");
      prevIcon.className = "material-symbols-outlined";
      prevIcon.setAttribute("aria-hidden", "true");
      prevIcon.textContent = "chevron_left";
      prevBtn.appendChild(prevIcon);

      const nextIcon = document.createElement("span");
      nextIcon.className = "material-symbols-outlined";
      nextIcon.setAttribute("aria-hidden", "true");
      nextIcon.textContent = "chevron_right";
      nextBtn.appendChild(nextIcon);

      prevBtn.addEventListener("click", () => {
        if (state.currentIndex > 0) {
          state._navDirection = -1;
          state._lastTransitionReason = "navigate";
          state.currentIndex -= 1;
          state.visitedIndices = state.visitedIndices || {};
          state.visitedIndices[state.currentIndex] = true;

          if (typeof rerenderSidebar === "function") {
            rerenderSidebar();
          }
          if (typeof rerenderQuestion === "function") {
            rerenderQuestion();
          } else {
            renderQuestionView();
          }
        }
      });

      nextBtn.addEventListener("click", () => {
        const liveTotal = Array.isArray(state.questions) ? state.questions.length : 0;
        if (state.currentIndex < liveTotal - 1) {
          state._navDirection = 1;
          state._lastTransitionReason = "navigate";
          state.currentIndex += 1;
          state.visitedIndices = state.visitedIndices || {};
          state.visitedIndices[state.currentIndex] = true;

          if (typeof rerenderSidebar === "function") {
            rerenderSidebar();
          }
          if (typeof rerenderQuestion === "function") {
            rerenderQuestion();
          } else {
            renderQuestionView();
          }
        }
      });

      body.appendChild(prevBtn);
      body.appendChild(nextBtn);
    }

    return { renderQuestionView };
  }

  global.TestUIQuestion = { createQuestionRenderer };
})(typeof window !== "undefined" ? window : globalThis);
