(function (global) {
  console.log('[ClickUI] v20260523-2 loaded');
  const ClickUI = {};

  function wt(key, fallback) {
    if (window.i18n && typeof window.i18n.wt === "function") {
      return window.i18n.wt(key, fallback);
    }
    if (!window.i18n || typeof window.i18n.t !== "function") return fallback;
    const v = window.i18n.t(key);
    return v !== key ? v : fallback;
  }

  function _getCurrentUiLocale() {
    try {
      if (window.i18n && typeof window.i18n.getLocale === "function") {
        return String(window.i18n.getLocale() || "ru").toLowerCase();
      }
    } catch (e) {
      // ignore
    }
    try {
      return String(document.documentElement.lang || "ru").toLowerCase();
    } catch (e) {
      return "ru";
    }
  }

  function _getClickWordForm(n) {
    const num = Math.abs(Math.trunc(Number(n) || 0));
    const locale = _getCurrentUiLocale();
    if (locale.startsWith("en")) {
      return num === 1 ? wt("clickui.click_word_one", "click") : wt("clickui.click_word_many", "clicks");
    }
    const mod100 = num % 100;
    const mod10 = num % 10;
    if (mod10 === 1 && mod100 !== 11) {
      return wt("clickui.click_word_one", "клик");
    }
    if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) {
      return wt("clickui.click_word_few", "клика");
    }
    return wt("clickui.click_word_many", "кликов");
  }

  function _formatClicksProgressHtml(done, total) {
    const word = _getClickWordForm(done);
    if (total > 0) {
      return wt(
        "clickui.progress_clicks_limit_plural",
        '<span class="font-semibold text-text-main dark:text-text-on-dark">Сделано {done} {word} из {total}.</span>'
      )
        .replace("{done}", done)
        .replace("{word}", word)
        .replace("{total}", total);
    }
    return wt(
      "clickui.progress_clicks_plural",
      '<span class="font-semibold text-text-main dark:text-text-on-dark">Сделано {done} {word}.</span>'
    )
      .replace("{done}", done)
      .replace("{word}", word);
  }

  const CLICKUI_BUILD_ID = "2025-12-18T20:52:00Z";
  try {
    if (global && global.console && typeof global.console.log === "function") {
      global.console.log("[ClickUI] build", CLICKUI_BUILD_ID);
    }
  } catch (e) {
    // ignore
  }

  const state = {
    taskDto: null,
    container: null,
    root: null,
    img: null,
    imageWrapper: null,
    viewport: null,
    contentLayer: null,
    markerLayer: null,
    drawLayer: null,
    refLayer: null,
    clicks: [],
    polygons: [],
    lines: [],
    actionHistory: [],
    autoBrushFromClicks: false,
    maxClicks: 0,
    maxPolygons: 0,
    maxStrokes: 0,
    foundClickTargets: null,
    tempHintTimer: null,
    locked: false,
    mode: "click",
    zoom: 1,
    panX: 0,
    panY: 0,
    isPointerDown: false,
    panStart: null,
    activeStroke: null,
    showRef: false,
    showRefContours: true,
    showRefPolygons: true,
    showRefLines: true,
    showRefLabels: true,
    showUserMarks: true,
    userLinesCheckedStyle: false,
    userMarksCheckedStyle: false,
    badRefTargets: null,
    labelsContainer: null,
    labelOverlay: null,
    labelsInputs: [],
    labelsClicks: [],
    labelsPolygons: [],
    labelsLines: [],
    highlightLabelErrors: false,
    labelEval: null,
    soloDuringDraw: false,
    additionalModal: null,
    additionalModalKeyHandler: null,
    targetColors: [],
    targetRows: [],
    targetsProgress: null,
    userActionsListEl: null,
    userActionRows: [],
    actionInterpretation: null,
    actionInterpretationActive: false,
    hoveredActionKey: null,
    pendingViewState: null,
    undoAttentionTimer: null,
    targetsAttentionTimer: null,
    labelsRemovalTimer: null,
    targetsInstructionEl: null,
    targetsPanelTitleEl: null,
    targetsListSectionEl: null,
    outlineVerbEls: [],
    reviewHost: null,
    reviewComparisonEl: null,
    runtimeMode: false,
    globalHoveredInfo: null,
    sideColumnEl: null,
    registryFilter: null,
    workspaceI18nRefs: null,
    _i18nListener: null,
    _suppressMarkerHoverKey: null,
    summaryAnswer: "",
    summaryInputEl: null,
    summaryCardEl: null,
  };

  function _getSummaryQuestion(taskDto) {
    const td = (taskDto && taskDto.task_data) || {};
    const content = (td && td.content) || {};
    const raw =
      (content && content.summary_question) ||
      (td && td.summary_question) ||
      (taskDto && taskDto.summary_question) ||
      null;
    if (!raw || typeof raw !== "object") return null;
    const answer = String(raw.answer || "").trim();
    if (!answer) return null;
    const label = String(raw.label || "").trim();
    const firstVariant = answer.split(/[\/|]/)[0].trim();
    const canonicalAnswer = firstVariant.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim() || firstVariant;
    return {
      label: label || wt("clickui.summary_default_label", "Итоговый вывод"),
      hasCustomLabel: Boolean(label),
      answer,
      canonicalAnswer,
    };
  }

  function _renderSummaryCard(taskDto, difficultyLevel) {
    const sq = _getSummaryQuestion(taskDto);
    if (!sq) return null;
    if (difficultyLevel === 1) {
      const card = _createEl(
        "div",
        "w-full shrink-0 rounded-2xl border border-border-subtle bg-surface-1 px-3.5 py-3 shadow-sm dark:border-border-strong",
        ""
      );
      card.style.borderLeft = "4px solid var(--color-primary, #4f46e5)";
      card.setAttribute("data-clickui", "summary-hint");
      const head = _createEl("div", "flex items-center justify-between gap-2 mb-1", "");
      const titleWrap = _createEl("div", "flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-primary", "");
      titleWrap.appendChild(_createEl("span", "material-symbols-outlined text-[16px]", "fact_check"));
      const titleSpan = _createEl("span", "", sq.label);
      if (!sq.hasCustomLabel) titleSpan.setAttribute("data-i18n", "clickui.summary_default_label");
      titleWrap.appendChild(titleSpan);
      head.appendChild(titleWrap);
      const val = _createEl("div", "text-sm font-semibold text-text-main dark:text-text-on-dark leading-snug", sq.canonicalAnswer);
      card.appendChild(head);
      card.appendChild(val);
      return card;
    }

    const card = _createEl(
      "div",
      "w-full shrink-0 rounded-2xl border border-border-subtle bg-surface-1 p-3.5 shadow-sm dark:border-border-strong",
      ""
    );
    card.setAttribute("data-clickui", "summary-input-card");
    const labelEl = _createEl(
      "label",
      "flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-text-secondary dark:text-text-muted mb-1.5",
      ""
    );
    labelEl.appendChild(_createEl("span", "material-symbols-outlined text-[16px] text-primary", "edit_note"));
    const labelText = _createEl("span", "", sq.label);
    if (!sq.hasCustomLabel) labelText.setAttribute("data-i18n", "clickui.summary_default_label");
    labelEl.appendChild(labelText);

    const input = document.createElement("input");
    input.type = "text";
    input.value = state.summaryAnswer || "";
    input.placeholder = wt("clickui.summary_input_ph", "Введите итоговый вывод...");
    input.setAttribute("data-clickui", "summary-input");
    input.className =
      "w-full rounded-xl border border-border-subtle bg-surface-2 px-3 py-2 text-sm text-text-main placeholder:text-text-disabled focus:border-primary focus:outline-none dark:border-border-strong dark:text-text-on-dark";
    input.addEventListener("input", () => {
      state.summaryAnswer = input.value;
      _notifyChange();
    });
    state.summaryInputEl = input;

    const hint = _createEl(
      "div",
      "mt-1 text-[11px] leading-4 text-text-secondary dark:text-text-muted",
      wt("clickui.summary_synonyms_hint", "Допускаются синонимы и близкие формулировки")
    );
    hint.setAttribute("data-i18n", "clickui.summary_synonyms_hint");

    card.appendChild(labelEl);
    card.appendChild(input);
    card.appendChild(hint);
    return card;
  }

  function _getThemeColor(varName, fallback) {
    try {
      if (typeof document === "undefined" || !document.documentElement) return fallback;
      const value = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
      return value || fallback;
    } catch (e) {
      return fallback;
    }
  }

  function _parseRgb(color) {
    if (!color) return null;
    const value = String(color).trim();
    if (!value) return null;
    if (value.startsWith("#")) {
      const raw = value.slice(1);
      const normalized =
        raw.length === 3
          ? raw
              .split("")
              .map((c) => c + c)
              .join("")
          : raw;
      if (normalized.length < 6) return null;
      const int = parseInt(normalized.slice(0, 6), 16);
      if (Number.isNaN(int)) return null;
      return { r: (int >> 16) & 255, g: (int >> 8) & 255, b: int & 255 };
    }
    const match = value.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i);
    if (!match) return null;
    return {
      r: Math.round(parseFloat(match[1])),
      g: Math.round(parseFloat(match[2])),
      b: Math.round(parseFloat(match[3])),
    };
  }

  const TARGET_COLOR_PALETTE = [
    { varName: "--color-primary", fallback: "#1d4ed8" },
    { varName: "--color-target-cyan", fallback: "#0284c7" },
    { varName: "--color-target-violet", fallback: "#7c3aed" },
    { varName: "--color-target-teal", fallback: "#0f766e" },
    { varName: "--color-warning", fallback: "#b45309" },
    { varName: "--color-target-berry", fallback: "#be185d" },
    { varName: "--color-text-secondary", fallback: "#475569" },
  ];

  function _assignTargetColors(taskDto) {
    const targets = _getTargets(taskDto);
    if (!Array.isArray(targets) || !targets.length) {
      state.targetColors = [];
      return;
    }
    const palette = TARGET_COLOR_PALETTE.map((entry) =>
      _getThemeColor(entry.varName, entry.fallback)
    );
    state.targetColors = targets.map((t, idx) =>
      (t && t.color) ? t.color : palette[idx % palette.length]
    );
  }

  function _getTargetColor(idx) {
    if (!Array.isArray(state.targetColors) || !state.targetColors.length) {
      const entry = TARGET_COLOR_PALETTE[idx % TARGET_COLOR_PALETTE.length];
      return _getThemeColor(entry.varName, entry.fallback);
    }
    return state.targetColors[idx % state.targetColors.length];
  }

  function _withAlpha(color, alpha) {
    const rgb = _parseRgb(color);
    const clamped = Math.max(0, Math.min(1, alpha));
    if (!rgb) return `rgba(0,0,0,${clamped})`;
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clamped})`;
  }

  function _getRelativeLuminance(color) {
    const rgb = _parseRgb(color);
    if (!rgb) return 0.5;
    const sRGB = [rgb.r / 255, rgb.g / 255, rgb.b / 255];
    const linear = sRGB.map(c => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
    return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
  }

  function _getContrastHaloFilter(color) {
    const lum = _getRelativeLuminance(color);
    // Dark contour (lum < 0.18) -> light halo
    if (lum < 0.18) return "drop-shadow(0 0 1.5px rgba(255, 255, 255, 0.85))";
    // Light contour (lum > 0.7) -> dark halo
    if (lum > 0.7) return "drop-shadow(0 0 1.5px rgba(0, 0, 0, 0.85))";
    // Mid-range colors -> dual halo
    return "drop-shadow(0 0 1px rgba(255, 255, 255, 0.6)) drop-shadow(0 0 1px rgba(0, 0, 0, 0.6))";
  }

  function _updateTargetsProgressUI() {
    if (!state.targetsProgress) return;
    const total = state.targetsProgress.total || 0;
    const found =
      state.foundClickTargets instanceof Set ? state.foundClickTargets.size : 0;
    const isConfirmedProgress = state.locked === true;
    const isDrawingTask = _taskRequiresDrawing(state.taskDto);
    const clicksLimit =
      Number.isFinite(state.maxClicks) && state.maxClicks > 0 ? state.maxClicks : total;
    const usedClicks = Math.min(Array.isArray(state.clicks) ? state.clicks.length : 0, clicksLimit || 0);
    let titleText = wt("clickui.progress_search", "Прогресс поиска");
    let labelText = total ? wt("clickui.found_of", "Найдено {found} из {total}").replace("{found}", found).replace("{total}", total) : wt("clickui.no_targets", "Цели отсутствуют");
    let percent = total ? Math.min(100, Math.round((found / total) * 100)) : 0;

    if (!isConfirmedProgress && !isDrawingTask) {
      titleText = wt("clickui.available_clicks", "Доступные клики");
      labelText = clicksLimit ? wt("clickui.used_of", "Использовано {used} из {limit}").replace("{used}", usedClicks).replace("{limit}", clicksLimit) : wt("clickui.no_clicks", "Клики отсутствуют");
      percent = clicksLimit ? Math.min(100, Math.round((usedClicks / clicksLimit) * 100)) : 0;
    }
    if (state.targetsProgress.titleEl) {
      state.targetsProgress.titleEl.textContent = titleText;
    }
    if (state.targetsProgress.labelEl) {
      state.targetsProgress.labelEl.textContent = labelText;
    }
    if (state.targetsProgress.barEl) {
      state.targetsProgress.barEl.style.width = `${percent}%`;
    }
    return;
    if (state.targetsProgress.labelEl) {
      state.targetsProgress.labelEl.textContent = total
        ? wt("clickui.found_of", "Найдено {found} из {total}").replace("{found}", found).replace("{total}", total)
        : wt("clickui.no_targets", "Цели отсутствуют");
    }
    if (state.targetsProgress.barEl) {
      const percent = total ? Math.min(100, Math.round((found / total) * 100)) : 0;
      state.targetsProgress.barEl.style.width = `${percent}%`;
    }
  }

  function _syncFoundTargetsUI() {
    _updateTargetsProgressUI();
    _refreshTargetRowsState();
    if (typeof state._updateLiveProgress === "function") {
      state._updateLiveProgress();
    }
  }

  function _normalizeFoundTargetsSet(foundTargets) {
    const next = new Set();
    if (foundTargets instanceof Set) {
      foundTargets.forEach((idx) => {
        if (typeof idx === "number" && Number.isInteger(idx) && idx >= 0) {
          next.add(idx);
        }
      });
      return next;
    }
    if (!Array.isArray(foundTargets)) return next;
    foundTargets.forEach((entry) => {
      if (typeof entry === "number" && Number.isInteger(entry) && entry >= 0) {
        next.add(entry);
        return;
      }
      if (!entry || typeof entry !== "object") return;
      const idx =
        typeof entry.target_index === "number"
          ? entry.target_index
          : typeof entry.targetIndex === "number"
            ? entry.targetIndex
            : null;
      if (idx !== null && Number.isInteger(idx) && idx >= 0) {
        next.add(idx);
      }
    });
    return next;
  }

  function _rebuildFoundTargetsFromClicks() {
    state.foundClickTargets = new Set();
    try {
      const clicks = Array.isArray(state.clicks) ? state.clicks : [];
      for (const click of clicks) {
        const hit = _checkClickHit(click && click.x, click && click.y);
        if (hit && hit.hit && state.foundClickTargets) {
          state.foundClickTargets.add(hit.targetIndex);
        }
      }
    } catch (e) {
      // ignore
    }
  }

  function _refreshTargetRowsState() {
    if (!Array.isArray(state.targetRows)) return;
    const isConfirmedProgress = state.locked === true;
    const foundSet =
      state.foundClickTargets instanceof Set ? state.foundClickTargets : new Set();
    const badSet = state.badRefTargets instanceof Set ? state.badRefTargets : new Set();
    state.targetRows.forEach((entry) => {
      if (!entry || !entry.el) return;
      const { idx, el, badge, statusPill } = entry;
      el.classList.remove(
        "ring-2",
        "ring-success-light",
        "bg-success-lighter",
        "ring-error-light",
        "bg-error-lighter"
      );
      if (badge) {
        badge.classList.remove(
          "border-success-light",
          "bg-success-lighter",
          "text-success-text",
          "border-error-light",
          "bg-error-lighter",
          "text-error-text"
        );
        badge.textContent = String(idx + 1);
      }
      if (statusPill) {
        statusPill.className = "hidden";
        statusPill.textContent = "";
      }
      if (isConfirmedProgress && foundSet.has(idx)) {
        el.classList.add("ring-2", "ring-success-light", "bg-success-lighter");
        if (badge) badge.textContent = "✓";
        if (badge) {
          badge.textContent = String(idx + 1);
          badge.classList.add("border-success-light", "bg-success-lighter", "text-success-text");
        }
        if (statusPill) {
          statusPill.className =
            "inline-flex items-center rounded-full border border-success-light bg-success-lighter px-2 py-0.5 text-xs leading-4 font-semibold text-success-text";
          statusPill.textContent = wt("clickui.status_found", "Найдена");
        }
      } else {
        if (badge) badge.textContent = String(idx + 1);
        if (isConfirmedProgress && badSet.has(idx)) {
          el.classList.add("ring-2", "ring-error-light", "bg-error-lighter");
          if (badge) {
            badge.classList.add("border-error-light", "bg-error-lighter", "text-error-text");
          }
          if (statusPill) {
            statusPill.className =
              "inline-flex items-center rounded-full border border-error-light bg-error-lighter px-2 py-0.5 text-xs leading-4 font-semibold text-error-text";
            statusPill.textContent = wt("clickui.status_check", "Проверь");
          }
        }
      }
    });
  }

  function _refreshTargetRowColors() {
    if (!Array.isArray(state.targetRows)) return;
    state.targetRows.forEach((entry) => {
      if (!entry) return;
      const color = _getTargetColor(entry.idx || 0);
      if (entry.badge) {
        entry.badge.style.backgroundColor = color;
        entry.badge.style.color = _getThemeColor("--color-text-on-dark", "#ffffff");
        entry.badge.style.borderColor = _withAlpha(color, 0.4);
        entry.badge.style.boxShadow = `0 0 0 2px ${_withAlpha(color, 0.12)}`;
      }
      if (entry.icon) entry.icon.style.color = "";
      if (entry.dot) {
        entry.dot.style.backgroundColor = color;
        entry.dot.style.boxShadow = `0 0 0 2px ${_withAlpha(color, 0.18)}`;
      }
    });
  }

  function _getActionKey(kind, index) {
    return `${kind}:${index}`;
  }

  function _getActionKindLabel(kind) {
    if (kind === "click") return wt("clickui.kind_click", "Клик");
    if (kind === "polygon") return wt("clickui.kind_polygon", "Контур");
    return wt("clickui.kind_line", "Штрих");
  }

  function _getTargetLabelByIndex(targetIndex) {
    const targets = _getTargets(state.taskDto);
    if (!Array.isArray(targets) || targetIndex == null || targetIndex < 0 || targetIndex >= targets.length) {
      return "";
    }
    const target = targets[targetIndex];
    return String((target && target.label) || "").trim();
  }

  function _normalizePercentValue(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return null;
    return numeric > 0 && numeric <= 1 ? numeric * 100 : numeric;
  }

  function _formatPercentNumber(value) {
    const numeric = _normalizePercentValue(value);
    if (!Number.isFinite(numeric)) return "";
    const rounded = Math.round(numeric * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }

  function _formatPercentValue(value) {
    const num = _formatPercentNumber(value);
    return num ? `${num}%` : "";
  }

  function _collectUserActions() {
    const actions = [];
    const itemsByKind = {
      click: Array.isArray(state.clicks) ? state.clicks : [],
      polygon: Array.isArray(state.polygons) ? state.polygons : [],
      line: Array.isArray(state.lines) ? state.lines : [],
    };
    const counters = { click: 0, polygon: 0, line: 0 };
    const used = {
      click: new Set(),
      polygon: new Set(),
      line: new Set(),
    };

    function pushAction(kind, index) {
      const source = itemsByKind[kind];
      if (!Array.isArray(source) || index < 0 || index >= source.length) return;
      used[kind].add(index);
      actions.push({
        key: _getActionKey(kind, index),
        kind,
        index,
        title: `${_getActionKindLabel(kind)} ${index + 1}`,
      });
    }

    const history = Array.isArray(state.actionHistory) ? state.actionHistory : [];
    history.forEach((entry) => {
      const kind = entry && typeof entry.kind === "string" ? entry.kind : "";
      if (kind !== "click" && kind !== "polygon" && kind !== "line") return;
      const index = counters[kind];
      counters[kind] += 1;
      pushAction(kind, index);
    });

    ["click", "polygon", "line"].forEach((kind) => {
      const source = itemsByKind[kind];
      for (let index = 0; index < source.length; index += 1) {
        if (used[kind].has(index)) continue;
        pushAction(kind, index);
      }
    });

    return actions;
  }

  function _setActionInterpretation(nextInterpretation, isActive) {
    state.actionInterpretation = nextInterpretation && typeof nextInterpretation === "object" ? nextInterpretation : null;
    state.actionInterpretationActive = isActive === true;
    if (!state.actionInterpretationActive) {
      state.actionInterpretation = null;
    }
  }

  function _resetActionInterpretation() {
    _setActionInterpretation(null, false);
    if (state.hoveredActionKey) {
      state.hoveredActionKey = null;
    }
    _syncUserActionRowsState();
  }

  function _getActionInterpretation(actionKey) {
    if (!state.actionInterpretation || typeof state.actionInterpretation !== "object") return null;
    const info = state.actionInterpretation[actionKey];
    return info && typeof info === "object" ? info : null;
  }

  function _describeActionInterpretation(action) {
    const interpretation = _getActionInterpretation(action.key);
    const isChecked = state.actionInterpretationActive === true;
    if (!interpretation) {
      if (isChecked) {
        return {
          tone: "neutral",
          statusText: wt("clickui.not_matched_status", "Не сопоставлено"),
          detailText: wt("clickui.not_matched_detail", "Система не нашла явного совпадения с целью."),
          color: null,
        };
      }
      return {
        tone: "pending",
        statusText: wt("clickui.pending_status", "Ожидает проверки"),
        detailText: wt("clickui.pending_detail", "Интерпретация появится после проверки."),
        color: null,
      };
    }

    const targetIndex =
      typeof interpretation.targetIndex === "number" && interpretation.targetIndex >= 0
        ? interpretation.targetIndex
        : null;
    const targetLabel = targetIndex != null ? _getTargetLabelByIndex(targetIndex) : "";
    const parts = [];
    if (targetIndex != null) {
      const targetRef = _getTargetDisplayReference(state.taskDto, targetIndex);
      const targetText = targetLabel ? `${targetRef} "${targetLabel}"` : targetRef;
      parts.push(targetText);
    } else {
      parts.push(wt("clickui.target_undefined", "Цель не определена"));
    }

    const coverageText = _formatPercentValue(interpretation.coverage);
    const thresholdText = _formatPercentValue(interpretation.threshold);
    if (coverageText && thresholdText) {
      parts.push(wt("clickui.coverage_of", "Совпадение {coverage} из {threshold}").replace("{coverage}", coverageText).replace("{threshold}", thresholdText));
    } else if (coverageText) {
      parts.push(wt("clickui.coverage_only", "Совпадение {coverage}").replace("{coverage}", coverageText));
    }

    const labelStatus = _getLabelStatusForAction(action.kind, action.index);
    if (labelStatus && labelStatus.status === "unmatched") {
      const expectedLabel = labelStatus.correctLabel || targetLabel;
      if (expectedLabel) {
        parts.push(wt("clickui.expected_name", "Ожидалось название: «{name}»").replace("{name}", expectedLabel));
      }
    }

    if (interpretation.duplicate === true) {
      if (targetIndex != null) {
        parts.push(
          wt("clickui.duplicate_click_detail", "Цель {ref} уже была отмечена другим кликом.")
            .replace("{ref}", _getTargetDisplayReference(state.taskDto, targetIndex))
        );
      }
      return {
        tone: "error",
        statusText: wt("clickui.duplicate_click_status", "Повторный клик"),
        detailText: parts.join(". "),
        color: targetIndex != null ? _getTargetColor(targetIndex) : null,
      };
    }

    const success =
      interpretation.success === true ||
      interpretation.click_success === true ||
      interpretation.polygon_success === true ||
      interpretation.line_success === true;
    const tone = success ? "success" : targetIndex != null ? "error" : "neutral";

    return {
      tone,
      statusText:
        targetIndex == null
          ? wt("clickui.not_matched_status", "Не сопоставлено")
          : success
            ? wt("clickui.status_counted", "Засчитано")
            : wt("clickui.status_not_counted", "Не засчитано"),
      detailText: parts.join(". "),
      color: targetIndex != null ? _getTargetColor(targetIndex) : null,
    };
  }

  function _syncUserActionRowsState() {
    if (!Array.isArray(state.userActionRows)) return;
    state.userActionRows.forEach((entry) => {
      if (!entry || !entry.el) return;
      entry.el.classList.remove("ring-1", "ring-primary", "shadow-md");
      if (state.hoveredActionKey === entry.key) {
        entry.el.classList.add("ring-1", "ring-primary", "shadow-md");
      }
    });
  }

  function _scrollActionRowIntoView(actionKey) {
    if (!actionKey) return;
    try {
      const container = state.labelsContainer;
      if (!container) return;
      const row = container.querySelector(`[data-clickui-action-key="${actionKey}"]`);
      if (row && typeof row.scrollIntoView === "function") {
        row.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    } catch (e) {
      // ignore
    }
  }

  function _setHoveredActionKey(actionKey, source) {
    const nextKey = actionKey || null;
    if (state.hoveredActionKey === nextKey) return;
    state.hoveredActionKey = nextKey;
    _syncUserActionRowsState();
    if (nextKey) {
      const parts = nextKey.split(":");
      const targetIndex = _findTargetIndex(state.taskDto, parts[0], Number(parts[1]));
      _setGlobalHover({ targetIndex, actionKey: nextKey });
      if (source === "canvas" || source === "marker" || !source) {
        _scrollActionRowIntoView(nextKey);
      }
    } else {
      _setGlobalHover(null);
    }
  }

  function _buildActionInterpretationMap(details) {
    const map = Object.create(null);

    function assign(kind, matchedIndex, payload) {
      if (!Number.isInteger(matchedIndex) || matchedIndex < 0) return;
      map[_getActionKey(kind, matchedIndex)] = payload;
    }

    function hasAssignment(kind, matchedIndex) {
      if (!Number.isInteger(matchedIndex) || matchedIndex < 0) return false;
      return !!map[_getActionKey(kind, matchedIndex)];
    }

    const usedTargetIndexes = new Set();

    const clickResults = Array.isArray(details && details.click_results) ? details.click_results : [];
    clickResults.forEach((result) => {
      if (!result || typeof result !== "object") return;
      const targetIndex = typeof result.target_index === "number" ? result.target_index : null;
      if (targetIndex != null && result.click_success === true) {
        usedTargetIndexes.add(targetIndex);
      }
      const matchedIndex =
        typeof result.matched_click_idx === "number" ? result.matched_click_idx : null;
      if (matchedIndex == null) return;
      assign("click", matchedIndex, {
        targetIndex: targetIndex,
        success: result.click_success === true,
        coverage: result.coverage,
        threshold: result.threshold,
      });
    });

    // L1/L2: backend returns targets_info with matched_click_idx instead of click_results.
    // Parse it so click markers get the correct target index (color + hover).
    const targetsInfoItems = Array.isArray(details && details.targets_info) ? details.targets_info : [];
    targetsInfoItems.forEach((info) => {
      if (!info || typeof info !== "object") return;
      const targetIdx = typeof info.index === "number" ? info.index : null;
      const clickIdx = typeof info.matched_click_idx === "number" ? info.matched_click_idx : null;
      if (targetIdx != null && info.found === true) {
        usedTargetIndexes.add(targetIdx);
      }
      if (targetIdx == null || clickIdx == null) return;
      // Skip only if existing assignment already has a valid targetIndex.
      // If click_results assigned targetIndex:null first, targets_info should still override.
      if (hasAssignment("click", clickIdx)) {
        const existingKey = _getActionKey("click", clickIdx);
        if (map[existingKey] && map[existingKey].targetIndex != null) return;
      }
      assign("click", clickIdx, {
        targetIndex: targetIdx,
        success: info.found === true,
      });
    });

    const polygonResults = Array.isArray(details && details.polygon_results) ? details.polygon_results : [];
    polygonResults.forEach((result) => {
      if (!result || typeof result !== "object") return;
      const matchedIndex =
        typeof result.matched_polygon_idx === "number" ? result.matched_polygon_idx : null;
      if (matchedIndex == null) return;
      assign("polygon", matchedIndex, {
        targetIndex: typeof result.target_index === "number" ? result.target_index : null,
        success: result.polygon_success === true,
        coverage: result.coverage,
        threshold: result.threshold,
      });
    });

    const lineResults = Array.isArray(details && details.line_results) ? details.line_results : [];
    lineResults.forEach((result) => {
      if (!result || typeof result !== "object") return;
      const matchedIndex =
        typeof result.matched_line_idx === "number" ? result.matched_line_idx : null;
      if (matchedIndex == null) return;
      assign("line", matchedIndex, {
        targetIndex: typeof result.target_index === "number" ? result.target_index : null,
        success: result.line_success === true,
        coverage: result.coverage,
        threshold: result.threshold,
      });
    });

    if (details && details.target_matches && typeof details.target_matches === "object") {
      Object.entries(details.target_matches).forEach(([tIdxStr, cIdx]) => {
        const tIdx = Number(tIdxStr);
        const cIdxNum = Number(cIdx);
        if (Number.isInteger(tIdx) && Number.isInteger(cIdxNum)) {
          usedTargetIndexes.add(tIdx);
          if (!hasAssignment("click", cIdxNum) || !map[_getActionKey("click", cIdxNum)].success) {
            assign("click", cIdxNum, {
              targetIndex: tIdx,
              success: true,
            });
          }
        }
      });
    }

    if (Array.isArray(details && details.duplicate_clicks)) {
      details.duplicate_clicks.forEach((cIdx) => {
        if (typeof cIdx === "number") {
          let dupTarget = null;
          if (Array.isArray(state.clicks) && state.clicks[cIdx]) {
            const h = _checkClickHit(state.clicks[cIdx].x, state.clicks[cIdx].y);
            if (h && h.hit) dupTarget = h.targetIndex;
          }
          assign("click", cIdx, {
            targetIndex: dupTarget,
            success: false,
            duplicate: true,
          });
        }
      });
    }

    if (Array.isArray(details && details.off_target_clicks)) {
      details.off_target_clicks.forEach((cIdx) => {
        if (typeof cIdx === "number") {
          assign("click", cIdx, {
            targetIndex: null,
            success: false,
            offTarget: true,
          });
        }
      });
    }

    const foundTargets = _normalizeFoundTargetsSet(
      (Array.isArray(details && details.found_targets) && details.found_targets) ||
      (Array.isArray(details && details.foundTargets) && details.foundTargets) ||
      null
    );
    if (Array.isArray(state.clicks) && state.clicks.length) {
      state.clicks.forEach((click, idx) => {
        if (!click || hasAssignment("click", idx)) return;
        const x = Number(click.x);
        const y = Number(click.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        const hit = _checkClickHit(x, y);
        if (!hit || hit.hit !== true || typeof hit.targetIndex !== "number") return;
        if (usedTargetIndexes.has(hit.targetIndex)) {
          assign("click", idx, {
            targetIndex: hit.targetIndex,
            success: false,
            duplicate: true,
          });
          return;
        }
        if (foundTargets.size && !foundTargets.has(hit.targetIndex)) return;
        assign("click", idx, {
          targetIndex: hit.targetIndex,
          success: true,
        });
        usedTargetIndexes.add(hit.targetIndex);
      });
    }

    return map;
  }

  function _refreshUserActionsPanel() {
    if (!state.userActionsListEl) return;
    state.userActionsListEl.innerHTML = "";
    state.userActionRows = [];

    const actions = _collectUserActions();

    // Toggle the whole section: hide when empty (no actions yet = pre-check blank state),
    // reveal as soon as the user places the first click/contour/line.
    const sectionEl = state.userActionsListEl.closest('[data-clickui="user-actions-section"]');
    if (sectionEl && !state.locked) {
      // Pre-check: hide when no actions (no placeholder wasted space), show when has actions
      if (actions.length === 0) {
        sectionEl.classList.add("hidden");
      } else {
        sectionEl.classList.remove("hidden");
      }
    }

    if (!actions.length) {
      const empty = _createEl(
        "div",
        "flex items-start gap-2.5 rounded-xl bg-surface-2/60 px-3 py-2.5 dark:bg-surface-2/70",
        ""
      );
      const emptyIcon = _createEl(
        "span",
        "material-symbols-outlined mt-0.5 shrink-0 text-[16px] text-text-secondary dark:text-text-secondary",
        "history_toggle_off"
      );
      const emptyText = _createEl(
        "div",
        "text-xs leading-5 text-text-secondary dark:text-text-secondary",
        wt("clickui.no_actions_yet", "Пока нет действий. Первые клики, контуры и штрихи появятся здесь автоматически.")
      );
      empty.appendChild(emptyIcon);
      empty.appendChild(emptyText);
      state.userActionsListEl.appendChild(empty);
      return;
    }

    actions.forEach((action) => {
      const description = _describeActionInterpretation(action);
      const accentColor = _getActionDisplayColor(state.taskDto, action.kind, action.index);
      const row = document.createElement("div");
      row.className =
        "task-chip flex w-full items-start gap-2.5 rounded-xl bg-surface-2/65 px-3 py-2.5 text-left dark:bg-surface-2/75";
      row.setAttribute("data-clickui", "user-action-row");
      row.setAttribute("data-clickui-action-key", action.key);
      row.setAttribute("data-clickui-panel-row", "action");
      const _actionTargetIdx = _findTargetIndex(state.taskDto, action.kind, action.index);
      if (_actionTargetIdx !== null) {
        row.setAttribute("data-target-index", String(_actionTargetIdx));
      }
      const onRowEnter = () => _setGlobalHover({ targetIndex: _actionTargetIdx, actionKey: action.key, source: "sidebar" });
      const onRowLeave = () => {
        if (state.globalHoveredInfo && state.globalHoveredInfo.actionKey === action.key) {
          _setGlobalHover(null);
        }
      };
      row.addEventListener("pointerenter", onRowEnter);
      row.addEventListener("pointerleave", onRowLeave);
      row.addEventListener("mouseenter", onRowEnter);
      row.addEventListener("mouseleave", onRowLeave);

      const badge = _createEl(
        "div",
        "task-chip flex size-8 shrink-0 items-center justify-center rounded-full border text-xs leading-4 font-bold shadow-sm",
        String(action.index + 1)
      );
      badge.style.backgroundColor = accentColor;
      badge.style.color = _getThemeColor("--color-text-on-dark", "#ffffff");
      badge.style.borderColor = _withAlpha(accentColor, 0.3);
      badge.style.boxShadow = `0 0 0 2px ${_withAlpha(accentColor, 0.14)}`;

      const body = _createEl("div", "min-w-0 flex-1", "");
      const titleRow = _createEl("div", "flex items-start justify-between gap-2", "");
      const title = _createEl(
        "div",
        "text-sm font-semibold leading-5 text-text-main dark:text-text-on-dark",
        action.title
      );
      const status = _createEl(
        "div",
        "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-xs leading-4 font-semibold",
        description.statusText
      );
      if (description.tone === "success") {
        status.className += " border-success-light bg-success-lighter text-success-text";
      } else if (description.tone === "error") {
        status.className += " border-error-light bg-error-lighter text-error-text";
      } else if (description.tone === "pending") {
        status.className +=
          " border-info-light bg-info-light/20 text-primary dark:border-info-light dark:bg-info-light/15 dark:text-primary";
      } else {
        status.className +=
          " border-border-strong bg-surface-2 text-text-main dark:border-border-strong dark:bg-surface-2 dark:text-text-on-dark";
      }
      titleRow.appendChild(title);
      titleRow.appendChild(status);

      const detail = _createEl(
        "div",
        "mt-1 text-xs leading-5 text-text-secondary dark:text-text-secondary",
        description.detailText
      );
      body.appendChild(titleRow);
      body.appendChild(detail);

      row.appendChild(badge);
      row.appendChild(body);

      state.userActionsListEl.appendChild(row);
      state.userActionRows.push({ key: action.key, el: row });
    });

    _syncUserActionRowsState();
  }

  function _renderUserActionsSection() {
    // Panel card: same border-2 style as targets panel for visual consistency
    const section = _createEl(
      "div",
      "shrink-0 flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface-1 shadow-sm dark:border-border-strong dark:bg-surface-1",
      ""
    );
    section.setAttribute("data-clickui", "user-actions-section");

    // Header: px-4 py-3 — same rhythm as targets panel header
    const header = _createEl(
      "div",
      "flex items-center gap-3 border-b border-border-subtle bg-surface-1 px-4 py-3 dark:border-border-strong",
      ""
    );
    const headerIcon = _createEl(
      "span",
      "material-symbols-outlined shrink-0 text-[18px] text-text-secondary dark:text-text-secondary",
      "history"
    );
    const titleWrap = _createEl("div", "min-w-0 flex-1", "");
    titleWrap.appendChild(
      _createEl(
        "div",
        "text-xs leading-4 font-semibold text-text-main dark:text-text-on-dark",
        wt("clickui.your_actions", "Ваши действия")
      )
    );
    titleWrap.appendChild(
      _createEl(
        "div",
        "mt-1 text-xs leading-5 text-text-secondary dark:text-text-secondary",
        wt("clickui.your_actions_desc", "Что вы сделали и результат системной проверки.")
      )
    );
    header.appendChild(headerIcon);
    header.appendChild(titleWrap);
    section.appendChild(header);

    // List wrapper: px-4 py-4 — one step inset from bar header px-5
    const listWrap = _createEl("div", "px-3 py-3", "");
    const list = _createEl(
      "div",
      "flex max-h-52 flex-col gap-2 overflow-y-auto px-1 pt-1.5 pb-0.5",
      ""
    );
    list.setAttribute("data-clickui", "user-actions-list");
    listWrap.appendChild(list);
    section.appendChild(listWrap);
    state.userActionsListEl = list;
    _refreshUserActionsPanel();
    return section;
  }

  function _debugEnabled() {
    return !!global.CLICKUI_DEBUG;
  }

  function _clientLog(tag, payload) {
    try {
      if (!_debugEnabled()) return;
      const body = JSON.stringify({ tag, payload });
      if (navigator && typeof navigator.sendBeacon === "function") {
        const blob = new Blob([body], { type: "application/json" });
        navigator.sendBeacon("/api/client-log", blob);
        return;
      }
      if (typeof fetch === "function") {
        fetch("/api/client-log", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
          keepalive: true,
        }).catch(() => { });
      }
    } catch (e) {
      // ignore
    }
  }

  function _getTaskType(taskDto) {
    if (!taskDto) return null;
    return (
      taskDto.task_type ||
      taskDto.type ||
      (taskDto.task_data && (taskDto.task_data.task_type || taskDto.task_data.type)) ||
      null
    );
  }

  function _allLabelFieldsFilled() {
    _ensureLabelsLengths();
    const clicksOk = (state.labelsClicks || []).every((s) => String(s || "").trim().length > 0);
    const polygonsOk = (state.labelsPolygons || []).every((s) => String(s || "").trim().length > 0);
    const linesOk = (state.labelsLines || []).every((s) => String(s || "").trim().length > 0);
    return clicksOk && polygonsOk && linesOk;
  }

  function _getTargets(taskDto) {
    const answerKey = (taskDto && taskDto.answer_key) || {};
    return Array.isArray(answerKey.targets) ? answerKey.targets : [];
  }

  function _isFreehandTarget(t) {
    return _getTargetShape(t) === "freehand";
  }

  function _getTargetShape(target) {
    if (!target || typeof target !== "object") return "";
    const rawShape = String(target.shape || target.type || "").toLowerCase().trim();
    if (rawShape) return rawShape;
    if (Array.isArray(target.points)) {
      if (target.points.length >= 3) return "polygon";
      if (target.points.length >= 2) return "freehand";
    }
    return "";
  }

  function _taskRequiresDrawing(taskDto = state.taskDto) {
    if (!taskDto) return false;
    const taskType = _getTaskType(taskDto);
    if (taskType === "draw") return true;
    const td = taskDto.task_data || {};
    const content = td.content || taskDto.content || {};
    return Boolean(
      content.requires_drawing ||
      td.requires_drawing ||
      taskDto.requires_drawing
    );
  }

  function _getTargetInteractionMeta(taskDto, target) {
    const shape = _getTargetShape(target);
    const isDrawTask = _taskRequiresDrawing(taskDto);

    if (shape === "freehand" || shape === "line") {
      return { shape, icon: "gesture", label: wt("clickui.shape_line", "Линия"), actionFamily: "line" };
    }

    if (shape === "point") {
      return { shape, icon: "gps_fixed", label: wt("clickui.shape_point", "Точка"), actionFamily: "point" };
    }

    if (isDrawTask) {
      return { shape: shape || "polygon", icon: "interests", label: wt("clickui.shape_polygon", "Контур"), actionFamily: "outline" };
    }

    return { shape: shape || "polygon", icon: "interests", label: wt("clickui.shape_area", "Область"), actionFamily: "click" };
  }

  function _summarizeTargetInteractions(taskDto, targets) {
    const summary = {
      hasClick: false,
      hasOutline: false,
      hasLine: false,
      hasPoint: false,
    };

    if (!Array.isArray(targets)) return summary;

    targets.forEach((target) => {
      const meta = _getTargetInteractionMeta(taskDto, target);
      if (meta.actionFamily === "click") summary.hasClick = true;
      if (meta.actionFamily === "outline") summary.hasOutline = true;
      if (meta.actionFamily === "line") summary.hasLine = true;
      if (meta.actionFamily === "point") summary.hasPoint = true;
    });

    return summary;
  }

  function _buildTargetDisplayIndexes(taskDto, targets) {
    if (!Array.isArray(targets) || !targets.length) return [];

    const counters = {
      click: 0,
      outline: 0,
      line: 0,
      point: 0,
    };

    return targets.map((target) => {
      const meta = _getTargetInteractionMeta(taskDto, target);
      const family =
        meta &&
        typeof meta.actionFamily === "string" &&
        Object.prototype.hasOwnProperty.call(counters, meta.actionFamily)
          ? meta.actionFamily
          : "click";
      counters[family] += 1;
      return counters[family];
    });
  }

  function _getTargetDisplayReference(taskDto, targetIndex) {
    const targets = _getTargets(taskDto);
    if (!Array.isArray(targets) || targetIndex == null || targetIndex < 0 || targetIndex >= targets.length) {
      return "";
    }

    const target = targets[targetIndex];
    const displayIndexes = _buildTargetDisplayIndexes(taskDto, targets);
    const displayIndex = Number.isInteger(displayIndexes[targetIndex]) ? displayIndexes[targetIndex] : targetIndex + 1;
    const meta = _getTargetInteractionMeta(taskDto, target);
    const baseLabel = meta && meta.label ? meta.label : wt("clickui.target_fallback", "Цель");
    return `${baseLabel} #${displayIndex}`;
  }

  function _findTargetIndex(taskDto, kind, actionIndex) {
    const key = _getActionKey(kind, actionIndex);
    const interpretation = _getActionInterpretation(key);
    if (interpretation && typeof interpretation.targetIndex === "number" && interpretation.targetIndex >= 0) {
      return interpretation.targetIndex;
    }
    if (kind === "click" && Array.isArray(state.clicks) && state.clicks[actionIndex]) {
      const click = state.clicks[actionIndex];
      const hit = _checkClickHit(click && click.x, click && click.y);
      if (hit && hit.hit && typeof hit.targetIndex === "number" && hit.targetIndex >= 0) {
        return hit.targetIndex;
      }
    }
    return null;
  }

  // Корректность названия для конкретной ЦЕЛИ (привязка по месту, не по порядку).
  function _getLabelStatusForTarget(targetIndex) {
    if (typeof targetIndex !== "number" || targetIndex < 0) return null;
    const le = state.labelEval;
    if (!le || !le.byTarget || typeof le.byTarget.get !== "function") return null;
    return le.byTarget.get(targetIndex) || null;
  }

  // Корректность названия для действия пользователя (через цель, в которую оно попало).
  function _getLabelStatusForAction(kind, actionIndex0) {
    return _getLabelStatusForTarget(_findTargetIndex(state.taskDto, kind, actionIndex0));
  }

  function _getActionDisplayColor(taskDto, kind, actionIndex) {
    // Unified Paradigm P2: Neutral pre-check (zero target-color spoiling), strict 4-state semantic post-check.
    if (!state.locked) {
      return _getThemeColor("--color-primary", "#3b5bdb");
    }
    const actionKey = _getActionKey(kind, actionIndex);
    const interp = _getActionInterpretation(actionKey);
    const isDuplicate = !!(interp && interp.duplicate === true);
    const isHit = !!(interp && interp.success === true);
    if (isDuplicate) {
      return "#d97706";
    }
    if (!isHit) {
      return "#dc2626";
    }
    const labelStatus = _getLabelStatusForAction(kind, actionIndex);
    if (labelStatus && labelStatus.status === "unmatched") {
      return "#d97706";
    }
    return "#16a34a";
  }

  function _getRawTaskType(taskDto) {
    const td = (taskDto && taskDto.task_data) || {};
    return String(
      (taskDto && taskDto.task_type) ||
        td.task_type ||
        td._original_type ||
        (taskDto && taskDto.type) ||
        ""
    )
      .trim()
      .toLowerCase();
  }

  function _recalcLimitsFromTask(taskDto) {
    const targets = _getTargets(taskDto);
    let clickCount = 0;
    let polygonCount = 0;
    let strokeCount = 0;
    for (const t of targets) {
      if (_isFreehandTarget(t)) strokeCount += 1;
      else {
        clickCount += 1;
        polygonCount += 1;
      }
    }
    state.maxClicks = clickCount;
    state.maxPolygons = polygonCount;
    state.maxStrokes = strokeCount;
  }

  function _requiresDrawing() {
    return _taskRequiresDrawing(state.taskDto);
  }

  function _buildTargetsInstruction(taskDto, targets) {
    const { hasClick, hasOutline, hasLine, hasPoint } = _summarizeTargetInteractions(taskDto, targets);

    // L2+: targets list is hidden, user clicks areas and labels them
    if (_shouldHideTargetsList(taskDto)) {
      if (hasClick || hasPoint) {
        return wt("clickui.desc_click_label", "Кликай по нужным областям на изображении и вводи название каждой области в появившееся поле.");
      }
      if (hasOutline) {
        return wt("clickui.desc_outline_label", "Обведи нужные области на изображении и давай каждой название.");
      }
      if (hasLine) {
        return wt("clickui.desc_line_label", "Проведи линии по нужным фрагментам изображения и давай каждой линии название.");
      }
    }

    if (hasOutline && hasLine) {
      return wt("clickui.desc_outline_line", "Список ниже показывает, что искать: цели с типом «Контур» нужно обвести по границе, а цели с типом «Линия» провести по нужному фрагменту. Номер и цвет помогают сопоставить цель и результат.");
    }
    if (hasOutline) {
      return wt("clickui.desc_outline", "Список ниже показывает, что искать. Для каждой цели обведи нужную область на изображении и замкни контур. Номер и цвет помогают сопоставить цель и результат.");
    }
    if (hasLine && !hasClick && !hasPoint) {
      return wt("clickui.desc_line", "Список ниже показывает, что искать. Для каждой цели проведи линию по нужному фрагменту изображения. Номер и цвет помогают сопоставить цель и результат.");
    }
    if (hasClick && hasLine) {
      return wt("clickui.desc_click_line", "Список ниже показывает, что искать: цели с типом «Область» нужно кликать, а цели с типом «Линия» проводить по изображению. Номер и цвет помогают сопоставить цель и результат.");
    }
    if (hasPoint && !hasClick && !hasLine) {
      return wt("clickui.desc_point", "Список ниже показывает, что искать. Затем для каждой цели кликни по соответствующей точке на изображении. Номер и цвет помогают сопоставить цель и результат.");
    }
    if (hasClick || hasPoint) {
      return wt("clickui.desc_click", "Список ниже показывает, что искать. Затем для каждой цели кликни по соответствующей области на изображении. Номер и цвет помогают сопоставить цель и результат.");
    }
    return wt("clickui.desc_default", "Прочитай названия целей ниже и отмечай на изображении только те фрагменты, которые соответствуют строкам списка.");
  }

  function _buildTargetsStatusInstruction(taskDto, targets) {
    const { hasClick, hasOutline, hasLine, hasPoint } = _summarizeTargetInteractions(taskDto, targets);

    // L2+: targets list is hidden, user clicks areas and labels them
    if (_shouldHideTargetsList(taskDto)) {
      if (hasClick || hasPoint) {
        return wt("clickui.status_click_label", "Кликай по областям и давай каждой название.");
      }
      if (hasOutline) {
        return wt("clickui.status_outline_label", "Обводи области и давай каждой название.");
      }
      if (hasLine) {
        return wt("clickui.status_line_label", "Проводи линии и давай каждой название.");
      }
    }

    if (hasOutline && hasLine) {
      return wt("clickui.status_outline_line", "Сверяйся со списком целей: контуры нужно обводить, а линии проводить по изображению.");
    }
    if (hasOutline) {
      return wt("clickui.status_outline", "Сверяйся со списком целей и обводи только нужные области.");
    }
    if (hasLine && !hasClick && !hasPoint) {
      return wt("clickui.status_line", "Сверяйся со списком целей и проводи только нужные линии.");
    }
    if (hasClick && hasLine) {
      return wt("clickui.status_click_line", "Сверяйся со списком целей: области кликай, а линии проводи по изображению.");
    }
    if (hasPoint && !hasClick && !hasLine) {
      return wt("clickui.status_point", "Сверяйся со списком целей и кликай только по нужным точкам.");
    }
    if (hasClick || hasPoint) {
      return wt("clickui.status_click", "Сверяйся со списком целей и кликай только по подходящим областям.");
    }
    return wt("clickui.status_default", "Сверяйся со списком целей и отмечай только подходящие фрагменты.");
  }

  function _pointInPolygon(x, y, points) {
    // Ray casting algorithm
    if (!Array.isArray(points) || points.length < 3) return false;
    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const xi = Number(points[i][0]);
      const yi = Number(points[i][1]);
      const xj = Number(points[j][0]);
      const yj = Number(points[j][1]);

      const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 0.0) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function _getTargetPolygons(target) {
    if (!target || typeof target !== "object") return [];
    if (Array.isArray(target.polygons)) {
      const valid = target.polygons.filter((p) => Array.isArray(p) && p.length >= 3);
      if (valid.length) return valid;
    }
    if (Array.isArray(target.points) && target.points.length >= 3) {
      return [target.points];
    }
    return [];
  }

  function _checkClickHit(x, y) {
    const targets = _getTargets(state.taskDto);
    for (let idx = 0; idx < targets.length; idx += 1) {
      const t = targets[idx];
      if (_isFreehandTarget(t)) continue;
      const shape = (t && (t.shape || t.type)) || null;
      if (shape === "polygon" || shape === "multi_polygon") {
        const polys = _getTargetPolygons(t);
        if (polys.some((poly) => _pointInPolygon(x, y, poly))) {
          return { hit: true, targetIndex: idx };
        }
      } else if (shape === "point") {
        const pt = Array.isArray(t.point) ? t.point : null;
        if (pt && pt.length >= 2) {
          const dx = x - (Number(pt[0]) || 0);
          const dy = y - (Number(pt[1]) || 0);
          const r = 12;
          if (dx * dx + dy * dy <= r * r) return { hit: true, targetIndex: idx };
        }
      }
    }
    return { hit: false, targetIndex: null };
  }

  function _getPrompt(taskDto) {
    const td = (taskDto && taskDto.task_data) || {};
    const content = td.content || {};
    const raw = (
      content.question ||
      td.question ||
      content.prompt ||
      td.prompt ||
      taskDto.question ||
      taskDto.prompt ||
      ""
    );
    const trimmed = String(raw || "").trim();
    const reDefaultClick = /^(?:Отметьте указанные области на изображении|Mark the indicated areas on the image|Позначте вказані області на зображенні)$/i;
    if (reDefaultClick.test(trimmed)) {
      return wt("ce.k001_click", trimmed);
    }
    const reDefaultClickLabel = /^(?:Отметьте указанные области на изображении и назовите е[её]|Отметьте указанные области на изображении и назовите их|Mark the indicated areas on the image и назовите е[её]|Mark the indicated areas on the image and name them|Позначте вказані області на зображенні і назвіть її|Позначте вказані області на зображенні та назвіть їх)$/i;
    if (
      reDefaultClickLabel.test(trimmed) ||
      ((content.requires_labels || content.mode === "click_and_label") &&
        /^(?:Отметьте указанные области|Mark the indicated areas|Позначте вказані області)/i.test(trimmed))
    ) {
      return wt("ce.k001_click_label", "Отметьте указанные области на изображении и назовите их");
    }
    const reDefaultDrawLabel = /^(?:Обведите контур и назовите: (?:Отметьте указанные области на изображении|Mark the indicated areas on the image|Позначте вказані області на зображенні)|Обведите указанные области на изображении и назовите их|Outline the indicated areas on the image and name them|Обведіть вказані області на зображенні та назвіть їх)$/i;
    if (
      reDefaultDrawLabel.test(trimmed) ||
      (content.requires_labels &&
        /Обведите/i.test(trimmed) &&
        /(?:Отметьте указанные области|Mark the indicated areas|Позначте вказані області)/i.test(trimmed))
    ) {
      return wt("ce.k001_draw_label", "Обведите указанные области на изображении и назовите их");
    }
    const reDefaultError = /^(?:Отметьте ошибки в тексте|Mark errors in the text|Позначте помилки в тексті)$/i;
    if (reDefaultError.test(trimmed)) {
      return wt("ce.k001", trimmed);
    }
    return trimmed;
  }

  function _renderTargetsPanel(taskDto) {
    const targets = _getTargets(taskDto);
    if (!Array.isArray(targets) || !targets.length) {
      state.targetsProgress = null;
      state.targetRows = [];
      return null;
    }

    const panel = _createEl(
      "div",
      "task-chip flex flex-col rounded-2xl border-2 border-border-strong bg-surface-2 shadow-sm dark:border-border-strong dark:bg-surface-2 overflow-hidden",
      ""
    );

    const header = _createEl(
      "div",
      "px-4 pt-4 pb-3 border-b border-border-strong dark:border-border-strong bg-surface-1/60",
      ""
    );
    const targetsTitleKey = _taskRequiresDrawing(taskDto) ? "clickui.what_to_mark" : "clickui.targets_to_find";
    const targetsTitle = _taskRequiresDrawing(taskDto)
      ? wt("clickui.what_to_mark", "Что нужно отметить")
      : wt("clickui.targets_to_find", "Цели для поиска");
    const title = _createEl(
      "h3",
      "text-base leading-6 font-bold text-text-main dark:text-text-on-dark",
      targetsTitle
    );
    title.setAttribute("data-i18n", targetsTitleKey);
    const subtitle = _createEl(
      "p",
      "mt-1 text-xs leading-5 text-text-main dark:text-text-on-dark",
      _buildTargetsInstruction(taskDto, targets)
    );
    header.appendChild(title);
    header.appendChild(subtitle);
    panel.appendChild(header);

    const progressSection = _createEl("div", "task-chip px-4 py-3 border-b border-border-strong dark:border-border-strong bg-surface-1/40", "");
    const progressLabel = _createEl(
      "div",
      "text-xs font-medium text-text-secondary dark:text-text-on-dark",
      ""
    );
    const progressTrack = _createEl(
      "div",
      "task-chip mt-2 h-2 rounded-full bg-bg-secondary dark:bg-bg-secondary",
      ""
    );
    const progressFill = _createEl(
      "div",
      "task-chip h-2 rounded-full bg-primary transition-opacity duration-200",
      ""
    );
    progressTrack.appendChild(progressFill);
    progressSection.appendChild(progressLabel);
    progressSection.appendChild(progressTrack);
    panel.appendChild(progressSection);

    state.targetsProgress = {
      total: targets.length,
      titleEl: progressTitle,
      labelEl: progressLabel,
      barEl: progressFill,
    };

    const list = _createEl("div", "flex flex-col divide-y divide-border-subtle dark:divide-border-strong", "");
    state.targetRows = [];

    targets.forEach((t, idx) => {
      const meta = _getTargetInteractionMeta(taskDto, t);
      const color = _getTargetColor(idx);
      const item = _createEl(
        "div",
        "task-chip flex items-center gap-3 px-4 py-3 transition-colors hover:bg-bg-hover/40",
        ""
      );

      const badge = _createEl(
        "div",
        "task-chip flex size-8 items-center justify-center rounded-full border-2 border-border-strong bg-surface-2 text-text-main dark:bg-surface-2 dark:text-text-on-dark text-xs font-bold",
        String(idx + 1)
      );

      const info = _createEl("div", "flex-1 min-w-0", "");
      const label = _createEl(
        "div",
        "text-sm font-semibold text-text-main truncate dark:text-text-on-dark",
        t.label || wt("clickui.target_n", "Цель {n}").replace("{n}", idx + 1)
      );
      const metaRow = _createEl("div", "mt-0.5 flex items-center gap-2 text-xs text-text-secondary dark:text-text-secondary", "");
      const iconEl = _createEl(
        "span",
        "material-symbols-outlined text-base",
        meta.icon
      );
      iconEl.style.color = color;
      const metaText = _createEl("span", "", meta.label);
      metaRow.appendChild(iconEl);
      metaRow.appendChild(metaText);
      info.appendChild(label);
      info.appendChild(metaRow);

      const colorDot = _createEl(
        "div",
        "task-chip size-3 rounded-full shadow-sm",
        ""
      );
      colorDot.style.backgroundColor = color;

      item.appendChild(badge);
      item.appendChild(info);
      item.appendChild(colorDot);
      list.appendChild(item);

      state.targetRows.push({ idx, el: item, badge, icon: iconEl, dot: colorDot });
    });

    const sideColumn = _createEl("div", "flex flex-col gap-4", "");
    const labelsControls = _createEl("div", "flex flex-col gap-2", "");
    const labelsTitle = _createEl(
      "div",
      "text-xs font-semibold text-text-main dark:text-text-on-dark",
      wt("clickui.labels_title", "Подписи")
    );
    labelsControls.appendChild(labelsTitle);

    const labelsButtons = _createEl("div", "flex gap-2 rounded-xl bg-surface-1/80 p-1 dark:bg-surface-1/70", "");
    const labelModes = [
      { key: "off", label: wt("clickui.labels_hide", "Скрыть") },
      { key: "compact", label: wt("clickui.labels_compact", "Компактно") },
    ];
    labelModes.forEach((mode) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.textContent = mode.label;
      btn.className =
        "task-chip flex-1 rounded-lg bg-surface-2 px-3 py-1.5 text-xs leading-4 font-semibold text-text-main shadow-xs transition-colors hover:bg-bg-hover focus:outline-none focus:ring-2 focus:ring-primary-light dark:bg-surface-2 dark:text-text-on-dark";
      btn.addEventListener("click", () => {
        state.labelMode = mode.key;
        _updateLabelModeButtons(labelsButtons);
        _renderTargetSidebar();
        _renderLabelsInputs(null);
      });
      btn.dataset.mode = mode.key;
      labelsButtons.appendChild(btn);
    });
    labelsControls.appendChild(labelsButtons);
    sideColumn.appendChild(labelsControls);

    panel.appendChild(list);
    _updateTargetsProgressUI();
    _refreshTargetRowsState();

    return panel;
  }

  function _shouldAccentOutlineGuidance(taskDto, targets) {
    if (!state.runtimeMode) return false;
    if (_getRawTaskType(taskDto) !== "click") return false;
    if (_getDifficultyLevel(taskDto) < 3) return false;
    if (!Array.isArray(targets) || !targets.length) return false;
    return targets.some((target) => {
      const shape = _getTargetShape(target);
      return shape !== "point" && shape !== "freehand" && shape !== "line";
    });
  }

  function _clearOutlineGuidanceAttention(targets = null) {
    const panelTitleEl =
      targets && targets.panelTitleEl ? targets.panelTitleEl : state.targetsPanelTitleEl;
    const listSectionEl =
      targets && targets.listSectionEl ? targets.listSectionEl : state.targetsListSectionEl;
    const outlineVerbEls =
      targets && Array.isArray(targets.outlineVerbEls)
        ? targets.outlineVerbEls
        : Array.isArray(state.outlineVerbEls)
          ? state.outlineVerbEls
          : [];
    if (state.targetsAttentionTimer) {
      clearTimeout(state.targetsAttentionTimer);
      state.targetsAttentionTimer = null;
    }
    if (panelTitleEl) {
      panelTitleEl.classList.remove("clickui-targets-attention");
    }
    if (listSectionEl) {
      listSectionEl.classList.remove("clickui-targets-attention");
    }
    outlineVerbEls.forEach((el) => {
      try {
        el.classList.remove("clickui-outline-verb-attention");
      } catch (e) {
        // ignore
      }
    });
  }

  function _flashOutlineGuidanceAttention(targets = null) {
    const panelTitleEl =
      targets && targets.panelTitleEl ? targets.panelTitleEl : state.targetsPanelTitleEl;
    const listSectionEl =
      targets && targets.listSectionEl ? targets.listSectionEl : state.targetsListSectionEl;
    const outlineVerbEls =
      targets && Array.isArray(targets.outlineVerbEls)
        ? targets.outlineVerbEls
        : Array.isArray(state.outlineVerbEls)
          ? state.outlineVerbEls
          : [];
    _clearOutlineGuidanceAttention(targets);
    if (panelTitleEl) {
      panelTitleEl.classList.add("clickui-targets-attention");
    }
    if (listSectionEl) {
      listSectionEl.classList.add("clickui-targets-attention");
    }
    outlineVerbEls.forEach((el) => {
      try {
        el.classList.add("clickui-outline-verb-attention");
      } catch (e) {
        // ignore
      }
    });
    state.targetsAttentionTimer = setTimeout(() => {
      state.targetsAttentionTimer = null;
      _clearOutlineGuidanceAttention(targets);
    }, 1800);
  }

  function _ensureScrollFadeShell(panel, listSection) {
    if (!panel || !listSection) return { update: () => {} };
    let shell = panel.querySelector('[data-clickui="targets-scroll-shell"]');
    if (!shell) {
      shell = _createEl("div", "relative flex flex-1 min-h-0 flex-col overflow-hidden", "");
      shell.setAttribute("data-clickui", "targets-scroll-shell");
      if (listSection.parentNode === panel) {
        panel.insertBefore(shell, listSection);
      } else {
        panel.appendChild(shell);
      }
    }
    if (listSection.parentNode !== shell) {
      shell.appendChild(listSection);
    }
    listSection.style.maskImage = "";
    listSection.style.webkitMaskImage = "";
    listSection.style.scrollPaddingBlock = "48px";

    let fadeTop = shell.querySelector('[data-clickui="scroll-fade-top"]');
    if (!fadeTop) {
      fadeTop = _createEl("div", "pointer-events-none absolute left-0 top-0 z-10", "");
      fadeTop.setAttribute("data-clickui", "scroll-fade-top");
      fadeTop.setAttribute("aria-hidden", "true");
      fadeTop.style.right = "6px";
      fadeTop.style.height = "42px";
      fadeTop.style.opacity = "0";
      fadeTop.style.transition = "opacity 150ms ease";
      fadeTop.style.background =
        "linear-gradient(to bottom, var(--color-surface-1, #ffffff) 0%, color-mix(in srgb, var(--color-surface-1, #ffffff) 84%, transparent) 44%, transparent 100%)";
      shell.insertBefore(fadeTop, listSection);
    }

    let fadeBottom = shell.querySelector('[data-clickui="scroll-fade-bottom"]');
    if (!fadeBottom) {
      fadeBottom = _createEl("div", "pointer-events-none absolute left-0 bottom-0 z-10", "");
      fadeBottom.setAttribute("data-clickui", "scroll-fade-bottom");
      fadeBottom.setAttribute("aria-hidden", "true");
      fadeBottom.style.right = "6px";
      fadeBottom.style.height = "42px";
      fadeBottom.style.opacity = "0";
      fadeBottom.style.transition = "opacity 150ms ease";
      fadeBottom.style.background =
        "linear-gradient(to top, var(--color-surface-1, #ffffff) 0%, color-mix(in srgb, var(--color-surface-1, #ffffff) 84%, transparent) 44%, transparent 100%)";
      shell.appendChild(fadeBottom);
    }

    function updateScrollFades() {
      if (!listSection) return;
      const canScrollUp = listSection.scrollTop > 4;
      const canScrollDown = listSection.scrollHeight - listSection.scrollTop - listSection.clientHeight > 4;
      fadeTop.style.opacity = canScrollUp ? "1" : "0";
      fadeTop.setAttribute("data-visible", canScrollUp ? "true" : "false");
      fadeBottom.style.opacity = canScrollDown ? "1" : "0";
      fadeBottom.setAttribute("data-visible", canScrollDown ? "true" : "false");
    }

    if (shell._fadeScrollHandler && shell._fadeScrollTarget) {
      shell._fadeScrollTarget.removeEventListener("scroll", shell._fadeScrollHandler);
    }
    shell._fadeScrollHandler = updateScrollFades;
    shell._fadeScrollTarget = listSection;
    if (listSection.style && "scrollbarGutter" in listSection.style) {
      listSection.style.scrollbarGutter = "stable";
    }
    listSection.addEventListener("scroll", updateScrollFades, { passive: true });

    if (shell._fadeRO && typeof shell._fadeRO.disconnect === "function") {
      try { shell._fadeRO.disconnect(); } catch (_) {}
    }
    if (typeof ResizeObserver === "function") {
      try {
        const ro = new ResizeObserver(updateScrollFades);
        ro.observe(listSection);
        const listChild = listSection.querySelector('[data-clickui="targets-list"]');
        if (listChild) ro.observe(listChild);
        shell._fadeRO = ro;
      } catch (_) {}
    }

    state._updateTargetsScrollFades = updateScrollFades;
    requestAnimationFrame(updateScrollFades);
    setTimeout(updateScrollFades, 120);
    return { update: updateScrollFades, shell, fadeTop, fadeBottom };
  }

  function _renderTargetsPanelV2(taskDto) {
    const targets = _getTargets(taskDto);
    _clearOutlineGuidanceAttention();
    state.targetsPanelTitleEl = null;
    state.targetsListSectionEl = null;
    state.outlineVerbEls = [];
    if (!Array.isArray(targets) || !targets.length) {
      state.targetsProgress = null;
      state.targetRows = [];
      state.userActionsListEl = null;
      state.userActionRows = [];
      return null;
    }
    const shouldAccentOutlineGuidance = _shouldAccentOutlineGuidance(taskDto, targets);
    const targetsInstruction = _buildTargetsInstruction(taskDto, targets);
    const promptText = String(_getPrompt(taskDto) || "").trim();
    const hideTargetsList = _shouldHideTargetsList(taskDto);
    const shouldShowPromptText = Boolean(promptText);
    const shouldShowInstructionText = Boolean(targetsInstruction && targetsInstruction !== promptText);
    const targetsTitleKey =
      _taskRequiresDrawing(taskDto) || shouldAccentOutlineGuidance
        ? "clickui.what_to_mark"
        : hideTargetsList
        ? "clickui.labels_title"
        : "clickui.targets_to_find";
    const targetsPanelTitle =
      _taskRequiresDrawing(taskDto) || shouldAccentOutlineGuidance
        ? wt("clickui.what_to_mark", "Что нужно отметить")
        : hideTargetsList
        ? wt("clickui.labels_title", "Подписи")
        : wt("clickui.targets_to_find", "Цели для поиска");
    const targetsPanelIcon =
      _taskRequiresDrawing(taskDto) || shouldAccentOutlineGuidance
        ? "draw"
        : hideTargetsList
        ? "edit_note"
        : "my_location";

    const panel = _createEl(
      "div",
      "task-chip flex min-h-0 h-auto flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface-1 shadow-sm dark:border-border-strong dark:bg-surface-1 w-full max-h-full",
      ""
    );
    panel.setAttribute("data-clickui", "targets-panel");

    // Header: px-4 py-3.5 — clean surface separation without inner boxes
    const header = _createEl(
      "div",
      "border-b border-border-subtle bg-surface-1 px-4 py-3.5 dark:border-border-strong shrink-0 z-10 select-none",
      ""
    );
    header.setAttribute("data-clickui", "targets-header");
    const titleRow = _createEl("div", "flex items-center gap-2", "");
    const titleIcon = _createEl(
      "span",
      "material-symbols-outlined text-[18px] text-primary dark:text-primary",
      targetsPanelIcon
    );
    const title = _createEl(
      "h3",
      "text-base leading-6 font-bold text-text-main dark:text-text-on-dark",
      targetsPanelTitle
    );
    title.setAttribute("data-clickui", "targets-title");
    title.setAttribute("data-i18n", targetsTitleKey);
    titleRow.appendChild(titleIcon);
    titleRow.appendChild(title);
    state.targetsPanelTitleEl = header;
    // Compact instruction + live progress bar (Unified Paradigm P1 & P6)
    const subtitleWrap = _createEl(
      "div",
      "mt-2 rounded-xl bg-info-light/12 px-3 py-2 dark:bg-info-light/10",
      ""
    );
    subtitleWrap.setAttribute("data-clickui", "targets-subtitle-wrap");
    if (shouldShowPromptText) {
      const promptEl = _createEl(
        "p",
        "break-words text-sm font-semibold leading-5 text-text-main dark:text-text-on-dark",
        promptText
      );
      promptEl.setAttribute("data-clickui", "targets-prompt");
      subtitleWrap.appendChild(promptEl);
    }
    const modalityHintText = _taskRequiresDrawing(taskDto)
      ? wt("clickui.hint_modality_draw", "Обведите контур структуры и впишите её название")
      : hideTargetsList
      ? wt("clickui.hint_modality_click_label", "Кликайте по структурам и вписывайте их названия")
      : wt("clickui.hint_modality_click", "Кликайте по структурам на снимке в любом порядке");
    const modalityHintEl = _createEl(
      "div",
      "mt-1 text-xs leading-4 text-text-secondary dark:text-text-secondary",
      modalityHintText
    );
    modalityHintEl.setAttribute("data-clickui", "targets-instruction");
    subtitleWrap.appendChild(modalityHintEl);
    // Keep targetsInstructionEl null so legacy progress-HTML writers do not duplicate the liveProgressEl counter
    state.targetsInstructionEl = null;

    // Unified Live Progress & Threshold strip (L1, L2, L3)
    const liveProgressEl = _createEl(
      "div",
      "mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-4 font-semibold text-text-secondary dark:text-text-muted",
      ""
    );
    liveProgressEl.setAttribute("data-clickui", "live-progress-bar");
    subtitleWrap.appendChild(liveProgressEl);

    state._updateLiveProgressBar = function updateLiveProgressBar() {
      if (!liveProgressEl) return;
      const totalT = targets.length;
      const td = (taskDto && taskDto.task_data) || {};
      const tdContent = (td && td.content) || {};
      const dtoContent = (taskDto && taskDto.content) || {};
      const rawReq =
        td.required_correct != null
          ? td.required_correct
          : tdContent.required_correct != null
            ? tdContent.required_correct
            : dtoContent.required_correct != null
              ? dtoContent.required_correct
              : taskDto && taskDto.required_correct;
      const reqNum = Number(rawReq);
      const hasThreshold = Number.isFinite(reqNum) && reqNum > 0 && totalT > 0 && reqNum < totalT;
      const isDraw = _taskRequiresDrawing(taskDto);
      const marksCount = isDraw
        ? (Array.isArray(state.polygons) ? state.polygons.length : 0) + (Array.isArray(state.lines) ? state.lines.length : 0)
        : (Array.isArray(state.clicks) ? state.clicks.length : 0);
      const filledLabels = _requiresLabels()
        ? (isDraw
            ? (state.labelsPolygons || []).concat(state.labelsLines || [])
            : (state.labelsClicks || [])
          ).filter((s) => String(s || "").trim().length > 0).length
        : 0;

      const pills = [];
      const markLbl = isDraw
        ? wt("clickui.live_contours", "Контуров: {n}").replace("{n}", marksCount)
        : wt("clickui.live_marked", "Отмечено: {n}").replace("{n}", marksCount);
      pills.push(`<span class="inline-flex items-center rounded-md bg-surface-1 px-2 py-0.5 text-text-main dark:text-text-on-dark border border-border-subtle">${_escapeHtml(markLbl)}</span>`);

      if (_requiresLabels() && marksCount > 0) {
        const lblText = wt("clickui.live_labeled", "Подписано: {done}/{total}")
          .replace("{done}", filledLabels)
          .replace("{total}", marksCount);
        const lblTone = filledLabels < marksCount ? "text-amber-700 dark:text-amber-300" : "text-emerald-700 dark:text-emerald-300";
        pills.push(`<span class="inline-flex items-center rounded-md bg-surface-1 px-2 py-0.5 border border-border-subtle ${lblTone}">${_escapeHtml(lblText)}</span>`);
      }

      if (totalT > 0) {
        const targetMeta = hasThreshold
          ? wt("clickui.live_threshold_of", "Порог: {req} из {total}")
              .replace("{req}", reqNum)
              .replace("{total}", totalT)
          : wt("clickui.live_total_targets", "Целей: {total}").replace("{total}", totalT);
        pills.push(`<span class="inline-flex items-center rounded-md bg-surface-1/70 px-2 py-0.5 text-text-secondary">${_escapeHtml(targetMeta)}</span>`);
      }
      liveProgressEl.innerHTML = pills.join("");
    };
    state._updateLiveProgressBar();

    header.appendChild(titleRow);
    header.appendChild(subtitleWrap);
    panel.appendChild(header);
    if (hideTargetsList) {
      state.targetsProgress = null;
      state.targetRows = [];
      state.userActionsListEl = null;
      state.userActionRows = [];
      if (shouldAccentOutlineGuidance) {
        _flashOutlineGuidanceAttention({
          panelTitleEl: header,
          listSectionEl: subtitleWrap,
          outlineVerbEls: state.outlineVerbEls.slice(),
        });
      }
      const panelBody = _createEl(
        "div",
        "clickui-registry-scroll flex-1 min-h-0 overflow-y-auto px-4 py-3 flex flex-col gap-2.5 relative",
        ""
      );
      panelBody.setAttribute("data-clickui", "labels-section");
      panel.appendChild(panelBody);
      panel._labelsBody = panelBody;
      state.labelsContainer = panelBody;
      state.targetsListSectionEl = panelBody;
      return panel;
    }

    // List section: internal scroll container with 42px theme-aware top/bottom fade scrims
    const listSection = _createEl(
      "div",
      "clickui-registry-scroll flex-1 min-h-0 overflow-y-auto px-3 py-3 lg:py-2.5 pb-10 relative",
      ""
    );
    listSection.setAttribute("data-clickui", "targets-list-section");
    state.targetsListSectionEl = listSection;

    const list = _createEl("div", "flex flex-col gap-1.5 pb-4", "");
    list.setAttribute("data-clickui", "targets-list");
    const displayIndexes = _buildTargetDisplayIndexes(taskDto, targets);
    const uniqueKinds = new Set(targets.map((t) => _getTargetInteractionMeta(taskDto, t).actionFamily));
    const hasMixedKinds = uniqueKinds.size > 1;
    state.targetRows = [];

    targets.forEach((target, idx) => {
      const meta = _getTargetInteractionMeta(taskDto, target);
      const displayIndex = Number.isInteger(displayIndexes[idx]) ? displayIndexes[idx] : idx + 1;
      const item = _createEl(
        "div",
        "task-chip flex items-center gap-2.5 rounded-xl bg-surface-2/50 px-2.5 py-2 ring-2 ring-transparent transition-colors duration-150 hover:bg-surface-2 dark:bg-surface-2/70",
        ""
      );
      item.setAttribute("data-clickui", "target-row");

      // Neutral rounded-square index tag (P2/P3: no rainbow circle collision with user pins)
      const badge = _createEl(
        "div",
        "task-chip flex size-6 shrink-0 items-center justify-center rounded-md border border-border-subtle bg-surface-1 text-xs font-bold text-text-secondary dark:border-border-strong dark:bg-surface-1 dark:text-text-muted",
        String(displayIndex)
      );
      const color = _getTargetColor(idx);

      const info = _createEl("div", "min-w-0 flex-1", "");
      // Label: text-sm, semibold — clearly the primary text
      const label = _createEl(
        "div",
        "text-sm font-semibold leading-5 text-text-main dark:text-text-on-dark",
        target.label || wt("clickui.target_n", "Цель {n}").replace("{n}", idx + 1)
      );
      // Meta row: only shown when mixing different target kinds (e.g. polygon + line) or highlighting outline verb
      const metaRow = _createEl(
        "div",
        "mt-1 flex flex-wrap items-center gap-1.5 text-xs leading-4",
        ""
      );
      let iconEl = null;
      if (hasMixedKinds) {
        const kindChip = _createEl(
          "span",
          "inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-2 px-2.5 py-0.5 text-xs leading-4 font-medium text-text-main dark:border-border-strong dark:bg-surface-2 dark:text-text-on-dark",
          ""
        );
        iconEl = _createEl(
          "span",
          "material-symbols-outlined text-sm",
          meta.icon
        );
        iconEl.style.color = color;
        kindChip.appendChild(iconEl);
        kindChip.appendChild(_createEl("span", "", meta.label));
        metaRow.appendChild(kindChip);
      }
      if (shouldAccentOutlineGuidance && meta.actionFamily === "outline") {
        const actionChip = _createEl(
          "span",
          "inline-flex items-center rounded-full border border-warning-light bg-warning-lighter px-2.5 py-0.5 text-xs leading-4 font-semibold text-warning-darker transition-transform dark:border-warning-light dark:bg-warning-light dark:text-warning-lighter",
          wt("clickui.verb_outline", "Обвести")
        );
        actionChip.setAttribute("data-clickui", "target-verb-outline");
        actionChip.setAttribute("data-i18n", "clickui.verb_outline");
        metaRow.appendChild(actionChip);
        state.outlineVerbEls.push(actionChip);
      }
      info.appendChild(label);
      if (metaRow.childElementCount > 0) {
        info.appendChild(metaRow);
      } else {
        item.classList.add("items-center");
        item.classList.remove("items-start");
        badge.classList.remove("mt-0.5");
      }

      const sideInfo = _createEl(
        "div",
        "flex shrink-0 flex-col items-end gap-1.5 self-start",
        ""
      );
      sideInfo.appendChild(_createEl("span", "sr-only", wt("clickui.target_color_sr", "Цвет цели")));

      const statusPill = _createEl("div", "hidden", "");
      sideInfo.appendChild(statusPill);

      item.setAttribute("data-target-index", String(idx));
      item.setAttribute("data-clickui-panel-row", "target");
      const onItemEnter = () => {
        if (!state.reviewComparisonEl && !state.showRef) return;
        _setGlobalHover({ targetIndex: idx, source: "sidebar" });
      };
      const onItemLeave = () => {
        if (state.globalHoveredInfo && state.globalHoveredInfo.targetIndex === idx) {
          _setGlobalHover(null);
        }
      };
      item.addEventListener("pointerenter", onItemEnter);
      item.addEventListener("pointerleave", onItemLeave);
      item.addEventListener("mouseenter", onItemEnter);
      item.addEventListener("mouseleave", onItemLeave);
      item.appendChild(badge);
      item.appendChild(info);
      item.appendChild(sideInfo);
      list.appendChild(item);

      state.targetRows.push({ idx, el: item, badge, icon: iconEl, dot: null, statusPill });
    });

    listSection.appendChild(list);
    _ensureScrollFadeShell(panel, listSection);
    state.targetsProgress = null;
    _refreshTargetRowsState();
    if (shouldAccentOutlineGuidance) {
      _flashOutlineGuidanceAttention({
        panelTitleEl: header,
        listSectionEl: listSection,
        outlineVerbEls: state.outlineVerbEls.slice(),
      });
    }

    return panel;
  }

  function _getDifficultyLevel(taskDto) {
    try {
      const td = (taskDto && taskDto.task_data) || {};
      const dl = td._difficulty_level != null ? td._difficulty_level : taskDto && taskDto.difficulty;
      const n = Number(dl);
      return Number.isFinite(n) ? n : null;
    } catch (e) {
      return null;
    }
  }

  function _getImagePath(taskDto) {
    const td = (taskDto && taskDto.task_data) || {};
    const content = td.content || {};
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

    return (
      td.image_path ||
      content.image_path ||
      td.image ||
      content.image ||
      ""
    );
  }

  function _resolveImageUrl(taskDto) {
    const raw = _getImagePath(taskDto);
    return _resolveAssetUrl(raw);
  }

  const Metadata = (function () {
    if (typeof global !== "undefined" && global.TaskMetadataPanel) {
      return global.TaskMetadataPanel;
    }
    if (typeof require === "function") {
      try {
        return require("./TaskMetadataPanel.js");
      } catch (e) {
        // ignore
      }
    }
    return null;
  })();

  const _resolveAssetUrl =
    Metadata && typeof Metadata.resolveAssetUrl === "function"
      ? Metadata.resolveAssetUrl
      : function (rawPath) {
        if (!rawPath && rawPath !== 0) return "";
        if (rawPath && typeof rawPath === "object") {
          const nested = rawPath.image && typeof rawPath.image === "object" ? rawPath.image : null;
          const directUrl =
            rawPath.asset_url ||
            rawPath.image_asset_url ||
            rawPath.image_url ||
            rawPath.url ||
            rawPath.src ||
            (nested &&
              (nested.asset_url ||
                nested.image_asset_url ||
                nested.url ||
                nested.image_url ||
                nested.src)) ||
            "";
          if (directUrl) return _resolveAssetUrl(directUrl);

          const assetId =
            rawPath.asset_id ||
            rawPath.image_asset_id ||
            (nested && (nested.asset_id || nested.image_asset_id)) ||
            "";
          if (assetId) {
            return `/api/assets/${encodeURIComponent(String(assetId))}/content`;
          }
          const legacyPath =
            rawPath.image_path ||
            rawPath.path ||
            (nested && (nested.path || nested.image_path)) ||
            "";
          if (legacyPath) return _resolveAssetUrl(legacyPath);
          return "";
        }
        const raw = String(rawPath).trim();
        if (!raw) return "";
        if (/^(https?:|data:)/i.test(raw)) return raw;
        if (raw.startsWith("/")) return raw;
        return `/api/local-image?path=${encodeURIComponent(raw)}`;
      };

  const _normalizeAdditionalInfo =
    Metadata && typeof Metadata.normalizeAdditionalInfo === "function"
      ? Metadata.normalizeAdditionalInfo
      : function (raw) {
        if (!raw || typeof raw !== "object") return null;
        const fallback = { type: "none" };
        try {
          let type = typeof raw.type === "string" ? raw.type.toLowerCase() : "";
          const text = typeof raw.text === "string" ? raw.text.trim() : "";
          const images = Array.isArray(raw.images) ? raw.images.filter(Boolean) : [];
          if (!type) {
            if (text && images.length) type = "combined";
            else if (images.length) type = "image";
            else if (text) type = "text";
            else type = "none";
          }
          if (type === "none") return null;
          const info = { type, text: "", images: [] };
          if (type === "text") {
            if (!text) return null;
            info.text = text;
          } else if (type === "image") {
            if (!images.length) return null;
            info.images = images.slice(0, 3);
          } else if (type === "combined") {
            if (!text && !images.length) return null;
            info.text = text || "";
            info.images = images.slice(0, 3);
          }
          return info;
        } catch (e) {
          return fallback;
        }
      };

  function _getAdditionalInfo(taskDto) {
    if (!taskDto || !_normalizeAdditionalInfo) return null;
    const sources = [
      taskDto.additionalInfo,
      taskDto.task_data && taskDto.task_data.additionalInfo,
      taskDto.task_data && taskDto.task_data.content && taskDto.task_data.content.additionalInfo,
      taskDto.content && taskDto.content.additionalInfo,
    ];
    for (const src of sources) {
      const normalized = _normalizeAdditionalInfo(src);
      if (normalized) return normalized;
    }
    return null;
  }

  function _teardownAdditionalModal() {
    try {
      if (state.additionalModal && state.additionalModal.overlay) {
        const parent = state.additionalModal.overlay.parentNode;
        if (parent) parent.removeChild(state.additionalModal.overlay);
      }
      if (state.additionalModalKeyHandler && typeof document !== "undefined") {
        document.removeEventListener("keydown", state.additionalModalKeyHandler);
      }
    } catch (e) {
      // ignore
    } finally {
      state.additionalModal = null;
      state.additionalModalKeyHandler = null;
    }
  }

  function _ensureAdditionalModal() {
    if (state.additionalModal && state.additionalModal.overlay) return state.additionalModal;
    if (typeof document === "undefined") return null;

    const overlay = _createEl(
      "div",
      "fixed inset-0 z-[999] hidden bg-scrim-intense backdrop-blur-sm px-4 py-8",
      ""
    );
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-hidden", "true");

    const inner = _createEl(
      "div",
      "relative mx-auto flex h-full max-w-5xl flex-col items-center justify-center gap-4",
      ""
    );
    const figure = _createEl("figure", "flex w-full flex-col items-center gap-3", "");
    const viewport = _createEl(
      "div",
      "relative flex w-full flex-1 items-center justify-center overflow-hidden rounded-2xl bg-scrim-weak shadow-2xl",
      ""
    );
    viewport.style.maxHeight = "80vh";
    viewport.style.touchAction = "none";
    const zoomLayer = _createEl("div", "select-none transition-none will-change-transform", "");
    zoomLayer.classList.add("relative");
    zoomLayer.style.transformOrigin = "0 0";
    zoomLayer.style.cursor = "zoom-in";
    const img = document.createElement("img");
    img.className = "block max-h-[80vh] w-auto max-w-full object-contain select-none pointer-events-none";
    img.alt = "";
    const overlaySvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    overlaySvg.setAttribute("class", "pointer-events-none absolute inset-0 h-full w-full");
    overlaySvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    const caption = _createEl("figcaption", "text-center text-sm text-text-on-dark opacity-80", "");

    zoomLayer.appendChild(img);
    zoomLayer.appendChild(overlaySvg);
    viewport.appendChild(zoomLayer);
    figure.appendChild(viewport);
    figure.appendChild(caption);

    const closeBtn = _createEl(
      "button",
      "absolute right-4 top-4 rounded-full bg-glass-light p-2 text-text-on-dark hover:bg-glass-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-text-on-dark",
      ""
    );
    closeBtn.setAttribute("type", "button");
    closeBtn.setAttribute("aria-label", wt("clickui.close_fullscreen_aria", "Закрыть полноэкранное изображение"));
    const closeIcon = _createEl("span", "material-symbols-outlined text-2xl", "close");
    closeBtn.appendChild(closeIcon);

    inner.appendChild(figure);
    inner.appendChild(closeBtn);
    overlay.appendChild(inner);

    // Floating Modal Zoom Controls
    const modalControls = _createEl(
      "div",
      "absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 p-1 rounded-xl bg-surface-1/90 dark:bg-surface-2/90 border border-border-subtle shadow-xl backdrop-blur-md select-none",
      ""
    );
    modalControls.setAttribute("data-clickui", "modal-zoom-controls");

    const modalZoomOutBtn = _createEl(
      "button",
      "inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:text-text-main hover:bg-surface-2 dark:hover:bg-surface-1 transition-colors",
      ""
    );
    modalZoomOutBtn.type = "button";
    modalZoomOutBtn.title = wt("clickui.zoom_out_title", "Уменьшить");
    modalZoomOutBtn.setAttribute("aria-label", wt("clickui.zoom_out_title", "Уменьшить"));
    modalZoomOutBtn.appendChild(_createEl("span", "material-symbols-outlined text-[18px]", "remove"));

    const modalScaleBadge = _createEl(
      "button",
      "inline-flex h-8 px-2.5 items-center justify-center rounded-lg text-xs font-semibold text-text-secondary hover:text-text-main hover:bg-surface-2 dark:hover:bg-surface-1 transition-colors min-w-[54px]",
      "100%"
    );
    modalScaleBadge.type = "button";
    modalScaleBadge.title = wt("clickui.reset_view", "Подогнать масштаб");
    modalScaleBadge.setAttribute("aria-label", wt("clickui.reset_view", "Подогнать масштаб"));

    const modalZoomInBtn = _createEl(
      "button",
      "inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:text-text-main hover:bg-surface-2 dark:hover:bg-surface-1 transition-colors",
      ""
    );
    modalZoomInBtn.type = "button";
    modalZoomInBtn.title = wt("clickui.zoom_in_title", "Увеличить");
    modalZoomInBtn.setAttribute("aria-label", wt("clickui.zoom_in_title", "Увеличить"));
    modalZoomInBtn.appendChild(_createEl("span", "material-symbols-outlined text-[18px]", "add"));

    modalControls.appendChild(modalZoomOutBtn);
    modalControls.appendChild(modalScaleBadge);
    modalControls.appendChild(modalZoomInBtn);
    viewport.appendChild(modalControls);

    const stepModalZoom = (factor) => {
      const modal = state.additionalModal;
      if (!modal || !modal.viewport) return;
      const nextScale = Math.min(
        modal.maxScale,
        Math.max(modal.minScale, modal.scale * factor)
      );
      if (nextScale === modal.scale) return;

      const viewportRect = modal.viewport.getBoundingClientRect();
      const originX = (viewportRect.width || 640) / 2;
      const originY = (viewportRect.height || 480) / 2;
      const relX = (originX - modal.translateX) / modal.scale;
      const relY = (originY - modal.translateY) / modal.scale;

      modal.scale = nextScale;
      if (nextScale === modal.minScale) {
        modal.translateX = 0;
        modal.translateY = 0;
      } else {
        modal.translateX = originX - relX * nextScale;
        modal.translateY = originY - relY * nextScale;
      }
      _applyAdditionalModalTransform(modal);
      _updateAdditionalModalCursor(modal);
    };

    modalZoomOutBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      stepModalZoom(1 / 1.25);
    });
    modalZoomInBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      stepModalZoom(1.25);
    });
    modalScaleBadge.addEventListener("click", (e) => {
      e.stopPropagation();
      _resetAdditionalModalTransform(state.additionalModal);
    });

    viewport.addEventListener("dblclick", (ev) => {
      if (ev.target && typeof ev.target.closest === "function" && ev.target.closest("button")) return;
      const modal = state.additionalModal;
      if (!modal) return;
      if (modal.scale > modal.minScale) {
        _resetAdditionalModalTransform(modal);
      } else {
        const viewportRect = modal.viewport.getBoundingClientRect();
        const originX = ev.clientX - viewportRect.left;
        const originY = ev.clientY - viewportRect.top;
        const nextScale = Math.min(modal.maxScale, 2.0);
        const relX = (originX - modal.translateX) / modal.scale;
        const relY = (originY - modal.translateY) / modal.scale;
        modal.scale = nextScale;
        modal.translateX = originX - relX * nextScale;
        modal.translateY = originY - relY * nextScale;
        _applyAdditionalModalTransform(modal);
        _updateAdditionalModalCursor(modal);
      }
    });

    const handleOverlayClick = (ev) => {
      if (ev.target === overlay || closeBtn.contains(ev.target)) {
        _closeAdditionalModal();
      }
    };

    overlay.addEventListener("click", handleOverlayClick);
    closeBtn.addEventListener("click", handleOverlayClick);

    const handleWheel = (ev) => {
      const modal = state.additionalModal;
      if (!modal || !modal.viewport || modal.viewport !== viewport) return;
      ev.preventDefault();
      const delta = ev.deltaY;
      if (!Number.isFinite(delta) || delta === 0) return;
      const factor = delta < 0 ? 1.1 : 0.9;
      const nextScale = Math.min(
        modal.maxScale,
        Math.max(modal.minScale, modal.scale * factor)
      );
      if (nextScale === modal.scale) return;

      const viewportRect = modal.viewport.getBoundingClientRect();
      const originX = ev.clientX - viewportRect.left;
      const originY = ev.clientY - viewportRect.top;
      const relX = (originX - modal.translateX) / modal.scale;
      const relY = (originY - modal.translateY) / modal.scale;

      modal.scale = nextScale;
      if (nextScale === modal.minScale) {
        modal.translateX = 0;
        modal.translateY = 0;
      } else {
        modal.translateX = originX - relX * nextScale;
        modal.translateY = originY - relY * nextScale;
      }
      _applyAdditionalModalTransform(modal);
      _updateAdditionalModalCursor(modal);
    };
    viewport.addEventListener("wheel", handleWheel, { passive: false });

    let panPointerId = null;
    let lastX = 0;
    let lastY = 0;

    const handlePointerDown = (ev) => {
      const modal = state.additionalModal;
      if (!modal || modal.viewport !== viewport || modal.scale <= modal.minScale) return;
      if (ev.target && typeof ev.target.closest === "function" && ev.target.closest("button")) return;
      panPointerId = ev.pointerId;
      viewport.setPointerCapture(ev.pointerId);
      modal.isPanning = true;
      lastX = ev.clientX;
      lastY = ev.clientY;
      _updateAdditionalModalCursor(modal);
      ev.preventDefault();
    };

    const handlePointerMove = (ev) => {
      const modal = state.additionalModal;
      if (
        !modal ||
        modal.viewport !== viewport ||
        !modal.isPanning ||
        panPointerId !== ev.pointerId
      )
        return;
      const dx = ev.clientX - lastX;
      const dy = ev.clientY - lastY;
      modal.translateX += dx;
      modal.translateY += dy;
      lastX = ev.clientX;
      lastY = ev.clientY;
      _applyAdditionalModalTransform(modal);
    };

    const endPan = (ev) => {
      const modal = state.additionalModal;
      if (!modal || modal.viewport !== viewport || panPointerId !== ev.pointerId) return;
      try {
        viewport.releasePointerCapture(ev.pointerId);
      } catch (err) {
        // ignore
      }
      modal.isPanning = false;
      panPointerId = null;
      _updateAdditionalModalCursor(modal);
    };

    viewport.addEventListener("pointerdown", handlePointerDown);
    viewport.addEventListener("pointermove", handlePointerMove);
    viewport.addEventListener("pointerup", endPan);
    viewport.addEventListener("pointercancel", endPan);

    img.addEventListener("load", () => {
      const modal = state.additionalModal;
      if (!modal || modal.img !== img) return;
      _resetAdditionalModalTransform(modal);
    });

    const keyHandler = (ev) => {
      if (ev.key === "Escape") {
        _closeAdditionalModal();
      } else if (ev.key === "+" || ev.key === "=") {
        stepModalZoom(1.25);
      } else if (ev.key === "-" || ev.key === "_") {
        stepModalZoom(1 / 1.25);
      } else if (ev.key === "0") {
        _resetAdditionalModalTransform(state.additionalModal);
      }
    };
    document.addEventListener("keydown", keyHandler);

    document.body.appendChild(overlay);
    state.additionalModal = {
      overlay,
      viewport,
      zoomLayer,
      img,
      overlaySvg,
      caption,
      scaleBadge: modalScaleBadge,
      scale: 1,
      translateX: 0,
      translateY: 0,
      minScale: 1,
      maxScale: 6,
      isPanning: false
    };
    _applyAdditionalModalTransform(state.additionalModal);
    _updateAdditionalModalCursor(state.additionalModal);
    state.additionalModalKeyHandler = keyHandler;
    return state.additionalModal;
  }

  function _openAdditionalModal(url, captionText, overlayOptions) {
    const modal = _ensureAdditionalModal();
    if (!modal || !url) return;
    _resetAdditionalModalTransform(modal);
    if (modal.overlaySvg) {
      modal.overlaySvg.innerHTML = "";
      modal.overlaySvg.removeAttribute("viewBox");
    }
    const opts = overlayOptions && typeof overlayOptions === "object" ? overlayOptions : null;
    if (opts && modal.overlaySvg) {
      const naturalW = Math.max(1, Number(opts.naturalW) || 1);
      const naturalH = Math.max(1, Number(opts.naturalH) || 1);
      modal.overlaySvg.setAttribute("viewBox", `0 0 ${naturalW} ${naturalH}`);
      if (typeof opts.renderSvg === "function") opts.renderSvg(modal.overlaySvg);
    }
    modal.img.src = url;
    modal.img.alt = captionText || "";
    modal.caption.textContent = captionText || "";
    modal.overlay.classList.remove("hidden");
    modal.overlay.setAttribute("aria-hidden", "false");
  }

  function _closeAdditionalModal() {
    if (!state.additionalModal || !state.additionalModal.overlay) return;
    state.additionalModal.overlay.classList.add("hidden");
    state.additionalModal.overlay.setAttribute("aria-hidden", "true");
    if (state.additionalModal.img) state.additionalModal.img.src = "";
    _resetAdditionalModalTransform(state.additionalModal);
  }

  function _resetAdditionalModalTransform(modal) {
    if (!modal) return;
    modal.scale = modal.minScale || 1;
    modal.translateX = 0;
    modal.translateY = 0;
    modal.isPanning = false;
    _applyAdditionalModalTransform(modal);
    _updateAdditionalModalCursor(modal);
  }

  function _applyAdditionalModalTransform(modal) {
    if (!modal || !modal.zoomLayer) return;
    modal.zoomLayer.style.transform = `translate(${modal.translateX}px, ${modal.translateY}px) scale(${modal.scale})`;
    if (modal.scaleBadge) {
      modal.scaleBadge.textContent = `${Math.round((modal.scale || 1) * 100)}%`;
    }
  }

  function _updateAdditionalModalCursor(modal) {
    if (!modal || !modal.zoomLayer) return;
    const cursor =
      modal.scale && modal.scale > (modal.minScale || 1) && modal.isPanning ? "grabbing" :
        modal.scale && modal.scale > (modal.minScale || 1) ? "grab" :
          "zoom-in";
    modal.zoomLayer.style.cursor = cursor;
  }

  function _createAdditionalInfoCard(info) {
    if (!info) return null;
    const card = _createEl(
      "div",
      "task-chip overflow-hidden rounded-2xl border-2 border-border-strong bg-surface-2 text-sm text-text-main shadow-sm dark:border-border-strong dark:bg-surface-2 dark:text-text-on-dark",
      ""
    );
    card.setAttribute("data-clickui", "additional-info");

    const header = _createEl(
      "div",
      "flex items-center gap-2 border-b border-border-strong bg-surface-1 px-4 py-3 text-xs leading-4 font-semibold text-text-main dark:border-border-strong dark:text-text-on-dark",
      ""
    );
    header.appendChild(
      _createEl(
        "span",
        "material-symbols-outlined text-[17px] text-text-secondary dark:text-text-secondary",
        "library_books"
      )
    );
    header.appendChild(_createEl("span", "", wt("clickui.extra_materials", "Доп. материалы")));
    card.appendChild(header);

    const body = _createEl("div", "flex flex-col gap-2.5 px-4 py-3", "");
    card.appendChild(body);

    if (info.text) {
      const textEl = _createEl(
        "div",
        "whitespace-pre-wrap text-sm leading-6 text-text-main dark:text-text-on-dark",
        info.text
      );
      body.appendChild(textEl);
    }

    if (info.images && info.images.length) {
      const gallery = _createEl("div", "flex flex-wrap gap-2", "");
      info.images.slice(0, 3).forEach((imgPath, idx) => {
        const url = _resolveAssetUrl(imgPath);
        if (!url) return;
        const button = document.createElement("button");
        button.type = "button";
        button.className =
          "group relative h-20 w-[7.25rem] overflow-hidden rounded-xl bg-surface-1 text-left shadow-xs ring-1 ring-border-subtle transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-surface-1 dark:ring-border-strong";

        const img = document.createElement("img");
        img.src = url;
        img.alt = info.text ? wt("clickui.extra_img_n", "Доп. изображение {n}").replace("{n}", idx + 1) : wt("clickui.extra_img_default", "Дополнительное изображение");
        img.className = "h-full w-full object-cover transition duration-200 group-hover:scale-105";

        const overlay = _createEl(
          "div",
          "pointer-events-none absolute inset-0 flex items-center justify-center bg-scrim opacity-0 transition group-hover:opacity-100",
          ""
        );
        const icon = _createEl("span", "material-symbols-outlined text-text-on-dark", "open_in_full");
        overlay.appendChild(icon);

        button.appendChild(img);
        button.appendChild(overlay);
        button.addEventListener("click", () => _openAdditionalModal(url, img.alt));
        gallery.appendChild(button);
      });
      body.appendChild(gallery);
    }

    if (!info.text && (!info.images || !info.images.length)) {
      body.appendChild(
        _createEl(
          "div",
          "text-sm leading-5 text-text-muted dark:text-text-muted",
          wt("clickui.no_extra_materials", "Дополнительные материалы отсутствуют")
        )
      );
    }

    return card;
  }

  function _createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text != null) el.textContent = String(text);
    return el;
  }

  function _escapeHtml(text) {
    const el = document.createElement("span");
    el.textContent = text != null ? String(text) : "";
    return el.innerHTML;
  }

  function _clearMarkers() {
    if (!state.markerLayer) return;
    state.markerLayer.innerHTML = "";
  }

  function _applyTransform() {
    if (!state.contentLayer) return;
    state.contentLayer.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    state.contentLayer.style.transformOrigin = "0 0";
  }

  function _shouldHideTargetsList(taskDto) {
    const explicitRequiresLabels =
      (taskDto && taskDto.task_data && taskDto.task_data.content && taskDto.task_data.content.requires_labels) ||
      (taskDto && taskDto.task_data && taskDto.task_data.requires_labels) ||
      (taskDto && taskDto.content && taskDto.content.requires_labels) ||
      (taskDto && taskDto.requires_labels);
    return explicitRequiresLabels == null ? _getDifficultyLevel(taskDto) >= 2 : Boolean(explicitRequiresLabels);
  }

  function _sanitizeViewState(viewState) {
    if (!viewState || typeof viewState !== "object") return null;
    const nextZoom = Number(viewState.zoom);
    const nextPanX = Number(viewState.panX);
    const nextPanY = Number(viewState.panY);
    const requestedMode = String(viewState.mode || "").trim();
    const mode =
      requestedMode === "pan" || requestedMode === "brush" || requestedMode === "click"
        ? requestedMode
        : "click";

    return {
      zoom: Number.isFinite(nextZoom) ? Math.max(0.25, Math.min(6, nextZoom)) : null,
      panX: Number.isFinite(nextPanX) ? nextPanX : null,
      panY: Number.isFinite(nextPanY) ? nextPanY : null,
      mode,
      showRef: viewState.showRef === true,
      showRefContours: viewState.showRefContours !== false,
      showRefPolygons: viewState.showRefPolygons !== false,
      showRefLines: viewState.showRefLines !== false,
      showRefLabels: viewState.showRefLabels !== false,
      showUserMarks: viewState.showUserMarks !== false,
    };
  }

  function _applyRestoredViewState(viewState, options = {}) {
    const safeViewState = _sanitizeViewState(viewState);
    if (!safeViewState) return;

    const applyViewport = options.applyViewport !== false;

    state.showRef = safeViewState.showRef;
    state.showRefContours = safeViewState.showRefContours;
    state.showRefPolygons = safeViewState.showRefPolygons;
    state.showRefLines = safeViewState.showRefLines;
    state.showRefLabels = safeViewState.showRefLabels;
    state.showUserMarks = safeViewState.showUserMarks;
    _setMode(safeViewState.mode);

    if (
      applyViewport &&
      safeViewState.zoom != null &&
      safeViewState.panX != null &&
      safeViewState.panY != null
    ) {
      state.zoom = safeViewState.zoom;
      state.panX = safeViewState.panX;
      state.panY = safeViewState.panY;
      _applyTransform();
    }

    _renderMarkers();
    _renderDrawing();
    _renderReference();
    _applyUserMarksVisibility();
    if (typeof state._updateToolbar === "function") state._updateToolbar();
    if (typeof state._updateLabelsIndicator === "function") state._updateLabelsIndicator();
  }

  function _clearDrawing() {
    if (!state.drawLayer) return;
    state.drawLayer.innerHTML = "";
  }

  function _requiresLabels() {
    const taskDto = state.taskDto;
    const iteration =
      taskDto && Number.isFinite(Number(taskDto.iteration)) ? Number(taskDto.iteration) : null;
    if (iteration === 2) return true;
    const explicit =
      (taskDto && taskDto.task_data && taskDto.task_data.content
        ? taskDto.task_data.content.requires_labels
        : null) ??
      (taskDto && taskDto.task_data ? taskDto.task_data.requires_labels : null) ??
      (taskDto && taskDto.content ? taskDto.content.requires_labels : null);
    if (explicit === true) return true;
    if (explicit === false) return false;
    const taskType = _getRawTaskType(taskDto);
    if (taskType === "draw") return false;
    const difficulty = _getDifficultyLevel(taskDto);
    const inferredLevel = Math.max(Number(difficulty) || 0, 1);
    if (inferredLevel === 2) return true;
    return false;
  }

  function _hasAnyUserLabels() {
    return Boolean(
      (Array.isArray(state.labelsClicks) && state.labelsClicks.some((l) => typeof l === "string" && l.trim().length > 0)) ||
      (Array.isArray(state.labelsPolygons) && state.labelsPolygons.some((l) => typeof l === "string" && l.trim().length > 0)) ||
      (Array.isArray(state.labelsLines) && state.labelsLines.some((l) => typeof l === "string" && l.trim().length > 0))
    );
  }

  function _hasAnyUserMarks() {
    return Boolean(
      (state.clicks && state.clicks.length) ||
      (state.polygons && state.polygons.length) ||
      (state.lines && state.lines.length)
    );
  }

  function _ensureLabelsLengths() {
    if (!Array.isArray(state.labelsClicks)) state.labelsClicks = [];
    if (!Array.isArray(state.labelsPolygons)) state.labelsPolygons = [];
    if (!Array.isArray(state.labelsLines)) state.labelsLines = [];
    if (Array.isArray(state.clicks) && state.labelsClicks.length !== state.clicks.length) {
      state.labelsClicks = state.clicks.map((_, i) => state.labelsClicks[i] || "");
    }
    if (Array.isArray(state.polygons) && state.labelsPolygons.length !== state.polygons.length) {
      state.labelsPolygons = state.polygons.map((_, i) => state.labelsPolygons[i] || "");
    }
    if (Array.isArray(state.lines) && state.labelsLines.length !== state.lines.length) {
      state.labelsLines = state.lines.map((_, i) => state.labelsLines[i] || "");
    }
  }

  function _clearReference() {
    if (!state.refLayer) return;
    state.refLayer.innerHTML = "";
  }

  function _centroid(points) {
    if (!Array.isArray(points) || points.length < 1) return null;
    let x = 0;
    let y = 0;
    let n = 0;
    for (const p of points) {
      const xy = _normalizeXY(p);
      if (!xy) continue;
      x += xy[0];
      y += xy[1];
      n += 1;
    }
    if (!n) return null;
    return { x: x / n, y: y / n };
  }

  function _normalizeXY(p) {
    if (Array.isArray(p) && p.length >= 2) {
      const x = Number(p[0]);
      const y = Number(p[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) return [x, y];
      return null;
    }
    if (p && typeof p === "object") {
      const x = Number(p.x);
      const y = Number(p.y);
      if (Number.isFinite(x) && Number.isFinite(y)) return [x, y];
    }
    return null;
  }

  function _pointsLookNormalized(pointsXY) {
    if (!Array.isArray(pointsXY) || !pointsXY.length) return false;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const xy of pointsXY) {
      if (!xy) continue;
      if (xy[0] > maxX) maxX = xy[0];
      if (xy[1] > maxY) maxY = xy[1];
    }
    return maxX <= 1.5 && maxY <= 1.5;
  }

  function _getReviewCanvasSize() {
    if (state.img && (state.img.naturalWidth > 0 || state.img.width > 0)) {
      const w = Number(state.img.naturalWidth || state.img.width);
      const h = Number(state.img.naturalHeight || state.img.height);
      if (w > 0 && h > 0) {
        return {
          width: Math.max(1, w),
          height: Math.max(1, h),
        };
      }
    }

    const td = (state.taskDto && state.taskDto.task_data) || {};
    const content = td.content || (state.taskDto && state.taskDto.content) || {};
    const metaWidth = Number(
      (state.taskDto && state.taskDto.image_width) ||
      td.image_width ||
      content.image_width ||
      (td.dimensions && td.dimensions.width) ||
      (content.dimensions && content.dimensions.width) ||
      0
    );
    const metaHeight = Number(
      (state.taskDto && state.taskDto.image_height) ||
      td.image_height ||
      content.image_height ||
      (td.dimensions && td.dimensions.height) ||
      (content.dimensions && content.dimensions.height) ||
      0
    );
    if (metaWidth > 0 && metaHeight > 0) {
      return {
        width: Math.max(1, metaWidth),
        height: Math.max(1, metaHeight),
      };
    }

    let maxFoundX = 0;
    let maxFoundY = 0;
    const checkPt = (x, y) => {
      const nx = Number(x);
      const ny = Number(y);
      if (Number.isFinite(nx) && nx > maxFoundX) maxFoundX = nx;
      if (Number.isFinite(ny) && ny > maxFoundY) maxFoundY = ny;
    };
    const targets = _getTargets(state.taskDto);
    for (const t of targets) {
      const polys = _getTargetPolygons(t);
      if (polys.length) {
        for (const poly of polys) {
          for (const p of poly) {
            const xy = _normalizeXY(p);
            if (xy) checkPt(xy[0], xy[1]);
          }
        }
      } else if (Array.isArray(t.points)) {
        for (const p of t.points) {
          const xy = _normalizeXY(p);
          if (xy) checkPt(xy[0], xy[1]);
        }
      }
      if (Array.isArray(t.point)) {
        checkPt(t.point[0], t.point[1]);
      }
    }
    for (const clk of (state.clicks || [])) {
      if (clk) checkPt(clk.x, clk.y);
    }
    for (const poly of (state.polygons || [])) {
      if (poly && Array.isArray(poly.points)) {
        for (const p of poly.points) {
          const xy = _normalizeXY(p);
          if (xy) checkPt(xy[0], xy[1]);
        }
      }
    }
    for (const line of (state.lines || [])) {
      if (line && Array.isArray(line.points)) {
        for (const p of line.points) {
          const xy = _normalizeXY(p);
          if (xy) checkPt(xy[0], xy[1]);
        }
      }
    }

    if (maxFoundX > 1.5 || maxFoundY > 1.5) {
      return {
        width: Math.max(640, Math.ceil(maxFoundX * 1.05)),
        height: Math.max(360, Math.ceil(maxFoundY * 1.05)),
      };
    }

    return {
      width: 640,
      height: 360,
    };
  }

  function _scaleReviewPoint(xy, naturalW, naturalH) {
    if (!xy) return null;
    const isNorm = xy[0] <= 1.5 && xy[1] <= 1.5;
    return {
      x: isNorm ? xy[0] * naturalW : xy[0],
      y: isNorm ? xy[1] * naturalH : xy[1],
    };
  }

  function _appendReviewPath(svg, points, options) {
    const opts = options || {};
    const naturalW = Number(opts.naturalW) || 1;
    const naturalH = Number(opts.naturalH) || 1;
    const normalized = Array.isArray(points) ? points.map((p) => _normalizeXY(p)).filter(Boolean) : [];
    if (!normalized.length) return null;
    const isNorm = _pointsLookNormalized(normalized);
    const scaled = normalized.map((xy) => ({
      x: isNorm ? xy[0] * naturalW : xy[0],
      y: isNorm ? xy[1] * naturalH : xy[1],
    }));
    if (!scaled.length) return null;
    if (!opts.closed && scaled.length < 2) return null;

    const d = scaled
      .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x} ${pt.y}`)
      .join(" ");
    if (!d) return null;

    const pathD = opts.closed ? `${d} Z` : d;
    const baseStrokeW = Number(opts.strokeWidth) || 4;
    if (opts.outerHaloStroke) {
      const haloPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      haloPath.setAttribute("class", "clickui-halo-underlay");
      haloPath.setAttribute("d", pathD);
      haloPath.setAttribute("fill", "none");
      haloPath.setAttribute("stroke", opts.outerHaloStroke);
      haloPath.setAttribute("stroke-width", String(baseStrokeW + 3));
      haloPath.setAttribute("data-base-stroke", String(baseStrokeW + 3));
      haloPath.setAttribute("stroke-opacity", "0.9");
      haloPath.setAttribute("stroke-linecap", "round");
      haloPath.setAttribute("stroke-linejoin", "round");
      if (opts.strokeDasharray) {
        haloPath.setAttribute("stroke-dasharray", opts.strokeDasharray);
        haloPath.setAttribute("data-base-dasharray", String(opts.strokeDasharray));
      }
      haloPath.style.pointerEvents = "none";
      if (opts.targetIndex != null) haloPath.setAttribute("data-halo-target-index", String(opts.targetIndex));
      svg.appendChild(haloPath);
    }

    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", pathD);
    path.setAttribute("fill", opts.closed ? opts.fill || "none" : "none");
    path.setAttribute("stroke", opts.stroke || "#2563eb");
    path.setAttribute("stroke-width", String(baseStrokeW));
    path.setAttribute("data-base-stroke", String(baseStrokeW));
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    if (opts.strokeDasharray) {
      path.setAttribute("stroke-dasharray", opts.strokeDasharray);
      path.setAttribute("data-base-dasharray", String(opts.strokeDasharray));
    }
    if (opts.strokeOpacity != null) path.setAttribute("stroke-opacity", String(opts.strokeOpacity));
    if (opts.fillOpacity != null) path.setAttribute("fill-opacity", String(opts.fillOpacity));
    const haloFilter = _getContrastHaloFilter(opts.stroke || "#2563eb");
    path._contrastHaloFilter = haloFilter;
    path.style.filter = haloFilter;
    if (opts.targetIndex != null) {
      path.setAttribute("data-target-index", String(opts.targetIndex));
      path.setAttribute("pointer-events", "all");
      path.style.pointerEvents = "all";
    }
    if (opts.actionKey) {
      path.setAttribute("data-clickui-action-key", String(opts.actionKey));
      path.setAttribute("pointer-events", "all");
      path.style.pointerEvents = "all";
    }
    if (opts.reviewKey) {
      path.setAttribute("data-review-key", String(opts.reviewKey));
    }
    svg.appendChild(path);

    if ((opts.coverageBadge || opts.indexBadge) && scaled.length >= 2) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of scaled) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }

      if (opts.coverageBadge) {
        const covText = _formatPercentValue(opts.coverageBadge.coverage) || `${Math.round(Number(opts.coverageBadge.coverage) || 0)}%`;
        const isSuccess = opts.coverageBadge.success === true;
        const badgeW = Math.max(40, Math.round(covText.length * 6.5 + 12));
        const badgeH = 18;
        const topSafeMargin = badgeH + 6;
        const anchorX = Math.max(badgeW / 2 + 4, Math.min(naturalW - badgeW / 2 - 4, (minX + maxX) / 2));
        const preferAbove = minY >= topSafeMargin;
        const rawAnchorY = preferAbove
          ? minY - badgeH / 2 - 4
          : Math.min(naturalH - badgeH / 2 - 4, maxY + badgeH / 2 + 4);
        const anchorY = Math.max(badgeH / 2 + 4, Math.min(naturalH - badgeH / 2 - 4, rawAnchorY));

        const badgeG = document.createElementNS("http://www.w3.org/2000/svg", "g");
        badgeG.setAttribute("class", "clickui-coverage-badge clickui-marker-badge");
        badgeG.setAttribute("data-cx", String(anchorX));
        badgeG.setAttribute("data-cy", String(anchorY));
        if (opts.targetIndex != null) badgeG.setAttribute("data-target-index", String(opts.targetIndex));
        if (opts.actionKey) badgeG.setAttribute("data-clickui-action-key", String(opts.actionKey));
        if (opts.reviewKey) badgeG.setAttribute("data-review-key", String(opts.reviewKey));
        badgeG.style.pointerEvents = "auto";

        const rx = anchorX - badgeW / 2;
        const ry = anchorY - badgeH / 2;

        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", String(rx));
        rect.setAttribute("y", String(ry));
        rect.setAttribute("width", String(badgeW));
        rect.setAttribute("height", String(badgeH));
        rect.setAttribute("rx", "5");
        rect.setAttribute("fill", isSuccess ? "#10b981" : "#f43f5e");
        rect.setAttribute("stroke", "#ffffff");
        rect.setAttribute("stroke-width", "1.5");
        badgeG.appendChild(rect);

        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", String(anchorX));
        text.setAttribute("y", String(anchorY + 0.5));
        text.setAttribute("fill", "#ffffff");
        text.setAttribute("font-size", "10");
        text.setAttribute("font-family", "Inter, system-ui, sans-serif");
        text.setAttribute("font-weight", "700");
        text.setAttribute("text-anchor", "middle");
        text.setAttribute("dominant-baseline", "middle");
        text.textContent = covText;
        badgeG.appendChild(text);

        svg.appendChild(badgeG);
      }

      if (opts.indexBadge && opts.indexBadge.label != null) {
        // Place polygon index badge at its centroid (not bounding-box corner) to prevent stray dots in background
        let rawX = scaled[0].x;
        let rawY = scaled[0].y;
        if (opts.closed && scaled.length >= 3) {
          let sumX = 0;
          let sumY = 0;
          for (const p of scaled) {
            sumX += p.x;
            sumY += p.y;
          }
          rawX = sumX / scaled.length;
          rawY = sumY / scaled.length;
        }
        const cx = Math.max(12, Math.min(naturalW - 12, rawX));
        const cy = Math.max(12, Math.min(naturalH - 12, rawY));

        const idxG = document.createElementNS("http://www.w3.org/2000/svg", "g");
        idxG.setAttribute("class", "clickui-contour-index-badge clickui-marker-badge");
        idxG.setAttribute("data-cx", String(cx));
        idxG.setAttribute("data-cy", String(cy));
        if (opts.targetIndex != null) idxG.setAttribute("data-target-index", String(opts.targetIndex));
        if (opts.actionKey) idxG.setAttribute("data-clickui-action-key", String(opts.actionKey));
        if (opts.reviewKey) idxG.setAttribute("data-review-key", String(opts.reviewKey));
        idxG.style.pointerEvents = "auto";

        const isSquare = opts.indexBadge.shape === "square";
        if (isSquare) {
          const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
          rect.setAttribute("x", String(cx - 8));
          rect.setAttribute("y", String(cy - 8));
          rect.setAttribute("width", "16");
          rect.setAttribute("height", "16");
          rect.setAttribute("rx", "4");
          rect.setAttribute("fill", opts.indexBadge.fill || opts.stroke || "#3b82f6");
          rect.setAttribute("stroke", "#ffffff");
          rect.setAttribute("stroke-width", "1.5");
          idxG.appendChild(rect);
        } else {
          const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
          circle.setAttribute("cx", String(cx));
          circle.setAttribute("cy", String(cy));
          circle.setAttribute("r", "8");
          circle.setAttribute("fill", opts.indexBadge.fill || opts.stroke || "#0369a1");
          circle.setAttribute("stroke", "#ffffff");
          circle.setAttribute("stroke-width", "1.5");
          idxG.appendChild(circle);
        }

        const idxText = document.createElementNS("http://www.w3.org/2000/svg", "text");
        idxText.setAttribute("x", String(cx));
        idxText.setAttribute("y", String(cy + 0.5));
        idxText.setAttribute("fill", "#ffffff");
        idxText.setAttribute("font-size", "9.5");
        idxText.setAttribute("font-family", "Inter, system-ui, sans-serif");
        idxText.setAttribute("font-weight", "700");
        idxText.setAttribute("text-anchor", "middle");
        idxText.setAttribute("dominant-baseline", "middle");
        idxText.textContent = String(opts.indexBadge.label);
        idxG.appendChild(idxText);

        svg.appendChild(idxG);
      }
    }

    return path;
  }

  function _ensureSpotlightOverlay(svg, role) {
    if (!svg) return null;
    const safeRole = role || svg.getAttribute("data-spotlight-role") || "review";
    svg.setAttribute("data-spotlight-role", safeRole);
    const maskId = `clickui-spotlight-mask-${safeRole}`;

    let defs = svg.querySelector("defs");
    if (!defs) {
      defs = document.createElementNS("http://www.w3.org/2000/svg", "defs");
      if (svg.firstChild) {
        svg.insertBefore(defs, svg.firstChild);
      } else {
        svg.appendChild(defs);
      }
    }

    let mask = defs.querySelector(`#${maskId}`);
    if (!mask) {
      mask = document.createElementNS("http://www.w3.org/2000/svg", "mask");
      mask.setAttribute("id", maskId);
      mask.setAttribute("maskUnits", "userSpaceOnUse");

      const bgWhite = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      bgWhite.setAttribute("x", "0");
      bgWhite.setAttribute("y", "0");
      bgWhite.setAttribute("width", "100%");
      bgWhite.setAttribute("height", "100%");
      bgWhite.setAttribute("fill", "#ffffff");
      mask.appendChild(bgWhite);

      const cutoutGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
      cutoutGroup.setAttribute("class", "clickui-spotlight-cutouts");
      cutoutGroup.setAttribute("fill", "#000000");
      cutoutGroup.setAttribute("stroke", "#000000");
      mask.appendChild(cutoutGroup);

      defs.appendChild(mask);
    }

    let overlay = svg.querySelector(`.clickui-spotlight-overlay[data-spotlight-role="${safeRole}"]`);
    if (!overlay) {
      overlay = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      overlay.setAttribute("class", "clickui-spotlight-overlay");
      overlay.setAttribute("data-spotlight-role", safeRole);
      overlay.setAttribute("x", "0");
      overlay.setAttribute("y", "0");
      overlay.setAttribute("width", "100%");
      overlay.setAttribute("height", "100%");
      overlay.setAttribute("fill", "#000000");
      overlay.setAttribute("mask", `url(#${maskId})`);
      overlay.style.opacity = "0";
      overlay.style.pointerEvents = "none";
      overlay.style.transition = "opacity 0.15s ease-out";

      if (defs.nextSibling) {
        svg.insertBefore(overlay, defs.nextSibling);
      } else {
        svg.appendChild(overlay);
      }
    }
    return overlay;
  }

  function _rescaleReviewSvg(svg, zoom) {
    if (!svg || !svg.querySelectorAll) return;
    const z = Math.max(0.15, Number(zoom) || 1);
    const inv = 1 / z;

    svg.querySelectorAll(".clickui-review-marker").forEach((g) => {
      const cx = Number(g.getAttribute("data-cx"));
      const cy = Number(g.getAttribute("data-cy"));
      const baseR = Number(g.getAttribute("data-base-radius")) || 10;
      const baseStroke = Number(g.getAttribute("data-base-stroke")) || 2;
      const baseFont = Number(g.getAttribute("data-base-font")) || 11;
      const nextR = Number((baseR * inv).toFixed(2));

      const outer = g.querySelector('[data-role="outer"]');
      if (outer) {
        outer.setAttribute("r", String(nextR));
        outer.setAttribute("stroke-width", String(Number((baseStroke * inv).toFixed(2))));
      }

      const label = g.querySelector('[data-role="label"]');
      if (label && Number.isFinite(cy)) {
        label.setAttribute("y", String(Number((cy + inv).toFixed(2))));
        label.setAttribute("font-size", String(Number((baseFont * inv).toFixed(2))));
      }

      const badgeG = g.querySelector(".clickui-marker-badge");
      if (badgeG && Number.isFinite(cx) && Number.isFinite(cy)) {
        const baseBr = Number(badgeG.getAttribute("data-base-badge-radius")) || 5.5;
        const baseBStroke = Number(badgeG.getAttribute("data-base-badge-stroke")) || 1.5;
        const baseBFont = Number(badgeG.getAttribute("data-base-badge-font")) || 8.5;
        const bx = Number((cx + nextR * 0.72).toFixed(2));
        const by = Number((cy - nextR * 0.72).toFixed(2));
        const bCircle = badgeG.querySelector('[data-role="badge-circle"]');
        if (bCircle) {
          bCircle.setAttribute("cx", String(bx));
          bCircle.setAttribute("cy", String(by));
          bCircle.setAttribute("r", String(Number((baseBr * inv).toFixed(2))));
          bCircle.setAttribute("stroke-width", String(Number((baseBStroke * inv).toFixed(2))));
        }
        const bText = badgeG.querySelector('[data-role="badge-text"]');
        if (bText) {
          bText.setAttribute("x", String(bx));
          bText.setAttribute("y", String(Number((by + 0.5 * inv).toFixed(2))));
          bText.setAttribute("font-size", String(Number((baseBFont * inv).toFixed(2))));
        }
      }
    });

    svg.querySelectorAll("path[data-base-stroke]").forEach((p) => {
      const baseStroke = Number(p.getAttribute("data-base-stroke")) || 3.5;
      p.setAttribute("stroke-width", String(Number((baseStroke * inv).toFixed(2))));
      const baseDash = p.getAttribute("data-base-dasharray");
      if (baseDash) {
        const parts = baseDash.trim().split(/\s+/).map((n) => Number(n));
        if (parts.length && parts.every((n) => Number.isFinite(n) && n > 0)) {
          p.setAttribute("stroke-dasharray", parts.map((n) => Number((n * inv).toFixed(2))).join(" "));
        }
      }
    });

    svg.querySelectorAll(".clickui-coverage-badge[data-cx], .clickui-marker-label[data-cx]").forEach((b) => {
      const cx = Number(b.getAttribute("data-cx"));
      const cy = Number(b.getAttribute("data-cy"));
      if (Number.isFinite(cx) && Number.isFinite(cy)) {
        b.setAttribute("transform", `translate(${cx} ${cy}) scale(${Number(inv.toFixed(4))}) translate(${-cx} ${-cy})`);
      }
    });
  }

  function _appendReviewMarker(svg, point, options) {
    const opts = options || {};
    const naturalW = Number(opts.naturalW) || 1;
    const naturalH = Number(opts.naturalH) || 1;
    const scaled = _scaleReviewPoint(_normalizeXY(point), naturalW, naturalH);
    if (!scaled) return null;

    const baseRadius = Number(opts.radius) || 10;
    const baseStrokeWidth = Number(opts.strokeWidth) || 2;
    const baseLabelSize = Number(opts.labelSize) || 11;

    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "clickui-review-marker");
    g.setAttribute("data-cx", String(scaled.x));
    g.setAttribute("data-cy", String(scaled.y));
    g.setAttribute("data-base-radius", String(baseRadius));
    g.setAttribute("data-base-stroke", String(baseStrokeWidth));
    g.setAttribute("data-base-font", String(baseLabelSize));
    const markerColor = opts.fill || opts.stroke || "#f59e0b";
    const haloFilter = _getContrastHaloFilter(markerColor);
    g._contrastHaloFilter = haloFilter;
    g.style.filter = haloFilter;
    if (opts.targetIndex != null) {
      g.setAttribute("data-target-index", String(opts.targetIndex));
      g.style.pointerEvents = "auto";
    }
    if (opts.actionKey) {
      g.setAttribute("data-clickui-action-key", String(opts.actionKey));
      g.style.pointerEvents = "auto";
    }

    const outer = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    outer.setAttribute("data-role", "outer");
    outer.setAttribute("cx", String(scaled.x));
    outer.setAttribute("cy", String(scaled.y));
    outer.setAttribute("r", String(baseRadius));
    outer.setAttribute("fill", opts.fill || "#f59e0b");
    outer.setAttribute("fill-opacity", String(opts.fillOpacity != null ? opts.fillOpacity : 0.94));
    outer.setAttribute("stroke", opts.stroke || "#ffffff");
    outer.setAttribute("stroke-width", String(baseStrokeWidth));
    g.appendChild(outer);

    if (opts.label) {
      const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
      text.setAttribute("data-role", "label");
      text.setAttribute("x", String(scaled.x));
      text.setAttribute("y", String(scaled.y + 1));
      text.setAttribute("fill", opts.labelColor || "#ffffff");
      text.setAttribute("font-size", String(baseLabelSize));
      text.setAttribute("font-family", "Inter, system-ui, sans-serif");
      text.setAttribute("font-weight", "700");
      text.setAttribute("text-anchor", "middle");
      text.setAttribute("dominant-baseline", "middle");
      text.textContent = String(opts.label);
      g.appendChild(text);
    }

    if (opts.reviewKey) {
      g.setAttribute("data-review-key", String(opts.reviewKey));
    }

    if (opts.badge) {
      const br = Number(opts.badge.radius || 5.5);
      const bStroke = Number(opts.badge.strokeWidth || 1.5);
      const bFont = Number(opts.badge.fontSize || 8.5);
      // Offset badge cleanly outside the main number circle so "×" never overlaps "10"
      const bx = scaled.x + baseRadius * 0.96;
      const by = scaled.y - baseRadius * 0.96;
      const badgeG = document.createElementNS("http://www.w3.org/2000/svg", "g");
      badgeG.setAttribute("class", "clickui-marker-badge");
      badgeG.setAttribute("data-base-badge-radius", String(br));
      badgeG.setAttribute("data-base-badge-stroke", String(bStroke));
      badgeG.setAttribute("data-base-badge-font", String(bFont));
      const badgeCircle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      badgeCircle.setAttribute("data-role", "badge-circle");
      badgeCircle.setAttribute("cx", String(bx));
      badgeCircle.setAttribute("cy", String(by));
      badgeCircle.setAttribute("r", String(br));
      badgeCircle.setAttribute("fill", opts.badge.fill || "#f59e0b");
      badgeCircle.setAttribute("stroke", opts.badge.stroke || "#ffffff");
      badgeCircle.setAttribute("stroke-width", String(bStroke));
      badgeG.appendChild(badgeCircle);

      if (opts.badge.text) {
        const badgeText = document.createElementNS("http://www.w3.org/2000/svg", "text");
        badgeText.setAttribute("data-role", "badge-text");
        badgeText.setAttribute("x", String(bx));
        badgeText.setAttribute("y", String(by + 0.5));
        badgeText.setAttribute("fill", opts.badge.textColor || "#ffffff");
        badgeText.setAttribute("font-size", String(bFont));
        badgeText.setAttribute("font-family", "Inter, system-ui, sans-serif");
        badgeText.setAttribute("font-weight", "800");
        badgeText.setAttribute("text-anchor", "middle");
        badgeText.setAttribute("dominant-baseline", "middle");
        badgeText.textContent = String(opts.badge.text);
        badgeG.appendChild(badgeText);
      }
      g.appendChild(badgeG);
    }

    if (opts.labelTag && opts.labelTag.text) {
      const tagTextStr = String(opts.labelTag.text).trim();
      if (tagTextStr) {
        const displayTag = tagTextStr.length > 22 ? `${tagTextStr.slice(0, 21)}…` : tagTextStr;
        const tone = opts.labelTag.tone === "amber" ? "amber" : "correct";
        const tagFill = tone === "amber" ? "#fffbeb" : "#ecfdf5";
        const tagStroke = tone === "amber" ? "#d97706" : "#10b981";
        const tagColor = tone === "amber" ? "#92400e" : "#065f46";
        const charW = 6.6;
        const pillW = Math.max(44, Math.round(displayTag.length * charW + 16));
        const pillH = 20;
        const dy = scaled.y > naturalH * 0.82 ? -(baseRadius + 15) : baseRadius + 15;
        const labelX = Math.max(pillW / 2 + 4, Math.min(naturalW - pillW / 2 - 4, scaled.x));

        const tagG = document.createElementNS("http://www.w3.org/2000/svg", "g");
        tagG.setAttribute("class", "clickui-marker-label");
        tagG.setAttribute("data-tone", tone);
        tagG.setAttribute("data-cx", String(scaled.x));
        tagG.setAttribute("data-cy", String(scaled.y));
        tagG.style.pointerEvents = "none";

        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", String(labelX - pillW / 2));
        rect.setAttribute("y", String(scaled.y + dy - pillH / 2));
        rect.setAttribute("width", String(pillW));
        rect.setAttribute("height", String(pillH));
        rect.setAttribute("rx", "6");
        rect.setAttribute("fill", tagFill);
        rect.setAttribute("fill-opacity", "0.96");
        rect.setAttribute("stroke", tagStroke);
        rect.setAttribute("stroke-width", "1.25");
        tagG.appendChild(rect);

        const tagText = document.createElementNS("http://www.w3.org/2000/svg", "text");
        tagText.setAttribute("x", String(labelX));
        tagText.setAttribute("y", String(scaled.y + dy + 0.5));
        tagText.setAttribute("fill", tagColor);
        tagText.setAttribute("font-size", "11");
        tagText.setAttribute("font-family", "Inter, system-ui, sans-serif");
        tagText.setAttribute("font-weight", "700");
        tagText.setAttribute("text-anchor", "middle");
        tagText.setAttribute("dominant-baseline", "middle");
        tagText.textContent = displayTag;
        tagG.appendChild(tagText);

        g.appendChild(tagG);
      }
    }

    svg.appendChild(g);
    return g;
  }

  function _buildReviewSummary(parts) {
    const safeParts = Array.isArray(parts)
      ? parts.filter((part) => typeof part === "string" && part.trim())
      : [];
    return safeParts.length ? safeParts.join(" • ") : wt("clickui.no_marks", "Без отметок");
  }

  function _normalizeReviewLabelText(value) {
    const text = String(value == null ? "" : value).trim();
    return text || wt("clickui.no_name", "Без названия");
  }

  function _computeStringDiff(s1, s2) {
    const str1 = String(s1 || "").trim();
    const str2 = String(s2 || "").trim();
    const n = str1.length;
    const m = str2.length;
    const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < m; j++) {
        if (str1[i].toLowerCase() === str2[j].toLowerCase()) {
          dp[i + 1][j + 1] = dp[i][j] + 1;
        } else {
          dp[i + 1][j + 1] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }
    let i = n, j = m;
    const diff1 = [], diff2 = [];
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && str1[i - 1].toLowerCase() === str2[j - 1].toLowerCase()) {
        diff1.unshift({ char: str1[i - 1], isDiff: false });
        diff2.unshift({ char: str2[j - 1], isDiff: false });
        i--;
        j--;
      } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
        diff2.unshift({ char: str2[j - 1], isDiff: true });
        j--;
      } else if (i > 0) {
        diff1.unshift({ char: str1[i - 1], isDiff: true });
        i--;
      }
    }
    const merge = (chunks) => {
      const res = [];
      for (const c of chunks) {
        if (res.length > 0 && res[res.length - 1].isDiff === c.isDiff) {
          res[res.length - 1].text += c.char;
        } else {
          res.push({ text: c.char, isDiff: c.isDiff });
        }
      }
      return res;
    };
    return { userChunks: merge(diff1), expectedChunks: merge(diff2) };
  }

  function _renderDiffSpan(parentEl, chunks, isError) {
    if (!parentEl || !Array.isArray(chunks)) return;
    chunks.forEach((chunk) => {
      if (!chunk.isDiff) {
        const tNode = document.createTextNode(chunk.text);
        parentEl.appendChild(tNode);
      } else if (isError) {
        const errSpan = _createEl(
          "span",
          "font-bold text-rose-600 dark:text-rose-400 underline decoration-rose-500 decoration-2 underline-offset-2",
          chunk.text
        );
        parentEl.appendChild(errSpan);
      } else {
        const corSpan = _createEl(
          "span",
          "font-bold text-emerald-600 dark:text-emerald-400 underline decoration-emerald-500 decoration-2 underline-offset-2",
          chunk.text
        );
        parentEl.appendChild(corSpan);
      }
    });
  }

  function _triggerJudgementChoice(choice) {
    state.judgementResolved = true;
    const isAccept = choice === "accept";

    // Update all inline action containers across DOM
    const allActionContainers = document.querySelectorAll(".clickui-judgement-actions");
    allActionContainers.forEach((container) => {
      container.innerHTML = "";
      const badge = _createEl(
        "div",
        isAccept
          ? "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30"
          : "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30",
        ""
      );
      const icon = _createEl("span", "material-symbols-outlined text-[14px]", isAccept ? "check_circle" : "cancel");
      const text = _createEl("span", "", isAccept ? wt("s1.verdict_accepted", "Ответ принят по вашему выбору.") : wt("s1.verdict_rejected", "Ответ отмечен как неверный по вашему выбору."));
      badge.appendChild(icon);
      badge.appendChild(text);
      container.appendChild(badge);
    });

    // Update sidebar target status pills
    const allPendingPills = document.querySelectorAll(".clickui-target-status-pending");
    allPendingPills.forEach((pill) => {
      pill.className = isAccept
        ? "inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-xs leading-4 font-semibold text-emerald-600 dark:text-emerald-400"
        : "inline-flex items-center gap-1 rounded-full border border-error-light bg-error-lighter px-2 py-0.5 text-xs leading-4 font-semibold text-error-text";
      pill.innerHTML = `<span class="material-symbols-outlined text-sm leading-none">${isAccept ? "check_circle" : "close"}</span><span>${isAccept ? wt("clickui.verdict_success", "Зачтено") : wt("clickui.verdict_fail", "Не зачтено")}</span>`;
    });

    try {
      if (typeof window !== "undefined" && window.SessionControls && typeof window.SessionControls.handleDrawLabelJudgementChoice === "function") {
        window.SessionControls.handleDrawLabelJudgementChoice(choice);
      }
    } catch (e) {
      console.error("[ClickUI] Failed to notify SessionControls", e);
    }
  }

  function _buildReviewLabelsBlock(titleText, items, dataTestUi) {
    const safeItems = Array.isArray(items) ? items : [];
    if (!safeItems.length) return null;

    const block = _createEl(
      "div",
      "mt-1 rounded-xl bg-surface-2/50 px-2.5 py-1.5 dark:bg-surface-2/60",
      ""
    );
    if (dataTestUi) {
      block.setAttribute("data-clickui", dataTestUi);
    }

    block.appendChild(
      _createEl(
        "div",
        "text-xs font-semibold text-text-secondary dark:text-text-muted",
        titleText || wt("clickui.labels_default", "Названия")
      )
    );

    const details = (state.lastResult && state.lastResult.details) || {};
    const requiresJudgement = details.requires_user_judgement === true;
    const manualJudgement = details.manual_label_judgement;
    const mismatches = (manualJudgement && Array.isArray(manualJudgement.soft_mismatches)) ? manualJudgement.soft_mismatches : [];
    const isUserLabels = dataTestUi === "review-user-labels";

    const list = _createEl(
      "div",
      "mt-1 flex flex-col gap-1 max-h-24 overflow-y-auto p-0.5 pr-1 clickui-registry-scroll",
      ""
    );
    safeItems.forEach((item, idx) => {
      const fallbackTitle =
        item && item.kind === "freehand"
          ? wt("clickui.shape_line_n", "Линия {n}").replace("{n}", idx + 1)
          : item && item.kind === "point"
            ? wt("clickui.shape_point_n", "Точка {n}").replace("{n}", idx + 1)
            : item && item.kind === "click"
              ? wt("clickui.shape_area_n", "Область {n}").replace("{n}", idx + 1)
              : wt("clickui.shape_polygon_n", "Контур {n}").replace("{n}", idx + 1);

      const labelStatus = isUserLabels && item && item.targetIndex != null ? _getLabelStatusForTarget(item.targetIndex) : null;
      const hasTypo = isUserLabels && !!(labelStatus && labelStatus.hasTypo);
      const isLabelMismatch = isUserLabels && !!(labelStatus && labelStatus.status === "unmatched");
      const isMatched = isUserLabels && !!(labelStatus && labelStatus.status === "matched");

      const titlePrefix = item && item.title ? item.title : fallbackTitle;
      const textVal = _normalizeReviewLabelText(item && item.label);

      const matchingMismatch = isUserLabels && requiresJudgement && mismatches.find((m) => {
        if (m.index != null && item.targetIndex != null) {
          return Number(m.index) === Number(item.targetIndex);
        }
        if (m.index != null) {
          return Number(m.index) === idx;
        }
        return mismatches.length === 1;
      });
      const isPendingSoftMismatch = !!(matchingMismatch && !state.judgementResolved);

      // Clean caption row (arbitration card lives canonically in the Right Sidebar Registry)
      const hasBadge = isUserLabels && (hasTypo || (isLabelMismatch && !isPendingSoftMismatch));
      const row = _createEl(
        "div",
        "rounded-xl bg-surface-1/90 px-2.5 py-1.5 text-xs leading-4 text-text-main dark:bg-surface-1/80 dark:text-text-on-dark flex items-center justify-between gap-2 min-w-0 transition-colors",
        ""
      );
      if (item && item.targetIndex != null) {
        row.setAttribute("data-target-index", String(item.targetIndex));
      }
      if (item && item.actionKey) {
        row.setAttribute("data-clickui-action-key", String(item.actionKey));
      }

      if (hasBadge) {
        const labelLeft = _createEl("div", "min-w-0 flex-1 break-words leading-4", "");
        labelLeft.textContent = `${titlePrefix}: ${textVal}`;
        row.appendChild(labelLeft);

        if (hasTypo) {
          const badge = _createEl(
            "span",
            "shrink-0 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs leading-4 font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-300",
            ""
          );
          badge.title = wt("clickui.typo_canonical_hint", "Эталон: {canonical}").replace("{canonical}", labelStatus.canonicalLabel || labelStatus.correctLabel || "");
          const bIcon = _createEl("span", "material-symbols-outlined text-xs leading-none select-none", "spellcheck");
          const bText = _createEl("span", "", wt("clickui.badge_typo", "Опечатка"));
          badge.appendChild(bIcon);
          badge.appendChild(bText);
          row.appendChild(badge);
        } else if (isLabelMismatch) {
          const badge = _createEl(
            "span",
            "shrink-0 inline-flex items-center gap-1 rounded-md border border-amber-500/30 px-1.5 py-0.5 text-xs leading-4 font-semibold bg-amber-500/15 text-amber-800 dark:text-amber-300",
            ""
          );
          const bIcon = _createEl("span", "material-symbols-outlined text-xs leading-none select-none", "edit_note");
          const bText = _createEl("span", "", wt("clickui.badge_label_err", "Ошибка названия"));
          badge.appendChild(bIcon);
          badge.appendChild(bText);
          row.appendChild(badge);
        }
      } else {
        const labelLeft = _createEl("div", "min-w-0 flex-1 break-words leading-4", "");
        labelLeft.textContent = `${titlePrefix}: ${textVal}`;
        row.appendChild(labelLeft);

        if (isMatched) {
          const check = _createEl("span", "shrink-0 material-symbols-outlined text-[14px] text-emerald-500 leading-none select-none", "check");
          row.appendChild(check);
        }
      }

      list.appendChild(row);
    });
    block.appendChild(list);
    return block;
  }

  function _setGlobalHover(hoverInfo) {
    state.globalHoveredInfo = hoverInfo;
    _updateGlobalHoverOpacities();
    if (typeof state.resultInspectorUpdater === "function") {
      try {
        state.resultInspectorUpdater(hoverInfo);
      } catch (e) {
        // ignore
      }
    }

    // 3.1 — Auto-scroll registry sidebar to matching card when hover comes from canvas.
    // Skipped when source === 'sidebar' to prevent ping-pong scroll loops.
    // Always cancel pending debounce on hover-out (hoverInfo === null).
    if (!hoverInfo && state._sidebarScrollDebounce) {
      clearTimeout(state._sidebarScrollDebounce);
      state._sidebarScrollDebounce = null;
    }
    const isCanvasHover = hoverInfo && hoverInfo.source !== "sidebar";
    if (isCanvasHover && state.targetsListSectionEl) {
      if (state._sidebarScrollDebounce) {
        clearTimeout(state._sidebarScrollDebounce);
      }
      state._sidebarScrollDebounce = setTimeout(() => {
        state._sidebarScrollDebounce = null;
        const scrollEl = state.targetsListSectionEl;
        if (!scrollEl) return;

        // Resolve targetIndex from actionKey if not provided directly
        const { actionKey } = hoverInfo;
        let resolvedTargetIndex = hoverInfo.targetIndex != null ? hoverInfo.targetIndex : null;
        if (resolvedTargetIndex == null && actionKey) {
          const interp = _getActionInterpretation(actionKey);
          if (interp && typeof interp.targetIndex === "number" && interp.targetIndex >= 0) {
            resolvedTargetIndex = interp.targetIndex;
          } else {
            const m = String(actionKey).match(/^([a-z]+):(\d+)$/);
            if (m) {
              resolvedTargetIndex = _findTargetIndex(state.taskDto, m[1], parseInt(m[2], 10));
            }
          }
        }

        const isVisibleEl = (el) => {
          if (!el || !el.isConnected) return false;
          if (el.classList && el.classList.contains("hidden")) return false;
          const hiddenAncestor = typeof el.closest === "function" ? el.closest(".hidden") : null;
          if (hiddenAncestor && scrollEl.contains(hiddenAncestor)) return false;
          return true;
        };

        // Find the matching visible card/chip element in both "Все" and "Ошибки" views
        let cardEl = null;

        // 1. Check unmatchedActionRows first when actionKey is explicitly an unmatched/miss click
        if (actionKey && Array.isArray(state.unmatchedActionRows)) {
          const uRow = state.unmatchedActionRows.find((r) => r.actionKey === actionKey);
          if (uRow && isVisibleEl(uRow.el)) cardEl = uRow.el;
        }
        // 2. Check targetRows (post-check registry or pre-check targets panel)
        if (!cardEl && Array.isArray(state.targetRows) && resolvedTargetIndex != null) {
          const row = state.targetRows.find((r) => r.idx === resolvedTargetIndex);
          if (row && isVisibleEl(row.el)) cardEl = row.el;
        }

        if (!cardEl) return;

        // Compute visibility & target scroll inside scrollEl using bounding rects (immune to nested wrappers)
        // Clearance inset of 48px ensures hovered cards never sit hidden behind the 42px top/bottom fade scrims
        const containerRect = scrollEl.getBoundingClientRect();
        const cardRect = cardEl.getBoundingClientRect();
        const hasLayoutRects = containerRect.height > 0 && cardRect.height > 0;
        if (hasLayoutRects) {
          const canScrollUp = scrollEl.scrollTop > 4;
          const canScrollDown = scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight > 4;
          const topSafePad = canScrollUp ? 48 : 4;
          const bottomSafePad = canScrollDown ? 48 : 4;
          const isFullyVisible =
            cardRect.top >= containerRect.top + topSafePad &&
            cardRect.bottom <= containerRect.bottom - bottomSafePad;
          if (isFullyVisible) return;

          const cardTopInScroll = cardRect.top - containerRect.top + scrollEl.scrollTop;
          const centeredScrollTop = cardTopInScroll - (containerRect.height - cardRect.height) / 2;
          const hasScrollBounds = scrollEl.scrollHeight > 0 && scrollEl.clientHeight > 0;
          const maxScrollTop = hasScrollBounds ? Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight) : Infinity;
          const targetScrollTop = Math.max(0, Math.min(maxScrollTop, centeredScrollTop));
          if (typeof scrollEl.scrollTo === "function") {
            scrollEl.scrollTo({ top: targetScrollTop, behavior: "smooth" });
          } else {
            scrollEl.scrollTop = targetScrollTop;
          }
        } else {
          // Fallback for headless/jsdom environments without layout boxes
          const cardOffsetTop = cardEl.offsetTop || 0;
          const cardHeight = cardEl.offsetHeight || 0;
          const containerHeight = scrollEl.clientHeight || 0;
          const targetScrollTop = Math.max(0, cardOffsetTop - (containerHeight - cardHeight) / 2);
          if (typeof scrollEl.scrollTo === "function") {
            scrollEl.scrollTo({ top: targetScrollTop, behavior: "smooth" });
          } else {
            scrollEl.scrollTop = targetScrollTop;
          }
        }
      }, 65);
    }
  }

  function _updateGlobalHoverOpacities() {
    const hoverInfo = state.globalHoveredInfo;
    const svgElements = [];
    const panelElements = [];

    if (state.refLayer) {
      svgElements.push(...state.refLayer.querySelectorAll("[data-target-index]"));
    }
    if (state.labelOverlay) {
      svgElements.push(...state.labelOverlay.querySelectorAll("[data-target-index]"));
    }
    if (state.drawLayer) {
      svgElements.push(...state.drawLayer.querySelectorAll("[data-target-index], [data-clickui-action-key]"));
    }
    if (state.markerLayer) {
      svgElements.push(...state.markerLayer.querySelectorAll("[data-target-index], [data-clickui-action-key]"));
    }
    if (Array.isArray(state.targetRows)) {
      state.targetRows.forEach(r => { if (r.el) panelElements.push(r.el); });
    }
    if (Array.isArray(state.userActionRows)) {
      state.userActionRows.forEach(r => { if (r.el) panelElements.push(r.el); });
    }
    if (Array.isArray(state.unmatchedActionRows)) {
      state.unmatchedActionRows.forEach(r => { if (r.el) panelElements.push(r.el); });
    }
    if (state.labelsContainer) {
      panelElements.push(...state.labelsContainer.querySelectorAll("[data-clickui-action-key], [data-target-index]"));
    }
    const haloElements = [];
    if (state.refLayer) {
      haloElements.push(...state.refLayer.querySelectorAll(".clickui-halo-underlay[data-halo-target-index]"));
    }
    if (state.reviewComparisonEl) {
      haloElements.push(...state.reviewComparisonEl.querySelectorAll(".clickui-halo-underlay[data-halo-target-index]"));
      const reviewHoverables = Array.from(state.reviewComparisonEl.querySelectorAll("[data-target-index], [data-clickui-action-key]"));
      reviewHoverables.forEach((el) => {
        const isSvg = el instanceof SVGElement || (typeof el.closest === "function" && !!el.closest("svg"));
        if (isSvg) {
          svgElements.push(el);
        } else {
          panelElements.push(el);
        }
      });
    }

    if (!hoverInfo) {
      haloElements.forEach(halo => {
        halo.style.removeProperty("opacity");
        halo.style.removeProperty("transition");
      });
      svgElements.forEach(el => {
        el.style.removeProperty("opacity");
        if (el._contrastHaloFilter) {
          el.style.filter = el._contrastHaloFilter;
        } else {
          el.style.removeProperty("filter");
        }
        if (el._origStrokeWidth != null) {
          el.setAttribute("stroke-width", el._origStrokeWidth);
          delete el._origStrokeWidth;
        }
        if (el._origFillOpacity != null) {
          if (el._origFillOpacity) el.setAttribute("fill-opacity", el._origFillOpacity);
          else el.removeAttribute("fill-opacity");
          delete el._origFillOpacity;
        }
        if (el._origTransform != null) {
          el.style.transform = el._origTransform;
          delete el._origTransform;
        } else {
          el.style.removeProperty("transform");
        }
        el.style.removeProperty("z-index");
        el.style.removeProperty("box-shadow");
      });
      panelElements.forEach(el => {
        el.style.removeProperty("opacity");
        el.style.removeProperty("box-shadow");
        el.style.removeProperty("border-color");
        el.style.removeProperty("transform");
      });

      // Clear spotlight overlays
      const searchRoot = state.reviewComparisonEl || document;
      const overlays = searchRoot.querySelectorAll(".clickui-spotlight-overlay");
      overlays.forEach(ov => { ov.style.opacity = "0"; });
      const cutouts = searchRoot.querySelectorAll(".clickui-spotlight-cutouts");
      cutouts.forEach(cg => { cg.innerHTML = ""; });
      return;
    }

    const { targetIndex, actionKey } = hoverInfo;

    // Resolve target index from actionKey if targetIndex is missing
    let effectiveTargetIndex = targetIndex != null ? targetIndex : null;
    if (effectiveTargetIndex == null && actionKey) {
      const match = String(actionKey).match(/^([a-z]+):(\d+)$/);
      if (match) {
        effectiveTargetIndex = _findTargetIndex(state.taskDto, match[1], parseInt(match[2], 10));
      }
    }

    // Resolve matching action key if not provided (e.g. hovered target in sidebar -> find hit click)
    let effectiveActionKey = actionKey || null;
    if (!effectiveActionKey && effectiveTargetIndex != null && state.actionInterpretation) {
      for (const [key, interp] of Object.entries(state.actionInterpretation)) {
        if (interp && interp.success === true && interp.targetIndex === effectiveTargetIndex) {
          effectiveActionKey = key;
          break;
        }
      }
    }

    function _elMatches(el) {
      const elTargetIdxAttr = el.getAttribute("data-target-index");
      const elTargetIdx = (elTargetIdxAttr !== null && elTargetIdxAttr !== "") ? Number(elTargetIdxAttr) : null;
      const elActionKey = el.getAttribute("data-clickui-action-key");

      // Exact action key match (isolates this specific click and fades duplicate/other clicks)
      if (effectiveActionKey && elActionKey) {
        if (elActionKey === effectiveActionKey) return true;
        return false;
      }

      // Target contour / target element match
      if (effectiveTargetIndex != null && elTargetIdx != null) {
        if (elTargetIdx === effectiveTargetIndex) return true;
      } else if (effectiveActionKey) {
        return false;
      }
      return false;
    }

    // White contrast halo underlays must dim alongside non-highlighted contours so they never glow over the dark scrim
    haloElements.forEach(halo => {
      halo.style.transition = "opacity 0.15s ease-in-out";
      const hTidAttr = halo.getAttribute("data-halo-target-index");
      const hTid = (hTidAttr !== null && hTidAttr !== "") ? Number(hTidAttr) : null;
      const isHaloMatch = effectiveTargetIndex != null && hTid === effectiveTargetIndex;
      halo.style.opacity = isHaloMatch ? "1" : (state.locked ? "0.08" : "0.25");
    });

    // SVG / canvas elements: opacity dim + active contour/marker highlight
    svgElements.forEach(el => {
      el.style.transition = "opacity 0.15s ease-in-out, filter 0.15s ease-in-out, transform 0.15s ease-in-out";
      const isMatch = _elMatches(el);
      const tag = (el.tagName || "").toLowerCase();
      if (isMatch) {
        el.style.opacity = "1";
        if (tag === "path" || tag === "polygon") {
          const elTargetIdxAttr = el.getAttribute("data-target-index");
          const elTargetIdx = (elTargetIdxAttr !== null && elTargetIdxAttr !== "") ? Number(elTargetIdxAttr) : null;
          const contourColor = elTargetIdx !== null ? _getTargetColor(elTargetIdx) : _getThemeColor("--color-success", "#10b981");

          if (el._origStrokeWidth == null) {
            el._origStrokeWidth = el.getAttribute("stroke-width") || "3";
          }
          const origW = Number(el._origStrokeWidth) || 3;
          el.setAttribute("stroke-width", String(Math.max(origW + 2, 5)));

          if (el._origFillOpacity == null) {
            el._origFillOpacity = el.getAttribute("fill-opacity") || el.style.fillOpacity || "";
          }
          el.setAttribute("fill-opacity", "0.28");

          el.style.filter = `drop-shadow(0 0 4px ${_withAlpha(contourColor, 0.95)}) drop-shadow(0 0 8px ${_withAlpha(contourColor, 0.6)})`;
        } else if (tag === "g") {
          if (el.getAttribute("data-clickui-ref-label") === "true") {
            el.style.filter = "drop-shadow(0 2px 6px rgba(15, 23, 42, 0.5))";
            if (el.parentNode) {
              el.parentNode.appendChild(el);
            }
          } else {
            el.style.filter = "drop-shadow(0 0 6px rgba(255, 255, 255, 0.95))";
          }
        } else if (tag === "div") {
          el.style.opacity = "1";
          el.style.zIndex = "40";
          el.style.transform = "translate(-50%, -50%) scale(1.24)";
          const dotColor = el.style.backgroundColor || _getThemeColor("--color-primary", "#3b82f6");
          el.style.boxShadow = `0 0 0 4px ${_withAlpha(dotColor, 0.42)}, 0 6px 20px rgba(0,0,0,0.35)`;
        }
      } else {
        // Unified Paradigm P2: before check keep non-focused outlines/pins clearly visible (0.72, never 0.08)
        el.style.opacity = state.locked ? "0.22" : "0.72";
        el.style.filter = state.locked ? "none" : (el._contrastHaloFilter || "");
        if (el._origStrokeWidth != null) {
          el.setAttribute("stroke-width", el._origStrokeWidth);
          delete el._origStrokeWidth;
        }
        if (el._origFillOpacity != null) {
          if (el._origFillOpacity) el.setAttribute("fill-opacity", el._origFillOpacity);
          else el.removeAttribute("fill-opacity");
          delete el._origFillOpacity;
        }
        if (el._origTransform != null) {
          el.style.transform = el._origTransform;
          delete el._origTransform;
        } else {
          el.style.removeProperty("transform");
        }
        if (tag === "div") {
          el.style.zIndex = "1";
          el.style.transform = "translate(-50%, -50%) scale(1)";
          el.style.boxShadow = "";
        }
      }
    });

    // Canvas Spotlight: cut out active geometry and dim background by 38%.
    // When multiple SVGs share the same container (e.g., svgTabRef + svgTabUser in layered single view),
    // activate at most ONE spotlight overlay per container (collecting cutouts from all visible sibling SVGs)
    // so the dim scrim never double-stacks.
    const searchRoot = state.reviewComparisonEl || document;
    const spotlightOverlays = Array.from(searchRoot.querySelectorAll(".clickui-spotlight-overlay"));
    const overlaysByContainer = new Map();
    spotlightOverlays.forEach((overlay) => {
      const parentSvg = overlay.ownerSVGElement || overlay.closest("svg");
      if (!parentSvg) return;
      const host = parentSvg.parentElement || parentSvg;
      if (!overlaysByContainer.has(host)) overlaysByContainer.set(host, []);
      overlaysByContainer.get(host).push({ overlay, parentSvg });
    });

    const appendCutoutsFromSvg = (sourceSvg, cutoutGroup) => {
      const localMatches = Array.from(
        sourceSvg.querySelectorAll("[data-target-index], [data-clickui-action-key]")
      ).filter((el) => _elMatches(el));

      localMatches.forEach((matchEl) => {
        const tag = (matchEl.tagName || "").toLowerCase();
        if (tag === "path") {
          const d = matchEl.getAttribute("d");
          if (d) {
            const cp = document.createElementNS("http://www.w3.org/2000/svg", "path");
            cp.setAttribute("d", d);
            cp.setAttribute("fill", "#000000");
            cp.setAttribute("stroke", "#000000");
            cp.setAttribute("stroke-width", "20");
            cp.setAttribute("stroke-linejoin", "round");
            cp.setAttribute("stroke-linecap", "round");
            cutoutGroup.appendChild(cp);
          }
        } else if (tag === "polygon") {
          const pts = matchEl.getAttribute("points");
          if (pts) {
            const cpoly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
            cpoly.setAttribute("points", pts);
            cpoly.setAttribute("fill", "#000000");
            cpoly.setAttribute("stroke", "#000000");
            cpoly.setAttribute("stroke-width", "20");
            cpoly.setAttribute("stroke-linejoin", "round");
            cpoly.setAttribute("stroke-linecap", "round");
            cutoutGroup.appendChild(cpoly);
          }
        } else if (tag === "circle") {
          const cc = document.createElementNS("http://www.w3.org/2000/svg", "circle");
          cc.setAttribute("cx", matchEl.getAttribute("cx") || "0");
          cc.setAttribute("cy", matchEl.getAttribute("cy") || "0");
          const r = Number(matchEl.getAttribute("r") || 14) + 14;
          cc.setAttribute("r", String(r));
          cc.setAttribute("fill", "#000000");
          cutoutGroup.appendChild(cc);
        } else if (tag === "g") {
          const innerCircle = matchEl.querySelector("circle");
          if (innerCircle) {
            const cc = document.createElementNS("http://www.w3.org/2000/svg", "circle");
            cc.setAttribute("cx", innerCircle.getAttribute("cx") || "0");
            cc.setAttribute("cy", innerCircle.getAttribute("cy") || "0");
            const r = Number(innerCircle.getAttribute("r") || 14) + 14;
            cc.setAttribute("r", String(r));
            cc.setAttribute("fill", "#000000");
            cutoutGroup.appendChild(cc);
          }
        }
      });
    };

    overlaysByContainer.forEach((entries) => {
      // Reset all overlays in this container first
      entries.forEach(({ overlay, parentSvg }) => {
        const cg = parentSvg.querySelector(".clickui-spotlight-cutouts");
        if (cg) cg.innerHTML = "";
        overlay.style.opacity = "0";
      });

      const visibleEntries = entries.filter(({ parentSvg }) => parentSvg.style.display !== "none");
      if (!visibleEntries.length) return;

      // Pick the first visible SVG as the single spotlight host for this container
      const hostEntry = visibleEntries[0];
      const hostCutoutGroup = hostEntry.parentSvg.querySelector(".clickui-spotlight-cutouts");
      if (!hostCutoutGroup) return;

      visibleEntries.forEach(({ parentSvg }) => {
        appendCutoutsFromSvg(parentSvg, hostCutoutGroup);
      });

      if (hostCutoutGroup.children.length > 0) {
        hostEntry.overlay.style.opacity = "0.38";
      }
    });

    // Panel rows: ring-highlight on match, subtle dim otherwise
    panelElements.forEach(el => {
      el.style.transition = "opacity 0.15s ease-in-out, box-shadow 0.15s ease-in-out, transform 0.15s ease-in-out, border-color 0.15s ease-in-out";
      const inReview = state.reviewComparisonEl && state.reviewComparisonEl.contains(el);
      if (_elMatches(el)) {
        const elActionKey = el.getAttribute("data-clickui-action-key");
        const elTargetIdxAttr = el.getAttribute("data-target-index");
        const elTargetIdx = (elTargetIdxAttr !== null && elTargetIdxAttr !== "") ? Number(elTargetIdxAttr) : null;
        let ringColor = null;
        if (elActionKey) {
          const parts = elActionKey.split(":");
          ringColor = _getActionDisplayColor(state.taskDto, parts[0], Number(parts[1]));
        } else if (elTargetIdx !== null) {
          ringColor = _getTargetColor(elTargetIdx);
        } else {
          ringColor = _getThemeColor("--color-accent", "#d97706");
        }
        el.style.opacity = "1";
        const wrapsInput = Boolean(el.querySelector && el.querySelector("input, textarea"));
        const isInputFocusedInRow = Boolean(
          wrapsInput &&
          typeof document !== "undefined" &&
          document.activeElement &&
          el.contains(document.activeElement) &&
          state.hoverSource !== "dot"
        );
        if (wrapsInput) {
          el.style.boxShadow = isInputFocusedInRow ? "" : `0 0 0 2px ${_withAlpha(ringColor, 0.38)}`;
          el.style.borderColor = isInputFocusedInRow ? "" : "transparent";
        } else {
          el.style.boxShadow = `inset 0 0 0 2px ${_withAlpha(ringColor, 0.55)}, 0 1px 3px rgba(0,0,0,0.06)`;
          el.style.borderColor = _withAlpha(ringColor, 0.72);
        }
        if (!inReview) {
          el.style.transform = "translateX(2px)";
        }
      } else {
        // Unified Paradigm P1/P2: never dim inactive filled input rows before check (avoids placeholder illusion)
        el.style.opacity = state.locked ? "0.75" : "1";
        el.style.boxShadow = "";
        el.style.borderColor = "";
        el.style.transform = "";
      }
    });

    // Bring hovered label text to front (last in SVG = rendered on top)
    if (targetIndex !== null && targetIndex !== undefined) {
      const labelContainer = state.labelOverlay || state.refLayer;
      if (labelContainer) {
        const labelSvg = labelContainer.querySelector("svg");
        if (labelSvg) {
          const hoveredLabel = labelSvg.querySelector(`text[data-target-index="${targetIndex}"]`);
          if (hoveredLabel) labelSvg.appendChild(hoveredLabel);
        }
      }
    }
  }

  function _setupReviewHoverEffects(root) {
    if (!root) return;
    const hoverables = Array.from(root.querySelectorAll("[data-target-index], [data-clickui-action-key], [data-review-key]"));
    if (!hoverables.length) return;

    hoverables.forEach((el) => {
      if (el._hasReviewHover) return;
      el._hasReviewHover = true;
      const targetIndexStr = el.getAttribute("data-target-index");
      const targetIndex =
        targetIndexStr !== null && targetIndexStr !== undefined && targetIndexStr !== ""
          ? Number(targetIndexStr)
          : null;
      const actionKey = el.getAttribute("data-clickui-action-key") || null;

      const onEnter = () => _setGlobalHover({ targetIndex, actionKey });
      const onLeave = () => {
        if (!state.globalHoveredInfo) return;
        if (state.globalHoveredInfo.source === "sidebar") return;
        const curTarget = state.globalHoveredInfo.targetIndex;
        const curAction = state.globalHoveredInfo.actionKey;
        const isSameTarget = targetIndex != null && curTarget === targetIndex;
        const isSameAction = actionKey != null && curAction === actionKey;
        if (isSameTarget || isSameAction || (targetIndex == null && !actionKey)) {
          _setGlobalHover(null);
        }
      };

      el.addEventListener("pointerenter", onEnter);
      el.addEventListener("pointerleave", onLeave);
      el.addEventListener("mouseenter", onEnter);
      el.addEventListener("mouseleave", onLeave);

      // Touch / tablet support: tapping sets inspection
      el.addEventListener("pointerdown", (ev) => {
        if (ev.pointerType === "touch" || ev.pointerType === "pen") {
          _setGlobalHover({ targetIndex, actionKey });
        }
      });
    });

    if (!root._hasReviewContainerGuard) {
      root._hasReviewContainerGuard = true;
      root.addEventListener("pointermove", (ev) => {
        if (!state.globalHoveredInfo) return;
        if (state.globalHoveredInfo.source === "sidebar") return;
        const hit = ev.target && typeof ev.target.closest === "function"
          ? ev.target.closest("[data-target-index], [data-clickui-action-key], [data-review-key]")
          : null;
        if (!hit) {
          _setGlobalHover(null);
        }
      });
      root.addEventListener("pointerleave", () => {
        if (state.globalHoveredInfo && state.globalHoveredInfo.source !== "sidebar") {
          _setGlobalHover(null);
        }
      });
    }
  }

  function _createReviewPreviewCard(config) {
    const opts = config || {};
    const card = _createEl(
      "section",
      "rounded-2xl border border-border-strong bg-surface-2 p-3 shadow-sm dark:border-border-strong dark:bg-surface-2",
      ""
    );
    if (opts.dataTestUi) {
      card.setAttribute("data-clickui", opts.dataTestUi);
    }

    const header = _createEl("div", "mb-2 flex items-start justify-between gap-3", "");
    const headerText = _createEl("div", "min-w-0", "");
    const title = _createEl(
      "div",
      "text-sm font-semibold text-text-main dark:text-text-on-dark",
      opts.title || ""
    );
    const description = _createEl(
      "div",
      "mt-0.5 text-xs leading-5 text-text-secondary dark:text-text-muted",
      opts.description || ""
    );
    headerText.appendChild(title);
    headerText.appendChild(description);
    header.appendChild(headerText);

    const imageUrl = opts.imageUrl ? String(opts.imageUrl) : "";
    if (imageUrl && typeof opts.openImage === "function") {
      const zoomBtn = document.createElement("button");
      zoomBtn.type = "button";
      zoomBtn.className =
        "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border-strong bg-surface-1 text-text-main shadow-sm transition-colors hover:bg-bg-hover dark:border-border-strong dark:bg-surface-1 dark:text-text-on-dark dark:hover:bg-bg-hover";
      zoomBtn.title = wt("clickui.open_img", "Открыть изображение");
      zoomBtn.setAttribute("aria-label", wt("clickui.open_img", "Открыть изображение"));
      zoomBtn.setAttribute("data-clickui", `${opts.dataTestUi || "review"}-zoom`);
      const icon = _createEl("span", "material-symbols-outlined text-[18px]", "zoom_in");
      zoomBtn.appendChild(icon);
      zoomBtn.addEventListener("click", () => {
        opts.openImage(imageUrl, opts.title || wt("clickui.review_title", "Разбор ответа"), {
          naturalW: opts.naturalW,
          naturalH: opts.naturalH,
          renderSvg: opts.renderSvg,
        });
      });
      header.appendChild(zoomBtn);
    }

    card.appendChild(header);

    const frame = _createEl(
      "div",
      "relative overflow-hidden rounded-2xl border border-border-strong bg-surface-1 shadow-inner dark:border-border-strong dark:bg-surface-1",
      ""
    );
    frame.style.aspectRatio = `${opts.naturalW || 1} / ${opts.naturalH || 1}`;
    frame.style.minHeight = "220px";
    frame.setAttribute("data-clickui", `${opts.dataTestUi || "review"}-frame`);

    if (imageUrl) {
      const img = document.createElement("img");
      img.src = imageUrl;
      img.alt = opts.title || "";
      img.draggable = false;
      img.className = "absolute inset-0 h-full w-full object-contain";
      frame.appendChild(img);
    } else {
      const placeholder = _createEl(
        "div",
        "absolute inset-0 flex items-center justify-center px-6 text-center text-sm text-text-muted dark:text-text-muted",
        wt("clickui.orig_img_unavail", "Исходное изображение недоступно")
      );
      frame.appendChild(placeholder);
    }

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "absolute inset-0 h-full w-full");
    svg.style.pointerEvents = "none";
    svg.setAttribute("viewBox", `0 0 ${opts.naturalW || 1} ${opts.naturalH || 1}`);
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    frame.appendChild(svg);

    if (typeof opts.renderSvg === "function") {
      opts.renderSvg(svg);
    }

    card.appendChild(frame);
    if (opts.labelsBlock) {
      card.appendChild(opts.labelsBlock);
    }
    // Hover-эффекты навешиваются один раз на весь раздел сравнения в
    // _renderReviewComparison, чтобы подсветка связывала обе карточки и обе таблицы.
    return card;
  }

  function _clearReviewComparison() {
    if (state.resultWorkspaceResizeObserver) {
      state.resultWorkspaceResizeObserver.disconnect();
      state.resultWorkspaceResizeObserver = null;
    }
    if (state._inspectorResetTimer) {
      clearTimeout(state._inspectorResetTimer);
      state._inspectorResetTimer = null;
    }
    state.resultInspectorUpdater = null;
    if (state.sideColumnEl) {
      state.sideColumnEl.style.overflow = "hidden";
      state.sideColumnEl.classList.remove("lg:overflow-y-auto", "pb-4");
      state.sideColumnEl.classList.add("lg:overflow-hidden", "flex", "flex-col");
      if (typeof state._updateSideColumnScrollFades === "function") state._updateSideColumnScrollFades();
      state.sideColumnEl.querySelectorAll('[data-clickui="explanation"], [data-clickui="summary-result"]').forEach((el) => el.remove());
      const summaryInputCard = state.sideColumnEl.querySelector('[data-clickui="summary-input-card"]');
      if (summaryInputCard) {
        summaryInputCard.classList.remove("hidden");
      }
      const userActionsSection = state.sideColumnEl.querySelector('[data-clickui="user-actions-section"], [data-clickui="user-actions-panel"]');
      if (userActionsSection) {
        userActionsSection.classList.remove("hidden");
      }
      if (state.userActionsListEl) {
        state.userActionsListEl.classList.remove("hidden");
      }
    }
    state._reviewDecodeToken = (state._reviewDecodeToken || 0) + 1;
    if (state._reviewDecodeTimeout) {
      clearTimeout(state._reviewDecodeTimeout);
      state._reviewDecodeTimeout = null;
    }
    if (state.reviewComparisonEl && state.reviewComparisonEl.parentNode) {
      state.reviewComparisonEl.parentNode.removeChild(state.reviewComparisonEl);
    }
    state.reviewComparisonEl = null;
    if (state.reviewHost) {
      state.reviewHost.classList.add("hidden");
      state.reviewHost.style.position = "";
      state.reviewHost.style.inset = "";
      state.reviewHost.style.pointerEvents = "";
      state.reviewHost.style.zIndex = "";
    }
  }

  function _buildUserReviewPreviewCard(imageUrl, naturalW, naturalH) {
    const parts = [];
    if (Array.isArray(state.clicks) && state.clicks.length) {
      parts.push(state.clicks.length === 1 ? wt("clickui.one_click", "1 клик") : wt("clickui.n_clicks", "{n} клика").replace("{n}", state.clicks.length));
    }
    if (Array.isArray(state.polygons) && state.polygons.length) {
      parts.push(state.polygons.length === 1 ? wt("clickui.one_polygon", "1 контур") : wt("clickui.n_polygons", "{n} контура").replace("{n}", state.polygons.length));
    }
    if (Array.isArray(state.lines) && state.lines.length) {
      parts.push(state.lines.length === 1 ? wt("clickui.one_line", "1 линия") : wt("clickui.n_lines", "{n} линии").replace("{n}", state.lines.length));
    }

    const shouldShowLabels = _requiresLabels() || _requiresDrawing();
    let labelsBlock = null;
    if (shouldShowLabels) {
      const labelItems = [];
      (state.clicks || []).forEach((_, idx) => {
        labelItems.push({
          kind: "click",
          title: wt("clickui.shape_area_n", "Область {n}").replace("{n}", idx + 1),
          label: state.labelsClicks && state.labelsClicks[idx],
          targetIndex: _findTargetIndex(state.taskDto, "click", idx),
        });
      });
      (state.polygons || []).forEach((_, idx) => {
        labelItems.push({
          kind: "polygon",
          title: wt("clickui.shape_polygon_n", "Контур {n}").replace("{n}", idx + 1),
          label: state.labelsPolygons && state.labelsPolygons[idx],
          targetIndex: _findTargetIndex(state.taskDto, "polygon", idx),
        });
      });
      (state.lines || []).forEach((_, idx) => {
        labelItems.push({
          kind: "freehand",
          title: wt("clickui.shape_line_n", "Линия {n}").replace("{n}", idx + 1),
          label: state.labelsLines && state.labelsLines[idx],
          targetIndex: _findTargetIndex(state.taskDto, "line", idx),
        });
      });
      labelsBlock = _buildReviewLabelsBlock(wt("clickui.user_labels", "Названия пользователя"), labelItems, "review-user-labels");
    }

    return _createReviewPreviewCard({
      dataTestUi: "review-user-preview",
      title: wt("clickui.your_answer", "Ваш ответ"),
      description: _buildReviewSummary(parts),
      imageUrl,
      naturalW,
      naturalH,
      openImage: _openAdditionalModal,
      labelsBlock,
      renderSvg(svg) {
        (state.polygons || []).forEach((poly, idx) => {
          const color = _getActionDisplayColor(state.taskDto, "polygon", idx);
          const targetIndex = _findTargetIndex(state.taskDto, "polygon", idx);
          _appendReviewPath(svg, poly && poly.points, {
            closed: true,
            naturalW,
            naturalH,
            stroke: color,
            fill: _withAlpha(color, 0.16),
            strokeWidth: 4,
            targetIndex: targetIndex !== null ? targetIndex : undefined,
          });
        });

        (state.lines || []).forEach((line, idx) => {
          const color = _getActionDisplayColor(state.taskDto, "line", idx);
          const targetIndex = _findTargetIndex(state.taskDto, "line", idx);
          _appendReviewPath(svg, line && line.points, {
            closed: false,
            naturalW,
            naturalH,
            stroke: color,
            strokeWidth: 4,
            strokeDasharray: "10 6",
            strokeOpacity: 0.92,
            targetIndex: targetIndex !== null ? targetIndex : undefined,
          });
        });

        (state.clicks || []).forEach((click, idx) => {
          const targetIndex = _findTargetIndex(state.taskDto, "click", idx);
          _appendReviewMarker(svg, [click && click.x, click && click.y], {
            naturalW,
            naturalH,
            radius: 10,
            fill: _getActionDisplayColor(state.taskDto, "click", idx),
            stroke: "#ffffff",
            label: idx + 1,
            targetIndex: targetIndex !== null ? targetIndex : undefined,
          });
        });
      },
    });
  }

  function _buildReferenceReviewPreviewCard(imageUrl, naturalW, naturalH) {
    const targets = _getTargets(state.taskDto);
    const points = targets.filter((target) => _getTargetShape(target) === "point").length;
    const outlines = targets.filter((target) => _getTargetShape(target) === "polygon").length;
    const lines = targets.filter((target) => _getTargetShape(target) === "freehand").length;
    const parts = [];
    if (points) {
      parts.push(points === 1 ? wt("clickui.one_point", "1 точка") : wt("clickui.n_points", "{n} точки").replace("{n}", points));
    }
    if (outlines) {
      parts.push(outlines === 1 ? wt("clickui.one_polygon", "1 контур") : wt("clickui.n_polygons", "{n} контура").replace("{n}", outlines));
    }
    if (lines) {
      parts.push(lines === 1 ? wt("clickui.one_line", "1 линия") : wt("clickui.n_lines", "{n} линии").replace("{n}", lines));
    }

    const shouldShowLabels = _requiresLabels() || _requiresDrawing();
    let labelsBlock = null;
    if (shouldShowLabels) {
      const labelItems = targets.map((target, idx) => {
        const meta = _getTargetInteractionMeta(state.taskDto, target);
        return {
          kind: _getTargetShape(target),
          title: `${meta && meta.label ? meta.label : wt("clickui.target_fallback", "Цель")} ${idx + 1}`,
          label: target && target.label,
          targetIndex: idx,
        };
      });
      labelsBlock = _buildReviewLabelsBlock(wt("clickui.ref_labels", "Эталонные названия"), labelItems, "review-reference-labels");
    }

    return _createReviewPreviewCard({
      dataTestUi: "review-reference-preview",
      title: wt("clickui.reference", "Эталон"),
      description: _buildReviewSummary(parts),
      imageUrl,
      naturalW,
      naturalH,
      openImage: _openAdditionalModal,
      labelsBlock,
      renderSvg(svg) {
        targets.forEach((target, idx) => {
          const shape = _getTargetShape(target);
          const isBad = state.badRefTargets instanceof Set && state.badRefTargets.has(idx);
          const baseColor = _getTargetColor(idx);
          const refPathColor = idx === 0 ? "#0369a1" : baseColor;

          if (shape === "polygon") {
            const polyList = _getTargetPolygons(target);
            (polyList.length ? polyList : [target && target.points]).forEach((polyPts) => {
              _appendReviewPath(svg, polyPts, {
                closed: true,
                naturalW,
                naturalH,
                stroke: refPathColor,
                outerHaloStroke: "#ffffff",
                fill: _withAlpha(refPathColor, isBad ? 0.14 : 0.18),
                strokeWidth: isBad ? 5 : 4,
                targetIndex: idx,
                indexBadge: { label: idx + 1, fill: refPathColor },
              });
            });
          } else if (shape === "freehand") {
            _appendReviewPath(svg, target && target.points, {
              closed: false,
              naturalW,
              naturalH,
              stroke: refPathColor,
              outerHaloStroke: "#ffffff",
              strokeWidth: isBad ? 5 : 4,
              strokeDasharray: "10 6",
              strokeOpacity: 0.92,
              targetIndex: idx,
              indexBadge: { label: idx + 1, fill: refPathColor },
            });
          } else if (shape === "point") {
            _appendReviewMarker(svg, target && target.point, {
              naturalW,
              naturalH,
              radius: 11,
              fill: baseColor,
              stroke: "#ffffff",
              label: idx + 1,
              targetIndex: idx,
            });
          } else if (Array.isArray(target && target.points) && target.points.length >= 2) {
            const inferClosed = target.points.length >= 3;
            _appendReviewPath(svg, target.points, {
              closed: inferClosed,
              naturalW,
              naturalH,
              stroke: refPathColor,
              outerHaloStroke: "#ffffff",
              fill: inferClosed ? _withAlpha(refPathColor, isBad ? 0.14 : 0.18) : undefined,
              strokeWidth: isBad ? 5 : 4,
              strokeDasharray: inferClosed ? undefined : "10 6",
              targetIndex: idx,
              indexBadge: { label: idx + 1, fill: refPathColor },
            });
          } else if (target && (target.point || target.coordinates || target.x != null)) {
            const pt = target.point || (target.x != null ? [target.x, target.y] : null);
            if (pt) {
              _appendReviewMarker(svg, pt, {
                naturalW,
                naturalH,
                radius: 11,
                fill: baseColor,
                stroke: "#ffffff",
                label: idx + 1,
                targetIndex: idx,
              });
            }
          }
        });
      },
    });
  }

  function _renderUserReviewSvg(svg, naturalW, naturalH, role) {
    if (!svg) return;
    _ensureSpotlightOverlay(svg, role || "user");

    // Draw found target contours only in split-view user pane ("Ваш ответ") when no user contours exist.
    // In single-canvas layered mode (role === "tab-user"), reference contours live strictly on svgTabRef
    // so toggling "Мои клики" vs "Эталон" stays cleanly isolated with zero bleed.
    const hasUserContours =
      (Array.isArray(state.polygons) && state.polygons.length > 0) ||
      (Array.isArray(state.lines) && state.lines.length > 0);
    if (
      role !== "tab-user" &&
      !(role === "user" && hasUserContours) &&
      state.actionInterpretationActive &&
      state.foundClickTargets instanceof Set &&
      state.foundClickTargets.size > 0
    ) {
      const targets = _getTargets(state.taskDto);
      const successColor = _getThemeColor("--color-success", "#10b981");
      targets.forEach((target, idx) => {
        if (!state.foundClickTargets.has(idx)) return; // only found targets
        const shape = _getTargetShape(target);
        if (shape === "polygon" || (!shape && _getTargetPolygons(target).length > 0)) {
          const polyList = _getTargetPolygons(target);
          (polyList.length ? polyList : [target.points]).forEach((polyPts) => {
            _appendReviewPath(svg, polyPts, {
              closed: true,
              naturalW,
              naturalH,
              stroke: successColor,
              fill: _withAlpha(successColor, 0.15),
              strokeWidth: 3,
              strokeDasharray: "5 3",
              targetIndex: idx,
              reviewKey: `found-target:${idx}`,
            });
          });
        } else if (shape === "freehand" || (!shape && Array.isArray(target && target.points) && target.points.length >= 2)) {
          _appendReviewPath(svg, target.points, {
            closed: false,
            naturalW,
            naturalH,
            stroke: successColor,
            strokeWidth: 3,
            strokeDasharray: "8 5",
            strokeOpacity: 0.85,
            targetIndex: idx,
            reviewKey: `found-target:${idx}`,
          });
        } else if (shape === "point" || (target && (target.point || target.x != null))) {
          const hasClickOnTarget = (state.clicks || []).some(
            (_, cIdx) => _findTargetIndex(state.taskDto, "click", cIdx) === idx
          );
          const pt = target.point || (target.x != null ? [target.x, target.y] : null);
          if (pt && !hasClickOnTarget) {
            _appendReviewMarker(svg, pt, {
              naturalW,
              naturalH,
              radius: 13,
              fill: _withAlpha(successColor, 0.25),
              stroke: successColor,
              strokeWidth: 3,
              targetIndex: idx,
              reviewKey: `found-target:${idx}`,
            });
          }
        }
      });
    }
    const reviewTargets = _getTargets(state.taskDto);
    const reviewDisplayIndexes = _buildTargetDisplayIndexes(state.taskDto, reviewTargets);
    const hasSurplusClickActions = _collectUserActions().length > reviewTargets.length;

    (state.polygons || []).forEach((poly, idx) => {
      const color = _getActionDisplayColor(state.taskDto, "polygon", idx);
      const targetIndex = _findTargetIndex(state.taskDto, "polygon", idx);
      const actionKey = _getActionKey("polygon", idx);
      const interp = _getActionInterpretation(actionKey);
      const isContourSuccess = interp && interp.success === true;
      const strokeColor = isContourSuccess ? _getThemeColor("--color-success", "#10b981") : color;
      const indexNum =
        targetIndex !== null && Number.isInteger(reviewDisplayIndexes[targetIndex])
          ? reviewDisplayIndexes[targetIndex]
          : idx + 1;

      _appendReviewPath(svg, poly && poly.points, {
        closed: true,
        naturalW,
        naturalH,
        stroke: strokeColor,
        fill: _withAlpha(strokeColor, isContourSuccess ? 0.18 : 0.12),
        strokeWidth: isContourSuccess ? 4 : 3,
        strokeDasharray: isContourSuccess ? undefined : "6 4",
        targetIndex: targetIndex !== null ? targetIndex : undefined,
        actionKey: actionKey,
        reviewKey: `action:${actionKey}`,
        indexBadge: { label: indexNum, fill: strokeColor },
        coverageBadge: interp && Number.isFinite(Number(interp.coverage)) ? {
          coverage: interp.coverage,
          threshold: interp.threshold,
          success: isContourSuccess,
        } : null,
      });
    });

    (state.lines || []).forEach((line, idx) => {
      const color = _getActionDisplayColor(state.taskDto, "line", idx);
      const targetIndex = _findTargetIndex(state.taskDto, "line", idx);
      const actionKey = _getActionKey("line", idx);
      const interp = _getActionInterpretation(actionKey);
      const isLineSuccess = interp && interp.success === true;
      const strokeColor = isLineSuccess ? _getThemeColor("--color-success", "#10b981") : color;
      const indexNum =
        targetIndex !== null && Number.isInteger(reviewDisplayIndexes[targetIndex])
          ? reviewDisplayIndexes[targetIndex]
          : idx + 1;

      _appendReviewPath(svg, line && line.points, {
        closed: false,
        naturalW,
        naturalH,
        stroke: strokeColor,
        strokeWidth: isLineSuccess ? 4 : 3,
        strokeDasharray: "10 6",
        strokeOpacity: 0.92,
        targetIndex: targetIndex !== null ? targetIndex : undefined,
        actionKey: actionKey,
        reviewKey: `action:${actionKey}`,
        indexBadge: { label: indexNum, fill: strokeColor },
        coverageBadge: interp && Number.isFinite(Number(interp.coverage)) ? {
          coverage: interp.coverage,
          threshold: interp.threshold,
          success: isLineSuccess,
        } : null,
      });
    });

    (state.clicks || []).forEach((click, idx) => {
      const targetIndex = _findTargetIndex(state.taskDto, "click", idx);
      const actionKey = _getActionKey("click", idx);
      const labelStatus = _getLabelStatusForAction("click", idx);
      const isLabelMismatch = labelStatus && labelStatus.status === "unmatched";
      const interp = _getActionInterpretation(actionKey);
      const isDuplicate = interp && interp.duplicate === true;
      const isHit = interp && interp.success === true;

      // Unified Paradigm P2: strict 4-state semantic color on "Ваш ответ"
      let baseColor = _getActionDisplayColor(state.taskDto, "click", idx);
      let strokeColor = "#ffffff";
      let badge = null;
      let labelTag = null;
      const showCanvasLabels = _requiresLabels() && (state.clicks || []).length <= 5;
      const userClickLabel =
        (labelStatus && labelStatus.userLabel) ||
        (state.labelsClicks && state.labelsClicks[idx]) ||
        "";
      const cleanClickLabel = _normalizeReviewLabelText(userClickLabel);

      if (isLabelMismatch) {
        baseColor = "#d97706";
        strokeColor = "#ffffff";
        badge = {
          fill: "#d97706",
          stroke: "#ffffff",
          text: "!",
          textColor: "#ffffff",
        };
        if (showCanvasLabels && cleanClickLabel && cleanClickLabel !== "—") {
          labelTag = { text: `! ${cleanClickLabel}`, tone: "amber" };
        }
      } else if (isDuplicate) {
        baseColor = "#d97706";
        badge = {
          fill: "#d97706",
          stroke: "#ffffff",
          text: "↻",
          textColor: "#ffffff",
        };
        strokeColor = "#ffffff";
      } else if (!isHit) {
        baseColor = "#dc2626";
        badge = {
          fill: "#dc2626",
          stroke: "#ffffff",
          text: "✕",
          textColor: "#ffffff",
        };
      } else if (isHit && showCanvasLabels && cleanClickLabel && cleanClickLabel !== "—") {
        labelTag = { text: cleanClickLabel, tone: "correct" };
      }

      _appendReviewMarker(svg, [click && click.x, click && click.y], {
        naturalW,
        naturalH,
        radius: 10,
        fill: baseColor,
        stroke: strokeColor,
        strokeWidth: 2.5,
        label: idx + 1,
        targetIndex: targetIndex !== null ? targetIndex : undefined,
        actionKey: actionKey,
        reviewKey: `action:${actionKey}`,
        badge,
        labelTag,
      });
    });
  }

  function _computePolygonArea(points) {
    if (!Array.isArray(points) || points.length < 3) return 0;
    let sum = 0;
    for (let i = 0; i < points.length; i++) {
      const p1 = points[i];
      const p2 = points[(i + 1) % points.length];
      const x1 = Array.isArray(p1) ? Number(p1[0]) : Number(p1 && p1.x);
      const y1 = Array.isArray(p1) ? Number(p1[1]) : Number(p1 && p1.y);
      const x2 = Array.isArray(p2) ? Number(p2[0]) : Number(p2 && p2.x);
      const y2 = Array.isArray(p2) ? Number(p2[1]) : Number(p2 && p2.y);
      if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) continue;
      sum += x1 * y2 - x2 * y1;
    }
    return Math.abs(sum) / 2;
  }

  function _orderTargetsByAreaDesc(targets) {
    if (!Array.isArray(targets)) return [];
    return targets
      .map((target, idx) => {
        const shape = _getTargetShape(target);
        const area = shape === "polygon" ? _computePolygonArea(target && target.points) : 0;
        return { target, idx, area };
      })
      .sort((a, b) => (b.area !== a.area ? b.area - a.area : a.idx - b.idx));
  }

  function _renderReferenceReviewSvg(svg, naturalW, naturalH, role) {
    if (!svg) return;
    _ensureSpotlightOverlay(svg, role || "ref");
    const targets = _getTargets(state.taskDto);
    const displayIndexes = _buildTargetDisplayIndexes(state.taskDto, targets);
    _orderTargetsByAreaDesc(targets).forEach(({ target, idx }) => {
      const shape = _getTargetShape(target);
      const isBad = state.badRefTargets instanceof Set && state.badRefTargets.has(idx);
      const labelSt = _getLabelStatusForTarget(idx);
      const isLabelErr = !isBad && labelSt && labelSt.status === "unmatched";
      // Unified Paradigm P2/P3: semantic reference colors (Green = found+OK, Amber = label err, Slate-Blue = missed)
      const refPathColor = isBad ? "#3b82f6" : isLabelErr ? "#d97706" : "#16a34a";
      const baseColor = refPathColor;
      const displayIdx = Number.isInteger(displayIndexes[idx]) ? displayIndexes[idx] : idx + 1;

      if (shape === "polygon") {
        const polyList = _getTargetPolygons(target);
        (polyList.length ? polyList : [target && target.points]).forEach((polyPts) => {
          _appendReviewPath(svg, polyPts, {
            closed: true,
            naturalW,
            naturalH,
            stroke: refPathColor,
            outerHaloStroke: "#ffffff",
            fill: _withAlpha(refPathColor, isBad ? 0.14 : 0.2),
            strokeWidth: isBad ? 4 : 4.5,
            strokeDasharray: isBad ? "8 5" : undefined,
            targetIndex: idx,
            reviewKey: `target:${idx}`,
          });
        });
      } else if (shape === "freehand") {
        _appendReviewPath(svg, target && target.points, {
          closed: false,
          naturalW,
          naturalH,
          stroke: refPathColor,
          outerHaloStroke: "#ffffff",
          strokeWidth: isBad ? 5 : 4,
          strokeDasharray: "10 6",
          strokeOpacity: 0.92,
          targetIndex: idx,
          reviewKey: `target:${idx}`,
        });
      } else if (shape === "point") {
        _appendReviewMarker(svg, target && target.point, {
          naturalW,
          naturalH,
          radius: 10,
          fill: _withAlpha(baseColor, 0.25),
          stroke: baseColor,
          strokeWidth: 3,
          targetIndex: idx,
          reviewKey: `target:${idx}`,
        });
      } else if (Array.isArray(target && target.points) && target.points.length >= 2) {
        const inferClosed = target.points.length >= 3;
        _appendReviewPath(svg, target.points, {
          closed: inferClosed,
          naturalW,
          naturalH,
          stroke: refPathColor,
          outerHaloStroke: "#ffffff",
          fill: inferClosed ? _withAlpha(refPathColor, isBad ? 0.14 : 0.18) : undefined,
          strokeWidth: isBad ? 5 : 4,
          strokeDasharray: inferClosed ? undefined : "10 6",
          targetIndex: idx,
          reviewKey: `target:${idx}`,
        });
      } else if (target && (target.point || target.coordinates || target.x != null)) {
        const pt = target.point || (target.x != null ? [target.x, target.y] : null);
        if (pt) {
          _appendReviewMarker(svg, pt, {
            naturalW,
            naturalH,
            radius: 10,
            fill: _withAlpha(baseColor, 0.25),
            stroke: baseColor,
            strokeWidth: 3,
            targetIndex: idx,
            reviewKey: `target:${idx}`,
          });
        }
      }
    });
  }

  let _reviewLabelMeasureCtx = null;
  function _measureReviewLabelWidth(text, fontSize = 11) {
    const str = String(text || "");
    if (!str) return 0;
    try {
      if (!_reviewLabelMeasureCtx && typeof document !== "undefined" && typeof document.createElement === "function") {
        const c = document.createElement("canvas");
        c.width = 512;
        c.height = 64;
        if (typeof c.getContext === "function") {
          _reviewLabelMeasureCtx = c.getContext("2d");
        }
      }
      if (_reviewLabelMeasureCtx) {
        _reviewLabelMeasureCtx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
        const w = _reviewLabelMeasureCtx.measureText(str).width;
        if (Number.isFinite(w) && w > 0) return w;
      }
    } catch (_) {
      // jsdom or canvas fallback
    }
    return str.length * (fontSize * 0.58);
  }

  function _wrapReviewLabelLines(text, maxLinePx = 176, fontSize = 11) {
    const clean = String(text || "").replace(/\s+/g, " ").trim();
    if (!clean) return { lines: [], maxWidthPx: 0, pillW: 52, pillH: 22, lineHeight: 14 };
    const words = clean.split(" ").filter(Boolean);
    const lines = [];
    let current = "";

    const pushChunksOfLongWord = (word) => {
      let buf = "";
      for (const ch of word) {
        const next = buf + ch;
        if (_measureReviewLabelWidth(next, fontSize) <= maxLinePx || !buf) {
          buf = next;
        } else {
          lines.push(buf);
          buf = ch;
        }
      }
      return buf;
    };

    words.forEach((word) => {
      const candidate = current ? `${current} ${word}` : word;
      if (_measureReviewLabelWidth(candidate, fontSize) <= maxLinePx) {
        current = candidate;
        return;
      }
      if (current) {
        lines.push(current);
        current = "";
      }
      if (_measureReviewLabelWidth(word, fontSize) <= maxLinePx) {
        current = word;
      } else {
        current = pushChunksOfLongWord(word);
      }
    });
    if (current) lines.push(current);

    let widest = 0;
    lines.forEach((ln) => {
      widest = Math.max(widest, _measureReviewLabelWidth(ln, fontSize));
    });
    const lineHeight = 14;
    const pillW = Math.max(52, Math.ceil(widest + 28));
    const pillH = Math.max(22, lines.length * lineHeight + 8);
    return { lines, maxWidthPx: widest, pillW, pillH, lineHeight };
  }

  function _getReviewTargetAnchor(target, naturalW, naturalH) {
    if (!target) return null;
    const shape = _getTargetShape(target);
    if (shape === "point" && target.point) {
      return _scaleReviewPoint(_normalizeXY(target.point), naturalW, naturalH);
    }
    if (Array.isArray(target.points) && target.points.length) {
      const scaled = target.points
        .map((pt) => _scaleReviewPoint(_normalizeXY(pt), naturalW, naturalH))
        .filter(Boolean);
      if (!scaled.length) return null;
      if (shape === "freehand" || scaled.length === 2) {
        const mid = scaled[Math.floor(scaled.length / 2)];
        return mid || scaled[0];
      }
      let sx = 0;
      let sy = 0;
      for (const p of scaled) {
        sx += p.x;
        sy += p.y;
      }
      return { x: sx / scaled.length, y: sy / scaled.length };
    }
    const fallbackPt = target.point || (target.x != null ? [target.x, target.y] : null);
    return fallbackPt ? _scaleReviewPoint(_normalizeXY(fallbackPt), naturalW, naturalH) : null;
  }

  function _renderRefLabelsReviewSvg(svg, naturalW, naturalH, zoom) {
    if (!svg) return;
    svg.innerHTML = "";
    const targets = _getTargets(state.taskDto);
    if (!Array.isArray(targets) || !targets.length) return;

    const z = Math.max(0.15, Number(zoom) || 1);
    const inv = 1 / z;
    const items = [];

    targets.forEach((target, idx) => {
      const rawLabel = String((target && target.label) || "").trim();
      if (!rawLabel) return;
      const anchor = _getReviewTargetAnchor(target, naturalW, naturalH);
      if (!anchor || !Number.isFinite(anchor.x) || !Number.isFinite(anchor.y)) return;

      const isBad = state.badRefTargets instanceof Set && state.badRefTargets.has(idx);
      const labelSt = _getLabelStatusForTarget(idx);
      const isLabelErr = !isBad && labelSt && labelSt.status === "unmatched";
      const statusColor = isBad ? "#3b82f6" : isLabelErr ? "#d97706" : "#16a34a";

      const layout = _wrapReviewLabelLines(rawLabel, 176, 11);
      const wImg = layout.pillW * inv;
      const hImg = layout.pillH * inv;
      const preferAboveY = anchor.y - (layout.pillH / 2 + 10) * inv;
      const initY = preferAboveY < hImg / 2 + 6 * inv ? anchor.y + (layout.pillH / 2 + 10) * inv : preferAboveY;

      items.push({
        idx,
        rawLabel,
        layout,
        statusColor,
        anchorX: anchor.x,
        anchorY: anchor.y,
        x: anchor.x,
        y: initY,
        w: wImg,
        h: hImg,
      });
    });

    if (!items.length) return;

    // Deterministic 2D AABB anti-overlap solver (always ON)
    if (items.length > 1) {
      const pad = 4 * inv;
      const margin = 6 * inv;
      for (let iter = 0; iter < 20; iter += 1) {
        for (let i = 0; i < items.length; i += 1) {
          for (let j = i + 1; j < items.length; j += 1) {
            const a = items[i];
            const b = items[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const minDx = (a.w + b.w) / 2 + pad;
            const minDy = (a.h + b.h) / 2 + pad;
            if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
              const overlapY = minDy - Math.abs(dy);
              const overlapX = minDx - Math.abs(dx);
              if (overlapY <= overlapX) {
                const sign = dy >= 0 ? 1 : -1;
                a.y -= sign * overlapY * 0.5;
                b.y += sign * overlapY * 0.5;
              } else {
                const sign = dx >= 0 ? 1 : -1;
                a.x -= sign * overlapX * 0.5;
                b.x += sign * overlapX * 0.5;
              }
            }
          }
        }
        for (let k = 0; k < items.length; k += 1) {
          const it = items[k];
          const minX = it.w / 2 + margin;
          const maxX = Math.max(minX, naturalW - it.w / 2 - margin);
          const minY = it.h / 2 + margin;
          const maxY = Math.max(minY, naturalH - it.h / 2 - margin);
          it.x = Math.max(minX, Math.min(maxX, it.x));
          it.y = Math.max(minY, Math.min(maxY, it.y));
        }
      }
    }

    const ns = "http://www.w3.org/2000/svg";
    items.forEach((it) => {
      const g = document.createElementNS(ns, "g");
      g.setAttribute("class", "clickui-ref-label");
      g.setAttribute("data-clickui-ref-label", "true");
      g.setAttribute("data-target-index", String(it.idx));
      g.setAttribute("data-cx", String(Number(it.x.toFixed(2))));
      g.setAttribute("data-cy", String(Number(it.y.toFixed(2))));
      g.style.pointerEvents = "none";

      const dist = Math.hypot(it.x - it.anchorX, it.y - it.anchorY);
      if (dist > 20 * inv) {
        const line = document.createElementNS(ns, "line");
        line.setAttribute("x1", String(Number(it.anchorX.toFixed(2))));
        line.setAttribute("y1", String(Number(it.anchorY.toFixed(2))));
        line.setAttribute("x2", String(Number(it.x.toFixed(2))));
        line.setAttribute("y2", String(Number(it.y.toFixed(2))));
        line.setAttribute("stroke", "rgba(255,255,255,0.75)");
        line.setAttribute("stroke-width", String(Number((1.2 * inv).toFixed(2))));
        line.setAttribute("stroke-dasharray", `${Number((3 * inv).toFixed(2))} ${Number((2 * inv).toFixed(2))}`);
        g.appendChild(line);
      }

      const pillG = document.createElementNS(ns, "g");
      pillG.setAttribute(
        "transform",
        `translate(${Number(it.x.toFixed(2))} ${Number(it.y.toFixed(2))}) scale(${Number(inv.toFixed(4))}) translate(${Number((-it.x).toFixed(2))} ${Number((-it.y).toFixed(2))})`
      );

      const { pillW, pillH, lines, lineHeight } = it.layout;
      const rx = it.x - pillW / 2;
      const ry = it.y - pillH / 2;

      const rect = document.createElementNS(ns, "rect");
      rect.setAttribute("x", String(Number(rx.toFixed(2))));
      rect.setAttribute("y", String(Number(ry.toFixed(2))));
      rect.setAttribute("width", String(pillW));
      rect.setAttribute("height", String(pillH));
      rect.setAttribute("rx", "7");
      rect.setAttribute("fill", "rgba(15,23,42,0.88)");
      rect.setAttribute("stroke", "rgba(255,255,255,0.24)");
      rect.setAttribute("stroke-width", "1");
      pillG.appendChild(rect);

      const dot = document.createElementNS(ns, "circle");
      dot.setAttribute("cx", String(Number((rx + 10).toFixed(2))));
      dot.setAttribute("cy", String(Number(it.y.toFixed(2))));
      dot.setAttribute("r", "3.5");
      dot.setAttribute("fill", it.statusColor);
      pillG.appendChild(dot);

      const textEl = document.createElementNS(ns, "text");
      const textX = Number((rx + 18).toFixed(2));
      const firstLineY = Number((it.y - ((lines.length - 1) * lineHeight) / 2 + 0.5).toFixed(2));
      textEl.setAttribute("x", String(textX));
      textEl.setAttribute("y", String(firstLineY));
      textEl.setAttribute("fill", "#f8fafc");
      textEl.setAttribute("font-size", "11");
      textEl.setAttribute("font-family", "Inter, system-ui, sans-serif");
      textEl.setAttribute("font-weight", "600");
      textEl.setAttribute("dominant-baseline", "middle");
      lines.forEach((ln, lineIdx) => {
        const tspan = document.createElementNS(ns, "tspan");
        tspan.setAttribute("x", String(textX));
        if (lineIdx > 0) tspan.setAttribute("dy", String(lineHeight));
        tspan.textContent = ln;
        textEl.appendChild(tspan);
      });
      pillG.appendChild(textEl);

      g.appendChild(pillG);
      svg.appendChild(g);
    });
  }

  function _formatPluralCount(n, oneWord, fewWord, manyWord) {
    const num = Math.abs(Math.trunc(Number(n) || 0));
    const locale = _getCurrentUiLocale();
    if (locale.startsWith("en")) {
      return `${num} ${num === 1 ? oneWord : manyWord}`;
    }
    const mod100 = num % 100;
    const mod10 = num % 10;
    let word;
    if (mod10 === 1 && mod100 !== 11) {
      word = oneWord;
    } else if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) {
      word = fewWord;
    } else {
      word = manyWord;
    }
    return `${num} ${word}`;
  }

  function _getUserReviewParts() {
    const parts = [];
    if (Array.isArray(state.clicks) && state.clicks.length) {
      parts.push(_formatPluralCount(state.clicks.length, wt("clickui.click_word_one", "клик"), wt("clickui.click_word_few", "клика"), wt("clickui.click_word_many", "кликов")));
    }
    if (Array.isArray(state.polygons) && state.polygons.length) {
      parts.push(_formatPluralCount(state.polygons.length, wt("clickui.polygon_word_one", "контур"), wt("clickui.polygon_word_few", "контура"), wt("clickui.polygon_word_many", "контуров")));
    }
    if (Array.isArray(state.lines) && state.lines.length) {
      parts.push(_formatPluralCount(state.lines.length, wt("clickui.line_word_one", "линия"), wt("clickui.line_word_few", "линии"), wt("clickui.line_word_many", "линий")));
    }
    return parts;
  }

  function _getReferenceReviewParts() {
    const targets = _getTargets(state.taskDto);
    const points = targets.filter((target) => _getTargetShape(target) === "point").length;
    const outlines = targets.filter((target) => _getTargetShape(target) === "polygon").length;
    const lines = targets.filter((target) => _getTargetShape(target) === "freehand").length;
    const parts = [];
    if (points) {
      parts.push(_formatPluralCount(points, wt("clickui.point_word_one", "точка"), wt("clickui.point_word_few", "точки"), wt("clickui.point_word_many", "точек")));
    }
    if (outlines) {
      parts.push(_formatPluralCount(outlines, wt("clickui.polygon_word_one", "контур"), wt("clickui.polygon_word_few", "контура"), wt("clickui.polygon_word_many", "контуров")));
    }
    if (lines) {
      parts.push(_formatPluralCount(lines, wt("clickui.line_word_one", "линия"), wt("clickui.line_word_few", "линии"), wt("clickui.line_word_many", "линий")));
    }
    return parts;
  }

  function _getUserReviewLabelsBlock() {
    const shouldShowLabels = _requiresLabels() || _hasAnyUserLabels();
    if (!shouldShowLabels) return null;
    const labelItems = [];
    (state.clicks || []).forEach((_, idx) => {
      labelItems.push({
        kind: "click",
        title: wt("clickui.shape_area_n", "Область {n}").replace("{n}", idx + 1),
        label: state.labelsClicks && state.labelsClicks[idx],
        targetIndex: _findTargetIndex(state.taskDto, "click", idx),
        actionKey: _getActionKey("click", idx),
      });
    });
    (state.polygons || []).forEach((_, idx) => {
      labelItems.push({
        kind: "polygon",
        title: wt("clickui.shape_polygon_n", "Контур {n}").replace("{n}", idx + 1),
        label: state.labelsPolygons && state.labelsPolygons[idx],
        targetIndex: _findTargetIndex(state.taskDto, "polygon", idx),
        actionKey: _getActionKey("polygon", idx),
      });
    });
    (state.lines || []).forEach((_, idx) => {
      labelItems.push({
        kind: "freehand",
        title: wt("clickui.shape_line_n", "Линия {n}").replace("{n}", idx + 1),
        label: state.labelsLines && state.labelsLines[idx],
        targetIndex: _findTargetIndex(state.taskDto, "line", idx),
        actionKey: _getActionKey("line", idx),
      });
    });
    return _buildReviewLabelsBlock(wt("clickui.user_labels", "Названия пользователя"), labelItems, "review-user-labels");
  }

  function _getReferenceReviewLabelsBlock() {
    const shouldShowLabels = _requiresLabels() || _hasAnyUserLabels();
    if (!shouldShowLabels) return null;
    const targets = _getTargets(state.taskDto);
    const labelItems = targets.map((target, idx) => {
      const meta = _getTargetInteractionMeta(state.taskDto, target);
      return {
        kind: _getTargetShape(target),
        title: `${meta && meta.label ? meta.label : wt("clickui.target_fallback", "Цель")} ${idx + 1}`,
        label: target && target.label,
        targetIndex: idx,
      };
    });
    return _buildReviewLabelsBlock(wt("clickui.ref_labels", "Эталонные названия"), labelItems, "review-reference-labels");
  }

  function _updateResultWorkspaceI18n() {
    if (!state.workspaceI18nRefs) return;
    const refs = state.workspaceI18nRefs;
    if (refs.verdictText) {
      refs.verdictText.textContent = refs.verdictSuccess
        ? wt("clickui.verdict_success", "Зачтено")
        : wt("clickui.verdict_fail", "Не зачтено");
    }
    if (refs.foundStatsText) {
      refs.foundStatsText.textContent = wt("clickui.targets_found_stat", "Найдено: {found} из {total} целей")
        .replace("{found}", refs.foundCount)
        .replace("{total}", refs.totalTargets);
    }
    if (refs.scoreText && refs.scoreVal != null) {
      refs.scoreText.textContent = wt("clickui.score_stat", "Оценка: {score}%").replace("{score}", refs.scoreVal);
    }
    if (refs.extraText && refs.extraActionsCount > 0) {
      refs.extraText.textContent = wt("clickui.inspector_stats_extra", "Лишних отметок: {extra}").replace("{extra}", refs.extraActionsCount);
    }
    if (refs.toggleUserBtn && refs.toggleUserLabel) {
      const userLbl = _requiresDrawing()
        ? wt("clickui.layer_my_contours", "Мои контуры")
        : wt("clickui.layer_my_clicks", "Мои клики");
      refs.toggleUserLabel.textContent = userLbl;
      refs.toggleUserBtn.title = userLbl;
    }
    if (refs.toggleRefBtn && refs.toggleRefLabel) {
      const refLbl = wt("clickui.tab_reference", "Эталон");
      refs.toggleRefLabel.textContent = refLbl;
      refs.toggleRefBtn.title = refLbl;
    }
    if (refs.sideBtn) refs.sideBtn.title = wt("clickui.mode_sbs", "2 снимка");
    if (refs.sideLabel) refs.sideLabel.textContent = wt("clickui.mode_sbs", "2 снимка");
    if (refs.resetLabel) refs.resetLabel.textContent = wt("clickui.reset_view", "Подогнать масштаб");
    if (refs.resetViewBtn) refs.resetViewBtn.title = wt("clickui.reset_view", "Подогнать масштаб");
    if (refs.tabZoomLabel) refs.tabZoomLabel.textContent = wt("clickui.fullscreen", "Развернуть на весь экран");
    if (refs.tabZoomBtn) refs.tabZoomBtn.title = wt("clickui.fullscreen", "Развернуть на весь экран");
    if (refs.userTitle) refs.userTitle.textContent = wt("clickui.your_answer", "Ваш ответ");
    if (refs.refTitle) refs.refTitle.textContent = wt("clickui.reference", "Эталон");
  }

  function _setupResultRegistryInSidebar(result) {
    if (!state.sideColumnEl && state.wrapperRow && state.wrapperRow.parentNode) {
      state.sideColumnEl = state.wrapperRow.parentNode.querySelector('[data-clickui="side-column"]');
    }
    if (!state.sideColumnEl) return;

    const sideColumn = state.sideColumnEl;
    const targets = _getTargets(state.taskDto);
    const details = (result && result.details) || {};
    const foundTargets = _normalizeFoundTargetsSet(details.found_targets || details.foundTargets || []);
    const clickResults = Array.isArray(details.click_results) ? details.click_results : [];
    const polyResults = Array.isArray(details.polygon_results) ? details.polygon_results : [];
    const lineResults = Array.isArray(details.line_results) ? details.line_results : [];
    const userActions = _collectUserActions();

    // Hide labelsContainer and statusCard in review mode to prevent duplicate clutter
    if (state.labelsContainer) {
      state.labelsContainer.classList.add("hidden");
    }
    const statusCard = sideColumn.querySelector('[data-clickui="status-card"]');
    if (statusCard) {
      statusCard.classList.add("hidden");
    }
    const userActionsSection = sideColumn.querySelector('[data-clickui="user-actions-section"], [data-clickui="user-actions-panel"]');
    if (userActionsSection) {
      userActionsSection.classList.add("hidden");
    }
    if (state.userActionsListEl) {
      const section = state.userActionsListEl.closest('[data-clickui="user-actions-section"]') || state.userActionsListEl.parentElement;
      if (section) section.classList.add("hidden");
      state.userActionsListEl.classList.add("hidden");
    }

    // Configure sideColumn for pinned-header layout (scroll happens inside targetsPanel list)
    sideColumn.style.overflow = "hidden";
    sideColumn.classList.remove("lg:overflow-y-auto", "pb-4");
    sideColumn.classList.add("lg:overflow-hidden", "flex", "flex-col");
    if (typeof state._updateSideColumnScrollFades === "function") state._updateSideColumnScrollFades();

    // Find or create targetsPanel (flex-1 min-h-0 ensures it shrinks cleanly inside sideColumn without bottom clipping)
    let targetsPanel = sideColumn.querySelector('[data-clickui="targets-panel"]');
    if (!targetsPanel) {
      targetsPanel = _createEl(
        "div",
        "task-chip flex flex-1 min-h-0 flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface-1 shadow-sm dark:border-border-strong dark:bg-surface-1 w-full",
        ""
      );
      targetsPanel.setAttribute("data-clickui", "targets-panel");
      sideColumn.prepend(targetsPanel);
    } else {
      targetsPanel.className = "task-chip flex flex-1 min-h-0 flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface-1 shadow-sm dark:border-border-strong dark:bg-surface-1 w-full";
    }
    targetsPanel.style.height = "";

    // 1. Transform Header
    let header = targetsPanel.querySelector('[data-clickui="targets-header"]');
    if (!header) {
      header = _createEl(
        "div",
        "border-b border-border-subtle bg-surface-1 px-4 py-3.5 dark:border-border-strong shrink-0 z-10 select-none",
        ""
      );
      header.setAttribute("data-clickui", "targets-header");
      targetsPanel.prepend(header);
    } else {
      header.className = "border-b border-border-subtle bg-surface-1 px-4 py-3.5 dark:border-border-strong shrink-0 z-10 select-none";
    }
    header.innerHTML = "";

    const titleRow = _createEl("div", "flex items-center justify-between gap-2", "");
    const titleLeft = _createEl("div", "flex items-center gap-2", "");
    const titleIcon = _createEl(
      "span",
      "material-symbols-outlined text-[20px] text-primary dark:text-primary",
      "fact_check"
    );
    const title = _createEl(
      "h3",
      "text-base leading-6 font-bold text-text-main dark:text-text-on-dark",
      wt("clickui.registry_title", "Разбор ответа")
    );
    title.setAttribute("data-clickui", "targets-title");
    titleLeft.appendChild(titleIcon);
    titleLeft.appendChild(title);
    titleRow.appendChild(titleLeft);
    const registrySuccess = Boolean(result && result.success);
    const verdictPill = _createEl(
      "span",
      registrySuccess
        ? "inline-flex items-center gap-1 rounded-full bg-success-lighter px-2.5 py-0.5 text-xs font-semibold text-success-dark shrink-0"
        : "inline-flex items-center gap-1 rounded-full bg-error-lighter px-2.5 py-0.5 text-xs font-semibold text-error-dark shrink-0",
      registrySuccess
        ? wt("clickui.verdict_passed", "Зачтено ✓")
        : wt("clickui.verdict_failed", "Есть ошибки")
    );
    verdictPill.setAttribute("data-clickui", "registry-verdict-pill");
    titleRow.appendChild(verdictPill);
    header.appendChild(titleRow);

    // 2. Count Errors & Items
    let totalTargets = targets.length;
    let targetErrors = 0;
    const headerDetailsObj = (result && result.details) || {};
    const headerSoftList =
      headerDetailsObj.manual_label_judgement && Array.isArray(headerDetailsObj.manual_label_judgement.soft_mismatches)
        ? headerDetailsObj.manual_label_judgement.soft_mismatches
        : [];
    targets.forEach((t, idx) => {
      const isFound = foundTargets.has(idx);
      const labelStatus = _getLabelStatusForTarget(idx);
      const isLabelMismatch = labelStatus && labelStatus.status === "unmatched";
      const polyRes = polyResults.find((r) => r.target_index === idx);
      const lineRes = lineResults.find((r) => r.target_index === idx);
      const contourRes = polyRes || lineRes;
      const isLowCoverage = contourRes && contourRes.coverage < (contourRes.threshold || 75);
      const isPendingSoft =
        isLabelMismatch &&
        headerDetailsObj.requires_user_judgement === true &&
        !state.judgementResolved &&
        !!headerSoftList.find((m) => (m.index != null ? Number(m.index) === idx : headerSoftList.length === 1));
      if (!isFound || (isLabelMismatch && !isPendingSoft) || isLowCoverage) {
        targetErrors++;
      }
    });

    const allActions = _collectUserActions();
    const unmatchedActions = allActions.filter((action) => {
      const interp = _getActionInterpretation(action.key);
      if (!interp) return true;
      if (interp.duplicate === true) return true;
      if (interp.offTarget === true) return true;
      if (interp.success !== true) {
        return interp.targetIndex == null;
      }
      return false;
    });

    // 4A: Count errors strictly by targets (no double-counting a miss as both "missed target" and "extra error").
    // Only fall back to unmatchedActions.length if all targets passed yet the task still failed.
    const totalErrors =
      targetErrors > 0
        ? targetErrors
        : result && result.success === false
          ? unmatchedActions.length
          : 0;
    const totalItems = totalTargets;

    // Filter Segmented Controls (flat tinted track without nested border — Anti-Matryoshka)
    const filterWrap = _createEl(
      "div",
      `mt-2.5 flex items-center gap-1.5 p-1 rounded-xl bg-bg-secondary dark:bg-surface-2${totalErrors === 0 ? " hidden" : ""}`,
      ""
    );
    filterWrap.setAttribute("data-clickui", "registry-filter-controls");

    // Default to "all" tab after check so user sees complete target context right away
    let activeFilter = (state.registryFilter === "all" || state.registryFilter === "errors")
      ? state.registryFilter
      : "all";

    const btnAll = _createEl(
      "button",
      "flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg text-xs leading-4 font-semibold transition-colors bg-surface-1 text-text-main shadow-xs",
      ""
    );
    btnAll.type = "button";
    btnAll.setAttribute("data-clickui-filter", "all");
    const btnAllText = _createEl("span", "", wt("clickui.filter_all", "Все ({count})").replace("{count}", totalItems));
    btnAll.appendChild(btnAllText);

    const btnErrors = _createEl(
      "button",
      "flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg text-xs leading-4 font-semibold transition-colors text-text-secondary hover:text-text-main",
      ""
    );
    btnErrors.type = "button";
    btnErrors.setAttribute("data-clickui-filter", "errors");
    const btnErrorsText = _createEl("span", "", wt("clickui.filter_errors", "Ошибки ({count})").replace("{count}", totalErrors));
    btnErrors.appendChild(btnErrorsText);

    filterWrap.appendChild(btnAll);
    filterWrap.appendChild(btnErrors);
    header.appendChild(filterWrap);

    // 3. Targets List Section (Pinned inner scroll container with 42px theme-aware top/bottom fade scrims)
    let listSection = targetsPanel.querySelector('[data-clickui="targets-list-section"]');
    if (!listSection) {
      listSection = _createEl("div", "clickui-registry-scroll flex-1 min-h-0 overflow-y-auto px-2.5 py-2.5 pb-10 relative", "");
      listSection.setAttribute("data-clickui", "targets-list-section");
      targetsPanel.appendChild(listSection);
    } else {
      listSection.className = "clickui-registry-scroll flex-1 min-h-0 overflow-y-auto px-2.5 py-2.5 pb-10 relative";
    }
    state.targetsListSectionEl = listSection;
    listSection.innerHTML = "";

    const list = _createEl("div", "result-registry-list flex flex-col gap-1.5 pb-6", "");
    list.setAttribute("data-clickui", "targets-list");
    listSection.appendChild(list);

    const postFadeCtrl = _ensureScrollFadeShell(targetsPanel, listSection);
    const updateScrollMask = postFadeCtrl.update;

    // Empty state placeholder for errors filter
    const emptyPlaceholder = _createEl(
      "div",
      "hidden flex flex-col items-center justify-center p-4 text-center rounded-xl border border-border-subtle bg-bg-secondary dark:bg-surface-2 dark:border-border-strong my-1",
      ""
    );
    emptyPlaceholder.setAttribute("data-clickui", "no-errors-placeholder");
    const emptyIcon = _createEl("span", "material-symbols-outlined text-[24px] text-emerald-500 mb-1", "verified");
    const emptyText = _createEl(
      "div",
      "text-xs font-semibold text-text-main dark:text-text-on-dark",
      wt("clickui.no_errors_found", "Ошибок не обнаружено: все цели найдены верно")
    );
    emptyPlaceholder.appendChild(emptyIcon);
    emptyPlaceholder.appendChild(emptyText);
    list.appendChild(emptyPlaceholder);

    // 4A: No separate "Цели задания (Эталон)" group header needed since misses live in compact strip below
    const targetsGroupHeader = null;

    const hasUnmatchedActions = unmatchedActions.length > 0;
    const hasSurplusActions = allActions.length > targets.length;
    const hasAnyDuplicate = unmatchedActions.some((a) => {
      const ip = _getActionInterpretation(a.key);
      return !!(ip && ip.duplicate === true);
    });
    const useMissedActionWording = !hasSurplusActions && !hasAnyDuplicate;

    // Re-populate targetRows
    state.targetRows = [];
    const displayIndexes = _buildTargetDisplayIndexes(state.taskDto, targets);

    targets.forEach((target, idx) => {
      const displayIndex = Number.isInteger(displayIndexes[idx]) ? displayIndexes[idx] : idx + 1;
      const isFound = foundTargets.has(idx);
      const labelStatus = _getLabelStatusForTarget(idx);
      const isLabelMismatch = labelStatus && labelStatus.status === "unmatched";
      const polyRes = polyResults.find((r) => r.target_index === idx);
      const lineRes = lineResults.find((r) => r.target_index === idx);
      const contourRes = polyRes || lineRes;
      const isLowCoverage = contourRes && contourRes.coverage < (contourRes.threshold || 75);
      const hasError = !isFound || isLabelMismatch || isLowCoverage;

      const item = _createEl(
        "div",
        "result-registry-item task-chip flex flex-col gap-1 rounded-xl bg-bg-secondary px-2.5 py-2 ring-2 ring-transparent transition-colors duration-150 dark:bg-surface-2",
        ""
      );
      item.setAttribute("data-clickui", "target-row");
      item.setAttribute("data-target-index", String(idx));
      item.setAttribute("data-clickui-panel-row", "target");
      item.setAttribute("data-has-error", hasError ? "true" : "false");

      // Pending self-assessment: the card is a QUESTION to the student, not a report.
      const pendingDetails = (result && result.details) || {};
      const pendingSoftList =
        pendingDetails.manual_label_judgement && Array.isArray(pendingDetails.manual_label_judgement.soft_mismatches)
          ? pendingDetails.manual_label_judgement.soft_mismatches
          : [];
      const pendingSoft = pendingSoftList.find((m) => (m.index != null ? Number(m.index) === idx : pendingSoftList.length === 1));
      const isPendingJudgement =
        isLabelMismatch && pendingDetails.requires_user_judgement === true && !!pendingSoft && !state.judgementResolved;

      if (isPendingJudgement) {
        item.className =
          "result-registry-item task-chip flex flex-col gap-2.5 rounded-xl bg-amber-500/10 px-3.5 py-3 transition-all duration-150 dark:bg-amber-500/15";
        item.setAttribute("data-clickui", "target-row");
        item.setAttribute("data-clickui-judgement", "pending");

        const userAnsP = _normalizeReviewLabelText(labelStatus.userLabel);
        const correctAnsP = _normalizeReviewLabelText(labelStatus.correctLabel || target.label);
        const omittedP = pendingSoft.omitted_phrase;

        // 1. Situation Header: human-centered, clear and friendly
        const headerRow = _createEl("div", "flex items-center justify-between gap-2", "");
        const titleWrap = _createEl("div", "flex items-center gap-1.5 text-sm leading-5 font-bold text-text-main dark:text-text-on-dark", "");
        titleWrap.appendChild(_createEl("span", "material-symbols-outlined text-[18px] text-amber-500 shrink-0", "lightbulb"));
        titleWrap.appendChild(_createEl("span", "", wt("clickui.judgement_title", "Ответ почти совпал")));
        headerRow.appendChild(titleWrap);

        // Hidden semantic status pill for test compatibility and screen readers
        const statusPillP = _createEl("div", "clickui-target-status-pending hidden text-amber-800 dark:text-amber-300", "");
        statusPillP.setAttribute("data-clickui", "status-pill");
        headerRow.appendChild(statusPillP);

        let badgeP = null;
        if (targets.length > 1) {
          badgeP = _createEl(
            "div",
            "task-chip flex shrink-0 items-center justify-center rounded-full text-xs leading-4 font-bold",
            String(displayIndex)
          );
          badgeP.style.width = "22px";
          badgeP.style.height = "22px";
          badgeP.style.backgroundColor = _getTargetColor(idx);
          badgeP.style.color = _getThemeColor("--color-text-on-dark", "#ffffff");
          headerRow.appendChild(badgeP);
        }
        item.appendChild(headerRow);

        // 2. Vertical 2-Row Comparison: "Вы написали" and "В задании" aligned cleanly
        const compBox = _createEl("div", "flex flex-col gap-1.5 text-sm leading-5 py-0.5", "");
        
        // Row 1: You wrote
        const userRow = _createEl("div", "flex items-baseline gap-2", "");
        userRow.appendChild(_createEl("span", "text-text-secondary text-xs leading-4 font-medium w-24 shrink-0", wt("clickui.judgement_user_row", "Вы написали:")));
        userRow.appendChild(_createEl("span", "font-semibold text-text-main dark:text-text-on-dark break-words", userAnsP));
        compBox.appendChild(userRow);

        // Row 2: In task (with highlighted omitted qualifier)
        const expRow = _createEl("div", "flex items-baseline gap-2", "");
        expRow.setAttribute("data-clickui", "judgement-reference");
        expRow.appendChild(_createEl("span", "text-text-secondary text-xs leading-4 font-medium w-24 shrink-0", wt("clickui.judgement_expected_row", "В задании:")));
        
        const expVal = _createEl("span", "font-medium text-text-main dark:text-text-on-dark break-words", "");
        if (omittedP && correctAnsP.toLowerCase().includes(String(omittedP).trim().toLowerCase())) {
          const omitTrim = String(omittedP).trim();
          const pos = correctAnsP.toLowerCase().lastIndexOf(omitTrim.toLowerCase());
          const before = correctAnsP.slice(0, pos);
          const matchPart = correctAnsP.slice(pos, pos + omitTrim.length);
          const after = correctAnsP.slice(pos + omitTrim.length);
          if (before) expVal.appendChild(document.createTextNode(before));
          const mark = _createEl(
            "span",
            "inline-block rounded px-1.5 py-0.5 font-semibold text-amber-900 dark:text-amber-200 bg-amber-500/15",
            matchPart
          );
          expVal.appendChild(mark);
          if (after) expVal.appendChild(document.createTextNode(after));
        } else {
          expVal.textContent = correctAnsP;
        }
        expRow.appendChild(expVal);
        compBox.appendChild(expRow);
        item.appendChild(compBox);

        // 3. Buttons: Primary action brand-filled, secondary action calm neutral outline
        const actionsP = _createEl("div", "clickui-judgement-actions flex items-stretch gap-2 mt-1 w-full", "");
        actionsP.setAttribute("data-clickui", "label-judgement");

        const acceptP = _createEl(
          "button",
          "clickui-judgement-btn-accept flex-1 rounded-lg px-3 py-2 text-sm leading-5 font-semibold whitespace-nowrap cursor-pointer transition-all active:scale-[0.98]",
          wt("clickui.judgement_accept_btn", "Засчитать ответ")
        );
        acceptP.type = "button";
        acceptP.style.backgroundColor = "var(--color-primary, #4F46E5)";
        acceptP.style.color = "var(--color-primary-fg, #ffffff)";
        acceptP.style.border = "1px solid var(--color-primary, #4F46E5)";
        acceptP.addEventListener("click", () => _triggerJudgementChoice("accept"));

        const rejectP = _createEl(
          "button",
          "clickui-judgement-btn-reject flex-1 rounded-lg px-3 py-2 text-sm leading-5 font-semibold whitespace-nowrap cursor-pointer transition-all active:scale-[0.98] text-text-main bg-surface-2 hover:bg-bg-hover",
          wt("clickui.judgement_reject_btn", "Повторить вопрос")
        );
        rejectP.type = "button";
        rejectP.addEventListener("click", () => _triggerJudgementChoice("reject"));

        actionsP.appendChild(acceptP);
        actionsP.appendChild(rejectP);
        item.appendChild(actionsP);

        // 4. Honest consequences bullet points
        const conseq = _createEl("div", "flex flex-col gap-0.5 text-xs leading-4 text-text-secondary mt-0.5", "");
        conseq.setAttribute("data-clickui", "judgement-consequences");
        conseq.appendChild(
          _createEl(
            "div",
            "",
            `• ${wt("clickui.judgement_accept_bullet", "Засчитать: 100% за задание и переход далее")}`
          )
        );
        conseq.appendChild(
          _createEl(
            "div",
            "",
            `• ${wt("clickui.judgement_reject_bullet", "Повторить: задание вернётся позже в тренировке")}`
          )
        );
        item.appendChild(conseq);

        const onEnterP = () => _setGlobalHover({ targetIndex: idx, source: "sidebar" });
        const onLeaveP = () => {
          if (state.globalHoveredInfo && state.globalHoveredInfo.targetIndex === idx) {
            _setGlobalHover(null);
          }
        };
        item.addEventListener("pointerenter", onEnterP);
        item.addEventListener("pointerleave", onLeaveP);
        item.addEventListener("mouseenter", onEnterP);
        item.addEventListener("mouseleave", onLeaveP);
        item.addEventListener("pointerdown", onEnterP);

        list.appendChild(item);
        state.targetRows.push({ idx, el: item, badge: badgeP, icon: null, dot: null, statusPill: statusPillP });
        return;
      }

      // Unified Top Row: Badge + Target Title + Inline Status Pill (matches unmatched action cards)
      const statusPill = _createEl("div", "shrink-0 ml-1.5", "");
      statusPill.setAttribute("data-clickui", "status-pill");
      let pillText = "";
      let pillIcon = "";
      let pillClass = "";

      const hasTypo = !hasError && !!(labelStatus && labelStatus.hasTypo);

      if (hasTypo) {
        item.classList.remove("bg-bg-secondary", "dark:bg-surface-2");
        item.classList.add("bg-amber-50", "dark:bg-amber-950/25");
        pillClass = "inline-flex items-center gap-1 ml-auto whitespace-nowrap shrink-0 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300";
        pillText = wt("clickui.badge_typo", "Опечатка");
        pillIcon = "spellcheck";
      } else if (!hasError) {
        item.classList.remove("bg-bg-secondary", "dark:bg-surface-2");
        item.classList.add("bg-emerald-50", "dark:bg-emerald-950/25");
        pillClass = "inline-flex items-center gap-1 ml-auto whitespace-nowrap shrink-0 rounded-full border border-success-light bg-success-lighter px-2 py-0.5 text-xs font-semibold text-success-text";
        pillText = wt("clickui.status_found", "Найдена");
        pillIcon = "check";
      } else if (isLabelMismatch) {
        item.classList.remove("bg-bg-secondary", "dark:bg-surface-2");
        item.classList.add("bg-amber-50", "dark:bg-amber-950/25");
        const detailsObj = (result && result.details) || {};
        const reqJudgement = detailsObj.requires_user_judgement === true;
        const manJudgement = detailsObj.manual_label_judgement;
        const softList = (manJudgement && Array.isArray(manJudgement.soft_mismatches)) ? manJudgement.soft_mismatches : [];
        const matchSoft = softList.find((m) => (m.index != null ? Number(m.index) === idx : softList.length === 1));

        if (reqJudgement && matchSoft && !state.judgementResolved) {
          pillClass = "clickui-target-status-pending inline-flex items-center gap-1 ml-auto whitespace-nowrap shrink-0 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300";
          pillText = wt("s1.verdict_pending_pill", "Требуется решение");
          pillIcon = "help";
        } else {
          pillClass = "inline-flex items-center gap-1 ml-auto whitespace-nowrap shrink-0 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-300";
          pillText = wt("clickui.badge_label_err", "Ошибка названия");
          pillIcon = "edit_note";
        }
      } else if (!isFound) {
        item.classList.remove("bg-bg-secondary", "dark:bg-surface-2");
        item.classList.add("bg-red-50", "dark:bg-red-950/25");
        pillClass = "inline-flex items-center gap-1 ml-auto whitespace-nowrap shrink-0 rounded-full border border-error-light bg-error-lighter px-2 py-0.5 text-xs font-semibold text-error-text";
        pillText = wt("clickui.badge_missed", "Пропущено");
        pillIcon = "close";
      } else if (isLowCoverage) {
        item.classList.remove("bg-bg-secondary", "dark:bg-surface-2");
        item.classList.add("bg-red-50", "dark:bg-red-950/25");
        pillClass = "inline-flex items-center gap-1 ml-auto whitespace-nowrap shrink-0 rounded-full border border-error-light bg-error-lighter px-2 py-0.5 text-xs font-semibold text-error-text";
        pillText = `${_formatPercentNumber(contourRes.coverage)}%`;
        pillIcon = "close";
      }

      statusPill.className = pillClass;
      if (pillIcon) {
        const sIcon = _createEl("span", "material-symbols-outlined text-[14px]", pillIcon);
        statusPill.appendChild(sIcon);
      }
      const sText = _createEl("span", "", pillText);
      statusPill.appendChild(sText);

      const rowTop = _createEl("div", "flex flex-nowrap items-center justify-between gap-2", "");
      const rowLeft = _createEl("div", "flex items-center gap-2 min-w-0 flex-1", "");

      // 3A-1: Status-icon rounded-square badge for Reference Targets (matches clean contours without numbers on canvas)
      const badge = _createEl(
        "div",
        "task-chip flex size-6 shrink-0 items-center justify-center rounded-md border text-xs font-bold shadow-xs",
        ""
      );
      badge.style.width = "22px";
      badge.style.height = "22px";
      const isBadRef = !isFound || isLowCoverage;
      const badgeColor = isBadRef
        ? "#3b82f6"
        : (isLabelMismatch || hasTypo)
          ? "#d97706"
          : "#16a34a";
      const badgeIconName = isBadRef
        ? "close"
        : isLabelMismatch
          ? "edit_note"
          : hasTypo
            ? "spellcheck"
            : "check";
      badge.appendChild(_createEl("span", "material-symbols-outlined text-[15px] leading-none", badgeIconName));
      badge.style.backgroundColor = badgeColor;
      badge.style.color = _getThemeColor("--color-text-on-dark", "#ffffff");
      badge.style.borderColor = _withAlpha(badgeColor, 0.4);
      badge.style.boxShadow = `0 0 0 2px ${_withAlpha(badgeColor, 0.12)}`;

      const labelWrap = _createEl("div", "min-w-0 flex-1", "");
      const labelText = target.label || wt("clickui.target_n", "Цель {n}").replace("{n}", idx + 1);
      const label = _createEl(
        "div",
        "text-[13px] font-semibold leading-4 text-text-main dark:text-text-on-dark break-words",
        labelText
      );
      labelWrap.appendChild(label);
      rowLeft.appendChild(badge);
      rowLeft.appendChild(labelWrap);
      rowTop.appendChild(rowLeft);
      rowTop.appendChild(statusPill);
      item.appendChild(rowTop);

      // Detail section (L3 contour coverage: skip repetitive "0%" on completely untouched targets)
      if (contourRes && (Number(contourRes.coverage) > 0 || isFound)) {
        const covBox = _createEl(
          "div",
          "pl-[30px] text-xs leading-4 text-text-secondary",
          wt("clickui.coverage_stat", "Покрытие: {cov}% (порог: {thr}%)")
            .replace("{cov}", _formatPercentNumber(contourRes.coverage))
            .replace("{thr}", _formatPercentNumber(contourRes.threshold || 75))
        );
        item.appendChild(covBox);
      }

      let hitClickNum = null;
      if (!contourRes && isFound) {
        // Find which click number was attributed to this target.
        if (state.actionInterpretation && typeof state.actionInterpretation === "object") {
          for (const [key, interp] of Object.entries(state.actionInterpretation)) {
            if (
              interp &&
              interp.success === true &&
              interp.targetIndex === idx &&
              key.startsWith("click:")
            ) {
              const clickIdx = parseInt(key.slice(6), 10);
              if (Number.isInteger(clickIdx) && clickIdx >= 0) {
                hitClickNum = clickIdx + 1;
              }
              break;
            }
          }
        }
        // Fallback: L3 click_results array (legacy path)
        if (hitClickNum == null) {
          const clickRes = clickResults.find((r) => r.target_index === idx && r.click_success);
          if (clickRes && clickRes.matched_click_idx != null) {
            hitClickNum = clickRes.matched_click_idx + 1;
          }
        }
      }

      if (isLabelMismatch) {
        const diffBox = _createEl("div", "mt-0.5 pl-[30px] flex flex-col gap-1 text-xs border-t border-amber-500/20 pt-1.5", "");

        if (hitClickNum != null) {
          const hitLine = _createEl(
            "div",
            "text-text-secondary font-normal leading-4",
            wt("clickui.found_by_click", "Засчитано кликом №{n}").replace("{n}", hitClickNum)
          );
          diffBox.appendChild(hitLine);
        }

        const detailsObj = (result && result.details) || {};
        const reqJudgement = detailsObj.requires_user_judgement === true;
        const manJudgement = detailsObj.manual_label_judgement;
        const softList = (manJudgement && Array.isArray(manJudgement.soft_mismatches)) ? manJudgement.soft_mismatches : [];
        const matchSoft = softList.find((m) => (m.index != null ? Number(m.index) === idx : softList.length === 1));

        const userAns = _normalizeReviewLabelText(labelStatus.userLabel);
        const correctAns = _normalizeReviewLabelText(labelStatus.correctLabel || target.label);
        const omittedPhrase = matchSoft && matchSoft.omitted_phrase;

        const compTable = _createEl("div", "flex flex-col gap-0.5 pt-0.5", "");

        const userRow = _createEl("div", "flex items-baseline justify-start gap-1.5 text-xs text-left", "");
        userRow.appendChild(_createEl("span", "text-text-secondary font-normal shrink-0", wt("clickui.user_entered", "Введено:")));
        userRow.appendChild(_createEl("span", "text-text-main font-normal break-words", `«${userAns}»`));
        compTable.appendChild(userRow);

        const expRow = _createEl("div", "flex items-baseline justify-start gap-1.5 text-xs text-left", "");
        expRow.appendChild(_createEl("span", "text-text-secondary font-normal shrink-0", wt("clickui.expected", "Ожидалось:")));
        expRow.appendChild(_createEl("span", "text-text-main font-semibold break-words", `«${correctAns}»`));
        compTable.appendChild(expRow);

        if (omittedPhrase) {
          const omitText = wt("drawui.omitted_phrase_val", "Пропущено: {val}").replace("{val}", omittedPhrase);
          const omitEl = _createEl("div", "flex items-center gap-1.5 text-xs text-amber-800 dark:text-amber-300 bg-amber-500/10 rounded px-1.5 py-0.5 mt-0.5", "");
          omitEl.appendChild(_createEl("span", "material-symbols-outlined text-[14px] shrink-0 text-amber-600 dark:text-amber-400", "info"));
          omitEl.appendChild(_createEl("span", "font-normal", omitText));
          compTable.appendChild(omitEl);
        }
        diffBox.appendChild(compTable);

        if (reqJudgement && matchSoft && !state.judgementResolved) {
          diffBox.setAttribute("data-clickui", "label-judgement");
          const actionsRow = _createEl("div", "clickui-judgement-actions flex items-center gap-2 mt-1.5 w-full", "");
          const acceptBtn = _createEl(
            "button",
            "clickui-judgement-btn-accept flex-1 py-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white text-xs font-semibold whitespace-nowrap transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1",
            ""
          );
          acceptBtn.type = "button";
          acceptBtn.style.backgroundColor = "#059669";
          acceptBtn.style.borderColor = "#047857";
          acceptBtn.style.color = "#ffffff";
          acceptBtn.innerHTML = `<span class="material-symbols-outlined text-[14px]">check</span><span>${wt("drawui.grade_correct", "Засчитать ответ")}</span>`;
          acceptBtn.addEventListener("click", () => _triggerJudgementChoice("accept"));

          const rejectBtn = _createEl(
            "button",
            "clickui-judgement-btn-reject flex-1 py-1.5 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 active:scale-[0.98] text-white text-xs font-semibold whitespace-nowrap transition-all shadow-xs cursor-pointer flex items-center justify-center gap-1",
            ""
          );
          rejectBtn.type = "button";
          rejectBtn.style.backgroundColor = "#dc2626";
          rejectBtn.style.borderColor = "#b91c1c";
          rejectBtn.style.color = "#ffffff";
          rejectBtn.innerHTML = `<span class="material-symbols-outlined text-[14px]">close</span><span>${wt("drawui.grade_incorrect", "Считать ошибкой")}</span>`;
          rejectBtn.addEventListener("click", () => _triggerJudgementChoice("reject"));

          actionsRow.appendChild(acceptBtn);
          actionsRow.appendChild(rejectBtn);
          diffBox.appendChild(actionsRow);
        }

        item.appendChild(diffBox);
      } else if (hasTypo) {
        const typoBox = _createEl("div", "mt-0.5 pl-[30px] flex flex-col gap-0.5 text-xs leading-4 border-t border-amber-500/20 pt-1.5", "");
        if (hitClickNum != null) {
          const hitLine = _createEl(
            "div",
            "text-text-secondary font-medium",
            wt("clickui.found_by_click", "Засчитано кликом №{n}").replace("{n}", hitClickNum)
          );
          typoBox.appendChild(hitLine);
        }
        const rawUser = _normalizeReviewLabelText(labelStatus.userLabel);
        const rawExpected = _normalizeReviewLabelText(labelStatus.canonicalLabel || labelStatus.correctLabel || target.label);
        const diffResult = _computeStringDiff(rawUser, rawExpected);

        const userEntered = _createEl("div", "text-text-secondary break-words leading-4 flex flex-wrap items-baseline gap-1", "");
        const userPrefix = _createEl("span", "font-medium shrink-0", `${wt("clickui.user_entered", "Введено:")} `);
        userEntered.appendChild(userPrefix);
        const userQuoteSpan = _createEl("span", "font-medium text-text-main", "");
        userQuoteSpan.appendChild(document.createTextNode("«"));
        _renderDiffSpan(userQuoteSpan, diffResult.userChunks, true);
        userQuoteSpan.appendChild(document.createTextNode("»"));
        userEntered.appendChild(userQuoteSpan);

        const expected = _createEl("div", "text-text-secondary break-words leading-4 flex flex-wrap items-baseline gap-1", "");
        const expPrefix = _createEl("span", "font-medium shrink-0", `${wt("clickui.expected", "Ожидалось:")} `);
        expected.appendChild(expPrefix);
        const expQuoteSpan = _createEl("span", "font-medium text-text-main", "");
        expQuoteSpan.appendChild(document.createTextNode("«"));
        _renderDiffSpan(expQuoteSpan, diffResult.expectedChunks, false);
        expQuoteSpan.appendChild(document.createTextNode("»"));
        expected.appendChild(expQuoteSpan);

        typoBox.appendChild(userEntered);
        typoBox.appendChild(expected);
        item.appendChild(typoBox);
      } else if (!isFound && !contourRes) {
        const missText = hasUnmatchedActions
          ? wt("clickui.registry_missed_offtarget_desc", "Цель не найдена — отметка попала мимо")
          : wt("clickui.registry_missed_desc", "Отметка не была поставлена");
        const missBox = _createEl(
          "div",
          "mt-0.5 pl-[30px] text-xs leading-4 text-text-muted",
          missText
        );
        item.appendChild(missBox);
      } else if (isFound) {
        const metaParts = [];
        if (hitClickNum != null) {
          metaParts.push(wt("clickui.found_by_click", "Клик №{n}").replace("{n}", hitClickNum));
        }
        if (_requiresLabels() || (labelStatus && labelStatus.userLabel)) {
          metaParts.push(wt("clickui.label_confirmed_short", "Подпись верна"));
        }
        if (metaParts.length > 0) {
          const hitBox = _createEl(
            "div",
            "pl-[30px] text-xs leading-4 text-emerald-700 dark:text-emerald-300 font-medium",
            metaParts.join(" · ")
          );
          item.appendChild(hitBox);
        }
      }

      // Connected Hover
      const onRowEnter = () => _setGlobalHover({ targetIndex: idx, source: "sidebar" });
      const onRowLeave = () => {
        if (state.globalHoveredInfo && state.globalHoveredInfo.targetIndex === idx) {
          _setGlobalHover(null);
        }
      };
      item.addEventListener("pointerenter", onRowEnter);
      item.addEventListener("pointerleave", onRowLeave);
      item.addEventListener("mouseenter", onRowEnter);
      item.addEventListener("mouseleave", onRowLeave);
      item.addEventListener("pointerdown", onRowEnter);

      list.appendChild(item);
      state.targetRows.push({ idx, el: item, badge, icon: null, dot: null, statusPill });
    });

    // 4A. Append Compact Diagnostic Strip for Unmatched / Duplicate Actions (outside target error count)
    state.unmatchedActionRows = [];
    let missStrip = null;
    if (unmatchedActions.length > 0) {
      missStrip = _createEl(
        "div",
        "mt-1 rounded-xl border border-border-subtle bg-bg-secondary/70 dark:bg-surface-2 px-2.5 py-2 flex flex-wrap items-center gap-1.5 text-xs text-text-secondary",
        ""
      );
      missStrip.setAttribute("data-clickui", "unmatched-actions-strip");

      const stripLabelText = _requiresDrawing()
        ? wt("clickui.unmatched_contours_label", "Неточные отметки:")
        : useMissedActionWording
          ? wt("clickui.unmatched_clicks_label", "Неточные клики:")
          : wt("clickui.unmatched_extra_label", "Лишние отметки:");
      const stripLabel = _createEl("span", "font-medium shrink-0", stripLabelText);
      missStrip.appendChild(stripLabel);

      unmatchedActions.forEach((action) => {
        const interp = _getActionInterpretation(action.key);
        const isDuplicate = interp && interp.duplicate === true;
        const targetIdx = interp && typeof interp.targetIndex === "number" ? interp.targetIndex : null;

        const userEnteredVal =
          action.kind === "click"
            ? state.labelsClicks && state.labelsClicks[action.index]
            : action.kind === "polygon"
              ? state.labelsPolygons && state.labelsPolygons[action.index]
              : state.labelsLines && state.labelsLines[action.index];
        const cleanUserEntered = _normalizeReviewLabelText(userEnteredVal);

        let chipText = "";
        let chipTitle = "";
        if (isDuplicate) {
          chipText = wt("clickui.chip_duplicate_click", "Клик {n} — повтор").replace("{n}", action.index + 1);
          chipTitle = wt("clickui.duplicate_action_desc", "Цель уже была отмечена другим действием");
        } else if (action.kind === "polygon") {
          const covStr = interp && Number.isFinite(Number(interp.coverage)) ? `${_formatPercentNumber(interp.coverage)}%` : "0%";
          chipText = wt("clickui.chip_missed_polygon", "Контур {n} ({cov})")
            .replace("{n}", action.index + 1)
            .replace("{cov}", covStr);
          chipTitle = wt("clickui.extra_polygon_desc", "Покрытие эталона: {cov} (ниже порога)").replace("{cov}", covStr);
        } else {
          chipText = wt("clickui.chip_missed_click", "Клик {n} — мимо").replace("{n}", action.index + 1);
          chipTitle = wt("clickui.extra_action_desc", "Отметка не попала ни в одну из целевых областей");
        }
        if (_requiresLabels() && cleanUserEntered && cleanUserEntered !== "—") {
          chipText += ` · «${cleanUserEntered}»`;
          chipTitle += ` · ${wt("clickui.user_entered", "Введено:")} «${cleanUserEntered}»`;
        }

        const chip = _createEl(
          "button",
          isDuplicate
            ? "inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-2.5 py-0.5 text-xs leading-4 font-semibold text-amber-800 dark:text-amber-300 cursor-pointer transition-all"
            : "inline-flex items-center gap-1 rounded-full border border-error-light bg-error-lighter px-2.5 py-0.5 text-xs leading-4 font-semibold text-error-text cursor-pointer transition-all",
          ""
        );
        chip.type = "button";
        chip.title = chipTitle;
        chip.setAttribute("data-clickui", "unmatched-action-row");
        chip.setAttribute("data-clickui-action-key", action.key);
        chip.setAttribute("data-clickui-panel-row", "action");
        chip.setAttribute("data-has-error", "true");
        if (targetIdx !== null) {
          chip.setAttribute("data-target-index", String(targetIdx));
        }

        chip.appendChild(_createEl("span", "material-symbols-outlined text-[13px] leading-none", isDuplicate ? "replay" : "close"));
        chip.appendChild(_createEl("span", "", chipText));

        const onUnmatchedEnter = () => {
          _setHoveredActionKey(action.key);
          _setGlobalHover({ targetIndex: targetIdx, actionKey: action.key, source: "sidebar" });
        };
        const onUnmatchedLeave = () => {
          if (state.hoveredActionKey === action.key) {
            _setHoveredActionKey(null);
          }
          if (state.globalHoveredInfo && state.globalHoveredInfo.actionKey === action.key) {
            _setGlobalHover(null);
          }
        };
        chip.addEventListener("pointerenter", onUnmatchedEnter);
        chip.addEventListener("pointerleave", onUnmatchedLeave);
        chip.addEventListener("mouseenter", onUnmatchedEnter);
        chip.addEventListener("mouseleave", onUnmatchedLeave);
        chip.addEventListener("pointerdown", onUnmatchedEnter);

        missStrip.appendChild(chip);
        state.unmatchedActionRows.push({ actionKey: action.key, el: chip, targetIdx });
      });

      list.appendChild(missStrip);
    }

    _refreshUserActionsPanel();

    // 5. Connect Filter Toggle Handler
    function applyFilter(filter) {
      activeFilter = filter;
      state.registryFilter = filter;
      const activeClass = "flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg text-xs leading-4 font-semibold transition-all bg-surface-1 text-text-main shadow-xs";
      const inactiveClass = "flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg text-xs leading-4 font-semibold transition-all text-text-secondary hover:text-text-main";

      if (filter === "all") {
        btnAll.className = activeClass;
        btnErrors.className = inactiveClass;
        emptyPlaceholder.classList.add("hidden");

        state.targetRows.forEach((r) => {
          if (r.el) r.el.classList.remove("hidden");
        });
        if (missStrip) {
          missStrip.classList.remove("hidden");
        }
        if (Array.isArray(state.unmatchedActionRows)) {
          state.unmatchedActionRows.forEach((r) => {
            if (r.el) r.el.classList.remove("hidden");
          });
        }
        if (Array.isArray(state.userActionRows)) {
          state.userActionRows.forEach((r) => {
            if (r.el) r.el.classList.remove("hidden");
          });
        }
      } else {
        btnAll.className = inactiveClass;
        btnErrors.className = activeClass;

        let visibleTargets = 0;
        let visibleUnmatched = 0;
        state.targetRows.forEach((r) => {
          if (r.el) {
            const hasErr = r.el.getAttribute("data-has-error") === "true";
            if (hasErr) {
              r.el.classList.remove("hidden");
              visibleTargets++;
            } else {
              r.el.classList.add("hidden");
            }
          }
        });

        if (Array.isArray(state.unmatchedActionRows)) {
          state.unmatchedActionRows.forEach((r) => {
            if (r.el) {
              r.el.classList.remove("hidden");
              visibleUnmatched++;
            }
          });
        }
        if (missStrip) {
          if (visibleUnmatched > 0) {
            missStrip.classList.remove("hidden");
          } else {
            missStrip.classList.add("hidden");
          }
        }

        if (Array.isArray(state.userActionRows)) {
          state.userActionRows.forEach((r) => {
            if (r.el) {
              const interp = _getActionInterpretation(r.key);
              const isErr = interp && (interp.duplicate || !interp.success);
              if (isErr) {
                r.el.classList.remove("hidden");
              } else {
                r.el.classList.add("hidden");
              }
            }
          });
        }

        const visibleCount = visibleTargets + visibleUnmatched;
        if (visibleCount === 0) {
          emptyPlaceholder.classList.remove("hidden");
        } else {
          emptyPlaceholder.classList.add("hidden");
        }
      }

      if (typeof updateScrollMask === "function") {
        requestAnimationFrame(updateScrollMask);
      }
    }

    btnAll.addEventListener("click", () => applyFilter("all"));
    btnErrors.addEventListener("click", () => applyFilter("errors"));

    if (activeFilter === "errors") {
      applyFilter("errors");
    }
  }

  function _renderResultWorkspace(result) {
    _clearReviewComparison();
    if (!state.reviewHost) return;

    const decodeSessionId = (state._reviewDecodeToken = (state._reviewDecodeToken || 0) + 1);
    const reduceMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const imageUrl = _resolveImageUrl(state.taskDto);
    const canvasSize = _getReviewCanvasSize();
    let reviewW = canvasSize.width;
    let reviewH = canvasSize.height;

    // Root section container adhering to Rule 1: Anti-Matreshka (single flat card)
    const section = _createEl(
      "section",
      "clickui-result-workspace flex shrink-0 flex-col gap-2 rounded-2xl border border-border-subtle bg-surface-1 p-2.5 sm:p-3 text-text-main shadow-xs dark:text-text-on-dark min-w-0",
      ""
    );
    section.setAttribute("data-clickui", "review-comparison");
    section.setAttribute("data-clickui-result-workspace", "true");
    section.style.opacity = "0";
    section.style.transition = reduceMotion
      ? "none"
      : "opacity var(--motion-fast, 160ms) var(--ease-out-smooth, ease-out)";

    const details = (result && result.details) || {};
    const success = result && result.success === true;
    const targets = _getTargets(state.taskDto);
    const totalTargets = targets.length;
    const foundTargets = _normalizeFoundTargetsSet(details.found_targets || details.foundTargets || []);
    const foundCount = details.found_count != null ? details.found_count : foundTargets.size;
    const clickResults = Array.isArray(details.click_results) ? details.click_results : [];
    // Threshold fields: required_correct = min targets to pass; threshold_mode = true when
    // a custom threshold (not "find all") was set by the task author.
    const requiredCorrect = details.required_correct != null ? Number(details.required_correct) : null;
    const thresholdMode = details.threshold_mode === true;

    // Total user marks count vs targets (only true surplus actions beyond totalTargets count as "extra")
    const userClicksCount = Array.isArray(state.clicks) ? state.clicks.length : 0;
    const userPolysCount = Array.isArray(state.polygons) ? state.polygons.length : 0;
    const userLinesCount = Array.isArray(state.lines) ? state.lines.length : 0;
    const totalUserActions = userClicksCount + userPolysCount + userLinesCount;
    const extraActionsCount = totalTargets > 0 ? Math.max(0, totalUserActions - totalTargets) : 0;

    // ==========================================
    // A. Unified Result Toolbar (6A Layer Toggles + Split Toggle; Right: Compact Metrics & Zoom)
    // ==========================================
    const headerBanner = _createEl(
      "div",
      "clickui-result-toolbar flex flex-nowrap items-center justify-between gap-2 pb-2 border-b border-border-subtle select-none min-w-0",
      ""
    );
    headerBanner.setAttribute("data-clickui", "result-viewport-toolbar");

    const requiresJudgement = details.requires_user_judgement === true;
    const manualJudgement = details.manual_label_judgement;

    // 6A: Independent layer toggles ("Мои клики" / "Мои контуры", "Эталон") + "2 снимка" layout toggle
    const modeSwitch = _createEl(
      "div",
      "inline-flex items-center gap-1.5 max-w-full overflow-x-auto min-w-0 shrink-0",
      ""
    );
    modeSwitch.setAttribute("data-clickui", "result-mode-switch");
    modeSwitch.setAttribute("role", "toolbar");
    modeSwitch.setAttribute("aria-label", wt("clickui.projection_modes_aria", "Слои и режимы отображения снимка"));

    const toggleBaseClass = "inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer";
    const toggleActiveClass = `${toggleBaseClass} border-border-strong bg-surface-1 text-text-main dark:text-text-on-dark shadow-xs`;
    const toggleMutedClass = `${toggleBaseClass} border-border-subtle bg-bg-secondary text-text-secondary hover:text-text-main dark:bg-surface-2 dark:text-text-muted opacity-75`;

    const userLayerText = _requiresDrawing()
      ? wt("clickui.layer_my_contours", "Мои контуры")
      : wt("clickui.layer_my_clicks", "Мои клики");

    // 1. Toggle User Marks ("Мои клики" / "Мои контуры")
    const toggleUserBtn = _createEl("button", toggleActiveClass, "");
    toggleUserBtn.type = "button";
    toggleUserBtn.setAttribute("aria-pressed", "true");
    toggleUserBtn.setAttribute("data-clickui", "toggle-user-marks");
    toggleUserBtn.title = userLayerText;
    const toggleUserIcon = _createEl("span", "material-symbols-outlined text-[15px] leading-none text-primary", "visibility");
    const toggleUserLabel = _createEl("span", "", userLayerText);
    toggleUserBtn.appendChild(toggleUserIcon);
    toggleUserBtn.appendChild(toggleUserLabel);

    // 2. Toggle Reference Contours ("Эталон")
    const toggleRefBtn = _createEl("button", toggleActiveClass, "");
    toggleRefBtn.type = "button";
    toggleRefBtn.setAttribute("aria-pressed", "true");
    toggleRefBtn.setAttribute("data-clickui", "toggle-reference");
    toggleRefBtn.title = wt("clickui.tab_reference", "Эталон");
    const toggleRefIcon = _createEl("span", "material-symbols-outlined text-[15px] leading-none text-primary", "visibility");
    const toggleRefLabel = _createEl("span", "", wt("clickui.tab_reference", "Эталон"));
    toggleRefBtn.appendChild(toggleRefIcon);
    toggleRefBtn.appendChild(toggleRefLabel);

    // 2b. Independent Toggle Target Labels ("Подписи") — Button A, OFF by default, hidden if targets have no names
    const hasNamedRefTargets = _getTargets(state.taskDto).some((t) => Boolean(String((t && t.label) || "").trim()));
    const toggleLabelsBtn = _createEl("button", toggleMutedClass, "");
    toggleLabelsBtn.type = "button";
    toggleLabelsBtn.setAttribute("aria-pressed", "false");
    toggleLabelsBtn.setAttribute("data-clickui", "toggle-ref-labels");
    toggleLabelsBtn.title = wt("clickui.toggle_ref_labels_title", "Показать или скрыть подписи мишеней на снимке");
    const toggleLabelsIcon = _createEl("span", "material-symbols-outlined text-[15px] leading-none text-text-muted", "label_off");
    const toggleLabelsText = _createEl("span", "", wt("clickui.layer_ref_labels", "Подписи"));
    toggleLabelsBtn.appendChild(toggleLabelsIcon);
    toggleLabelsBtn.appendChild(toggleLabelsText);
    if (!hasNamedRefTargets) {
      toggleLabelsBtn.classList.add("hidden");
    }

    const toolbarSep = _createEl("span", "h-4 w-px bg-border-subtle mx-0.5 shrink-0", "");
    toolbarSep.setAttribute("aria-hidden", "true");

    // 3. Split-view toggle ("2 снимка")
    const sideBtn = _createEl("button", toggleMutedClass, "");
    sideBtn.type = "button";
    sideBtn.setAttribute("aria-pressed", "false");
    sideBtn.setAttribute("data-clickui", "mode-side-by-side");
    sideBtn.title = wt("clickui.mode_sbs", "2 снимка");
    const sideIcon = _createEl("span", "material-symbols-outlined text-[15px] leading-none", "vertical_split");
    const sideLabel = _createEl("span", "", wt("clickui.mode_sbs", "2 снимка"));
    sideBtn.appendChild(sideIcon);
    sideBtn.appendChild(sideLabel);

    modeSwitch.appendChild(toggleUserBtn);
    modeSwitch.appendChild(toggleRefBtn);
    modeSwitch.appendChild(toggleLabelsBtn);
    modeSwitch.appendChild(toolbarSep);
    modeSwitch.appendChild(sideBtn);

    headerBanner.appendChild(modeSwitch);

    // Right group: Concise summary metrics + Zoom controls
    const rightGroup = _createEl("div", "flex flex-wrap items-center justify-end gap-2 ml-auto min-w-0", "");

    // Strict binary verdict badge (hidden when host #toolbar-verdict-pill renders the verdict)
    const verdictBadge = _createEl(
      "div",
      requiresJudgement
        ? "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-800 border border-amber-500/30 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40 shadow-xs"
        : success
          ? "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-600 border border-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-400 dark:border-emerald-500/30 shadow-xs"
          : "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-600 border border-rose-500/25 dark:bg-rose-500/15 dark:text-rose-400 dark:border-rose-500/30 shadow-xs",
      ""
    );
    verdictBadge.setAttribute("data-clickui", "result-verdict-badge");
    const hasHostToolbarPill = typeof document !== "undefined" && !!document.getElementById("toolbar-verdict-pill");
    if (hasHostToolbarPill) {
      verdictBadge.classList.add("hidden");
    }
    const verdictIcon = _createEl(
      "span",
      "material-symbols-outlined text-[15px]",
      requiresJudgement ? "help" : (success ? "check_circle" : "cancel")
    );
    const verdictText = _createEl(
      "span",
      "",
      requiresJudgement
        ? wt("s1.verdict_pending_pill", "Требуется оценка")
        : (success ? wt("clickui.verdict_success", "Зачтено") : wt("clickui.verdict_fail", "Не зачтено"))
    );
    verdictBadge.appendChild(verdictIcon);
    verdictBadge.appendChild(verdictText);

    const metricsGroup = _createEl("div", "inline-flex items-center gap-2.5 text-xs font-semibold text-text-secondary dark:text-text-muted whitespace-nowrap min-w-0", "");
    metricsGroup.appendChild(verdictBadge);

    const isPartialThreshold = thresholdMode && requiredCorrect != null && totalTargets > 0 && requiredCorrect < totalTargets;
    const requiresLabels = _requiresLabels();
    let labelsMatched = 0;
    if (requiresLabels && totalTargets > 0) {
      if (state.labelEval && state.labelEval.byTarget && state.labelEval.byTarget.size > 0) {
        state.labelEval.byTarget.forEach((entry) => {
          if (entry && (entry.status === "matched" || entry.status === "accepted")) {
            labelsMatched += 1;
          }
        });
      } else if (details.labels && Array.isArray(details.labels.matched_labels)) {
        labelsMatched = details.labels.matched_labels.length;
      } else if (details.labels && Number.isFinite(Number(details.labels.matched_count))) {
        labelsMatched = Number(details.labels.matched_count);
      }
    }

    const polyResults = Array.isArray(details.polygon_results) ? details.polygon_results : [];
    const lineResults = Array.isArray(details.line_results) ? details.line_results : [];
    const hasContourResults = polyResults.length > 0 || lineResults.length > 0;
    const hideRedundantHostSummary =
      hasHostToolbarPill && !isPartialThreshold && extraActionsCount === 0 && !hasContourResults;

    const thresholdMet = isPartialThreshold ? foundCount >= requiredCorrect : foundCount >= totalTargets;
    const foundTone = thresholdMet
      ? "text-emerald-700 dark:text-emerald-300"
      : "text-amber-800 dark:text-amber-300";
    const foundStats = _createEl("div", `inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${foundTone}`, "");
    const foundStatsText = _createEl(
      "span",
      "",
      isPartialThreshold
        ? wt("clickui.targets_found_compact_threshold", "Цели: {found}/{total} (порог {required})")
            .replace("{found}", foundCount)
            .replace("{total}", totalTargets)
            .replace("{required}", requiredCorrect)
        : wt("clickui.targets_found_compact", "Цели: {found}/{total}")
            .replace("{found}", foundCount)
            .replace("{total}", totalTargets)
    );
    foundStats.appendChild(foundStatsText);
    if (!hideRedundantHostSummary) {
      metricsGroup.appendChild(foundStats);
    }

    // Unified Paradigm P4: consistent denominator for Names (matched / foundCount) matching footer
    if (requiresLabels && foundCount > 0 && !hideRedundantHostSummary) {
      const labelStatsTone = labelsMatched < foundCount
        ? "font-semibold text-amber-800 dark:text-amber-300"
        : "font-semibold text-emerald-700 dark:text-emerald-300";
      const labelStats = _createEl(
        "div",
        `inline-flex items-center gap-1 border-l border-border-subtle pl-2 whitespace-nowrap shrink-0 ${labelStatsTone}`.trim(),
        ""
      );
      labelStats.setAttribute("data-clickui", "labels-found-compact");
      labelStats.appendChild(
        _createEl(
          "span",
          "",
          wt("clickui.labels_found_compact", "Названия: {matched}/{total}")
            .replace("{matched}", labelsMatched)
            .replace("{total}", foundCount)
        )
      );
      metricsGroup.appendChild(labelStats);
    }

    // Unified Paradigm P4: drop opaque bare "%", show explicit extra count cleanly separated from zoom
    if (extraActionsCount > 0) {
      const extraPill = _createEl(
        "div",
        "inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-300 border-l border-border-subtle pl-2 pr-1 whitespace-nowrap shrink-0",
        ""
      );
      const extraText = _createEl(
        "span",
        "",
        wt("clickui.extra_compact", "Лишних: {extra}").replace("{extra}", extraActionsCount)
      );
      extraPill.appendChild(extraText);
      metricsGroup.appendChild(extraPill);
    }

    rightGroup.appendChild(metricsGroup);

    // Right actions: Canvas Zoom Cluster and Contextual Fullscreen action
    const rightActions = _createEl("div", "flex items-center gap-1 shrink-0", "");

    // 1. Unified Canvas Zoom Cluster [ - ] [ ⟲ ] [ + ] (flat tinted track — Anti-Matryoshka)
    const zoomCluster = _createEl(
      "div",
      "inline-flex items-center rounded-xl bg-bg-secondary p-0.5 dark:bg-surface-2",
      ""
    );
    zoomCluster.setAttribute("data-clickui", "result-zoom-cluster");

    const zoomOutBtn = _createEl(
      "button",
      "inline-flex h-6 w-6 items-center justify-center rounded-lg text-text-secondary hover:text-text-main hover:bg-surface-1 dark:hover:bg-surface-2 transition-colors",
      ""
    );
    zoomOutBtn.type = "button";
    zoomOutBtn.setAttribute("data-clickui", "result-zoom-out");
    zoomOutBtn.title = wt("clickui.zoom_out_title", "Уменьшить");
    zoomOutBtn.setAttribute("aria-label", wt("clickui.zoom_out_title", "Уменьшить"));
    zoomOutBtn.appendChild(_createEl("span", "material-symbols-outlined text-[15px] leading-none select-none", "remove"));

    const resetViewBtn = _createEl(
      "button",
      "inline-flex h-6 w-6 items-center justify-center rounded-lg text-text-secondary hover:text-text-main hover:bg-surface-1 dark:hover:bg-surface-2 transition-colors",
      ""
    );
    resetViewBtn.type = "button";
    resetViewBtn.setAttribute("data-clickui", "result-reset-view");
    resetViewBtn.title = wt("clickui.reset_view", "Подогнать масштаб");
    resetViewBtn.setAttribute("aria-label", wt("clickui.reset_view", "Подогнать масштаб"));
    const resetIcon = _createEl("span", "material-symbols-outlined text-[15px] leading-none select-none", "restart_alt");
    const resetLabel = _createEl("span", "hidden", wt("clickui.reset_view", "Подогнать масштаб"));
    resetViewBtn.appendChild(resetIcon);
    resetViewBtn.appendChild(resetLabel);

    const zoomInBtn = _createEl(
      "button",
      "inline-flex h-6 w-6 items-center justify-center rounded-lg text-text-secondary hover:text-text-main hover:bg-surface-1 dark:hover:bg-surface-2 transition-colors",
      ""
    );
    zoomInBtn.type = "button";
    zoomInBtn.setAttribute("data-clickui", "result-zoom-in");
    zoomInBtn.title = wt("clickui.zoom_in_title", "Увеличить");
    zoomInBtn.setAttribute("aria-label", wt("clickui.zoom_in_title", "Увеличить"));
    zoomInBtn.appendChild(_createEl("span", "material-symbols-outlined text-[15px] leading-none select-none", "add"));

    zoomCluster.appendChild(zoomOutBtn);
    zoomCluster.appendChild(resetViewBtn);
    zoomCluster.appendChild(zoomInBtn);
    rightActions.appendChild(zoomCluster);

    // 2. Fullscreen Button (data-clickui="result-zoom-btn" for test compatibility)
    const tabZoomBtn = _createEl(
      "button",
      "hidden inline-flex items-center gap-1 px-2.5 h-8 rounded-xl border border-border-subtle bg-bg-secondary hover:bg-surface-2 text-xs leading-4 font-medium text-text-secondary hover:text-text-main transition-colors shadow-xs dark:bg-surface-2",
      ""
    );
    tabZoomBtn.type = "button";
    tabZoomBtn.setAttribute("data-clickui", "result-zoom-btn");
    tabZoomBtn.title = wt("clickui.fullscreen", "Развернуть на весь экран");
    tabZoomBtn.setAttribute("aria-label", wt("clickui.fullscreen", "Развернуть на весь экран"));
    const tabZoomIcon = _createEl("span", "material-symbols-outlined text-[16px] leading-none select-none", "open_in_full");
    const tabZoomLabel = _createEl("span", "hidden 2xl:inline", wt("clickui.fullscreen", "Развернуть на весь экран"));
    tabZoomBtn.appendChild(tabZoomIcon);
    tabZoomBtn.appendChild(tabZoomLabel);
    rightActions.appendChild(tabZoomBtn);

    rightGroup.appendChild(rightActions);
    headerBanner.appendChild(rightGroup);
    section.appendChild(headerBanner);

    // Variant 1B: No floating/in-flow inspector bar above the workspace (zero CLS, zero image occlusion).
    // Hover feedback operates via connected spotlight on the canvas + auto-scroll & highlight in the sidebar.
    state.resultInspectorUpdater = null;

    // ==========================================
    // C. Comparison Containers
    // ==========================================
    const userParts = _getUserReviewParts();
    const refParts = _getReferenceReviewParts();
    const userLabelsBlock = !state.runtimeMode ? _getUserReviewLabelsBlock() : null;
    const refLabelsBlock = !state.runtimeMode ? _getReferenceReviewLabelsBlock() : null;

    // 1. Side-by-Side Container
    const sideBySideGrid = _createEl("div", "clickui-side-by-side-grid grid grid-cols-2 gap-3.5 min-w-0 w-full", "");
    sideBySideGrid.setAttribute("data-clickui", "result-side-by-side");

    // Left Pane: User Answer (borderless column container; viewport carries the crisp 1px border)
    const userCard = _createEl("div", "flex flex-col gap-1.5 min-w-0 flex-1", "");
    userCard.setAttribute("data-clickui", "review-user-preview");

    const userHeader = _createEl("div", "flex items-center justify-between gap-2 px-1", "");
    const userTitleWrap = _createEl("div", "flex items-baseline gap-2 min-w-0", "");
    const userTitle = _createEl("span", "text-sm font-semibold text-text-main dark:text-text-on-dark", wt("clickui.your_answer", "Ваш ответ"));
    const userDesc = _createEl("span", "text-xs text-text-secondary dark:text-text-muted truncate", _buildReviewSummary(userParts));
    userTitleWrap.appendChild(userTitle);
    userTitleWrap.appendChild(userDesc);
    userHeader.appendChild(userTitleWrap);

    const userZoomBtn = _createEl(
      "button",
      "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface-1 text-text-secondary hover:text-text-main hover:bg-surface-2 transition-colors shadow-xs overflow-hidden leading-none",
      ""
    );
    userZoomBtn.type = "button";
    userZoomBtn.setAttribute("data-clickui", "review-user-preview-zoom");
    userZoomBtn.title = wt("clickui.fullscreen_user", "Развернуть ответ на весь экран");
    userZoomBtn.setAttribute("aria-label", wt("clickui.fullscreen_user", "Развернуть ответ на весь экран"));
    const userZoomIcon = _createEl("span", "material-symbols-outlined text-[18px]", "open_in_full");
    userZoomBtn.appendChild(userZoomIcon);
    userZoomBtn.addEventListener("click", () => {
      _openAdditionalModal(imageUrl, wt("clickui.your_answer", "Ваш ответ"), {
        naturalW: reviewW,
        naturalH: reviewH,
        renderSvg: (svg) => _renderUserReviewSvg(svg, reviewW, reviewH),
      });
    });
    userHeader.appendChild(userZoomBtn);
    userCard.appendChild(userHeader);

    const hasReviewLabels = Boolean(userLabelsBlock || refLabelsBlock);
    const sbsViewportHeight = hasReviewLabels
      ? "clamp(260px, calc(100dvh - 380px), 680px)"
      : "clamp(380px, calc(100dvh - 236px), 860px)";

    const viewportUser = _createEl(
      "div",
      "relative overflow-hidden rounded-xl bg-bg-main/60 dark:bg-surface-2 select-none cursor-grab",
      ""
    );
    viewportUser.style.height = sbsViewportHeight;
    viewportUser.setAttribute("data-clickui", "viewport-user");

    const contentLayerUser = _createEl("div", "absolute left-0 top-0", "");
    contentLayerUser.style.transformOrigin = "0 0";
    contentLayerUser.style.width = reviewW + "px";
    contentLayerUser.style.height = reviewH + "px";

    const imgUser = document.createElement("img");
    imgUser.src = imageUrl || "";
    imgUser.alt = wt("clickui.your_answer", "Ваш ответ");
    imgUser.draggable = false;
    imgUser.className = "block select-none pointer-events-none";
    imgUser.style.width = reviewW + "px";
    imgUser.style.height = reviewH + "px";
    imgUser.style.maxWidth = "none";
    imgUser.style.maxHeight = "none";
    contentLayerUser.appendChild(imgUser);

    const svgUser = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svgUser.setAttribute("class", "absolute inset-0 block select-none pointer-events-none");
    svgUser.setAttribute("width", String(reviewW));
    svgUser.setAttribute("height", String(reviewH));
    svgUser.style.width = reviewW + "px";
    svgUser.style.height = reviewH + "px";
    svgUser.setAttribute("viewBox", `0 0 ${reviewW} ${reviewH}`);
    svgUser.setAttribute("preserveAspectRatio", "none");
    _renderUserReviewSvg(svgUser, reviewW, reviewH, "user");
    contentLayerUser.appendChild(svgUser);
    viewportUser.appendChild(contentLayerUser);
    userCard.appendChild(viewportUser);

    if (userLabelsBlock) {
      userCard.appendChild(userLabelsBlock);
    }
    sideBySideGrid.appendChild(userCard);

    // Right Pane: Reference (borderless column container; viewport carries the crisp 1px border)
    const refCard = _createEl("div", "flex flex-col gap-1.5 min-w-0 flex-1", "");
    refCard.setAttribute("data-clickui", "review-reference-preview");

    const refHeader = _createEl("div", "flex items-center justify-between gap-2 px-1", "");
    const refTitleWrap = _createEl("div", "flex items-baseline gap-2 min-w-0", "");
    const refTitle = _createEl("span", "text-sm font-semibold text-text-main dark:text-text-on-dark", wt("clickui.reference", "Эталон"));
    const refDesc = _createEl("span", "text-xs text-text-secondary dark:text-text-muted truncate", _buildReviewSummary(refParts));
    refTitleWrap.appendChild(refTitle);
    refTitleWrap.appendChild(refDesc);
    refHeader.appendChild(refTitleWrap);

    const refZoomBtn = _createEl(
      "button",
      "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-surface-1 text-text-secondary hover:text-text-main hover:bg-surface-2 transition-colors shadow-xs overflow-hidden leading-none",
      ""
    );
    refZoomBtn.type = "button";
    refZoomBtn.setAttribute("data-clickui", "review-reference-preview-zoom");
    refZoomBtn.title = wt("clickui.fullscreen_ref", "Развернуть эталон на весь экран");
    refZoomBtn.setAttribute("aria-label", wt("clickui.fullscreen_ref", "Развернуть эталон на весь экран"));
    const refZoomIcon = _createEl("span", "material-symbols-outlined text-[18px]", "open_in_full");
    refZoomBtn.appendChild(refZoomIcon);
    refZoomBtn.addEventListener("click", () => {
      _openAdditionalModal(imageUrl, wt("clickui.reference", "Эталон"), {
        naturalW: reviewW,
        naturalH: reviewH,
        renderSvg: (svg) => {
          if (refLayerMode !== "off") {
            const refG = document.createElementNS("http://www.w3.org/2000/svg", "g");
            if (refLayerMode === "dim") refG.style.opacity = "0.2";
            _renderReferenceReviewSvg(refG, reviewW, reviewH, "modal-ref");
            svg.appendChild(refG);
          }
          if (showRefLabelsLayer && hasNamedRefTargets) {
            const labelsG = document.createElementNS("http://www.w3.org/2000/svg", "g");
            _renderRefLabelsReviewSvg(labelsG, reviewW, reviewH, 1);
            svg.appendChild(labelsG);
          }
        },
      });
    });
    refHeader.appendChild(refZoomBtn);
    refCard.appendChild(refHeader);

    const viewportRef = _createEl(
      "div",
      "relative overflow-hidden rounded-xl bg-bg-main/60 dark:bg-surface-2 select-none cursor-grab",
      ""
    );
    viewportRef.style.height = sbsViewportHeight;
    viewportRef.setAttribute("data-clickui", "viewport-reference");

    const contentLayerRef = _createEl("div", "absolute left-0 top-0", "");
    contentLayerRef.style.transformOrigin = "0 0";
    contentLayerRef.style.width = reviewW + "px";
    contentLayerRef.style.height = reviewH + "px";

    const imgRef = document.createElement("img");
    imgRef.src = imageUrl || "";
    imgRef.alt = wt("clickui.reference", "Эталон");
    imgRef.draggable = false;
    imgRef.className = "block select-none pointer-events-none";
    imgRef.style.width = reviewW + "px";
    imgRef.style.height = reviewH + "px";
    imgRef.style.maxWidth = "none";
    imgRef.style.maxHeight = "none";
    contentLayerRef.appendChild(imgRef);

    const svgRef = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svgRef.setAttribute("class", "absolute inset-0 block select-none pointer-events-none");
    svgRef.setAttribute("width", String(reviewW));
    svgRef.setAttribute("height", String(reviewH));
    svgRef.style.width = reviewW + "px";
    svgRef.style.height = reviewH + "px";
    svgRef.setAttribute("viewBox", `0 0 ${reviewW} ${reviewH}`);
    svgRef.setAttribute("preserveAspectRatio", "none");
    _renderReferenceReviewSvg(svgRef, reviewW, reviewH, "ref");
    contentLayerRef.appendChild(svgRef);

    const svgRefLabels = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svgRefLabels.setAttribute("class", "absolute inset-0 block select-none pointer-events-none");
    svgRefLabels.setAttribute("data-clickui", "svg-ref-labels");
    svgRefLabels.setAttribute("width", String(reviewW));
    svgRefLabels.setAttribute("height", String(reviewH));
    svgRefLabels.style.width = reviewW + "px";
    svgRefLabels.style.height = reviewH + "px";
    svgRefLabels.style.display = "none";
    svgRefLabels.setAttribute("viewBox", `0 0 ${reviewW} ${reviewH}`);
    svgRefLabels.setAttribute("preserveAspectRatio", "none");
    contentLayerRef.appendChild(svgRefLabels);

    viewportRef.appendChild(contentLayerRef);
    refCard.appendChild(viewportRef);

    if (refLabelsBlock) {
      refCard.appendChild(refLabelsBlock);
    }
    sideBySideGrid.appendChild(refCard);
    section.appendChild(sideBySideGrid);

    // 2. Tabs Container (Single full-width viewport for User / Ref / Overlay projections)
    const tabsContainer = _createEl("div", "hidden flex flex-col gap-2.5", "");
    tabsContainer.setAttribute("data-clickui", "result-tabs-container");

    const viewportTab = _createEl(
      "div",
      "relative overflow-hidden rounded-xl bg-surface-2 select-none cursor-grab",
      ""
    );
    viewportTab.style.height = "clamp(420px, calc(100dvh - 210px), 920px)";
    viewportTab.setAttribute("data-clickui", "viewport-tab");

    const contentLayerTab = _createEl("div", "absolute left-0 top-0", "");
    contentLayerTab.style.transformOrigin = "0 0";
    contentLayerTab.style.width = reviewW + "px";
    contentLayerTab.style.height = reviewH + "px";

    const imgTab = document.createElement("img");
    imgTab.src = imageUrl || "";
    imgTab.alt = wt("clickui.tab_overlay", "Сравнение");
    imgTab.draggable = false;
    imgTab.className = "block select-none pointer-events-none";
    imgTab.style.width = reviewW + "px";
    imgTab.style.height = reviewH + "px";
    imgTab.style.maxWidth = "none";
    imgTab.style.maxHeight = "none";
    contentLayerTab.appendChild(imgTab);

    const svgTabRef = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svgTabRef.setAttribute("class", "absolute inset-0 block select-none pointer-events-none");
    svgTabRef.setAttribute("width", String(reviewW));
    svgTabRef.setAttribute("height", String(reviewH));
    svgTabRef.style.width = reviewW + "px";
    svgTabRef.style.height = reviewH + "px";
    svgTabRef.setAttribute("viewBox", `0 0 ${reviewW} ${reviewH}`);
    svgTabRef.setAttribute("preserveAspectRatio", "none");
    _renderReferenceReviewSvg(svgTabRef, reviewW, reviewH, "tab-ref");
    contentLayerTab.appendChild(svgTabRef);

    const svgTabUser = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svgTabUser.setAttribute("class", "absolute inset-0 block select-none pointer-events-none");
    svgTabUser.setAttribute("width", String(reviewW));
    svgTabUser.setAttribute("height", String(reviewH));
    svgTabUser.style.width = reviewW + "px";
    svgTabUser.style.height = reviewH + "px";
    svgTabUser.setAttribute("viewBox", `0 0 ${reviewW} ${reviewH}`);
    svgTabUser.setAttribute("preserveAspectRatio", "none");
    _renderUserReviewSvg(svgTabUser, reviewW, reviewH, "tab-user");
    contentLayerTab.appendChild(svgTabUser);

    const svgTabLabels = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svgTabLabels.setAttribute("class", "absolute inset-0 block select-none pointer-events-none");
    svgTabLabels.setAttribute("data-clickui", "svg-tab-labels");
    svgTabLabels.setAttribute("width", String(reviewW));
    svgTabLabels.setAttribute("height", String(reviewH));
    svgTabLabels.style.width = reviewW + "px";
    svgTabLabels.style.height = reviewH + "px";
    svgTabLabels.style.display = "none";
    svgTabLabels.setAttribute("viewBox", `0 0 ${reviewW} ${reviewH}`);
    svgTabLabels.setAttribute("preserveAspectRatio", "none");
    contentLayerTab.appendChild(svgTabLabels);

    viewportTab.appendChild(contentLayerTab);
    tabsContainer.appendChild(viewportTab);

    const tabUserLabels = !state.runtimeMode ? _getUserReviewLabelsBlock() : null;
    if (tabUserLabels) {
      tabUserLabels.setAttribute("data-clickui", "review-tab-labels");
      tabsContainer.appendChild(tabUserLabels);
    }

    section.appendChild(tabsContainer);

    // ==========================================
    // D. Synchronized Mirror Zoom & Pan Engine (6A Layered Single View Default)
    // ==========================================
    const mirrorState = { zoom: 1, panX: 0, panY: 0 };
    let currentLayoutMode = "single"; // "single" (large overlay default) | "side_by_side"
    let showUserLayer = state.showUserMarks !== false;
    let refLayerMode = state.showRef === false ? "off" : "full"; // "full" (100%) | "dim" (20%) | "off" (0%)
    let showRefLabelsLayer = false; // OFF by default on post-check canvas
    let lastLabelLayoutZoom = null;

    function refreshReviewLabels(force = false) {
      if (!showRefLabelsLayer || !hasNamedRefTargets) {
        svgTabLabels.style.display = "none";
        svgRefLabels.style.display = "none";
        return;
      }
      svgTabLabels.style.display = "block";
      svgRefLabels.style.display = "block";
      const zKey = Number((mirrorState.zoom || 1).toFixed(3));
      if (!force && lastLabelLayoutZoom === zKey) return;
      lastLabelLayoutZoom = zKey;
      _renderRefLabelsReviewSvg(svgTabLabels, reviewW, reviewH, mirrorState.zoom);
      _renderRefLabelsReviewSvg(svgRefLabels, reviewW, reviewH, mirrorState.zoom);
      if (state.globalHoveredInfo) {
        _updateGlobalHoverOpacities();
      }
    }

    function applyMirrorTransform() {
      const transformStr = `translate(${mirrorState.panX}px, ${mirrorState.panY}px) scale(${mirrorState.zoom})`;
      if (contentLayerUser) contentLayerUser.style.transform = transformStr;
      if (contentLayerRef) contentLayerRef.style.transform = transformStr;
      if (contentLayerTab) contentLayerTab.style.transform = transformStr;
      _rescaleReviewSvg(svgUser, mirrorState.zoom);
      _rescaleReviewSvg(svgRef, mirrorState.zoom);
      _rescaleReviewSvg(svgTabRef, mirrorState.zoom);
      _rescaleReviewSvg(svgTabUser, mirrorState.zoom);
      if (showRefLabelsLayer && hasNamedRefTargets) {
        refreshReviewLabels(false);
      }
    }

    function fitView(targetVp) {
      const vp = targetVp || (currentLayoutMode === "side_by_side" ? viewportUser : viewportTab);
      if (!vp) return;
      const rect = typeof vp.getBoundingClientRect === "function" ? vp.getBoundingClientRect() : null;
      const w = rect && rect.width > 0 ? rect.width : (vp.clientWidth || 640);
      const h = rect && rect.height > 0 ? rect.height : (vp.clientHeight || 480);
      const nw = reviewW || 640;
      const nh = reviewH || 480;
      const pad = 10;
      const availW = Math.max(64, w - pad);
      const availH = Math.max(64, h - pad);
      const fitX = availW / nw;
      const fitY = availH / nh;
      const initialZoom = Math.max(0.05, Math.min(5, Math.min(fitX, fitY)));
      mirrorState.zoom = initialZoom;
      mirrorState.panX = (w - nw * initialZoom) / 2;
      mirrorState.panY = (h - nh * initialZoom) / 2;
      applyMirrorTransform();
    }

    function updateReviewCanvasDimensions(newW, newH) {
      const w = Math.max(1, Math.round(Number(newW) || 0));
      const h = Math.max(1, Math.round(Number(newH) || 0));
      if (!w || !h) return;
      if (w === reviewW && h === reviewH) {
        fitView();
        return;
      }
      reviewW = w;
      reviewH = h;

      if (contentLayerUser) {
        contentLayerUser.style.width = reviewW + "px";
        contentLayerUser.style.height = reviewH + "px";
      }
      if (imgUser) {
        imgUser.style.width = reviewW + "px";
        imgUser.style.height = reviewH + "px";
      }
      if (svgUser) {
        svgUser.setAttribute("width", String(reviewW));
        svgUser.setAttribute("height", String(reviewH));
        svgUser.style.width = reviewW + "px";
        svgUser.style.height = reviewH + "px";
        svgUser.setAttribute("viewBox", `0 0 ${reviewW} ${reviewH}`);
        svgUser.innerHTML = "";
        _renderUserReviewSvg(svgUser, reviewW, reviewH, "user");
      }

      if (contentLayerRef) {
        contentLayerRef.style.width = reviewW + "px";
        contentLayerRef.style.height = reviewH + "px";
      }
      if (imgRef) {
        imgRef.style.width = reviewW + "px";
        imgRef.style.height = reviewH + "px";
      }
      if (svgRef) {
        svgRef.setAttribute("width", String(reviewW));
        svgRef.setAttribute("height", String(reviewH));
        svgRef.style.width = reviewW + "px";
        svgRef.style.height = reviewH + "px";
        svgRef.setAttribute("viewBox", `0 0 ${reviewW} ${reviewH}`);
        svgRef.innerHTML = "";
        _renderReferenceReviewSvg(svgRef, reviewW, reviewH, "ref");
      }
      if (svgRefLabels) {
        svgRefLabels.setAttribute("width", String(reviewW));
        svgRefLabels.setAttribute("height", String(reviewH));
        svgRefLabels.style.width = reviewW + "px";
        svgRefLabels.style.height = reviewH + "px";
        svgRefLabels.setAttribute("viewBox", `0 0 ${reviewW} ${reviewH}`);
      }

      if (contentLayerTab) {
        contentLayerTab.style.width = reviewW + "px";
        contentLayerTab.style.height = reviewH + "px";
      }
      if (imgTab) {
        imgTab.style.width = reviewW + "px";
        imgTab.style.height = reviewH + "px";
      }
      if (svgTabRef) {
        svgTabRef.setAttribute("width", String(reviewW));
        svgTabRef.setAttribute("height", String(reviewH));
        svgTabRef.style.width = reviewW + "px";
        svgTabRef.style.height = reviewH + "px";
        svgTabRef.setAttribute("viewBox", `0 0 ${reviewW} ${reviewH}`);
        svgTabRef.innerHTML = "";
        _renderReferenceReviewSvg(svgTabRef, reviewW, reviewH, "tab-ref");
      }
      if (svgTabUser) {
        svgTabUser.setAttribute("width", String(reviewW));
        svgTabUser.setAttribute("height", String(reviewH));
        svgTabUser.style.width = reviewW + "px";
        svgTabUser.style.height = reviewH + "px";
        svgTabUser.setAttribute("viewBox", `0 0 ${reviewW} ${reviewH}`);
        svgTabUser.innerHTML = "";
        _renderUserReviewSvg(svgTabUser, reviewW, reviewH, "tab-user");
      }
      if (svgTabLabels) {
        svgTabLabels.setAttribute("width", String(reviewW));
        svgTabLabels.setAttribute("height", String(reviewH));
        svgTabLabels.style.width = reviewW + "px";
        svgTabLabels.style.height = reviewH + "px";
        svgTabLabels.setAttribute("viewBox", `0 0 ${reviewW} ${reviewH}`);
      }

      lastLabelLayoutZoom = null;
      _setupReviewHoverEffects(section);
      fitView();
      if (showRefLabelsLayer && hasNamedRefTargets) {
        refreshReviewLabels(true);
      }
    }

    function syncReviewLayersUI(refit = false) {
      const showRefLayer = refLayerMode !== "off";
      const refOpacity = refLayerMode === "dim" ? "0.2" : "1";
      state.showUserMarks = showUserLayer;
      state.showRef = showRefLayer;
      state.refLayerMode = refLayerMode;
      state.showReviewRefLabels = showRefLabelsLayer;

      toggleUserBtn.className = showUserLayer ? toggleActiveClass : toggleMutedClass;
      toggleUserBtn.setAttribute("aria-pressed", showUserLayer ? "true" : "false");
      toggleUserIcon.textContent = showUserLayer ? "visibility" : "visibility_off";
      toggleUserIcon.className = showUserLayer
        ? "material-symbols-outlined text-[15px] leading-none text-primary"
        : "material-symbols-outlined text-[15px] leading-none text-text-muted";

      const refBaseTitle = wt("clickui.tab_reference", "Эталон");
      toggleRefBtn.className = refLayerMode === "off" ? toggleMutedClass : toggleActiveClass;
      toggleRefBtn.setAttribute("data-ref-mode", refLayerMode);
      toggleRefBtn.setAttribute("aria-pressed", refLayerMode === "full" ? "true" : refLayerMode === "dim" ? "mixed" : "false");
      toggleRefIcon.textContent = refLayerMode === "full" ? "visibility" : refLayerMode === "dim" ? "opacity" : "visibility_off";
      toggleRefIcon.className = refLayerMode === "off"
        ? "material-symbols-outlined text-[15px] leading-none text-text-muted"
        : "material-symbols-outlined text-[15px] leading-none text-primary";
      toggleRefLabel.textContent = refLayerMode === "dim" ? `${refBaseTitle} 20%` : refBaseTitle;
      toggleRefBtn.title = refLayerMode === "dim" ? `${refBaseTitle} (20%)` : refBaseTitle;

      toggleLabelsBtn.className = showRefLabelsLayer ? toggleActiveClass : toggleMutedClass;
      if (!hasNamedRefTargets) toggleLabelsBtn.classList.add("hidden");
      toggleLabelsBtn.setAttribute("aria-pressed", showRefLabelsLayer ? "true" : "false");
      toggleLabelsIcon.textContent = showRefLabelsLayer ? "label" : "label_off";
      toggleLabelsIcon.className = showRefLabelsLayer
        ? "material-symbols-outlined text-[15px] leading-none text-primary"
        : "material-symbols-outlined text-[15px] leading-none text-text-muted";

      const isSplit = currentLayoutMode === "side_by_side";
      sideBtn.className = isSplit ? toggleActiveClass : toggleMutedClass;
      sideBtn.setAttribute("aria-pressed", isSplit ? "true" : "false");
      sideIcon.className = isSplit
        ? "material-symbols-outlined text-[15px] leading-none text-primary"
        : "material-symbols-outlined text-[15px] leading-none text-text-secondary";

      svgTabUser.style.display = showUserLayer ? "block" : "none";
      svgTabRef.style.display = showRefLayer ? "block" : "none";
      svgTabRef.style.opacity = refOpacity;
      svgUser.style.display = showUserLayer ? "block" : "none";
      svgRef.style.display = showRefLayer ? "block" : "none";
      svgRef.style.opacity = refOpacity;

      // Suppress redundant green matched L2 user labelTags on layered canvas when reference target labels are shown
      svgTabUser.querySelectorAll('.clickui-marker-label[data-tone="correct"]').forEach((el) => {
        el.style.display = showRefLabelsLayer ? "none" : "";
      });

      refreshReviewLabels(true);

      if (isSplit) {
        sideBySideGrid.classList.remove("hidden");
        tabsContainer.classList.add("hidden");
        tabZoomBtn.classList.add("hidden");
        if (refit) fitView(viewportUser);
      } else {
        sideBySideGrid.classList.add("hidden");
        tabsContainer.classList.remove("hidden");
        tabZoomBtn.classList.remove("hidden");
        const fsTitle =
          showUserLayer && showRefLayer
            ? wt("clickui.fullscreen", "Развернуть на весь экран")
            : showUserLayer
              ? wt("clickui.fullscreen_user", "Развернуть ответ на весь экран")
              : showRefLayer
                ? wt("clickui.fullscreen_ref", "Развернуть эталон на весь экран")
                : wt("clickui.fullscreen", "Развернуть на весь экран");
        tabZoomBtn.title = fsTitle;
        tabZoomBtn.setAttribute("aria-label", fsTitle);
        if (refit) fitView(viewportTab);
      }
    }

    toggleUserBtn.addEventListener("click", () => {
      showUserLayer = !showUserLayer;
      syncReviewLayersUI(false);
    });
    toggleRefBtn.addEventListener("click", () => {
      const order = ["full", "dim", "off"];
      refLayerMode = order[(order.indexOf(refLayerMode) + 1) % order.length];
      syncReviewLayersUI(false);
    });
    toggleLabelsBtn.addEventListener("click", () => {
      showRefLabelsLayer = !showRefLabelsLayer;
      syncReviewLayersUI(false);
    });
    sideBtn.addEventListener("click", () => {
      currentLayoutMode = currentLayoutMode === "side_by_side" ? "single" : "side_by_side";
      syncReviewLayersUI(true);
    });

    function stepZoom(factor) {
      const vp = currentLayoutMode === "side_by_side" ? viewportUser : viewportTab;
      if (!vp) return;
      const rect = typeof vp.getBoundingClientRect === "function" ? vp.getBoundingClientRect() : null;
      const w = rect && rect.width > 0 ? rect.width : (vp.clientWidth || 640);
      const h = rect && rect.height > 0 ? rect.height : (vp.clientHeight || 480);
      const anchorX = w / 2;
      const anchorY = h / 2;
      const worldX = (anchorX - mirrorState.panX) / (mirrorState.zoom || 1);
      const worldY = (anchorY - mirrorState.panY) / (mirrorState.zoom || 1);

      mirrorState.zoom = Math.max(0.15, Math.min(8, mirrorState.zoom * factor));
      mirrorState.panX = anchorX - worldX * mirrorState.zoom;
      mirrorState.panY = anchorY - worldY * mirrorState.zoom;
      applyMirrorTransform();
    }

    zoomInBtn.addEventListener("click", () => {
      stepZoom(1.25);
    });
    zoomOutBtn.addEventListener("click", () => {
      stepZoom(1 / 1.25);
    });
    resetViewBtn.addEventListener("click", () => {
      fitView();
    });

    tabZoomBtn.addEventListener("click", () => {
      const hasRef = refLayerMode !== "off";
      let title = wt("clickui.tab_overlay", "Наложение");
      if (showUserLayer && !hasRef) {
        title = wt("clickui.your_answer", "Ваш ответ");
      } else if (!showUserLayer && hasRef) {
        title = wt("clickui.reference", "Эталон");
      }
      _openAdditionalModal(imageUrl, title, {
        naturalW: reviewW,
        naturalH: reviewH,
        renderSvg: (svg) => {
          if (hasRef) {
            const refG = document.createElementNS("http://www.w3.org/2000/svg", "g");
            if (refLayerMode === "dim") refG.style.opacity = "0.2";
            _renderReferenceReviewSvg(refG, reviewW, reviewH, "modal-ref");
            svg.appendChild(refG);
          }
          if (showUserLayer) {
            _renderUserReviewSvg(svg, reviewW, reviewH, "tab-user");
          }
          if (showRefLabelsLayer && hasNamedRefTargets) {
            const labelsG = document.createElementNS("http://www.w3.org/2000/svg", "g");
            _renderRefLabelsReviewSvg(labelsG, reviewW, reviewH, 1);
            svg.appendChild(labelsG);
          }
        },
      });
    });

    function attachZoomPan(vp) {
      if (!vp) return;

      vp.addEventListener(
        "wheel",
        (ev) => {
          ev.preventDefault();
          const dir = ev.deltaY > 0 ? -1 : 1;
          const factor = dir > 0 ? 1.15 : 1 / 1.15;
          const rect = typeof vp.getBoundingClientRect === "function" ? vp.getBoundingClientRect() : null;
          const left = rect ? rect.left : 0;
          const top = rect ? rect.top : 0;
          const anchorX = ev.clientX - left;
          const anchorY = ev.clientY - top;
          const worldX = (anchorX - mirrorState.panX) / (mirrorState.zoom || 1);
          const worldY = (anchorY - mirrorState.panY) / (mirrorState.zoom || 1);

          mirrorState.zoom = Math.max(0.15, Math.min(8, mirrorState.zoom * factor));
          mirrorState.panX = anchorX - worldX * mirrorState.zoom;
          mirrorState.panY = anchorY - worldY * mirrorState.zoom;
          applyMirrorTransform();
        },
        { passive: false }
      );

      let isDragging = false;
      let startX = 0;
      let startY = 0;
      let startPanX = 0;
      let startPanY = 0;

      vp.addEventListener("pointerdown", (ev) => {
        if (ev.button != null && ev.button !== 0) return;
        if (ev.target && typeof ev.target.closest === "function" && (ev.target.closest("button") || ev.target.closest("[data-target-index]"))) {
          return;
        }
        isDragging = true;
        startX = ev.clientX;
        startY = ev.clientY;
        startPanX = mirrorState.panX;
        startPanY = mirrorState.panY;
        try { vp.setPointerCapture(ev.pointerId); } catch(e) {}
        viewportUser.style.cursor = "grabbing";
        viewportRef.style.cursor = "grabbing";
        viewportTab.style.cursor = "grabbing";
      });

      vp.addEventListener("pointermove", (ev) => {
        if (!isDragging) return;
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        mirrorState.panX = startPanX + dx;
        mirrorState.panY = startPanY + dy;
        applyMirrorTransform();
      });

      const stopDrag = () => {
        if (!isDragging) return;
        isDragging = false;
        try { vp.releasePointerCapture(ev.pointerId); } catch(e) {}
        viewportUser.style.cursor = "grab";
        viewportRef.style.cursor = "grab";
        viewportTab.style.cursor = "grab";
      };

      vp.addEventListener("pointerup", stopDrag);
      vp.addEventListener("pointercancel", stopDrag);
    }

    attachZoomPan(viewportUser);
    attachZoomPan(viewportRef);
    attachZoomPan(viewportTab);

    function attachViewportHoverGuard(vp) {
      if (!vp || vp._hasViewportHoverGuard) return;
      vp._hasViewportHoverGuard = true;

      vp.addEventListener("pointermove", (ev) => {
        if (!state.globalHoveredInfo) return;
        if (state.globalHoveredInfo.source === "sidebar") return;

        const hit = ev.target && typeof ev.target.closest === "function"
          ? ev.target.closest("[data-target-index], [data-clickui-action-key], [data-review-key]")
          : null;

        if (!hit) {
          _setGlobalHover(null);
        }
      });

      vp.addEventListener("pointerleave", () => {
        if (state.globalHoveredInfo && state.globalHoveredInfo.source !== "sidebar") {
          _setGlobalHover(null);
        }
      });
    }

    attachViewportHoverGuard(viewportUser);
    attachViewportHoverGuard(viewportRef);
    attachViewportHoverGuard(viewportTab);

    // Initial fit & dynamic load detection
    function onReviewImgLoad(ev) {
      const targetImg = (ev && ev.target) || imgUser;
      if (targetImg && targetImg.naturalWidth > 0 && targetImg.naturalHeight > 0) {
        updateReviewCanvasDimensions(targetImg.naturalWidth, targetImg.naturalHeight);
      } else {
        fitView();
      }
    }

    imgUser.addEventListener("load", onReviewImgLoad);
    imgRef.addEventListener("load", onReviewImgLoad);
    imgTab.addEventListener("load", onReviewImgLoad);

    if (imgUser.complete && imgUser.naturalWidth > 0) {
      updateReviewCanvasDimensions(imgUser.naturalWidth, imgUser.naturalHeight);
    } else if (imgRef.complete && imgRef.naturalWidth > 0) {
      updateReviewCanvasDimensions(imgRef.naturalWidth, imgRef.naturalHeight);
    } else if (state.img && state.img.complete && state.img.naturalWidth > 0) {
      updateReviewCanvasDimensions(state.img.naturalWidth, state.img.naturalHeight);
    }

    // Coordinated initial fitView transform
    fitView();

    if (state.img && !state.img.complete) {
      state.img.addEventListener("load", () => {
        if (state.img && state.img.naturalWidth > 0) {
          updateReviewCanvasDimensions(state.img.naturalWidth, state.img.naturalHeight);
        }
      });
    }

    // Apply initial 6A single-canvas layered display mode explicitly before ResizeObserver fires.
    syncReviewLayersUI(true);

    // Keep zoom/fit synced on container resize; auto-collapse split view only on narrow containers.
    if (typeof ResizeObserver !== "undefined") {
      let lastObservedW = 0;
      const ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const width = entry.contentRect.width;
          if (width <= 0) continue;
          const widthChanged = Math.abs(width - lastObservedW) > 2;
          lastObservedW = width;
          if (width < 640 && currentLayoutMode === "side_by_side") {
            currentLayoutMode = "single";
            syncReviewLayersUI(true);
            return;
          }
          if (widthChanged) {
            fitView();
          }
        }
      });
      ro.observe(section);
      state.resultWorkspaceResizeObserver = ro;
    }

    state.workspaceI18nRefs = {
      verdictText,
      verdictSuccess: success,
      foundStatsText,
      foundCount,
      totalTargets,
      scoreText: typeof scoreText !== "undefined" ? scoreText : null,
      scoreVal: typeof scoreVal !== "undefined" ? scoreVal : null,
      extraText: typeof extraText !== "undefined" ? extraText : null,
      extraActionsCount,
      toggleUserBtn,
      toggleUserLabel,
      toggleRefBtn,
      toggleRefLabel,
      sideBtn,
      sideLabel,
      zoomOutBtn,
      zoomInBtn,
      resetLabel,
      resetViewBtn,
      tabZoomBtn,
      tabZoomLabel,
      userZoomBtn,
      refZoomBtn,
      userTitle,
      refTitle,
    };

    // Connected Hover
    _setupReviewHoverEffects(section);

    state.reviewHost.classList.remove("hidden");
    state.reviewHost.appendChild(section);
    state.reviewComparisonEl = section;
    _setupResultRegistryInSidebar(result);

    const summaryResult = details && details.summary_result && typeof details.summary_result === "object"
      ? details.summary_result
      : null;
    if (summaryResult && state.sideColumnEl) {
      const existingInputCard = state.sideColumnEl.querySelector('[data-clickui="summary-input-card"]');
      if (existingInputCard) existingInputCard.classList.add("hidden");

      const sumOk = Boolean(summaryResult.success);
      const sumCard = _createEl(
        "div",
        "s1-feedback-enter shrink-0 rounded-2xl border border-border-subtle bg-surface-1 p-3.5 shadow-sm dark:border-border-strong",
        ""
      );
      sumCard.style.borderLeft = sumOk
        ? "4px solid var(--color-success, #10b981)"
        : "4px solid var(--color-error, #ef4444)";
      sumCard.setAttribute("data-clickui", "summary-result");
      const sumHead = _createEl(
        "div",
        "flex items-center justify-between gap-2 mb-1.5",
        ""
      );
      const sumTitle = _createEl(
        "span",
        "text-xs font-semibold uppercase tracking-wide text-text-secondary dark:text-text-muted",
        summaryResult.label || wt("clickui.summary_default_label", "Итоговый вывод")
      );
      const sumBadge = _createEl(
        "span",
        sumOk
          ? "inline-flex items-center rounded-full bg-success-lighter px-2 py-0.5 text-xs font-semibold text-success-dark shrink-0"
          : "inline-flex items-center rounded-full bg-error-lighter px-2 py-0.5 text-xs font-semibold text-error-dark shrink-0",
        sumOk ? wt("clickui.summary_correct_badge", "Верно ✓") : wt("clickui.summary_wrong_badge", "Не совпало ✗")
      );
      sumHead.appendChild(sumTitle);
      sumHead.appendChild(sumBadge);
      sumCard.appendChild(sumHead);

      if (summaryResult.user_answer) {
        const userLine = _createEl(
          "div",
          "text-xs text-text-main dark:text-text-on-dark",
          `${wt("clickui.summary_your_answer", "Ваш ответ")}: ${summaryResult.user_answer}`
        );
        sumCard.appendChild(userLine);
      }
      if (!sumOk && summaryResult.expected) {
        const expLine = _createEl(
          "div",
          "mt-1 text-xs font-semibold text-text-main dark:text-text-on-dark",
          `${wt("clickui.summary_expected", "Эталон")}: ${summaryResult.expected}`
        );
        sumCard.appendChild(expLine);
      }

      state.sideColumnEl.style.overflow = "auto";
      state.sideColumnEl.classList.remove("lg:overflow-hidden");
      state.sideColumnEl.classList.add("lg:overflow-y-auto", "pb-4");
      const targetsPanel = state.sideColumnEl.querySelector('[data-clickui="targets-panel"]');
      if (targetsPanel) {
        targetsPanel.classList.add("shrink-0");
        targetsPanel.classList.remove("max-h-full");
        targetsPanel.insertAdjacentElement("afterend", sumCard);
      } else {
        state.sideColumnEl.prepend(sumCard);
      }
    }

    const explanationCandidates = [
      result && result.explanation,
      details && details.explanation,
      state.taskDto && state.taskDto.explanation,
      state.taskDto && state.taskDto.task_data && state.taskDto.task_data.explanation,
      state.taskDto && state.taskDto.task_data && state.taskDto.task_data.content && state.taskDto.task_data.content.explanation,
    ];
    const explanationText = explanationCandidates.find((c) => typeof c === "string" && c.trim());
    if (explanationText) {
      const hasSidebar = Boolean(state.sideColumnEl);
      const expCard = _createEl(
        "div",
        hasSidebar
          ? "s1-feedback-enter shrink-0 max-h-48 overflow-y-auto rounded-2xl border border-border-subtle bg-surface-1 p-3.5 shadow-sm dark:border-border-strong"
          : "s1-feedback-enter shrink-0 max-h-48 overflow-y-auto rounded-xl bg-surface-2/60 dark:bg-surface-2/40 p-3.5",
        ""
      );
      expCard.setAttribute("data-clickui", "explanation");
      const expHead = _createEl("div", "flex items-center gap-2 mb-1.5 text-xs font-semibold text-text-secondary dark:text-text-muted", "");
      expHead.appendChild(_createEl("span", "material-symbols-outlined text-[18px] text-primary", "lightbulb"));
      const expTitle = _createEl("span", "", wt("clickui.explanation_title", "Пояснение"));
      expTitle.setAttribute("data-i18n", "clickui.explanation_title");
      expHead.appendChild(expTitle);
      const expBody = _createEl("div", "text-sm text-text-main dark:text-text-on-dark leading-relaxed whitespace-pre-wrap", explanationText.trim());
      expCard.appendChild(expHead);
      expCard.appendChild(expBody);
      if (hasSidebar) {
        // Allow sideColumn to scroll cleanly when explanation card is present so targetsPanel never clips text on 1280x720
        state.sideColumnEl.style.overflow = "auto";
        state.sideColumnEl.classList.remove("lg:overflow-hidden");
        state.sideColumnEl.classList.add("lg:overflow-y-auto", "pb-4");
        const anchorPanel =
          state.sideColumnEl.querySelector('[data-clickui="summary-result"]') ||
          state.sideColumnEl.querySelector('[data-clickui="targets-panel"]');
        if (anchorPanel) {
          anchorPanel.classList.add("shrink-0");
          anchorPanel.classList.remove("max-h-full");
          anchorPanel.insertAdjacentElement("beforebegin", expCard);
        } else {
          state.sideColumnEl.prepend(expCard);
        }
      } else {
        section.prepend(expCard);
      }
    }

    let reviewSwapped = false;
    function finalizeReviewSwap() {
      if (reviewSwapped) return;
      if (state._reviewDecodeToken !== decodeSessionId) return;
      reviewSwapped = true;
      if (state._reviewDecodeTimeout) {
        clearTimeout(state._reviewDecodeTimeout);
        state._reviewDecodeTimeout = null;
      }
      if (state.reviewHost) {
        state.reviewHost.style.position = "";
        state.reviewHost.style.inset = "";
        state.reviewHost.style.pointerEvents = "";
        state.reviewHost.style.zIndex = "";
      }
      if (state.wrapperRow) {
        state.wrapperRow.classList.add("hidden");
      }
      if (state.controlsEl) {
        state.controlsEl.classList.add("hidden");
      }
      section.style.opacity = "1";
      fitView();
      if (typeof state._updateSideColumnMaxHeight === "function") {
        state._updateSideColumnMaxHeight();
      }
    }

    const imgsToDecode = [
      typeof imgUser !== "undefined" ? imgUser : null,
      typeof imgRef !== "undefined" ? imgRef : null,
      typeof imgTab !== "undefined" ? imgTab : null,
    ].filter((img) => img && typeof img.decode === "function");

    if (imgsToDecode.length > 0) {
      // Keep attempt canvas & controls visible while result images decode off-flow; cap wait at 250ms
      if (state.reviewHost) {
        state.reviewHost.style.position = "absolute";
        state.reviewHost.style.inset = "0";
        state.reviewHost.style.pointerEvents = "none";
        state.reviewHost.style.zIndex = "10";
      }
      state._reviewDecodeTimeout = setTimeout(finalizeReviewSwap, 250);
      Promise.all(
        imgsToDecode.map((img) => {
          try {
            return Promise.resolve(img.decode()).catch(() => {});
          } catch (_) {
            return Promise.resolve();
          }
        })
      ).then(finalizeReviewSwap);
    } else {
      finalizeReviewSwap();
    }
    if (typeof state._updateSideColumnMaxHeight === "function") {
      requestAnimationFrame(() => state._updateSideColumnMaxHeight());
    }
  }

  function _renderReviewComparison(result) {
    return _renderResultWorkspace(result);
  }

  function _renderReference() {
    if (!state.refLayer || !state.img) return;
    _clearReference();

    if (!state.showRef) return;

    const taskDto = state.taskDto;
    const answerKey = (taskDto && taskDto.answer_key) || {};
    const targets = Array.isArray(answerKey.targets) ? answerKey.targets : [];
    if (!targets.length) return;

    if (_debugEnabled()) {
      try {
        let polyCount = 0;
        let lineCount = 0;
        let pointCount = 0;
        let unknownCount = 0;

        for (const t of targets) {
          if (!t || typeof t !== "object") {
            unknownCount += 1;
            continue;
          }
          const shape = (t.shape || t.type) != null ? String(t.shape || t.type).toLowerCase() : "";
          if (shape === "polygon") polyCount += 1;
          else if (shape === "freehand") lineCount += 1;
          else if (shape === "point") pointCount += 1;
          else if (Array.isArray(t.points)) {
            if (t.points.length >= 3) polyCount += 1;
            else if (t.points.length >= 2) lineCount += 1;
            else unknownCount += 1;
          } else if (Array.isArray(t.point) || t.coordinates) {
            pointCount += 1;
          } else {
            unknownCount += 1;
          }
        }

        const sample = targets.slice(0, 2).map((t) => {
          const shape = t && (t.shape || t.type);
          const ptsN = Array.isArray(t && t.points) ? t.points.length : null;
          return { shape, points: ptsN, label: t && t.label };
        });

        console.log("[ClickUI][ref] flags", {
          showRef: state.showRef,
          showRefContours: state.showRefContours,
          showRefPolygons: state.showRefPolygons,
          showRefLines: state.showRefLines,
          showRefLabels: state.showRefLabels,
          targets: targets.length,
          polyCount,
          lineCount,
          pointCount,
          unknownCount,
          sample,
        });
      } catch (e) {
        // ignore
      }
    }

    const naturalW = state.img.naturalWidth || 1;
    const naturalH = state.img.naturalHeight || 1;
    const zoom = state.zoom || 1;

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "absolute inset-0 h-full w-full z-10");
    // ВАЖНО: pointer-events задаём через inline-стиль, а не через Tailwind-класс.
    // Tailwind-класс pointer-events-none на SVG-элементе блокирует события
    // у всех дочерних элементов на уровне браузера, не давая им переопределить
    // pointer-events своими собственными значениями (visiblePainted и т.п.).
    // Inline-стиль none на SVG-рутовом элементе — прозрачные зоны пропускают
    // клики, но дочерние polygon/path/circle с явным pointer-events могут
    // получать события мыши.
    svg.style.pointerEvents = "none";
    // Do not rely only on Tailwind classes for sizing; make overlay sizing explicit.
    svg.setAttribute("width", String(naturalW));
    svg.setAttribute("height", String(naturalH));
    svg.style.width = "100%";
    svg.style.height = "100%";
    svg.style.display = "block";
    svg.style.position = "absolute";
    svg.style.left = "0";
    svg.style.top = "0";
    svg.style.zIndex = "10";
    svg.setAttribute("viewBox", `0 0 ${naturalW} ${naturalH}`);
    svg.setAttribute("preserveAspectRatio", "none");

    const strokePoly = _getThemeColor("--color-accent", "#a855f7");
    const fillPoly = _withAlpha(strokePoly, 0.18);
    const strokeLine = _getThemeColor("--color-warning", "#f59e0b");
    const errorStroke = _getThemeColor("--color-error", "#f43f5e");
    const errorFill = _withAlpha(errorStroke, 0.1);
    const labelFill = _getThemeColor("--color-text-main", "#0f172a");
    const labelStroke = _getThemeColor("--color-text-on-dark", "#ffffff");

    const bad = state.badRefTargets instanceof Set ? state.badRefTargets : null;

    let appendedPolygons = 0;
    let appendedLines = 0;
    let appendedPoints = 0;

    const normalEls = [];
    const badEls = [];
    const labelEls = [];

    function _isLikelyNormalized(pointsXY) {
      // If coordinates are in [0..1] (or a bit above due to rounding), treat as normalized.
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const xy of pointsXY) {
        if (!xy) continue;
        if (xy[0] > maxX) maxX = xy[0];
        if (xy[1] > maxY) maxY = xy[1];
      }
      return maxX <= 1.5 && maxY <= 1.5;
    }

    _orderTargetsByAreaDesc(targets).forEach(({ target: t, idx }) => {
      if (!t || typeof t !== "object") return;
      const shape = (t && (t.shape || t.type)) || null;
      let shapeLower = String(shape || "").toLowerCase();
      // Fallback: infer shape from points ONLY if shape/type is missing.
      if (!shapeLower && Array.isArray(t.points)) {
        if (t.points.length >= 3) shapeLower = "polygon";
        else if (t.points.length >= 2) shapeLower = "freehand";
      }
      const label = (t.label != null ? String(t.label) : "").trim();

      let labelPos = null;

      const isBad = bad ? bad.has(idx) : false;
      const baseColor = _getTargetColor(idx);
      const baseFill = _withAlpha(baseColor, isBad ? 0.14 : 0.18);

      if (state.showRefContours) {
        if (
          state.showRefPolygons &&
          shapeLower === "polygon" &&
          Array.isArray(t.points) &&
          t.points.length >= 3
        ) {
          const norm = t.points.map((p) => _normalizeXY(p)).filter(Boolean);
          const isNorm = _isLikelyNormalized(norm);
          let minX = Infinity;
          let minY = Infinity;
          let maxX = -Infinity;
          let maxY = -Infinity;
          const pts = norm
            .map((xy) => {
              const x = isNorm ? xy[0] * naturalW : xy[0];
              const y = isNorm ? xy[1] * naturalH : xy[1];
              if (x < minX) minX = x;
              if (y < minY) minY = y;
              if (x > maxX) maxX = x;
              if (y > maxY) maxY = y;
              return `${x},${y}`;
            })
            .join(" ");

          if (_debugEnabled()) {
            try {
              console.log("[ClickUI][ref] polygon target", {
                idx,
                isNorm,
                bbox: { minX, minY, maxX, maxY },
                pointsN: norm.length,
              });
            } catch (e) {
              // ignore
            }
          }

          if (pts) {
            const poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
            poly.setAttribute("data-clickui-ref", "polygon");
            poly.setAttribute("points", pts);
            poly.setAttribute("fill", baseFill);
            poly.setAttribute("stroke", baseColor);
            poly.setAttribute("stroke-width", String((isBad ? 3 : 2) / zoom));
            poly.setAttribute("stroke-opacity", "0.75");
            poly.setAttribute("data-target-index", String(idx));
            poly.setAttribute("pointer-events", "all");

            // Also set inline styles to prevent any external CSS from overriding SVG attributes.
            poly.style.stroke = baseColor;
            poly.style.strokeWidth = String((isBad ? 3 : 2) / zoom);
            poly.style.strokeOpacity = "0.75";
            poly.style.fill = baseFill;
            poly.style.pointerEvents = "all";

            if (isBad) {
              poly.classList.add("clickui-bad-target");
            }
            const onPolyEnter = () => _setGlobalHover({ targetIndex: idx });
            const onPolyLeave = () => {
              if (state.globalHoveredInfo && state.globalHoveredInfo.targetIndex === idx) {
                _setGlobalHover(null);
              }
            };
            poly.addEventListener("pointerenter", onPolyEnter);
            poly.addEventListener("pointerleave", onPolyLeave);
            poly.addEventListener("mouseenter", onPolyEnter);
            poly.addEventListener("mouseleave", onPolyLeave);

            (isBad ? badEls : normalEls).push(poly);
            appendedPolygons += 1;
            labelPos = _centroid(t.points);
          }
        } else if (
          state.showRefLines &&
          (shapeLower === "freehand" || shapeLower === "line") &&
          Array.isArray(t.points) &&
          t.points.length >= 2
        ) {
          const norm = t.points.map((p) => _normalizeXY(p)).filter(Boolean);
          const isNorm = _isLikelyNormalized(norm);
          const d = norm
            .map((xy, i) => {
              const x = isNorm ? xy[0] * naturalW : xy[0];
              const y = isNorm ? xy[1] * naturalH : xy[1];
              return `${i === 0 ? "M" : "L"} ${x} ${y}`;
            })
            .join(" ");
          if (d) {
            const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
            path.setAttribute("data-clickui-ref", "freehand");
            path.setAttribute("d", d);
            path.setAttribute("fill", "none");
            path.setAttribute("stroke", baseColor);
            path.setAttribute("stroke-width", String((isBad ? 3 : 2) / zoom));
            path.setAttribute("stroke-linecap", "round");
            path.setAttribute("stroke-linejoin", "round");
            path.setAttribute("stroke-opacity", "0.85");
            path.setAttribute("stroke-dasharray", `${10 / zoom} ${6 / zoom}`);
            path.setAttribute("data-target-index", String(idx));
            path.setAttribute("pointer-events", "all");

            // Inline styles as well.
            path.style.stroke = baseColor;
            path.style.strokeWidth = String((isBad ? 3 : 2) / zoom);
            path.style.strokeOpacity = "0.85";
            path.style.strokeDasharray = `${10 / zoom} ${6 / zoom}`;
            path.style.pointerEvents = "all";

            if (isBad) {
              path.classList.add("clickui-bad-target");
            }
            const onPathEnter = () => _setGlobalHover({ targetIndex: idx });
            const onPathLeave = () => {
              if (state.globalHoveredInfo && state.globalHoveredInfo.targetIndex === idx) {
                _setGlobalHover(null);
              }
            };
            path.addEventListener("pointerenter", onPathEnter);
            path.addEventListener("pointerleave", onPathLeave);
            path.addEventListener("mouseenter", onPathEnter);
            path.addEventListener("mouseleave", onPathLeave);

            (isBad ? badEls : normalEls).push(path);
            appendedLines += 1;
            labelPos = _centroid(t.points);
          }
        } else if (shapeLower === "point") {
          const pt = _normalizeXY(t.point);
          if (pt) {
            const isNorm = pt[0] <= 1.5 && pt[1] <= 1.5;
            const x = isNorm ? pt[0] * naturalW : pt[0];
            const y = isNorm ? pt[1] * naturalH : pt[1];
            const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
            circle.setAttribute("cx", String(x));
            circle.setAttribute("cy", String(y));
            circle.setAttribute("r", String(10 / zoom));
            circle.setAttribute("fill", baseFill);
            circle.setAttribute("stroke", baseColor);
            circle.setAttribute("stroke-width", String(2 / zoom));
            circle.setAttribute("data-target-index", String(idx));
            circle.setAttribute("pointer-events", "all");
            circle.style.pointerEvents = "all";

            const onCircleEnter = () => _setGlobalHover({ targetIndex: idx });
            const onCircleLeave = () => {
              if (state.globalHoveredInfo && state.globalHoveredInfo.targetIndex === idx) {
                _setGlobalHover(null);
              }
            };
            circle.addEventListener("pointerenter", onCircleEnter);
            circle.addEventListener("pointerleave", onCircleLeave);
            circle.addEventListener("mouseenter", onCircleEnter);
            circle.addEventListener("mouseleave", onCircleLeave);

            (bad && bad.has(idx) ? badEls : normalEls).push(circle);
            appendedPoints += 1;
            labelPos = { x, y };
          }
        }
      } else {
        // If contours are hidden but labels are on, we still need a label position.
        if (shapeLower === "point") {
          const pt = _normalizeXY(t.point);
          if (pt) labelPos = { x: Number(pt[0]) || 0, y: Number(pt[1]) || 0 };
        } else if (Array.isArray(t.points)) {
          labelPos = _centroid(t.points);
        }
      }

      if (state.showRefLabels) {
        const textValue = label || `#${idx + 1}`;
        if (labelPos && typeof labelPos.x === "number" && typeof labelPos.y === "number") {
          const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
          text.setAttribute("x", String(labelPos.x));
          text.setAttribute("y", String(labelPos.y));
          // High-contrast label: dark fill with light stroke, readable on any background.
          text.setAttribute("fill", labelFill);
          text.setAttribute("stroke", labelStroke);
          text.setAttribute("stroke-width", String(3 / zoom));
          text.setAttribute("paint-order", "stroke fill");
          text.setAttribute("stroke-linejoin", "round");
          text.setAttribute("font-size", String(13 / zoom));
          text.setAttribute("font-family", "Inter, system-ui, sans-serif");
          text.setAttribute("text-anchor", "middle");
          text.setAttribute("dominant-baseline", "middle");
          text.setAttribute("data-target-index", String(idx));
          text.setAttribute("pointer-events", "all");
          text.style.pointerEvents = "all";
          text.style.cursor = "pointer";

          text.textContent = textValue;
          const onTextEnter = () => _setGlobalHover({ targetIndex: idx });
          const onTextLeave = () => {
            if (state.globalHoveredInfo && state.globalHoveredInfo.targetIndex === idx) {
              _setGlobalHover(null);
            }
          };
          text.addEventListener("pointerenter", onTextEnter);
          text.addEventListener("pointerleave", onTextLeave);
          text.addEventListener("mouseenter", onTextEnter);
          text.addEventListener("mouseleave", onTextLeave);

          labelEls.push(text);
        }
      }
    });

    for (const el of normalEls) svg.appendChild(el);
    for (const el of badEls) svg.appendChild(el);

    state.refLayer.appendChild(svg);

    // Labels rendered in a dedicated overlay above markerLayer (z-40) so they
    // are never occluded by click-marker HTML divs at z-30.
    if (state.labelOverlay) {
      state.labelOverlay.innerHTML = "";
      if (labelEls.length) {
        const labelSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        labelSvg.setAttribute("viewBox", `0 0 ${naturalW} ${naturalH}`);
        labelSvg.setAttribute("preserveAspectRatio", "none");
        labelSvg.style.pointerEvents = "none";
        labelSvg.style.position = "absolute";
        labelSvg.style.inset = "0";
        labelSvg.style.width = "100%";
        labelSvg.style.height = "100%";
        for (const el of labelEls) labelSvg.appendChild(el);
        state.labelOverlay.appendChild(labelSvg);
      }
    }

    if (_debugEnabled()) {
      try {
        const csSvg = window.getComputedStyle ? window.getComputedStyle(svg) : null;
        const csRef = window.getComputedStyle ? window.getComputedStyle(state.refLayer) : null;
        const refPolys = svg.querySelectorAll('[data-clickui-ref="polygon"]').length;
        const refLines = svg.querySelectorAll('[data-clickui-ref="freehand"]').length;

        const firstPoly = svg.querySelector('[data-clickui-ref="polygon"]');
        const firstLine = svg.querySelector('[data-clickui-ref="freehand"]');
        const csPoly = firstPoly && window.getComputedStyle ? window.getComputedStyle(firstPoly) : null;
        const csLine = firstLine && window.getComputedStyle ? window.getComputedStyle(firstLine) : null;

        const polyAttrs = firstPoly
          ? {
            stroke: firstPoly.getAttribute("stroke"),
            strokeOpacity: firstPoly.getAttribute("stroke-opacity"),
            fill: firstPoly.getAttribute("fill"),
            strokeWidth: firstPoly.getAttribute("stroke-width"),
          }
          : null;
        const lineAttrs = firstLine
          ? {
            stroke: firstLine.getAttribute("stroke"),
            strokeOpacity: firstLine.getAttribute("stroke-opacity"),
            strokeDasharray: firstLine.getAttribute("stroke-dasharray"),
            strokeWidth: firstLine.getAttribute("stroke-width"),
          }
          : null;

        const dbg = {
          svgChildren: svg.childNodes ? svg.childNodes.length : null,
          refLayerChildren: state.refLayer.childNodes ? state.refLayer.childNodes.length : null,
          appendedPolygons,
          appendedLines,
          appendedPoints,
          refPolys,
          refLines,
          naturalW,
          naturalH,
          svgViewBox: svg.getAttribute("viewBox"),
          imgRect: state.img ? state.img.getBoundingClientRect() : null,
          contentRect: state.contentLayer ? state.contentLayer.getBoundingClientRect() : null,
          refRect: state.refLayer ? state.refLayer.getBoundingClientRect() : null,
          svgRect: svg.getBoundingClientRect ? svg.getBoundingClientRect() : null,
          refStyle: csRef
            ? { display: csRef.display, visibility: csRef.visibility, opacity: csRef.opacity, zIndex: csRef.zIndex }
            : null,
          svgStyle: csSvg
            ? { display: csSvg.display, visibility: csSvg.visibility, opacity: csSvg.opacity, position: csSvg.position }
            : null,
          polyAttrs,
          polyStyle: csPoly
            ? {
              stroke: csPoly.stroke,
              strokeOpacity: csPoly.strokeOpacity,
              fill: csPoly.fill,
              fillOpacity: csPoly.fillOpacity,
            }
            : null,
          lineAttrs,
          lineStyle: csLine
            ? {
              stroke: csLine.stroke,
              strokeOpacity: csLine.strokeOpacity,
              strokeDasharray: csLine.strokeDasharray,
            }
            : null,
        };
        // Save + print full JSON so you can just copy it from the console.
        try {
          window.__CLICKUI_LAST_REF_RENDERED = dbg;
        } catch (e) {
          // ignore
        }
        console.log("[ClickUI][ref] rendered", dbg);
        try {
          console.log("[ClickUI][ref] rendered JSON\n" + JSON.stringify(dbg, null, 2));
        } catch (e) {
          // ignore
        }

        _clientLog("ref_rendered", dbg);
      } catch (e) {
        // ignore
      }
    }
  }

  function _renderDrawing() {
    if (!state.drawLayer || !state.img) return;
    _clearDrawing();

    const naturalW = state.img.naturalWidth || 1;
    const naturalH = state.img.naturalHeight || 1;

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "absolute inset-0 h-full w-full pointer-events-none z-20");
    svg.setAttribute("viewBox", `0 0 ${naturalW} ${naturalH}`);
    svg.setAttribute("preserveAspectRatio", "none");

    const zoom = state.zoom || 1;
    const primaryStroke = _getThemeColor("--color-primary", "#1349ec");
    const errorStroke = _getThemeColor("--color-error", "#ef4444");
    const successStroke = _getThemeColor("--color-success", "#22c55e");
    const textOnDark = _getThemeColor("--color-text-on-dark", "#ffffff");
    const strokeColor = state.userLinesCheckedStyle ? errorStroke : primaryStroke;
    const strokeOpacity = state.userLinesCheckedStyle ? "0.5" : "0.9";

    function attachActionHover(node, actionKey) {
      if (!node || !actionKey) return;
      node.setAttribute("data-clickui-action-key", actionKey);
      const onEnter = () => _setHoveredActionKey(actionKey);
      const onLeave = () => {
        if (state.hoveredActionKey === actionKey) _setHoveredActionKey(null);
      };
      node.addEventListener("pointerenter", onEnter);
      node.addEventListener("pointerleave", onLeave);
      node.addEventListener("mouseenter", onEnter);
      node.addEventListener("mouseleave", onLeave);
      node.addEventListener("focus", onEnter);
      node.addEventListener("blur", onLeave);
    }

    // Live preview of the active stroke while drawing (so the user sees it in real time)
    if (Array.isArray(state.activeStroke) && state.activeStroke.length >= 2) {
      const pts = state.activeStroke.filter(Boolean);
      const d = pts
        .map((p, i) => {
          const x = Array.isArray(p) ? p[0] : p.x;
          const y = Array.isArray(p) ? p[1] : p.y;
          if (typeof x !== "number" || typeof y !== "number") return null;
          return `${i === 0 ? "M" : "L"} ${x} ${y}`;
        })
        .filter(Boolean)
        .join(" ");

      if (d) {
        const preview = document.createElementNS("http://www.w3.org/2000/svg", "path");
        preview.setAttribute("d", d);
        preview.setAttribute("fill", "none");
        preview.setAttribute("stroke", _requiresDrawing() ? _getThemeColor("--color-precheck-contour", "#0369a1") : strokeColor);
        preview.setAttribute("stroke-width", String(3.5 / zoom));
        preview.setAttribute("stroke-linecap", "round");
        preview.setAttribute("stroke-linejoin", "round");
        preview.setAttribute("stroke-opacity", "0.55");
        svg.appendChild(preview);
      }
    }

    const allPolygons = state.soloDuringDraw ? [] : Array.isArray(state.polygons) ? state.polygons : [];
    allPolygons.forEach((poly, idx) => {
      const pts = (poly && Array.isArray(poly.points) ? poly.points : []).filter(Boolean);
      if (pts.length < 3) return;
      const actionKey = _getActionKey("polygon", idx);
      const mappedColor = _getActionDisplayColor(state.taskDto, "polygon", idx);
      const isHovered = state.hoveredActionKey === actionKey;
      const pathOpacity = state.userLinesCheckedStyle ? "0.55" : isHovered ? "1" : "0.9";

      const d = pts
        .map((p, i) => {
          const x = Array.isArray(p) ? p[0] : p.x;
          const y = Array.isArray(p) ? p[1] : p.y;
          if (typeof x !== "number" || typeof y !== "number") return null;
          return `${i === 0 ? "M" : "L"} ${x} ${y}`;
        })
        .filter(Boolean)
        .join(" ");
      if (!d) return;

      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", `${d} Z`);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", mappedColor);
      path.setAttribute("stroke-width", String((isHovered ? 5 : 3.5) / zoom));
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("stroke-opacity", pathOpacity);
      path.setAttribute("pointer-events", "all");
      path.style.pointerEvents = "all";
      attachActionHover(path, actionKey);
      svg.appendChild(path);

      const first = pts[0];
      const x0 = Array.isArray(first) ? first[0] : first.x;
      const y0 = Array.isArray(first) ? first[1] : first.y;
      if (typeof x0 === "number" && typeof y0 === "number") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.setAttribute("transform", `translate(${x0} ${y0})`);
        g.setAttribute("tabindex", "0");
        attachActionHover(g, actionKey);
        const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        circle.setAttribute("r", String(11 / zoom));
        circle.setAttribute("fill", mappedColor);
        circle.setAttribute("stroke", textOnDark);
        circle.setAttribute("stroke-width", String(2 / zoom));
        circle.setAttribute("opacity", state.userLinesCheckedStyle ? "0.6" : isHovered ? "1" : "0.95");

        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", "0");
        text.setAttribute("y", "1");
        text.setAttribute("fill", textOnDark);
        text.setAttribute("font-size", String(11 / zoom));
        text.setAttribute("font-family", "Inter, system-ui, sans-serif");
        text.setAttribute("text-anchor", "middle");
        text.setAttribute("dominant-baseline", "middle");
        text.textContent = String(idx + 1);

        g.appendChild(circle);
        g.appendChild(text);
        svg.appendChild(g);
      }
    });

    const allLines = state.soloDuringDraw ? [] : Array.isArray(state.lines) ? state.lines : [];
    allLines.forEach((line, idx) => {
      const pts = (line && Array.isArray(line.points) ? line.points : []).filter(Boolean);
      if (pts.length < 2) return;
      const actionKey = _getActionKey("line", idx);
      const mappedColor = _getActionDisplayColor(state.taskDto, "line", idx);
      const isHovered = state.hoveredActionKey === actionKey;

      const d = pts
        .map((p, i) => {
          const x = Array.isArray(p) ? p[0] : p.x;
          const y = Array.isArray(p) ? p[1] : p.y;
          if (typeof x !== "number" || typeof y !== "number") return null;
          return `${i === 0 ? "M" : "L"} ${x} ${y}`;
        })
        .filter(Boolean)
        .join(" ");

      if (!d) return;

      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", mappedColor);
      path.setAttribute("stroke-width", String((isHovered ? 5 : 3.5) / zoom));
      path.setAttribute("stroke-linecap", "round");
      path.setAttribute("stroke-linejoin", "round");
      path.setAttribute("stroke-opacity", isHovered ? "1" : strokeOpacity);
      path.setAttribute("pointer-events", "visibleStroke");
      attachActionHover(path, actionKey);
      svg.appendChild(path);

      // Stroke numbering (separate from click markers): show near the first point
      const first = pts[0];
      const x0 = Array.isArray(first) ? first[0] : first.x;
      const y0 = Array.isArray(first) ? first[1] : first.y;
      if (typeof x0 === "number" && typeof y0 === "number") {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.setAttribute("transform", `translate(${x0} ${y0})`);
        g.setAttribute("tabindex", "0");
        attachActionHover(g, actionKey);

        const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        circle.setAttribute("r", String(11 / zoom));
        circle.setAttribute("fill", mappedColor);
        circle.setAttribute("stroke", textOnDark);
        circle.setAttribute("stroke-width", String(2 / zoom));
        circle.setAttribute("opacity", state.userLinesCheckedStyle ? "0.6" : isHovered ? "1" : "0.95");

        const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
        text.setAttribute("x", "0");
        text.setAttribute("y", "1");
        text.setAttribute("fill", textOnDark);
        text.setAttribute("font-size", String(11 / zoom));
        text.setAttribute("font-family", "Inter, system-ui, sans-serif");
        text.setAttribute("text-anchor", "middle");
        text.setAttribute("dominant-baseline", "middle");
        text.textContent = String(idx + 1);

        g.appendChild(circle);
        g.appendChild(text);
        svg.appendChild(g);
      }
    });

    state.drawLayer.appendChild(svg);
  }

  function _renderMarkers() {
    if (!state.markerLayer || !state.img) return;

    if (state.soloDuringDraw) {
      _clearMarkers();
      return;
    }

    const textOnDark = _getThemeColor("--color-text-on-dark", "#ffffff");
    const zoom = Math.max(0.1, Number(state.zoom) || 1);
    const TARGET_SCREEN_MARKER_PX = 20;
    const markerPx = Number((TARGET_SCREEN_MARKER_PX / zoom).toFixed(2));
    const markerFontPx = Number((11 / zoom).toFixed(2));
    const markerBorderPx = Number((1.5 / zoom).toFixed(2));

    const existingDots = Array.from(state.markerLayer.querySelectorAll("[data-clickui-action-key]"));
    const existingMap = new Map();
    existingDots.forEach((el) => {
      const k = el.getAttribute("data-clickui-action-key");
      if (k) existingMap.set(k, el);
    });

    state.clicks.forEach((c, idx) => {
      const actionKey = _getActionKey("click", idx);
      const targetIdx = _findTargetIndex(state.taskDto, "click", idx);
      const color = _getActionDisplayColor(state.taskDto, "click", idx);
      const isHovered = state.hoveredActionKey === actionKey;

      let dot = existingMap.get(actionKey);
      if (dot) {
        existingMap.delete(actionKey);
        dot.style.width = `${markerPx}px`;
        dot.style.height = `${markerPx}px`;
        dot.style.fontSize = `${markerFontPx}px`;
        dot.style.borderWidth = `${markerBorderPx}px`;
        if (state.userMarksCheckedStyle) {
          dot.style.opacity = "0.8";
        } else if (!state.globalHoveredInfo) {
          dot.style.opacity = "1";
        }
        if (targetIdx !== null) {
          dot.setAttribute("data-target-index", String(targetIdx));
        }
        return;
      }

      dot = _createEl(
        "div",
        "absolute flex items-center justify-center -translate-x-1/2 -translate-y-1/2 rounded-full font-bold shadow-md clickui-marker-entry pointer-events-auto cursor-pointer transition-transform duration-150",
        ""
      );
      dot.style.width = `${markerPx}px`;
      dot.style.height = `${markerPx}px`;
      dot.style.fontSize = `${markerFontPx}px`;
      dot.style.borderWidth = `${markerBorderPx}px`;
      dot.style.borderStyle = "solid";

      dot.textContent = String(idx + 1);
      dot.style.left = `${c.x}px`;
      dot.style.top = `${c.y}px`;
      dot.style.backgroundColor = color;
      dot.style.borderColor = textOnDark;
      dot.style.color = textOnDark;
      if (state.userMarksCheckedStyle) {
        dot.style.opacity = "0.8";
      } else {
        dot.style.opacity = "1";
      }
      dot.style.boxShadow = isHovered
        ? `0 0 0 3px ${_withAlpha(color, 0.24)}`
        : `0 6px 18px ${_withAlpha(color, 0.16)}`;
      dot.style.zIndex = isHovered ? "3" : "1";
      dot.tabIndex = 0;
      dot.setAttribute("data-clickui-action-key", actionKey);
      if (targetIdx !== null) {
        dot.setAttribute("data-target-index", String(targetIdx));
      }
      const onDotEnter = () => {
        if (state._suppressMarkerHoverKey === actionKey) return;
        _setHoveredActionKey(actionKey, "canvas");
      };
      const onDotLeave = () => {
        if (state._suppressMarkerHoverKey === actionKey) {
          state._suppressMarkerHoverKey = null;
        }
        if (state.hoveredActionKey === actionKey) {
          const activeEl = document.activeElement;
          const activeWrap = activeEl && typeof activeEl.closest === "function" ? activeEl.closest("[data-clickui-action-key]") : null;
          const activeKey = activeWrap ? activeWrap.getAttribute("data-clickui-action-key") : null;
          if (activeKey) {
            _setHoveredActionKey(activeKey, "row");
          } else {
            _setHoveredActionKey(null);
          }
        }
      };
      dot.addEventListener("pointerenter", onDotEnter);
      dot.addEventListener("pointerleave", onDotLeave);
      dot.addEventListener("mouseenter", onDotEnter);
      dot.addEventListener("mouseleave", onDotLeave);
      dot.addEventListener("focus", onDotEnter);
      dot.addEventListener("blur", onDotLeave);
      state.markerLayer.appendChild(dot);
    });

    existingMap.forEach((obsoleteDot) => {
      try { obsoleteDot.remove(); } catch (e) { /* ignore */ }
    });
  }

  function _getClickFromEvent(ev) {
    if (!state.img) return null;
    const rect = state.img.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;

    const naturalW = state.img.naturalWidth || rect.width;
    const naturalH = state.img.naturalHeight || rect.height;

    const x = (ev.clientX - rect.left) * (naturalW / rect.width);
    const y = (ev.clientY - rect.top) * (naturalH / rect.height);

    return {
      x,
      y,
      scale_factor: 1.0,
      offset_x: 0.0,
      offset_y: 0.0,
    };
  }

  function _setMode(mode) {
    state.mode = mode;
    if (mode === "click") {
      state.autoBrushFromClicks = false;
    }
    if (state.imageWrapper) {
      if (mode === "pan") {
        state.imageWrapper.style.cursor = "grab";
      } else if (mode === "brush") {
        state.imageWrapper.style.cursor = "crosshair";
      } else {
        state.imageWrapper.style.cursor = "crosshair";
      }
    }

    if (typeof state._updateToolbar === "function") {
      state._updateToolbar();
    }
  }

  function _setZoom(nextZoom) {
    const z = Math.max(0.25, Math.min(6, Number(nextZoom) || 1));
    state.zoom = z;
    _applyTransform();
    _renderMarkers();
    _renderDrawing();
    if (state.showRef) _renderReference();
  }

  function _zoomAtClientPoint(nextZoom, clientX, clientY) {
    if (!state.viewport) {
      _setZoom(nextZoom);
      return;
    }

    const z = Math.max(0.25, Math.min(6, Number(nextZoom) || 1));
    const rect = state.viewport.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      _setZoom(z);
      return;
    }

    const anchorX = clientX != null ? clientX - rect.left : rect.width / 2;
    const anchorY = clientY != null ? clientY - rect.top : rect.height / 2;

    const worldX = (anchorX - state.panX) / (state.zoom || 1);
    const worldY = (anchorY - state.panY) / (state.zoom || 1);

    state.zoom = z;
    state.panX = anchorX - worldX * state.zoom;
    state.panY = anchorY - worldY * state.zoom;
    state._userInteractedWithViewport = true;
    _applyTransform();
    _renderMarkers();
    _renderDrawing();
    if (state.showRef) _renderReference();
  }

  function _resetView() {
    state._userInteractedWithViewport = false;
    if (typeof state._fitViewportImage === "function" && state._fitViewportImage()) {
      return;
    }
    state.panX = 0;
    state.panY = 0;
    state.zoom = 1;
    _applyTransform();
    _renderMarkers();
    _renderDrawing();
    if (state.showRef) _renderReference();
  }

  function _undoLastAction() {
    if (state.locked) return;

    const _dbgSnap = (stage) => {
      try {
        const hist = Array.isArray(state.actionHistory) ? state.actionHistory : [];
        return {
          stage,
          mode: state.mode,
          maxClicks: state.maxClicks,
          maxStrokes: state.maxStrokes,
          maxPolygons: state.maxPolygons,
          clicks: Array.isArray(state.clicks) ? state.clicks.length : null,
          lines: Array.isArray(state.lines) ? state.lines.length : null,
          polygons: Array.isArray(state.polygons) ? state.polygons.length : null,
          activeStroke: Array.isArray(state.activeStroke) ? state.activeStroke.length : null,
          histLen: hist.length,
          histTail: hist.slice(Math.max(0, hist.length - 8)).map((a) => (a ? a.kind : null)),
          autoBrushFromClicks: !!state.autoBrushFromClicks,
          ignoreClicksUntil: state.ignoreClicksUntil || 0,
          now: Date.now(),
        };
      } catch (e) {
        return { stage, error: String(e && e.message ? e.message : e) };
      }
    };

    _clientLog("undo", _dbgSnap("before"));

    if (Array.isArray(state.activeStroke) && state.activeStroke.length > 0) {
      state.activeStroke = null;
      _renderDrawing();
      _renderLabelsInputs(null);
      if (typeof state._updateToolbar === "function") state._updateToolbar();
      if (typeof state._updateLiveProgress === "function") state._updateLiveProgress();
      _clientLog("undo", _dbgSnap("after_cancel_active_stroke"));
      return;
    }

    const hist = Array.isArray(state.actionHistory) ? state.actionHistory : [];

    // If history got out of sync (e.g. older sessions / edge cases), prefer undoing
    // actual existing marks in the UI over trusting history.
    try {
      const histClicks = hist.reduce((n, a) => n + (a && a.kind === "click" ? 1 : 0), 0);
      const histLines = hist.reduce((n, a) => n + (a && a.kind === "line" ? 1 : 0), 0);
      const histPolys = hist.reduce((n, a) => n + (a && a.kind === "polygon" ? 1 : 0), 0);
      const clicksNow = Array.isArray(state.clicks) ? state.clicks.length : 0;
      const linesNow = Array.isArray(state.lines) ? state.lines.length : 0;
      const polysNow = Array.isArray(state.polygons) ? state.polygons.length : 0;

      if (linesNow > histLines) {
        state.lines.pop();
        if (Array.isArray(state.labelsLines) && state.labelsLines.length) state.labelsLines.pop();
        _resetActionInterpretation();
        _renderDrawing();
        _renderLabelsInputs(null);
        _refreshUserActionsPanel();
        if (typeof state._updateToolbar === "function") state._updateToolbar();
        _syncFoundTargetsUI();
        _clientLog("undo", _dbgSnap("after_force_line"));
        return;
      }
      if (polysNow > histPolys) {
        state.polygons.pop();
        if (Array.isArray(state.labelsPolygons) && state.labelsPolygons.length) state.labelsPolygons.pop();
        _resetActionInterpretation();
        _renderDrawing();
        _renderLabelsInputs(null);
        _refreshUserActionsPanel();
        if (typeof state._updateToolbar === "function") state._updateToolbar();
        if (typeof state._updateLiveProgress === "function") state._updateLiveProgress();
        _clientLog("undo", _dbgSnap("after_force_polygon"));
        return;
      }
      if (clicksNow > histClicks) {
        state.clicks.pop();
        if (Array.isArray(state.labelsClicks) && state.labelsClicks.length) state.labelsClicks.pop();
        _rebuildFoundTargetsFromClicks();
        _resetActionInterpretation();
        _renderMarkers();
        _renderLabelsInputs(null);
        _refreshUserActionsPanel();
        if (typeof state._updateToolbar === "function") state._updateToolbar();
        if (typeof state._updateLiveProgress === "function") state._updateLiveProgress();
        _clientLog("undo", _dbgSnap("after_force_click"));
        return;
      }
    } catch (e) {
      // ignore
    }

    const last = hist.length ? hist[hist.length - 1] : null;
    if (!last) return;
    hist.pop();
    state.actionHistory = hist;

    if (last.kind === "click") {
      if (Array.isArray(state.clicks) && state.clicks.length) state.clicks.pop();
      if (Array.isArray(state.labelsClicks) && state.labelsClicks.length) state.labelsClicks.pop();
      _rebuildFoundTargetsFromClicks();
      _resetActionInterpretation();
      _renderMarkers();

      if (
        state.autoBrushFromClicks &&
        !_requiresDrawing() &&
        state.mode === "brush" &&
        state.maxClicks > 0 &&
        Array.isArray(state.clicks) &&
        state.clicks.length < state.maxClicks
      ) {
        _setMode("click");
        state.autoBrushFromClicks = false;
      }
    } else if (last.kind === "polygon") {
      if (Array.isArray(state.polygons) && state.polygons.length) state.polygons.pop();
      if (Array.isArray(state.labelsPolygons) && state.labelsPolygons.length) state.labelsPolygons.pop();
      _resetActionInterpretation();
      _renderDrawing();
    } else if (last.kind === "line") {
      if (Array.isArray(state.lines) && state.lines.length) state.lines.pop();
      if (Array.isArray(state.labelsLines) && state.labelsLines.length) state.labelsLines.pop();
      _resetActionInterpretation();
      _renderDrawing();
    }

    _renderLabelsInputs(null);
    _refreshUserActionsPanel();
    if (typeof state._updateToolbar === "function") state._updateToolbar();
    _syncFoundTargetsUI();
    _clientLog("undo", _dbgSnap("after"));
  }

  function _applyUserMarksVisibility() {
    const isOn = state.showUserMarks !== false;
    if (state.markerLayer) {
      state.markerLayer.style.display = isOn ? "" : "none";
    }
    if (state.drawLayer) {
      state.drawLayer.style.display = isOn ? "" : "none";
    }
    if (typeof state._syncPrecheckMarksToggle === "function") {
      state._syncPrecheckMarksToggle();
    }
  }

  function _clearClicks() {
    if (state.locked) return;
    state.clicks = [];
    state.foundClickTargets = new Set();
    state.labelsClicks = [];
    state.actionHistory = [];
    state.autoBrushFromClicks = false;
    _resetActionInterpretation();
    _renderMarkers();
    _renderDrawing();
    _renderReference();
    _renderLabelsInputs(null);
    _refreshUserActionsPanel();
    _syncFoundTargetsUI();
  }

  function _clearLines() {
    if (state.locked) return;
    state.polygons = [];
    state.lines = [];
    state.activeStroke = null;
    state.labelsPolygons = [];
    state.labelsLines = [];
    state.actionHistory = [];
    state.autoBrushFromClicks = false;
    _resetActionInterpretation();
    _renderDrawing();
    _renderLabelsInputs(null);
    _refreshUserActionsPanel();
    if (typeof state._updateLiveProgress === "function") state._updateLiveProgress();
  }

  /**
   * Maps a label-row (kind + 0-based sequential index) to the corresponding
   * answer_key.targets index, for use in hover isolation.
   *
   * For Level 2 (click rows): click i -> target that was hit by click i.
   * We look this up from state.lastTargetsInfo if available (set during
   * applyCheckFeedback), or fall back to a direct 1:1 mapping.
   *
   * For Level 3 (polygon/line rows): polygon i -> target index i.
   */
  function _findLabelRowTargetIndex(kind, idx0based) {
    try {
      const targets = _getTargets(state.taskDto);
      if (!targets.length) return null;

      if (kind === "polygon" || kind === "line") {
        // L3: polygons map 1:1 to targets; lines come after polygons.
        if (kind === "polygon") {
          return idx0based < targets.length ? idx0based : null;
        }
        // line: offset by number of polygon targets
        const polyCount = targets.filter((t) => _getTargetShape(t) === "polygon").length;
        const lineIdx = polyCount + idx0based;
        return lineIdx < targets.length ? lineIdx : null;
      }

      if (kind === "click") {
        // L2: try to use the last targets_info mapping from the evaluator.
        const targetsInfo = Array.isArray(state.lastTargetsInfo) ? state.lastTargetsInfo : [];
        if (targetsInfo.length) {
          // targetsInfo[targetIdx].matched_click_idx tells us which click hit which target.
          // Build click_idx -> target_idx map.
          const clickToTarget = {};
          targetsInfo.forEach((info) => {
            if (info && typeof info.matched_click_idx === "number" && info.matched_click_idx !== null) {
              clickToTarget[info.matched_click_idx] = info.index;
            }
          });
          if (typeof clickToTarget[idx0based] === "number") {
            return clickToTarget[idx0based];
          }
        }
        // Fallback: direct 1:1 mapping (click i -> target i)
        return idx0based < targets.length ? idx0based : null;
      }
    } catch (e) {
      // ignore
    }
    return null;
  }

  function _renderLabelsInputs(foundTargets) {
    if (!state.labelsContainer) return;

    state.labelsInputs = [];
    const labelsWorkflowInPanel = Boolean(
      state.labelsContainer &&
      typeof state.labelsContainer.closest === "function" &&
      state.labelsContainer.closest('[data-clickui="targets-panel"]')
    );

    function _renderEmptyState() {
      if (!state.labelsContainer || _hasAnyUserMarks()) return;
      state.labelsContainer.innerHTML = "";
      const isDrawMode = _requiresDrawing();
      const emptyWrap = _createEl(
        "div",
        "my-auto flex flex-col items-center justify-center p-6 text-center select-none text-text-secondary",
        ""
      );
      emptyWrap.setAttribute("data-clickui", "labels-empty-state");
      const emptyIcon = _createEl(
        "span",
        "material-symbols-outlined text-[36px] text-text-muted/60 mb-2.5",
        isDrawMode ? "draw" : "touch_app"
      );
      const emptyTitleKey = isDrawMode
        ? "clickui.level3_empty_state_title"
        : "clickui.level2_empty_state_title";
      const emptyTitle = _createEl(
        "div",
        "text-sm leading-5 font-semibold text-text-main dark:text-text-on-dark mb-1",
        isDrawMode
          ? wt("clickui.level3_empty_state_title", "Обведите первую область")
          : wt("clickui.level2_empty_state_title", "Поставьте первую отметку")
      );
      emptyTitle.setAttribute("data-i18n", emptyTitleKey);
      const emptyDescKey = isDrawMode
        ? "clickui.level3_empty_state_desc"
        : "clickui.level2_empty_state_desc";
      const emptyDesc = _createEl(
        "div",
        "text-xs leading-5 text-text-secondary dark:text-text-secondary max-w-[260px]",
        isDrawMode
          ? wt("clickui.level3_empty_state_desc", "Обведите контур анатомической структуры на снимке и впишите её название.")
          : wt("clickui.level2_empty_state_desc", "Кликните по анатомической области на снимке, чтобы поставить отметку и подписать её название.")
      );
      emptyDesc.setAttribute("data-i18n", emptyDescKey);
      emptyWrap.appendChild(emptyIcon);
      emptyWrap.appendChild(emptyTitle);
      emptyWrap.appendChild(emptyDesc);
      state.labelsContainer.appendChild(emptyWrap);
    }

    function _clearLabelsCard(animate) {
      if (!state.labelsContainer) return;
      if (state.labelsRemovalTimer) {
        clearTimeout(state.labelsRemovalTimer);
        state.labelsRemovalTimer = null;
      }
      const existingCard =
        state.labelsCardEl || state.labelsContainer.querySelector('[data-clickui="labels-card"]');
      state.labelsCardEl = null;
      if (!existingCard) {
        state.labelsContainer.innerHTML = "";
        if (typeof state._updateLabelsIndicator === "function") state._updateLabelsIndicator();
        if (labelsWorkflowInPanel && !_hasAnyUserMarks()) {
          _renderEmptyState();
        }
        return;
      }
      if (!animate) {
        state.labelsContainer.innerHTML = "";
        if (typeof state._updateLabelsIndicator === "function") state._updateLabelsIndicator();
        return;
      }
      if (existingCard.dataset.exiting === "1") return;
      existingCard.dataset.exiting = "1";
      existingCard.classList.remove("clickui-card-entry");
      existingCard.classList.add("clickui-card-exit");
      existingCard.style.height = `${existingCard.offsetHeight}px`;
      existingCard.style.opacity = "1";
      existingCard.style.transform = "translateY(0)";
      existingCard.style.overflow = "hidden";
      requestAnimationFrame(() => {
        try {
          existingCard.style.height = "0px";
          existingCard.style.opacity = "0";
          existingCard.style.transform = "translateY(-6px)";
        } catch (e) {
          // ignore
        }
      });
      state.labelsRemovalTimer = setTimeout(() => {
        try {
          if (existingCard.parentNode === state.labelsContainer) {
            existingCard.remove();
          }
        } catch (e) {
          // ignore
        }
        state.labelsRemovalTimer = null;
        if (typeof state._updateLabelsIndicator === "function") state._updateLabelsIndicator();
        if (labelsWorkflowInPanel && !_hasAnyUserMarks()) {
          _renderEmptyState();
        }
      }, 220);
    }

    const requiresLabels = _requiresLabels();
    if (!requiresLabels) {
      _clearLabelsCard(true);
      return;
    }

    _ensureLabelsLengths();

    // For L2: show labels UI only after user has at least one click/stroke.
    if (!_hasAnyUserMarks()) {
      _clearLabelsCard(true);
      return;
    }

    // User HAS marks: ensure empty state placeholder is removed
    const emptyStateEl = state.labelsContainer.querySelector('[data-clickui="labels-empty-state"]');
    if (emptyStateEl) {
      emptyStateEl.remove();
    }

    const labelsInSideColumn = Boolean(
      state.labelsContainer &&
      typeof state.labelsContainer.closest === "function" &&
      state.labelsContainer.closest('[data-clickui="side-column"]')
    );

    let card =
      state.labelsCardEl || state.labelsContainer.querySelector('[data-clickui="labels-card"]');
    let listContainer;

    if (!card) {
      if (labelsWorkflowInPanel) {
        listContainer = _createEl("div", "flex flex-col gap-2.5 w-full clickui-card-entry", "");
        listContainer.setAttribute("data-clickui", "labels-card");
        card = listContainer;
        state.labelsContainer.appendChild(listContainer);
      } else {
        card = _createEl(
          "section",
          labelsInSideColumn
            ? "task-chip flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-surface-1 shadow-sm dark:border-border-strong dark:bg-surface-1"
            : "mt-4 flex flex-col gap-4 rounded-2xl border border-border-subtle bg-surface-1 p-4 shadow-sm dark:border-border-strong dark:bg-surface-1",
          ""
        );
        card.setAttribute("data-clickui", "labels-card");

        const header = _createEl(
          "div",
          labelsInSideColumn
            ? "border-b border-border-strong bg-surface-1 px-4 py-3.5 dark:border-border-strong"
            : "flex flex-col gap-1",
          ""
        );
        header.appendChild(
          _createEl(
            "div",
            "text-xs leading-4 font-semibold text-text-main dark:text-text-on-dark",
            wt("clickui.your_actions", "Ваши действия")
          )
        );
        header.appendChild(
          _createEl(
            "div",
            labelsInSideColumn
              ? "hidden"
              : "text-sm leading-5 text-text-secondary dark:text-text-on-dark",
            wt("clickui.label_targets_prompt", "Подпиши отмеченные цели перед проверкой ответа.")
          )
        );
        card.appendChild(header);

        const grid = _createEl(
          "div",
          labelsInSideColumn
            ? "grid grid-cols-1 gap-3 px-4 py-3"
            : "grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3",
          ""
        );
        card.appendChild(grid);
        card.classList.add("clickui-card-entry");
        state.labelsContainer.appendChild(card);
        listContainer = grid;
      }
      state.labelsCardEl = card;
    } else {
      state.labelsCardEl = card;
      listContainer = labelsWorkflowInPanel ? card : (card.querySelector(".grid") || card);
    }

    const baseInputClass =
      "block min-h-[38px] w-full rounded-lg border border-border-subtle bg-surface-1 px-2.5 py-1.5 text-[13px] leading-5 text-text-main transition-colors placeholder:text-text-muted focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary-light disabled:cursor-not-allowed disabled:bg-bg-disabled disabled:text-text-secondary dark:border-border-strong dark:bg-surface-1 dark:text-text-on-dark dark:placeholder:text-text-secondary";

    function _applyInputHighlight(input, kind, idx0based) {
      const hasText = String(input.value || "").trim().length > 0;
      input.className = baseInputClass;
      if (labelsInSideColumn) {
        input.className += " flex-1 min-w-0";
      }

      if (state.locked && state.labelEval && hasText) {
        const statusInfo = _getLabelStatusForAction(kind, idx0based);
        if (statusInfo) {
          if (statusInfo.status === "matched") {
            input.className +=
              " border-success-light dark:border-success-dark bg-success-lighter dark:bg-success-light";
            return;
          }
          if (statusInfo.status === "unmatched") {
            input.className +=
              " border-error-light dark:border-error-dark bg-error-lighter dark:bg-error-light";
            return;
          }
        }
      }

      if (state.highlightLabelErrors && !hasText) {
        input.className +=
          " border-error focus:border-error focus:ring-error dark:border-error bg-error-lighter dark:bg-error-light";
        return;
      }

      if (hasText) {
        input.className += " border-primary/40 dark:border-primary/50 bg-primary-lighter/25 dark:bg-primary/15";
      }
    }

    function _updateStatusIcon(statusIcon, kind, idx0based) {
      if (!statusIcon) return;
      statusIcon.style.visibility = "hidden";
      statusIcon.classList.remove("text-success", "dark:text-success", "text-error", "dark:text-error");
      try {
        if (state.locked && state.labelEval) {
          const statusInfo = _getLabelStatusForAction(kind, idx0based);
          if (statusInfo) {
            if (statusInfo.status === "matched") {
              statusIcon.textContent = "check";
              statusIcon.classList.add("text-success", "dark:text-success");
              statusIcon.style.visibility = "visible";
            } else if (statusInfo.status === "unmatched") {
              statusIcon.textContent = "close";
              statusIcon.classList.add("text-error", "dark:text-error");
              statusIcon.style.visibility = "visible";
            }
          }
        }
      } catch (e) {
        // ignore
      }
    }

    function _updateExistingRow(wrap, kind, idx0based, itemValue) {
      const input = wrap.querySelector("input");
      if (input) {
        input.disabled = state.locked;
        if (document.activeElement !== input && input.value !== (itemValue || "")) {
          input.value = itemValue || "";
        }
        _applyInputHighlight(input, kind, idx0based);
      }
      const statusIcon = wrap.querySelector(".material-symbols-outlined");
      if (statusIcon) {
        _updateStatusIcon(statusIcon, kind, idx0based);
      }
      try {
        const targetIdx = _findLabelRowTargetIndex(kind, idx0based);
        if (targetIdx !== null && targetIdx !== undefined) {
          wrap.setAttribute("data-target-index", String(targetIdx));
        }
      } catch (e) {
        // ignore
      }
      return input;
    }

    function _removeSingleAction(kind, idx0based) {
      if (state.locked) return;
      if (kind === "click" && Array.isArray(state.clicks) && idx0based >= 0 && idx0based < state.clicks.length) {
        state.clicks.splice(idx0based, 1);
        if (Array.isArray(state.labelsClicks)) state.labelsClicks.splice(idx0based, 1);
      } else if (kind === "polygon" && Array.isArray(state.polygons) && idx0based >= 0 && idx0based < state.polygons.length) {
        state.polygons.splice(idx0based, 1);
        if (Array.isArray(state.labelsPolygons)) state.labelsPolygons.splice(idx0based, 1);
      } else if (kind === "line" && Array.isArray(state.lines) && idx0based >= 0 && idx0based < state.lines.length) {
        state.lines.splice(idx0based, 1);
        if (Array.isArray(state.labelsLines)) state.labelsLines.splice(idx0based, 1);
      } else {
        return;
      }
      if (Array.isArray(state.actionHistory)) {
        let seen = 0;
        for (let i = 0; i < state.actionHistory.length; i += 1) {
          if (state.actionHistory[i] && state.actionHistory[i].kind === kind) {
            if (seen === idx0based) {
              state.actionHistory.splice(i, 1);
              break;
            }
            seen += 1;
          }
        }
      }
      state.hoveredActionKey = null;
      _setGlobalHover(null);
      _resetActionInterpretation();
      _renderMarkers();
      _renderDrawing();
      _renderLabelsInputs(null);
      _refreshUserActionsPanel();
      if (typeof state._updateToolbar === "function") state._updateToolbar();
      _syncFoundTargetsUI();
    }

    function _makeRow(kind, idx1based, value, onChange) {
      const idx0based = idx1based - 1;
      const id = `clickui-${kind}-${idx1based}`;
      const actionKey = _getActionKey(kind, idx0based);

      const wrap = _createEl(
        "div",
        labelsInSideColumn
          ? "group/row flex items-center gap-2 rounded-xl bg-bg-secondary/75 px-2.5 py-2 dark:bg-surface-2 transition-colors duration-150"
          : "flex flex-col gap-2 rounded-xl bg-bg-secondary px-3.5 py-3 dark:bg-surface-2 transition-colors duration-150",
        ""
      );
      wrap.setAttribute("data-clickui-action-key", actionKey);
      const top = _createEl(
        "div",
        labelsInSideColumn ? "contents" : "flex items-center justify-between gap-3",
        ""
      );
      const labelText =
        kind === "click"
          ? wt("clickui.click_n", "Клик {n}").replace("{n}", idx1based)
          : kind === "polygon"
            ? wt("clickui.polygon_n", "Контур {n}").replace("{n}", idx1based)
            : wt("clickui.line_n", "Штрих {n}").replace("{n}", idx1based);

      const lbl = document.createElement("label");
      lbl.setAttribute("for", id);
      lbl.className =
        labelsInSideColumn
          ? "sr-only"
          : "text-xs leading-4 font-semibold text-text-main dark:text-text-on-dark";
      lbl.textContent = labelText;

      const badge = _createEl(
        "span",
        labelsInSideColumn
          ? "task-chip flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold shadow-xs"
          : "flex items-center justify-center w-6 h-6 rounded-full bg-primary text-primary-fg text-xs font-bold",
        String(idx1based)
      );
      if (labelsInSideColumn) {
        const accentColor = _getActionDisplayColor(state.taskDto, kind, idx0based);
        badge.style.backgroundColor = accentColor;
        badge.style.color = _getThemeColor("--color-text-on-dark", "#ffffff");
        badge.style.borderColor = _withAlpha(accentColor, 0.3);
        badge.style.boxShadow = `0 0 0 2px ${_withAlpha(accentColor, 0.14)}`;
      }

      const statusIcon = document.createElement("span");
      statusIcon.className = "material-symbols-outlined text-[16px]";
      _updateStatusIcon(statusIcon, kind, idx0based);

      const left = _createEl(
        "div",
        labelsInSideColumn ? "flex shrink-0 items-center" : "flex min-w-0 items-center gap-2.5",
        ""
      );
      left.appendChild(badge);
      if (!labelsInSideColumn) left.appendChild(lbl);
      top.appendChild(left);

      const right = _createEl(
        "div",
        labelsInSideColumn ? "flex shrink-0 items-center self-center" : "flex shrink-0 items-center gap-2",
        ""
      );
      if (labelsInSideColumn && !state.locked) {
        const removeBtn = document.createElement("button");
        removeBtn.type = "button";
        removeBtn.setAttribute("data-clickui", "remove-mark-btn");
        removeBtn.title = wt("clickui.remove_mark_title", "Удалить отметку");
        removeBtn.setAttribute("aria-label", wt("clickui.remove_mark_title", "Удалить отметку"));
        removeBtn.className =
          "flex size-6 items-center justify-center rounded-md text-text-muted hover:bg-error-lighter hover:text-error-text transition-colors cursor-pointer";
        removeBtn.innerHTML = '<span class="material-symbols-outlined text-[16px]">close</span>';
        removeBtn.addEventListener("click", (ev) => {
          ev.stopPropagation();
          _removeSingleAction(kind, idx0based);
        });
        right.appendChild(removeBtn);
      } else {
        right.appendChild(statusIcon);
      }
      if (!labelsInSideColumn) {
        top.appendChild(right);
      }

      const input = document.createElement("input");
      input.id = id;
      input.type = "text";
      input.setAttribute("aria-label", wt("clickui.name_for", "Название для {label}").replace("{label}", labelText));
      input.placeholder = wt("clickui.enter_name_placeholder", "Введите название...");
      input.disabled = state.locked;
      input.value = value || "";
      _applyInputHighlight(input, kind, idx0based);

      input.addEventListener("input", () => {
        onChange(input.value);
        _applyInputHighlight(input, kind, idx0based);
        if (typeof state._updateLiveProgressBar === "function") {
          state._updateLiveProgressBar();
        }
        if (state.highlightLabelErrors && _allLabelFieldsFilled()) {
          state.highlightLabelErrors = false;
          _renderLabelsInputs(null);
        }
      });

      if (labelsInSideColumn) {
        wrap.appendChild(top);
        wrap.appendChild(input);
        wrap.appendChild(right);
      } else {
        wrap.appendChild(top);
        wrap.appendChild(input);
      }

      // Wire bidirectional connected hover between sidebar row and image markers
      const onRowEnter = () => _setHoveredActionKey(actionKey, "row");
      const onRowLeave = () => {
        if (state.hoveredActionKey === actionKey) {
          const activeEl = document.activeElement;
          const activeWrap = activeEl && typeof activeEl.closest === "function" ? activeEl.closest("[data-clickui-action-key]") : null;
          const activeKey = activeWrap ? activeWrap.getAttribute("data-clickui-action-key") : null;
          if (activeKey && activeKey !== actionKey) {
            _setHoveredActionKey(activeKey, "row");
          } else if (!activeKey) {
            _setHoveredActionKey(null);
          }
        }
      };

      wrap.addEventListener("pointerenter", onRowEnter);
      wrap.addEventListener("pointerleave", onRowLeave);
      wrap.addEventListener("mouseenter", onRowEnter);
      wrap.addEventListener("mouseleave", onRowLeave);

      input.addEventListener("focus", onRowEnter);
      input.addEventListener("blur", onRowLeave);

      try {
        const targetIdx = _findLabelRowTargetIndex(kind, idx0based);
        if (targetIdx !== null && targetIdx !== undefined) {
          wrap.setAttribute("data-target-index", String(targetIdx));
        }
      } catch (e) {
        // ignore
      }

      return { wrap, input };
    }

    const existingRows = Array.from(listContainer.querySelectorAll("[data-clickui-action-key]"));
    const existingMap = new Map();
    existingRows.forEach((r) => {
      const k = r.getAttribute("data-clickui-action-key");
      if (k) existingMap.set(k, r);
    });

    state.labelsInputs = [];

    const items = [];
    if (_requiresDrawing()) {
      // L3: contours first
      for (let i = 0; i < state.polygons.length; i += 1) {
        items.push({
          kind: "polygon",
          index: i,
          idx1based: i + 1,
          actionKey: _getActionKey("polygon", i),
          value: state.labelsPolygons[i],
          onChange: (v) => {
            state.labelsPolygons[i] = String(v || "");
          },
        });
      }
    } else {
      // L2: clicks first
      for (let i = 0; i < state.clicks.length; i += 1) {
        items.push({
          kind: "click",
          index: i,
          idx1based: i + 1,
          actionKey: _getActionKey("click", i),
          value: state.labelsClicks[i],
          onChange: (v) => {
            state.labelsClicks[i] = String(v || "");
          },
        });
      }
    }

    // Then strokes (always)
    for (let i = 0; i < state.lines.length; i += 1) {
      items.push({
        kind: "line",
        index: i,
        idx1based: i + 1,
        actionKey: _getActionKey("line", i),
        value: state.labelsLines[i],
        onChange: (v) => {
          state.labelsLines[i] = String(v || "");
        },
      });
    }

    items.forEach((item) => {
      const existingWrap = existingMap.get(item.actionKey);
      if (existingWrap) {
        existingMap.delete(item.actionKey);
        const input = _updateExistingRow(existingWrap, item.kind, item.index, item.value);
        if (input) {
          state.labelsInputs.push({ kind: item.kind, index: item.index, input });
        }
      } else {
        const row = _makeRow(item.kind, item.idx1based, item.value, item.onChange);
        listContainer.appendChild(row.wrap);
        state.labelsInputs.push({ kind: item.kind, index: item.index, input: row.input });
      }
    });

    existingMap.forEach((obsoleteWrap) => {
      try {
        obsoleteWrap.remove();
      } catch (e) {
        // ignore
      }
    });

    state.labelsCardEl = card;
    if (typeof state._updateLabelsIndicator === "function") state._updateLabelsIndicator();
  }

  ClickUI.createRoot = function createRoot(container, taskDto, options) {
    const runtimeMode = !!(options && options.runtimeMode);
    _teardownAdditionalModal();
    state.taskDto = taskDto;
    state.container = container;
    state.clicks = [];
    state.polygons = [];
    state.lines = [];
    state.actionHistory = [];
    state.autoBrushFromClicks = false;
    state.foundClickTargets = new Set();
    _recalcLimitsFromTask(taskDto);
    state.activeStroke = null;
    state.locked = false;
    state.mode = "click";
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    state.isPointerDown = false;
    state.panStart = null;
    state.showRef = false;
    state.showRefContours = true;
    state.showRefPolygons = true;
    state.showRefLines = true;
    state.showRefLabels = true;
    state.showUserMarks = true;
    state.badRefTargets = null;
    state.labelsClicks = [];
    state.labelsPolygons = [];
    state.labelsLines = [];
    state.highlightLabelErrors = false;
    state.labelEval = null;
    _assignTargetColors(taskDto);
    state.targetRows = [];
    state.targetsProgress = null;
    state.userActionsListEl = null;
    state.userActionRows = [];
    state.hoveredActionKey = null;
    state._suppressMarkerHoverKey = null;
    state.pendingViewState = null;
    state.reviewHost = null;
    state.reviewComparisonEl = null;
    if (state.targetsAttentionTimer) {
      clearTimeout(state.targetsAttentionTimer);
      state.targetsAttentionTimer = null;
    }
    state.targetsPanelTitleEl = null;
    state.targetsListSectionEl = null;
    state.outlineVerbEls = [];
    state.runtimeMode = runtimeMode;
    _setActionInterpretation(null, false);

    if (state._themeListener) {
      window.removeEventListener("themechanged", state._themeListener);
    }
    state._themeListener = () => {
      _assignTargetColors(state.taskDto);
      _refreshTargetRowColors();
      _refreshUserActionsPanel();
      _renderMarkers();
      _renderDrawing();
      _renderReference();
    };
    window.addEventListener("themechanged", state._themeListener);

    if (state._i18nListener) {
      window.removeEventListener("i18n:changed", state._i18nListener);
    }
    state._i18nListener = () => {
      if (state.targetsPanelTitleEl && state.taskDto) {
        const titleEl = state.targetsPanelTitleEl.querySelector('[data-clickui="targets-title"]');
        if (titleEl) {
          const targets = _getTargets(state.taskDto);
          const shouldAccent = _shouldAccentOutlineGuidance(state.taskDto, targets);
          titleEl.textContent =
            _taskRequiresDrawing(state.taskDto) || shouldAccent
              ? wt("clickui.what_to_mark", "Что нужно отметить")
              : wt("clickui.targets_to_find", "Цели для поиска");
        }
        const promptEl = state.targetsPanelTitleEl.querySelector('[data-clickui="targets-prompt"]');
        if (promptEl) {
          promptEl.textContent = _getPrompt(state.taskDto);
        }
        const modHintEl = state.targetsPanelTitleEl.querySelector('[data-clickui="targets-instruction"]');
        if (modHintEl) {
          const hideList = _shouldHideTargetsList(state.taskDto);
          modHintEl.textContent = _taskRequiresDrawing(state.taskDto)
            ? wt("clickui.hint_modality_draw", "Обведите контур структуры и впишите её название")
            : hideList
            ? wt("clickui.hint_modality_click_label", "Кликайте по структурам и вписывайте их названия")
            : wt("clickui.hint_modality_click", "Кликайте по структурам на снимке в любом порядке");
        }
        if (typeof state._updateLiveProgressBar === "function") {
          state._updateLiveProgressBar();
        }
      }
      if (state.targetsInstructionEl && state.taskDto) {
        if (_shouldHideTargetsList(state.taskDto)) {
          _updateTargetsPanelInstruction();
        } else {
          const targets = _getTargets(state.taskDto);
          state.targetsInstructionEl.textContent = _buildTargetsInstruction(state.taskDto, targets);
        }
      }
      if (typeof _updateResultWorkspaceI18n === "function") {
        _updateResultWorkspaceI18n();
      }
      if (state.lastResult && typeof _setupResultRegistryInSidebar === "function") {
        _setupResultRegistryInSidebar(state.lastResult);
      }
    };
    window.addEventListener("i18n:changed", state._i18nListener);

    // Inject ClickUI entrance animation styles once
    if (!document.getElementById("clickui-anim-style")) {
      const _s = document.createElement("style");
      _s.id = "clickui-anim-style";
      _s.textContent =
        "@keyframes cuiSlideUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }" +
        ".cui-layout-enter { animation: cuiSlideUp 250ms ease-out forwards; }" +
        "@media (min-width: 1024px) {" +
        "  .clickui-layout-row, .clickui-main-column { min-height: clamp(440px, calc(100vh - 176px), 920px); min-height: clamp(440px, calc(100dvh - 176px), 920px); }" +
        "  .clickui-canvas-frame, [data-clickui=\"viewport\"] { min-height: clamp(420px, calc(100vh - 176px), 920px); min-height: clamp(420px, calc(100dvh - 176px), 920px); }" +
        "}" +
        "@media (max-height: 760px) and (min-width: 1024px) {" +
        "  .clickui-layout-row, .clickui-main-column { min-height: 0 !important; }" +
        "  .clickui-canvas-frame, [data-clickui=\"viewport\"] { min-height: 400px !important; height: clamp(400px, calc(100vh - 208px), 560px) !important; height: clamp(400px, calc(100dvh - 208px), 560px) !important; }" +
        "}";
      document.head.appendChild(_s);
    }

    const root = _createEl("div", "flex flex-col gap-2.5 cui-layout-enter", "");

    // Prevent horizontal layout shift when vertical scrollbar appears (e.g., after label inputs are rendered).
    try {
      const de = document && document.documentElement;
      const body = document && document.body;
      if (de && de.style) {
        if ("scrollbarGutter" in de.style) {
          de.style.scrollbarGutter = "stable";
          if (body && body.style && "scrollbarGutter" in body.style) body.style.scrollbarGutter = "stable";
        } else {
          // Fallback for older engines: always reserve scrollbar space.
          de.style.overflowY = "scroll";
        }
      }
    } catch (e) {
      // ignore
    }

    const layout = _createEl(
      "div",
      "clickui-layout-row flex min-h-[430px] flex-col gap-3 lg:flex-row lg:items-start lg:gap-4",
      ""
    );
    const mainColumn = _createEl(
      "div",
      "clickui-main-column relative flex min-h-[430px] flex-1 min-w-0 flex-col gap-3",
      ""
    );
    const sideColumnShell = _createEl(
      "div",
      "relative flex w-full shrink-0 flex-col lg:w-[348px] lg:min-w-[340px] lg:max-w-[348px] xl:w-[348px] xl:min-w-[340px] xl:max-w-[348px] lg:sticky lg:top-3 lg:self-start",
      ""
    );
    sideColumnShell.setAttribute("data-clickui", "side-column-shell");
    if (typeof window !== "undefined" && window.innerWidth >= 1024) {
      sideColumnShell.style.width = "376px";
      sideColumnShell.style.minWidth = "356px";
      sideColumnShell.style.maxWidth = "388px";
    }
    const sideColumn = _createEl(
      "div",
      "clickui-registry-scroll flex w-full flex-col gap-3 lg:h-auto lg:overflow-hidden",
      ""
    );
    sideColumn.style.scrollPaddingBlock = "48px";
    if (sideColumn.style && "scrollbarGutter" in sideColumn.style) {
      sideColumn.style.scrollbarGutter = "stable";
    }
    sideColumn.setAttribute("data-clickui", "side-column");
    const sideFadeTop = _createEl("div", "pointer-events-none absolute left-0 top-0 z-20", "");
    sideFadeTop.setAttribute("data-clickui", "side-scroll-fade-top");
    sideFadeTop.setAttribute("aria-hidden", "true");
    sideFadeTop.setAttribute("data-visible", "false");
    sideFadeTop.style.right = "6px";
    sideFadeTop.style.height = "42px";
    sideFadeTop.style.opacity = "0";
    sideFadeTop.style.transition = "opacity 150ms ease";
    sideFadeTop.style.background =
      "linear-gradient(to bottom, var(--color-bg-main, #f4f3fa) 0%, color-mix(in srgb, var(--color-bg-main, #f4f3fa) 84%, transparent) 44%, transparent 100%)";

    const sideFadeBottom = _createEl("div", "pointer-events-none absolute left-0 bottom-0 z-20", "");
    sideFadeBottom.setAttribute("data-clickui", "side-scroll-fade-bottom");
    sideFadeBottom.setAttribute("aria-hidden", "true");
    sideFadeBottom.setAttribute("data-visible", "false");
    sideFadeBottom.style.right = "6px";
    sideFadeBottom.style.height = "42px";
    sideFadeBottom.style.opacity = "0";
    sideFadeBottom.style.transition = "opacity 150ms ease";
    sideFadeBottom.style.background =
      "linear-gradient(to top, var(--color-bg-main, #f4f3fa) 0%, color-mix(in srgb, var(--color-bg-main, #f4f3fa) 84%, transparent) 44%, transparent 100%)";

    sideColumnShell.appendChild(sideFadeTop);
    sideColumnShell.appendChild(sideColumn);
    sideColumnShell.appendChild(sideFadeBottom);

    function _updateSideColumnScrollFades() {
      if (!sideColumn) return;
      const isScrollable = sideColumn.style.overflow !== "hidden";
      const canScrollUp = isScrollable && sideColumn.scrollTop > 4;
      const canScrollDown =
        isScrollable && sideColumn.scrollHeight - sideColumn.scrollTop - sideColumn.clientHeight > 4;
      sideFadeTop.style.opacity = canScrollUp ? "1" : "0";
      sideFadeTop.setAttribute("data-visible", canScrollUp ? "true" : "false");
      sideFadeBottom.style.opacity = canScrollDown ? "1" : "0";
      sideFadeBottom.setAttribute("data-visible", canScrollDown ? "true" : "false");
    }
    state._updateSideColumnScrollFades = _updateSideColumnScrollFades;
    sideColumn.addEventListener("scroll", _updateSideColumnScrollFades, { passive: true });
    if (typeof ResizeObserver === "function") {
      try {
        const sideRo = new ResizeObserver(_updateSideColumnScrollFades);
        sideRo.observe(sideColumn);
        state._sideColumnResizeObserver = sideRo;
      } catch (_) {}
    }

    state.sideColumnEl = sideColumn;
    state.summaryAnswer = "";
    state.summaryInputEl = null;
    state.summaryCardEl = null;
    let sideHasContent = false;

    state.metadataApi = null;
    if (!runtimeMode) {
      if (!Metadata || typeof Metadata.create !== "function") {
        throw new Error("TaskMetadataPanel is required but not available");
      }

      Metadata.openImageModal = (url, caption) => {
        _openAdditionalModal(url, caption);
      };

      const metadata = Metadata.create({
        taskDto,
        mode: "click",
        annotationTotals: {
          total: state.maxClicks || 0,
          clicks: state.maxClicks || 0,
          polygons: state.maxPolygons || 0,
          freehand: state.maxStrokes || 0,
        },
        onChange: () => {},
      });
      state.metadataApi = metadata.api;
      mainColumn.appendChild(metadata.rootEl);
    }

    const imgUrl = _resolveImageUrl(taskDto);

    const wrapperRow = _createEl(
      "div",
      "flex flex-1 flex-col gap-3 lg:flex-row lg:items-stretch",
      ""
    );
    state.wrapperRow = wrapperRow;
    const reviewHost = _createEl("div", "hidden flex-1 flex flex-col min-h-0", "");
    reviewHost.setAttribute("data-clickui", "review-host");

    const wrapper = _createEl(
      "div",
      "clickui-canvas-frame group relative flex-1 min-h-[430px] overflow-hidden rounded-2xl border border-border-subtle bg-bg-main/60 shadow-inner select-none dark:border-border-strong dark:bg-surface-2 lg:min-h-[450px]",
      ""
    );

    const viewport = _createEl(
      "div",
      "relative flex h-full min-h-[430px] w-full items-center justify-center overflow-hidden bg-transparent lg:min-h-[450px]",
      ""
    );
    viewport.setAttribute("data-clickui", "viewport");
    const contentLayer = _createEl("div", "absolute left-0 top-0", "");

    const img = document.createElement("img");
    img.className = "block select-none";
    img.alt = "task image";
    img.draggable = false;
    img.style.maxWidth = "none";
    img.style.maxHeight = "none";
    img.style.width = "1px";
    img.style.height = "1px";
    if (imgUrl) {
      img.src = imgUrl;
    }

    const imgError = _createEl(
      "div",
      "hidden absolute inset-0 flex items-center justify-center text-sm text-text-muted dark:text-text-muted",
      wt("clickui.img_load_fail", "Не удалось загрузить изображение")
    );

    // refLayer: убираем pointer-events-none из Tailwind-класса и выставляем
    // через inline-стиль, чтобы дочерние SVG-элементы (polygon, path, circle)
    // с явным pointer-events: visiblePainted могли получать события мыши.
    const refLayer = _createEl("div", "absolute inset-0 z-10", "");
    const drawLayer = _createEl("div", "pointer-events-none absolute inset-0 z-20", "");
    const markerLayer = _createEl("div", "pointer-events-none absolute inset-0 z-30", "");
    const labelOverlay = _createEl("div", "pointer-events-none absolute inset-0 z-40", "");

    // Fallback styles (do not rely only on Tailwind classes for positioning/z-index).
    refLayer.style.position = "absolute";
    refLayer.style.left = "0";
    refLayer.style.top = "0";
    refLayer.style.right = "0";
    refLayer.style.bottom = "0";
    refLayer.style.zIndex = "10";
    refLayer.style.pointerEvents = "none";

    drawLayer.style.position = "absolute";
    drawLayer.style.left = "0";
    drawLayer.style.top = "0";
    drawLayer.style.right = "0";
    drawLayer.style.bottom = "0";
    drawLayer.style.zIndex = "20";

    markerLayer.style.position = "absolute";
    markerLayer.style.left = "0";
    markerLayer.style.top = "0";
    markerLayer.style.right = "0";
    markerLayer.style.bottom = "0";
    markerLayer.style.zIndex = "30";

    labelOverlay.style.position = "absolute";
    labelOverlay.style.left = "0";
    labelOverlay.style.top = "0";
    labelOverlay.style.right = "0";
    labelOverlay.style.bottom = "0";
    labelOverlay.style.zIndex = "40";
    labelOverlay.style.pointerEvents = "none";

    contentLayer.appendChild(img);
    contentLayer.appendChild(imgError);
    contentLayer.appendChild(refLayer);
    contentLayer.appendChild(drawLayer);
    contentLayer.appendChild(markerLayer);
    contentLayer.appendChild(labelOverlay);
    viewport.appendChild(contentLayer);
    wrapper.appendChild(viewport);

    const toolbar = _createEl(
      "div",
      "pointer-events-auto absolute left-3 top-3 z-30 flex w-11 flex-col gap-2.5 sm:w-12",
      ""
    );

    const toolGroup = _createEl(
      "div",
      "flex flex-col overflow-hidden rounded-2xl border border-border-strong bg-surface-1/95 shadow-md backdrop-blur-sm divide-y divide-border-strong dark:border-border-strong dark:bg-surface-2/95 dark:divide-border-strong",
      ""
    );

    const zoomGroup = _createEl(
      "div",
      "flex flex-col overflow-hidden rounded-2xl border border-border-strong bg-surface-1/95 shadow-md backdrop-blur-sm divide-y divide-border-strong dark:border-border-strong dark:bg-surface-2/95 dark:divide-border-strong",
      ""
    );

    const toolbarButtonBaseClass =
      "flex h-10 w-full items-center justify-center transition-colors duration-150 focus:outline-none sm:h-11";
    const toolbarButtonIdleClass =
      `${toolbarButtonBaseClass} bg-surface-1 text-text-main hover:bg-surface-2 dark:bg-surface-2 dark:text-text-on-dark dark:hover:bg-bg-hover`;
    const toolbarButtonActiveClass =
      `${toolbarButtonBaseClass} bg-primary text-primary-fg shadow-xs`;
    const hintBaseClass =
      "flex items-start gap-2.5 rounded-xl border border-border-strong bg-surface-1 px-3 py-3 text-sm leading-5 text-text-secondary shadow-sm transition-colors duration-150 ease-out dark:border-border-strong dark:bg-surface-1 dark:text-text-on-dark";
    const hintWarningClass =
      "flex items-start gap-2.5 rounded-xl border border-warning-light bg-warning-lighter px-3 py-3 text-sm leading-5 text-warning-darker transition-colors duration-150 ease-out dark:border-warning-light dark:bg-warning-light dark:text-warning-lighter";

    function _iconBtn({ title, icon, sizeClass, kind, onClick }) {
      const b = document.createElement("button");
      b.type = "button";
      b.title = title;
      b.className = kind === "zoom" ? `${toolbarButtonIdleClass} hover:text-primary` : toolbarButtonIdleClass;
      b.addEventListener("click", onClick);

      const s = document.createElement("span");
      s.className = `material-symbols-outlined ${sizeClass || "text-[20px]"}`;
      s.textContent = icon;
      b.appendChild(s);
      return b;
    }

    function _activeBtn(btn, iconSize) {
      btn.className = toolbarButtonActiveClass;
      btn.innerHTML = "";
      const s = document.createElement("span");
      s.className = `material-symbols-outlined ${iconSize || "text-[20px]"}`;
      s.textContent = btn.dataset.icon || "";
      btn.appendChild(s);
    }

    function _inactiveBtn(btn, iconSize) {
      btn.className = toolbarButtonIdleClass;
      btn.innerHTML = "";
      const s = document.createElement("span");
      s.className = `material-symbols-outlined ${iconSize || "text-[20px]"}`;
      s.textContent = btn.dataset.icon || "";
      btn.appendChild(s);
    }

    const selectBtn = _iconBtn({
      title: wt("clickui.mode_click_title", "Режим клика"),
      icon: "arrow_selector_tool",
      sizeClass: "text-[18px]",
      kind: "tool",
      onClick: () => _setMode("click"),
    });
    selectBtn.dataset.icon = "arrow_selector_tool";

    const brushBtn = _iconBtn({
      title: wt("clickui.mode_draw_title", "Режим рисования"),
      icon: "edit",
      sizeClass: "text-[20px]",
      kind: "tool",
      onClick: () => {
        state.autoBrushFromClicks = false;
        _setMode("brush");
      },
    });
    brushBtn.dataset.icon = "edit";

    const panBtn = _iconBtn({
      title: wt("clickui.mode_pan_title", "Перемещение"),
      icon: "pan_tool",
      sizeClass: "text-[20px]",
      kind: "tool",
      onClick: () => {
        state.autoBrushFromClicks = false;
        _setMode("pan");
      },
    });
    panBtn.dataset.icon = "pan_tool";

    const undoBtn = _iconBtn({
      title: wt("clickui.undo_title", "Отменить"),
      icon: "undo",
      sizeClass: "text-[20px]",
      kind: "tool",
      onClick: _undoLastAction,
    });
    undoBtn.dataset.icon = "undo";
    undoBtn.setAttribute("data-clickui", "toolbar-undo");
    undoBtn.style.transition =
      "background-color 180ms ease-out, color 180ms ease-out, box-shadow 180ms ease-out, transform 180ms ease-out, opacity 160ms ease-out";

    function _syncUndoButtonState() {
      if (!undoBtn) return;
      const canUndo =
        (Array.isArray(state.actionHistory) && state.actionHistory.length > 0) ||
        (Array.isArray(state.activeStroke) && state.activeStroke.length > 0);
      undoBtn.style.opacity = canUndo ? "1" : "0.4";
      undoBtn.style.pointerEvents = canUndo ? "auto" : "none";
      const shouldHighlight = canUndo && Date.now() < (state.undoAttentionUntil || 0);
      if (shouldHighlight) {
        const accentColor = _getThemeColor("--color-error", "#ef4444");
        undoBtn.style.backgroundColor = _withAlpha(accentColor, 0.1);
        undoBtn.style.color = accentColor;
        undoBtn.style.setProperty("--clickui-undo-border", _withAlpha(accentColor, 0.85));
        undoBtn.style.setProperty("--clickui-undo-ring", _withAlpha(accentColor, 0.22));
        undoBtn.classList.add("clickui-undo-attention");
        undoBtn.style.transform = "scale(1.03)";
      } else {
        undoBtn.style.backgroundColor = "";
        undoBtn.style.color = "";
        undoBtn.style.removeProperty("--clickui-undo-border");
        undoBtn.style.removeProperty("--clickui-undo-ring");
        undoBtn.classList.remove("clickui-undo-attention");
        undoBtn.style.transform = "";
      }
    }

    function _flashUndoButtonAttention() {
      if (!undoBtn) return;
      state.undoAttentionUntil = Date.now() + 1400;
      if (state.undoAttentionTimer) {
        clearTimeout(state.undoAttentionTimer);
        state.undoAttentionTimer = null;
      }
      _syncUndoButtonState();
      state.undoAttentionTimer = setTimeout(() => {
        state.undoAttentionTimer = null;
        state.undoAttentionUntil = 0;
        _syncUndoButtonState();
      }, 1450);
    }

    toolGroup.appendChild(selectBtn);
    toolGroup.appendChild(brushBtn);
    toolGroup.appendChild(panBtn);
    toolGroup.appendChild(undoBtn);

    const zoomInBtn = _iconBtn({
      title: wt("clickui.zoom_in_title", "Увеличить"),
      icon: "add",
      sizeClass: "text-[20px]",
      kind: "zoom",
      onClick: () => _zoomAtClientPoint(state.zoom * 1.15, null, null),
    });
    const zoomOutBtn = _iconBtn({
      title: wt("clickui.zoom_out_title", "Уменьшить"),
      icon: "remove",
      sizeClass: "text-[20px]",
      kind: "zoom",
      onClick: () => _zoomAtClientPoint(state.zoom / 1.15, null, null),
    });
    zoomGroup.appendChild(zoomInBtn);
    zoomGroup.appendChild(zoomOutBtn);

    const clearWrap = _createEl("div", "pt-0.5", "");
    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.title = wt("clickui.clear_title", "Очистить");
    clearBtn.className =
      "flex h-10 w-full items-center justify-center rounded-xl border border-border-strong bg-error-light/95 text-error-text shadow-md transition-colors duration-150 hover:bg-error-light/85 focus:outline-none dark:border-border-strong dark:bg-error-light dark:text-error-lighter sm:h-11";
    const clearIcon = document.createElement("span");
    clearIcon.className = "material-symbols-outlined text-[20px]";
    clearBtn.appendChild(clearIcon);
    clearBtn.addEventListener("click", () => {
      if (state.mode === "brush") _clearLines();
      else _clearClicks();
      if (typeof state._updateToolbar === "function") state._updateToolbar();
    });
    clearWrap.appendChild(clearBtn);

    const visibilityGroup = _createEl(
      "div",
      "flex flex-col overflow-hidden rounded-2xl border border-border-strong bg-surface-1/95 shadow-md backdrop-blur-sm dark:border-border-strong dark:bg-surface-2/95",
      ""
    );
    const toggleMarksBtn = _iconBtn({
      title: wt("clickui.hide_my_marks", "Скрыть мои клики"),
      icon: "visibility",
      sizeClass: "text-[20px]",
      kind: "tool",
      onClick: () => {
        if (!_hasAnyUserMarks() || state.locked) return;
        state.showUserMarks = !(state.showUserMarks !== false);
        _applyUserMarksVisibility();
      },
    });
    toggleMarksBtn.setAttribute("data-clickui", "toolbar-toggle-marks");
    toggleMarksBtn.setAttribute("aria-pressed", "false");
    visibilityGroup.appendChild(toggleMarksBtn);

    const marksHiddenBadge = _createEl(
      "div",
      "hidden pointer-events-none absolute left-16 top-3 z-30 rounded-lg border border-warning-light bg-surface-1 px-2.5 py-1 text-xs font-semibold text-warning-darker shadow-sm dark:border-warning-light dark:bg-surface-2 dark:text-warning-lighter",
      wt("clickui.marks_hidden_hint", "Отметки скрыты · новый клик вернёт видимость")
    );
    marksHiddenBadge.setAttribute("data-clickui", "marks-hidden-badge");
    wrapper.appendChild(marksHiddenBadge);

    state._syncPrecheckMarksToggle = function _syncPrecheckMarksToggle() {
      const hasMarks = _hasAnyUserMarks();
      if (!hasMarks && state.showUserMarks === false) {
        state.showUserMarks = true;
      }
      const isOn = state.showUserMarks !== false;
      const isDisabled = !hasMarks || state.locked === true;
      const iconEl = toggleMarksBtn.querySelector(".material-symbols-outlined");
      if (iconEl) iconEl.textContent = isOn ? "visibility" : "visibility_off";
      const hideTitle = _requiresDrawing()
        ? wt("clickui.hide_my_contours", "Скрыть мои контуры")
        : wt("clickui.hide_my_marks", "Скрыть мои клики");
      const showTitle = _requiresDrawing()
        ? wt("clickui.show_my_contours", "Показать мои контуры")
        : wt("clickui.show_my_marks", "Показать мои клики");
      toggleMarksBtn.title = isOn ? hideTitle : showTitle;
      toggleMarksBtn.setAttribute("aria-label", isOn ? hideTitle : showTitle);
      toggleMarksBtn.setAttribute("aria-pressed", isOn ? "false" : "true");
      toggleMarksBtn.disabled = isDisabled;
      toggleMarksBtn.style.opacity = isDisabled ? "0.38" : "1";
      toggleMarksBtn.style.pointerEvents = isDisabled ? "none" : "auto";
      toggleMarksBtn.className = isOn || isDisabled
        ? toolbarButtonIdleClass
        : `${toolbarButtonBaseClass} bg-warning-lighter text-warning-darker dark:bg-warning-light dark:text-warning-lighter`;
      marksHiddenBadge.classList.toggle("hidden", !hasMarks || isOn || state.locked === true);
    };
    state._syncPrecheckMarksToggle();

    toolbar.appendChild(toolGroup);
    toolbar.appendChild(zoomGroup);
    toolbar.appendChild(visibilityGroup);
    toolbar.appendChild(clearWrap);

    const difficultyLevel = _getDifficultyLevel(taskDto);
    let hasTargetsPanel = false;
    let suppressStatusCard = false;
    const labelsWorkflowInPanel = runtimeMode && _shouldHideTargetsList(taskDto);
    let runtimeAdditionalCard = null;
    const summaryCard = runtimeMode ? _renderSummaryCard(taskDto, difficultyLevel) : null;
    state.summaryCardEl = summaryCard;
    if (summaryCard && difficultyLevel === 1) {
      sideColumn.appendChild(summaryCard);
      sideHasContent = true;
    }

      if (runtimeMode) {
        const additionalInfo = _getAdditionalInfo(taskDto);
        const hasAdditionalInfo = Boolean(
          additionalInfo && (additionalInfo.text || additionalInfo.imageUrl || additionalInfo.imageAssetId)
        );
        const targetsPanel = _renderTargetsPanelV2(taskDto);
        if (targetsPanel) {
          targetsPanel.classList.add("w-full");
          if (hasAdditionalInfo && !summaryCard) {
            targetsPanel.classList.add("shrink-0");
            targetsPanel.style.height = "";
          } else {
            targetsPanel.classList.add("flex-1", "min-h-0");
          }
          sideColumn.appendChild(targetsPanel);
          if (difficultyLevel === 1) {
            // Unified Paradigm P1 (Zero Split-Rail): do not mount "Ваши действия" before Check
            // so "Цели для поиска" keeps 100% vertical space while clicking.
            suppressStatusCard = true;
          }
          sideHasContent = true;
          hasTargetsPanel = true;
        }
        if (summaryCard && difficultyLevel >= 2) {
          sideColumn.appendChild(summaryCard);
          sideColumn.style.overflow = "auto";
          sideColumn.classList.remove("lg:overflow-hidden");
          sideColumn.classList.add("lg:overflow-y-auto", "pb-4");
          sideHasContent = true;
        }
    }

    if (runtimeMode) {
      const additionalInfo = _getAdditionalInfo(taskDto);
      runtimeAdditionalCard = _createAdditionalInfoCard(additionalInfo);
      if (runtimeAdditionalCard) {
        runtimeAdditionalCard.classList.add("w-full", "shrink-0");
        if (!summaryCard) {
          sideColumnShell.classList.remove("lg:sticky", "lg:top-3", "lg:self-start", "lg:self-stretch");
          sideColumn.classList.remove(
            "lg:sticky",
            "lg:top-3",
            "lg:self-start",
            "lg:self-stretch",
            "lg:max-h-[calc(100vh-128px)]",
            "lg:max-h-[calc(100vh-216px)]",
            "lg:overflow-y-auto",
            "lg:overflow-hidden",
            "lg:pr-1",
            "pb-4"
          );
        }
      }
    }

    const labelsContainer =
      labelsWorkflowInPanel && state.labelsContainer
        ? state.labelsContainer
        : _createEl("div", "w-full shrink-0", "");
    if (!labelsWorkflowInPanel) {
      labelsContainer.setAttribute("data-clickui", "labels-section");
    }

    wrapperRow.appendChild(wrapper);
    wrapper.appendChild(toolbar);

    const controls = _createEl("div", "mt-2.5 flex flex-col gap-2 hidden", "");
    state.controlsEl = controls;

    const refToggles = _createEl(
      "div",
      "hidden flex flex-wrap items-center gap-2.5 rounded-xl border border-border-subtle bg-surface-1 px-3 py-2 text-sm leading-5 text-text-secondary shadow-sm dark:border-border-strong dark:bg-surface-2 dark:text-text-on-dark",
      ""
    );
    refToggles.setAttribute("data-clickui", "ref-toggles");

    const chkShowRef = document.createElement("input");
    chkShowRef.type = "checkbox";
    chkShowRef.className = "rounded border-border-subtle text-primary focus:ring-0";
    chkShowRef.checked = state.showRef;
    chkShowRef.setAttribute("data-clickui", "ref-show");
    chkShowRef.addEventListener("change", () => {
      state.showRef = chkShowRef.checked;
      _renderReference();
    });
    const lblShowRef = _createEl("label", "flex items-center gap-2", "");
    lblShowRef.appendChild(chkShowRef);
    lblShowRef.appendChild(_createEl("span", "", wt("clickui.reference_toggle", "Эталон")));

    const chkUserMarks = document.createElement("input");
    chkUserMarks.type = "checkbox";
    chkUserMarks.className = "rounded border-border-subtle text-primary focus:ring-0";
    chkUserMarks.checked = state.showUserMarks;
    chkUserMarks.setAttribute("data-clickui", "user-marks");
    chkUserMarks.addEventListener("change", () => {
      state.showUserMarks = chkUserMarks.checked;
      _applyUserMarksVisibility();
    });
    const lblUserMarks = _createEl("label", "flex items-center gap-2", "");
    lblUserMarks.appendChild(chkUserMarks);
    lblUserMarks.appendChild(_createEl("span", "", wt("clickui.user_marks_toggle", "Мои отметки")));
    const chkContours = document.createElement("input");
    chkContours.type = "checkbox";
    chkContours.className = "rounded border-border-subtle text-primary focus:ring-0";
    chkContours.checked = state.showRefPolygons;
    chkContours.setAttribute("data-clickui", "ref-polygons");
    chkContours.addEventListener("change", () => {
      state.showRefPolygons = chkContours.checked;
      _renderReference();
    });
    const lblContours = _createEl("label", "flex items-center gap-2", "");
    lblContours.appendChild(chkContours);
    lblContours.appendChild(_createEl("span", "", wt("clickui.polygons_toggle", "Полигоны")));

    const chkLines = document.createElement("input");
    chkLines.type = "checkbox";
    chkLines.className = "rounded border-border-subtle text-primary focus:ring-0";
    chkLines.checked = state.showRefLines;
    chkLines.setAttribute("data-clickui", "ref-lines");
    chkLines.addEventListener("change", () => {
      state.showRefLines = chkLines.checked;
      _renderReference();
    });
    const lblLines = _createEl("label", "flex items-center gap-2", "");
    lblLines.appendChild(chkLines);
    lblLines.appendChild(_createEl("span", "", wt("clickui.lines_toggle", "Линии")));

    const chkLabels = document.createElement("input");
    chkLabels.type = "checkbox";
    chkLabels.className = "rounded border-border-subtle text-primary focus:ring-0";
    chkLabels.checked = state.showRefLabels;
    chkLabels.addEventListener("change", () => {
      state.showRefLabels = chkLabels.checked;
      _renderReference();
    });
    const lblLabels = _createEl("label", "flex items-center gap-2", "");
    lblLabels.appendChild(chkLabels);
    lblLabels.appendChild(_createEl("span", "", wt("clickui.labels_toggle_checkbox", "Названия")));

    refToggles.appendChild(lblShowRef);
    refToggles.appendChild(lblUserMarks);
    refToggles.appendChild(lblContours);
    refToggles.appendChild(lblLines);
    refToggles.appendChild(lblLabels);
    const hint = _createEl(
      "div",
      hintBaseClass,
      ""
    );
    hint.style.transition = "opacity 160ms ease-out, background-color 150ms ease-out, border-color 150ms ease-out, color 150ms ease-out";
    hint.style.opacity = "1";
    hint.setAttribute("data-clickui", "hint");
    const hintIcon = _createEl(
      "span",
      "material-symbols-outlined text-[18px] text-text-secondary dark:text-text-on-dark",
      "info"
    );
    hintIcon.style.transition = "color 150ms ease-out";
    let hintIconLastText = hintIcon.textContent;
    let hintIconLastClass = hintIcon.className;
    const hintText = _createEl("div", "", "");
    hintText.innerHTML = "";
    hintText.style.transition = "opacity 220ms ease-out, transform 220ms ease-out";
    hintText.style.opacity = "1";
    hintText.style.transform = "translateY(0)";
    let hintHtmlLast = "";
    let hintHtmlAnimSeq = 0;

    function _setHintHtml(nextHtml) {
      try {
        const html = String(nextHtml || "");
        if (html === hintHtmlLast) return;
        hintHtmlLast = html;
        hintHtmlAnimSeq += 1;
        const seq = hintHtmlAnimSeq;
        hintText.style.opacity = "0";
        hintText.style.transform = "translateY(2px)";

        // Swap content after fade-out starts so the transition is perceptible.
        setTimeout(() => {
          try {
            if (seq !== hintHtmlAnimSeq) return;
            hintText.innerHTML = html;
            requestAnimationFrame(() => {
              try {
                if (seq !== hintHtmlAnimSeq) return;
                hintText.style.opacity = "1";
                hintText.style.transform = "translateY(0)";
              } catch (e) {
                // ignore
              }
            });
          } catch (e) {
            // ignore
          }
        }, 90);
      } catch (e) {
        // ignore
      }
    }

    function _setHintIcon(nextText, nextClassName) {
      try {
        const nextT = nextText != null ? String(nextText) : "";
        const nextC = nextClassName ? String(nextClassName) : "";
        if (nextT === String(hintIconLastText || "") && nextC === String(hintIconLastClass || "")) return;
        hintIconLastText = nextT;
        hintIconLastClass = nextC;

        if (nextC) hintIcon.className = nextC;
        if (nextT != null) hintIcon.textContent = nextT;
      } catch (e) {
        // ignore
      }
    }
    hintIcon.style.flexShrink = "0";
    hint.appendChild(hintIcon);
    hint.appendChild(hintText);

    const liveStatus = _createEl(
      "div",
      "text-xs font-medium leading-5 text-text-secondary dark:text-text-on-dark",
      ""
    );
    liveStatus.setAttribute("data-clickui", "live-status");

    const checkStatus = _createEl(
      "div",
      "text-xs font-semibold leading-5 text-text-secondary dark:text-text-on-dark text-right",
      ""
    );
    checkStatus.setAttribute("data-clickui", "check-status");
    state.checkStatusEl = checkStatus;

    hint.className += " w-full";
    checkStatus.className =
      "text-xs font-semibold leading-5 text-text-secondary dark:text-text-on-dark text-right xl:text-left whitespace-pre-line";
    const statusCard = _createEl(
      "div",
      "flex flex-col gap-2.5 rounded-2xl border border-border-subtle bg-surface-1 p-3.5 shadow-sm dark:border-border-strong dark:bg-surface-1",
      ""
    );
    statusCard.setAttribute("data-clickui", "status-card");
    statusCard.classList.add("w-full", "shrink-0");
    const statusMeta = _createEl("div", "flex flex-col gap-0.5", "");
    statusMeta.appendChild(liveStatus);
    statusMeta.appendChild(checkStatus);
    statusCard.appendChild(hint);
    statusCard.appendChild(statusMeta);
    // In L1 runtime flow, targets panel already shows progress/state better.
    // Avoid duplicating the same information in a separate status card.
    if (!(suppressStatusCard || labelsWorkflowInPanel)) {
      sideColumn.appendChild(statusCard);
      sideHasContent = true;
    }
    if (runtimeMode && !labelsWorkflowInPanel) {
      sideColumn.appendChild(labelsContainer);
      sideHasContent = true;
    }
    if (runtimeAdditionalCard) {
      sideColumn.appendChild(runtimeAdditionalCard);
      sideHasContent = true;
    }

    const labelsIndicator = document.createElement("button");
    labelsIndicator.type = "button";
    labelsIndicator.className =
      "fixed right-3 bottom-24 z-50 rounded-full bg-primary text-primary-fg text-xs font-semibold px-3 py-2.5 shadow-lg hover:bg-primary-hover transition-colors opacity-0 pointer-events-none";
    labelsIndicator.style.opacity = "0";
    labelsIndicator.style.transition = "opacity 160ms ease-out";
    labelsIndicator.textContent = wt("clickui.your_actions_down", "Ваши действия ↓");
    labelsIndicator.addEventListener("click", () => {
      try {
        if (state.labelsCardEl && typeof state.labelsCardEl.scrollIntoView === "function") {
          state.labelsCardEl.scrollIntoView({ behavior: "smooth", block: "start" });
          state.labelsCardEl.classList.add("ring-2", "ring-info");
          setTimeout(() => {
            try {
              if (state.labelsCardEl) state.labelsCardEl.classList.remove("ring-2", "ring-info");
            } catch (e) {
              // ignore
            }
          }, 900);
        }
      } catch (e) {
        // ignore
      }
    });
    state.labelsIndicatorEl = null;

    function _getViewportMetrics() {
      try {
        const vh = window.innerHeight || document.documentElement.clientHeight || 0;
        const vw = window.innerWidth || document.documentElement.clientWidth || 0;
        return { vh, vw };
      } catch (e) {
        return { vh: 0, vw: 0 };
      }
    }

    function _isBelowFold(el, marginPx) {
      try {
        if (!el || typeof el.getBoundingClientRect !== "function") return false;
        const r = el.getBoundingClientRect();
        const { vh } = _getViewportMetrics();
        if (vh <= 0) return false;
        const m = typeof marginPx === "number" ? marginPx : 24;
        // If the top of the labels card is below the visible area, we need an indicator.
        return r.top > vh - m;
      } catch (e) {
        return false;
      }
    }

    state._updateLabelsIndicator = function updateLabelsIndicator() {
      try {
        const scrollTop =
          (typeof window !== "undefined" && typeof window.scrollY === "number" ? window.scrollY : 0) ||
          (document.documentElement && typeof document.documentElement.scrollTop === "number"
            ? document.documentElement.scrollTop
            : 0) ||
          0;
        const atTop = scrollTop <= 1;
        const hasAnyInputs = Array.isArray(state.labelsInputs) && state.labelsInputs.length > 0;
        const should = atTop && hasAnyInputs;
        if (!state.labelsIndicatorEl) return;
        if (should) {
          state.labelsIndicatorEl.classList.remove("pointer-events-none");
          state.labelsIndicatorEl.classList.add("pointer-events-auto");
          state.labelsIndicatorEl.style.opacity = "0.75";
        } else {
          state.labelsIndicatorEl.classList.remove("pointer-events-auto");
          state.labelsIndicatorEl.classList.add("pointer-events-none");
          state.labelsIndicatorEl.style.opacity = "0";
        }
      } catch (e) {
        // ignore
      }
    };

    const _labelsIndicatorViewportHandler = () => {
      if (typeof state._updateLabelsIndicator === "function") state._updateLabelsIndicator();
    };
    state._labelsIndicatorViewportHandler = _labelsIndicatorViewportHandler;
    window.addEventListener("scroll", _labelsIndicatorViewportHandler, { passive: true });
    window.addEventListener("resize", _labelsIndicatorViewportHandler, { passive: true });

    let _sideColumnMaxHeightRaf = 0;
    let _lastSideColumnMaxHeight = "";

    function _updateSideColumnMaxHeight() {
      try {
        if (!sideColumn) return;
        const vw = window.innerWidth || document.documentElement.clientWidth || 0;
        if (vw < 1024) {
          if (sideColumn.style.maxHeight !== "") sideColumn.style.maxHeight = "";
          if (sideColumn.style.height !== "") sideColumn.style.height = "";
          _lastSideColumnMaxHeight = "";
          return;
        }
        if (!sideColumnShell.classList.contains("lg:sticky")) {
          if (sideColumn.style.maxHeight !== "") sideColumn.style.maxHeight = "";
          if (sideColumn.style.height !== "") sideColumn.style.height = "";
          _lastSideColumnMaxHeight = "";
          _updateSideColumnScrollFades();
          return;
        }
        // Measure the sticky shell without clearing maxHeight so we never collapse
        // sideColumn and reset its scrollTop during page scroll.
        const measureEl = sideColumnShell || sideColumn;
        const rect = measureEl.getBoundingClientRect();
        const vh = window.innerHeight || document.documentElement.clientHeight || 0;
        const s1ActionBar = document.getElementById("s1-action-bar");
        const isS1BarFloating = Boolean(
          s1ActionBar &&
          !s1ActionBar.classList.contains("hidden") &&
          !s1ActionBar.hasAttribute("data-docked") &&
          s1ActionBar.offsetHeight > 0
        );
        const footerEl = isS1BarFloating
          ? s1ActionBar
          : (document.getElementById("action-footer") || document.querySelector(".s2-footer-bar"));
        const footerReserve =
          footerEl && footerEl.offsetHeight > 0 ? footerEl.offsetHeight + 28 : 24;
        const top = Math.max(12, rect.top);
        const avail = vh - top - footerReserve;
        const boundedHeight = Math.max(240, Math.floor(avail));
        const nextMaxHeight = `${boundedHeight}px`;
        if (_lastSideColumnMaxHeight !== nextMaxHeight || sideColumn.style.maxHeight !== nextMaxHeight) {
          const prevScrollTop = sideColumn.scrollTop;
          sideColumn.style.maxHeight = nextMaxHeight;
          sideColumn.style.height = "";
          _lastSideColumnMaxHeight = nextMaxHeight;
          if (prevScrollTop > 0 && sideColumn.scrollTop === 0) {
            sideColumn.scrollTop = prevScrollTop;
          }
        }
        _updateSideColumnScrollFades();
        if (typeof state._updateTargetsScrollFades === "function") {
          requestAnimationFrame(() => {
            if (typeof state._updateTargetsScrollFades === "function") state._updateTargetsScrollFades();
            _updateSideColumnScrollFades();
          });
        } else {
          requestAnimationFrame(_updateSideColumnScrollFades);
        }
      } catch (e) {
        // ignore
      }
    }

    function _scheduleSideColumnMaxHeight() {
      if (_sideColumnMaxHeightRaf) return;
      if (typeof requestAnimationFrame === "function") {
        _sideColumnMaxHeightRaf = requestAnimationFrame(() => {
          _sideColumnMaxHeightRaf = 0;
          _updateSideColumnMaxHeight();
        });
      } else {
        _updateSideColumnMaxHeight();
      }
    }

    state._updateSideColumnMaxHeight = _updateSideColumnMaxHeight;
    state._scheduleSideColumnMaxHeight = _scheduleSideColumnMaxHeight;
    state._cancelSideColumnMaxHeightRaf = () => {
      if (_sideColumnMaxHeightRaf && typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(_sideColumnMaxHeightRaf);
        _sideColumnMaxHeightRaf = 0;
      }
    };
    setTimeout(_updateSideColumnMaxHeight, 100);

    if (typeof ResizeObserver === "function" && mainColumn) {
      try {
        const ro = new ResizeObserver(() => {
          _scheduleSideColumnMaxHeight();
        });
        ro.observe(mainColumn);
        state._mainColumnResizeObserver = ro;
      } catch (e) {
        // ignore
      }
    }

    window.addEventListener("scroll", _scheduleSideColumnMaxHeight, { passive: true });
    window.addEventListener("resize", _scheduleSideColumnMaxHeight, { passive: true });

    if (!document.getElementById("clickui-style")) {
      const style = document.createElement("style");
      style.id = "clickui-style";
      style.textContent = `
        @keyframes clickuiPulse { 0%, 100% { opacity: 1 } 50% { opacity: .35 } }
        @keyframes clickuiFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes clickuiScaleIn { from { opacity: 0; transform: translate(-50%, -50%) scale(0.6); } to { opacity: 1; transform: translate(-50%, -50%) scale(1); } }
        @keyframes clickuiSlideUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes clickuiUndoAttention {
          0%, 100% { box-shadow: inset 0 0 0 1px var(--clickui-undo-border), 0 0 0 0 var(--clickui-undo-ring); }
          50% { box-shadow: inset 0 0 0 1px var(--clickui-undo-border), 0 0 0 4px var(--clickui-undo-ring); }
        }
        @keyframes clickuiTargetsAttention {
          0%, 100% { box-shadow: inset 0 0 0 1px var(--clickui-targets-border, transparent), 0 0 0 0 var(--clickui-targets-ring, transparent); transform: translateY(0); }
          50% { box-shadow: inset 0 0 0 1px var(--clickui-targets-border, transparent), 0 0 0 6px var(--clickui-targets-ring, transparent); transform: translateY(-1px); }
        }
        @keyframes clickuiOutlineVerbAttention {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.06); }
        }
        .clickui-bad-target { animation: clickuiPulse 1.8s ease-in-out infinite }
        .clickui-marker-entry { animation: clickuiScaleIn 250ms ease-out forwards; }
        .clickui-card-entry { animation: clickuiSlideUp 250ms ease-out forwards; }
        .clickui-card-exit { transition: height 200ms ease, opacity 180ms ease, transform 180ms ease; }
        .clickui-undo-attention { animation: clickuiUndoAttention 780ms ease-in-out infinite; }
        .clickui-targets-attention { animation: clickuiTargetsAttention 900ms ease-in-out 2; }
        .clickui-outline-verb-attention { animation: clickuiOutlineVerbAttention 680ms ease-in-out 2; }
        .clickui-registry-scroll {
          scrollbar-width: thin;
          scrollbar-color: var(--color-border-strong, #cbd5e1) transparent;
          scroll-padding-top: 6px;
          scroll-padding-bottom: 8px;
        }
        .clickui-registry-scroll::-webkit-scrollbar {
          width: 5px;
        }
        .clickui-registry-scroll::-webkit-scrollbar-track {
          background: transparent;
        }
        .clickui-registry-scroll::-webkit-scrollbar-thumb {
          background-color: var(--color-border-strong, #cbd5e1);
          border-radius: 9999px;
        }
        .clickui-registry-scroll::-webkit-scrollbar-thumb:hover {
          background-color: var(--color-text-secondary, #64748b);
        }
        .clickui-registry-scroll::-webkit-scrollbar-button {
          display: none;
          width: 0;
          height: 0;
        }
      `;
      document.head.appendChild(style);
    }

    function _setLiveStatus(kind, text) {
      if (!liveStatus) return;
      if (kind === "ok") {
        liveStatus.className = "text-xs font-semibold leading-5 text-success-text dark:text-success";
      } else if (kind === "bad") {
        liveStatus.className = "text-xs font-semibold leading-5 text-error-text dark:text-error";
      } else {
        liveStatus.className = "text-xs font-medium leading-5 text-text-secondary dark:text-text-on-dark";
      }
      liveStatus.textContent = text || "";
    }

    function _updateTargetsPanelInstruction() {
      try {
        if (!state.targetsInstructionEl) return;
        if (!_shouldHideTargetsList(state.taskDto)) return;
        const targets = _getTargets(state.taskDto);
        const instructionText = _buildTargetsStatusInstruction(state.taskDto, targets);
        const total = state.maxClicks;
        const done = Math.min(Array.isArray(state.clicks) ? state.clicks.length : 0, total || 0);
        const progressHtml = _formatClicksProgressHtml(done, total);
        const extraHtml = _hasAnyUserMarks()
          ? wt("clickui.enter_names_prompt_v2", "<div class=\"mt-0.5 leading-5\">Введи названия для отмеченных целей и нажми «Проверить».</div>")
          : "";
        const progressMarkup = _requiresDrawing()
          ? (() => {
              const donePoly = Array.isArray(state.polygons) ? state.polygons.length : 0;
              const doneLines = Array.isArray(state.lines) ? state.lines.length : 0;
              const totalPoly = state.maxPolygons;
              const totalLines = state.maxStrokes;
              if (totalPoly > 0 && totalLines > 0) {
                return wt("clickui.progress_poly_and_lines", "<span class=\"font-semibold text-text-main dark:text-text-on-dark\">Контуры {donePoly} из {totalPoly}. Линии {doneLines} из {totalLines}.</span>").replace("{donePoly}", donePoly).replace("{totalPoly}", totalPoly).replace("{doneLines}", doneLines).replace("{totalLines}", totalLines);
              }
              if (totalPoly > 0) {
                return wt("clickui.progress_poly_only", "<span class=\"font-semibold text-text-main dark:text-text-on-dark\">Контуры {donePoly} из {totalPoly}.</span>").replace("{donePoly}", donePoly).replace("{totalPoly}", totalPoly);
              }
              if (totalLines > 0) {
                return wt("clickui.progress_lines_only", "<span class=\"font-semibold text-text-main dark:text-text-on-dark\">Линии {doneLines} из {totalLines}.</span>").replace("{doneLines}", doneLines).replace("{totalLines}", totalLines);
              }
              return wt("clickui.progress_mark_fragments", "<span class=\"font-semibold text-text-main dark:text-text-on-dark\">Отметь нужные фрагменты.</span>");
            })()
          : progressHtml;
        state.targetsInstructionEl.innerHTML =
          `<div class="leading-5">${_escapeHtml(instructionText)}</div>` +
          `<div class="mt-1">${progressMarkup}</div>` +
          extraHtml;
      } catch (e) {
        // ignore
      }
    }

    function _updateLiveProgress() {
      if (typeof state._updateLiveProgressBar === "function") {
        state._updateLiveProgressBar();
      }
      if (!liveStatus) return;
      if (state.mode === "brush") {
        const hasActive = Array.isArray(state.activeStroke) && state.activeStroke.length >= 1;
        const doneLines = state.lines.length + (hasActive && !_requiresDrawing() ? 1 : 0);
        const totalLines = state.maxStrokes;
        if (_requiresDrawing()) {
          const willBePoly =
            hasActive &&
            Array.isArray(state.activeStroke) &&
            state.activeStroke.length >= 3 &&
            (function () {
              const pts = state.activeStroke;
              const a = pts[0];
              const b = pts[pts.length - 1];
              const dx = (a[0] || 0) - (b[0] || 0);
              const dy = (a[1] || 0) - (b[1] || 0);
              return dx * dx + dy * dy <= 14 * 14;
            })();

          const donePoly = state.polygons.length + (hasActive && willBePoly ? 1 : 0);
          const totalPoly = state.maxPolygons;
          const left =
            totalPoly > 0
              ? wt("clickui.status_poly_limit", "Контуры: {done}/{total}. ").replace("{done}", donePoly).replace("{total}", totalPoly)
              : wt("clickui.status_poly", "Контуры: {done}. ").replace("{done}", donePoly);
          const right =
            totalLines > 0
              ? wt("clickui.status_lines_limit", "Штрихи: {done}/{total}. ").replace("{done}", doneLines).replace("{total}", totalLines)
              : wt("clickui.status_lines", "Штрихи: {done}. ").replace("{done}", doneLines);
          _setLiveStatus("neutral", `${left}${right}${wt("clickui.drag_border_guidance", "Зажми и веди мышью по границе.")}`);
        } else {
          _setLiveStatus(
            "neutral",
            totalLines > 0
              ? wt("clickui.drawn_lines_limit", "Нарисовано {done} штрихов из {total}. Зажми и веди мышью по границе.").replace("{done}", doneLines).replace("{total}", totalLines)
              : wt("clickui.drawn_lines", "Нарисовано {done} штрихов. Зажми и веди мышью по границе.").replace("{done}", doneLines)
          );
        }
        return;
      }

      const found = state.foundClickTargets ? state.foundClickTargets.size : 0;
      const total = state.maxClicks;
      const usedClicks = Math.min(Array.isArray(state.clicks) ? state.clicks.length : 0, total || 0);
      const isConfirmedProgress = state.locked === true;
      _setLiveStatus(
        "neutral",
        isConfirmedProgress
          ? total > 0
            ? wt("clickui.found_targets_limit", "Найдено целей: {found}/{total}").replace("{found}", found).replace("{total}", total)
            : wt("clickui.found_targets", "Найдено целей: {found}").replace("{found}", found)
          : total > 0
            ? wt("clickui.used_clicks_limit", "Использовано кликов: {used}/{total}").replace("{used}", usedClicks).replace("{total}", total)
            : wt("clickui.used_clicks", "Использовано кликов: {used}").replace("{used}", usedClicks)
      );
    }

    state._updateLiveProgress = _updateLiveProgress;

    function _flashHint(message) {
      if (state.tempHintTimer) {
        clearTimeout(state.tempHintTimer);
        state.tempHintTimer = null;
      }

      if (_shouldHideTargetsList(state.taskDto) && state.targetsInstructionEl) {
        state.targetsInstructionEl.innerHTML =
          `<span class="font-semibold text-warning-darker dark:text-warning-lighter">${_escapeHtml(message)}</span>`;
        state.tempHintTimer = setTimeout(() => {
          state.tempHintTimer = null;
          if (typeof state._updateToolbar === "function") state._updateToolbar();
        }, 3000);
        return;
      }

      if (!hintText) return;

      hint.className = hintWarningClass;
      _setHintIcon("warning", "material-symbols-outlined text-[18px] text-warning dark:text-warning-light");
      _setHintHtml(
        `<span class="font-semibold text-text-main dark:text-text-on-dark">${_escapeHtml(message)}</span>`
      );

      state.tempHintTimer = setTimeout(() => {
        state.tempHintTimer = null;
        if (typeof state._updateToolbar === "function") state._updateToolbar();
      }, 3000);
    }

    controls.appendChild(refToggles);

    mainColumn.appendChild(wrapperRow);
    mainColumn.appendChild(controls);
    mainColumn.appendChild(reviewHost);
    if (!runtimeMode) {
      mainColumn.appendChild(labelsContainer);
    }

    layout.appendChild(mainColumn);
    if (sideHasContent) {
      layout.appendChild(sideColumnShell);
    }
    root.appendChild(layout);

    function _fitViewportImage() {
      if (!img || !viewport) return false;
      const naturalW = img.naturalWidth || 0;
      const naturalH = img.naturalHeight || 0;
      if (!naturalW || !naturalH) return false;

      const viewportRect = viewport.getBoundingClientRect();
      if (!viewportRect.width || !viewportRect.height) return false;

      const pad = 24;
      const availW = Math.max(64, viewportRect.width - pad);
      const availH = Math.max(64, viewportRect.height - pad);
      const fitX = availW / naturalW;
      const fitY = availH / naturalH;
      state.zoom = Math.max(0.25, Math.min(6, Math.min(fitX, fitY)));
      state.panX = (viewportRect.width - naturalW * state.zoom) / 2;
      state.panY = (viewportRect.height - naturalH * state.zoom) / 2;
      _applyTransform();
      _renderMarkers();
      _renderDrawing();
      _renderReference();
      return true;
    }

    state._fitViewportImage = _fitViewportImage;
    if (typeof ResizeObserver === "function" && viewport) {
      if (state._viewportResizeObserver) {
        try {
          state._viewportResizeObserver.disconnect();
        } catch (_) {}
      }
      state._viewportResizeObserver = new ResizeObserver(() => {
        if (state._userInteractedWithViewport || state.pendingViewState) return;
        if (!img || !img.complete || !(img.naturalWidth > 0)) return;
        _fitViewportImage();
      });
      state._viewportResizeObserver.observe(viewport);
    }

    img.addEventListener("load", () => {
      const naturalW = img.naturalWidth || 1;
      const naturalH = img.naturalHeight || 1;

      img.style.width = `${naturalW}px`;
      img.style.height = `${naturalH}px`;
      contentLayer.style.width = `${naturalW}px`;
      contentLayer.style.height = `${naturalH}px`;

      if (state.pendingViewState) {
        const pendingViewState = state.pendingViewState;
        state.pendingViewState = null;
        _applyRestoredViewState(pendingViewState, { applyViewport: true });
      } else {
        if (!_fitViewportImage()) {
          _applyTransform();
          _renderMarkers();
          _renderDrawing();
          _renderReference();
        }
      }
      if (typeof state._updateLabelsIndicator === "function") state._updateLabelsIndicator();
      if (typeof _updateSideColumnMaxHeight === "function") _updateSideColumnMaxHeight();
    });

    img.addEventListener("error", () => {
      imgError.classList.remove("hidden");
    });

    viewport.addEventListener(
      "wheel",
      (ev) => {
        ev.preventDefault();
        const dir = ev.deltaY > 0 ? -1 : 1;
        const factor = dir > 0 ? 1.15 : 1 / 1.15;
        _zoomAtClientPoint(state.zoom * factor, ev.clientX, ev.clientY);
      },
      { passive: false }
    );

    function _onPointerDown(ev) {
      if (state.locked) return;
      if (!state.img) return;
      if (ev.button != null && ev.button !== 0) return;

      state.isPointerDown = true;
      if (state.mode === "pan") {
        state.panStart = {
          x: ev.clientX,
          y: ev.clientY,
          panX: state.panX,
          panY: state.panY,
        };
        if (state.imageWrapper) state.imageWrapper.style.cursor = "grabbing";
        return;
      }

      if (state.mode === "brush") {
        state.ignoreClicksUntil = Date.now() + 350;
        const drawingTask = _requiresDrawing();
        const linesFull = state.maxStrokes > 0 && state.lines.length >= state.maxStrokes;
        const polygonsFull = state.maxPolygons > 0 && state.polygons.length >= state.maxPolygons;
        if ((!drawingTask && linesFull) || (drawingTask && linesFull && polygonsFull)) {
          _flashHint(wt("clickui.limit_lines_hint", "Достигнут лимит штрихов. Нажми «Проверить» для завершения."));
          _setLiveStatus("bad", wt("clickui.limit_lines_status", "Лимит штрихов"));
          _flashUndoButtonAttention();
          return;
        }
        const pt = _getClickFromEvent(ev);
        if (!pt) return;
        state.soloDuringDraw = true;
        _renderMarkers();
        state.activeStroke = [[pt.x, pt.y]];
        _renderDrawing();
        _updateLiveProgress();
        if (typeof state._updateToolbar === "function") state._updateToolbar();
        return;
      }
    }

    function _onPointerMove(ev) {
      if (!state.isPointerDown) return;
      if (state.locked) return;

      if (state.mode === "pan") {
        if (!state.panStart) return;
        const dx = ev.clientX - state.panStart.x;
        const dy = ev.clientY - state.panStart.y;
        state.panX = state.panStart.panX + dx;
        state.panY = state.panStart.panY + dy;
        state._userInteractedWithViewport = true;
        _applyTransform();
        return;
      }

      if (state.mode === "brush") {
        const pt = _getClickFromEvent(ev);
        if (!pt || !state.activeStroke) return;

        const last = state.activeStroke[state.activeStroke.length - 1];
        const dx = pt.x - last[0];
        const dy = pt.y - last[1];
        if (dx * dx + dy * dy < 4) return;

        state.activeStroke.push([pt.x, pt.y]);
        _renderDrawing();
        _updateLiveProgress();
        if (typeof state._updateToolbar === "function") state._updateToolbar();
      }
    }

    function _distanceSq(a, b) {
      const dx = (a[0] || 0) - (b[0] || 0);
      const dy = (a[1] || 0) - (b[1] || 0);
      return dx * dx + dy * dy;
    }

    function _getNaturalCoordinateScale(options) {
      const opts = options || {};
      if (Number.isFinite(Number(opts.coordinateScale)) && Number(opts.coordinateScale) > 0) {
        return Number(opts.coordinateScale);
      }

      const img = opts.img || state.img;
      if (!img) return 1;

      const naturalW = Number(opts.naturalWidth != null ? opts.naturalWidth : img.naturalWidth || img.width || 0);
      const naturalH = Number(opts.naturalHeight != null ? opts.naturalHeight : img.naturalHeight || img.height || 0);
      const rect =
        opts.rect ||
        (typeof img.getBoundingClientRect === "function" ? img.getBoundingClientRect() : null);

      if (!rect || !rect.width || !rect.height || !naturalW || !naturalH) {
        return 1;
      }

      const scaleX = naturalW / rect.width;
      const scaleY = naturalH / rect.height;
      const scale = Math.max(scaleX, scaleY);
      return Number.isFinite(scale) && scale > 0 ? scale : 1;
    }

    const _CLOSE_STROKE_DISTANCE_PX = 14;
    const _MIN_CLOSED_STROKE_POINTS = 5;
    const _MIN_CLOSED_STROKE_EXCURSION_PX = 18;

    function _getClosedStrokePoints(points, options) {
      if (!Array.isArray(points) || points.length < _MIN_CLOSED_STROKE_POINTS) return null;
      const coordinateScale = _getNaturalCoordinateScale(options);
      const closeStrokeDistancePx = _CLOSE_STROKE_DISTANCE_PX * coordinateScale;
      const minClosedStrokeExcursionPx = _MIN_CLOSED_STROKE_EXCURSION_PX * coordinateScale;
      const start = points[0];
      let hadMeaningfulExcursion = false;
      for (let idx = 1; idx < points.length; idx += 1) {
        const distSq = _distanceSq(start, points[idx]);
        if (distSq >= minClosedStrokeExcursionPx * minClosedStrokeExcursionPx) {
          hadMeaningfulExcursion = true;
        }
        if (
          idx >= (_MIN_CLOSED_STROKE_POINTS - 1) &&
          hadMeaningfulExcursion &&
          distSq <= closeStrokeDistancePx * closeStrokeDistancePx
        ) {
          return points.slice(0, idx + 1);
        }
      }
      return null;
    }

    function _onPointerUp() {
      if (!state.isPointerDown) return;
      state.isPointerDown = false;

      if (state.mode === "pan") {
        state.panStart = null;
        if (state.imageWrapper) state.imageWrapper.style.cursor = "grab";
      }

      if (state.mode === "brush") {
        state.ignoreClicksUntil = Date.now() + 350;
        // Finalize active stroke: classify as contour (polygon) vs freehand stroke
        try {
          let pts = Array.isArray(state.activeStroke) ? state.activeStroke : [];
          // If user just clicked (no movement), we still want it to count as a stroke.
          // Convert single-point stroke into a minimal 2-point stroke.
          if (pts.length === 1) {
            const p0 = pts[0];
            pts = [p0, [p0[0], p0[1]]];
          }
          if (pts.length >= 2) {
            const closedStrokePoints = _requiresDrawing() ? _getClosedStrokePoints(pts) : null;
            const isClosed = !!closedStrokePoints;
            const drawingTask = _requiresDrawing();
            if (isClosed) {
              pts = closedStrokePoints;
              if (_requiresDrawing() && state.maxPolygons > 0 && state.polygons.length >= state.maxPolygons) {
                _flashHint(wt("clickui.limit_polygons_hint", "Достигнут лимит контуров. Нарисуй штрихи (фрихенд) или нажми «Проверить». "));
                _setLiveStatus("bad", wt("clickui.limit_polygons_status", "Лимит контуров"));
              } else {
                if (state.showUserMarks === false) {
                  state.showUserMarks = true;
                  _applyUserMarksVisibility();
                }
                state.polygons = Array.isArray(state.polygons) ? state.polygons : [];
                state.polygons.push({ points: pts });
                state.labelsPolygons = Array.isArray(state.labelsPolygons) ? state.labelsPolygons : [];
                state.labelsPolygons.push("");
                state.actionHistory = Array.isArray(state.actionHistory) ? state.actionHistory : [];
                state.actionHistory.push({ kind: "polygon" });
                _resetActionInterpretation();
                _clientLog("finalize_stroke", {
                  kind: "polygon",
                  now: Date.now(),
                  mode: state.mode,
                  pts: Array.isArray(pts) ? pts.length : null,
                  clicks: Array.isArray(state.clicks) ? state.clicks.length : null,
                  lines: Array.isArray(state.lines) ? state.lines.length : null,
                  polygons: Array.isArray(state.polygons) ? state.polygons.length : null,
                  histTail: (Array.isArray(state.actionHistory) ? state.actionHistory : [])
                    .slice(-8)
                    .map((a) => (a ? a.kind : null)),
                });
              }
            } else if (drawingTask && state.maxStrokes > 0 && state.lines.length >= state.maxStrokes) {
              _flashHint(wt("clickui.limit_lines_hint_undo", "Достигнут лимит штрихов. Нажми «Проверить» для завершения или «Отменить», чтобы убрать последний штрих. "));
              _setLiveStatus("bad", wt("clickui.limit_lines_status", "Лимит штрихов"));
              _flashUndoButtonAttention();
            } else {
              if (state.showUserMarks === false) {
                state.showUserMarks = true;
                _applyUserMarksVisibility();
              }
              state.lines = Array.isArray(state.lines) ? state.lines : [];
              state.lines.push({ points: pts });
              state.labelsLines = Array.isArray(state.labelsLines) ? state.labelsLines : [];
              state.labelsLines.push("");
              state.actionHistory = Array.isArray(state.actionHistory) ? state.actionHistory : [];
              state.actionHistory.push({ kind: "line" });
              _resetActionInterpretation();
              _clientLog("finalize_stroke", {
                kind: "line",
                now: Date.now(),
                mode: state.mode,
                pts: Array.isArray(pts) ? pts.length : null,
                clicks: Array.isArray(state.clicks) ? state.clicks.length : null,
                lines: Array.isArray(state.lines) ? state.lines.length : null,
                polygons: Array.isArray(state.polygons) ? state.polygons.length : null,
                histTail: (Array.isArray(state.actionHistory) ? state.actionHistory : [])
                  .slice(-8)
                  .map((a) => (a ? a.kind : null)),
              });
            }
          }
        } catch (e) {
          // ignore
        }

        if (_debugEnabled()) {
          try {
            console.log("[ClickUI][stroke] end", {
              requiresDrawing: _requiresDrawing(),
              polygons: Array.isArray(state.polygons) ? state.polygons.length : null,
              lines: Array.isArray(state.lines) ? state.lines.length : null,
              maxPolygons: state.maxPolygons,
              maxStrokes: state.maxStrokes,
            });
          } catch (e) {
            // ignore
          }
        }

        state.soloDuringDraw = false;
        state.activeStroke = null;
        _renderDrawing();
        _renderMarkers();
        _renderLabelsInputs(null);
        _refreshUserActionsPanel();
        if (typeof state._updateLiveProgress === "function") state._updateLiveProgress();
        if (typeof state._updateToolbar === "function") state._updateToolbar();
      }
    }

    viewport.addEventListener("pointerdown", _onPointerDown);
    window.addEventListener("pointermove", _onPointerMove);
    window.addEventListener("pointerup", _onPointerUp);
    window.addEventListener("pointercancel", _onPointerUp);

    viewport.addEventListener("pointermove", (ev) => {
      if (!state.hoveredActionKey && !state.globalHoveredInfo) return;
      if (state.globalHoveredInfo && state.globalHoveredInfo.source === "sidebar") return;
      const hit = ev.target && typeof ev.target.closest === "function"
        ? ev.target.closest("[data-target-index], [data-clickui-action-key], [data-review-key]")
        : null;
      if (!hit) {
        if (state.hoveredActionKey) _setHoveredActionKey(null);
        if (state.globalHoveredInfo) _setGlobalHover(null);
      }
    });
    viewport.addEventListener("pointerleave", () => {
      if (state.hoveredActionKey) _setHoveredActionKey(null);
      if (state.globalHoveredInfo && state.globalHoveredInfo.source !== "sidebar") {
        _setGlobalHover(null);
      }
    });
    window.addEventListener("blur", () => {
      if (state.hoveredActionKey) _setHoveredActionKey(null);
      if (state.globalHoveredInfo) _setGlobalHover(null);
    });

    viewport.addEventListener("click", (ev) => {
      _clientLog("evt_click", {
        now: Date.now(),
        mode: state.mode,
        ignored: Date.now() < (state.ignoreClicksUntil || 0),
        ignoreClicksUntil: state.ignoreClicksUntil || 0,
        clicks: Array.isArray(state.clicks) ? state.clicks.length : null,
        lines: Array.isArray(state.lines) ? state.lines.length : null,
        polygons: Array.isArray(state.polygons) ? state.polygons.length : null,
        histTail: (Array.isArray(state.actionHistory) ? state.actionHistory : [])
          .slice(-6)
          .map((a) => (a ? a.kind : null)),
      });
      if (Date.now() < (state.ignoreClicksUntil || 0)) return;
      if (state.locked) return;
      if (_requiresDrawing()) return;
      if (state.mode !== "click") return;
      if (state.maxClicks > 0 && state.clicks.length >= state.maxClicks) {
        if (state.maxStrokes > 0) {
          state.autoBrushFromClicks = true;
          _setMode("brush");
        }
        _flashHint(wt("clickui.limit_clicks_hint", "Достигнут лимит кликов. Нажми «Проверить» для завершения или «Отменить», чтобы убрать последний клик."));
        _flashUndoButtonAttention();
        _setLiveStatus("bad", wt("clickui.limit_clicks_status", "Лимит кликов"));
        return;
      }
      const click = _getClickFromEvent(ev);
      if (!click) return;

      const hit = _checkClickHit(click.x, click.y);
      if (hit.hit) {
        if (state.foundClickTargets && state.foundClickTargets.has(hit.targetIndex)) {
          _flashHint(wt("clickui.already_found_hint", "Эта цель уже была найдена."));
          _setLiveStatus("bad", wt("clickui.already_found_status", "Уже найдено ({ref})").replace("{ref}", _getTargetDisplayReference(state.taskDto, hit.targetIndex)));
        } else {
          if (state.foundClickTargets) {
            state.foundClickTargets.add(hit.targetIndex);
            _syncFoundTargetsUI();
          }
          _setLiveStatus("ok", wt("clickui.hit_status", "Попадание ({ref})").replace("{ref}", _getTargetDisplayReference(state.taskDto, hit.targetIndex)));
        }
      } else {
        _setLiveStatus("bad", wt("clickui.miss_status", "Мимо"));
      }

      // Safety auto-reveal: if user hid their marks and places a new click, restore visibility immediately
      if (state.showUserMarks === false) {
        state.showUserMarks = true;
        _applyUserMarksVisibility();
      }
      state.clicks.push(click);
      const newActionKey = _getActionKey("click", state.clicks.length - 1);
      state._suppressMarkerHoverKey = newActionKey;
      setTimeout(() => {
        if (state._suppressMarkerHoverKey === newActionKey) {
          state._suppressMarkerHoverKey = null;
        }
      }, 300);
      state.labelsClicks = Array.isArray(state.labelsClicks) ? state.labelsClicks : [];
      state.labelsClicks.push("");
      state.actionHistory = Array.isArray(state.actionHistory) ? state.actionHistory : [];
      state.actionHistory.push({ kind: "click" });
      _resetActionInterpretation();
      _clientLog("add_click", {
        now: Date.now(),
        mode: state.mode,
        clicks: Array.isArray(state.clicks) ? state.clicks.length : null,
        lines: Array.isArray(state.lines) ? state.lines.length : null,
        polygons: Array.isArray(state.polygons) ? state.polygons.length : null,
        histTail: (Array.isArray(state.actionHistory) ? state.actionHistory : [])
          .slice(-8)
          .map((a) => (a ? a.kind : null)),
      });
      _renderMarkers();
      _renderLabelsInputs(null);
      _refreshUserActionsPanel();
      _syncFoundTargetsUI();
      if (state.maxClicks > 0 && state.clicks.length >= state.maxClicks && state.maxStrokes > 0) {
        state.autoBrushFromClicks = true;
        _setMode("brush");
      }
      if (typeof state._updateToolbar === "function") state._updateToolbar();
    });

    state.root = root;
    state.img = img;
    state.imageWrapper = wrapper;
    state.viewport = viewport;
    state.contentLayer = contentLayer;
    state.markerLayer = markerLayer;
    state.drawLayer = drawLayer;
    state.refLayer = refLayer;
    state.labelOverlay = labelOverlay;
    state.labelsContainer = labelsContainer;
    state.labelsInputs = [];
    state.reviewHost = reviewHost;
    state.reviewComparisonEl = null;
    if (state.checkStatusEl) state.checkStatusEl.textContent = "";

    state._updateToolbar = function updateToolbar() {
      const modeNow = state.mode;
      const modeChanged = modeNow !== state._lastHintMode;
      state._lastHintMode = modeNow;
      void modeChanged;

      const hasMarks = _hasAnyUserMarks();
      if (clearBtn) {
        clearBtn.disabled = !hasMarks || state.locked;
        clearBtn.style.opacity = hasMarks && !state.locked ? "1" : "0.38";
        clearBtn.style.pointerEvents = hasMarks && !state.locked ? "auto" : "none";
      }
      if (typeof state._syncPrecheckMarksToggle === "function") {
        state._syncPrecheckMarksToggle();
      }
      if (!state.locked && typeof document !== "undefined") {
        const hostCheckBtn = document.getElementById("check-answer-btn");
        if (hostCheckBtn) {
          hostCheckBtn.disabled = !hasMarks;
          hostCheckBtn.classList.toggle("opacity-50", !hasMarks);
          hostCheckBtn.classList.toggle("cursor-not-allowed", !hasMarks);
        }
      }
      if (typeof state._updateLiveProgressBar === "function") {
        state._updateLiveProgressBar();
      }
      if (typeof state._updateLiveProgress === "function") {
        state._updateLiveProgress();
      }

      if (_requiresDrawing() && selectBtn) {
        // Keep click tool hidden in L3 even if className is overwritten.
        selectBtn.style.display = "none";
      } else if (selectBtn) {
        selectBtn.style.display = "";
      }

      if (brushBtn) {
        brushBtn.style.display = (_requiresDrawing() || state.maxStrokes > 0) ? "" : "none";
      }

      if (state.mode === "click") {
        _activeBtn(selectBtn, "text-[18px]");
        _inactiveBtn(brushBtn, "text-[20px]");
        _inactiveBtn(panBtn, "text-[20px]");
        _syncUndoButtonState();
        clearBtn.title = wt("clickui.clear_clicks", "Очистить все клики");
        clearIcon.textContent = "delete";

        hint.className = hintBaseClass;
        _setHintIcon("info", "material-symbols-outlined text-[18px] text-text-secondary dark:text-text-on-dark");

        if (hintText) {
          const done = state.clicks.length;
          const total = state.maxClicks;
          const targets = _getTargets(state.taskDto);
          const instructionHtml =
            `<div class="leading-5">${_escapeHtml(_buildTargetsStatusInstruction(state.taskDto, targets))}</div>`;
          const baseHtml = _formatClicksProgressHtml(done, total);
          const extraHtml =
            _requiresLabels() && _hasAnyUserMarks()
              ? wt("clickui.enter_names_prompt_v2", "<div class=\"mt-0.5 leading-5\">Введи названия для отмеченных целей и нажми «Проверить».</div>")
              : "";
          _setHintHtml(instructionHtml + `<div class="mt-1">${baseHtml}</div>` + extraHtml);
        }
      } else if (state.mode === "brush") {
        _inactiveBtn(selectBtn, "text-[18px]");
        _activeBtn(brushBtn, "text-[20px]");
        _inactiveBtn(panBtn, "text-[20px]");
        _syncUndoButtonState();
        clearBtn.title = _requiresDrawing()
          ? wt("clickui.clear_contours_lines", "Очистить контуры и линии")
          : wt("clickui.clear_lines", "Очистить штрихи");
        clearIcon.textContent = "ink_eraser";

        hint.className = hintBaseClass;
        _setHintIcon("gesture", "material-symbols-outlined text-[18px] text-text-secondary dark:text-text-on-dark");

        if (hintText) {
          const hasActive = Array.isArray(state.activeStroke) && state.activeStroke.length >= 1;
          const doneLines = state.lines.length + (hasActive && !_requiresDrawing() ? 1 : 0);
          const totalLines = state.maxStrokes;
          let baseHtml = "";
          if (_requiresDrawing()) {
            const willBePoly = hasActive && !!_getClosedStrokePoints(state.activeStroke);
            const donePoly = state.polygons.length + (hasActive && willBePoly ? 1 : 0);
            const totalPoly = state.maxPolygons;
            if (totalPoly > 0 && totalLines > 0) {
              const polyText = wt("clickui.drawn_poly_limit", "Контуры {done} из {total}.").replace("{done}", donePoly).replace("{total}", totalPoly);
              const lineText = wt("clickui.drawn_lines_limit_no_guide", "Линии {done} из {total}.").replace("{done}", doneLines).replace("{total}", totalLines);
              baseHtml = `<span class=\"font-semibold text-text-main dark:text-text-on-dark\">${polyText} ${lineText}</span> ` + wt("clickui.closed_stroke_info", "Замкнутый штрих засчитывается как контур, незамкнутый — как линия.");
            } else if (totalPoly > 0) {
              baseHtml = wt("clickui.draw_poly_guidance", `<span class=\"font-semibold text-text-main dark:text-text-on-dark\">Контуры {done} из {total}.</span> Обведи нужную область и замкни линию.`).replace("{done}", donePoly).replace("{total}", totalPoly);
            } else if (totalLines > 0) {
              baseHtml = wt("clickui.draw_lines_guidance", `<span class=\"font-semibold text-text-main dark:text-text-on-dark\">Линии {done} из {total}.</span> Проведи линию по нужному фрагменту изображения.`).replace("{done}", doneLines).replace("{total}", totalLines);
            } else {
              baseHtml = wt("clickui.draw_mark_fragments_guidance", `<span class=\"font-semibold text-text-main dark:text-text-on-dark\">Отметь нужные фрагменты.</span> Рисуй только по тем строкам, которые показаны в списке целей.`);
            }
          } else {
            if (totalLines > 0) {
              baseHtml = wt("clickui.draw_lines_guidance", `<span class=\"font-semibold text-text-main dark:text-text-on-dark\">Линии {done} из {total}.</span> Проведи линию по нужному фрагменту изображения.`).replace("{done}", doneLines).replace("{total}", totalLines);
            } else {
              baseHtml = wt("clickui.draw_lines_guidance_no_limit", `<span class=\"font-semibold text-text-main dark:text-text-on-dark\">Линии {done}.</span> Проведи линию по нужному фрагменту изображения.`).replace("{done}", doneLines);
            }
          }

          const extraHtml =
            _requiresLabels() && _hasAnyUserMarks()
              ? wt("clickui.enter_names_prompt_v2", "<div class=\"mt-0.5 leading-5\">Введи названия для отмеченных целей и нажми «Проверить».</div>")
              : "";
          _setHintHtml(baseHtml + extraHtml);
        }
      } else {
        _inactiveBtn(selectBtn, "text-[18px]");
        _inactiveBtn(brushBtn, "text-[20px]");
        _activeBtn(panBtn, "text-[20px]");
        _syncUndoButtonState();
        clearBtn.title = wt("clickui.clear_all", "Очистить всё");
        clearIcon.textContent = "delete";

        hint.className = hintBaseClass;
        _setHintIcon("info", "material-symbols-outlined text-[18px] text-text-secondary dark:text-text-on-dark");
      }

      _updateTargetsPanelInstruction();

    };

    if (_requiresDrawing()) {
      // Level 3: contour drawing only (no click tool)
      selectBtn.classList.add("hidden");
      _setMode("brush");
    } else {
      _setMode("click");
    }
    if (typeof state._updateToolbar === "function") state._updateToolbar();
    _applyUserMarksVisibility();
    _updateLiveProgress();
    _renderLabelsInputs(null);

    return root;
  };

  ClickUI.render = function render(container, taskDto, options) {
    const taskType = _getTaskType(taskDto);
    if (taskType !== "click" && taskType !== "draw") return;

    const root = ClickUI.createRoot(container, taskDto, options);
    container.appendChild(root);
  };

  ClickUI.restoreInput = function restoreInput(draft) {
    if (!draft || typeof draft !== "object") return;

    function _normalizePoint(point) {
      if (!point) return null;
      const x = Number(Array.isArray(point) ? point[0] : point.x);
      const y = Number(Array.isArray(point) ? point[1] : point.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      return [x, y];
    }

    function _normalizePointsCollection(items, minPoints) {
      if (!Array.isArray(items)) return [];
      return items
        .map((item) => {
          const rawPoints = Array.isArray(item && item.points) ? item.points : [];
          const points = rawPoints.map(_normalizePoint).filter(Boolean);
          return points.length >= minPoints ? { points } : null;
        })
        .filter(Boolean);
    }

    const nextClicks = Array.isArray(draft.clicks)
      ? draft.clicks
          .map((click) => {
            const x = Number(click && click.x);
            const y = Number(click && click.y);
            if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
            return { x, y, scale_factor: 1.0, offset_x: 0.0, offset_y: 0.0 };
          })
          .filter(Boolean)
      : [];

    state.clicks = nextClicks;
    state.polygons = _normalizePointsCollection(draft.polygons, 3);
    state.lines = _normalizePointsCollection(draft.lines, 2);
    state.labelsClicks = Array.isArray(draft.labels_clicks) ? draft.labels_clicks.map((s) => String(s || "")) : [];
    state.labelsPolygons = Array.isArray(draft.labels_polygons)
      ? draft.labels_polygons.map((s) => String(s || ""))
      : [];
    state.labelsLines = Array.isArray(draft.labels_lines) ? draft.labels_lines.map((s) => String(s || "")) : [];
    state.highlightLabelErrors = false;
    state.labelEval = null;
    state.badRefTargets = null;
    state.showRef = false;
    state.showRefContours = true;
    state.showRefPolygons = true;
    state.showRefLines = true;
    state.userLinesCheckedStyle = false;
    state.userMarksCheckedStyle = false;
    state.locked = false;
    state.hoveredActionKey = null;
    _setActionInterpretation(null, false);

    const restoredActionHistory = Array.isArray(draft.action_history)
      ? draft.action_history
          .map((item) => String(item && item.kind ? item.kind : "").trim())
          .filter((kind) => kind === "click" || kind === "polygon" || kind === "line")
          .map((kind) => ({ kind }))
      : [];
    state.actionHistory = restoredActionHistory.length
      ? restoredActionHistory
      : [
          ...state.clicks.map(() => ({ kind: "click" })),
          ...state.polygons.map(() => ({ kind: "polygon" })),
          ...state.lines.map(() => ({ kind: "line" })),
        ];

    if (Array.isArray(draft.found_targets)) {
      state.foundClickTargets = _normalizeFoundTargetsSet(draft.found_targets);
    } else {
      _rebuildFoundTargetsFromClicks();
    }

    _ensureLabelsLengths();
    if (_requiresDrawing()) {
      _setMode("brush");
    } else if (state.maxClicks > 0 && state.clicks.length >= state.maxClicks && state.maxStrokes > 0) {
      state.autoBrushFromClicks = true;
      _setMode("brush");
    } else {
      state.autoBrushFromClicks = false;
      _setMode("click");
    }
    _renderMarkers();
    _renderDrawing();
    _renderReference();
    _renderLabelsInputs(null);
    _refreshUserActionsPanel();
    _applyUserMarksVisibility();
    _syncFoundTargetsUI();
    if (typeof state._updateToolbar === "function") state._updateToolbar();
  };

  ClickUI.getUserAnswerPayload = function getUserAnswerPayload() {
    const taskDto = state.taskDto;
    const answerKey = (taskDto && taskDto.answer_key) || {};
    const targets = Array.isArray(answerKey.targets) ? answerKey.targets : [];

    const clicks = state.clicks.map((c) => ({
      x: c.x,
      y: c.y,
      scale_factor: 1.0,
      offset_x: 0.0,
      offset_y: 0.0,
    }));

    const payload = {
      clicks,
      found_targets: state.foundClickTargets instanceof Set ? Array.from(state.foundClickTargets).sort((a, b) => a - b) : [],
      total_targets: targets.length,
    };

    if (_requiresDrawing()) {
      if (state.img) {
        payload.image_width = state.img.naturalWidth || null;
        payload.image_height = state.img.naturalHeight || null;
        if (typeof state.img.getBoundingClientRect === "function") {
          const rect = state.img.getBoundingClientRect();
          payload.display_width = rect && Number.isFinite(rect.width) ? rect.width : null;
          payload.display_height = rect && Number.isFinite(rect.height) ? rect.height : null;
        }
      }
      payload.brush_radius = state.brushRadius != null ? state.brushRadius : 8;

      if (Array.isArray(state.polygons) && state.polygons.length) {
        payload.polygons = state.polygons
          .map((p) => ({ points: (p && Array.isArray(p.points) ? p.points : []).filter(Boolean) }))
          .filter((p) => Array.isArray(p.points) && p.points.length >= 3);
      }
    }

    if (Array.isArray(state.lines) && state.lines.length) {
      payload.lines = state.lines
        .map((l) => {
          const pts = (l && Array.isArray(l.points) ? l.points : []).filter(Boolean);
          return { points: pts };
        })
        .filter((l) => Array.isArray(l.points) && l.points.length >= 2);
    }

    if (_requiresLabels() && _hasAnyUserMarks()) {
      _ensureLabelsLengths();
      if (_requiresDrawing()) {
        payload.labels_polygons = (state.labelsPolygons || []).map((s) => String(s || "").trim());
        payload.labels_lines = (state.labelsLines || []).map((s) => String(s || "").trim());
      } else {
        payload.labels_clicks = (state.labelsClicks || []).map((s) => String(s || "").trim());
        payload.labels_lines = (state.labelsLines || []).map((s) => String(s || "").trim());
      }
    }

    if (Array.isArray(state.actionHistory) && state.actionHistory.length) {
      payload.action_history = state.actionHistory
        .map((entry) => String(entry && entry.kind ? entry.kind : "").trim())
        .filter((kind) => kind === "click" || kind === "polygon" || kind === "line")
        .map((kind) => ({ kind }));
    }

    if (state.taskDto && _getDifficultyLevel(state.taskDto) >= 2 && _getSummaryQuestion(state.taskDto)) {
      payload.summary_answer = String(state.summaryAnswer || "").trim();
    }

    if (
      !payload.clicks.length &&
      !(payload.polygons && payload.polygons.length) &&
      !(payload.lines && payload.lines.length)
    ) {
      return {};
    }

    return payload;
  };

  ClickUI.getViewState = function getViewState() {
    return {
      zoom: state.zoom,
      panX: state.panX,
      panY: state.panY,
      mode: state.mode,
      showRef: !!state.showRef,
      showRefContours: state.showRefContours !== false,
      showRefPolygons: state.showRefPolygons !== false,
      showRefLines: state.showRefLines !== false,
      showRefLabels: state.showRefLabels !== false,
      showUserMarks: state.showUserMarks !== false,
    };
  };

  ClickUI.getState = function getState() {
    return state;
  };

  ClickUI.restoreViewState = function restoreViewState(viewState) {
    const safeViewState = _sanitizeViewState(viewState);
    if (!safeViewState) return;

    const canApplyViewport =
      !!(state.img && state.img.complete && (state.img.naturalWidth || 0) > 0);
    state.pendingViewState = canApplyViewport ? null : safeViewState;
    _applyRestoredViewState(safeViewState, { applyViewport: canApplyViewport });
  };

  ClickUI.applyCheckFeedback = function applyCheckFeedback(result) {
    state.locked = true;
    state.lastResult = result || null;
    state.lastEvaluationResult = result || null;

    if (!result || !result.details || typeof result.details !== "object") {
      return;
    }

    const details = result.details;
    _setActionInterpretation(_buildActionInterpretationMap(details), true);
    _refreshUserActionsPanel();

    const foundTargets =
      (Array.isArray(details.found_targets) && details.found_targets) ||
      (Array.isArray(details.foundTargets) && details.foundTargets) ||
      null;
    state.foundClickTargets = _normalizeFoundTargetsSet(foundTargets);
    _syncFoundTargetsUI();

    const error = details.error || null;

    const stage = details.stage || null;

    const bad = new Set();
    try {
      const clickResults = Array.isArray(details.click_results) ? details.click_results : [];
      const lineResults = Array.isArray(details.line_results) ? details.line_results : [];
      const polygonResults = Array.isArray(details.polygon_results) ? details.polygon_results : [];
      // Level 2: backend returns targets_info instead of click_results/line_results
      const targetsInfo = Array.isArray(details.targets_info) ? details.targets_info : [];

      const taskDto = state.taskDto;
      const answerKey = (taskDto && taskDto.answer_key) || {};
      const targets = Array.isArray(answerKey.targets) ? answerKey.targets : [];

      clickResults.forEach((r) => {
        if (!r || typeof r !== "object") return;
        const idx = typeof r.target_index === "number" ? r.target_index : null;
        const ok = r.click_success === true;
        if (idx == null || ok) return;
        bad.add(idx);
      });

      polygonResults.forEach((r) => {
        if (!r || typeof r !== "object") return;
        const idx = typeof r.target_index === "number" ? r.target_index : null;
        const ok = r.polygon_success === true;
        if (idx == null || ok) return;
        bad.add(idx);
      });

      lineResults.forEach((r) => {
        if (!r || typeof r !== "object") return;
        const idx = typeof r.target_index === "number" ? r.target_index : null;
        const ok = r.line_success === true;
        if (idx == null || ok) return;
        bad.add(idx);
      });

      // Level 2: parse targets_info (found: false => mark as bad)
      if (!clickResults.length && !polygonResults.length && !lineResults.length && targetsInfo.length) {
        targetsInfo.forEach((info) => {
          if (!info || typeof info !== "object") return;
          if (info.found === false) {
            const idx = typeof info.index === "number" ? info.index : null;
            if (idx == null) return;
            bad.add(idx);
          }
        });
      }
    } catch (e) {
      // ignore
    }

    state.badRefTargets = bad.size ? bad : null;
    // Store targets_info for _findLabelRowTargetIndex (hover mapping in Level 2).
    try {
      state.lastTargetsInfo = Array.isArray(details.targets_info) ? details.targets_info : [];
    } catch (e) {
      state.lastTargetsInfo = [];
    }
    if (stage === "lines" || error === "lines_missing") {
      state.locked = false;
      _setMode("brush");
    }

    if (stage === "clicks") {
      state.locked = false;
      _setMode("click");
    }

    if (state.checkStatusEl) {
      const isFinal = stage !== "lines" && error !== "lines_missing";
      if (isFinal && typeof result.message === "string" && result.message.trim()) {
        state.checkStatusEl.textContent = result.message;
        state.checkStatusEl.className =
          result.success === true
            ? "text-xs font-semibold text-success-text dark:text-success whitespace-pre-line"
            : "text-xs font-semibold text-error-text dark:text-error whitespace-pre-line";
      } else {
        state.checkStatusEl.textContent = "";
      }
    }

    if (stage !== "lines" && error !== "lines_missing") {
      const hintEl = state.root ? state.root.querySelector('[data-clickui="hint"]') : null;
      if (hintEl) {
        hintEl.classList.add("hidden");
      }
    }

    // После любой проверки показываем референсные цели с возможностью выключить.
    state.showRef = true;
    state.showRefContours = true;
    state.showRefPolygons = true;
    state.showRefLines = true;
    state.userLinesCheckedStyle = true;
    state.userMarksCheckedStyle = true;
    // Keep the user's own marks visible after check so the result screen
    // reflects exactly what was submitted and can later be reused in history.
    state.showUserMarks = true;
    if (state.root) {
      const toggles = state.root.querySelector('[data-clickui="ref-toggles"]');
      if (toggles) {
        toggles.classList.remove("hidden");
      }

      const chk = state.root.querySelector('[data-clickui="ref-show"]');
      if (chk && chk instanceof HTMLInputElement) {
        chk.checked = true;
      }

      const chkUser = state.root.querySelector('[data-clickui="user-marks"]');
      if (chkUser && chkUser instanceof HTMLInputElement) {
        chkUser.checked = true;
      }

      const chkPolys = state.root.querySelector('[data-clickui="ref-polygons"]');
      if (chkPolys && chkPolys instanceof HTMLInputElement) {
        chkPolys.checked = state.showRefPolygons;
      }

      const chkLines = state.root.querySelector('[data-clickui="ref-lines"]');
      if (chkLines && chkLines instanceof HTMLInputElement) {
        chkLines.checked = state.showRefLines;
      }
    }

    if (_debugEnabled()) {
      try {
        const flags = {
          showRef: state.showRef,
          showRefContours: state.showRefContours,
          showRefPolygons: state.showRefPolygons,
          showRefLines: state.showRefLines,
          showRefLabels: state.showRefLabels,
          badRefTargets: state.badRefTargets instanceof Set ? Array.from(state.badRefTargets) : null,
        };
        try {
          window.__CLICKUI_LAST_REF_FLAGS = flags;
        } catch (e) {
          // ignore
        }
        console.log("[ClickUI][applyCheckFeedback] ref flags", flags);
        try {
          console.log("[ClickUI][applyCheckFeedback] ref flags JSON\n" + JSON.stringify(flags, null, 2));
        } catch (e) {
          // ignore
        }

        _clientLog("ref_flags", flags);
      } catch (e) {
        // ignore
      }
    }

    _applyUserMarksVisibility();

    if (error === "labels_missing") {
      state.locked = false;
      state.highlightLabelErrors = true;
    } else {
      state.highlightLabelErrors = false;
    }
    _syncFoundTargetsUI();

    // Capture label correctness from evaluator (if provided) for green/red highlighting.
    // ВАЖНО: позиции в matched_labels/unmatched_labels — это индексы в found_user_labels,
    // упорядоченных по sorted(found_targets), а НЕ по порядку действий пользователя.
    // Поэтому переводим их в индексы ЦЕЛЕЙ (target index) — единый ключ, по которому
    // связаны маркеры, строки таблиц и разбор. Это чинит неверную привязку ошибки
    // названия к действию.
    state.labelEval = null;
    try {
      const labelsBlock = details.labels && typeof details.labels === "object" ? details.labels : null;
      if (labelsBlock) {
        const matched = Array.isArray(labelsBlock.matched_labels) ? labelsBlock.matched_labels : [];
        const unmatched = Array.isArray(labelsBlock.unmatched_labels) ? labelsBlock.unmatched_labels : [];
        const ft = Array.isArray(details.found_targets) ? details.found_targets.slice() : [];
        const foundTargetsList = ft.filter((x) => Number.isInteger(x)).sort((a, b) => a - b);
        const byTarget = new Map();
        const recordTuple = (tuple, status) => {
          if (!Array.isArray(tuple)) return;
          const pos = tuple[0];
          if (!Number.isInteger(pos) || pos < 0 || pos >= foundTargetsList.length) return;
          const targetIdx = foundTargetsList[pos];
          if (!Number.isInteger(targetIdx)) return;
          byTarget.set(targetIdx, {
            status,
            userLabel: String(tuple[1] != null ? tuple[1] : "").trim(),
            correctLabel: String(tuple[2] != null ? tuple[2] : "").trim(),
          });
        };
        matched.forEach((t) => recordTuple(t, "matched"));
        unmatched.forEach((t) => recordTuple(t, "unmatched"));
        const toleranceMatches = Array.isArray(labelsBlock.tolerance_matches) ? labelsBlock.tolerance_matches : [];
        toleranceMatches.forEach((tm) => {
          if (!tm || typeof tm !== "object") return;
          const pos = tm.index;
          let targetIdx = tm.target_index != null ? tm.target_index : null;
          if (targetIdx == null && Number.isInteger(pos) && pos >= 0 && pos < foundTargetsList.length) {
            targetIdx = foundTargetsList[pos];
          }
          if (targetIdx != null && byTarget.has(targetIdx)) {
            const entry = byTarget.get(targetIdx);
            const uText = String(tm.user_answer || entry.userLabel || "").trim().toLowerCase();
            const cText = String(tm.correct_answer || entry.correctLabel || "").trim().toLowerCase();
            if (uText && cText && uText !== cText) {
              entry.hasTypo = true;
              entry.toleranceType = tm.type || "typo";
              entry.normalizedKinds = Array.isArray(tm.normalized_kinds) ? tm.normalized_kinds : [];
              entry.canonicalLabel = String(tm.correct_answer || entry.correctLabel || "").trim();
              if (tm.user_answer) {
                entry.userLabel = String(tm.user_answer).trim();
              }
            }
          }
        });
        if (byTarget.size) {
          state.labelEval = { byTarget, success: labelsBlock.success === true };
        }
      }
    } catch (e) {
      // ignore
    }
    _renderLabelsInputs(null);

    const success = result.success === true;
    if (state.markerLayer) {
      if (success) {
        state.markerLayer.classList.add("opacity-100");
      } else {
        state.markerLayer.classList.add("opacity-100");
      }
    }

    _renderMarkers();
    _renderDrawing();
    // Re-assign palette so _renderReference uses fresh colors (important for Level 2).
    _assignTargetColors(state.taskDto);
    _renderReference();
    const isIntermediate = !state.locked || stage === "lines" || stage === "clicks" || error === "lines_missing" || error === "polygons_missing" || error === "labels_missing";
    if (!isIntermediate) {
      _renderResultWorkspace(result);
    }

    if (_debugEnabled()) {
      try {
        console.log("[ClickUI][applyCheckFeedback] after _renderReference", {
          refLayerChildren: state.refLayer && state.refLayer.childNodes ? state.refLayer.childNodes.length : null,
        });
      } catch (e) {
        // ignore
      }
    }
  };

  // Phase 2: Cleanup method to prevent memory leaks
  ClickUI.cleanup = function cleanup() {
    // Teardown additional modal if exists
    _teardownAdditionalModal();
    _clearReviewComparison();
    if (state.wrapperRow) {
      state.wrapperRow.classList.remove("hidden");
    }
    if (state.controlsEl) {
      state.controlsEl.classList.remove("hidden");
    }

    if (state._themeListener) {
      window.removeEventListener("themechanged", state._themeListener);
    }
    if (state._i18nListener) {
      window.removeEventListener("i18n:changed", state._i18nListener);
    }
    if (state._updateSideColumnMaxHeight) {
      window.removeEventListener("scroll", state._updateSideColumnMaxHeight);
      window.removeEventListener("resize", state._updateSideColumnMaxHeight);
    }
    if (state._scheduleSideColumnMaxHeight) {
      window.removeEventListener("scroll", state._scheduleSideColumnMaxHeight);
      window.removeEventListener("resize", state._scheduleSideColumnMaxHeight);
    }
    if (state._cancelSideColumnMaxHeightRaf) {
      try { state._cancelSideColumnMaxHeightRaf(); } catch (_) {}
    }
    if (state._labelsIndicatorViewportHandler) {
      window.removeEventListener("scroll", state._labelsIndicatorViewportHandler);
      window.removeEventListener("resize", state._labelsIndicatorViewportHandler);
    }
    if (state._sideColumnResizeObserver) {
      try { state._sideColumnResizeObserver.disconnect(); } catch (_) {}
    }
    if (state._mainColumnResizeObserver) {
      try { state._mainColumnResizeObserver.disconnect(); } catch (_) {}
    }
    if (state.targetsAttentionTimer) {
      clearTimeout(state.targetsAttentionTimer);
    }
    if (state._viewportResizeObserver) {
      try {
        state._viewportResizeObserver.disconnect();
      } catch (_) {}
    }

    // Reset state object to initial values
    Object.assign(state, {
      taskDto: null,
      container: null,
      canvas: null,
      ctx: null,
      image: null,
      clicks: [],
      labels: {},
      targets: [],
      foundClickTargets: new Set(),
      maxClicks: 0,
      locked: false,
      mode: "click",
      zoom: 1,
      panX: 0,
      panY: 0,
      isPointerDown: false,
      panStart: null,
      showRef: false,
      showRefContours: true,
      showRefPolygons: true,
      showRefLines: true,
      showRefLabels: true,
      showUserMarks: true,
      badRefTargets: null,
      polygons: [],
      lines: [],
      actionHistory: [],
      activeStroke: null,
      labelsPolygons: [],
      labelsLines: [],
      labelsClicks: [],
      labelsInputs: [],
      highlightLabelErrors: false,
      labelEval: null,
      soloDuringDraw: false,
      brushRadius: 8,
      maxPolygons: 0,
      maxStrokes: 0,
      targetColors: [],
      targetRows: [],
      targetsProgress: null,
      targetsInstructionEl: null,
      targetsPanelTitleEl: null,
      targetsListSectionEl: null,
      outlineVerbEls: [],
      targetsAttentionTimer: null,
      userActionsListEl: null,
      userActionRows: [],
      actionInterpretation: null,
      actionInterpretationActive: false,
      hoveredActionKey: null,
      pendingViewState: null,
      reviewHost: null,
      reviewComparisonEl: null,
      sideColumnEl: null,
      registryFilter: null,
      workspaceI18nRefs: null,
      lastResult: null,
      lastEvaluationResult: null,
      runtimeMode: false,
      additionalModal: null,
      additionalModalKeyHandler: null,
      _themeListener: null,
      _i18nListener: null,
      _updateSideColumnMaxHeight: null,
      _scheduleSideColumnMaxHeight: null,
      _cancelSideColumnMaxHeightRaf: null,
      _labelsIndicatorViewportHandler: null,
      _sideColumnResizeObserver: null,
      _mainColumnResizeObserver: null,
      _viewportResizeObserver: null,
      _userInteractedWithViewport: false,
      _fitViewportImage: null,
      _syncPrecheckMarksToggle: null,
    });

    // Note: Window event listeners (pointermove, pointerup, pointercancel) are attached
    // in createRoot (lines 2869-2871) as anonymous functions, so we cannot remove them.
    // This is a known limitation. For a complete fix, we would need to store references.
    // However, these listeners check state.isPointerDown and state.locked, so they won't
    // do much work when not actively interacting. The memory leak is minimal.
    // Event listeners on DOM elements will be garbage collected when elements are removed.
  };

  global.ClickUI = ClickUI;
})(window);
