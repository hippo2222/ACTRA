(function (root, factory) {
    if (typeof define === 'function' && define.amd) {
        define(['SessionState', 'SessionAPI', 'UIHelpers', 'TaskRenderer', 'SessionControls', 'SessionRoutes', 'SessionValidation'], factory);
    } else if (typeof module === 'object' && module.exports) {
        module.exports = factory(
            require('./session-state'),
            require('./api-client'),
            require('./ui-helpers'),
            require('./task-renderer'),
            require('./session-controls'),
            require('./routes'),
            require('./session_validation')
        );
    } else {
        root.Main = factory(
            root.SessionState,
            root.SessionAPI,
            root.UIHelpers,
            root.TaskRenderer,
            root.SessionControls,
            root.SessionRoutes,
            root.SessionValidation
        );
    }
}(typeof self !== 'undefined' ? self : this, function (SessionState, api, UIHelpers, TaskRenderer, SessionControls, SessionRoutes, SessionValidation) {

    function wt(key, fallback) {
        if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
            const result = window.i18n.t(key);
            return result !== key ? result : fallback;
        }
        return fallback;
    }

    const state = SessionState && SessionState.state ? SessionState.state : SessionState;
    const {
        showStatus,
        showRetryOption,
        showResumeModal,
        hideResumeModal,
        setPaused,
        setLoading,
        setCanGoNext,
        openPauseModal,
        closePauseModal
    } = UIHelpers;

    const {
        renderTask,
        restoreCheckedTaskState,
        restoreDraftToUI,
        restoreViewStateToUI,
        pickEffectiveTaskType
    } = TaskRenderer;

    const {
        handleCheckAnswerClick,
        handleSubmitAnswer,
        handleUserJudgementChoice,
        handleNextTask,
        handleBackToListClick,
        handleCancelSession,
        handlePauseConfirm,
        handleResumeConfirm,
        handleDiscardSession,
        syncPreviewExitUI,
        getExitTargetUrl,
        initTestSubmitGuard,
        initKeyboardControls,
        initUiStateAutosave,
        refreshCheckButtonState,
        initBeforeUnloadGuard,
        resetUiStateAutosaveTracking,
        consumePendingUnloadPauseMarker,
        navigateWithoutPrompt
    } = SessionControls;

    function syncCheckButtonState() {
        if (typeof refreshCheckButtonState === 'function') {
            refreshCheckButtonState();
        }
    }

    function getSessionIdFromLocation() {
        const url = new URL(window.location.href);

        let rawId = url.searchParams.get('sessionId');

        if (!rawId) {
            const segments = url.pathname.split('/').filter(Boolean);
            rawId = segments[segments.length - 1];
        }

        if (typeof SessionValidation !== 'undefined') {
            const validation = SessionValidation.validateSessionId(rawId);
            if (!validation.valid) {
                console.error('Invalid session ID:', validation.error);
                showStatus(wt('s1.err_validation', 'Ошибка: {err}').replace('{err}', validation.error), 'error');

                setTimeout(() => {
                    window.navigateWithTransition(SessionRoutes.MAIN);
                }, 2000);

                return null;
            }
        }

        return rawId;
    }

    function getTheoryBridgeStorageKey(sessionId) {
        return `theory_training_bridge_v1:${String(sessionId || '').trim()}`;
    }

    function loadTheoryBridgeContext(sessionId) {
        const normalizedSessionId = String(sessionId || '').trim();
        if (!normalizedSessionId || typeof window.sessionStorage === 'undefined') return null;

        try {
            const raw = window.sessionStorage.getItem(getTheoryBridgeStorageKey(normalizedSessionId));
            if (!raw) return null;

            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return null;

            const theoryId = String(parsed.theoryId || '').trim();
            if (!theoryId) return null;

            return {
                ...parsed,
                theoryId,
                theoryTitle: String(parsed.theoryTitle || '').trim() || theoryId,
            };
        } catch (error) {
            console.warn('Failed to load theory bridge context in S1', error);
            return null;
        }
    }

    function escapeHtml(value) {
        return String(value ?? '').replace(/[&<>"']/g, (char) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;',
        }[char] || char));
    }

    function renderTheoryInline(text, attributes) {
        if (!text) return "";
        const attrs = attributes || {};
        const hasFormatting = Boolean(
            attrs.bold || attrs.italic || attrs.underline || attrs.strike || attrs.color || attrs.background || attrs.size || attrs.link
        );
        if (!hasFormatting) {
            return escapeHtml(text).replace(/\u00A0/g, "&nbsp;").replace(/\r/g, "<br>");
        }

        const match = String(text).match(/^(\s*)([\s\S]*?)(\s*)$/);
        const leading = match ? match[1] : "";
        const core = match ? match[2] : text;
        const trailing = match ? match[3] : "";

        if (!core) {
            return escapeHtml(text).replace(/\u00A0/g, "&nbsp;").replace(/\r/g, "<br>");
        }

        let html = escapeHtml(core).replace(/\u00A0/g, "&nbsp;").replace(/\r/g, "<br>");
        if (attrs.bold) html = `<strong>${html}</strong>`;
        if (attrs.italic) html = `<em>${html}</em>`;
        if (attrs.underline) html = `<u>${html}</u>`;
        if (attrs.strike) html = `<s>${html}</s>`;

        const inlineStyles = [];
        if (attrs.color) inlineStyles.push(`color:${escapeHtml(attrs.color)}`);
        if (attrs.background) inlineStyles.push(`background-color:${escapeHtml(attrs.background)}`);
        if (attrs.size) {
            const sizeVal = String(attrs.size).trim();
            if (sizeVal === "small") inlineStyles.push("font-size:0.82em");
            else if (sizeVal === "large") inlineStyles.push("font-size:1.25em");
            else if (sizeVal === "huge") inlineStyles.push("font-size:1.6em");
            else if (/^\d+(px|rem|em|%)$/i.test(sizeVal)) inlineStyles.push(`font-size:${escapeHtml(sizeVal)}`);
        }

        if (inlineStyles.length > 0) {
            html = `<span style="${inlineStyles.join(';')}">${html}</span>`;
        }

        if (attrs.link) {
            const href = escapeHtml(String(attrs.link).trim());
            html = `<a href="${href}" target="_blank" rel="noopener noreferrer">${html}</a>`;
        }

        const leadHtml = escapeHtml(leading).replace(/\u00A0/g, "&nbsp;").replace(/\r/g, "<br>");
        const trailHtml = escapeHtml(trailing).replace(/\u00A0/g, "&nbsp;").replace(/\r/g, "<br>");
        return leadHtml + html + trailHtml;
    }

    function deltaToTheoryLines(delta) {
        const ops = delta && Array.isArray(delta.ops) ? delta.ops : [];
        const lines = [];
        let segments = [];

        const pushLine = (attrs) => {
            lines.push({
                segments: segments.slice(),
                attrs: attrs || {},
            });
            segments = [];
        };

        for (const op of ops) {
            if (!op || typeof op !== "object" || !("insert" in op)) continue;
            const attrs = op.attributes || {};
            const insert = op.insert;
            if (typeof insert === "string") {
                const parts = insert.split("\n");
                for (let index = 0; index < parts.length; index += 1) {
                    const chunk = parts[index];
                    if (chunk) {
                        segments.push({ kind: "text", value: chunk, attrs });
                    }
                    if (index < parts.length - 1) {
                        pushLine(attrs);
                    }
                }
                continue;
            }

            if (insert && typeof insert === "object" && typeof insert.image === "string") {
                segments.push({
                    kind: "image",
                    value: insert.image,
                    attrs: attrs || {},
                });
            }
        }

        if (segments.length || !lines.length) {
            lines.push({ segments: segments.slice(), attrs: {} });
        }
        return lines;
    }

    function renderTheoryLineContent(segments) {
        if (!Array.isArray(segments) || !segments.length) return "<br>";
        let html = "";
        for (const segment of segments) {
            if (!segment || typeof segment !== "object") continue;
            if (segment.kind === "text") {
                html += renderTheoryInline(segment.value || "", segment.attrs || {});
                continue;
            }
            if (segment.kind === "image" && segment.value) {
                const safeRef = escapeHtml(segment.value);
                const attrs = segment.attrs || {};
                const width = attrs.width || "min(100%, 720px)";
                const align = attrs.align || "left";
                const float = ["left", "right"].includes(attrs.float) ? attrs.float : "none";
                const flip = attrs.flip || "none";
                const rotate = String(attrs.rotate || "0");
                const isFloated = float === "left" || float === "right";
                const alignClass = isFloated ? "" : (align === "center" ? "mx-auto" : align === "right" ? "ml-auto" : "");
                const flipScale = flip === "horizontal" ? " scaleX(-1)" : "";
                const transformStyle = rotate !== "0" || flip === "horizontal"
                    ? `transform:rotate(${rotate}deg)${flipScale};transform-origin:center center;`
                    : "";
                const quarterTurnStyle = (rotate === "90" || rotate === "270") ? "aspect-ratio:1 / 1;object-fit:contain;" : "";
                let wrapperStyle = "";
                let imgLayoutStyle = "";
                if (float === "left") {
                    wrapperStyle = `display:block;float:left;width:${escapeHtml(width)};max-width:${escapeHtml(width)};margin:0.15rem 1.15rem 0.65rem 0;position:relative;`;
                    imgLayoutStyle = "display:block;width:100%;max-width:100%;height:auto;margin:0;";
                } else if (float === "right") {
                    wrapperStyle = `display:block;float:right;width:${escapeHtml(width)};max-width:${escapeHtml(width)};margin:0.15rem 0 0.65rem 1.15rem;position:relative;`;
                    imgLayoutStyle = "display:block;width:100%;max-width:100%;height:auto;margin:0;";
                } else {
                    const ta = align === "center" ? "text-align:center;" : align === "right" ? "text-align:right;" : "";
                    wrapperStyle = `display:block;float:none;width:auto;max-width:100%;margin:0.75rem 0;position:relative;${ta}`;
                    const marginRule = align === "center" ? "margin:0 auto;" : align === "right" ? "margin:0 0 0 auto;" : "margin:0;";
                    imgLayoutStyle = `display:block;max-width:${escapeHtml(width)};width:${escapeHtml(width)};height:auto;${marginRule}`;
                }
                html += `<span class="theory-image-wrapper" data-float="${float}" style="${wrapperStyle}"><img src="${safeRef}" alt="" class="theory-image${alignClass ? ` ${alignClass}` : ""}" style="${imgLayoutStyle}border-radius:12px;${quarterTurnStyle}${transformStyle}" /></span>`;
            }
        }
        return html || "<br>";
    }

    function renderTheoryDeltaHtml(delta, theoryId = "") {
        if (!delta) return `<p style="margin:0;color:var(--color-text-secondary);">${wt('s1.theory_empty_content', 'Контент теории пока недоступен.')}</p>`;
        if (typeof window !== 'undefined' && window.TheoryDeltaEngine && typeof window.TheoryDeltaEngine.renderDeltaToHtml === 'function') {
            return window.TheoryDeltaEngine.renderDeltaToHtml(delta, {
                mode: 'viewer',
                theoryId,
                includeLineMeta: true,
                emptyText: wt('s1.theory_empty_content', 'Контент теории пока недоступен.'),
            });
        }
        const lines = deltaToTheoryLines(delta);
        const blocks = [];
        let activeListType = null;
        let activeListItems = [];

        const flushList = () => {
            if (!activeListType || !activeListItems.length) {
                activeListType = null;
                activeListItems = [];
                return;
            }
            const listTag = activeListType === "ordered" ? "ol" : "ul";
            blocks.push(`<${listTag}>${activeListItems.join("")}</${listTag}>`);
            activeListType = null;
            activeListItems = [];
        };

        const thAttr = theoryId ? ` data-theory-id="${escapeHtml(theoryId)}"` : "";

        for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
            const line = lines[lineIdx];
            const attrs = line && typeof line === "object" ? line.attrs || {} : {};
            const lineHtml = renderTheoryLineContent(line && line.segments);
            const listType =
                attrs.list === "ordered"
                    ? "ordered"
                    : attrs.list === "bullet" || attrs.list === "check"
                        ? "bullet"
                        : null;

            const lineMeta = `${thAttr} data-line-idx="${lineIdx}" class="theory-view-line"`;

            if (listType) {
                if (activeListType && activeListType !== listType) flushList();
                activeListType = listType;
                const align = attrs.align ? ` style="text-align: ${attrs.align}"` : "";
                activeListItems.push(`<li${align}${lineMeta}>${lineHtml}</li>`);
                continue;
            }

            flushList();
            const headerLevel = Number(attrs.header);
            const align = attrs.align ? ` style="text-align: ${attrs.align}"` : "";

            if (Number.isInteger(headerLevel) && headerLevel >= 1 && headerLevel <= 6) {
                blocks.push(`<h${headerLevel}${align}${lineMeta}>${lineHtml}</h${headerLevel}>`);
            } else if (attrs.blockquote) {
                blocks.push(`<blockquote${align}${lineMeta}>${lineHtml}</blockquote>`);
            } else {
                blocks.push(`<p${align}${lineMeta}>${lineHtml}</p>`);
            }
        }

        flushList();
        return blocks.length ? blocks.join("") : `<p style="margin:0;color:var(--color-text-secondary);">${wt('s1.theory_empty_content', 'Контент теории пока недоступен.')}</p>`;
    }

    async function openS1TheoryViewer(complexName, theoryIds, options = {}) {
        const rawIds = Array.isArray(theoryIds) ? theoryIds : [theoryIds];
        const ids = rawIds.map((id) => String(id || "").trim()).filter(Boolean);
        const embeddedItems = Array.isArray(options?.embeddedTheoryItems) ? options.embeddedTheoryItems : [];
        const singleEmbedded = options?.embeddedTheoryItem || null;

        const theoryCtx = state.theoryContext || (typeof window !== 'undefined' && window.SessionState && window.SessionState.theoryContext) || {};
        const theoryBlocks = options.theoryBlocks || theoryCtx.theoryBlocks || {};
        const theoryBlockRanges = options.theoryBlockRanges || theoryCtx.theoryBlockRanges || [];
        const taskBlockMappings = options.taskBlockMappings || theoryCtx.taskBlockMappings || {};
        const currentTaskRef = String(options.currentTaskRef || state.currentTask?.task_ref || state.currentTask?.ref || '').trim();

        const boundBlockIds = (taskBlockMappings && currentTaskRef && Array.isArray(taskBlockMappings[currentTaskRef]))
            ? taskBlockMappings[currentTaskRef]
            : [];
        const hasBlocksForTask = boundBlockIds.length > 0;

        const existing = document.getElementById("complex-theory-viewer-dialog");
        if (existing) existing.remove();

        const loadedTheories = [];
        if (singleEmbedded) {
            loadedTheories.push(singleEmbedded);
        } else {
            for (const id of ids) {
                const found = embeddedItems.find((item) => String(item.theoryId || item.id || "").trim() === id);
                if (found) {
                    loadedTheories.push(found);
                    continue;
                }
                if (id.startsWith("linked:")) {
                    const libraryEntryId = id.replace(/^linked:/, "").trim();
                    if (libraryEntryId) {
                        try {
                            const resp = await fetch(`/api/theory-library/${encodeURIComponent(libraryEntryId)}`);
                            const data = await resp.json();
                            if (resp.ok && data?.ok && data?.snapshot) {
                                const snapshot = data.snapshot;
                                const libItem = data.item && typeof data.item === 'object' ? data.item : {};
                                loadedTheories.push({
                                    id,
                                    theoryId: id,
                                    sourceTheoryId: String(snapshot.workspace_entity_id || snapshot.id || '').trim(),
                                    title: String(snapshot.title || libItem.title || wt('s1.theory_label', 'Теория')).trim(),
                                    delta: snapshot.delta && typeof snapshot.delta === 'object' ? snapshot.delta : { ops: [] },
                                    updated_at: snapshot.updated_at || snapshot.version || null,
                                });
                            }
                        } catch (e) {
                            console.warn("Failed to fetch linked theory", id, e);
                        }
                    }
                    continue;
                }
                try {
                    const resp = await fetch(`/api/theories/${encodeURIComponent(id)}`);
                    const data = await resp.json();
                    if (resp.ok && data?.ok && data?.item) {
                        loadedTheories.push(data.item);
                    }
                } catch (e) {
                    console.warn("Failed to fetch theory", id, e);
                }
            }
        }

        if (!loadedTheories.length) {
            showStatus(wt('s1.err_theory_not_found', 'Не удалось загрузить данные теории'), 'error');
            return;
        }

        const isComposite = loadedTheories.length > 1;
        let activeFocusMode = hasBlocksForTask ? "dim" : "all";

        const dialog = document.createElement("dialog");
        dialog.id = "complex-theory-viewer-dialog";
        dialog.className = "theory-reader-dialog";

        const headerTitle = isComposite ? (complexName || wt('s1.theory_label', 'Теория')) : (loadedTheories[0]?.title || wt('s1.theory_label', 'Теория'));

        const compositeContentHtml = loadedTheories.map((th, idx) => {
            const thId = String(th.theoryId || th.id || ids[idx] || '').trim();
            const deltaHtml = renderTheoryDeltaHtml(th.delta, thId);
            return `
                <div class="theory-section-wrapper" data-theory-id="${escapeHtml(thId)}">
                    ${isComposite ? `
                        <div class="flex items-center gap-2 border-b border-border-strong pb-2 mb-4">
                            <span class="material-symbols-outlined text-[18px] text-primary">menu_book</span>
                            <h4 class="text-sm font-bold text-text-main">${escapeHtml(th.title || `${wt('s1.tab_prefix', 'Теория')} ${idx + 1}`)}</h4>
                        </div>
                    ` : ''}
                    <div class="theory-rendered-view w-full leading-relaxed text-text-main text-[0.95rem] space-y-3">
                        ${deltaHtml}
                    </div>
                </div>
            `;
        }).join('<div class="my-6 border-t-2 border-border-strong"></div>');

        dialog.innerHTML = `
            <style>
                .theory-view-line {
                    transition: opacity 220ms ease-in-out, filter 220ms ease-in-out, border-color 220ms ease-in-out;
                }
                @media (prefers-reduced-motion: reduce) {
                    .theory-view-line {
                        transition: none !important;
                    }
                }
            </style>
            <div class="flex items-center justify-between gap-4 border-b border-border-subtle bg-surface-2 px-6 py-3.5 flex-shrink-0">
                <div class="min-w-0 space-y-0.5">
                    <div class="flex items-center gap-2">
                        <span class="material-symbols-outlined text-[20px] text-primary flex-shrink-0">menu_book</span>
                        <h3 class="text-lg font-extrabold text-text-main truncate tracking-tight" title="${escapeHtml(headerTitle)}">${escapeHtml(headerTitle)}</h3>
                    </div>
                    ${complexName && isComposite ? `<p class="text-xs font-medium text-text-secondary truncate">${escapeHtml(complexName)}</p>` : ''}
                </div>
                <div class="flex items-center gap-2.5 flex-shrink-0">
                    <div class="inline-flex items-center rounded-xl bg-surface-1 p-1 border border-border-strong text-xs font-semibold" role="group" aria-label="${escapeHtml(wt('s1.focus_mode_label', 'Режим просмотра'))}" data-i18n-aria="s1.focus_mode_label">
                        <button type="button" data-focus-mode="all" data-i18n="s1.mode_all" class="px-2.5 py-1 rounded-lg transition-all ${activeFocusMode === 'all' ? 'bg-primary text-primary-fg shadow-sm' : 'text-text-secondary hover:text-text-main'}">
                            ${escapeHtml(wt('s1.mode_all', 'Вся теория'))}
                        </button>
                        <button type="button" data-focus-mode="dim" data-i18n="s1.mode_dim" ${!hasBlocksForTask ? `disabled title="${escapeHtml(wt('s1.mode_no_linked_blocks', 'Для этого задания нет связанных блоков'))}" data-i18n-title="s1.mode_no_linked_blocks"` : ''} class="px-2.5 py-1 rounded-lg transition-all ${activeFocusMode === 'dim' ? 'bg-primary text-primary-fg shadow-sm' : 'text-text-secondary hover:text-text-main'} ${!hasBlocksForTask ? 'opacity-40 cursor-not-allowed' : ''}">
                            ${escapeHtml(wt('s1.mode_dim', 'Подсветка'))}
                        </button>
                        <button type="button" data-focus-mode="isolate" data-i18n="s1.mode_isolate" ${!hasBlocksForTask ? `disabled title="${escapeHtml(wt('s1.mode_no_linked_blocks', 'Для этого задания нет связанных блоков'))}" data-i18n-title="s1.mode_no_linked_blocks"` : ''} class="px-2.5 py-1 rounded-lg transition-all ${activeFocusMode === 'isolate' ? 'bg-primary text-primary-fg shadow-sm' : 'text-text-secondary hover:text-text-main'} ${!hasBlocksForTask ? 'opacity-40 cursor-not-allowed' : ''}">
                            ${escapeHtml(wt('s1.mode_isolate', 'По заданию'))}
                        </button>
                    </div>
                    <button type="button" data-action="close" class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-3 hover:text-text-main transition-colors flex-shrink-0" aria-label="${escapeHtml(wt('s1.close_btn', 'Закрыть'))}" data-i18n-aria="s1.close_btn">
                        <span class="material-symbols-outlined text-[20px]">close</span>
                    </button>
                </div>
            </div>
            <div data-focus-hint class="hidden items-center gap-1.5 border-b border-border-subtle bg-surface-1 px-6 py-2 text-xs text-text-secondary flex-shrink-0"></div>
            <div class="theory-scroll-wrap flex-1 min-h-0" data-reader-scroll-wrap>
                <div class="theory-modal-scroll flex-1 px-6 py-5 space-y-6">
                    ${compositeContentHtml}
                </div>
                <span class="theory-scroll-hint-pill" aria-hidden="true"><span class="material-symbols-outlined text-[13px]">keyboard_arrow_down</span><span>${escapeHtml(wt('te.scroll_more', 'Scroll for more'))}</span></span>
            </div>
        `;

        const scrollBody = dialog.querySelector('.theory-modal-scroll');
        const scrollWrap = dialog.querySelector('[data-reader-scroll-wrap]');
        const focusHintEl = dialog.querySelector('[data-focus-hint]');
        const syncScrollHint = () => {
            if (!scrollBody || !scrollWrap) return;
            scrollWrap.classList.toggle('has-scroll-below', scrollBody.scrollHeight - scrollBody.scrollTop - scrollBody.clientHeight > 6);
        };
        if (scrollBody) {
            scrollBody.querySelectorAll('img').forEach((img) => {
                if (!img.complete) img.addEventListener('load', syncScrollHint, { once: true });
            });
            scrollBody.addEventListener('scroll', syncScrollHint, { passive: true });
        }

        const applyFocusMode = (mode) => {
            activeFocusMode = mode;
            dialog.querySelectorAll('[data-focus-mode]').forEach((btn) => {
                const btnMode = btn.getAttribute('data-focus-mode');
                if (btnMode === mode) {
                    btn.className = 'px-2.5 py-1 rounded-lg transition-all bg-primary text-primary-fg shadow-sm';
                } else {
                    btn.className = `px-2.5 py-1 rounded-lg transition-all text-text-secondary hover:text-text-main ${btn.disabled ? 'opacity-40 cursor-not-allowed' : ''}`;
                }
            });

            const allLines = Array.from(dialog.querySelectorAll('.theory-view-line'));
            const matchedSet = new Set();
            const contextHeadingSet = new Set();
            let matchedCount = 0;

            allLines.forEach((lineEl) => {
                const thId = lineEl.getAttribute('data-theory-id') || '';
                const lineIdx = parseInt(lineEl.getAttribute('data-line-idx'), 10);

                const firstMatchingRange = boundBlockIds.length > 0 ? theoryBlockRanges.find((r) => {
                    if (!r || typeof r !== 'object') return false;
                    if (!boundBlockIds.includes(r.block_id)) return false;
                    if (r.theory_id && thId && r.theory_id !== thId && r.theory_id !== 'default_theory') return false;
                    return lineIdx >= (r.line_start || 0) && lineIdx <= (r.line_end || 0);
                }) : null;

                if (firstMatchingRange) {
                    matchedSet.add(lineEl);
                    matchedCount += 1;
                    // In isolate mode, keep nearest preceding section heading (h1-h4) visible for context
                    const tag = (lineEl.tagName || '').toLowerCase();
                    if (!/^h[1-4]$/.test(tag)) {
                        let prev = lineEl.previousElementSibling;
                        while (prev) {
                            if (/^h[1-4]$/i.test(prev.tagName) && prev.classList.contains('theory-view-line') && prev.getAttribute('data-theory-id') === thId) {
                                contextHeadingSet.add(prev);
                                break;
                            }
                            prev = prev.previousElementSibling;
                        }
                    }
                    const blockDef = theoryBlocks[firstMatchingRange.block_id] || {};
                    const borderColor = blockDef.color_border || blockDef.color || 'var(--color-primary)';
                    const isAtomic = lineEl.classList.contains('theory-atomic-block');
                    lineEl.style.setProperty('--theory-hl-color', borderColor);
                    if (isAtomic) {
                        lineEl.style.borderLeft = '';
                        lineEl.style.paddingLeft = '';
                    } else {
                        lineEl.style.borderLeft = `3px solid ${borderColor}`;
                        lineEl.style.paddingLeft = '10px';
                    }
                    lineEl.style.opacity = '1';
                    lineEl.style.filter = 'none';
                    lineEl.style.display = '';
                    lineEl.setAttribute('data-highlighted', 'true');
                } else {
                    lineEl.style.borderLeft = '';
                    lineEl.style.paddingLeft = '';
                    lineEl.style.removeProperty('--theory-hl-color');
                    lineEl.removeAttribute('data-highlighted');
                }
            });

            allLines.forEach((lineEl) => {
                if (matchedSet.has(lineEl)) return;
                if (mode === 'all') {
                    lineEl.style.opacity = '1';
                    lineEl.style.filter = 'none';
                    lineEl.style.display = '';
                } else if (mode === 'dim') {
                    lineEl.style.opacity = contextHeadingSet.has(lineEl) ? '0.78' : '0.34';
                    lineEl.style.filter = contextHeadingSet.has(lineEl) ? 'none' : 'grayscale(0.5)';
                    lineEl.style.display = '';
                } else if (mode === 'isolate') {
                    if (contextHeadingSet.has(lineEl)) {
                        lineEl.style.opacity = '0.88';
                        lineEl.style.filter = 'none';
                        lineEl.style.display = '';
                    } else {
                        lineEl.style.display = 'none';
                    }
                }
            });

            if (focusHintEl) {
                if (hasBlocksForTask && (mode === 'dim' || mode === 'isolate')) {
                    const tpl = mode === 'isolate'
                        ? wt('s1.focus_hint_isolate', 'Показаны фрагменты к текущему заданию: {count}')
                        : wt('s1.focus_hint_dim', 'Выделены фрагменты к текущему заданию: {count}');
                    focusHintEl.innerHTML = `<span class="material-symbols-outlined text-[15px] text-primary" aria-hidden="true">filter_center_focus</span><span>${escapeHtml(tpl.replace('{count}', String(matchedCount)))}</span>`;
                    focusHintEl.classList.remove('hidden');
                    focusHintEl.classList.add('flex');
                } else {
                    focusHintEl.classList.add('hidden');
                    focusHintEl.classList.remove('flex');
                }
            }

            // Hide empty list containers when all items are filtered out in isolate mode
            dialog.querySelectorAll('.theory-rendered-view ul, .theory-rendered-view ol').forEach((listEl) => {
                if (mode === 'isolate') {
                    const hasVisibleItem = Array.from(listEl.children).some((li) => li.style.display !== 'none');
                    listEl.style.display = hasVisibleItem ? '' : 'none';
                } else {
                    listEl.style.display = '';
                }
            });

            requestAnimationFrame(() => {
                syncScrollHint();
                if (mode === 'dim') {
                    const firstHl = dialog.querySelector('[data-highlighted="true"]');
                    if (firstHl && typeof firstHl.scrollIntoView === 'function') {
                        const prefersReduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                        firstHl.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'center' });
                    }
                }
            });
        };

        dialog.querySelectorAll('[data-focus-mode]').forEach((btn) => {
            btn.addEventListener("click", () => {
                if (btn.disabled) return;
                const mode = btn.getAttribute("data-focus-mode");
                if (mode) applyFocusMode(mode);
            });
        });

        dialog.querySelectorAll('[data-action="close"]').forEach((btn) => {
            btn.addEventListener("click", () => close());
        });

        const close = () => {
            try { dialog.close(); } catch (e) {}
            dialog.remove();
        };

        dialog.addEventListener("click", (e) => {
            if (e.target === dialog) close();
        });

        dialog.addEventListener("cancel", (e) => {
            e.preventDefault();
            close();
        });

        document.body.appendChild(dialog);
        if (typeof window !== 'undefined' && window.TheoryDeltaEngine && typeof window.TheoryDeltaEngine.bindCopyCodeButtons === 'function') {
            window.TheoryDeltaEngine.bindCopyCodeButtons(dialog);
        }
        if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.updateDOM === 'function') {
            window.i18n.updateDOM();
        }
        applyFocusMode(activeFocusMode);
        dialog.showModal();
        requestAnimationFrame(syncScrollHint);
    }

    function syncTheoryButtonState(task) {
        const theoryBtn = document.getElementById('s1-theory-btn');
        if (!theoryBtn) return;

        const effectiveTask = task || state.currentTask;
        if (task) {
            state.currentTask = task;
            if (typeof window !== 'undefined' && window.SessionState) {
                window.SessionState.currentTask = task;
            }
        }
        const currentIteration = Number(effectiveTask?.iteration) || 1;
        const theoryCtx = state.theoryContext || (typeof window !== 'undefined' && window.SessionState && window.SessionState.theoryContext);
        const hasTheory = !!(theoryCtx && (theoryCtx.theoryId || (theoryCtx.theoryIds && theoryCtx.theoryIds.length)));

        // Theory is accessible on 1st iteration only; blocked on iterations 2 and 3!
        if (currentIteration === 1 && hasTheory) {
            theoryBtn.classList.remove('hidden');
            theoryBtn.onclick = () => {
                const ids = theoryCtx.theoryIds || [theoryCtx.theoryId];
                openS1TheoryViewer(theoryCtx.complexTitle, ids, {
                    theoryBlocks: theoryCtx.theoryBlocks,
                    theoryBlockRanges: theoryCtx.theoryBlockRanges,
                    taskBlockMappings: theoryCtx.taskBlockMappings,
                    currentTaskRef: effectiveTask?.task_ref || effectiveTask?.ref,
                });
            };
        } else {
            theoryBtn.classList.add('hidden');
            theoryBtn.onclick = null;
            const openDialog = document.getElementById('complex-theory-viewer-dialog');
            if (openDialog) {
                openDialog.close();
                openDialog.remove();
            }
        }
    }

    function renderTheorySessionContext(context) {
        state.theoryContext = context;
        if (typeof window !== 'undefined' && window.SessionState) {
            window.SessionState.theoryContext = context;
        }
        syncTheoryButtonState(state.currentTask);
    }

    async function resolveTheorySessionContext(taskPayload) {
        const sessionId = String(state.sessionId || '').trim();
        const bridgeContext = loadTheoryBridgeContext(sessionId);
        if (bridgeContext && (bridgeContext.theoryId || bridgeContext.theoryIds)) {
            return bridgeContext;
        }

        const complexId = String(taskPayload?.complex_id || '').trim();
        if (!complexId) return null;

        try {
            const response = await fetch(`/api/complexes/${encodeURIComponent(complexId)}`);
            const data = await response.json();
            if (!response.ok || !data?.ok || !data?.item) return null;

            const item = data.item;
            const theoryLink = (item && typeof item.theory_link === 'object') ? item.theory_link : null;

            let theoryIds = [];
            if (Array.isArray(item.theories) && item.theories.length) {
                theoryIds = item.theories.map((t) => typeof t === 'object' ? String(t.id || t.theory_id || '').trim() : String(t || '').trim()).filter(Boolean);
            } else if (Array.isArray(item.theory_ids) && item.theory_ids.length) {
                theoryIds = item.theory_ids.map((id) => String(id || '').trim()).filter(Boolean);
            } else if (theoryLink && Array.isArray(theoryLink.theory_ids)) {
                theoryIds = theoryLink.theory_ids.map((id) => String(id || '').trim()).filter(Boolean);
            }

            const linkSourceKind = String(
                theoryLink?.source_kind || (theoryLink?.library_entry_id ? 'linked_library' : 'workspace')
            ).trim().toLowerCase();
            let singleTheoryId = '';
            if (linkSourceKind === 'linked_library') {
                const libraryEntryId = String(theoryLink?.library_entry_id || '').trim();
                const accessState = String(theoryLink?.access_state || '').trim().toLowerCase();
                const isBlocked = accessState === 'revoked'
                    || accessState === 'deleted_source'
                    || accessState === 'requires_access_code'
                    || theoryLink?.missing === true;
                if (libraryEntryId && !isBlocked) {
                    singleTheoryId = `linked:${libraryEntryId}`;
                }
            } else {
                singleTheoryId = String(theoryLink?.theory_id || item.theory_id || (theoryIds[0] || '')).trim();
            }
            if (!singleTheoryId && !theoryIds.length) return null;

            return {
                theoryId: singleTheoryId,
                theoryIds: theoryIds.length ? theoryIds : [singleTheoryId],
                theoryTitle: String(theoryLink?.title_cache || item.theory_title || '').trim() || singleTheoryId,
                complexId,
                complexTitle: String(item?.name || item?.title || '').trim() || complexId,
                theoryBlocks: item.theory_blocks || {},
                theoryBlockRanges: item.theory_block_ranges || [],
                taskBlockMappings: item.task_block_mappings || {},
                origin: 'complex_theory_link',
            };
        } catch (error) {
            console.warn('Failed to resolve theory context for session task', error);
            return null;
        }
    }

    async function loadInitialTask() {
        const sessionId = getSessionIdFromLocation();

        if (!sessionId) {
            renderTask(null);
            syncCheckButtonState();
            return;
        }

        state.sessionId = sessionId;
        if (api && typeof api.resolveCurrentUserId === 'function') {
            void api.resolveCurrentUserId(sessionId);
        }
        setCanGoNext(false);
        renderTheorySessionContext(null);
        const sessionLabel = document.getElementById('session-id-label');
        if (sessionLabel) {
            sessionLabel.textContent = sessionId || '-';
        }

        try {
            setLoading(true);
            showStatus(wt('s1.loading_task', 'Загружаем текущее задание...'));
            const hadRenderedTask = !!state.currentTask;
            const pendingUnloadPauseRestore =
                typeof consumePendingUnloadPauseMarker === 'function'
                    ? consumePendingUnloadPauseMarker(sessionId)
                    : false;

            let prefetchedTaskResp = null;
            if (!pendingUnloadPauseRestore && typeof window !== 'undefined' && window.sessionStorage) {
                try {
                    const cacheKey = `actra_s1_prefetched_task_v1:${sessionId}`;
                    const rawCache = window.sessionStorage.getItem(cacheKey);
                    if (rawCache) {
                        window.sessionStorage.removeItem(cacheKey);
                        const parsed = JSON.parse(rawCache);
                        if (
                            parsed &&
                            parsed.payload &&
                            parsed.payload.ok === true &&
                            parsed.payload.task &&
                            !parsed.payload.paused &&
                            (!parsed.ts || (Date.now() - Number(parsed.ts)) <= 15000)
                        ) {
                            prefetchedTaskResp = { status: 200, data: parsed.payload };
                        }
                    }
                } catch (cacheErr) { /* fallback to network */ }
            }

            let { status, data } = prefetchedTaskResp || (await api.getCurrentTask(sessionId));

            if (status === 404) {
                showStatus(wt('s1.err_session_not_found', 'Сессия не найдена'), 'error');
                setTimeout(() => {
                    window.navigateWithTransition('/main');
                }, 2000);
                renderTask(null);
                syncCheckButtonState();
                return;
            }

            if (status === 410) {
                showStatus(wt('s1.session_completed', 'Сессия завершена'), 'success');
                setTimeout(() => {
                    const resultsUrl =
                        typeof SessionFlow !== 'undefined' && typeof SessionFlow.buildSessionResultsUrl === 'function'
                            ? SessionFlow.buildSessionResultsUrl(sessionId)
                            : SessionRoutes.SESSION_RESULTS(sessionId);
                    navigateWithoutPrompt(resultsUrl);
                }, 1000);
                renderTask(null);
                syncCheckButtonState();
                return;
            }

            if (
                pendingUnloadPauseRestore &&
                status === 200 &&
                data &&
                data.ok === true
            ) {
                try {
                    const resumeResponse = await api.resumeSession(sessionId, {
                        source: 's1_reload_restore',
                    });
                    if (
                        data.paused === true &&
                        resumeResponse.status === 200 &&
                        resumeResponse.data &&
                        resumeResponse.data.ok === true
                    ) {
                        const refreshedTask = await api.getCurrentTask(sessionId);
                        status = refreshedTask.status;
                        data = refreshedTask.data;
                    }
                } catch (resumeError) {
                    console.warn('Failed to auto-resume same-tab reload state', resumeError);
                }
            }

            const response = data;
            if (!response.ok) {
                showStatus(response.error || wt('s1.err_load_task', 'Не удалось загрузить задание'), 'error');
                if (!hadRenderedTask) {
                    renderTask(null);
                }
                syncCheckButtonState();
                return;
            }

            setPaused(!!response.paused);
            state.isPreview = Boolean(
                response.task && (
                    response.task.is_preview === true ||
                    String(response.task.complex_id || '').trim() === 'task_preview'
                )
            );
            if (typeof syncPreviewExitUI === 'function') {
                syncPreviewExitUI();
            }
            if (response.paused) {
                showResumeModal();
            } else {
                hideResumeModal();
            }

            const restoredEvaluationResult =
                response.task && response.task.restored_evaluation_result && typeof response.task.restored_evaluation_result === 'object'
                    ? response.task.restored_evaluation_result
                    : null;
            const restoredUserInput =
                response.task && response.task.restored_user_input && typeof response.task.restored_user_input === 'object'
                    ? response.task.restored_user_input
                    : null;
            const restoredViewState =
                response.task && response.task.restored_view_state && typeof response.task.restored_view_state === 'object'
                    ? response.task.restored_view_state
                    : null;

            if (restoredEvaluationResult) {
                showStatus(
                    wt('s1.restored_evaluation_result', 'Восстановлен результат проверки'),
                    'info',
                    { dismissible: true, autoHideMs: 8000 }
                );
            } else if (restoredUserInput) {
                showStatus(
                    wt('s1.restored_user_input', 'Восстановлен сохранённый ответ'),
                    'info',
                    { dismissible: true, autoHideMs: 8000 }
                );
            } else {
                showStatus('');
            }

            const theoryContext = await resolveTheorySessionContext(response.task);
            renderTheorySessionContext(theoryContext);
            const applyS1TabTitle = () => {
                if (typeof document === 'undefined') return;
                const rawComplexTitle =
                    (theoryContext && theoryContext.complexTitle) ||
                    (response.task && (response.task.complex_name || response.task.complex_title)) ||
                    '';
                const cleanComplexTitle = String(rawComplexTitle || '').trim();
                if (state.isPreview) {
                    document.title = wt('s1.page_title_preview', 'Предпросмотр — ACTRA');
                } else if (cleanComplexTitle && cleanComplexTitle !== String(response.task && response.task.complex_id || '').trim()) {
                    document.title = `${cleanComplexTitle} — ACTRA`;
                } else {
                    document.title = wt('s1.page_title', 'Сессия — ACTRA');
                }
            };
            applyS1TabTitle();
            if (typeof window !== 'undefined' && !window._s1TabTitleListenerBound) {
                window._s1TabTitleListenerBound = true;
                window.addEventListener('i18n:changed', () => {
                    if (typeof window._s1ApplyTabTitle === 'function') {
                        window._s1ApplyTabTitle();
                    }
                });
            }
            if (typeof window !== 'undefined') {
                window._s1ApplyTabTitle = applyS1TabTitle;
            }
            if (typeof resetUiStateAutosaveTracking === 'function') {
                resetUiStateAutosaveTracking();
            }
            if (typeof UIHelpers !== 'undefined' && typeof UIHelpers.setAutosaveStatus === 'function') {
                UIHelpers.setAutosaveStatus(state.isPreview ? 'hidden' : 'saved');
            }
            renderTask(response.task);
            const effectiveTaskType =
                typeof pickEffectiveTaskType === 'function'
                    ? pickEffectiveTaskType(response.task)
                    : null;

            if (
                restoredUserInput &&
                typeof restoreDraftToUI === 'function' &&
                effectiveTaskType
            ) {
                restoreDraftToUI(effectiveTaskType, restoredUserInput);
            }

            if (restoredEvaluationResult && typeof restoreCheckedTaskState === 'function') {
                restoreCheckedTaskState(response.task, restoredEvaluationResult);
                const pendingUserJudgement = !!(
                    restoredEvaluationResult.details &&
                    typeof restoredEvaluationResult.details === 'object' &&
                    restoredEvaluationResult.details.requires_user_judgement === true
                );
                setCanGoNext(!pendingUserJudgement);
            }

            if (
                restoredViewState &&
                typeof restoreViewStateToUI === 'function' &&
                effectiveTaskType
            ) {
                restoreViewStateToUI(effectiveTaskType, restoredViewState);
            }

            syncCheckButtonState();
        } catch (err) {
            console.error(err);
            renderTheorySessionContext(null);
            if (typeof showRetryOption === 'function') {
                showRetryOption(loadInitialTask);
            } else {
                showStatus(wt('s1.err_load_task_retry', 'Не удалось загрузить задание. Попробуйте снова'), 'error');
            }
            if (!state.currentTask) {
                renderTask(null);
            }
            syncCheckButtonState();
        } finally {
            setLoading(false);
            syncCheckButtonState();
        }
    }

    function init() {
        if (typeof window !== 'undefined') {
            window.handleSubmitAnswer = handleSubmitAnswer;
            window.handleUserJudgementChoice = handleUserJudgementChoice;
        }

        document
            .getElementById('check-answer-btn')
            .addEventListener('click', handleCheckAnswerClick || handleSubmitAnswer);
        document
            .getElementById('next-task-btn')
            .addEventListener('click', handleNextTask);
        document
            .getElementById('finish-complex-btn')
            .addEventListener('click', handleCancelSession);

        const backBtn = document.getElementById('back-to-complexes-btn');
        if (backBtn) {
            backBtn.addEventListener('click', typeof handleBackToListClick === 'function' ? handleBackToListClick : openPauseModal);
        }
        const pauseContinue = document.getElementById('pause-confirm-continue');
        if (pauseContinue) {
            pauseContinue.addEventListener('click', closePauseModal);
        }
        const pauseSubmit = document.getElementById('pause-confirm-submit');
        if (pauseSubmit) {
            pauseSubmit.addEventListener('click', () => {
                handlePauseConfirm();
            });
        }
        const pauseDiscard = document.getElementById('pause-confirm-discard');
        if (pauseDiscard) {
            pauseDiscard.addEventListener('click', () => {
                handleDiscardSession();
            });
        }
        const resumeExit = document.getElementById('resume-exit-btn');
        if (resumeExit) {
            resumeExit.addEventListener('click', () => {
                const targetUrl = typeof getExitTargetUrl === 'function'
                    ? getExitTargetUrl()
                    : (SessionRoutes.COMPLEXES || '/complexes');
                if (typeof navigateWithoutPrompt === 'function') {
                    navigateWithoutPrompt(targetUrl);
                    return;
                }
                window.navigateWithTransition(targetUrl);
            });
        }
        const resumeContinue = document.getElementById('resume-continue-btn');
        if (resumeContinue) {
            resumeContinue.addEventListener('click', () => {
                handleResumeConfirm();
            });
        }

        if (typeof initTestSubmitGuard === 'function') {
            initTestSubmitGuard();
        } else {
            syncCheckButtonState();
        }

        if (typeof initKeyboardControls === 'function') {
            initKeyboardControls();
        }

        if (typeof initBeforeUnloadGuard === 'function') {
            initBeforeUnloadGuard();
        }

        if (typeof initUiStateAutosave === 'function') {
            initUiStateAutosave();
        }

        if (typeof AuthorNoteUI !== 'undefined' && typeof AuthorNoteUI.init === 'function') {
            AuthorNoteUI.init();
        }

        if (typeof window !== 'undefined') {
            window.syncTheoryButtonState = syncTheoryButtonState;
            window.renderTheorySessionContext = renderTheorySessionContext;
            window.addEventListener('i18n:changed', () => {
                if (window.i18n) window.i18n.updateDOM();
                syncTheoryButtonState(state.currentTask);
                if (typeof AuthorNoteUI !== 'undefined' && typeof AuthorNoteUI.syncAuthorNoteButton === 'function') {
                    AuthorNoteUI.syncAuthorNoteButton(state.currentTask);
                }
            });
        }

        loadInitialTask();
    }

    return {
        init,
        loadInitialTask,
        getSessionIdFromLocation,
        syncTheoryButtonState,
        renderTheorySessionContext,
        openS1TheoryViewer
    };

}));
