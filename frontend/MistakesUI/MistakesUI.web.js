(function (global) {
  const MistakesUI = {};

  function wt(key, fallback) {
    if (!window.i18n || typeof window.i18n.t !== "function") return fallback;
    const v = window.i18n.t(key);
    return v !== key ? v : fallback;
  }

  const STYLE_ID = "mistakes-ui-styles";
  const getDEFAULT_CHOICE_PROMPT = () => wt("mistakesui.default_choice_prompt", "Выберите правильный вариант текста");

  const state = {
    taskDto: null,
    selections: new Set(),
    correctSet: new Set(),
    totalErrors: 0,
    container: null,
    callbacks: [],
    showReference: false,
    selectedOptionId: null,
    selectedOptionIndex: null,
    selectedOptionIds: new Set(),
    isMultiChoice: false,
    requiredChoiceCount: 1,
    originalMode: null,
    mode: null,
    locked: false,
    lastResult: null,
    sidebarRefs: null,
    choiceUiRefs: null,
    errorsUiRefs: null,
  };

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
.word-btn { display:inline-flex; align-items:center; gap:0.2rem; padding:0.02em 0.06em; margin:0; border-radius:0; transition:color 150ms, background-color 150ms, border-color 150ms, border-radius 150ms; cursor:pointer; user-select:none; border:1px solid transparent; }
.word-btn.word-has-leading-punct { padding-left: 0.01em; }
.word-btn.word-has-trailing-punct { padding-right: 0.01em; }
.word-punct-leading { margin-right: -0.05em; }
.word-punct-trailing { margin-left: -0.06em; }
.word-neutral { color: var(--color-text-main); background-color: transparent; border-bottom: 1.5px dotted color-mix(in srgb, var(--color-primary) 20%, transparent); }
.words-long-text .word-neutral { border-bottom-color: transparent; }
.word-neutral:hover,
.word-neutral:focus-visible { background-color: color-mix(in srgb, var(--color-primary) 10%, transparent); border-bottom-color: var(--color-primary); border-radius: 0.3rem; color: var(--color-primary); outline: none; }
.word-locked .word-neutral,
.word-locked .word-neutral:hover { border-bottom-color: transparent; background-color: transparent; color: var(--color-text-main); cursor: default; pointer-events: none; }
.word-correct { background-color: var(--color-bg-secondary); color: var(--color-text-secondary); border-color: transparent; border-radius: 0.35rem; padding: 0.04em 0.24em; pointer-events:none; }
.word-correct .word-label { text-decoration: line-through; text-decoration-thickness: 1.5px; text-decoration-color: var(--color-text-secondary); }
.word-correct.word-correct-only { background-color: var(--color-success-lighter); color: var(--color-success-text); border-color: var(--color-success-light); font-weight: 600; }
.word-correct.word-correct-only .word-label { text-decoration: none; }
.word-fix { display:inline-block; background-color: var(--color-success-lighter); color: var(--color-success-text); border-radius: 0.35rem; padding: 0.04em 0.32em; margin-left: 0.22em; font-weight: 600; pointer-events:none; }
.word-incorrect { background-color: color-mix(in srgb, var(--color-warning-lighter, #fef3c7) 75%, transparent); color: var(--color-warning-darker, #92400e); border-bottom: 2px dashed var(--color-warning, #f59e0b); border-radius: 0.25rem; padding: 0.02em 0.2em; pointer-events:none; }
.mistakes-fade { animation: mistakesFade 220ms ease-out forwards; opacity:0; transform: translateY(6px); }
.mistakes-fade-slow { animation: mistakesFade 320ms ease-out forwards; opacity:0; transform: translateY(8px); }
@keyframes mistakesFade { to { opacity:1; transform: translateY(0); } }
.mistakes-ref { overflow:hidden; opacity:0; max-height:0; margin-top:0; transition: opacity 220ms ease, max-height 220ms ease, transform 220ms ease; transform: translateY(6px); pointer-events:none; }
.mistakes-ref:not(.visible) { padding-top:0 !important; padding-bottom:0 !important; border-left-width:0 !important; }
.mistakes-ref.visible { opacity:1; max-height:200000px; margin-top:8px; transform: translateY(0); pointer-events:auto; }
.choice-grid { display:grid; grid-template-columns:1fr; gap:12px; }
.choice-card { position:relative; padding:16px; border:1px solid var(--color-border-subtle); border-radius:12px; background: var(--color-surface-1); transition: border-color 150ms ease, background-color 150ms ease, box-shadow 150ms ease; display:flex; flex-direction:column; gap:8px; cursor:pointer; }
.choice-card:hover:not(.locked) { border-color: var(--color-primary); background: color-mix(in srgb, var(--color-primary) 3%, var(--color-surface-1)); }
.choice-card.locked { cursor:default; }
.choice-card.selected { border-color: var(--color-primary); box-shadow: 0 0 0 1px var(--color-primary); }
.choice-card.success { border-color: var(--color-success); background: var(--color-success-lighter); box-shadow: none; }
.choice-card.fail { border-color: var(--color-error); background: var(--color-error-lighter); box-shadow: none; }
.choice-card.fail.is-unselected { border-color: var(--color-border-subtle); background: var(--color-surface-1); }
.choice-card.selected.success,
.choice-card.selected.fail { box-shadow: none; }
.choice-card-head { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.choice-head-left { display:inline-flex; align-items:center; gap:8px; flex-wrap:wrap; }
.choice-pill { display:inline-flex; align-items:center; gap:6px; font-weight:600; font-size:12px; color: var(--color-text-secondary); }
.choice-pill.success { color: var(--color-success-text); }
.choice-pill.fail { color: var(--color-error-text); }
.choice-card.is-unselected .choice-pill.fail { color: var(--color-text-muted); }
.choice-your-mark { display:inline-flex; align-items:center; font-size:12px; font-weight:600; color: var(--color-primary-dark, #3730a3); background: var(--color-primary-lighter, #eef2ff); border: 1px solid color-mix(in srgb, var(--color-primary) 25%, transparent); padding:2px 8px; border-radius:6px; }
.choice-your-mark.hidden { display:none !important; }
.choice-btn { display:inline-flex; align-items:center; gap:6px; padding:4px 10px; border-radius:8px; border:1px solid var(--color-border-subtle); font-weight:600; font-size:12px; color: var(--color-text-secondary); background: var(--color-surface-1); cursor:pointer; transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease; flex-shrink:0; }
.choice-btn:hover:not(:disabled) { border-color: var(--color-primary); color: var(--color-primary); }
.choice-btn.selected,
.choice-btn.selected:hover:not(:disabled) { background: var(--color-primary); color: var(--color-primary-fg); border-color: var(--color-primary-dark); }
.choice-btn.is-correct { background: var(--color-success-lighter); color: var(--color-success-text); border-color: var(--color-success-light, var(--color-border-subtle)); }
.choice-btn.is-wrong { background: var(--color-error-lighter); color: var(--color-error-text); border-color: var(--color-error-light, var(--color-border-subtle)); }
.choice-btn.is-wrong.is-unselected { background: var(--color-bg-secondary); color: var(--color-text-muted); border-color: var(--color-border-subtle); }
.choice-btn:disabled { cursor:default; }
`;
    document.head.appendChild(style);
  }

  function extractExplanation(taskDto, result) {
    const candidates = [
      result && result.explanation,
      result && result.details && result.details.explanation,
      taskDto && taskDto.explanation,
      taskDto && taskDto.task_data && taskDto.task_data.explanation,
      taskDto && taskDto.task_data && taskDto.task_data.content && taskDto.task_data.content.explanation,
    ];
    for (const c of candidates) {
      if (typeof c === "string" && c.trim()) return c.trim();
    }
    return "";
  }

  function renderExplanationBox(explanationText) {
    const card = document.createElement("div");
    card.setAttribute("data-mistakesui", "explanation");
    card.className = "mt-2 rounded-xl bg-bg-secondary dark:bg-surface-2 p-4 s1-feedback-enter";
    const hdr = document.createElement("div");
    hdr.className = "flex items-center gap-2 mb-1.5 text-sm font-semibold text-text-secondary";
    const ico = document.createElement("span");
    ico.className = "material-symbols-outlined text-[18px] text-primary";
    ico.textContent = "lightbulb";
    const ttl = document.createElement("span");
    ttl.textContent = wt("mistakesui.explanation_title", "Пояснение");
    hdr.appendChild(ico);
    hdr.appendChild(ttl);
    const body = document.createElement("div");
    body.className = "text-sm text-text-main dark:text-text-on-dark leading-relaxed whitespace-pre-wrap";
    body.textContent = explanationText;
    card.appendChild(hdr);
    card.appendChild(body);
    return card;
  }

  function getContent(taskDto) {
    const td = (taskDto && taskDto.task_data) || {};
    const content = td.content || {};
    return content;
  }

  function normalizeMode(content) {
    const raw = content?.mode;
    if (raw === "text_choice" || raw === "text_errors") return raw;
    if (Array.isArray(content?.options) && content.options.length >= 2) {
      return "text_choice";
    }
    return "text_errors";
  }

  function normalizeErrorSpans(content) {
    const spans = Array.isArray(content.error_spans)
      ? content.error_spans
      : Array.isArray(content.errorSpans)
        ? content.errorSpans
        : [];
    return spans
      .map((s) => ({
        start: Number(s.start),
        end: Number(s.end),
        is_correct: s.is_correct !== false ? s.is_correct : false,
      }))
      .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start);
  }

  function resolveErrorRequirement(content, totalErrors) {
    const requireAll = content?.require_all_errors === true || content?.requireAllErrors === true;
    const rawRequired = Number(content?.required_correct ?? content?.requiredCorrect ?? NaN);
    let required = Number.isFinite(rawRequired) ? Math.trunc(rawRequired) : 0;
    if (requireAll && totalErrors > 0) required = totalErrors;
    if (!Number.isFinite(required) || required < 1) required = 1;
    if (totalErrors > 0 && required > totalErrors) required = totalErrors;
    return { requireAll, required };
  }

  function splitWords(text) {
    const words = [];
    let cursor = 0;
    const tokens = text.split(/(\s+)/);
    tokens.forEach((tok) => {
      const start = cursor;
      const end = start + tok.length;
      if (tok.trim().length > 0) {
        words.push({ text: tok, start, end });
      }
      cursor = end;
    });
    return words;
  }

  function isErrorWord(word, spans) {
    return spans.some((s) => word.start < s.end && word.end > s.start && s.is_correct === false);
  }

  function splitEdgePunctuation(tok) {
    const match = tok.match(/^([«"'(\[{„\-–—]*)(.*?)([»"')\]}.,:;!?…]*)$/);
    if (match && match[2] && /[\p{L}\p{N}]/u.test(match[2])) {
      return {
        leading: match[1] || "",
        core: match[2],
        trailing: match[3] || "",
      };
    }
    return {
      leading: "",
      core: tok,
      trailing: "",
    };
  }

  function renderWordSpan(word, idx, spans, onClick) {
    const parts = splitEdgePunctuation(word.text);
    const hasWordContent = /[\p{L}\p{N}]/u.test(parts.core);
    const targetWord = isErrorWord(word, spans);

    if (!hasWordContent && !targetWord) {
      const punctOnly = document.createElement("span");
      punctOnly.className = "select-none text-text-main dark:text-text-on-dark";
      punctOnly.textContent = word.text;
      return punctOnly;
    }

    const el = document.createElement("span");
    el.className = "word-btn word-neutral";
    el.dataset.index = String(idx);
    const labelSpan = document.createElement("span");
    labelSpan.className = "word-label";
    labelSpan.textContent = parts.core;
    el.appendChild(labelSpan);
    el.addEventListener("click", () => onClick(el, idx));
    if (targetWord) {
      el.dataset.target = "true";
    }

    if (!parts.leading && !parts.trailing) {
      return el;
    }

    const wrapper = document.createElement("span");
    wrapper.className = "inline-flex items-baseline";
    if (parts.leading) {
      el.classList.add("word-has-leading-punct");
      const leadSpan = document.createElement("span");
      leadSpan.className = "select-none word-punct-leading";
      leadSpan.textContent = parts.leading;
      wrapper.appendChild(leadSpan);
    }
    wrapper.appendChild(el);
    if (parts.trailing) {
      el.classList.add("word-has-trailing-punct");
      const trailSpan = document.createElement("span");
      trailSpan.className = "select-none word-punct-trailing";
      trailSpan.textContent = parts.trailing;
      wrapper.appendChild(trailSpan);
    }
    return wrapper;
  }

  function computeAutoDiffSpan(sourceText, refText) {
    if (!sourceText || !refText || sourceText === refText) return null;
    const stripEndPunct = (s) => s.replace(/[.!?…]+$/, "");
    const cleanSrc = stripEndPunct(sourceText.trim());
    const cleanRef = stripEndPunct(refText.trim());
    if (!cleanSrc || !cleanRef || cleanSrc === cleanRef) return null;

    const minLen = Math.min(cleanSrc.length, cleanRef.length);
    let prefix = 0;
    while (prefix < minLen && cleanSrc[prefix] === cleanRef[prefix]) prefix++;
    // Snap prefix backward to word boundary so whole changed words highlight cleanly
    while (prefix > 0 && !/\s/.test(cleanRef[prefix - 1])) prefix--;

    let suffix = 0;
    while (
      suffix < minLen - prefix &&
      cleanSrc[cleanSrc.length - 1 - suffix] === cleanRef[cleanRef.length - 1 - suffix]
    ) {
      suffix++;
    }
    while (suffix > 0 && !/\s/.test(cleanRef[cleanRef.length - suffix])) suffix--;

    const start = prefix;
    const end = cleanRef.length - suffix;
    if (end <= start) return null;
    return { start, end };
  }

  function extractSpanReplacement(sourceText, refText, span, allSpans) {
    if (!sourceText || !refText || !span) return "";
    const beforeRaw = sourceText.slice(Math.max(0, span.start - 24), span.start);
    const afterRaw = sourceText.slice(span.end, Math.min(sourceText.length, span.end + 24));
    const beforeMatch = beforeRaw.match(/(?:^|\s)(\S+(?:\s+\S+)?\s*)$/);
    const afterMatch = afterRaw.match(/^(\s*\S+(?:\s+\S+)?)(?:\s|$)/);
    const beforeAnchor = beforeMatch ? beforeMatch[1] : beforeRaw;
    const afterAnchor = afterMatch ? afterMatch[1] : afterRaw;
    const isAtStart = span.start === 0 || /^[«"'(\[{\s]*$/.test(beforeRaw);
    const isAtEnd = span.end >= sourceText.length || /^[.!?…»"')\]}\s]*$/.test(afterRaw);

    const isConciseReplacement = (candidate) => {
      const clean = (candidate || "").trim();
      if (!clean || clean.length > 45) return false;
      return clean.split(/\s+/).length <= 4;
    };

    const searchFrom = Math.max(0, Math.floor(span.start * 0.6) - 40);
    if (beforeAnchor.trim().length >= 2) {
      const bIdx = refText.indexOf(beforeAnchor, searchFrom);
      const foundBefore = bIdx !== -1 ? bIdx : refText.indexOf(beforeAnchor);
      if (foundBefore !== -1) {
        const repStart = foundBefore + beforeAnchor.length;
        if (afterAnchor.trim().length >= 2) {
          const aIdx = refText.indexOf(afterAnchor, repStart);
          if (aIdx !== -1 && aIdx - repStart <= 60) {
            const rep = refText.slice(repStart, aIdx).trim();
            if (isConciseReplacement(rep)) return rep;
          }
        } else if (isAtEnd) {
          const tail = refText.slice(repStart, repStart + 60).split(/[.!?\n]/)[0];
          if (isConciseReplacement(tail)) return tail.trim();
        }
      }
    } else if (isAtStart && afterAnchor.trim().length >= 2) {
      const aIdx = refText.indexOf(afterAnchor, searchFrom);
      const foundAfter = aIdx !== -1 ? aIdx : refText.indexOf(afterAnchor);
      if (foundAfter !== -1 && foundAfter <= 60) {
        const rep = refText.slice(0, foundAfter).trim();
        if (isConciseReplacement(rep)) return rep;
      }
    }

    return "";
  }

  function extractChangedRefSegments(refText, spans) {
    if (!refText) return [];
    const isLong = refText.includes("\n") || refText.length > 220;
    if (!isLong || !Array.isArray(spans) || spans.length === 0) {
      return [{ text: refText, offset: 0, spans }];
    }
    const segments = [];
    const paraRegex = /[^\n]+/g;
    let m;
    while ((m = paraRegex.exec(refText)) !== null) {
      const pStart = m.index;
      const pText = m[0];
      const pEnd = pStart + pText.length;
      const pSpans = spans
        .filter((s) => s.start < pEnd && s.end > pStart)
        .map((s) => ({ start: Math.max(0, s.start - pStart), end: Math.min(pText.length, s.end - pStart) }));
      if (pSpans.length === 0) continue;

      if (pText.length > 220) {
        const sentRegex = /[^.!?…]+(?:[.!?…]+|$)/g;
        let sm;
        while ((sm = sentRegex.exec(pText)) !== null) {
          const sStart = sm.index;
          const sText = sm[0].trim();
          if (!sText) continue;
          const leadingWs = sm[0].length - sm[0].trimStart().length;
          const absStart = sStart + leadingWs;
          const absEnd = absStart + sText.length;
          const sSpans = pSpans
            .filter((sp) => sp.start < absEnd && sp.end > absStart)
            .map((sp) => ({ start: Math.max(0, sp.start - absStart), end: Math.min(sText.length, sp.end - absStart) }));
          if (sSpans.length > 0) {
            segments.push({ text: sText, offset: pStart + absStart, spans: sSpans });
          }
        }
      } else {
        segments.push({ text: pText, offset: pStart, spans: pSpans });
      }
    }
    return segments.length > 0 ? segments : [{ text: refText, offset: 0, spans }];
  }

  function formatFoundCountText(foundCount, totalKnown) {
    const showTotal = Boolean(totalKnown && totalKnown > 0);
    return showTotal
      ? wt("mistakesui.compact_found_of", "Найдено ошибок: {found} из {total}")
          .replace("{found}", String(foundCount))
          .replace("{total}", String(totalKnown))
      : wt("mistakesui.compact_found", "Найдено ошибок: {found}")
          .replace("{found}", String(foundCount));
  }

  function formatCompactStatusText(foundCount, rejectedCount, totalKnown, completed, serverResult) {
    const base = formatFoundCountText(foundCount, totalKnown);
    if (rejectedCount > 0) {
      const extra = wt("mistakesui.false_positives_count", "Неверных выборов: {count}").replace("{count}", String(rejectedCount));
      return `${base} • ${extra}`;
    }
    return base;
  }

  function renderStatusSidebar(foundCount, totalKnown, completed) {
    const wrap = document.createElement("div");
    const shouldHide = completed || totalKnown <= 1;
    wrap.className = `${shouldHide ? "hidden " : "inline-flex "}items-center gap-2 px-3 py-1 rounded-full border border-border-subtle bg-bg-secondary dark:bg-surface-2 text-xs font-semibold text-text-secondary shrink-0`;

    const statusText = document.createElement("span");
    statusText.textContent = formatFoundCountText(foundCount, totalKnown);
    const sepSpan = document.createElement("span");
    sepSpan.className = "hidden text-text-muted";
    sepSpan.textContent = "•";
    const wrongSpan = document.createElement("span");
    wrongSpan.className = "hidden text-error-text font-semibold";

    wrap.appendChild(statusText);
    wrap.appendChild(sepSpan);
    wrap.appendChild(wrongSpan);

    state.sidebarRefs = { wrap, statusText, sepSpan, wrongSpan };
    return wrap;
  }

  function updateSidebarInPlace(foundCount, rejectedCount, totalKnown, completed, serverResult) {
    const refs = state.sidebarRefs;
    if (!refs) return;
    const { wrap, statusText, sepSpan, wrongSpan } = refs;
    statusText.textContent = formatFoundCountText(foundCount, totalKnown);
    sepSpan.classList.add("hidden");
    wrongSpan.classList.add("hidden");
    wrongSpan.textContent = "";

    const isReviewed = Boolean(completed || state.locked || serverResult);
    if (isReviewed || totalKnown <= 1) {
      wrap.className = "hidden";
      return;
    }

    wrap.className = "inline-flex items-center gap-2 px-3 py-1 rounded-full border border-border-subtle bg-bg-secondary dark:bg-surface-2 text-xs font-semibold text-text-secondary shrink-0";
  }

  function notifyState() {
    const found = [...state.selections].filter((idx) => state.correctSet.has(idx));
    const content = getContent(state.taskDto);
    const requirement = resolveErrorRequirement(content, state.totalErrors);
    const completedErrors = state.mode === "text_errors" && found.length >= requirement.required;
    const completedSingleChoice = state.mode === "text_choice" && !state.isMultiChoice && state.selectedOptionId !== null;
    const completedMultiChoice = Boolean(
      state.mode === "text_choice" &&
      state.isMultiChoice &&
      state.selectedOptionIds &&
      state.selectedOptionIds.size >= Math.max(1, state.requiredChoiceCount || 1)
    );
    const detail = {
      foundCount: found.length,
      totalKnown: state.totalErrors || null,
      completed: completedErrors || completedSingleChoice || completedMultiChoice,
      selections: [...state.selections],
      mode: content?.mode || "text_errors",
      requiredCorrect: requirement.required,
      requireAllErrors: requirement.requireAll,
      selectedOptionId: state.selectedOptionId,
      selectedOptionIndex: state.selectedOptionIndex,
      selectedOptionIds: state.selectedOptionIds ? [...state.selectedOptionIds] : [],
    };
    state.callbacks.forEach((cb) => {
      try {
        cb(detail);
      } catch (e) {
        // ignore
      }
    });
    if (state.container) {
      const evt = new CustomEvent("mistakes:state", { detail });
      state.container.dispatchEvent(evt);
    }
  }

  function render(container, taskDto, options = {}) {
    ensureStyles();
    state.taskDto = taskDto;
    state.container = container;
    state.callbacks = Array.isArray(options.onStateChange) ? options.onStateChange : options.onStateChange ? [options.onStateChange] : [];
    state.selections = new Set();
    state.correctSet = new Set();
    state.totalErrors = 0;
    state.showReference = false;
    state.selectedOptionId = null;
    state.selectedOptionIndex = null;
    state.selectedOptionIds = new Set();
    state.isMultiChoice = false;
    state.requiredChoiceCount = 1;
    state.originalMode = null;
    state.locked = false;
    state.lastResult = null;
    state.sidebarRefs = null;
    state.choiceUiRefs = null;
    state.errorsUiRefs = null;

    const content = getContent(taskDto);
    const rawMode = content.mode;
    const mode = normalizeMode(content);
    state.originalMode = rawMode;
    state.mode = mode;
    content.mode = mode; // normalize for downstream consumers
    if (mode === "text_choice") {
      renderChoiceMode(container, content);
      return;
    }
    renderTextErrorsMode(container, content);
  }

  // Длинный эталон не дублирует текст автоматически: правка уже видна inline, полный эталон — по кнопке.
  // Исключение: ошибку не нашли, а эталон умеренной длины — показываем сразу.
  function shouldCollapseReference(referenceText, foundCount, totalErrors, allInlineFixed = true) {
    const isLongRef = referenceText.includes("\n") || referenceText.length > 220;
    const allFound = foundCount > 0 && foundCount >= (totalErrors || 1);
    return isLongRef && ((allFound && allInlineFixed) || referenceText.length > 1000);
  }

  function syncTextErrorsReviewLegend(legendEl, foundCount, rejectedCount, totalErrors, visible, wordsWrap = null) {
    if (!legendEl) return;
    legendEl.innerHTML = "";
    if (!visible) {
      legendEl.classList.add("hidden");
      return;
    }
    const inlineFixCount = wordsWrap ? wordsWrap.querySelectorAll('[data-mistakesui="inline-fix"]').length : foundCount;
    const items = [];
    if (foundCount > 0) {
      items.push({
        kind: inlineFixCount > 0 ? "fixed_pair" : "found_only",
        label:
          inlineFixCount > 0
            ? wt("mistakesui.legend_fixed", "Найдено и исправлено")
            : wt("mistakesui.legend_found_see_ref", "Ошибка найдена (см. верную формулировку ниже)"),
      });
    }
    if (rejectedCount > 0) {
      items.push({
        kind: "false_positive",
        label: wt("mistakesui.legend_false_positive", "Вы отметили верное слово (ошибки нет)"),
      });
    }
    if (foundCount < totalErrors) {
      items.push({
        kind: "missed",
        label: wt("mistakesui.legend_missed", "Пропущенная ошибка"),
      });
    }
    if (items.length === 0) {
      legendEl.classList.add("hidden");
      return;
    }
    items.forEach(({ kind, label }) => {
      const itemEl = document.createElement("span");
      itemEl.className = "inline-flex items-center gap-1.5";
      if (kind === "fixed_pair") {
        const sampleWrap = document.createElement("span");
        sampleWrap.className = "inline-flex items-center gap-1 select-none";
        sampleWrap.setAttribute("aria-hidden", "true");
        const badTok = document.createElement("span");
        badTok.className = "rounded px-1.5 py-0.5 bg-bg-secondary text-text-secondary line-through font-semibold";
        badTok.textContent = wt("mistakesui.legend_sample_wrong", "неверно");
        const goodTok = document.createElement("span");
        goodTok.className = "rounded px-1.5 py-0.5 bg-success-lighter text-success-text font-semibold";
        goodTok.textContent = wt("mistakesui.legend_sample_right", "верно");
        sampleWrap.appendChild(badTok);
        sampleWrap.appendChild(goodTok);
        itemEl.appendChild(sampleWrap);
      } else if (kind === "found_only") {
        const goodTok = document.createElement("span");
        goodTok.className = "rounded px-1.5 py-0.5 bg-success-lighter text-success-text font-semibold select-none";
        goodTok.setAttribute("aria-hidden", "true");
        goodTok.textContent = wt("mistakesui.legend_sample_wrong", "неверно");
        itemEl.appendChild(goodTok);
      } else if (kind === "false_positive") {
        const fpTok = document.createElement("span");
        fpTok.className = "word-incorrect font-semibold select-none";
        fpTok.setAttribute("aria-hidden", "true");
        fpTok.textContent = wt("mistakesui.legend_sample_word", "слово");
        itemEl.appendChild(fpTok);
      } else {
        const sw = document.createElement("span");
        sw.className = "inline-block w-2.5 h-2.5 rounded-full bg-text-muted/35 shrink-0";
        sw.setAttribute("aria-hidden", "true");
        itemEl.appendChild(sw);
      }
      const txt = document.createElement("span");
      txt.textContent = label;
      itemEl.appendChild(txt);
      legendEl.appendChild(itemEl);
    });
    legendEl.classList.remove("hidden");
  }

  function syncTextErrorsReferenceUi(refs, foundCount, rejectedCount, isReviewed, isThresholdOnly, result) {
    if (!refs) return;
    const { referenceText, referenceCard, referenceControls, refButton, refHint, renderReferenceText, wordsWrap } = refs;
    const hasReference = Boolean(referenceText);
    if (!hasReference) {
      if (referenceControls) referenceControls.classList.add("hidden");
      if (refButton) refButton.classList.add("hidden");
      if (refHint) refHint.classList.add("hidden");
      return;
    }
    if (isReviewed && referenceCard) {
      const inlineFixCount = wordsWrap ? wordsWrap.querySelectorAll('[data-mistakesui="inline-fix"]').length : 0;
      const hasAllInlineFixes = foundCount > 0 && foundCount >= (state.totalErrors || 1) && inlineFixCount >= foundCount;
      const allInlineFixed =
        !referenceText.includes("\n") &&
        referenceText.length <= 220 &&
        hasAllInlineFixes;
      const collapseRef = shouldCollapseReference(referenceText, foundCount, state.totalErrors, hasAllInlineFixes);
      if (!allInlineFixed && !collapseRef && !state.showReference) {
        state.showReference = true;
        if (typeof renderReferenceText === "function") renderReferenceText();
        referenceCard.classList.add("visible");
        referenceCard.classList.add("mistakes-fade-slow");
      }
      const isEvalSuccess = result
        ? result.success === true
        : (foundCount >= (state.totalErrors || 1) && rejectedCount === 0);
      const shouldShowBtn = Boolean(!state.showReference && (!isEvalSuccess || rejectedCount > 0 || collapseRef));
      if (referenceControls) referenceControls.classList.toggle("hidden", !shouldShowBtn);
      if (refButton) refButton.classList.toggle("hidden", !shouldShowBtn);
      if (refHint) refHint.classList.add("hidden");
      return;
    }
    if (!isReviewed && isThresholdOnly && !state.showReference) {
      if (referenceControls) referenceControls.classList.remove("hidden");
      if (refButton) refButton.classList.remove("hidden");
      if (refHint) refHint.classList.remove("hidden");
      return;
    }
    if (referenceControls) referenceControls.classList.add("hidden");
    if (refButton) refButton.classList.add("hidden");
    if (refHint) refHint.classList.add("hidden");
  }

  function renderTextErrorsMode(container, content) {
    const text = content.text || content.prompt || "";
    const referenceText = content.reference_text || content.referenceText || "";
    const referenceSpans = Array.isArray(content.reference_spans)
      ? content.reference_spans
      : Array.isArray(content.referenceSpans)
        ? content.referenceSpans
        : [];
    const errorSpans = normalizeErrorSpans(content);
    const words = splitWords(text);
    words.forEach((w, idx) => {
      if (isErrorWord(w, errorSpans)) state.correctSet.add(idx);
    });
    state.totalErrors = state.correctSet.size;
    const requirement = resolveErrorRequirement(content, state.totalErrors);
    try {
      console.info("[MistakesUI] init", {
        referenceTextLength: referenceText.length,
        referenceSpans: referenceSpans.length,
        requiredCorrect: requirement.required,
        requireAll: requirement.requireAll,
        totalErrors: state.totalErrors,
      });
    } catch (e) {
      // ignore
    }

    container.innerHTML = "";

    const isShortText = !text.includes("\n") && text.length < 240;
    const grid = document.createElement("div");
    grid.className = "py-1";
    // Короткий текст: собранный фокусный блок в оптической верхней трети. Длинный: сразу под шапкой.
    if (isShortText) {
      grid.style.paddingTop = "clamp(0.5rem, 2.5vh, 1.5rem)";
    }

    const mainCol = document.createElement("div");
    mainCol.className = isShortText
      ? "flex flex-col rounded-2xl shadow-sm bg-surface-1 p-6 sm:p-8 border border-border-subtle dark:border-border-strong gap-5 mistakes-fade max-w-4xl mx-auto w-full"
      : "flex flex-col rounded-2xl shadow-sm bg-surface-1 p-5 sm:p-6 border border-border-subtle dark:border-border-strong gap-4 mistakes-fade";

    const rawPrompt = typeof content.prompt === "string" ? content.prompt.trim() : "";
    const isStaleClickPrompt = /^(?:обведите контур|отметьте на изображении|кликните на область|outline the contour|click on the area|mark the indicated areas|обведіть контур|позначте на зображенні)/i.test(rawPrompt);
    const defaultTitle =
      requirement.required === 1
        ? wt("mistakesui.title_single", "Найдите ошибку в тексте")
        : wt("mistakesui.mark_errors_title", "Отметьте ошибки в тексте");
    const instructionText =
      rawPrompt && rawPrompt !== text && !isStaleClickPrompt
        ? rawPrompt
        : defaultTitle;

    const topBar = document.createElement("div");
    topBar.className = "flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border-subtle";

    const titleCol = document.createElement("div");
    titleCol.className = "min-w-0 flex-1";
    const title = document.createElement("h2");
    title.className = "text-sm font-semibold text-text-secondary dark:text-text-on-dark leading-snug";
    title.textContent = instructionText;
    titleCol.appendChild(title);

    const usageHint = document.createElement("p");
    usageHint.className = "hidden";
    titleCol.appendChild(usageHint);

    const sidebar = renderStatusSidebar(0, state.totalErrors, false);
    sidebar.id = "mistakes-sidebar";

    const topRight = document.createElement("div");
    topRight.className = "flex flex-wrap items-center justify-end gap-2 shrink-0";
    topRight.appendChild(sidebar);

    topBar.appendChild(titleCol);
    topBar.appendChild(topRight);
    mainCol.appendChild(topBar);

    const reviewLegend = document.createElement("div");
    reviewLegend.className = "hidden flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-text-secondary dark:text-text-muted";
    reviewLegend.dataset.mistakesui = "review-legend";
    mainCol.appendChild(reviewLegend);

    const isLongPassage = text.includes("\n") || words.length > 40;
    const wordsWrap = document.createElement("div");
    wordsWrap.className = `${isShortText ? "text-xl leading-[1.8]" : "text-lg leading-[1.75]"} font-normal text-text-main dark:text-text-on-dark flex flex-col gap-3${isLongPassage ? " words-long-text" : ""}`;

    function applyWordSelectionVisual(el, idx) {
      if (!el || state.selections.has(idx)) return false;
      state.selections.add(idx);
      const isCorrect = state.correctSet.has(idx);
      el.classList.remove("word-neutral");
      el.classList.add(isCorrect ? "word-correct" : "word-incorrect");

      if (!isCorrect) {
        el.title = wt("mistakesui.false_positive_tooltip", "Вы отметили верное слово");
      } else {
        let hasInlineFix = false;
        if (referenceText) {
          const w = words[idx];
          const matchedSpan = w && errorSpans.find((s) => w.start < s.end && w.end > s.start && s.is_correct === false);
          const replacement = matchedSpan ? extractSpanReplacement(text, referenceText, matchedSpan, errorSpans) : "";
          if (replacement && replacement.toLowerCase() !== (w.text || "").replace(/[.,:;!?…»"')\]}]+$/g, "").toLowerCase()) {
            const fixEl = document.createElement("span");
            fixEl.className = "word-fix";
            fixEl.dataset.mistakesui = "inline-fix";
            fixEl.textContent = replacement;
            const anchorEl = el.parentElement && el.parentElement.classList.contains("inline-flex") ? el.parentElement : el;
            const pairWrap = document.createElement("span");
            pairWrap.className = "inline-flex items-baseline whitespace-nowrap";
            anchorEl.replaceWith(pairWrap);
            pairWrap.appendChild(anchorEl);
            pairWrap.appendChild(fixEl);
            el.dataset.hasInlineFix = "true";
            hasInlineFix = true;
          }
        }
        if (!hasInlineFix) {
          el.classList.add("word-correct-only");
        }
      }
      return true;
    }

    function handleWordClick(el, idx) {
      if (state.locked || state.selections.has(idx)) return;
      applyWordSelectionVisual(el, idx);
      const isCorrect = state.correctSet.has(idx);
      try {
        const rect = el.getBoundingClientRect();
        console.info("[MistakesUI] word click", {
          idx,
          isCorrect,
          classes: el.className,
          rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
        });
      } catch (e) {
        // ignore
      }

      logUiSnapshot("before-updateStatus", { clickedIdx: idx, isCorrect });
      notifyState();
      updateStatus();
    }

    const wordElementsByIdx = new Map();
    let currentPara = document.createElement("p");
    currentPara.className = "flex flex-wrap items-baseline gap-x-[0.18em] gap-y-1.5 m-0";
    wordsWrap.appendChild(currentPara);
    words.forEach((w, idx) => {
      if (idx > 0 && text.slice(words[idx - 1].end, w.start).includes("\n")) {
        currentPara = document.createElement("p");
        currentPara.className = "flex flex-wrap items-baseline gap-x-[0.18em] gap-y-1.5 m-0";
        wordsWrap.appendChild(currentPara);
      }
      const wordEl = renderWordSpan(w, idx, errorSpans, handleWordClick);
      wordElementsByIdx.set(idx, wordEl);
      currentPara.appendChild(wordEl);
    });

    mainCol.appendChild(wordsWrap);

    const badges = document.createElement("div");
    badges.className = "hidden";
    badges.id = "mistakes-status-badges";
    mainCol.appendChild(badges);

    const referenceCard = document.createElement("div");
    referenceCard.id = "mistakes-reference";
    referenceCard.className =
      "mistakes-ref rounded-r-xl rounded-l-none bg-bg-secondary dark:bg-surface-2 p-4 border-l-[3px] border-success";
    const refTitle = document.createElement("div");
    refTitle.className = "text-xs font-semibold text-success-text dark:text-success-light mb-1.5";
    refTitle.textContent = wt("mistakesui.reference_text_title", "Верная формулировка");
    const refBody = document.createElement("div");
    refBody.className = "text-base leading-[1.65] font-normal text-text-main dark:text-text-on-dark flex flex-col gap-2";
    referenceCard.appendChild(refTitle);
    referenceCard.appendChild(refBody);

    function renderReferenceText() {
      refBody.innerHTML = "";
      const explicitSpans = Array.isArray(referenceSpans)
        ? referenceSpans
          .map((s) => ({
            start: Number(s.start),
            end: Number(s.end),
          }))
          .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start)
          .sort((a, b) => a.start - b.start)
        : [];
      const autoSpan = explicitSpans.length === 0 ? computeAutoDiffSpan(text, referenceText) : null;
      const spans = explicitSpans.length > 0 ? explicitSpans : (autoSpan ? [autoSpan] : []);
      // Показываем ровно то, что автор ввёл в поле «Эталонный текст» редактора — целиком, без собственной нарезки.
      const segments = referenceText ? [{ text: referenceText, offset: 0, spans }] : [];
      refTitle.textContent = wt("mistakesui.reference_text_title", "Верная формулировка");

      segments.forEach((seg) => {
        const segEl = document.createElement("p");
        segEl.className = "m-0";
        segEl.style.whiteSpace = "pre-line";
        let cursor = 0;
        for (const s of seg.spans) {
          if (cursor < s.start) {
            segEl.appendChild(document.createTextNode(seg.text.slice(cursor, s.start)));
          }
          const mark = document.createElement("span");
          mark.className =
            "px-1 py-0.5 rounded bg-success-lighter text-success-text font-semibold dark:bg-success-light dark:text-success-lighter";
          mark.textContent = seg.text.slice(s.start, s.end);
          segEl.appendChild(mark);
          cursor = s.end;
        }
        if (cursor < seg.text.length) {
          segEl.appendChild(document.createTextNode(seg.text.slice(cursor)));
        }
        refBody.appendChild(segEl);
      });
    }

    const referenceControls = document.createElement("div");
    referenceControls.className = "hidden flex items-center gap-2";
    const refButton = document.createElement("button");
    refButton.type = "button";
    refButton.id = "mistakes-show-reference";
    refButton.className =
      "hidden px-3 py-1 rounded-lg border border-border-subtle text-text-main font-semibold text-xs bg-surface-1 hover:bg-bg-secondary dark:border-border-strong dark:text-text-on-dark transition-colors";
    refButton.textContent = wt("mistakesui.show_reference_btn", "Показать верный текст");
    const refHint = document.createElement("p");
    refHint.className = "hidden text-xs text-text-muted dark:text-text-muted leading-relaxed";
    refHint.textContent = wt("mistakesui.min_errors_found_hint", "Вы нашли минимально необходимое число ошибок. Можно открыть референс или продолжить поиск.");
    referenceControls.appendChild(refButton);

    refButton.addEventListener("click", () => {
      state.showReference = true;
      renderReferenceText();
      referenceCard.classList.add("visible");
      referenceCard.classList.add("mistakes-fade-slow");
      refButton.classList.add("hidden");
      refHint.classList.add("hidden");
      referenceControls.classList.add("hidden");
      try {
        console.info("[MistakesUI] reference shown (button)");
      } catch (e) {
        // ignore
      }
    });

    topRight.appendChild(referenceControls);
    mainCol.appendChild(refHint);
    mainCol.appendChild(referenceCard);
    if (typeof document !== "undefined" && document.getElementById("s1-action-bar")) {
      const actionSlot = document.createElement("div");
      actionSlot.className = "s1-action-slot hidden mt-1 flex flex-col gap-3";
      actionSlot.setAttribute("data-s1-action-slot", "card-footer");
      const slotDivider = document.createElement("div");
      slotDivider.className = "h-px w-full bg-border-subtle dark:bg-border-strong";
      slotDivider.setAttribute("aria-hidden", "true");
      actionSlot.appendChild(slotDivider);
      mainCol.appendChild(actionSlot);
    }
    grid.appendChild(mainCol);

    container.appendChild(grid);

    state.errorsUiRefs = {
      mainCol,
      title,
      reviewLegend,
      wordsWrap,
      usageHint,
      badgesBox: badges,
      referenceText,
      referenceCard,
      renderReferenceText,
      referenceControls,
      refButton,
      refHint,
      wordElementsByIdx,
      applyWordSelectionVisual,
      updateStatus: null,
    };

    function logUiSnapshot(stage, extra = {}) {
      try {
        const refVisible = !referenceCard.classList.contains("hidden");
        const refRect = refVisible ? referenceCard.getBoundingClientRect() : null;
        const btnVisible = !refButton.classList.contains("hidden");
        const hintVisible = !refHint.classList.contains("hidden");
        console.info("[MistakesUI] snapshot", {
          stage,
          selections: [...state.selections],
          totalErrors: state.totalErrors,
          showReference: state.showReference,
          refVisible,
          refRect: refRect
            ? {
              x: Math.round(refRect.x),
              y: Math.round(refRect.y),
              w: Math.round(refRect.width),
              h: Math.round(refRect.height),
            }
            : null,
          btnVisible,
          hintVisible,
          extra,
        });
      } catch (e) {
        // ignore
      }
    }

    function updateStatus() {
      const found = [...state.selections].filter((idx) => state.correctSet.has(idx));
      const rejected = [...state.selections].filter((idx) => !state.correctSet.has(idx));
      const runtimeRequirement = resolveErrorRequirement(content, state.totalErrors);
      const completed = found.length >= runtimeRequirement.required;
      const isReviewed = completed || state.locked || Boolean(state.lastResult);
      if (title && isReviewed) {
        title.textContent = wt("mistakesui.review_title", "Разбор текста");
      }
      if (usageHint) {
        usageHint.classList.toggle("hidden", isReviewed);
      }
      if (wordsWrap && isReviewed) {
        wordsWrap.classList.add("word-locked");
      }
      syncTextErrorsReviewLegend(reviewLegend, found.length, rejected.length, state.totalErrors, isReviewed, wordsWrap);
      const canShowThresholdButton =
        !completed &&
        !runtimeRequirement.requireAll &&
        found.length >= runtimeRequirement.required;
      syncTextErrorsReferenceUi(state.errorsUiRefs, found.length, rejected.length, isReviewed, canShowThresholdButton, state.lastResult);
      if (completed && referenceText && state.showReference) {
        logUiSnapshot("auto-show-reference", { found: found.length, completed });
      }
      updateSidebarInPlace(found.length, rejected.length, state.totalErrors, completed, state.lastResult);
      logUiSnapshot("after-updateStatus", { found: found.length, rejected: rejected.length, completed, thresholdMet: canShowThresholdButton || completed });
    }

    if (state.errorsUiRefs) {
      state.errorsUiRefs.updateStatus = updateStatus;
    }

    notifyState();
    updateStatus();
  }

  function setChoiceButtonContent(btn, labelText, iconName) {
    btn.innerHTML = "";
    if (iconName) {
      const ico = document.createElement("span");
      ico.className = "material-symbols-outlined text-[15px]";
      ico.textContent = iconName;
      btn.appendChild(ico);
    }
    const span = document.createElement("span");
    span.textContent = labelText;
    btn.appendChild(span);
  }

  function renderChoiceMode(container, content) {
    const options = Array.isArray(content.options) ? content.options.map((opt, idx) => ({ ...opt, _idx: idx })) : [];
    const prompt = content.choice_prompt || content.prompt || getDEFAULT_CHOICE_PROMPT();
    const referenceText = content.reference_text || content.referenceText || "";
    const correctCount = options.filter((o) => o.is_correct).length;
    const isMultiChoice = correctCount > 1;
    state.isMultiChoice = isMultiChoice;
    state.requiredChoiceCount = isMultiChoice ? Math.max(1, correctCount) : 1;
    state.selectedOptionIds = new Set();
    const isInvalid =
      options.length < 2 ||
      correctCount < 1 ||
      options.some((o) => typeof o.text !== "string" || o.text.trim().length === 0);

    container.innerHTML = "";

    const wrap = document.createElement("div");
    wrap.className = "flex flex-col rounded-2xl shadow-sm bg-surface-1 p-5 sm:p-6 border border-border-subtle dark:border-border-strong gap-4 mistakes-fade";

    const header = document.createElement("div");
    header.className = "flex flex-wrap items-center justify-between gap-3";
    const title = document.createElement("h2");
    title.className = "text-text-main text-xl font-bold leading-tight tracking-[-0.015em]";
    title.textContent = prompt;
    header.appendChild(title);

    let counterPill = null;
    if (isMultiChoice) {
      counterPill = document.createElement("span");
      counterPill.className = "choice-pill";
      counterPill.textContent = wt("mistakesui.multi_choice_progress", "Выбрано: {selected} из {required}")
        .replace("{selected}", "0")
        .replace("{required}", String(state.requiredChoiceCount));
      header.appendChild(counterPill);
    }
    wrap.appendChild(header);

    const grid = document.createElement("div");
    grid.className = "choice-grid";

    if (isInvalid) {
      const warning = document.createElement("div");
      warning.className =
        "rounded-lg border border-error-light bg-error-lighter text-error-text px-4 py-3 text-sm";
      warning.textContent = wt("mistakesui.settings_warning", "Проверьте настройки задания: минимум 2 варианта, один отмечен как правильный, у всех есть текст.");
      wrap.appendChild(warning);

      container.appendChild(wrap);
      notifyState();
      return;
    }

    function updateSelection(option) {
      if (state.locked) return;
      if (isMultiChoice) {
        const optKey = option?.id !== undefined ? String(option.id) : String(option?._idx);
        if (state.selectedOptionIds.has(optKey)) {
          state.selectedOptionIds.delete(optKey);
        } else {
          state.selectedOptionIds.add(optKey);
        }
        grid.querySelectorAll(".choice-card").forEach((card) => {
          const cardKey = card.dataset.optionId !== undefined ? String(card.dataset.optionId) : String(card.dataset.optionIndex);
          const isSelected = state.selectedOptionIds.has(cardKey);
          card.classList.toggle("selected", isSelected);
          const btn = card.querySelector(".choice-btn");
          if (btn) {
            btn.classList.toggle("selected", isSelected);
            setChoiceButtonContent(
              btn,
              isSelected ? wt("mistakesui.option_selected", "Выбрано") : wt("mistakesui.option_select", "Выбрать"),
              isSelected ? "check" : ""
            );
          }
        });
        if (counterPill) {
          counterPill.textContent = wt("mistakesui.multi_choice_progress", "Выбрано: {selected} из {required}")
            .replace("{selected}", String(state.selectedOptionIds.size))
            .replace("{required}", String(state.requiredChoiceCount));
        }
        notifyState();
        return;
      }

      state.selectedOptionId = option?.id ?? null;
      state.selectedOptionIndex = option?._idx ?? null;
      grid.querySelectorAll(".choice-card").forEach((card) => {
        const cardId = card.dataset.optionId;
        const cardIdx = Number(card.dataset.optionIndex);
        const isSelected =
          (option?.id !== undefined && String(option.id) === cardId) ||
          (option?.id === undefined && cardIdx === option?._idx);
        card.classList.toggle("selected", isSelected);
        const btn = card.querySelector(".choice-btn");
        if (btn) {
          btn.classList.toggle("selected", isSelected);
          setChoiceButtonContent(
            btn,
            isSelected ? wt("mistakesui.option_selected", "Выбрано") : wt("mistakesui.option_select", "Выбрать"),
            isSelected ? "check" : ""
          );
        }
      });
      notifyState();
    }

    options.forEach((opt, idx) => {
      const card = document.createElement("div");
      card.className = "choice-card";
      card.dataset.optionIndex = String(idx);
      if (opt.id !== undefined) {
        card.dataset.optionId = String(opt.id);
      }
      card.addEventListener("click", (evt) => {
        if (state.locked) return;
        if (evt.target.closest("button")) return;
        updateSelection(opt);
      });

      const cardHead = document.createElement("div");
      cardHead.className = "choice-card-head";

      const headLeft = document.createElement("div");
      headLeft.className = "choice-head-left";

      const pill = document.createElement("div");
      pill.className = "choice-pill";
      const pillText = document.createElement("span");
      const alphaLabels = wt("mistakesui.alpha_labels", "АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЭЮЯ");
      const label = alphaLabels[idx] || String(idx + 1);
      const baseLabel = wt("mistakesui.option_label", "Вариант {label}").replace("{label}", label);
      pillText.textContent = baseLabel;
      card.dataset.optionLabel = baseLabel;
      pill.dataset.optionLabel = baseLabel;
      pill.appendChild(pillText);
      headLeft.appendChild(pill);

      const yourMark = document.createElement("span");
      yourMark.className = "choice-your-mark hidden";
      yourMark.dataset.mistakesui = "your-choice";
      yourMark.textContent = wt("mistakesui.your_choice_badge", "Ваш выбор");
      headLeft.appendChild(yourMark);

      cardHead.appendChild(headLeft);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "choice-btn";
      setChoiceButtonContent(btn, wt("mistakesui.option_select", "Выбрать"), "");
      btn.addEventListener("click", (evt) => {
        evt.stopPropagation();
        updateSelection(opt);
      });
      cardHead.appendChild(btn);

      card.appendChild(cardHead);

      const body = document.createElement("div");
      body.className = "text-sm leading-relaxed text-text-main whitespace-pre-wrap";
      body.textContent = (opt.text || "").toString();
      card.appendChild(body);

      grid.appendChild(card);
    });

    wrap.appendChild(grid);

    let refBox = null;
    if (referenceText) {
      refBox = document.createElement("div");
      refBox.id = "mistakes-choice-reference";
      refBox.className = "mistakes-ref rounded-xl bg-bg-secondary dark:bg-surface-2 p-4 flex flex-col gap-2";
      const refHeader = document.createElement("div");
      refHeader.className = "flex items-center gap-2 text-xs font-semibold text-text-secondary";
      const refTitle = document.createElement("span");
      refTitle.textContent = wt("mistakesui.reference_text_title", "Верная формулировка");
      refHeader.appendChild(refTitle);
      const refBody = document.createElement("div");
      refBody.className = "text-sm leading-relaxed text-text-main dark:text-text-on-dark whitespace-pre-wrap";
      refBody.textContent = referenceText;
      refBox.appendChild(refHeader);
      refBox.appendChild(refBody);
      wrap.appendChild(refBox);
    }

    if (typeof document !== "undefined" && document.getElementById("s1-action-bar")) {
      const actionSlot = document.createElement("div");
      actionSlot.className = "s1-action-slot hidden mt-1 flex flex-col gap-3";
      actionSlot.setAttribute("data-s1-action-slot", "card-footer");
      const slotDivider = document.createElement("div");
      slotDivider.className = "h-px w-full bg-border-subtle dark:bg-border-strong";
      slotDivider.setAttribute("aria-hidden", "true");
      actionSlot.appendChild(slotDivider);
      wrap.appendChild(actionSlot);
    }

    container.appendChild(wrap);
    state.choiceUiRefs = { wrap, grid, refBox, title, counterPill, options, isMultiChoice };

    // initial
    notifyState();
  }

  MistakesUI.applyCheckFeedback = function applyCheckFeedback(result) {
    state.locked = true;
    state.lastResult = result || null;
    const explanationText = extractExplanation(state.taskDto, result);

    if (state.mode === "text_choice" && state.choiceUiRefs) {
      const { wrap, grid, refBox, title, options } = state.choiceUiRefs;
      if (title) {
        title.textContent = wt("mistakesui.choice_review_title", "Разбор вариантов");
      }
      const details = (result && result.details) || {};
      const serverCorrectIds = Array.isArray(details.correct_option_ids)
        ? new Set(details.correct_option_ids.map(String))
        : null;

      grid.querySelectorAll(".choice-card").forEach((card) => {
        card.classList.add("locked", "actra-color-smooth");
        const cardId = card.dataset.optionId;
        const cardIdx = Number(card.dataset.optionIndex);
        const opt = options[cardIdx];
        const cardKey = cardId !== undefined ? String(cardId) : String(cardIdx);
        const isSelected = state.isMultiChoice
          ? state.selectedOptionIds.has(cardKey)
          : ((state.selectedOptionId !== null && String(state.selectedOptionId) === String(cardId)) ||
            (state.selectedOptionId === null && state.selectedOptionIndex === cardIdx));
        const isCorrect = serverCorrectIds && cardId !== undefined
          ? serverCorrectIds.has(String(cardId))
          : Boolean(opt && opt.is_correct);
        const isUnselectedWrong = !isCorrect && !isSelected;

        card.classList.toggle("selected", isSelected);
        card.classList.toggle("success", isCorrect);
        card.classList.toggle("fail", !isCorrect);
        card.classList.toggle("is-unselected", isUnselectedWrong);

        const pill = card.querySelector(".choice-pill");
        if (pill) {
          pill.classList.toggle("success", isCorrect);
          pill.classList.toggle("fail", !isCorrect);
        }

        const yourMark = card.querySelector('[data-mistakesui="your-choice"]');
        if (yourMark) {
          yourMark.classList.toggle("hidden", !isSelected);
          if (isSelected) yourMark.classList.add("actra-pop");
        }

        const btn = card.querySelector(".choice-btn");
        if (btn) {
          btn.disabled = true;
          btn.classList.add("actra-color-smooth");
          btn.classList.remove("selected", "is-correct", "is-wrong", "is-unselected");
          if (isCorrect) {
            btn.classList.add("is-correct");
            setChoiceButtonContent(btn, wt("mistakesui.toast_correct", "Верно"), "check_circle");
          } else {
            btn.classList.add("is-wrong");
            btn.classList.toggle("is-unselected", isUnselectedWrong);
            setChoiceButtonContent(btn, wt("mistakesui.toast_incorrect", "Неверно"), "cancel");
          }
        }
      });

      if (refBox) {
        refBox.classList.add("visible");
      }

      if (explanationText && wrap && !wrap.querySelector('[data-mistakesui="explanation"]')) {
        wrap.appendChild(renderExplanationBox(explanationText));
      }
      return;
    }

    if (state.mode === "text_errors" && state.errorsUiRefs) {
      const { mainCol, title, reviewLegend, wordsWrap, usageHint } = state.errorsUiRefs;
      if (title) {
        title.textContent = wt("mistakesui.review_title", "Разбор текста");
      }
      if (usageHint) usageHint.classList.add("hidden");
      if (wordsWrap) {
        wordsWrap.classList.add("word-locked");
        wordsWrap.querySelectorAll(".word-btn").forEach((wordEl) => {
          wordEl.style.pointerEvents = "none";
        });
      }
      const found = [...state.selections].filter((idx) => state.correctSet.has(idx));
      const rejected = [...state.selections].filter((idx) => !state.correctSet.has(idx));
      syncTextErrorsReviewLegend(reviewLegend, found.length, rejected.length, state.totalErrors, true, wordsWrap);
      syncTextErrorsReferenceUi(state.errorsUiRefs, found.length, rejected.length, true, false, state.lastResult);
      updateSidebarInPlace(found.length, rejected.length, state.totalErrors, true, state.lastResult);
      if (explanationText && mainCol && !mainCol.querySelector('[data-mistakesui="explanation"]')) {
        mainCol.appendChild(renderExplanationBox(explanationText));
      }
    }
  };

  function getUserAnswerPayload() {
    const content = state.taskDto?.task_data?.content || {};
    const normalizedMode = content.mode || "text_errors";
    // Для сервера схема ожидает text_choice/text_errors, поэтому отправляем нормализованный режим
    const effectiveMode = normalizedMode;
    if (normalizedMode === "text_choice") {
      const isMulti = Boolean(state.isMultiChoice);
      const selectedIds = isMulti
        ? Array.from(state.selectedOptionIds || [])
        : (state.selectedOptionId !== null && state.selectedOptionId !== undefined ? [String(state.selectedOptionId)] : []);
      const primaryId = selectedIds[0] ?? null;
      return {
        mode: effectiveMode,
        selected_option_id: primaryId,
        selected_option: primaryId,
        selected_option_ids: selectedIds,
        selected_option_index: state.selectedOptionIndex,
      };
    }
    return {
      mode: "text_errors",
      selected_indices: [...state.selections],
      total_errors: state.totalErrors,
    };
  }

  function restoreInput(draft) {
    if (!draft || typeof draft !== "object") return;
    if (state.mode === "text_errors" && state.errorsUiRefs) {
      const indices = Array.isArray(draft.selected_indices) ? draft.selected_indices : [];
      if (!indices.length) return;
      const { wordElementsByIdx, applyWordSelectionVisual, updateStatus } = state.errorsUiRefs;
      let changed = false;
      indices.forEach((rawIdx) => {
        const idx = Number(rawIdx);
        if (!Number.isInteger(idx) || idx < 0) return;
        const wordEl = wordElementsByIdx && wordElementsByIdx.get(idx);
        if (wordEl && typeof applyWordSelectionVisual === "function") {
          if (applyWordSelectionVisual(wordEl, idx)) {
            changed = true;
          }
        }
      });
      if (changed && typeof updateStatus === "function") {
        updateStatus();
      }
      return;
    }

    if (state.mode === "text_choice" && state.choiceUiRefs) {
      const { grid, counterPill, options, isMultiChoice } = state.choiceUiRefs;
      if (!grid || !Array.isArray(options)) return;
      if (isMultiChoice) {
        const rawIds = Array.isArray(draft.selected_option_ids)
          ? draft.selected_option_ids.map(String)
          : (draft.selected_option_id != null ? [String(draft.selected_option_id)] : []);
        state.selectedOptionIds = new Set(rawIds);
        grid.querySelectorAll(".choice-card").forEach((card) => {
          const cardKey = card.dataset.optionId !== undefined ? String(card.dataset.optionId) : String(card.dataset.optionIndex);
          const isSelected = state.selectedOptionIds.has(cardKey);
          card.classList.toggle("selected", isSelected);
          const btn = card.querySelector(".choice-btn");
          if (btn) {
            btn.classList.toggle("selected", isSelected);
            setChoiceButtonContent(
              btn,
              isSelected ? wt("mistakesui.option_selected", "Выбрано") : wt("mistakesui.option_select", "Выбрать"),
              isSelected ? "check" : ""
            );
          }
        });
        if (counterPill) {
          counterPill.textContent = wt("mistakesui.multi_choice_progress", "Выбрано: {selected} из {required}")
            .replace("{selected}", String(state.selectedOptionIds.size))
            .replace("{required}", String(state.requiredChoiceCount));
        }
      } else {
        const optId = draft.selected_option_id ?? draft.selected_option ?? null;
        const optIdx = Number.isInteger(draft.selected_option_index) ? draft.selected_option_index : null;
        if (optId == null && optIdx == null) return;
        state.selectedOptionId = optId;
        state.selectedOptionIndex = optIdx;
        grid.querySelectorAll(".choice-card").forEach((card) => {
          const cardId = card.dataset.optionId;
          const cardIdx = Number(card.dataset.optionIndex);
          const isSelected =
            (optId !== null && cardId !== undefined && String(optId) === String(cardId)) ||
            (optIdx !== null && cardIdx === optIdx);
          card.classList.toggle("selected", isSelected);
          const btn = card.querySelector(".choice-btn");
          if (btn) {
            btn.classList.toggle("selected", isSelected);
            setChoiceButtonContent(
              btn,
              isSelected ? wt("mistakesui.option_selected", "Выбрано") : wt("mistakesui.option_select", "Выбрать"),
              isSelected ? "check" : ""
            );
          }
        });
      }
    }
  }

  MistakesUI.render = render;
  MistakesUI.getUserAnswerPayload = getUserAnswerPayload;
  MistakesUI.restoreInput = restoreInput;

  // Phase 2: Cleanup method to prevent memory leaks
  MistakesUI.cleanup = function cleanup() {
    state.taskDto = null;
    state.selections = new Set();
    state.correctSet = new Set();
    state.totalErrors = 0;
    state.container = null;
    state.callbacks = [];
    state.showReference = false;
    state.selectedOptionId = null;
    state.selectedOptionIndex = null;
    state.selectedOptionIds = new Set();
    state.isMultiChoice = false;
    state.requiredChoiceCount = 1;
    state.originalMode = null;
    state.mode = null;
    state.locked = false;
    state.lastResult = null;
    state.sidebarRefs = null;
    state.choiceUiRefs = null;
    state.errorsUiRefs = null;
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = MistakesUI;
  }
  global.MistakesUI = MistakesUI;
})(typeof window !== "undefined" ? window : globalThis);
