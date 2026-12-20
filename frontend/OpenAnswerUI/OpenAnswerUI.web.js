(function (global) {
  const OpenAnswerUI = {};

  function wt(key, fallback) {
    if (!window.i18n || typeof window.i18n.t !== "function") return fallback;
    const v = window.i18n.t(key);
    return v !== key ? v : fallback;
  }

  const state = {
    taskDto: null,
    container: null,
    root: null,
    textarea: null,
    counter: null,
    maxLength: null,
    isLocked: false,
    isMultiQuestion: false,
    displayMode: "simultaneous",
    questions: [],
    currentStepIndex: 0,
    textareas: {},
    answerShell: null,
    answerShells: {},
    counters: {},
    feedbackContainers: {},
    stepCards: {},
    stepAnswers: {},
    stepResults: {},
    stepLocked: {},
    stepOverrides: {},
    activeStepActionBtn: null,
    renderSequentialStepFn: null,
    retryContextSteps: [],
    originalTotalSteps: null,
    isFlashcardMode: false,
    flashcardRevealed: false,
    flashcardRating: null,
    flashcardRatings: {},
    flashcardRevealBtn: null,
    flashcardForgotBtn: null,
    flashcardKnowBtn: null,
  };

  function _resetState() {
    state.taskDto = null;
    state.container = null;
    state.root = null;
    state.textarea = null;
    state.answerShell = null;
    state.answerShells = {};
    state.counter = null;
    state.maxLength = null;
    state.isLocked = false;
    state.isMultiQuestion = false;
    state.displayMode = "simultaneous";
    state.questions = [];
    state.currentStepIndex = 0;
    state.textareas = {};
    state.counters = {};
    state.feedbackContainers = {};
    state.card = null;
    state.singleFeedbackContainer = null;
    state.stepCards = {};
    state.stepAnswers = {};
    state.stepResults = {};
    state.stepLocked = {};
    state.stepOverrides = {};
    state.activeStepActionBtn = null;
    state.renderSequentialStepFn = null;
    state.retryContextSteps = [];
    state.originalTotalSteps = null;
    state.isFlashcardMode = false;
    state.flashcardRevealed = false;
    state.flashcardRating = null;
    state.flashcardRatings = {};
    state.flashcardRevealBtn = null;
    state.flashcardForgotBtn = null;
    state.flashcardKnowBtn = null;
  }

  function _resolveSessionId() {
    if (state.taskDto && state.taskDto.session_id) {
      return String(state.taskDto.session_id);
    }
    if (typeof window !== "undefined") {
      if (window.SessionState && window.SessionState.sessionId) {
        return String(window.SessionState.sessionId);
      }
      try {
        const match = String((window.location && window.location.pathname) || "").match(/\/session\/([^/]+)/);
        if (match && match[1]) {
          return decodeURIComponent(match[1]);
        }
      } catch (e) {
        // ignore
      }
    }
    return null;
  }

  function _safeText(v) {
    return v == null ? "" : String(v);
  }

  function _createAnswerShell(marginTopClass) {
    const mt = marginTopClass ? `${marginTopClass} ` : "";
    return _createEl(
      "div",
      `oa-answer-shell ${mt}w-full rounded-xl border border-border-strong bg-surface-1 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20 overflow-hidden`,
      ""
    );
  }

  function _createShellFooterBar(initialLength, maxLen) {
    if (Number.isFinite(maxLen) && maxLen > 0) {
      const footerRow = _createEl(
        "div",
        "oa-shell-hint-bar flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle bg-surface-2/40 px-4 py-2 text-xs text-text-secondary",
        ""
      );
      const hintText = _createEl(
        "span",
        "inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary",
        wt("openanswerui.ctrl_enter_hint", "Ctrl+Enter для проверки")
      );
      footerRow.appendChild(hintText);

      const counter = _createEl(
        "div",
        "shrink-0 rounded-full border border-border-subtle bg-surface-1 px-2.5 py-0.5 text-xs font-semibold text-text-secondary",
        `${initialLength}/${maxLen}`
      );
      footerRow.appendChild(counter);
      return { footerRow, counter, hintCaption: null };
    }

    const hintCaption = _createEl(
      "p",
      "oa-shell-hint-bar text-xs text-text-secondary",
      wt("openanswerui.ctrl_enter_hint", "Ctrl+Enter для проверки")
    );
    return { footerRow: null, counter: null, hintCaption };
  }

  function _isNonExactToleranceMatch(item) {
    if (!item || typeof item !== "object") return false;
    const matchType = _safeText(item.type).trim().toLowerCase();
    const normKinds = Array.isArray(item.normalized_kinds) ? item.normalized_kinds : [];
    return matchType !== "exact" || normKinds.length > 0;
  }

  function _buildHighlightedAnswerNodes(targetEl, rawAnswer, foundKeywords, toleranceMatches) {
    if (!targetEl) return;
    targetEl.innerHTML = "";
    const text = _safeText(rawAnswer);
    if (!text.trim()) {
      const emptyNote = _createEl(
        "span",
        "italic text-text-secondary/80",
        wt("openanswerui.empty_answer_placeholder", "(Ответ не введён)")
      );
      targetEl.appendChild(emptyNote);
      return;
    }

    const lower = text.toLowerCase();
    const ranges = [];
    const wordCharRe = /[a-zа-яёіїєґ0-9-]/i;

    const addPatternMatches = (patternRaw, kind, correction) => {
      const pat = _safeText(patternRaw).trim();
      if (!pat) return;
      const patLower = pat.toLowerCase();
      let fromIndex = 0;
      while (fromIndex < lower.length) {
        const idx = lower.indexOf(patLower, fromIndex);
        if (idx === -1) break;
        let end = idx + patLower.length;
        // Extend to full word if the keyword is a morphological stem inside a word
        while (end < text.length && wordCharRe.test(text[end])) {
          end += 1;
        }
        const overlaps = ranges.some((r) => !(end <= r.start || idx >= r.end));
        if (!overlaps) {
          ranges.push({ start: idx, end, kind, correction });
        }
        fromIndex = end;
      }
    };

    const tolItems = Array.isArray(toleranceMatches) ? toleranceMatches : [];
    const tolSorted = tolItems
      .filter(_isNonExactToleranceMatch)
      .map((item) => ({
        pattern: _safeText(item.user_answer || item.user_word || item.word || "").trim(),
        correction: _safeText(item.correct_answer || item.correct_word || item.keyword || "").trim(),
      }))
      .filter((item) => item && item.pattern)
      .sort((a, b) => b.pattern.length - a.pattern.length);

    tolSorted.forEach((t) => addPatternMatches(t.pattern, "typo", t.correction));

    const foundSorted = (Array.isArray(foundKeywords) ? foundKeywords : [])
      .map((kw) => _safeText(kw).trim())
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);

    foundSorted.forEach((kw) => addPatternMatches(kw, "found", ""));

    ranges.sort((a, b) => a.start - b.start);

    let cursor = 0;
    ranges.forEach((r) => {
      if (r.start > cursor) {
        targetEl.appendChild(document.createTextNode(text.slice(cursor, r.start)));
      }
      const slice = text.slice(r.start, r.end);
      const mark = document.createElement("mark");
      if (r.kind === "typo") {
        mark.className =
          "oa-inline-mark-typo inline-flex items-baseline gap-1 rounded px-1 py-0.5 bg-amber-500/15 text-amber-900 dark:text-amber-300 border-b border-dashed border-amber-500 font-semibold";
        if (r.correction) {
          mark.title = r.correction;
        }
        mark.appendChild(document.createTextNode(slice));
        if (r.correction && r.correction.toLowerCase() !== slice.toLowerCase()) {
          const corrSpan = _createEl("span", "text-xs opacity-85 font-semibold", `→ ${r.correction}`);
          mark.appendChild(corrSpan);
        }
      } else {
        mark.className =
          "oa-inline-mark-found rounded px-1 py-0.5 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 font-semibold";
        mark.appendChild(document.createTextNode(slice));
      }
      targetEl.appendChild(mark);
      cursor = r.end;
    });

    if (cursor < text.length) {
      targetEl.appendChild(document.createTextNode(text.slice(cursor)));
    }
  }

  function _resetShellVisualState(shell, textarea) {
    if (shell) {
      shell.classList.remove("border-emerald-500", "border-rose-500");
      shell.classList.add(
        "border-border-strong",
        "focus-within:border-primary",
        "focus-within:ring-2",
        "focus-within:ring-primary/20"
      );
      const inlineView = shell.querySelector(".oa-inline-evaluated-text");
      if (inlineView) inlineView.remove();
      const hintBar = (shell.parentElement || shell).querySelector(".oa-shell-hint-bar");
      if (hintBar) hintBar.classList.remove("hidden");
    }
    if (textarea) {
      textarea.classList.remove("hidden");
    }
  }

  function _getTaskData(taskDto) {
    if (!taskDto || typeof taskDto !== "object") return {};
    const td = taskDto.task_data && typeof taskDto.task_data === "object" ? taskDto.task_data : {};
    const content = td.content && typeof td.content === "object" ? td.content : {};
    return { td, content };
  }

  function _getQuestion(taskDto) {
    const { td, content } = _getTaskData(taskDto);
    return (
      _safeText(content.question) ||
      _safeText(content.prompt) ||
      _safeText(td.question) ||
      _safeText(td.prompt) ||
      _safeText(td.description) ||
      ""
    );
  }

  function _getTitle(taskDto) {
    const { td, content } = _getTaskData(taskDto);
    return (
      _safeText(td.meta && td.meta.title) ||
      _safeText(td.meta && td.meta.name) ||
      _safeText(td.title) ||
      _safeText(td.name) ||
      _safeText(content.task_name) ||
      ""
    );
  }

  function _getSettings(taskDto) {
    const { td, content } = _getTaskData(taskDto);
    const settings =
      (content.settings && typeof content.settings === "object" && content.settings) ||
      (td.settings && typeof td.settings === "object" && td.settings) ||
      {};
    return settings;
  }

  function _getImagePath(taskDto) {
    const { td, content } = _getTaskData(taskDto);
    const directUrl =
      td.image_asset_url ||
      content.image_asset_url ||
      td.image_url ||
      content.image_url ||
      "";
    if (directUrl) return directUrl;

    const directAssetId =
      td.image_asset_id ||
      content.image_asset_id ||
      td.asset_id ||
      content.asset_id ||
      "";
    if (directAssetId) {
      return { asset_id: directAssetId };
    }

    if (td.image_path || content.image_path) {
      return td.image_path || content.image_path || "";
    }

    if (content && typeof content.image === "object" && content.image) {
      return content.image;
    }
    if (td && typeof td.image === "object" && td.image) {
      return td.image;
    }

    if (Array.isArray(content.images) && content.images.length > 0) {
      const img0 = content.images[0];
      if (typeof img0 === "string") return img0;
      if (img0 && typeof img0 === "object") return img0;
    }

    return td.image || content.image || "";
  }

  function _resolveImageUrl(imgSrc) {
    if (!imgSrc && imgSrc !== 0) return "";

    if (imgSrc && typeof imgSrc === "object") {
      const nested = imgSrc.image && typeof imgSrc.image === "object" ? imgSrc.image : null;
      const directUrl =
        imgSrc.asset_url ||
        imgSrc.image_asset_url ||
        imgSrc.image_url ||
        imgSrc.url ||
        imgSrc.src ||
        (nested &&
          (nested.asset_url ||
            nested.image_asset_url ||
            nested.url ||
            nested.image_url ||
            nested.src)) ||
        "";
      if (directUrl) return _resolveImageUrl(directUrl);

      const assetId =
        imgSrc.asset_id ||
        imgSrc.image_asset_id ||
        (nested && (nested.asset_id || nested.image_asset_id)) ||
        "";
      if (assetId) {
        return `/api/assets/${encodeURIComponent(String(assetId))}/content`;
      }
      const legacyPath =
        imgSrc.image_path ||
        imgSrc.path ||
        (nested && (nested.path || nested.image_path)) ||
        "";
      if (legacyPath) return _resolveImageUrl(legacyPath);
      return "";
    }

    const raw = String(imgSrc != null ? imgSrc : "").trim();
    if (!raw) return "";
    if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
    if (raw.startsWith("/")) return raw;
    return `/api/local-image?path=${encodeURIComponent(raw)}`;
  }

  function _createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = String(text);
    return el;
  }

  function _getTextareaValue(qid) {
    if (qid != null && state.textareas && state.textareas[qid]) {
      return String(state.textareas[qid].value || "");
    }
    const v = state.textarea ? state.textarea.value : "";
    return String(v || "");
  }

  function _isNonEmptyAnswer(qid) {
    return _getTextareaValue(qid).trim().length > 0;
  }

  function _setHostCheckBtnState(btn, isEmpty) {
    if (!btn) return;
    const labelEl = btn.querySelector(".truncate") || btn;
    if (isEmpty) {
      btn.setAttribute("data-openanswer-empty", "true");
      labelEl.textContent = wt("openanswerui.dont_know_show_btn", "Не знаю · Показать ответ");
    } else {
      btn.removeAttribute("data-openanswer-empty");
      labelEl.textContent = wt("s1.check_btn", "Проверить");
    }
  }

  function _syncCheckButtonState() {
    try {
      const btn = document.getElementById("check-answer-btn");
      if (btn) {
        if (state.isMultiQuestion && state.questions.length > 0) {
          if (state.displayMode === "sequential") {
            const isOnLastStep = state.currentStepIndex >= state.questions.length - 1;
            const currentQ = state.questions[state.currentStepIndex];
            const currentHasText = currentQ
              ? (state.stepAnswers[String(currentQ.id)] || _getTextareaValue(currentQ.id)).trim().length > 0
              : false;
            btn.disabled = state.isLocked || !isOnLastStep;
            if (isOnLastStep && !state.isLocked) {
              _setHostCheckBtnState(btn, !currentHasText);
            } else {
              _setHostCheckBtnState(btn, false);
            }
          } else {
            const anyFilled = state.questions.some((q) => _isNonEmptyAnswer(q.id));
            btn.disabled = state.isLocked;
            _setHostCheckBtnState(btn, !state.isLocked && !anyFilled);
          }
        } else {
          const hasText = _isNonEmptyAnswer();
          btn.disabled = state.isLocked;
          _setHostCheckBtnState(btn, !state.isLocked && !hasText);
        }
      }

      if (state.isMultiQuestion && state.questions.length > 0) {
        state.questions.forEach((q) => {
          const counter = state.counters && state.counters[q.id];
          const maxLen = Number(q.max_length || state.maxLength || 0);
          if (counter) {
            if (!maxLen) {
              counter.textContent = "";
            } else {
              counter.textContent = `${_getTextareaValue(q.id).length}/${maxLen}`;
            }
          }
        });
      } else if (state.counter) {
        if (!state.maxLength) {
          state.counter.textContent = "";
        } else {
          state.counter.textContent = `${_getTextareaValue().length}/${state.maxLength}`;
        }
      }
    } catch (e) {
      // ignore
    }
  }

  function _setInputLocked(isLocked, qid) {
    if (qid != null && state.textareas && state.textareas[qid]) {
      const ta = state.textareas[qid];
      ta.readOnly = !!isLocked;
      ta.disabled = !!isLocked;
      ta.classList.toggle("opacity-80", !!isLocked);
      ta.classList.toggle("cursor-not-allowed", !!isLocked);
      ta.classList.toggle("bg-bg-secondary", !!isLocked);
      return;
    }

    state.isLocked = !!isLocked;
    if (state.textarea) {
      state.textarea.readOnly = state.isLocked;
      state.textarea.disabled = state.isLocked;
      state.textarea.classList.toggle("opacity-80", state.isLocked);
      state.textarea.classList.toggle("cursor-not-allowed", state.isLocked);
      state.textarea.classList.toggle("bg-bg-secondary", state.isLocked);
    }
    if (state.textareas) {
      Object.values(state.textareas).forEach((ta) => {
        if (!ta) return;
        ta.readOnly = state.isLocked;
        ta.disabled = state.isLocked;
        ta.classList.toggle("opacity-80", state.isLocked);
        ta.classList.toggle("cursor-not-allowed", state.isLocked);
        ta.classList.toggle("bg-bg-secondary", state.isLocked);
      });
    }
  }

  function _openImageLightboxLegacy(imgSrc, caption) {
    if (!imgSrc) return;

    const overlay = document.createElement("div");
    overlay.className =
      "fixed inset-0 z-[60] bg-scrim-strong flex items-center justify-center px-4";

    const container = document.createElement("div");
    container.className =
      "relative max-h-[90vh] w-full max-w-5xl overflow-hidden rounded-xl bg-surface-1 shadow-2xl";

    const topBar = document.createElement("div");
    topBar.className =
      "flex items-center justify-between gap-3 border-b border-border-subtle bg-surface-1 px-3 py-2 backdrop-blur";

    const title = document.createElement("div");
    title.className = "text-xs font-semibold text-text-secondary truncate";
    title.textContent = _safeText(caption) || "";

    const btnRow = document.createElement("div");
    btnRow.className = "flex items-center gap-2";

    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className =
      "inline-flex items-center justify-center rounded-lg border border-border-subtle bg-surface-1 px-2 py-1 text-xs font-semibold text-text-secondary shadow-sm hover:bg-bg-hover";
    resetBtn.textContent = wt("openanswerui.reset_btn", "Сброс");

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className =
      "inline-flex items-center justify-center rounded-lg border border-border-subtle bg-surface-1 px-2 py-1 text-xs font-semibold text-text-secondary shadow-sm hover:bg-bg-hover";
    closeBtn.textContent = wt("openanswerui.close_btn", "Закрыть");

    btnRow.appendChild(resetBtn);
    btnRow.appendChild(closeBtn);
    topBar.appendChild(title);
    topBar.appendChild(btnRow);

    const viewport = document.createElement("div");
    viewport.className = "relative h-[80vh] w-full overflow-hidden bg-bg-ink";

    const img = document.createElement("img");
    img.src = imgSrc;
    img.alt = _safeText(caption) || "image";
    img.draggable = false;
    img.className = "absolute left-0 top-0 select-none";
    img.style.maxWidth = "none";
    img.style.maxHeight = "none";
    img.style.transformOrigin = "0 0";
    img.style.cursor = "grab";

    let scale = 1;
    let translateX = 0;
    let translateY = 0;
    let isDragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let startTranslateX = 0;
    let startTranslateY = 0;

    function applyTransform() {
      img.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scale})`;
    }

    img.addEventListener("wheel", (ev) => {
      ev.preventDefault();

      const rect = img.getBoundingClientRect();
      const offsetX = ev.clientX - rect.left;
      const offsetY = ev.clientY - rect.top;

      const zoomFactor = ev.deltaY < 0 ? 1.1 : 0.9;
      const newScale = Math.min(8, Math.max(0.25, scale * zoomFactor));
      if (newScale === scale) return;

      const oldScale = scale;

      translateX += offsetX * (1 / newScale - 1 / oldScale);
      translateY += offsetY * (1 / newScale - 1 / oldScale);

      scale = newScale;
      applyTransform();
    }, { passive: false });

    function onDragStart(ev) {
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

    img.addEventListener("mousedown", (ev) => {
      ev.preventDefault();
      onDragStart(ev);
    });

    window.addEventListener("mousemove", onDragMove);
    window.addEventListener("mouseup", onDragEnd);

    resetBtn.addEventListener("click", () => {
      scale = 1;
      translateX = 0;
      translateY = 0;
      applyTransform();
    });

    const handleClose = () => {
      try {
        window.removeEventListener("mousemove", onDragMove);
        window.removeEventListener("mouseup", onDragEnd);
      } catch (e) {
        // ignore
      }
      overlay.remove();
    };

    closeBtn.addEventListener("click", (ev) => {
      ev.preventDefault();
      handleClose();
    });

    overlay.addEventListener("click", handleClose);
    container.addEventListener("click", (ev) => ev.stopPropagation());

    viewport.appendChild(img);
    container.appendChild(topBar);
    container.appendChild(viewport);
    overlay.appendChild(container);
    document.body.appendChild(overlay);

    applyTransform();
  }

  function _openImageLightboxSmart(imgSrc, caption) {
    if (!imgSrc) return;

    const overlay = document.createElement("div");
    overlay.className =
      "fixed inset-0 z-[60] bg-scrim-strong flex items-center justify-center px-4";
    overlay.tabIndex = -1;

    const container = document.createElement("div");
    container.className =
      "relative flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-surface-1 shadow-2xl";

    const topBar = document.createElement("div");
    topBar.className =
      "flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle bg-surface-1 px-3 py-2 backdrop-blur";

    const title = document.createElement("div");
    title.className =
      "min-w-0 flex-1 truncate text-xs font-semibold text-text-secondary";
    title.textContent = _safeText(caption) || "";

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
      wt("openanswerui.fit_btn", "Подогнать"),
      "",
      "Fit to screen"
    );

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className =
      "inline-flex items-center justify-center rounded-lg border border-border-subtle bg-surface-1 px-3 py-1.5 text-xs font-semibold text-text-secondary shadow-sm transition-colors hover:bg-bg-hover";
    closeBtn.textContent = wt("openanswerui.close_btn", "Закрыть");
    closeBtn.setAttribute("aria-label", "Close image viewer");
    closeBtn.title = "Close image viewer";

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
    img.alt = _safeText(caption) || "image";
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

    function syncImageMetrics() {
      naturalWidth = img.naturalWidth || 0;
      naturalHeight = img.naturalHeight || 0;
      if (!naturalWidth || !naturalHeight) return;
      fitToViewport();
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

  OpenAnswerUI.render = function render(container, taskDto) {
    _resetState();
    state.taskDto = taskDto;
    state.container = container;

    if (!container) return;
    container.innerHTML = "";

    const root = _createEl("div", "mx-auto flex w-full max-w-4xl flex-col gap-4 py-2 sm:py-4", "");

    if (!document.getElementById("openanswerui-style")) {
      const style = document.createElement("style");
      style.id = "openanswerui-style";
      style.textContent = `
        @keyframes oaSlideUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
        .oa-card-entry { animation: oaSlideUp 220ms ease-out forwards; }
        @media (prefers-reduced-motion: reduce) {
          .oa-card-entry { animation: none !important; transition: none !important; }
        }
        .oa-case-prompt {
          border-color: var(--color-border-subtle);
          background-color: var(--color-surface-1);
        }
        .oa-answer-input::placeholder { color: var(--color-text-secondary); opacity: 1; }
        .oa-answer-input { line-height: 1.6; }
        .oa-step-pill {
          transition: background-color 180ms ease, color 180ms ease, border-color 180ms ease;
        }
        .oa-step-pill.active {
          background-color: var(--color-primary);
          color: #fff;
        }
        .oa-step-pill.passed {
          background-color: var(--color-success, #10b981);
          color: #fff;
        }
        .oa-step-pill.failed {
          background-color: var(--color-danger, #ef4444);
          color: #fff;
        }
        .oa-step-pill.pending {
          background-color: var(--color-surface-2);
          color: var(--color-text-secondary);
          border: 1px solid var(--color-border-subtle);
        }
        .oa-info-toggle-btn {
          user-select: none;
          cursor: pointer;
        }
        .oa-info-content {
          border-left: 3px solid var(--color-primary);
        }
        .oa-reference-callout {
          background-color: color-mix(in srgb, var(--color-success-light, #dcfce7) 48%, var(--color-surface-1, #ffffff) 52%);
        }
        .dark .oa-reference-callout {
          background-color: color-mix(in srgb, var(--color-success, #10b981) 14%, var(--color-surface-1, #1e293b) 86%);
        }
        .oa-kw-chip-missing {
          background-color: color-mix(in srgb, var(--color-danger, #ef4444) 11%, var(--color-surface-1, #ffffff) 89%);
        }
        .dark .oa-kw-chip-missing {
          background-color: color-mix(in srgb, var(--color-danger, #ef4444) 18%, var(--color-surface-1, #1e293b) 82%);
        }
        .oa-kw-chip-found {
          background-color: color-mix(in srgb, var(--color-success, #10b981) 12%, var(--color-surface-1, #ffffff) 88%);
        }
        .dark .oa-kw-chip-found {
          background-color: color-mix(in srgb, var(--color-success, #10b981) 18%, var(--color-surface-1, #1e293b) 82%);
        }
        .oa-compare-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
          width: 100%;
          min-width: 0;
        }
        @media (max-width: 720px) {
          .oa-compare-grid {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .oa-compare-pane {
          display: flex;
          flex-direction: column;
          gap: 8px;
          padding: 13px 16px;
          border-radius: 12px;
          border: 1px solid var(--color-border-subtle, #e2e8f0);
          background-color: var(--color-surface-2, #f8fafc);
          min-width: 0;
          box-sizing: border-box;
        }
        .dark .oa-compare-pane {
          border-color: var(--color-border-strong, #334155);
          background-color: var(--color-surface-2, #1e293b);
        }
        .oa-compare-pane--ref {
          background-color: color-mix(in srgb, var(--color-success-light, #dcfce7) 48%, var(--color-surface-1, #ffffff) 52%);
          border-color: color-mix(in srgb, var(--color-success, #10b981) 30%, var(--color-border-subtle, #e2e8f0) 70%);
        }
        .dark .oa-compare-pane--ref {
          background-color: color-mix(in srgb, var(--color-success, #10b981) 14%, var(--color-surface-1, #1e293b) 86%);
          border-color: color-mix(in srgb, var(--color-success, #10b981) 34%, var(--color-border-strong, #334155) 66%);
        }
        .oa-compare-head {
          font-size: 0.72rem;
          font-weight: 800;
          letter-spacing: 0.05em;
          text-transform: uppercase;
          color: var(--color-text-secondary, #64748b);
        }
        .oa-compare-pane--ref .oa-compare-head {
          color: var(--color-success-text, #065f46);
        }
        .dark .oa-compare-pane--ref .oa-compare-head {
          color: var(--color-success-light, #6ee7b7);
        }
        .oa-ref-missing-emph {
          font-weight: 700;
          color: inherit;
          background-color: color-mix(in srgb, var(--color-success, #10b981) 20%, transparent);
          border-radius: 4px;
          padding: 0 3px;
          text-decoration: underline;
          text-decoration-color: var(--color-success, #059669);
          text-underline-offset: 3px;
        }
        .oa-ref-fallback-keys {
          margin-top: auto;
          padding-top: 8px;
          border-top: 1px dashed color-mix(in srgb, var(--color-success, #10b981) 28%, transparent);
          font-size: 0.78rem;
          color: var(--color-text-secondary, #475569);
        }
        .oa-judgement-bar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 10px 14px;
          padding-top: 12px;
          border-top: 1px solid var(--color-border-subtle, #e2e8f0);
        }
        .dark .oa-judgement-bar {
          border-top-color: var(--color-border-strong, #334155);
        }
        .oa-kbd {
          font-size: 0.72rem;
          font-weight: 700;
          padding: 1px 5px;
          border-radius: 5px;
          background: rgba(15, 23, 42, 0.12);
        }
        .dark .oa-kbd {
          background: rgba(255, 255, 255, 0.16);
        }
        .oa-judgement-accept-btn {
          background-color: var(--color-success, #15803d);
          border: 1px solid var(--color-success, #15803d);
          color: #ffffff;
        }
        .oa-judgement-accept-btn .oa-kbd {
          background: rgba(255, 255, 255, 0.22);
          color: #ffffff;
        }
        .oa-judgement-reject-btn {
          background-color: var(--color-surface-1, #ffffff);
          border: 1px solid var(--color-border-strong, #cbd5e1);
          color: var(--color-text-main, #0f172a);
        }
        .dark .oa-judgement-reject-btn {
          background-color: var(--color-surface-2, #1e293b);
          border-color: var(--color-border-strong, #475569);
          color: var(--color-text-on-dark, #f1f5f9);
        }
        .oa-fc-card {
          border-radius: 14px;
          border: 1px solid var(--color-border-strong, #cbd5e1);
          background-color: var(--color-surface-1, #ffffff);
          overflow: hidden;
          display: flex;
          flex-direction: column;
        }
        .dark .oa-fc-card {
          background-color: var(--color-surface-2, #1e293b);
          border-color: var(--color-border-strong, #334155);
        }
        .oa-fc-front {
          padding: 18px 20px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .oa-fc-back.hidden,
        .oa-fc-reveal-wrap.hidden {
          display: none !important;
        }
        .oa-split-layout {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 16px;
          align-items: start;
          width: 100%;
        }
        .oa-split-media {
          width: 100%;
          min-width: 0;
        }
        .oa-split-media .oa-thumb-card {
          max-width: none !important;
          height: clamp(220px, 32vh, 320px) !important;
        }
        .oa-split-content {
          display: flex;
          flex-direction: column;
          gap: 12px;
          min-width: 0;
          width: 100%;
        }
        @media (min-width: 1024px) {
          .oa-split-layout {
            grid-template-columns: minmax(320px, 44%) minmax(0, 1fr);
            gap: 20px;
          }
          .oa-split-media {
            position: sticky;
            top: 16px;
          }
          .oa-split-media .oa-thumb-card {
            height: clamp(360px, 62vh, 560px) !important;
          }
        }
        .oa-fc-case-card {
          border-radius: 14px;
          border: 1px solid var(--color-border-subtle, #e2e8f0);
          background-color: var(--color-surface-1, #ffffff);
          padding: 14px 16px;
        }
        .dark .oa-fc-case-card {
          background-color: var(--color-surface-2, #1e293b);
          border-color: var(--color-border-strong, #334155);
        }
        .oa-fc-case-body {
          font-size: 15px;
          line-height: 1.6;
          font-weight: 400;
          color: var(--color-text-main, #0f172a);
          white-space: pre-wrap;
        }
        .dark .oa-fc-case-body {
          color: var(--color-text-on-dark, #f1f5f9);
        }
        .oa-fc-progress-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          border-radius: 12px;
          border: 1px solid var(--color-border-subtle, #e2e8f0);
          background-color: var(--color-surface-2, #f1f5f9);
          padding: 8px 14px;
          font-size: 12px;
          font-weight: 600;
          color: var(--color-text-secondary, #475569);
        }
        .dark .oa-fc-progress-bar {
          background-color: var(--color-surface-2, #1e293b);
          border-color: var(--color-border-strong, #334155);
          color: var(--color-text-muted, #94a3b8);
        }
        .oa-fc-prior-step {
          border-radius: 12px;
          border: 1px solid color-mix(in srgb, var(--color-success, #10b981) 30%, var(--color-border-subtle, #e2e8f0));
          background-color: color-mix(in srgb, var(--color-success-light, #dcfce7) 40%, var(--color-surface-1, #ffffff));
          padding: 12px 16px;
          font-size: 14px;
          color: var(--color-text-main, #0f172a);
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .dark .oa-fc-prior-step {
          background-color: color-mix(in srgb, var(--color-success, #10b981) 14%, var(--color-surface-2, #1e293b));
          border-color: color-mix(in srgb, var(--color-success, #10b981) 35%, var(--color-border-strong, #334155));
          color: var(--color-text-on-dark, #f1f5f9);
        }
        .oa-fc-prior-ans {
          font-size: 14px;
          line-height: 1.5;
          color: #065f46;
          white-space: pre-wrap;
        }
        .dark .oa-fc-prior-ans {
          color: #6ee7b7;
        }
        .oa-fc-past-step {
          border-radius: 12px;
          border: 1px solid var(--color-border-subtle, #e2e8f0);
          background-color: var(--color-surface-1, #ffffff);
          padding: 12px 16px;
          font-size: 14px;
          color: var(--color-text-main, #0f172a);
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .dark .oa-fc-past-step {
          background-color: var(--color-surface-2, #1e293b);
          border-color: var(--color-border-strong, #334155);
          color: var(--color-text-on-dark, #f1f5f9);
        }
        .oa-fc-badge-know {
          flex-shrink: 0;
          border-radius: 999px;
          padding: 2px 10px;
          font-size: 12px;
          font-weight: 600;
          background-color: color-mix(in srgb, var(--color-success, #10b981) 16%, var(--color-surface-1, #ffffff));
          color: #065f46;
        }
        .dark .oa-fc-badge-know {
          background-color: color-mix(in srgb, var(--color-success, #10b981) 24%, var(--color-surface-2, #1e293b));
          color: #6ee7b7;
        }
        .oa-fc-badge-forgot {
          flex-shrink: 0;
          border-radius: 999px;
          padding: 2px 10px;
          font-size: 12px;
          font-weight: 600;
          background-color: color-mix(in srgb, var(--color-error, #dc2626) 14%, var(--color-surface-1, #ffffff));
          color: #991b1b;
        }
        .dark .oa-fc-badge-forgot {
          background-color: color-mix(in srgb, var(--color-error, #dc2626) 24%, var(--color-surface-2, #1e293b));
          color: #fda4af;
        }
        .oa-fc-ref-heading {
          font-size: 12px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: #065f46;
        }
        .dark .oa-fc-ref-heading {
          color: #6ee7b7;
        }
        .oa-fc-exp-box {
          border-radius: 8px;
          border: 1px solid var(--color-border-subtle, #e2e8f0);
          background-color: var(--color-surface-1, #ffffff);
          padding: 8px 12px;
          font-size: 12px;
          line-height: 1.5;
          color: var(--color-text-secondary, #475569);
          white-space: pre-wrap;
        }
        .dark .oa-fc-exp-box {
          background-color: var(--color-surface-2, #1e293b);
          border-color: var(--color-border-strong, #334155);
          color: var(--color-text-muted, #94a3b8);
        }
        .oa-fc-back {
          padding: 16px 20px 18px;
          border-top: 1px solid color-mix(in srgb, var(--color-success, #10b981) 30%, var(--color-border-subtle, #e2e8f0) 70%);
          background-color: color-mix(in srgb, var(--color-success-light, #dcfce7) 48%, var(--color-surface-1, #ffffff) 52%);
          display: flex;
          flex-direction: column;
          gap: 12px;
          animation: oaFcReveal 0.2s ease-out;
        }
        .dark .oa-fc-back {
          background-color: color-mix(in srgb, var(--color-success, #10b981) 14%, var(--color-surface-1, #1e293b) 86%);
          border-top-color: color-mix(in srgb, var(--color-success, #10b981) 32%, var(--color-border-strong, #334155) 68%);
        }
        .oa-fc-reveal-btn {
          width: 100%;
          padding: 10px 16px;
          border-radius: 10px;
          border: 1px solid var(--color-primary, #271b80);
          background-color: var(--color-primary, #271b80);
          color: var(--color-primary-fg, #ffffff);
          font-size: 0.9rem;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          cursor: pointer;
          transition: opacity 0.15s ease;
        }
        .oa-fc-reveal-btn:hover { opacity: 0.94; }
        .oa-fc-reveal-btn .oa-kbd {
          background: rgba(255, 255, 255, 0.22);
          color: #ffffff;
        }
        .oa-fc-forgot-btn {
          flex: 1 1 160px;
          padding: 10px 14px;
          border-radius: 10px;
          border: 1px solid color-mix(in srgb, var(--color-danger, #ef4444) 35%, var(--color-border-strong, #cbd5e1) 65%);
          background-color: color-mix(in srgb, var(--color-danger, #ef4444) 10%, var(--color-surface-1, #ffffff) 90%);
          color: var(--color-danger, #b91c1c);
          font-size: 0.88rem;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          cursor: pointer;
        }
        .dark .oa-fc-forgot-btn {
          background-color: color-mix(in srgb, var(--color-danger, #ef4444) 16%, var(--color-surface-1, #1e293b) 84%);
          color: #fca5a5;
        }
        .oa-fc-know-btn {
          flex: 1 1 160px;
          padding: 10px 14px;
          border-radius: 10px;
          border: 1px solid var(--color-success, #15803d);
          background-color: var(--color-success, #15803d);
          color: #ffffff;
          font-size: 0.88rem;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          cursor: pointer;
        }
        .oa-fc-know-btn .oa-kbd {
          background: rgba(255, 255, 255, 0.22);
          color: #ffffff;
        }
        @keyframes oaFcReveal {
          from { opacity: 0; transform: translateY(5px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @media (prefers-reduced-motion: reduce) {
          .oa-fc-back.hidden,
        .oa-fc-reveal-wrap.hidden {
          display: none !important;
        }
        .oa-split-layout {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 16px;
          align-items: start;
          width: 100%;
        }
        .oa-split-media {
          width: 100%;
          min-width: 0;
        }
        .oa-split-media .oa-thumb-card {
          max-width: none !important;
          height: clamp(220px, 32vh, 320px) !important;
        }
        .oa-split-content {
          display: flex;
          flex-direction: column;
          gap: 12px;
          min-width: 0;
          width: 100%;
        }
        @media (min-width: 1024px) {
          .oa-split-layout {
            grid-template-columns: minmax(320px, 44%) minmax(0, 1fr);
            gap: 20px;
          }
          .oa-split-media {
            position: sticky;
            top: 16px;
          }
          .oa-split-media .oa-thumb-card {
            height: clamp(360px, 62vh, 560px) !important;
          }
        }
        .oa-fc-case-card {
          border-radius: 14px;
          border: 1px solid var(--color-border-subtle, #e2e8f0);
          background-color: var(--color-surface-1, #ffffff);
          padding: 14px 16px;
        }
        .dark .oa-fc-case-card {
          background-color: var(--color-surface-2, #1e293b);
          border-color: var(--color-border-strong, #334155);
        }
        .oa-fc-case-body {
          font-size: 15px;
          line-height: 1.6;
          font-weight: 400;
          color: var(--color-text-main, #0f172a);
          white-space: pre-wrap;
        }
        .dark .oa-fc-case-body {
          color: var(--color-text-on-dark, #f1f5f9);
        }
        .oa-fc-progress-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          border-radius: 12px;
          border: 1px solid var(--color-border-subtle, #e2e8f0);
          background-color: var(--color-surface-2, #f1f5f9);
          padding: 8px 14px;
          font-size: 12px;
          font-weight: 600;
          color: var(--color-text-secondary, #475569);
        }
        .dark .oa-fc-progress-bar {
          background-color: var(--color-surface-2, #1e293b);
          border-color: var(--color-border-strong, #334155);
          color: var(--color-text-muted, #94a3b8);
        }
        .oa-fc-prior-step {
          border-radius: 12px;
          border: 1px solid color-mix(in srgb, var(--color-success, #10b981) 30%, var(--color-border-subtle, #e2e8f0));
          background-color: color-mix(in srgb, var(--color-success-light, #dcfce7) 40%, var(--color-surface-1, #ffffff));
          padding: 12px 16px;
          font-size: 14px;
          color: var(--color-text-main, #0f172a);
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .dark .oa-fc-prior-step {
          background-color: color-mix(in srgb, var(--color-success, #10b981) 14%, var(--color-surface-2, #1e293b));
          border-color: color-mix(in srgb, var(--color-success, #10b981) 35%, var(--color-border-strong, #334155));
          color: var(--color-text-on-dark, #f1f5f9);
        }
        .oa-fc-prior-ans {
          font-size: 14px;
          line-height: 1.5;
          color: #065f46;
          white-space: pre-wrap;
        }
        .dark .oa-fc-prior-ans {
          color: #6ee7b7;
        }
        .oa-fc-past-step {
          border-radius: 12px;
          border: 1px solid var(--color-border-subtle, #e2e8f0);
          background-color: var(--color-surface-1, #ffffff);
          padding: 12px 16px;
          font-size: 14px;
          color: var(--color-text-main, #0f172a);
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .dark .oa-fc-past-step {
          background-color: var(--color-surface-2, #1e293b);
          border-color: var(--color-border-strong, #334155);
          color: var(--color-text-on-dark, #f1f5f9);
        }
        .oa-fc-badge-know {
          flex-shrink: 0;
          border-radius: 999px;
          padding: 2px 10px;
          font-size: 12px;
          font-weight: 600;
          background-color: color-mix(in srgb, var(--color-success, #10b981) 16%, var(--color-surface-1, #ffffff));
          color: #065f46;
        }
        .dark .oa-fc-badge-know {
          background-color: color-mix(in srgb, var(--color-success, #10b981) 24%, var(--color-surface-2, #1e293b));
          color: #6ee7b7;
        }
        .oa-fc-badge-forgot {
          flex-shrink: 0;
          border-radius: 999px;
          padding: 2px 10px;
          font-size: 12px;
          font-weight: 600;
          background-color: color-mix(in srgb, var(--color-error, #dc2626) 14%, var(--color-surface-1, #ffffff));
          color: #991b1b;
        }
        .dark .oa-fc-badge-forgot {
          background-color: color-mix(in srgb, var(--color-error, #dc2626) 24%, var(--color-surface-2, #1e293b));
          color: #fda4af;
        }
        .oa-fc-ref-heading {
          font-size: 12px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.05em;
          color: #065f46;
        }
        .dark .oa-fc-ref-heading {
          color: #6ee7b7;
        }
        .oa-fc-exp-box {
          border-radius: 8px;
          border: 1px solid var(--color-border-subtle, #e2e8f0);
          background-color: var(--color-surface-1, #ffffff);
          padding: 8px 12px;
          font-size: 12px;
          line-height: 1.5;
          color: var(--color-text-secondary, #475569);
          white-space: pre-wrap;
        }
        .dark .oa-fc-exp-box {
          background-color: var(--color-surface-2, #1e293b);
          border-color: var(--color-border-strong, #334155);
          color: var(--color-text-muted, #94a3b8);
        }
        .oa-fc-back { animation: none; }
        }
      `;
      document.head.appendChild(style);
    }

    const title = _getTitle(taskDto);
    const { td, content } = _getTaskData(taskDto);
    const question = _getQuestion(taskDto);
    const isRuntimeSession = !!document.getElementById("check-answer-btn");

    if (title && !isRuntimeSession) {
      const titleEl = _createEl(
        "div",
        "text-sm font-semibold tracking-tight text-text-main dark:text-text-on-dark",
        title
      );
      root.appendChild(titleEl);
    }

    const rawQuestions = Array.isArray(content.questions) && content.questions.length > 0
      ? content.questions
      : [];
    const retryContextSteps = Array.isArray(content.retry_context_steps) ? content.retry_context_steps : [];
    state.retryContextSteps = retryContextSteps;
    state.originalTotalSteps = Number(content.original_total_steps || 0) || null;
    state.stepResults = {};
    state.stepLocked = {};
    state.stepAnswers = {};
    state.singleFeedbackContainer = null;
    const normalizedDisplayMode = String(content.display_mode || "").trim().toLowerCase();
    const hasPartialRetryMeta = rawQuestions.some(
      (q) => q && typeof q === "object" && q._partial_retry_original_index != null
    );
    const hasMultipleQuestions =
      rawQuestions.length > 1 ||
      (rawQuestions.length === 1 &&
        (!!content.case_text ||
          retryContextSteps.length > 0 ||
          normalizedDisplayMode === "sequential" ||
          hasPartialRetryMeta));

    const imgRaw = _getImagePath(taskDto);
    const imgUrl = _resolveImageUrl(imgRaw);
    const isFlashcardMode = String(content.interaction_mode || "").trim().toLowerCase() === "flashcard";
    state.isFlashcardMode = isFlashcardMode;

    function createThumbnailPreview(url, caption) {
      const wrapper = _createEl(
        "div",
        "oa-thumb-card group relative mx-auto w-full max-w-4xl overflow-hidden rounded-xl border border-border-strong bg-surface-2 shadow-inner cursor-zoom-in",
        ""
      );
      wrapper.style.height = "clamp(220px, 34vh, 360px)";

      const img = document.createElement("img");
      img.src = url;
      img.alt = caption || title || "Task image";
      img.className = "h-full w-full object-contain p-2 transition-transform duration-300 group-hover:scale-[1.02]";
      img.draggable = false;

      const zoomBtn = document.createElement("button");
      zoomBtn.type = "button";
      zoomBtn.className =
        "absolute bottom-3 right-3 inline-flex h-10 w-10 items-center justify-center rounded-lg border border-border-subtle bg-surface-1/95 p-2 text-text-main shadow-sm transition-transform hover:scale-[1.03]";
      zoomBtn.setAttribute("aria-label", "Open image viewer");
      zoomBtn.title = "Open image viewer";
      const zoomIcon = _createEl("span", "material-symbols-outlined text-[22px]", "zoom_in");
      zoomBtn.appendChild(zoomIcon);

      const open = (ev) => {
        if (ev) {
          ev.preventDefault();
          ev.stopPropagation();
        }
        _openImageLightboxSmart(url, caption || question || title || "Image");
      };

      img.addEventListener("click", open);
      wrapper.addEventListener("click", open);
      zoomBtn.addEventListener("click", open);

      wrapper.appendChild(img);
      wrapper.appendChild(zoomBtn);
      return wrapper;
    }

    if (isFlashcardMode) {
      const checkBtnEl = typeof document !== "undefined" ? document.getElementById("check-answer-btn") : null;
      if (checkBtnEl) {
        checkBtnEl.classList.add("hidden");
        checkBtnEl.disabled = true;
      }

      const fcQuestions = hasMultipleQuestions
        ? rawQuestions.map((q, idx) => ({
            id: String((q && q.id) || `q_${idx + 1}`),
            question: _safeText((q && q.question) || (q && q.prompt) || ""),
            reference_answer: _safeText((q && q.reference_answer) || ""),
            explanation: _safeText((q && q.explanation) || ""),
            hint: _safeText((q && q.hint) || ""),
            original_step_number: q && q.original_step_number != null ? Number(q.original_step_number) : null,
          }))
        : [
            {
              id: "single",
              question: _safeText(question || title || ""),
              reference_answer: _safeText(
                content.reference_answer ||
                (taskDto && taskDto.reference_answer) ||
                ""
              ),
              explanation: _safeText(
                content.explanation ||
                (taskDto && taskDto.explanation) ||
                (td && td.explanation) ||
                ""
              ),
              hint: _safeText(content.hint || ""),
              original_step_number: 1,
            },
          ];

      state.isMultiQuestion = hasMultipleQuestions;
      state.questions = fcQuestions;
      state.currentStepIndex = 0;
      state.flashcardRatings = {};
      state.flashcardRating = null;
      state.flashcardRevealed = false;

      if (imgUrl) {
        root.className = "mx-auto flex w-full max-w-6xl flex-col gap-3 py-1 sm:py-2";
      }

      const fcOuter = _createEl("div", imgUrl ? "oa-split-layout" : "w-full space-y-3", "");
      fcOuter.setAttribute("data-openanswerui", "flashcard-mode");

      // Separated static image on the left (sticky on desktop, stacked on <1024px; never flips on reveal)
      let fcContentHost = fcOuter;
      if (imgUrl) {
        const staticMediaWrap = _createEl("div", "oa-split-media", "");
        staticMediaWrap.setAttribute("data-openanswerui", "flashcard-static-image");
        staticMediaWrap.appendChild(createThumbnailPreview(imgUrl, question || title || "Image"));
        fcOuter.appendChild(staticMediaWrap);

        const rightCol = _createEl("div", "oa-split-content", "");
        fcOuter.appendChild(rightCol);
        fcContentHost = rightCol;
      }

      // Persistent clinical / task context block (visible on all steps with readable body typography)
      if (content.case_text && String(content.case_text).trim()) {
        const fcCaseCard = _createEl("div", "oa-case-prompt oa-fc-case-card oa-card-entry", "");
        fcCaseCard.setAttribute("data-openanswerui", "case-context");
        const fcCaseLabel = _createEl(
          "div",
          "mb-1.5 text-xs font-semibold uppercase tracking-wide text-text-secondary",
          wt("openanswerui.case_text_label", "Описание случая")
        );
        const fcCaseBody = _createEl("div", "oa-fc-case-body", _safeText(content.case_text));
        fcCaseCard.appendChild(fcCaseLabel);
        fcCaseCard.appendChild(fcCaseBody);
        fcContentHost.appendChild(fcCaseCard);
      }

      const fcMount = _createEl("div", "w-full space-y-2.5", "");
      fcMount.setAttribute("data-openanswerui", "flashcard-mount");
      fcContentHost.appendChild(fcMount);

      function triggerFlashcardSubmit() {
        state.isLocked = true;
        if (
          typeof window !== "undefined" &&
          window.SessionControls &&
          typeof window.SessionControls.handleSubmitAnswer === "function"
        ) {
          void window.SessionControls.handleSubmitAnswer({ autoAdvance: true });
        } else if (typeof window !== "undefined" && typeof window.handleSubmitAnswer === "function") {
          void window.handleSubmitAnswer({ autoAdvance: true });
        }
      }

      function renderFlashcardStep() {
        fcMount.innerHTML = "";
        state.flashcardRevealed = false;
        state.flashcardRevealBtn = null;
        state.flashcardForgotBtn = null;
        state.flashcardKnowBtn = null;

        const totalActive = fcQuestions.length;
        const currentIdx = Math.min(state.currentStepIndex, totalActive - 1);
        const currentQ = fcQuestions[currentIdx];
        const allPriorContext = Array.isArray(state.retryContextSteps) ? state.retryContextSteps : [];
        const currentDisplayNum = Number(currentQ.original_step_number || (allPriorContext.length + currentIdx + 1));
        const visiblePrior = allPriorContext.filter((ctx) => {
          const stepNum = Number(ctx && ctx.step_number);
          return !Number.isFinite(stepNum) || stepNum < currentDisplayNum;
        });

        if (hasMultipleQuestions) {
          const totalDisplay = Number(state.originalTotalSteps || (allPriorContext.length + totalActive));
          const progressBar = _createEl("div", "oa-fc-progress-bar", "");
          progressBar.appendChild(
            _createEl(
              "span",
              "",
              wt("openanswerui.step_progress", "Вопрос {current} из {total}")
                .replace("{current}", String(currentDisplayNum))
                .replace("{total}", String(totalDisplay))
            )
          );
          progressBar.appendChild(
            _createEl("span", "", wt("openanswerui.flashcard_l1_badge", "Карточка · L1"))
          );
          fcMount.appendChild(progressBar);

          // Prior mastered retry context + completed steps in this attempt (keep both question and reference visible)
          const formatPriorQuestionLine = (stepNum, rawQ) => {
            const cleanQ = _safeText(rawQ).replace(/^\s*\d+\s*[\.\)]\s*/, "").trim();
            return `${wt("openanswerui.step_label", "Шаг")} ${stepNum}${cleanQ ? `: ${cleanQ}` : ""}`;
          };
          visiblePrior.forEach((ctx) => {
            const ctxRow = _createEl("div", "oa-fc-prior-step", "");
            ctxRow.setAttribute("data-openanswerui", "flashcard-prior-step");
            const ctxQ = _createEl(
              "div",
              "font-semibold leading-snug",
              formatPriorQuestionLine(ctx.step_number, ctx.question)
            );
            ctxRow.appendChild(ctxQ);
            if (ctx.reference_answer) {
              ctxRow.appendChild(_createEl("div", "oa-fc-prior-ans", _safeText(ctx.reference_answer)));
            }
            fcMount.appendChild(ctxRow);
          });

          for (let i = 0; i < currentIdx; i += 1) {
            const pastQ = fcQuestions[i];
            const pastRating = state.flashcardRatings[pastQ.id];
            const pastIsKnow = pastRating === "know";
            const pastRow = _createEl("div", "oa-fc-past-step", "");
            pastRow.setAttribute("data-openanswerui", "flashcard-past-step");
            const pastLabel = pastIsKnow
              ? wt("openanswerui.fc_know", "Помню")
              : wt("openanswerui.fc_forgot", "Не помню");
            const pastHead = _createEl("div", "flex items-start justify-between gap-2", "");
            const pastQEl = _createEl(
              "div",
              "font-semibold leading-snug",
              formatPriorQuestionLine(pastQ.original_step_number || i + 1, pastQ.question)
            );
            const pastBadge = _createEl(
              "span",
              pastIsKnow ? "oa-fc-badge-know" : "oa-fc-badge-forgot",
              pastLabel
            );
            pastHead.appendChild(pastQEl);
            pastHead.appendChild(pastBadge);
            pastRow.appendChild(pastHead);
            if (pastQ.reference_answer) {
              const pastAns = _createEl(
                "div",
                "text-sm leading-relaxed text-text-secondary whitespace-pre-wrap",
                _safeText(pastQ.reference_answer)
              );
              pastRow.appendChild(pastAns);
            }
            fcMount.appendChild(pastRow);
          }
        }

        const fcCard = _createEl("div", "oa-fc-card", "");
        fcCard.setAttribute("data-openanswerui", "flashcard-card");

        const front = _createEl("div", "oa-fc-front", "");
        front.appendChild(
          _createEl("div", "text-base font-semibold leading-snug text-text-main whitespace-pre-wrap", currentQ.question)
        );
        if (currentQ.hint) {
          const hintEl = _createEl("div", "text-xs text-text-secondary italic", currentQ.hint);
          front.appendChild(hintEl);
        }

        const revealWrap = _createEl("div", "oa-fc-reveal-wrap pt-1", "");
        const revealBtn = _createEl("button", "oa-fc-reveal-btn", "");
        revealBtn.type = "button";
        revealBtn.setAttribute("data-openanswerui", "flashcard-reveal");
        revealBtn.appendChild(_createEl("span", "", wt("openanswerui.fc_show_answer", "Показать ответ")));
        revealBtn.appendChild(_createEl("span", "oa-kbd", "Space"));
        revealWrap.appendChild(revealBtn);
        front.appendChild(revealWrap);

        const back = _createEl("div", "oa-fc-back hidden", "");
        back.setAttribute("data-openanswerui", "flashcard-back");
        back.appendChild(
          _createEl(
            "div",
            "oa-fc-ref-heading",
            wt("openanswerui.reference_revealed", "Эталонный ответ:").replace(/:\s*$/, "")
          )
        );
        back.appendChild(
          _createEl("div", "text-sm leading-relaxed text-text-main whitespace-pre-wrap", currentQ.reference_answer)
        );
        if (currentQ.explanation) {
          const expDiv = _createEl("div", "oa-fc-exp-box", "");
          expDiv.appendChild(_createEl("strong", "font-semibold text-text-main", `${wt("openanswerui.explanation_title", "Пояснение")}: `));
          expDiv.appendChild(document.createTextNode(currentQ.explanation));
          back.appendChild(expDiv);
        }

        const rateRow = _createEl("div", "flex flex-wrap items-center gap-2.5 pt-1", "");
        const forgotBtn = _createEl("button", "oa-fc-forgot-btn", "");
        forgotBtn.type = "button";
        forgotBtn.setAttribute("data-openanswerui", "flashcard-forgot");
        forgotBtn.appendChild(_createEl("span", "", wt("openanswerui.fc_forgot", "Не помню")));
        forgotBtn.appendChild(_createEl("span", "oa-kbd", "1"));

        const knowBtn = _createEl("button", "oa-fc-know-btn", "");
        knowBtn.type = "button";
        knowBtn.setAttribute("data-openanswerui", "flashcard-know");
        knowBtn.appendChild(_createEl("span", "", wt("openanswerui.fc_know", "Помню")));
        knowBtn.appendChild(_createEl("span", "oa-kbd", "2"));

        rateRow.appendChild(forgotBtn);
        rateRow.appendChild(knowBtn);
        back.appendChild(rateRow);

        revealBtn.addEventListener("click", () => {
          if (state.isLocked || state.flashcardRevealed) return;
          state.flashcardRevealed = true;
          revealWrap.classList.add("hidden");
          back.classList.remove("hidden");
        });

        const handleRate = (rating) => {
          if (state.isLocked || !state.flashcardRevealed) return;
          forgotBtn.disabled = true;
          knowBtn.disabled = true;
          state.flashcardRating = rating;
          state.flashcardRatings[currentQ.id] = rating;
          if (currentIdx < totalActive - 1) {
            state.currentStepIndex = currentIdx + 1;
            renderFlashcardStep();
          } else {
            triggerFlashcardSubmit();
          }
        };

        forgotBtn.addEventListener("click", () => handleRate("forgot"));
        knowBtn.addEventListener("click", () => handleRate("know"));

        state.flashcardRevealBtn = revealBtn;
        state.flashcardForgotBtn = forgotBtn;
        state.flashcardKnowBtn = knowBtn;

        fcCard.appendChild(front);
        fcCard.appendChild(back);
        fcMount.appendChild(fcCard);
      }

      renderFlashcardStep();
      root.appendChild(fcOuter);
      container.appendChild(root);
      state.root = root;
      return;
    }

    function _createAdditionalInfoWidget(infoText) {
      if (!infoText || !String(infoText).trim()) return null;

      const wrap = _createEl("div", "oa-info-wrap mt-2 mb-1", "");
      const toggleBtn = _createEl(
        "button",
        "oa-info-toggle-btn inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-surface-1 px-2.5 py-1 text-xs font-medium text-text-secondary shadow-sm transition-colors hover:bg-bg-hover hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        ""
      );
      toggleBtn.type = "button";
      toggleBtn.setAttribute("aria-expanded", "false");

      const icon = _createEl("span", "material-symbols-outlined text-[16px] text-primary", "info");
      const btnLabel = _createEl("span", "", wt("openanswerui.show_info_btn", "Дополнительная информация"));
      const chevron = _createEl("span", "material-symbols-outlined text-[15px] transition-transform duration-200", "expand_more");

      toggleBtn.appendChild(icon);
      toggleBtn.appendChild(btnLabel);
      toggleBtn.appendChild(chevron);

      const contentBox = _createEl(
        "div",
        "oa-info-content hidden mt-2 rounded-xl border border-border-subtle bg-surface-1 p-3 text-xs leading-5 text-text-main shadow-sm oa-card-entry",
        ""
      );
      const headerRow = _createEl("div", "flex items-center gap-1.5 font-semibold text-text-secondary mb-1", "");
      const titleIcon = _createEl("span", "material-symbols-outlined text-[16px] text-primary", "info");
      const titleText = _createEl("span", "", wt("openanswerui.info_title", "Справочные данные / примечание"));
      headerRow.appendChild(titleIcon);
      headerRow.appendChild(titleText);

      const bodyText = _createEl("div", "text-text-main/90 whitespace-pre-line", String(infoText).trim());
      contentBox.appendChild(headerRow);
      contentBox.appendChild(bodyText);

      toggleBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const isHidden = contentBox.classList.contains("hidden");
        if (isHidden) {
          contentBox.classList.remove("hidden");
          toggleBtn.setAttribute("aria-expanded", "true");
          btnLabel.textContent = wt("openanswerui.hide_info_btn", "Скрыть дополнительную информацию");
          chevron.style.transform = "rotate(180deg)";
        } else {
          contentBox.classList.add("hidden");
          toggleBtn.setAttribute("aria-expanded", "false");
          btnLabel.textContent = wt("openanswerui.show_info_btn", "Дополнительная информация");
          chevron.style.transform = "rotate(0deg)";
        }
      });

      wrap.appendChild(toggleBtn);
      wrap.appendChild(contentBox);
      return wrap;
    }

    // =========================================================================
    // LEGACY / SINGLE QUESTION BRANCH
    // =========================================================================
    if (!hasMultipleQuestions) {
      const card = _createEl(
        "div",
        "w-full rounded-2xl border border-border-subtle bg-surface-1 p-5 sm:p-6 shadow-sm flex flex-col gap-4 oa-card-entry",
        ""
      );

      if (question) {
        const q = _createEl(
          "h3",
          "oa-task-prompt text-base sm:text-lg leading-snug font-semibold text-text-main dark:text-text-on-dark",
          question
        );
        q.setAttribute("data-openanswerui", "task-prompt");
        card.appendChild(q);
      }

      const singleInfoText = content.hint || td.hint || (rawQuestions.length === 1 && rawQuestions[0].hint) || "";
      const infoWidget = _createAdditionalInfoWidget(singleInfoText);
      if (infoWidget) {
        card.appendChild(infoWidget);
      }

      const answerShell = _createAnswerShell("");
      const textarea = document.createElement("textarea");
      textarea.className =
        "oa-answer-input w-full resize-y border-0 bg-transparent px-4 py-3 text-sm leading-6 text-text-main placeholder:text-text-secondary dark:placeholder:text-text-secondary focus:outline-none focus:ring-0";
      textarea.style.minHeight = "152px";
      textarea.placeholder = wt("openanswerui.enter_answer_placeholder", "Введите ответ...");

      const settings = _getSettings(taskDto);
      const maxLen = Number(content.max_length || content.maxLength || settings.max_length || settings.maxLength || 0);
      if (Number.isFinite(maxLen) && maxLen > 0) {
        textarea.maxLength = maxLen;
        state.maxLength = maxLen;
      } else {
        state.maxLength = null;
      }

      textarea.addEventListener("input", () => {
        _syncCheckButtonState();
      });

      answerShell.appendChild(textarea);

      const { footerRow, counter, hintCaption } = _createShellFooterBar(0, state.maxLength);
      if (footerRow) answerShell.appendChild(footerRow);

      card.appendChild(answerShell);
      const singleFeedbackContainer = _createEl("div", "oa-single-feedback-container hidden", "");
      card.appendChild(singleFeedbackContainer);
      const hasS1ActionBar = Boolean(typeof document !== "undefined" && document.getElementById("s1-action-bar"));
      if (hasS1ActionBar) {
        const oaDivider = _createEl("div", "h-px w-full bg-border-subtle/50", "");
        oaDivider.setAttribute("aria-hidden", "true");
        card.appendChild(oaDivider);
        const oaFooterRow = _createEl("div", "flex flex-wrap items-center justify-between gap-3", "");
        if (hintCaption) {
          oaFooterRow.appendChild(hintCaption);
        }
        const actionSlot = _createEl("div", "s1-action-slot ml-auto", "");
        actionSlot.setAttribute("data-s1-action-slot", "inline");
        oaFooterRow.appendChild(actionSlot);
        card.appendChild(oaFooterRow);
      } else if (hintCaption) {
        card.appendChild(hintCaption);
      }
      if (imgUrl) {
        root.className = "mx-auto flex w-full max-w-6xl flex-col gap-3 py-1 sm:py-2";
        const splitWrap = _createEl("div", "oa-split-layout", "");
        splitWrap.setAttribute("data-openanswerui", "split-layout");
        const mediaCol = _createEl("div", "oa-split-media", "");
        mediaCol.appendChild(createThumbnailPreview(imgUrl, question || title || "Task image"));
        const contentCol = _createEl("div", "oa-split-content", "");
        contentCol.appendChild(card);
        splitWrap.appendChild(mediaCol);
        splitWrap.appendChild(contentCol);
        root.appendChild(splitWrap);
      } else {
        root.appendChild(card);
      }
      container.appendChild(root);

      state.root = root;
      state.card = card;
      state.answerShell = answerShell;
      state.singleFeedbackContainer = singleFeedbackContainer;
      state.textarea = textarea;
      state.counter = counter;
      state.isLocked = false;
      if (rawQuestions.length === 1) {
        state.textareas[rawQuestions[0].id] = textarea;
        state.questions = rawQuestions;
      }
      _setInputLocked(false);

      try {
        textarea.focus();
      } catch (e) {
        // ignore
      }

      _syncCheckButtonState();
      return;
    }

    // =========================================================================
    // MULTI-QUESTION BRANCH (simultaneous or sequential)
    // =========================================================================
    state.isMultiQuestion = true;
    state.questions = rawQuestions;
    state.displayMode = String(content.display_mode || "simultaneous").toLowerCase();
    const isSimultaneousMulti = state.displayMode !== "sequential";
    const multiWidthCls = imgUrl ? "max-w-6xl" : "max-w-4xl";
    root.className = isSimultaneousMulti
      ? `mx-auto flex w-full ${multiWidthCls} flex-col gap-2 py-0.5 sm:py-1`
      : `mx-auto flex w-full ${multiWidthCls} flex-col gap-3 py-1 sm:py-2`;

    let multiContentHost = root;
    if (imgUrl) {
      const multiSplit = _createEl("div", "oa-split-layout", "");
      multiSplit.setAttribute("data-openanswerui", "split-layout");
      const mediaCol = _createEl("div", "oa-split-media", "");
      mediaCol.appendChild(createThumbnailPreview(imgUrl, content.case_text || title || "Case image"));
      const contentCol = _createEl("div", "oa-split-content", "");
      multiSplit.appendChild(mediaCol);
      multiSplit.appendChild(contentCol);
      root.appendChild(multiSplit);
      multiContentHost = contentCol;
    }

    // 1. Case Text Context Block (if present)
    if (content.case_text) {
      const caseCard = _createEl(
        "div",
        "oa-case-prompt oa-fc-case-card oa-card-entry",
        ""
      );
      caseCard.setAttribute("data-openanswerui", "case-context");

      const caseBody = _createEl("div", "min-w-0 flex-1", "");
      const caseLabel = _createEl(
        "div",
        "mb-1.5 text-xs font-semibold uppercase tracking-wide text-text-secondary",
        wt("openanswerui.case_text_label", "Описание случая")
      );
      const caseP = _createEl(
        "div",
        "oa-fc-case-body",
        content.case_text
      );
      caseBody.appendChild(caseLabel);
      caseBody.appendChild(caseP);
      caseCard.appendChild(caseBody);
      multiContentHost.appendChild(caseCard);
    }

    // 3. Questions display depending on mode
    if (state.displayMode === "sequential") {
      // -----------------------------------------------------------------------
      // SEQUENTIAL MODE (step-by-step reasoning)
      // -----------------------------------------------------------------------
      const seqMount = _createEl("div", "flex flex-col gap-3 w-full", "");
      multiContentHost.appendChild(seqMount);

      function renderSequentialStep() {
        if (typeof window !== "undefined" && window.TaskRenderer && typeof window.TaskRenderer.reclaimActionBar === "function") {
          window.TaskRenderer.reclaimActionBar();
        }
        seqMount.innerHTML = "";
        const allPriorContext = Array.isArray(state.retryContextSteps) ? state.retryContextSteps : [];
        const totalActive = state.questions.length;
        const currentIdx = Math.min(state.currentStepIndex, totalActive - 1);
        const currentQ = state.questions[currentIdx];
        const currentQid = String(currentQ.id);
        const isStepChecked = !!state.stepLocked[currentQid];
        const currentStepRes = state.stepResults[currentQid] || null;
        const displayTotal = allPriorContext.length + totalActive;
        const currentDisplayNum = Number(currentQ.original_step_number || (allPriorContext.length + currentIdx + 1));
        const priorContext = allPriorContext.filter((ctx) => {
          const stepNum = Number(ctx && ctx.step_number);
          return !Number.isFinite(stepNum) || stepNum < currentDisplayNum;
        });
        const completedStepsCount = allPriorContext.length + currentIdx + (isStepChecked ? 1 : 0);

        // Step Indicator Header
        const indicatorCard = _createEl(
          "div",
          "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface-1 px-4 py-2 text-xs font-semibold text-text-secondary shadow-sm",
          ""
        );
        const pillsWrap = _createEl("div", "flex items-center gap-1.5", "");
        priorContext.forEach(() => {
          pillsWrap.appendChild(
            _createEl(
              "span",
              "oa-step-pill inline-flex size-6 items-center justify-center rounded-full text-xs font-semibold passed",
              "✓"
            )
          );
        });
        for (let i = 0; i < totalActive; i++) {
          const stepQ = state.questions[i];
          const stepQid = String(stepQ.id);
          const stepRes = state.stepResults[stepQid];
          const stepLabelNum = Number(stepQ.original_step_number || (priorContext.length + i + 1));
          let pillState = "pending";
          let pillText = String(stepLabelNum);
          if (i < currentIdx || state.stepLocked[stepQid]) {
            if (stepRes && stepRes.success === false) {
              pillState = "failed";
              pillText = "✗";
            } else {
              pillState = "passed";
              pillText = "✓";
            }
          } else if (i === currentIdx) {
            pillState = "active";
          }
          const pill = _createEl(
            "span",
            `oa-step-pill inline-flex size-6 items-center justify-center rounded-full text-xs font-semibold ${pillState}`,
            pillText
          );
          pillsWrap.appendChild(pill);
        }

        const stepText = _createEl(
          "div",
          "text-xs font-semibold text-text-secondary",
          wt("openanswerui.steps_progress", "Выполнено шагов: {done} из {total}")
            .replace("{done}", Math.min(completedStepsCount, displayTotal))
            .replace("{total}", displayTotal)
        );
        stepText.setAttribute("data-openanswerui", "steps-progress");
        indicatorCard.appendChild(pillsWrap);
        indicatorCard.appendChild(stepText);
        seqMount.appendChild(indicatorCard);

        // Previously mastered steps shown as read-only context on sequential partial retry
        priorContext.forEach((ctxStep, idx) => {
          const ctxStepNum = Number(ctxStep.step_number || (idx + 1));
          const ctxCard = _createEl(
            "div",
            "w-full rounded-2xl border border-border-subtle bg-surface-1/85 p-3.5 shadow-xs text-xs oa-card-entry space-y-1.5",
            ""
          );
          ctxCard.setAttribute("data-openanswerui", "retry-context-step");
          const ctxHeader = _createEl("div", "flex items-center justify-between gap-2", "");
          ctxHeader.appendChild(
            _createEl(
              "span",
              "inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-xs font-semibold text-text-secondary",
              wt("openanswerui.question_num", "Вопрос {n}").replace("{n}", ctxStepNum)
            )
          );
          ctxHeader.appendChild(
            _createEl(
              "span",
              "inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400",
              `✓ ${wt("openanswerui.step_prior_mastered", "Пройдено ранее")}`
            )
          );
          ctxCard.appendChild(ctxHeader);
          if (ctxStep.question) {
            ctxCard.appendChild(_createEl("div", "text-sm font-semibold text-text-main", _safeText(ctxStep.question)));
          }
          if (ctxStep.reference_answer) {
            const ctxRef = _createEl("div", "oa-reference-callout rounded-lg px-3 py-2 text-xs leading-5 text-text-main", "");
            ctxRef.appendChild(
              _createEl(
                "span",
                "font-semibold text-emerald-800 dark:text-emerald-300 mr-1",
                wt("openanswerui.reference_revealed", "Эталонный ответ:")
              )
            );
            ctxRef.appendChild(document.createTextNode(_safeText(ctxStep.reference_answer)));
            ctxCard.appendChild(ctxRef);
          }
          seqMount.appendChild(ctxCard);
        });

        // Previous Completed Steps in this attempt (read-only context with evaluated status & revealed reference)
        for (let i = 0; i < currentIdx; i++) {
          const pastQ = state.questions[i];
          const pastQid = String(pastQ.id);
          const pastAnswer = state.stepAnswers[pastQid] || _getTextareaValue(pastQid);
          const pastRes = state.stepResults[pastQid] || null;
          const pastDetails = (pastRes && pastRes.details) || {};
          const pastStepNum = Number(pastQ.original_step_number || (priorContext.length + i + 1));

          const pastCard = _createEl(
            "div",
            "w-full rounded-2xl border border-border-subtle bg-surface-1/85 p-3.5 shadow-xs text-xs oa-card-entry space-y-1.5",
            ""
          );
          const pastHeader = _createEl("div", "flex items-center justify-between gap-2", "");
          const pastBadge = _createEl(
            "span",
            "inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-xs font-semibold text-text-secondary",
            wt("openanswerui.question_num", "Вопрос {n}").replace("{n}", pastStepNum)
          );
          const pastPassed = pastRes ? !!pastRes.success : true;
          const lockedBadge = _createEl(
            "span",
            `inline-flex items-center gap-1 text-xs font-semibold ${
              pastPassed
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-rose-700 dark:text-rose-400"
            }`,
            pastRes
              ? (pastPassed
                ? `✓ ${wt("openanswerui.step_passed", "Ответ принят")}`
                : `✗ ${wt("openanswerui.step_failed", "Есть ошибка")}`)
              : `✓ ${wt("openanswerui.step_locked_notice", "Ответ зафиксирован")}`
          );
          pastHeader.appendChild(pastBadge);
          pastHeader.appendChild(lockedBadge);
          pastCard.appendChild(pastHeader);

          const pastPrompt = _createEl("div", "text-sm font-semibold text-text-main", _safeText(pastQ.question));
          pastCard.appendChild(pastPrompt);

          const pastAnsBox = _createEl(
            "div",
            "rounded-lg bg-surface-2/70 px-3 py-1.5 text-sm text-text-main leading-5",
            ""
          );
          pastAnsBox.appendChild(
            _createEl("strong", "font-semibold mr-1", wt("openanswerui.your_answer", "Ваш ответ:"))
          );
          const pastAnsSpan = _createEl("span", "", "");
          if (pastRes && Array.isArray(pastDetails.found_keywords)) {
            const tolMatches = Array.isArray(pastDetails.tolerance_matches)
              ? pastDetails.tolerance_matches.filter(_isNonExactToleranceMatch)
              : [];
            _buildHighlightedAnswerNodes(pastAnsSpan, pastAnswer, pastDetails.found_keywords, tolMatches);
          } else {
            pastAnsSpan.textContent = _safeText(pastAnswer);
          }
          pastAnsBox.appendChild(pastAnsSpan);
          pastCard.appendChild(pastAnsBox);

          const pastRefText = pastDetails.reference_answer || pastQ.reference_answer;
          if (pastRefText) {
            const pastRef = _createEl("div", "oa-reference-callout rounded-lg px-3 py-2 text-xs leading-5 text-text-main", "");
            pastRef.appendChild(
              _createEl(
                "strong",
                "font-semibold text-emerald-800 dark:text-emerald-300 mr-1",
                wt("openanswerui.reference_revealed", "Эталонный ответ:")
              )
            );
            pastRef.appendChild(document.createTextNode(_safeText(pastRefText)));
            pastCard.appendChild(pastRef);
          }

          seqMount.appendChild(pastCard);
        }

        // Active Step Card
        const activeCard = _createEl(
          "div",
          "w-full rounded-2xl border border-border-subtle bg-surface-1 p-4 shadow-xs oa-card-entry flex flex-col gap-3",
          ""
        );
        const promptBody = _createEl("div", "min-w-0 flex flex-col gap-1", "");
        const promptLabel = _createEl(
          "div",
          "text-xs font-semibold text-text-secondary",
          wt("openanswerui.step_counter", "Вопрос {current} из {total}")
            .replace("{current}", Math.min(currentDisplayNum, displayTotal))
            .replace("{total}", displayTotal)
        );
        promptLabel.setAttribute("data-openanswerui", "active-step-counter");
        const qText = _createEl(
          "h3",
          "text-base leading-snug text-text-main dark:text-text-on-dark font-semibold",
          _safeText(currentQ.question)
        );
        promptBody.appendChild(promptLabel);
        promptBody.appendChild(qText);
        activeCard.appendChild(promptBody);

        // Optional question image
        const qImgUrl = _resolveImageUrl(currentQ.image_url || currentQ.image_path);
        if (qImgUrl) {
          activeCard.appendChild(createThumbnailPreview(qImgUrl, currentQ.question));
        }

        const qInfoWidget = _createAdditionalInfoWidget(currentQ.hint);
        if (qInfoWidget) {
          activeCard.appendChild(qInfoWidget);
        }

        // Active textarea inside unified answer shell
        const seqShell = _createAnswerShell("");
        const textarea = document.createElement("textarea");
        textarea.name = `open_answer_q_${currentQid}`;
        textarea.setAttribute("data-qid", currentQid);
        textarea.className =
          "oa-answer-input w-full resize-y border-0 bg-transparent px-4 py-2.5 text-sm leading-6 text-text-main placeholder:text-text-secondary dark:placeholder:text-text-secondary focus:outline-none focus:ring-0";
        textarea.style.minHeight = currentIdx > 0 || priorContext.length > 0 ? "80px" : "96px";
        textarea.placeholder = wt("openanswerui.enter_answer_placeholder", "Введите ответ...");
        textarea.setAttribute(
          "aria-label",
          `${wt("openanswerui.answer_for_question", "Ответ на вопрос")} ${currentDisplayNum}: ${_safeText(currentQ.question)}`
        );

        if (state.stepAnswers[currentQid]) {
          textarea.value = state.stepAnswers[currentQid];
        }

        const maxLen = Number(currentQ.max_length || content.max_length || 0);
        if (Number.isFinite(maxLen) && maxLen > 0) {
          textarea.maxLength = maxLen;
        }

        state.textareas[currentQid] = textarea;
        state.answerShells[currentQid] = seqShell;
        state.textarea = textarea;

        seqShell.appendChild(textarea);

        // Counter & hint footer
        const { footerRow: seqFooterRow, counter, hintCaption: seqHintCaption } = _createShellFooterBar(textarea.value.length, maxLen);
        if (seqFooterRow) seqShell.appendChild(seqFooterRow);
        state.counters[currentQid] = counter;

        activeCard.appendChild(seqShell);

        // Feedback box rendered directly on activeCard below answer shell (Anti-Matryoshka)
        const fbBox = _createEl("div", "oa-feedback-container hidden", "");
        fbBox.setAttribute("data-feedback-qid", currentQid);
        state.feedbackContainers[currentQid] = fbBox;
        activeCard.appendChild(fbBox);

        // Step action button row (Rule #3: strictly 1 primary CTA on screen at a time)
        const isLastStep = currentIdx >= totalActive - 1;
        const checkBtnEl = typeof document !== "undefined" ? document.getElementById("check-answer-btn") : null;
        const actionsRow = _createEl("div", "flex flex-wrap items-center justify-between gap-3 pt-1", "");
        const sessionIdForStep = _resolveSessionId();
        const canServerCheckStep = Boolean(
          sessionIdForStep &&
          typeof window !== "undefined" &&
          window.SessionAPI &&
          typeof window.SessionAPI.checkTaskStep === "function"
        );

        if (!isLastStep) {
          state.activeStepActionBtn = null;
          if (checkBtnEl) {
            checkBtnEl.classList.add("hidden");
          }

          if (isStepChecked && currentStepRes) {
            textarea.readOnly = true;
            textarea.disabled = true;
            const stepDetails = currentStepRes.details || currentStepRes;
            const stepNeedsJudgement = Boolean(
              !currentStepRes.success &&
              stepDetails &&
              stepDetails.requires_user_judgement === true &&
              !state.stepOverrides[currentQid]
            );
            _renderInlineShellFeedback(fbBox, stepDetails, currentStepRes, {
              qid: currentQid,
              shell: seqShell,
              textarea,
              keepEditable: false,
              isMulti: true,
              onStepJudgement: (choice) => {
                const normalized = String(choice || "").toLowerCase() === "accept" ? "accept" : "reject";
                state.stepOverrides[currentQid] = normalized;
                const prevDetails = (currentStepRes && currentStepRes.details) || {};
                const nextSuccess = normalized === "accept" ? true : !!currentStepRes.success;
                state.stepResults[currentQid] = {
                  ...currentStepRes,
                  success: nextSuccess,
                  score: normalized === "accept" ? 100 : currentStepRes.score,
                  details: {
                    ...prevDetails,
                    success: nextSuccess,
                    requires_user_judgement: false,
                    pending_user_judgement: false,
                    user_judgement_resolved: true,
                    user_judgement_choice: normalized,
                  },
                };
                state.renderSequentialStepFn = renderSequentialStep;
      renderSequentialStep();
                _syncCheckButtonState();
              },
            });

            if (!stepNeedsJudgement) {
              const advanceBtn = _createEl(
                "button",
                "oa-next-step-btn ml-auto inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none",
                ""
              );
              advanceBtn.type = "button";
              const goNextLabel = wt("openanswerui.go_next_step_btn", "Следующий вопрос");
              advanceBtn.setAttribute("aria-label", goNextLabel);
              advanceBtn.appendChild(_createEl("span", "", goNextLabel));
              advanceBtn.appendChild(_createEl("span", "material-symbols-outlined text-[18px]", "arrow_forward"));
              advanceBtn.addEventListener("click", () => {
                state.currentStepIndex = currentIdx + 1;
                state.renderSequentialStepFn = renderSequentialStep;
      renderSequentialStep();
                _syncCheckButtonState();
              });
              state.activeStepActionBtn = advanceBtn;
              actionsRow.appendChild(advanceBtn);
            }
          } else {
            if (seqHintCaption) {
              actionsRow.appendChild(seqHintCaption);
            }
            const stepBtn = _createEl(
              "button",
              "oa-next-step-btn ml-auto inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-95 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none disabled:opacity-50 disabled:cursor-not-allowed",
              ""
            );
            stepBtn.type = "button";
            const stepBtnLabel = canServerCheckStep
              ? wt("openanswerui.check_step_btn", "Ответить")
              : wt("openanswerui.next_step_btn", "Ответить и перейти далее");
            stepBtn.setAttribute("aria-label", stepBtnLabel);
            const stepBtnText = _createEl("span", "", stepBtnLabel);
            stepBtn.appendChild(stepBtnText);
            if (!canServerCheckStep) {
              stepBtn.appendChild(_createEl("span", "material-symbols-outlined text-[18px]", "arrow_forward"));
            }

            const dontKnowStepLabel = wt("openanswerui.dont_know_step_btn", "Не знаю");
            const syncStepBtnVisual = () => {
              const hasVal = textarea.value.trim().length > 0;
              const lbl = hasVal ? stepBtnLabel : dontKnowStepLabel;
              stepBtnText.textContent = lbl;
              stepBtn.setAttribute("aria-label", lbl);
              if (hasVal) {
                stepBtn.removeAttribute("data-openanswer-empty");
              } else {
                stepBtn.setAttribute("data-openanswer-empty", "true");
              }
            };

            stepBtn.disabled = false;
            syncStepBtnVisual();
            state.activeStepActionBtn = stepBtn;

            textarea.addEventListener("input", () => {
              syncStepBtnVisual();
              _syncCheckButtonState();
            });

            let checkingInFlight = false;
            stepBtn.addEventListener("click", async () => {
              if (checkingInFlight) return;
              state.stepAnswers[currentQid] = textarea.value;
              if (!canServerCheckStep) {
                state.currentStepIndex = currentIdx + 1;
                state.renderSequentialStepFn = renderSequentialStep;
      renderSequentialStep();
                _syncCheckButtonState();
                return;
              }

              checkingInFlight = true;
              stepBtn.disabled = true;
              stepBtnText.textContent = wt("openanswerui.checking_step", "Проверка...");
              try {
                const resp = await window.SessionAPI.checkTaskStep(sessionIdForStep, {
                  question_id: currentQid,
                  question_index: currentIdx,
                  answer: textarea.value,
                });
                const stepResult = resp && resp.data && resp.data.ok ? resp.data.result : null;
                if (resp && resp.status === 200 && stepResult) {
                  state.stepResults[currentQid] = stepResult;
                  state.stepLocked[currentQid] = true;
                  state.renderSequentialStepFn = renderSequentialStep;
      renderSequentialStep();
                  _syncCheckButtonState();
                  return;
                }
              } catch (e) {
                console.warn("[OpenAnswerUI] checkTaskStep failed:", e);
              } finally {
                checkingInFlight = false;
              }
              stepBtn.disabled = false;
              syncStepBtnVisual();
            });

            actionsRow.appendChild(stepBtn);
          }
        } else {
          state.activeStepActionBtn = null;
          if (checkBtnEl && !state.isLocked) {
            checkBtnEl.classList.remove("hidden");
          }
          if (seqHintCaption) {
            actionsRow.appendChild(seqHintCaption);
          }
          textarea.addEventListener("input", () => {
            _syncCheckButtonState();
          });
          if (typeof document !== "undefined" && document.getElementById("s1-action-bar")) {
            const actionSlot = _createEl("div", "s1-action-slot ml-auto", "");
            actionSlot.setAttribute("data-s1-action-slot", "inline");
            actionsRow.appendChild(actionSlot);
          }
        }

        if (actionsRow.childNodes.length > 0) {
          activeCard.appendChild(actionsRow);
        }
        seqMount.appendChild(activeCard);
        if (typeof window !== "undefined" && window.TaskRenderer && typeof window.TaskRenderer.syncActionBarHost === "function") {
          window.TaskRenderer.syncActionBarHost();
        }
        if (typeof window !== "undefined" && window.UIHelpers && typeof window.UIHelpers.syncActionBarVisibility === "function") {
          window.UIHelpers.syncActionBarVisibility();
        }

        try {
          if (!isStepChecked) {
            textarea.focus();
          }
        } catch (e) {
          // ignore
        }
      }

      state.renderSequentialStepFn = renderSequentialStep;
      renderSequentialStep();
    } else {
      // -----------------------------------------------------------------------
      // SIMULTANEOUS MODE (all questions displayed on one screen)
      // -----------------------------------------------------------------------
      const listContainer = _createEl("div", "flex flex-col gap-2 w-full", "");

      state.questions.forEach((q, idx) => {
        const qid = String(q.id);
        const card = _createEl(
          "div",
          "w-full rounded-2xl border border-border-subtle bg-surface-1 px-4 py-3 shadow-xs oa-card-entry flex flex-col gap-2",
          ""
        );

        const promptBody = _createEl("div", "min-w-0 flex flex-col gap-0.5", "");
        const promptLabel = _createEl(
          "div",
          "text-xs font-semibold text-text-secondary",
          wt("openanswerui.question_num", "Вопрос {n}").replace("{n}", idx + 1)
        );
        const qText = _createEl(
          "h3",
          "text-base leading-snug text-text-main dark:text-text-on-dark font-semibold",
          _safeText(q.question)
        );
        promptBody.appendChild(promptLabel);
        promptBody.appendChild(qText);
        card.appendChild(promptBody);

        // Optional question image
        const qImgUrl = _resolveImageUrl(q.image_url || q.image_path);
        if (qImgUrl) {
          card.appendChild(createThumbnailPreview(qImgUrl, q.question));
        }

        const qInfoWidget = _createAdditionalInfoWidget(q.hint);
        if (qInfoWidget) {
          card.appendChild(qInfoWidget);
        }

        // Textarea inside unified answer shell (compact default height so 2-question cases fit 1280x720)
        const simShell = _createAnswerShell("");
        const textarea = document.createElement("textarea");
        textarea.name = `open_answer_q_${qid}`;
        textarea.setAttribute("data-qid", qid);
        textarea.className =
          "oa-answer-input w-full resize-y border-0 bg-transparent px-4 py-2.5 text-sm leading-6 text-text-main placeholder:text-text-secondary dark:placeholder:text-text-secondary focus:outline-none focus:ring-0";
        textarea.style.minHeight = state.questions.length >= 2 ? "56px" : "120px";
        if (state.questions.length >= 2) {
          textarea.rows = 2;
        }
        textarea.placeholder = wt("openanswerui.enter_answer_placeholder", "Введите ответ...");
        textarea.setAttribute(
          "aria-label",
          `${wt("openanswerui.answer_for_question", "Ответ на вопрос")} ${idx + 1}: ${_safeText(q.question)}`
        );

        const maxLen = Number(q.max_length || content.max_length || 0);
        if (Number.isFinite(maxLen) && maxLen > 0) {
          textarea.maxLength = maxLen;
        }

        textarea.addEventListener("input", () => {
          _syncCheckButtonState();
        });

        simShell.appendChild(textarea);
        state.textareas[qid] = textarea;
        state.answerShells[qid] = simShell;
        if (idx === 0) state.textarea = textarea;

        // Counter & hint footer
        const { footerRow: simFooterRow, counter } = _createShellFooterBar(0, maxLen);
        if (simFooterRow) simShell.appendChild(simFooterRow);
        state.counters[qid] = counter;

        card.appendChild(simShell);

        // Feedback box rendered directly on card below answer shell (Anti-Matryoshka)
        const fbBox = _createEl("div", "oa-feedback-container hidden", "");
        fbBox.setAttribute("data-feedback-qid", qid);
        state.feedbackContainers[qid] = fbBox;
        card.appendChild(fbBox);

        listContainer.appendChild(card);
      });

      if (typeof document !== "undefined" && document.getElementById("s1-action-bar")) {
        listContainer.classList.add("pb-4");
        const simFooter = _createEl(
          "div",
          "s1-action-slot sticky bottom-2 z-20 mt-2 rounded-2xl border border-border-subtle bg-surface-1 px-4 py-2.5 shadow-lg dark:border-border-strong",
          ""
        );
        simFooter.style.backgroundColor = "var(--color-surface-1, #ffffff)";
        simFooter.setAttribute("data-s1-action-slot", "card-footer");
        listContainer.appendChild(simFooter);
      }

      multiContentHost.appendChild(listContainer);
    }

    container.appendChild(root);
    state.root = root;
    state.isLocked = false;
    _setInputLocked(false);

    try {
      const firstTa = state.questions.length > 0 ? state.textareas[state.questions[0].id] : null;
      if (firstTa) firstTa.focus();
    } catch (e) {
      // ignore
    }

    _syncCheckButtonState();
  };

  OpenAnswerUI.getUserAnswerPayload = function getUserAnswerPayload() {
    if (state.isFlashcardMode) {
      if (state.isMultiQuestion && state.questions.length > 0) {
        return {
          mode: "flashcard",
          flashcard_ratings: { ...state.flashcardRatings },
          self_rating: state.flashcardRating || "forgot",
        };
      }
      return {
        mode: "flashcard",
        self_rating: state.flashcardRating || "forgot",
      };
    }
    if (state.isMultiQuestion && state.questions.length > 0) {
      const answers = {};
      state.questions.forEach((q) => {
        const qid = String(q.id);
        answers[qid] = _getTextareaValue(qid) || state.stepAnswers[qid] || "";
      });
      const firstQid = String(state.questions[0].id);
      const payload = {
        answers,
        answer: answers[firstQid] || "",
      };
      if (state.stepOverrides && Object.keys(state.stepOverrides).length > 0) {
        payload.question_overrides = { ...state.stepOverrides };
      }
      return payload;
    }
    return { answer: _getTextareaValue() };
  };

  function _buildEmphasizedReferenceNodes(container, rawRefText, missingKeywords) {
    const text = String(rawRefText || "");
    const keywords = Array.isArray(missingKeywords)
      ? missingKeywords.map((k) => String(k || "").trim()).filter(Boolean)
      : [];
    if (!text || !keywords.length) {
      container.textContent = text;
      return keywords;
    }

    const ranges = [];
    const unmatched = [];
    const lowerText = text.toLowerCase();

    function buildWordStemPattern(word) {
      const clean = String(word || "").trim();
      if (!clean) return null;
      const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (clean.length >= 5) {
        const stemLen = Math.max(4, clean.length - 2);
        const stem = clean.slice(0, stemLen).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        return new RegExp(`(?<![\\p{L}\\p{N}])${stem}[\\p{L}\\p{N}]*`, "giu");
      }
      return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, "giu");
    }

    keywords.forEach((kw) => {
      let matched = false;
      const kwLower = kw.toLowerCase();
      const directIdx = lowerText.indexOf(kwLower);
      if (directIdx !== -1) {
        ranges.push({ start: directIdx, end: directIdx + kw.length });
        matched = true;
      } else {
        const words = kw.split(/\s+/).filter(Boolean);
        if (words.length > 1) {
          const phrasePattern = words
            .map((w) => {
              const stemLen = w.length >= 5 ? Math.max(4, w.length - 2) : w.length;
              const stem = w.slice(0, stemLen).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
              return w.length >= 5 ? `${stem}[\\p{L}\\p{N}]*` : stem;
            })
            .join("[\\s\\-,/]+");
          try {
            const re = new RegExp(`(?<![\\p{L}\\p{N}])${phrasePattern}(?![\\p{L}\\p{N}])`, "giu");
            const m = re.exec(text);
            if (m) {
              ranges.push({ start: m.index, end: m.index + m[0].length });
              matched = true;
            }
          } catch (_) {
            // ignore regex fallback
          }
        }
        if (!matched) {
          for (const w of words) {
            if (w.length < 3) continue;
            try {
              const re = buildWordStemPattern(w);
              const m = re && re.exec(text);
              if (m) {
                ranges.push({ start: m.index, end: m.index + m[0].length });
                matched = true;
              }
            } catch (_) {
              // ignore regex fallback
            }
          }
        }
      }
      if (!matched) {
        unmatched.push(kw);
      }
    });

    if (!ranges.length) {
      container.textContent = text;
      return unmatched;
    }

    ranges.sort((a, b) => a.start - b.start || b.end - a.end);
    const merged = [];
    for (const r of ranges) {
      if (!merged.length || r.start > merged[merged.length - 1].end) {
        merged.push({ start: r.start, end: r.end });
      } else if (r.end > merged[merged.length - 1].end) {
        merged[merged.length - 1].end = r.end;
      }
    }

    let cursor = 0;
    merged.forEach((r) => {
      if (r.start > cursor) {
        container.appendChild(document.createTextNode(text.slice(cursor, r.start)));
      }
      const mark = _createEl("mark", "oa-ref-missing-emph", text.slice(r.start, r.end));
      container.appendChild(mark);
      cursor = r.end;
    });
    if (cursor < text.length) {
      container.appendChild(document.createTextNode(text.slice(cursor)));
    }
    return unmatched;
  }

  function _renderInlineShellFeedback(container, fb, overallResult, options) {
    if (!container) return;
    const opts = options || {};
    const qid = opts.qid != null ? String(opts.qid) : null;
    const prevSibling = container.previousElementSibling;
    const siblingShell =
      prevSibling && prevSibling.classList && prevSibling.classList.contains("oa-answer-shell")
        ? prevSibling
        : null;
    const shell = opts.shell || container.closest(".oa-answer-shell") || siblingShell;
    const textarea = opts.textarea || (qid != null ? state.textareas[qid] : state.textarea);
    const keepEditable = !!opts.keepEditable;

    container.innerHTML = "";

    const data = fb || (overallResult && overallResult.details) || {};
    const isSuccess = data.success != null ? !!data.success : !!overallResult?.success;
    const isSequenceViolation =
      !isSuccess &&
      data.sequence_matters &&
      Array.isArray(data.found_keywords) &&
      data.total_keywords &&
      data.found_keywords.length === data.total_keywords;

    const matchedQuestion = opts.qid && Array.isArray(state.questions)
      ? state.questions.find((q) => String(q.id) === String(opts.qid))
      : (Array.isArray(state.questions) && state.questions.length === 1 ? state.questions[0] : null);

    const canonicalKeywordMap = new Map();
    [
      data.keywords,
      matchedQuestion && matchedQuestion.keywords,
      state.taskDto && state.taskDto.keywords,
      state.taskDto && state.taskDto.task_data && state.taskDto.task_data.keywords,
      state.taskDto && state.taskDto.task_data && state.taskDto.task_data.content && state.taskDto.task_data.content.keywords,
    ].forEach((src) => {
      if (!Array.isArray(src)) return;
      src.forEach((kw) => {
        const str = _safeText(kw).trim();
        if (str && !canonicalKeywordMap.has(str.toLowerCase())) {
          canonicalKeywordMap.set(str.toLowerCase(), str);
        }
      });
    });
    const restoreKeywordCase = (kw) => {
      const str = _safeText(kw);
      return canonicalKeywordMap.get(str.trim().toLowerCase()) || str;
    };
    const found = (Array.isArray(data.found_keywords) ? data.found_keywords : []).map(restoreKeywordCase);
    const missing = (Array.isArray(data.missing_keywords) ? data.missing_keywords : []).map(restoreKeywordCase);
    const tolMatchesRaw = Array.isArray(data.tolerance_matches) ? data.tolerance_matches : [];
    const tolMatches = tolMatchesRaw.filter(_isNonExactToleranceMatch);
    const tolType = _safeText(data.tolerance_type).trim().toLowerCase();
    const hasTolerance =
      tolMatches.length > 0 ||
      !!data.tolerance_explanation ||
      (!!tolType && tolType !== "exact");

    const refAnswer =
      data.reference_answer ||
      (state.questions && state.questions.length === 1 ? state.questions[0].reference_answer : null) ||
      state.taskDto?.reference_answer ||
      state.taskDto?.task_data?.reference_answer ||
      state.taskDto?.task_data?.content?.reference_answer;

    const useSideBySideCompare = Boolean(!keepEditable && textarea && refAnswer);

    if (shell) {
      shell.classList.remove(
        "hidden",
        "border-border-strong",
        "border-emerald-500",
        "border-amber-400",
        "border-rose-500",
        "focus-within:border-primary",
        "focus-within:ring-2",
        "focus-within:ring-primary/20"
      );

      const prevInline = shell.querySelector(".oa-inline-evaluated-text");
      if (prevInline) prevInline.remove();
      const hintBar = (shell.parentElement || shell).querySelector(".oa-shell-hint-bar");

      if (useSideBySideCompare) {
        shell.classList.add("hidden");
        if (hintBar) hintBar.classList.add("hidden");
      } else if (!keepEditable && textarea) {
        shell.classList.add(isSuccess ? "border-emerald-500" : found.length > 0 ? "border-amber-400" : "border-rose-500");
        textarea.classList.add("hidden");
        if (hintBar) hintBar.classList.add("hidden");
        const isSimInline = Boolean(opts.isMulti && state.displayMode !== "sequential");
        const inlineEl = _createEl(
          "div",
          isSimInline
            ? "oa-inline-evaluated-text s1-feedback-enter px-3.5 py-2 text-sm leading-5 text-text-main dark:text-text-on-dark whitespace-pre-wrap"
            : "oa-inline-evaluated-text s1-feedback-enter px-4 py-3 text-sm leading-6 text-text-main dark:text-text-on-dark whitespace-pre-wrap",
          ""
        );
        _buildHighlightedAnswerNodes(inlineEl, textarea.value, found, tolMatches);
        if (typeof textarea.insertAdjacentElement === "function") {
          textarea.insertAdjacentElement("afterend", inlineEl);
        } else {
          shell.appendChild(inlineEl);
        }
      } else if (textarea) {
        shell.classList.add(isSuccess ? "border-emerald-500" : found.length > 0 ? "border-amber-400" : "border-rose-500");
        textarea.classList.remove("hidden");
        if (keepEditable && !isSuccess) {
          textarea.classList.remove("resize-y");
          textarea.classList.add("resize-none");
          const lineCount = Math.max(1, String(textarea.value || "").split("\n").length);
          textarea.rows = Math.min(3, lineCount);
          textarea.style.minHeight = "40px";
        }
        if (hintBar) hintBar.classList.remove("hidden");
      }
    }

    const explanationText = [
      data.explanation,
      overallResult && overallResult.explanation,
      overallResult && overallResult.details && overallResult.details.explanation,
      matchedQuestion && matchedQuestion.explanation,
      state.taskDto && state.taskDto.explanation,
      state.taskDto && state.taskDto.task_data && state.taskDto.task_data.explanation,
      state.taskDto && state.taskDto.task_data && state.taskDto.task_data.content && state.taskDto.task_data.content.explanation,
    ].find((c) => typeof c === "string" && c.trim());

    const isMulti = !!opts.isMulti;
    const hasStepPending = Boolean(
      !isSuccess &&
      data.requires_user_judgement === true &&
      !(qid && state.stepOverrides && state.stepOverrides[qid])
    );
    const hasSinglePending = Boolean(
      !isMulti &&
      !isSuccess &&
      overallResult &&
      overallResult.details &&
      overallResult.details.requires_user_judgement === true
    );
    const pendingUserJudgement = hasStepPending || hasSinglePending;
    const showMissingChips = !isSuccess && missing.length > 0;
    const needsStatusRow = isMulti || !isSuccess;
    const hasFooterContent =
      needsStatusRow || (isSuccess && hasTolerance) || isSequenceViolation || showMissingChips || !!refAnswer || !!explanationText || pendingUserJudgement;

    if (!hasFooterContent) {
      container.classList.add("hidden");
      return;
    }

    container.classList.remove("hidden");

    const isCompactSimMulti = isMulti && state.displayMode !== "sequential";
    const box = _createEl(
      "div",
      isCompactSimMulti
        ? "oa-inline-footer s1-feedback-enter text-sm leading-5 space-y-1.5 text-text-main dark:text-text-on-dark"
        : "oa-inline-footer s1-feedback-enter text-sm leading-5 space-y-2.5 text-text-main dark:text-text-on-dark",
      ""
    );

    if (useSideBySideCompare) {
      const compareGrid = _createEl("div", "oa-compare-grid", "");
      compareGrid.setAttribute("data-openanswerui", "compare-grid");

      const userPane = _createEl("div", "oa-compare-pane", "");
      userPane.setAttribute("data-openanswerui", "user-answer-pane");
      const userHead = _createEl("div", "oa-compare-head flex items-center justify-between gap-2", "");
      userHead.appendChild(_createEl("span", "", wt("openanswerui.your_answer_label", "Ваш ответ")));
      if (isMulti && isSuccess) {
        const okBadge = _createEl(
          "span",
          "inline-flex items-center gap-1 normal-case tracking-normal text-xs font-semibold text-emerald-700 dark:text-emerald-400",
          `✓ ${wt("openanswerui.step_passed", "Ответ принят")}`
        );
        userHead.appendChild(okBadge);
      }
      userPane.appendChild(userHead);
      const userBody = _createEl(
        "div",
        "oa-inline-evaluated-text text-sm leading-6 text-text-main dark:text-text-on-dark whitespace-pre-wrap",
        ""
      );
      if (String(textarea.value || "").trim().length === 0) {
        const emptyNote = _createEl(
          "span",
          "italic text-text-secondary dark:text-text-muted",
          wt("openanswerui.no_answer_given", "Ответ не указан")
        );
        userBody.appendChild(emptyNote);
      } else {
        _buildHighlightedAnswerNodes(userBody, textarea.value, found, tolMatches);
      }
      userPane.appendChild(userBody);

      const refPane = _createEl("div", "oa-compare-pane oa-compare-pane--ref", "");
      refPane.setAttribute("data-openanswerui", "reference-answer");
      refPane.appendChild(
        _createEl(
          "div",
          "oa-compare-head",
          wt("openanswerui.reference_revealed", "Эталонный ответ:").replace(/:\s*$/, "")
        )
      );
      const refBody = _createEl(
        "div",
        "text-sm leading-6 text-text-main dark:text-text-on-dark whitespace-pre-wrap",
        ""
      );
      const unmatchedMissing = _buildEmphasizedReferenceNodes(
        refBody,
        _safeText(refAnswer),
        !isSuccess ? missing : []
      );
      refPane.appendChild(refBody);

      if (!isSuccess && unmatchedMissing.length > 0) {
        const fallbackKeys = _createEl(
          "div",
          "oa-ref-fallback-keys",
          `${wt("openanswerui.key_concepts_label", "Ключевые понятия")}: ${unmatchedMissing.join(", ")}`
        );
        refPane.appendChild(fallbackKeys);
      }

      compareGrid.appendChild(userPane);
      compareGrid.appendChild(refPane);
      box.appendChild(compareGrid);

      if (isSequenceViolation && !isSuccess) {
        const seqRow = _createEl(
          "div",
          "flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400",
          wt("openanswerui.sequence_violation", "Нарушена требуемая последовательность ключевых слов")
        );
        box.appendChild(seqRow);
      }
      if (isSuccess && hasTolerance) {
        const toleranceRow = _createEl(
          "div",
          "flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300",
          ""
        );
        toleranceRow.appendChild(_createEl("span", "material-symbols-outlined text-[16px]", "info"));
        const defaultTolMsg =
          tolType === "ending"
            ? wt("s1.tolerance_ending", "Ответ засчитан с учетом формы слова.")
            : tolType === "both"
              ? wt("s1.tolerance_both", "Ответ засчитан с учетом формы слова и опечатки.")
              : wt("s1.tolerance_typo", "Ответ засчитан с учётом опечатки.");
        toleranceRow.appendChild(_createEl("span", "", data.tolerance_explanation || defaultTolMsg));
        box.appendChild(toleranceRow);
      }
    } else {
      if (needsStatusRow) {
        const statusText = isSuccess
          ? wt("openanswerui.step_passed", "Ответ принят")
          : isSequenceViolation
            ? wt("openanswerui.sequence_violation", "Нарушена требуемая последовательность ключевых слов")
            : missing.length === 1
              ? wt("openanswerui.step_retry_hint_single", "В ответе отсутствует необходимое ключевое понятие")
              : wt("openanswerui.step_retry_hint", "В ответе отсутствуют необходимые ключевые слова");
        if (isMulti) {
          const statusRow = _createEl(
            "div",
            `flex items-center gap-1.5 text-xs font-semibold ${
              isSuccess ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"
            }`,
            ""
          );
          const icon = _createEl(
            "span",
            `material-symbols-outlined text-[16px] ${
              isSuccess ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
            }`,
            isSuccess ? "check_circle" : "cancel"
          );
          statusRow.appendChild(icon);
          statusRow.appendChild(_createEl("span", "", statusText));
          box.appendChild(statusRow);
        } else {
          const reasonRow = _createEl(
            "div",
            "flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400",
            ""
          );
          const errIcon = _createEl("span", "material-symbols-outlined text-[16px] shrink-0 select-none", "error");
          errIcon.setAttribute("aria-hidden", "true");
          reasonRow.appendChild(errIcon);
          reasonRow.appendChild(_createEl("span", "", statusText));
          box.appendChild(reasonRow);
        }
      }

      if (isSuccess && hasTolerance) {
        const toleranceRow = _createEl(
          "div",
          "flex items-center gap-1.5 font-medium text-amber-800 dark:text-amber-300",
          ""
        );
        toleranceRow.appendChild(_createEl("span", "material-symbols-outlined text-[18px]", "info"));
        const defaultTolMsg =
          tolType === "ending"
            ? wt("s1.tolerance_ending", "Ответ засчитан с учетом формы слова.")
            : tolType === "both"
              ? wt("s1.tolerance_both", "Ответ засчитан с учетом формы слова и опечатки.")
              : wt("s1.tolerance_typo", "Ответ засчитан с учётом опечатки.");
        const tolMsg = data.tolerance_explanation || defaultTolMsg;
        toleranceRow.appendChild(_createEl("span", "", tolMsg));
        box.appendChild(toleranceRow);
      }

      const showFoundChips = isMulti && keepEditable && found.length > 0;
      if (showFoundChips || showMissingChips) {
        const chipsRow = _createEl("div", "flex flex-wrap items-center gap-1.5", "");
        if (showFoundChips) {
          found.forEach((kw) => {
            chipsRow.appendChild(
              _createEl(
                "span",
                "oa-kw-chip-found inline-flex items-center gap-1 rounded-md px-2.5 py-0.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300",
                `✓ ${kw}`
              )
            );
          });
        }
        if (showMissingChips) {
          missing.forEach((kw) => {
            chipsRow.appendChild(
              _createEl(
                "span",
                "oa-kw-chip-missing inline-flex items-center rounded-md px-2.5 py-1 text-xs font-semibold text-rose-800 dark:text-rose-300",
                kw
              )
            );
          });
        }
        box.appendChild(chipsRow);
      }

      if (refAnswer) {
        const refEl = _createEl(
          "div",
          isCompactSimMulti
            ? "oa-reference-callout rounded-xl px-3.5 py-2 space-y-0.5"
            : "oa-reference-callout rounded-xl px-4 py-3 space-y-1",
          ""
        );
        refEl.setAttribute("data-openanswerui", "reference-answer");
        const refTitle = _createEl(
          "div",
          "text-xs font-semibold text-emerald-800 dark:text-emerald-300",
          wt("openanswerui.reference_revealed", "Эталонный ответ:").replace(/:\s*$/, "")
        );
        const refBody = _createEl(
          "div",
          isCompactSimMulti
            ? "text-sm leading-5 text-text-main dark:text-text-on-dark"
            : "text-sm leading-6 text-text-main dark:text-text-on-dark",
          _safeText(refAnswer)
        );
        refEl.appendChild(refTitle);
        refEl.appendChild(refBody);
        box.appendChild(refEl);
      }
    }

    if (pendingUserJudgement) {
      const judgeBox = _createEl(
        "div",
        "oa-judgement-bar s1-feedback-enter",
        ""
      );
      judgeBox.setAttribute("data-openanswerui", "manual-judgement");

      const judgePrompt = _createEl(
        "div",
        "text-xs font-medium text-text-secondary dark:text-text-muted leading-relaxed",
        wt(
          "openanswerui.manual_judgement_prompt_short",
          "Сверьте с эталоном: засчитать ответ по смыслу?"
        )
      );
      judgeBox.appendChild(judgePrompt);

      const judgeActions = _createEl("div", "flex flex-wrap items-center gap-2", "");
      const acceptBtn = _createEl(
        "button",
        "oa-judgement-accept-btn inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold hover:opacity-95 actra-color-smooth cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
        ""
      );
      acceptBtn.type = "button";
      acceptBtn.setAttribute("data-openanswerui", "judgement-accept");
      acceptBtn.appendChild(_createEl("span", "", wt("openanswerui.manual_judgement_accept", "Засчитать как верное")));
      acceptBtn.appendChild(_createEl("span", "oa-kbd", "1"));

      const rejectBtn = _createEl(
        "button",
        "oa-judgement-reject-btn inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold hover:bg-bg-hover actra-color-smooth cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
        ""
      );
      rejectBtn.type = "button";
      rejectBtn.setAttribute("data-openanswerui", "judgement-reject");
      rejectBtn.appendChild(_createEl("span", "", wt("openanswerui.manual_judgement_reject", "На закрепление")));
      rejectBtn.appendChild(_createEl("span", "oa-kbd", "2"));

      const submitJudgement = (choice) => {
        acceptBtn.disabled = true;
        rejectBtn.disabled = true;
        if (typeof opts.onStepJudgement === "function") {
          opts.onStepJudgement(choice);
          return;
        }
        const normalizedChoice = String(choice || "").toLowerCase() === "accept" ? "accept" : "reject";
        if (isMulti && qid) {
          state.stepOverrides[qid] = normalizedChoice;
          judgeBox.remove();
          const remainingPending =
            state.root && typeof state.root.querySelectorAll === "function"
              ? state.root.querySelectorAll('[data-openanswerui="manual-judgement"]').length
              : 0;
          if (remainingPending > 0) {
            return;
          }
        }
        if (
          typeof window !== "undefined" &&
          window.SessionControls &&
          typeof window.SessionControls.handleUserJudgementChoice === "function"
        ) {
          window.SessionControls.handleUserJudgementChoice(normalizedChoice);
        } else if (typeof window !== "undefined" && typeof window.handleUserJudgementChoice === "function") {
          window.handleUserJudgementChoice(normalizedChoice);
        }
      };

      acceptBtn.addEventListener("click", () => submitJudgement("accept"));
      rejectBtn.addEventListener("click", () => submitJudgement("reject"));

      judgeActions.appendChild(acceptBtn);
      judgeActions.appendChild(rejectBtn);
      judgeBox.appendChild(judgeActions);
      box.appendChild(judgeBox);
    }

    if (explanationText) {
      const expEl = _createEl("div", "text-text-main dark:text-text-on-dark whitespace-pre-wrap", "");
      const expStrong = _createEl(
        "strong",
        "text-text-main dark:text-text-on-dark font-semibold",
        `${wt("openanswerui.explanation_title", "Пояснение")}: `
      );
      expEl.appendChild(expStrong);
      expEl.appendChild(document.createTextNode(explanationText.trim()));
      box.appendChild(expEl);
    }

    container.appendChild(box);
  }

  OpenAnswerUI.applyCheckFeedback = function applyCheckFeedback(result) {
    if (state.isFlashcardMode) {
      _setInputLocked(true);
      state.flashcardRevealed = true;
      const fcDetails = result && result.details && typeof result.details === "object" ? result.details : {};
      const fcQuestionsMap = fcDetails.questions && typeof fcDetails.questions === "object" ? fcDetails.questions : {};

      // For multi-question L1 flashcards (e.g. history review), render ALL steps revealed read-only
      if (state.isMultiQuestion && Array.isArray(state.questions) && state.questions.length > 1 && state.root) {
        const fcMount = state.root.querySelector('[data-openanswerui="flashcard-mount"]');
        if (fcMount) {
          fcMount.innerHTML = "";
          const formatReviewQ = (stepNum, rawQ) => {
            const cleanQ = _safeText(rawQ).replace(/^\s*\d+\s*[\.\)]\s*/, "").trim();
            return `${wt("openanswerui.step_label", "Шаг")} ${stepNum}${cleanQ ? `: ${cleanQ}` : ""}`;
          };
          state.questions.forEach((q, idx) => {
            const qid = String(q.id);
            const qFb = fcQuestionsMap[qid] || {};
            const qRating = String(
              qFb.self_rating ||
              (state.flashcardRatings && state.flashcardRatings[qid]) ||
              (qFb.success !== false && result && result.success !== false ? "know" : "forgot")
            ).toLowerCase();
            const isKnow = qRating === "know";
            const reviewCard = _createEl("div", "oa-fc-card", "");
            reviewCard.setAttribute("data-openanswerui", "flashcard-review-step");

            const frontEl = _createEl("div", "oa-fc-front", "");
            const headRow = _createEl("div", "flex items-start justify-between gap-2", "");
            headRow.appendChild(
              _createEl("div", "text-base font-semibold leading-snug text-text-main whitespace-pre-wrap", formatReviewQ(q.original_step_number || idx + 1, q.question))
            );
            headRow.appendChild(
              _createEl(
                "span",
                isKnow ? "oa-fc-badge-know" : "oa-fc-badge-forgot",
                isKnow ? wt("openanswerui.fc_know", "Помню") : wt("openanswerui.fc_forgot", "Не помню")
              )
            );
            frontEl.appendChild(headRow);
            reviewCard.appendChild(frontEl);

            const backEl = _createEl("div", "oa-fc-back", "");
            backEl.setAttribute("data-openanswerui", "flashcard-back");
            backEl.appendChild(
              _createEl("div", "oa-fc-ref-heading", wt("openanswerui.reference_revealed", "Эталонный ответ:").replace(/:\s*$/, ""))
            );
            backEl.appendChild(
              _createEl("div", "text-sm leading-relaxed text-text-main whitespace-pre-wrap", _safeText(q.reference_answer || qFb.reference_answer))
            );
            if (q.explanation) {
              const expDiv = _createEl("div", "oa-fc-exp-box", "");
              expDiv.appendChild(_createEl("strong", "font-semibold text-text-main", `${wt("openanswerui.explanation_title", "Пояснение")}: `));
              expDiv.appendChild(document.createTextNode(_safeText(q.explanation)));
              backEl.appendChild(expDiv);
            }
            reviewCard.appendChild(backEl);
            fcMount.appendChild(reviewCard);
          });
          _syncCheckButtonState();
          return;
        }
      }

      if (state.root && typeof state.root.querySelectorAll === "function") {
        state.root.querySelectorAll('[data-openanswerui="flashcard-back"]').forEach((el) => el.classList.remove("hidden"));
        state.root.querySelectorAll('[data-openanswerui="flashcard-reveal"]').forEach((el) => {
          el.disabled = true;
          if (el.parentElement) el.parentElement.classList.add("hidden");
        });
      }
      const fcRating = String(fcDetails.self_rating || state.flashcardRating || (result && result.success ? "know" : "forgot")).toLowerCase();
      if (state.flashcardForgotBtn) {
        state.flashcardForgotBtn.disabled = true;
        if (fcRating === "forgot") state.flashcardForgotBtn.setAttribute("data-selected", "true");
      }
      if (state.flashcardKnowBtn) {
        state.flashcardKnowBtn.disabled = true;
        if (fcRating === "know") state.flashcardKnowBtn.setAttribute("data-selected", "true");
      }
      if (state.flashcardRevealBtn) state.flashcardRevealBtn.disabled = true;
      _syncCheckButtonState();
      return;
    }

    if (!result || typeof result !== "object") {
      _setInputLocked(true);
      _syncCheckButtonState();
      return;
    }

    const details = result.details || {};
    const questionsFeedback = details.questions || {};

    if (state.isMultiQuestion && state.questions.length > 0) {
      let anyFailed = false;
      const isSequential = state.displayMode === "sequential";

      state.questions.forEach((q) => {
        const qid = String(q.id);
        const fb = questionsFeedback[qid] || (isSequential && state.questions.length === 1 ? details : null);
        const container = state.feedbackContainers[qid];

        if (!container) return;
        const isSuccess = fb ? !!fb.success : !!result.success;
        if (!isSuccess) anyFailed = true;

        // In sequential mode every submitted step is locked immediately;
        // in simultaneous mode keep failed questions editable for smart partial retry.
        const shouldKeepEditable = !isSequential && !isSuccess;
        if (!shouldKeepEditable) {
          _setInputLocked(true, qid);
          if (isSequential) {
            state.stepLocked[qid] = true;
          }
        } else {
          _setInputLocked(false, qid);
        }

        _renderInlineShellFeedback(container, fb, result, {
          qid,
          shell: state.answerShells[qid] || container.closest(".oa-answer-shell"),
          textarea: state.textareas[qid],
          keepEditable: shouldKeepEditable,
          isMulti: true,
        });
      });

      if (isSequential) {
        state.activeStepActionBtn = null;
        if (state.root && typeof state.root.querySelectorAll === "function") {
          state.root.querySelectorAll(".oa-next-step-btn").forEach((el) => el.remove());
        }
      }
      if (isSequential || !anyFailed || result.success) {
        _setInputLocked(true);
      }
    } else {
      _setInputLocked(true);
      const shell = state.answerShell || (state.textarea && state.textarea.closest ? state.textarea.closest(".oa-answer-shell") : null);
      if (!state.singleFeedbackContainer && (shell || state.card || state.root)) {
        state.singleFeedbackContainer = _createEl("div", "oa-single-feedback-container hidden", "");
        if (shell && typeof shell.insertAdjacentElement === "function") {
          shell.insertAdjacentElement("afterend", state.singleFeedbackContainer);
        } else {
          (state.card || state.root).appendChild(state.singleFeedbackContainer);
        }
      }
      if (state.singleFeedbackContainer) {
        _renderInlineShellFeedback(state.singleFeedbackContainer, null, result, {
          shell,
          textarea: state.textarea,
          keepEditable: false,
          isMulti: false,
        });
      }
    }
    _syncCheckButtonState();
  };

  OpenAnswerUI.isFlashcardMode = function isFlashcardMode() {
    return !!state.isFlashcardMode;
  };

  OpenAnswerUI.handleFlashcardShortcut = function handleFlashcardShortcut(ev) {
    if (!state.isFlashcardMode || state.isLocked) return false;
    if (!state.flashcardRevealed) {
      if (ev.key === " " || ev.key === "Spacebar" || ev.key === "Enter") {
        if (state.flashcardRevealBtn && typeof state.flashcardRevealBtn.click === "function") {
          if (typeof ev.preventDefault === "function") ev.preventDefault();
          state.flashcardRevealBtn.click();
          return true;
        }
      }
      return false;
    }
    if (ev.key === "1" || ev.key === "ArrowLeft") {
      if (state.flashcardForgotBtn && !state.flashcardForgotBtn.disabled) {
        if (typeof ev.preventDefault === "function") ev.preventDefault();
        state.flashcardForgotBtn.click();
        return true;
      }
    }
    if (ev.key === "2" || ev.key === "ArrowRight") {
      if (state.flashcardKnowBtn && !state.flashcardKnowBtn.disabled) {
        if (typeof ev.preventDefault === "function") ev.preventDefault();
        state.flashcardKnowBtn.click();
        return true;
      }
    }
    return false;
  };

  OpenAnswerUI.isAnswerValid = function isAnswerValid() {
    if (state.isFlashcardMode) return true;
    if (state.isMultiQuestion && state.questions.length > 0) {
      if (state.displayMode === "sequential") {
        // Still block full-task submit on intermediate sequential steps
        if (state.currentStepIndex < state.questions.length - 1) {
          return false;
        }
        return true;
      }
      return true;
    }
    return true;
  };

  OpenAnswerUI.handlePrimaryShortcut = function handlePrimaryShortcut(ev) {
    if (!state.isMultiQuestion || state.displayMode !== "sequential" || !state.questions.length) {
      return false;
    }
    const isLastStep = state.currentStepIndex >= state.questions.length - 1;
    if (isLastStep) {
      return false;
    }
    // On intermediate sequential steps (1..N-1), NEVER fall through to full-task submit.
    if (ev && typeof ev.preventDefault === "function") {
      ev.preventDefault();
    }
    if (state.root && state.root.querySelector('[data-openanswerui="manual-judgement"]')) {
      return true;
    }
    const btn = state.activeStepActionBtn;
    if (btn && btn.isConnected && !btn.disabled && typeof btn.click === "function") {
      btn.click();
    }
    return true;
  };

  OpenAnswerUI.hasPendingStepJudgement = function hasPendingStepJudgement() {
    return Boolean(
      state.root &&
      typeof state.root.querySelector === "function" &&
      state.root.querySelector('[data-openanswerui="manual-judgement"]')
    );
  };

  OpenAnswerUI.restoreInput = function restoreInput(draft) {
    try {
      if (!draft || typeof draft !== "object") return;

      if (state.isMultiQuestion && state.questions.length > 0) {
        _setInputLocked(false);
        const answers = (draft.answers && typeof draft.answers === "object") ? draft.answers : null;
        const singleAnswer = draft.answer != null ? String(draft.answer) : "";

        if (draft.question_overrides && typeof draft.question_overrides === "object") {
          state.stepOverrides = { ...draft.question_overrides };
        }
        if (draft.step_results && typeof draft.step_results === "object") {
          state.stepResults = { ...draft.step_results };
        }
        if (draft.step_locked && typeof draft.step_locked === "object") {
          state.stepLocked = { ...draft.step_locked };
        }

        state.questions.forEach((q, idx) => {
          const qid = String(q.id);
          let val = "";
          if (answers && answers[qid] != null) {
            val = String(answers[qid]);
          } else if (idx === 0 && singleAnswer) {
            val = singleAnswer;
          }
          if (val) {
            state.stepAnswers[qid] = val;
            if (state.textareas[qid]) {
              state.textareas[qid].value = val;
              _resetShellVisualState(state.answerShells[qid], state.textareas[qid]);
            }
          }
        });

        if (state.displayMode === "sequential") {
          if (draft.current_step_index != null && Number.isFinite(Number(draft.current_step_index))) {
            state.currentStepIndex = Math.max(
              0,
              Math.min(Math.trunc(Number(draft.current_step_index)), state.questions.length - 1)
            );
          }
          if (typeof state.renderSequentialStepFn === "function") {
            state.renderSequentialStepFn();
          } else if (state.textarea) {
            const activeQ = state.questions[state.currentStepIndex] || state.questions[0];
            const activeQid = String(activeQ.id);
            state.textarea.value = state.stepAnswers[activeQid] || _getTextareaValue(activeQid) || "";
          }
        } else if (state.textarea) {
          const firstQid = String(state.questions[0].id);
          state.textarea.value = _getTextareaValue(firstQid) || singleAnswer;
        }

        _syncCheckButtonState();
        return;
      }

      const answer = draft.answer != null ? String(draft.answer) : "";
      if (state.textarea) {
        _setInputLocked(false);
        _resetShellVisualState(state.answerShell, state.textarea);
        state.textarea.value = answer;
        _syncCheckButtonState();
      }
    } catch (e) {
      console.warn("[OpenAnswerUI] restoreInput error:", e);
    }
  };

  OpenAnswerUI.cleanup = function cleanup() {
    if (typeof document !== "undefined") {
      const btn = document.getElementById("check-answer-btn");
      if (btn) {
        if (btn.hasAttribute("data-openanswer-empty")) {
          _setHostCheckBtnState(btn, false);
        }
        if (state.isFlashcardMode) {
          btn.classList.remove("hidden");
        }
      }
    }
    _resetState();
  };

  global.OpenAnswerUI = OpenAnswerUI;
  global.OpenAnswerUIImageLightbox = {
    open: _openImageLightboxSmart,
  };
})(typeof window !== "undefined" ? window : this);
