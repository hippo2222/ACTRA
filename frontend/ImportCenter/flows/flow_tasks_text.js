/**
 * ACTRA Import Center — Flow 1: Задания из текста (@TEST, @OPEN_ANSWER, @SEQUENCE, @CLICK_WORDS, @CLICK_TEXT)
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

  function getCheatsheetBlocks() {
    return [
      {
        marker: '@TEST',
        title: wt('ic.kind_test', 'Тест'),
        snippet: wt('ic.cheat_test', '@TEST\n# Basic electric circuits\n? Which unit measures electric current?\n+ Ampere\n- Volt\n- Ohm\n- Watt'),
      },
      {
        marker: '@CLICK_WORDS',
        title: wt('ic.kind_text_errors', 'Поиск ошибок в тексте'),
        snippet: wt('ic.cheat_text_errors', '@CLICK_WORDS\n# Planet facts check\n? Find two erroneous words in the text.\ntext: Mercury is the [coldest] planet, and Jupiter is a [rocky] giant.'),
      },
      {
        marker: '@CLICK_TEXT',
        title: wt('ic.kind_text_choice', 'Выбор утверждений'),
        snippet: wt('ic.cheat_text_choice', '@CLICK_TEXT\n# Choose true statements\n? Select only the true statements.\n+ Water boils at 100 C at standard pressure.\n- Sound travels faster than light in vacuum.\n+ Light travels faster than sound.'),
      },
      {
        marker: '@SEQUENCE',
        title: wt('ic.kind_sequence', 'Последовательность'),
        snippet: wt('ic.cheat_sequence', '@SEQUENCE\n# Request lifecycle\n? Arrange the steps in order.\n1. Client sends request\n2. Server routes request\n3. Response is returned'),
      },
      {
        marker: '@OPEN_ANSWER',
        title: wt('ic.kind_open_answer', 'Открытый ответ'),
        snippet: wt('ic.cheat_open_answer', '@OPEN_ANSWER\n# Concept definition\n? Explain in your own words what an algorithm is.\n= A step-by-step procedure for solving a task.'),
      },
    ];
  }

  function countMarkers(text) {
    const counts = { test: 0, open_answer: 0, sequence: 0, text_errors: 0, text_choice: 0 };
    const lines = String(text || '').split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.trim().toUpperCase();
      if (line === '@TEST') counts.test += 1;
      else if (line === '@OPEN_ANSWER') counts.open_answer += 1;
      else if (line === '@SEQUENCE') counts.sequence += 1;
      else if (line === '@CLICK_WORDS') counts.text_errors += 1;
      else if (line === '@CLICK_TEXT') counts.text_choice += 1;
    }
    return counts;
  }

  class TextTasksFlow {
    constructor(shell, hostEl, options = {}) {
      this.shell = shell;
      this.hostEl = hostEl;
      this.draftId = options?.draft?.id || null;
      this.text = options?.draft?.text || '';
      this.step = options?.draft?.step === 2 && options?.draft?.parsedPayload ? 2 : 1;
      this.parsedPayload = options?.draft?.parsedPayload || null;
      this.initialIncluded = options?.draft?.includedIndices || null;
      this.showCheatsheet = false;
      this.errorMessage = '';
      this.isLoading = false;
      this.workbench = null;

      if (options?.draft?.moduleId) {
        this.shell.selectedModuleId = options.draft.moduleId;
      }
      if (options?.draft?.topicId) {
        this.shell.selectedTopicId = options.draft.topicId;
      }
    }

    start() {
      this.render();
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

    render() {
      if (this.step === 2 && this.parsedPayload) {
        this.renderStep2Acceptance();
      } else {
        this.renderStep1Input();
      }
    }

    renderStep1Input() {
      if (this.workbench) {
        this.workbench.detachKeyboard();
        this.workbench = null;
      }

      this.shell.setSubbar({
        visible: true,
        title: wt('ic.card_text_title', 'Задания из текста'),
        backLabel: wt('ic.back_hub', 'К выбору источника'),
        onBack: () => this.shell.openHub(),
        steps: [
          wt('ic.step_text_input', 'Ввод текста'),
          wt('ic.step_acceptance', 'Проверка и приёмка'),
        ],
        activeStep: 0,
        showTarget: true,
        onTargetChange: () => this._updateFooter(),
      });

      this.hostEl.innerHTML = `
        <div class="ic-step-body">
          <div class="ic-panel" style="flex:1;min-width:0;">
            <div class="ic-panel__head">
              <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                <span class="material-symbols-outlined" style="font-size:18px;color:var(--color-primary)" aria-hidden="true">abc</span>
                <strong style="font-size:13px;">${esc(wt('ic.text_editor_heading', 'Разметка заданий'))}</strong>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                <button type="button" class="ic-btn ic-btn--sm" data-ic-insert-sample>
                  <span class="material-symbols-outlined" style="font-size:15px" aria-hidden="true">playlist_add</span>
                  <span>${esc(wt('ic.btn_insert_example', 'Вставить пример'))}</span>
                </button>
                <button type="button" class="ic-btn ic-btn--sm" data-ic-toggle-cheat aria-expanded="${this.showCheatsheet ? 'true' : 'false'}">
                  <span class="material-symbols-outlined" style="font-size:15px" aria-hidden="true">help_outline</span>
                  <span>${esc(wt('ic.btn_format_help', 'Справочник разметки'))}</span>
                </button>
                <button type="button" class="ic-btn ic-btn--sm" data-ic-clear-text>
                  <span>${esc(wt('ic.btn_clear', 'Очистить'))}</span>
                </button>
              </div>
            </div>
            ${this.errorMessage ? `
              <div style="padding:10px 14px 0;">
                <div class="ic-alert ic-alert--error">
                  <span class="material-symbols-outlined" style="font-size:16px;flex-shrink:0" aria-hidden="true">error</span>
                  <span>${esc(this.errorMessage)}</span>
                </div>
              </div>
            ` : ''}
            <textarea class="ic-textarea" data-ic-text-input placeholder="${esc(wt('ic.text_placeholder', 'Вставьте текст с маркерами @TEST, @CLICK_WORDS, @CLICK_TEXT, @SEQUENCE или @OPEN_ANSWER…'))}">${esc(this.text)}</textarea>
            <div class="ic-live-strip" data-ic-live-strip></div>
          </div>

          <aside class="ic-panel ic-cheatsheet ${this.showCheatsheet ? '' : 'is-hidden'}" aria-label="${esc(wt('ic.btn_format_help', 'Справочник разметки'))}">
            <div class="ic-panel__head">
              <strong style="font-size:12.5px;">${esc(wt('ic.btn_format_help', 'Справочник разметки'))}</strong>
              <button type="button" class="ic-btn ic-btn--sm ic-btn--icon" data-ic-close-cheat aria-label="${esc(wt('ic.btn_close', 'Закрыть'))}">
                <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">close</span>
              </button>
            </div>
            <div class="ic-panel__body">
              ${getCheatsheetBlocks().map((b, idx) => `
                <div class="ic-cheat-block">
                  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                    <span style="font-size:12px;font-weight:700;">${esc(b.title)} <code style="font-size:11px;color:var(--color-primary);">${esc(b.marker)}</code></span>
                    <button type="button" class="ic-btn ic-btn--sm" data-ic-append-cheat="${idx}">${esc(wt('ic.btn_insert', 'Вставить'))}</button>
                  </div>
                  <pre class="ic-cheat-pre">${esc(b.snippet)}</pre>
                </div>
              `).join('')}
            </div>
          </aside>
        </div>
      `;

      const textarea = this.hostEl.querySelector('[data-ic-text-input]');
      textarea?.addEventListener('input', () => {
        this.text = textarea.value;
        this.errorMessage = '';
        this._updateLiveStrip();
        this._updateFooter();
      });

      this.hostEl.querySelector('[data-ic-toggle-cheat]')?.addEventListener('click', () => {
        this.showCheatsheet = !this.showCheatsheet;
        this.renderStep1Input();
      });
      this.hostEl.querySelector('[data-ic-close-cheat]')?.addEventListener('click', () => {
        this.showCheatsheet = false;
        this.renderStep1Input();
      });
      this.hostEl.querySelector('[data-ic-clear-text]')?.addEventListener('click', () => {
        this.text = '';
        this.errorMessage = '';
        if (textarea) textarea.value = '';
        this._updateLiveStrip();
        this._updateFooter();
      });
      this.hostEl.querySelector('[data-ic-insert-sample]')?.addEventListener('click', () => {
        const blocks = getCheatsheetBlocks();
        const sample = [blocks[0].snippet, blocks[1].snippet, blocks[2].snippet].join('\n\n');
        this.text = this.text.trim() ? `${this.text.trim()}\n\n${sample}` : sample;
        if (textarea) textarea.value = this.text;
        this._updateLiveStrip();
        this._updateFooter();
      });
      this.hostEl.querySelectorAll('[data-ic-append-cheat]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.getAttribute('data-ic-append-cheat'));
          const block = getCheatsheetBlocks()[idx];
          if (!block) return;
          this.text = this.text.trim() ? `${this.text.trim()}\n\n${block.snippet}` : block.snippet;
          if (textarea) textarea.value = this.text;
          this._updateLiveStrip();
          this._updateFooter();
        });
      });

      this._updateLiveStrip();
      this._updateFooter();
    }

    _updateLiveStrip() {
      const strip = this.hostEl.querySelector('[data-ic-live-strip]');
      if (!strip) return;
      const counts = countMarkers(this.text);
      const total = counts.test + counts.open_answer + counts.sequence + counts.text_errors + counts.text_choice;
      const pills = [];
      if (counts.test) pills.push(`<span class="ic-pill ic-pill--neutral">${esc(wt('ic.kind_test', 'Тест'))}: ${counts.test}</span>`);
      if (counts.text_errors) pills.push(`<span class="ic-pill ic-pill--info">${esc(wt('ic.kind_text_errors', 'Поиск ошибок в тексте'))}: ${counts.text_errors}</span>`);
      if (counts.text_choice) pills.push(`<span class="ic-pill ic-pill--neutral">${esc(wt('ic.kind_text_choice', 'Выбор утверждений'))}: ${counts.text_choice}</span>`);
      if (counts.sequence) pills.push(`<span class="ic-pill ic-pill--neutral">${esc(wt('ic.kind_sequence', 'Последовательность'))}: ${counts.sequence}</span>`);
      if (counts.open_answer) pills.push(`<span class="ic-pill ic-pill--neutral">${esc(wt('ic.kind_open_answer', 'Открытый ответ'))}: ${counts.open_answer}</span>`);

      strip.innerHTML = `
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          ${total > 0
            ? pills.join('')
            : `<span style="color:var(--color-text-secondary);">${esc(wt('ic.markers_none', 'Маркеры не обнаружены — добавьте @TEST, @CLICK_WORDS, @CLICK_TEXT, @SEQUENCE или @OPEN_ANSWER'))}</span>`}
        </div>
        <span style="color:var(--color-text-muted);">${esc(wt('ic.detected_total', 'Найдено блоков: {n}', { n: total }))}</span>
      `;
    }

    _updateFooter() {
      if (this.step === 1) {
        const hasTarget = Boolean(this.shell.selectedModuleId && this.shell.selectedTopicId);
        const canParse = Boolean(this.text.trim()) && hasTarget && !this.isLoading;
        this.shell.setFooter({
          visible: true,
          leftHtml: hasTarget
            ? `<span>${esc(wt('ic.target_summary', 'Назначение:'))} <strong style="color:var(--color-text-main)">${esc(this.shell.getTargetLabel())}</strong></span>`
            : `<span style="color:var(--color-component-pill-warning-fg)">${esc(wt('ic.select_target_required', 'Выберите модуль и тему в верхней панели'))}</span>`,
          rightHtml: `
            <button type="button" class="ic-btn" data-ic-pause-text ${!this.text.trim() ? 'disabled' : ''}>
              <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">pause_circle</span>
              <span>${esc(wt('ic.btn_pause', 'Отложить'))}</span>
            </button>
            <button type="button" class="ic-btn ic-btn--primary" data-ic-parse-text ${canParse ? '' : 'disabled'}>
              <span>${this.isLoading ? esc(wt('ic.parsing_progress', 'Разбираем…')) : esc(wt('ic.btn_parse_preview', 'Разобрать и проверить'))}</span>
              <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">arrow_forward</span>
            </button>
          `,
        });

        this.shell.footerRightEl.querySelector('[data-ic-pause-text]')?.addEventListener('click', () => this._pauseDraft());
        this.shell.footerRightEl.querySelector('[data-ic-parse-text]')?.addEventListener('click', () => this._parseText());
        return;
      }

      // Step 2 footer
      const snap = this.workbench ? this.workbench.getStateSnapshot() : { includedCount: 0, warningCount: 0, overLimit: false };
      const canSave = snap.includedCount > 0 && !snap.overLimit && !this.isLoading && Boolean(this.shell.selectedModuleId && this.shell.selectedTopicId);
      this.shell.setFooter({
        visible: true,
        leftHtml: `
          <span>${esc(wt('ic.ready_to_import', 'К импорту: {n} из {total}', { n: snap.includedCount, total: snap.total || 0 }))}</span>
          ${snap.warningCount > 0 ? `<span class="ic-pill ic-pill--warning">${esc(wt('ic.warnings_count', 'Предупреждений: {n}', { n: snap.warningCount }))}</span>` : ''}
          ${snap.overLimit ? `<span class="ic-pill ic-pill--error">${esc(wt('ic.over_limit_short', 'Превышен лимит слотов'))}</span>` : ''}
        `,
        rightHtml: `
          <button type="button" class="ic-btn" data-ic-pause-step2>
            <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">pause_circle</span>
            <span>${esc(wt('ic.btn_pause', 'Отложить'))}</span>
          </button>
          <button type="button" class="ic-btn ic-btn--primary" data-ic-execute-text ${canSave ? '' : 'disabled'}>
            <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">check</span>
            <span>${this.isLoading
              ? esc(wt('ic.saving_progress', 'Сохраняем…'))
              : esc(wt('ic.btn_import_selected', 'Импортировать выбранные ({n})', { n: snap.includedCount }))}</span>
          </button>
        `,
      });

      this.shell.footerRightEl.querySelector('[data-ic-pause-step2]')?.addEventListener('click', () => this._pauseDraft());
      this.shell.footerRightEl.querySelector('[data-ic-execute-text]')?.addEventListener('click', () => this._executeImport());
    }

    _pauseDraft() {
      const firstLine = (this.text || '').split(/\r?\n/).find((l) => l.trim().startsWith('#'));
      const title = firstLine
        ? firstLine.replace(/^#\s*/, '').trim()
        : (this.shell.getSelectedTopic()?.name || wt('ic.draft_text_default', 'Черновик текстового импорта'));
      const snap = this.workbench ? this.workbench.getStateSnapshot() : null;
      const saved = this.shell.saveTextDraft({
        id: this.draftId,
        title,
        text: this.text,
        moduleId: this.shell.selectedModuleId,
        topicId: this.shell.selectedTopicId,
        step: this.step,
        taskCount: this.parsedPayload?.tasks?.length || 0,
        parsedPayload: this.step === 2 ? this.parsedPayload : null,
        includedIndices: snap ? snap.includedIndices : null,
      });
      this.draftId = saved.id;
      this.shell.notify(wt('ic.draft_saved', 'Импорт отложен — можно продолжить с главной страницы импорта.'), 'info');
      this.shell.openHub();
    }

    async _parseText() {
      if (!this.text.trim() || !this.shell.selectedModuleId || !this.shell.selectedTopicId) return;
      this.isLoading = true;
      this.errorMessage = '';
      this._updateFooter();

      try {
        const resp = await fetch('/api/editor/import/parse', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            module_id: this.shell.selectedModuleId,
            topic_id: this.shell.selectedTopicId,
            text: this.text,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data?.ok !== true) {
          throw new Error(data?.message || data?.error || wt('ic.err_parse_failed', 'Не удалось разобрать текст.'));
        }
        const tasks = Array.isArray(data.tasks) ? data.tasks : [];
        if (!tasks.length) {
          const parseErrs = Array.isArray(data.parsing_errors) && data.parsing_errors.length
            ? data.parsing_errors.map((e) => (typeof e === 'string' ? e : e.message || JSON.stringify(e))).join('; ')
            : wt('ic.err_no_tasks_found', 'В тексте не найдено ни одного распознанного задания. Проверьте маркеры (@TEST, @CLICK_WORDS, @CLICK_TEXT, @SEQUENCE, @OPEN_ANSWER).');
          this.errorMessage = parseErrs;
          this.isLoading = false;
          this.renderStep1Input();
          return;
        }
        this.parsedPayload = data;
        this.initialIncluded = null;
        this.step = 2;
        this.isLoading = false;
        this.renderStep2Acceptance();
      } catch (err) {
        this.errorMessage = err?.message || wt('ic.err_parse_failed', 'Не удалось разобрать текст.');
        this.isLoading = false;
        this.renderStep1Input();
      }
    }

    renderStep2Acceptance() {
      this.shell.setSubbar({
        visible: true,
        title: wt('ic.card_text_title', 'Задания из текста'),
        backLabel: wt('ic.back_to_text', 'К тексту'),
        onBack: () => {
          this.step = 1;
          this.renderStep1Input();
        },
        steps: [
          wt('ic.step_text_input', 'Ввод текста'),
          wt('ic.step_acceptance', 'Проверка и приёмка'),
        ],
        activeStep: 1,
        showTarget: true,
        onTargetChange: () => this._updateFooter(),
      });

      this.hostEl.innerHTML = `<div style="flex:1;min-height:0;display:flex;flex-direction:column;" data-ic-wb-host></div>`;
      const wbHost = this.hostEl.querySelector('[data-ic-wb-host]');
      this.workbench = new global.ImportTaskAcceptanceWorkbench(wbHost, {
        onChange: () => this._updateFooter(),
      });
      this.workbench.setData({
        tasks: this.parsedPayload?.tasks || [],
        workspaceLimits: this.parsedPayload?.workspace_limits || null,
        isArchive: false,
        allowPause: true,
        initialIncluded: this.initialIncluded,
      });
      this.workbench.attachKeyboard();
      this._updateFooter();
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
            import_context: { source: 'import_center_text' },
            idempotency_key: `ic_text_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data?.ok !== true) {
          throw new Error(data?.message || data?.error || wt('ic.err_import_failed', 'Не удалось сохранить задания.'));
        }

        if (this.draftId) {
          this.shell.deleteTextDraft(this.draftId);
          this.draftId = null;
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

  global.ImportFlowTasksText = {
    create(shell, hostEl, options) {
      return new TextTasksFlow(shell, hostEl, options);
    },
  };
})(window);
