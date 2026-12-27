/**
 * ACTRA Import Center — Flow 4: Задания из теории (ИИ)
 * 3-step studio ending in the unified ImportTaskAcceptanceWorkbench.
 */
(function (global) {
  'use strict';

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function wt(key, fallback, params) {
    return global.ImportTaskKindRegistry
      ? global.ImportTaskKindRegistry.wt(key, fallback, params)
      : fallback;
  }

  const SUPPORTED_GEN_TYPES = [
    { code: 'TEST', displayKind: 'test' },
    { code: 'CLICK_WORDS', displayKind: 'text_errors' },
    { code: 'CLICK_TEXT', displayKind: 'text_choice' },
    { code: 'SEQUENCE', displayKind: 'sequence_assembly' },
    { code: 'OPEN_ANSWER', displayKind: 'open_answer' },
  ];

  function getTypeTitle(code) {
    const entry = SUPPORTED_GEN_TYPES.find((t) => t.code === code);
    const kind = entry ? entry.displayKind : 'unknown';
    return global.ImportTaskKindRegistry
      ? global.ImportTaskKindRegistry.getKindMeta(kind).label
      : code;
  }

  class AiStudioFlow {
    constructor(shell, hostEl, options = {}) {
      this.shell = shell;
      this.hostEl = hostEl;
      this.step = 1; // 1 = Analysis, 2 = Generate by type, 3 = Acceptance Workbench
      this.targetLanguage = (global.i18n && typeof global.i18n.getLang === 'function')
        ? global.i18n.getLang()
        : 'ru';
      this.analysisPrompt = '';
      this.analysisRawResponse = '';
      this.analysisResult = null;
      this.materialText = options?.materialText || '';
      this.sessionTitle = options?.initialTitle || '';
      this.sessionId = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

      this.activeType = 'TEST';
      this.typeDrafts = {}; // { [code]: { prompt: '', raw: '', tasks: [] } }
      this.workspaceLimits = null;
      this.errorMessage = '';
      this.isLoading = false;
      this.workbench = null;

      if (options?.session) {
        this._hydrateFromSession(options.session);
      }
    }

    _hydrateFromSession(session) {
      const s = session || {};
      if (s.session_id || s.id) this.sessionId = s.session_id || s.id;
      if (s.human_summary || s.title) this.sessionTitle = String(s.human_summary || s.title).split(/\r?\n/)[0].trim();
      if (s.module_id || s.selectedModuleId) this.shell.selectedModuleId = s.module_id || s.selectedModuleId;
      if (s.topic_id || s.selectedTopicId) this.shell.selectedTopicId = s.topic_id || s.selectedTopicId;
      if (Array.isArray(s.recommendations) && s.recommendations.length) {
        this.analysisResult = {
          ok: true,
          human_summary: s.human_summary || '',
          recommendations: s.recommendations,
          educational_units: Array.isArray(s.educational_units) ? s.educational_units : [],
        };
      }
      if (Array.isArray(s.tasks) && s.tasks.length) {
        const kindToCode = {
          test: 'TEST',
          text_errors: 'CLICK_WORDS',
          text_choice: 'CLICK_TEXT',
          sequence_assembly: 'SEQUENCE',
          open_answer: 'OPEN_ANSWER',
        };
        s.tasks.forEach((task) => {
          const dk = global.ImportTaskKindRegistry
            ? global.ImportTaskKindRegistry.resolveDisplayKind(task)
            : 'test';
          const code = kindToCode[dk] || 'TEST';
          if (!this.typeDrafts[code]) this.typeDrafts[code] = { prompt: '', raw: '', tasks: [] };
          this.typeDrafts[code].tasks.push(task);
        });
        const firstPopulated = SUPPORTED_GEN_TYPES.find((t) => (this.typeDrafts[t.code]?.tasks || []).length > 0);
        if (firstPopulated) this.activeType = firstPopulated.code;
      }
      if (this.analysisResult || (Array.isArray(s.tasks) && s.tasks.length)) {
        this.step = 2;
      }
    }

    async start() {
      this.render();
      if (!this.analysisPrompt) {
        await this._fetchAnalysisPrompt();
      }
      if (this.step === 2) {
        await this._ensureTypePrompt(this.activeType);
      }
    }

    rerender() {
      this.render();
    }

    destroy() {
      if (this.workbench) {
        this.workbench.detachKeyboard();
        this.workbench = null;
      }
    }

    getAllCollectedTasks() {
      const out = [];
      for (const t of SUPPORTED_GEN_TYPES) {
        const list = this.typeDrafts[t.code]?.tasks;
        if (Array.isArray(list) && list.length) {
          out.push(...list);
        }
      }
      return out;
    }

    async _fetchAnalysisPrompt() {
      try {
        const url = `/api/editor/studio/prompts?type=analysis&target_lang=${encodeURIComponent(this.targetLanguage)}&prompt_lang=${encodeURIComponent(this.targetLanguage === 'source' ? 'en' : this.targetLanguage)}`;
        const resp = await fetch(url, { credentials: 'same-origin' });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data?.ok && data.prompt) {
          this.analysisPrompt = data.prompt;
          if (this.step === 1) this.render();
        }
      } catch (_) {}
    }

    async _ensureTypePrompt(typeCode) {
      const draft = this.typeDrafts[typeCode] || (this.typeDrafts[typeCode] = { prompt: '', raw: '', tasks: [] });
      if (draft.prompt) return;
      try {
        const recs = Array.isArray(this.analysisResult?.recommendations) ? this.analysisResult.recommendations : [];
        const rec = recs.find((r) => String(r?.task_type || '').toUpperCase() === typeCode) || null;
        const units = Array.isArray(this.analysisResult?.educational_units) ? this.analysisResult.educational_units : [];
        const resp = await fetch('/api/editor/studio/prompts/enrich', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            task_type: typeCode,
            recommendation: rec,
            educational_units: units,
            target_language: this.targetLanguage,
            prompt_language: this.targetLanguage === 'source' ? 'en' : this.targetLanguage,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data?.ok && data.prompt) {
          draft.prompt = data.prompt;
          if (this.step === 2 && this.activeType === typeCode) this.render();
        }
      } catch (_) {}
    }

    render() {
      if (this.step === 3) {
        this.renderStep3Acceptance();
      } else if (this.step === 2) {
        this.renderStep2Generate();
      } else {
        this.renderStep1Analysis();
      }
    }

    renderStep1Analysis() {
      if (this.workbench) {
        this.workbench.detachKeyboard();
        this.workbench = null;
      }

      this.shell.setSubbar({
        visible: true,
        title: wt('ic.card_studio_title', 'Задания из теории (ИИ)'),
        backLabel: wt('ic.back_hub', 'К выбору источника'),
        onBack: () => this.shell.openHub(),
        steps: [
          wt('ic.studio_step1', 'Разбор теории'),
          wt('ic.studio_step2', 'Генерация заданий'),
          wt('ic.step_acceptance', 'Проверка и приёмка'),
        ],
        activeStep: 0,
        showTarget: true,
        onTargetChange: () => this._updateFooter(),
      });

      const units = Array.isArray(this.analysisResult?.educational_units) ? this.analysisResult.educational_units : [];
      const recs = Array.isArray(this.analysisResult?.recommendations) ? this.analysisResult.recommendations : [];

      const fullCopyPrompt = this.materialText
        ? `${this.analysisPrompt}\n\n---\n${this.materialText}`
        : this.analysisPrompt;

      this.hostEl.innerHTML = `
        <div class="ic-step-body">
          <div class="ic-panel" style="flex:1;min-width:0;">
            <div class="ic-panel__head">
              <strong style="font-size:13px;">${esc(wt('ic.studio_prompt_heading', '1. Скопируйте промпт анализа и отправьте его вашему ИИ вместе с теорией'))}</strong>
              <div style="display:flex;align-items:center;gap:6px;">
                <select class="ic-select ic-select--sm" data-ic-st-lang aria-label="${esc(wt('ic.studio_lang', 'Язык заданий'))}">
                  <option value="ru" ${this.targetLanguage === 'ru' ? 'selected' : ''}>${esc(wt('ic.lang_ru', 'Русский'))}</option>
                  <option value="en" ${this.targetLanguage === 'en' ? 'selected' : ''}>English</option>
                  <option value="uk" ${this.targetLanguage === 'uk' ? 'selected' : ''}>${esc(wt('ic.lang_uk', 'Українська'))}</option>
                  <option value="source" ${this.targetLanguage === 'source' ? 'selected' : ''}>${esc(wt('ic.studio_lang_source', 'Язык теории'))}</option>
                </select>
                <button type="button" class="ic-btn ic-btn--sm ic-btn--primary" data-ic-st-copy-analysis>
                  <span class="material-symbols-outlined" style="font-size:15px" aria-hidden="true">content_copy</span>
                  <span>${esc(wt('ic.btn_copy_prompt', 'Копировать промпт'))}</span>
                </button>
              </div>
            </div>
            ${this.materialText ? `
              <div style="padding:8px 14px;background:var(--color-component-pill-info-bg);color:var(--color-component-pill-info-fg);font-size:12px;border-bottom:1px solid var(--color-component-pill-info-border);">
                ${esc(wt('ic.studio_material_attached', 'Текст импортированной теории «{title}» автоматически прикреплён при копировании промпта.', { title: this.sessionTitle || '' }))}
              </div>
            ` : ''}
            <pre class="ic-prompt-pre">${esc(fullCopyPrompt || wt('ic.loading_prompt', 'Загружаем промпт…'))}</pre>
          </div>

          <div class="ic-panel" style="flex:1;min-width:0;">
            <div class="ic-panel__head">
              <strong style="font-size:13px;">${esc(wt('ic.studio_paste_analysis', '2. Вставьте ответ ИИ с картой урока'))}</strong>
              <button type="button" class="ic-btn ic-btn--sm ic-btn--primary" data-ic-st-parse-analysis ${(!this.analysisRawResponse.trim() || this.isLoading) ? 'disabled' : ''}>
                <span>${this.isLoading ? esc(wt('ic.parsing_progress', 'Разбираем…')) : esc(wt('ic.btn_parse_analysis', 'Разобрать карту урока'))}</span>
              </button>
            </div>
            ${this.errorMessage ? `
              <div style="padding:10px 14px 0;">
                <div class="ic-alert ic-alert--error"><span>${esc(this.errorMessage)}</span></div>
              </div>
            ` : ''}
            <textarea class="ic-textarea" data-ic-st-analysis-input placeholder="${esc(wt('ic.studio_analysis_placeholder', 'Вставьте сюда JSON или структурированный ответ ИИ…'))}">${esc(this.analysisRawResponse)}</textarea>
            ${units.length ? `
              <div style="padding:10px 14px;border-top:1px solid var(--color-border-normal,var(--color-border-subtle));background:var(--color-bg-main);max-height:170px;overflow-y:auto;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
                  <span class="ic-pill ic-pill--success">${esc(wt('ic.studio_units_found', 'Учебных единиц: {n}', { n: units.length }))}</span>
                  <span class="ic-pill ic-pill--info">${esc(wt('ic.studio_recs_found', 'Рекомендаций: {n}', { n: recs.length }))}</span>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:6px;">
                  ${recs.map((r) => `<span class="ic-pill ic-pill--neutral">${esc(getTypeTitle(String(r.task_type || '').toUpperCase()))}: ${Number(r.count || 0)}</span>`).join('')}
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      `;

      this.hostEl.querySelector('[data-ic-st-lang]')?.addEventListener('change', async (e) => {
        this.targetLanguage = e.target.value;
        this.analysisPrompt = '';
        Object.keys(this.typeDrafts).forEach((k) => { this.typeDrafts[k].prompt = ''; });
        await this._fetchAnalysisPrompt();
      });

      this.hostEl.querySelector('[data-ic-st-copy-analysis]')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(fullCopyPrompt || '');
          this.shell.notify(wt('ic.copied_to_clipboard', 'Скопировано в буфер обмена.'), 'success');
        } catch (_) {
          this.shell.notify(wt('ic.err_copy_failed', 'Не удалось скопировать текст.'), 'warning');
        }
      });

      const ta = this.hostEl.querySelector('[data-ic-st-analysis-input]');
      ta?.addEventListener('input', () => {
        this.analysisRawResponse = ta.value;
        this.errorMessage = '';
        const btn = this.hostEl.querySelector('[data-ic-st-parse-analysis]');
        if (btn) btn.disabled = !this.analysisRawResponse.trim() || this.isLoading;
      });

      this.hostEl.querySelector('[data-ic-st-parse-analysis]')?.addEventListener('click', () => this._parseAnalysis());
      this._updateFooter();
    }

    async _parseAnalysis() {
      if (!this.analysisRawResponse.trim() || this.isLoading) return;
      this.isLoading = true;
      this.errorMessage = '';
      this.renderStep1Analysis();

      try {
        const resp = await fetch('/api/editor/import/parse-analysis', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: this.analysisRawResponse }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data?.ok !== true) {
          throw new Error(data?.message || data?.error || wt('ic.err_analysis_parse', 'Не удалось разобрать ответ анализа.'));
        }
        this.analysisResult = data;
        const firstRec = (data.recommendations || []).find((r) =>
          SUPPORTED_GEN_TYPES.some((t) => t.code === String(r.task_type || '').toUpperCase())
        );
        if (firstRec) {
          this.activeType = String(firstRec.task_type).toUpperCase();
        }
        this.isLoading = false;
        this.renderStep1Analysis();
      } catch (err) {
        this.errorMessage = err?.message || wt('ic.err_analysis_parse', 'Не удалось разобрать ответ анализа.');
        this.isLoading = false;
        this.renderStep1Analysis();
      }
    }

    renderStep2Generate() {
      if (this.workbench) {
        this.workbench.detachKeyboard();
        this.workbench = null;
      }

      this.shell.setSubbar({
        visible: true,
        title: wt('ic.card_studio_title', 'Задания из теории (ИИ)'),
        backLabel: wt('ic.studio_back_analysis', 'К разбору теории'),
        onBack: () => {
          this.step = 1;
          this.renderStep1Analysis();
        },
        steps: [
          wt('ic.studio_step1', 'Разбор теории'),
          wt('ic.studio_step2', 'Генерация заданий'),
          wt('ic.step_acceptance', 'Проверка и приёмка'),
        ],
        activeStep: 1,
        showTarget: true,
        onTargetChange: () => this._updateFooter(),
      });

      const draft = this.typeDrafts[this.activeType] || (this.typeDrafts[this.activeType] = { prompt: '', raw: '', tasks: [] });
      const recs = Array.isArray(this.analysisResult?.recommendations) ? this.analysisResult.recommendations : [];

      this.hostEl.innerHTML = `
        <div class="ic-studio-tabs" role="tablist">
          ${SUPPORTED_GEN_TYPES.map((t) => {
            const d = this.typeDrafts[t.code];
            const count = Array.isArray(d?.tasks) ? d.tasks.length : 0;
            const rec = recs.find((r) => String(r.task_type || '').toUpperCase() === t.code);
            return `
              <button type="button" class="ic-studio-tab ${t.code === this.activeType ? 'is-active' : ''}" data-ic-st-tab="${esc(t.code)}" role="tab" aria-selected="${t.code === this.activeType ? 'true' : 'false'}">
                <span>${esc(getTypeTitle(t.code))}</span>
                ${count > 0 ? `<span class="ic-pill ic-pill--success">${count}</span>` : (rec?.count ? `<span class="ic-pill ic-pill--neutral">~${Number(rec.count)}</span>` : '')}
              </button>
            `;
          }).join('')}
        </div>

        <div class="ic-step-body">
          <div class="ic-panel" style="flex:1;min-width:0;">
            <div class="ic-panel__head">
              <strong style="font-size:13px;">${esc(wt('ic.studio_type_prompt', 'Промпт для «{type}»', { type: getTypeTitle(this.activeType) }))}</strong>
              <button type="button" class="ic-btn ic-btn--sm ic-btn--primary" data-ic-st-copy-type>
                <span class="material-symbols-outlined" style="font-size:15px" aria-hidden="true">content_copy</span>
                <span>${esc(wt('ic.btn_copy_prompt', 'Копировать промпт'))}</span>
              </button>
            </div>
            <pre class="ic-prompt-pre">${esc(draft.prompt || wt('ic.loading_prompt', 'Готовим промпт…'))}</pre>
          </div>

          <div class="ic-panel" style="flex:1;min-width:0;">
            <div class="ic-panel__head">
              <strong style="font-size:13px;">${esc(wt('ic.studio_paste_tasks', 'Ответ ИИ с заданиями'))}</strong>
              <button type="button" class="ic-btn ic-btn--sm ic-btn--primary" data-ic-st-parse-type ${(!draft.raw.trim() || this.isLoading) ? 'disabled' : ''}>
                <span>${this.isLoading ? esc(wt('ic.parsing_progress', 'Разбираем…')) : esc(wt('ic.btn_add_batch', 'Разобрать и добавить'))}</span>
              </button>
            </div>
            ${this.errorMessage ? `
              <div style="padding:10px 14px 0;">
                <div class="ic-alert ic-alert--error"><span>${esc(this.errorMessage)}</span></div>
              </div>
            ` : ''}
            <textarea class="ic-textarea" data-ic-st-type-input placeholder="${esc(wt('ic.studio_type_placeholder', 'Вставьте ответ ИИ с разметкой заданий этого типа…'))}">${esc(draft.raw)}</textarea>
            <div class="ic-live-strip">
              <span>${esc(wt('ic.studio_type_collected', 'Собрано для этого типа: {n}', { n: (draft.tasks || []).length }))}</span>
              <span>${esc(wt('ic.studio_total_collected', 'Всего собрано заданий: {n}', { n: this.getAllCollectedTasks().length }))}</span>
            </div>
          </div>
        </div>
      `;

      this.hostEl.querySelectorAll('[data-ic-st-tab]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          this.activeType = btn.getAttribute('data-ic-st-tab');
          this.errorMessage = '';
          this.renderStep2Generate();
          await this._ensureTypePrompt(this.activeType);
        });
      });

      this.hostEl.querySelector('[data-ic-st-copy-type]')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(draft.prompt || '');
          this.shell.notify(wt('ic.copied_to_clipboard', 'Скопировано в буфер обмена.'), 'success');
        } catch (_) {
          this.shell.notify(wt('ic.err_copy_failed', 'Не удалось скопировать текст.'), 'warning');
        }
      });

      const ta = this.hostEl.querySelector('[data-ic-st-type-input]');
      ta?.addEventListener('input', () => {
        draft.raw = ta.value;
        this.errorMessage = '';
        const btn = this.hostEl.querySelector('[data-ic-st-parse-type]');
        if (btn) btn.disabled = !draft.raw.trim() || this.isLoading;
      });

      this.hostEl.querySelector('[data-ic-st-parse-type]')?.addEventListener('click', () => this._parseTypeBatch());
      this._ensureTypePrompt(this.activeType);
      this._updateFooter();
    }

    async _parseTypeBatch() {
      const draft = this.typeDrafts[this.activeType];
      if (!draft || !draft.raw.trim() || this.isLoading) return;
      if (!this.shell.selectedModuleId || !this.shell.selectedTopicId) {
        this.errorMessage = wt('ic.select_target_required', 'Выберите модуль и тему в верхней панели');
        this.renderStep2Generate();
        return;
      }

      this.isLoading = true;
      this.errorMessage = '';
      this.renderStep2Generate();

      try {
        const resp = await fetch('/api/editor/import/parse', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            module_id: this.shell.selectedModuleId,
            topic_id: this.shell.selectedTopicId,
            text: draft.raw,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data?.ok !== true || !Array.isArray(data.tasks) || !data.tasks.length) {
          throw new Error(data?.message || data?.error || wt('ic.err_no_tasks_found', 'В ответе не найдено распознанных заданий.'));
        }
        draft.tasks = data.tasks;
        if (data.workspace_limits) this.workspaceLimits = data.workspace_limits;
        this.isLoading = false;
        this.shell.notify(wt('ic.studio_batch_added', 'Добавлено заданий: {n}', { n: data.tasks.length }), 'success');
        this.renderStep2Generate();
      } catch (err) {
        this.errorMessage = err?.message || wt('ic.err_parse_failed', 'Не удалось разобрать задания.');
        this.isLoading = false;
        this.renderStep2Generate();
      }
    }

    renderStep3Acceptance() {
      this.shell.setSubbar({
        visible: true,
        title: wt('ic.card_studio_title', 'Задания из теории (ИИ)'),
        backLabel: wt('ic.studio_back_generate', 'К генерации'),
        onBack: () => {
          this.step = 2;
          this.renderStep2Generate();
        },
        steps: [
          wt('ic.studio_step1', 'Разбор теории'),
          wt('ic.studio_step2', 'Генерация заданий'),
          wt('ic.step_acceptance', 'Проверка и приёмка'),
        ],
        activeStep: 2,
        showTarget: true,
        onTargetChange: () => this._updateFooter(),
      });

      this.hostEl.innerHTML = `<div style="flex:1;min-height:0;display:flex;flex-direction:column;" data-ic-wb-host></div>`;
      const wbHost = this.hostEl.querySelector('[data-ic-wb-host]');
      this.workbench = new global.ImportTaskAcceptanceWorkbench(wbHost, {
        onChange: () => this._updateFooter(),
      });
      this.workbench.setData({
        tasks: this.getAllCollectedTasks(),
        workspaceLimits: this.workspaceLimits,
        isArchive: false,
        allowPause: true,
      });
      this.workbench.attachKeyboard();
      this._updateFooter();
    }

    _updateFooter() {
      if (this.step === 1) {
        const canContinue = Boolean(this.analysisResult);
        this.shell.setFooter({
          visible: true,
          leftHtml: canContinue
            ? `<span>${esc(wt('ic.studio_map_ready', 'Карта урока готова — переходите к генерации заданий по типам.'))}</span>`
            : `<span>${esc(wt('ic.studio_step1_hint', 'Вы также можете перейти сразу к генерации без разбора карты урока.'))}</span>`,
          rightHtml: `
            <button type="button" class="ic-btn" data-ic-st-skip-analysis>
              <span>${esc(wt('ic.studio_skip_analysis', 'Перейти к генерации'))}</span>
            </button>
            <button type="button" class="ic-btn ic-btn--primary" data-ic-st-to-step2 ${canContinue ? '' : 'disabled'}>
              <span>${esc(wt('ic.btn_next', 'Далее'))}</span>
              <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">arrow_forward</span>
            </button>
          `,
        });
        this.shell.footerRightEl.querySelector('[data-ic-st-skip-analysis]')?.addEventListener('click', () => {
          this.step = 2;
          this.renderStep2Generate();
        });
        this.shell.footerRightEl.querySelector('[data-ic-st-to-step2]')?.addEventListener('click', () => {
          this.step = 2;
          this.renderStep2Generate();
        });
        return;
      }

      if (this.step === 2) {
        const total = this.getAllCollectedTasks().length;
        this.shell.setFooter({
          visible: true,
          leftHtml: `<span>${esc(wt('ic.studio_total_collected', 'Всего собрано заданий: {n}', { n: total }))}</span>`,
          rightHtml: `
            <button type="button" class="ic-btn" data-ic-st-pause>
              <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">pause_circle</span>
              <span>${esc(wt('ic.btn_pause', 'Отложить'))}</span>
            </button>
            <button type="button" class="ic-btn ic-btn--primary" data-ic-st-to-step3 ${total > 0 ? '' : 'disabled'}>
              <span>${esc(wt('ic.btn_to_acceptance', 'К проверке и приёмке ({n})', { n: total }))}</span>
              <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">arrow_forward</span>
            </button>
          `,
        });
        this.shell.footerRightEl.querySelector('[data-ic-st-pause]')?.addEventListener('click', () => this._pauseSession());
        this.shell.footerRightEl.querySelector('[data-ic-st-to-step3]')?.addEventListener('click', () => {
          this.step = 3;
          this.renderStep3Acceptance();
        });
        return;
      }

      const snap = this.workbench ? this.workbench.getStateSnapshot() : { includedCount: 0, total: 0, overLimit: false };
      const canSave = snap.includedCount > 0 && !snap.overLimit && !this.isLoading && Boolean(this.shell.selectedModuleId && this.shell.selectedTopicId);
      this.shell.setFooter({
        visible: true,
        leftHtml: `<span>${esc(wt('ic.ready_to_import', 'К импорту: {n} из {total}', { n: snap.includedCount, total: snap.total }))}</span>`,
        rightHtml: `
          <button type="button" class="ic-btn" data-ic-st-pause3>
            <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">pause_circle</span>
            <span>${esc(wt('ic.btn_pause', 'Отложить'))}</span>
          </button>
          <button type="button" class="ic-btn ic-btn--primary" data-ic-st-commit ${canSave ? '' : 'disabled'}>
            <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">check</span>
            <span>${this.isLoading
              ? esc(wt('ic.saving_progress', 'Сохраняем…'))
              : esc(wt('ic.btn_import_selected', 'Импортировать выбранные ({n})', { n: snap.includedCount }))}</span>
          </button>
        `,
      });
      this.shell.footerRightEl.querySelector('[data-ic-st-pause3]')?.addEventListener('click', () => this._pauseSession());
      this.shell.footerRightEl.querySelector('[data-ic-st-commit]')?.addEventListener('click', () => this._executeImport());
    }

    async _pauseSession() {
      const title = this.sessionTitle || this.shell.getSelectedTopic()?.name || wt('ic.draft_studio_default', 'Незавершённая генерация по теории');
      try {
        await fetch('/api/editor/studio/sessions', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            session_id: this.sessionId,
            module_id: this.shell.selectedModuleId || '',
            topic_id: this.shell.selectedTopicId || '',
            human_summary: title,
            recommendations: Array.isArray(this.analysisResult?.recommendations) ? this.analysisResult.recommendations : [],
            tasks: this.getAllCollectedTasks(),
            status: 'draft',
          }),
        });
        await this.shell.loadStudioSessions();
        this.shell.notify(wt('ic.draft_saved', 'Импорт отложен — можно продолжить с главной страницы импорта.'), 'info');
        this.shell.openHub();
      } catch (_) {
        this.shell.notify(wt('ic.err_save_draft', 'Не удалось сохранить черновик на сервере.'), 'error');
      }
    }

    async _executeImport() {
      if (!this.workbench || this.isLoading) return;
      const included = this.workbench.getIncludedTasksWithIndices().map((x) => x.task);
      if (!included.length) return;

      this.isLoading = true;
      this._updateFooter();
      try {
        const resp = await fetch('/api/editor/import/execute', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            module_id: this.shell.selectedModuleId,
            topic_id: this.shell.selectedTopicId,
            tasks: included,
            import_context: { source: 'import_center_studio' },
            idempotency_key: `ic_studio_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data?.ok !== true) {
          throw new Error(data?.message || data?.error || wt('ic.err_import_failed', 'Не удалось сохранить задания.'));
        }

        const importedCount = Number(data.imported_count ?? (data.imported_ids?.length || included.length));
        const editorUrl = `/editor?module=${encodeURIComponent(this.shell.selectedModuleId)}&topic=${encodeURIComponent(this.shell.selectedTopicId)}`;
        this.isLoading = false;
        this.destroy();
        this.shell.renderSuccessScreen({
          title: wt('ic.success_tasks_title', 'Задания импортированы'),
          subtitle: wt('ic.success_tasks_sub', 'Добавлено в «{target}».', { target: this.shell.getTargetLabel() }),
          stats: [
            { label: wt('ic.stat_imported_tasks', 'Импортировано: {n}', { n: importedCount }), tone: 'success' },
          ],
          primaryAction: {
            label: wt('ic.btn_open_in_editor', 'Открыть тему в Редакторе'),
            href: editorUrl,
          },
        });
      } catch (err) {
        this.isLoading = false;
        this.shell.notify(err?.message || wt('ic.err_import_failed', 'Не удалось сохранить задания.'), 'error');
        this._updateFooter();
      }
    }
  }

  global.ImportFlowAiStudio = {
    create(shell, hostEl, options) {
      return new AiStudioFlow(shell, hostEl, options);
    },
  };
})(window);
