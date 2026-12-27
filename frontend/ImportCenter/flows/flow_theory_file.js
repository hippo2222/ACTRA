/**
 * ACTRA Import Center — Flow 3: Теория из файла (.md, .docx, .html, .txt, .zip)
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

  function deltaToPlainText(delta) {
    const ops = Array.isArray(delta?.ops) ? delta.ops : [];
    return ops
      .map((op) => (typeof op?.insert === 'string' ? op.insert : ''))
      .join('')
      .trim();
  }

  class TheoryFileFlow {
    constructor(shell, hostEl) {
      this.shell = shell;
      this.hostEl = hostEl;
      this.step = 1;
      this.file = null;
      this.extractTitle = true;
      this.preview = null;
      this.title = '';
      this.bindToTopic = false;
      this.bindModuleId = shell.selectedModuleId || '';
      this.bindTopicId = shell.selectedTopicId || '';
      this.errorMessage = '';
      this.isLoading = false;
    }

    start() {
      this.render();
    }

    rerender() {
      this.render();
    }

    destroy() {}

    render() {
      if (this.step === 2 && this.preview) {
        this.renderStep2Preview();
      } else {
        this.renderStep1Upload();
      }
    }

    renderStep1Upload() {
      this.shell.setSubbar({
        visible: true,
        title: wt('ic.card_theory_title', 'Теория из файла'),
        backLabel: wt('ic.back_hub', 'К выбору источника'),
        onBack: () => this.shell.openHub(),
        steps: [
          wt('ic.step_theory_upload', 'Выбор файла'),
          wt('ic.step_theory_preview', 'Предпросмотр и сохранение'),
        ],
        activeStep: 0,
      });

      this.hostEl.innerHTML = `
        <div class="ic-scroll-wrap">
          <div class="ic-narrow">
            ${this.errorMessage ? `
              <div class="ic-alert ic-alert--error">
                <span class="material-symbols-outlined" style="font-size:16px;flex-shrink:0" aria-hidden="true">error</span>
                <span>${esc(this.errorMessage)}</span>
              </div>
            ` : ''}

            <div class="ic-dropzone" data-ic-th-drop tabindex="0" role="button" aria-label="${esc(wt('ic.theory_drop_title', 'Перетащите файл конспекта или выберите на диске'))}">
              <span class="material-symbols-outlined" style="font-size:34px;color:var(--color-primary)" aria-hidden="true">description</span>
              <strong style="font-size:14.5px;">${this.file ? esc(this.file.name) : esc(wt('ic.theory_drop_title', 'Перетащите файл конспекта или выберите на диске'))}</strong>
              <span style="font-size:12.5px;color:var(--color-text-secondary);">
                ${this.file
                  ? esc(wt('ic.file_selected_kb', 'Размер: {kb} КБ · нажмите, чтобы выбрать другой', { kb: Math.max(1, Math.round(this.file.size / 1024)) }))
                  : esc(wt('ic.theory_drop_sub', 'Поддерживаются Markdown (.md), Word (.docx), HTML, TXT и ZIP-архивы с картинками.'))}
              </span>
              <input type="file" accept=".md,.markdown,.docx,.html,.htm,.txt,.zip" data-ic-th-input style="display:none" />
            </div>

            <div class="ic-card">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;font-weight:600;">
                <input type="checkbox" data-ic-th-h1 ${this.extractTitle ? 'checked' : ''} />
                <span>${esc(wt('ic.theory_extract_h1', 'Использовать первый заголовок (H1) документа как название теории'))}</span>
              </label>
            </div>
          </div>
        </div>
      `;

      const drop = this.hostEl.querySelector('[data-ic-th-drop]');
      const input = this.hostEl.querySelector('[data-ic-th-input]');
      drop?.addEventListener('click', () => input?.click());
      drop?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          input?.click();
        }
      });
      drop?.addEventListener('dragover', (e) => {
        e.preventDefault();
        drop.classList.add('is-dragover');
      });
      drop?.addEventListener('dragleave', () => drop.classList.remove('is-dragover'));
      drop?.addEventListener('drop', (e) => {
        e.preventDefault();
        drop.classList.remove('is-dragover');
        const f = e.dataTransfer?.files?.[0];
        if (f) {
          this.file = f;
          this.errorMessage = '';
          this.renderStep1Upload();
        }
      });
      input?.addEventListener('change', () => {
        const f = input.files?.[0];
        input.value = '';
        if (f) {
          this.file = f;
          this.errorMessage = '';
          this.renderStep1Upload();
        }
      });
      this.hostEl.querySelector('[data-ic-th-h1]')?.addEventListener('change', (e) => {
        this.extractTitle = e.target.checked;
      });

      this._updateFooter();
    }

    _updateFooter() {
      if (this.step === 1) {
        this.shell.setFooter({
          visible: true,
          leftHtml: this.file
            ? `<span>${esc(wt('ic.file_ready', 'Выбран файл:'))} <strong style="color:var(--color-text-main)">${esc(this.file.name)}</strong></span>`
            : `<span>${esc(wt('ic.theory_choose_hint', 'Выберите файл документа для предпросмотра'))}</span>`,
          rightHtml: `
            <button type="button" class="ic-btn ic-btn--primary" data-ic-th-preview ${(!this.file || this.isLoading) ? 'disabled' : ''}>
              <span>${this.isLoading ? esc(wt('ic.loading_preview', 'Готовим предпросмотр…')) : esc(wt('ic.btn_preview_doc', 'Показать предпросмотр'))}</span>
              <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">arrow_forward</span>
            </button>
          `,
        });
        this.shell.footerRightEl.querySelector('[data-ic-th-preview]')?.addEventListener('click', () => this._loadPreview());
        return;
      }

      const canCommit = Boolean(this.title.trim()) && !this.isLoading;
      this.shell.setFooter({
        visible: true,
        leftHtml: `<span>${esc(wt('ic.theory_footer_ready', 'Документ проверен и готов к добавлению в Центр теории.'))}</span>`,
        rightHtml: `
          <button type="button" class="ic-btn" data-ic-th-commit-studio ${canCommit ? '' : 'disabled'}>
            <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">auto_awesome</span>
            <span>${esc(wt('ic.btn_theory_and_tasks', 'Импортировать и создать задания'))}</span>
          </button>
          <button type="button" class="ic-btn ic-btn--primary" data-ic-th-commit ${canCommit ? '' : 'disabled'}>
            <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">check</span>
            <span>${this.isLoading ? esc(wt('ic.saving_progress', 'Сохраняем…')) : esc(wt('ic.btn_import_theory', 'Импортировать теорию'))}</span>
          </button>
        `,
      });
      this.shell.footerRightEl.querySelector('[data-ic-th-commit]')?.addEventListener('click', () => this._commitTheory(false));
      this.shell.footerRightEl.querySelector('[data-ic-th-commit-studio]')?.addEventListener('click', () => this._commitTheory(true));
    }

    async _loadPreview() {
      if (!this.file || this.isLoading) return;
      this.isLoading = true;
      this.errorMessage = '';
      this._updateFooter();

      try {
        const fd = new FormData();
        fd.append('file', this.file);
        fd.append('extract_title', this.extractTitle ? 'true' : 'false');
        const resp = await fetch('/api/theories/import/preview', {
          method: 'POST',
          credentials: 'same-origin',
          body: fd,
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data?.ok !== true) {
          const msg = (data?.message_key ? wt(data.message_key, data.message || data.error, data.message_params) : null)
            || data?.message || data?.error || wt('ic.err_theory_preview', 'Не удалось разобрать файл теории.');
          throw new Error(msg);
        }
        this.preview = data;
        this.title = String(data.suggested_title || this.file.name.replace(/\.[^.]+$/, '')).trim();
        this.step = 2;
        this.isLoading = false;
        this.renderStep2Preview();
      } catch (err) {
        this.errorMessage = err?.message || wt('ic.err_theory_preview', 'Не удалось разобрать файл теории.');
        this.isLoading = false;
        this.renderStep1Upload();
      }
    }

    renderStep2Preview() {
      this.shell.setSubbar({
        visible: true,
        title: wt('ic.card_theory_title', 'Теория из файла'),
        backLabel: wt('ic.back_to_file', 'Другой файл'),
        onBack: () => {
          this.step = 1;
          this.renderStep1Upload();
        },
        steps: [
          wt('ic.step_theory_upload', 'Выбор файла'),
          wt('ic.step_theory_preview', 'Предпросмотр и сохранение'),
        ],
        activeStep: 1,
      });

      const stats = this.preview?.stats || {};
      const warnings = Array.isArray(this.preview?.warnings) ? this.preview.warnings : [];
      const mod = this.shell.catalogModules.find((m) => m.id === this.bindModuleId) || this.shell.catalogModules[0] || null;
      const topics = Array.isArray(mod?.topics) ? mod.topics : [];
      if (mod && !this.bindModuleId) this.bindModuleId = mod.id;
      if (topics.length && !topics.some((t) => t.id === this.bindTopicId)) {
        this.bindTopicId = topics[0].id;
      }

      const renderedDocHtml = (global.TheoryDeltaEngine && typeof global.TheoryDeltaEngine.renderDeltaToHtml === 'function')
        ? global.TheoryDeltaEngine.renderDeltaToHtml(this.preview?.delta || { ops: [] }, { mode: 'viewer' })
        : `<pre style="white-space:pre-wrap;font-family:inherit;">${esc(deltaToPlainText(this.preview?.delta))}</pre>`;
      const imagesCount = Number(stats.images_found ?? stats.images ?? (Array.isArray(this.preview?.embedded_images) ? this.preview.embedded_images.length : 0));
      const codeBlocksCount = Number(stats.code_blocks || 0);
      const calloutsCount = Number(stats.callouts || 0);

      this.hostEl.innerHTML = `
        <div class="ic-theory-grid">
          <aside class="ic-theory-side">
            <div>
              <div class="ic-rail-label">${esc(wt('ic.theory_title_label', 'Название теории'))}</div>
              <input type="text" class="ic-input" data-ic-th-title value="${esc(this.title)}" style="width:100%;" />
            </div>

            <div class="ic-rail-box">
              <div class="ic-rail-label" style="margin-bottom:2px;">${esc(wt('ic.theory_stats_label', 'Состав документа'))}</div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;">
                <span class="ic-pill ic-pill--neutral">${esc(wt('ic.stat_words', 'Слов: {n}', { n: Number(stats.words || 0) }))}</span>
                ${imagesCount > 0 ? `<span class="ic-pill ic-pill--info">${esc(wt('ic.stat_images', 'Изображений: {n}', { n: imagesCount }))}</span>` : ''}
                ${Number(stats.tables || 0) > 0 ? `<span class="ic-pill ic-pill--neutral">${esc(wt('ic.stat_tables', 'Таблиц: {n}', { n: stats.tables }))}</span>` : ''}
                ${codeBlocksCount > 0 ? `<span class="ic-pill ic-pill--neutral">${esc(wt('ic.stat_code_blocks', 'Блоков кода: {n}', { n: codeBlocksCount }))}</span>` : ''}
                ${calloutsCount > 0 ? `<span class="ic-pill ic-pill--neutral">${esc(wt('ic.stat_callouts', 'Врезок: {n}', { n: calloutsCount }))}</span>` : ''}
              </div>
            </div>

            ${this.shell.catalogModules.length ? `
              <div class="ic-rail-box">
                <label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-size:12px;font-weight:600;">
                  <input type="checkbox" data-ic-th-bind ${this.bindToTopic ? 'checked' : ''} style="margin-top:2px;" />
                  <span>${esc(wt('ic.theory_bind_topic', 'Сразу привязать к теме в Редакторе'))}</span>
                </label>
                ${this.bindToTopic ? `
                  <div style="display:flex;flex-direction:column;gap:6px;margin-top:8px;">
                    <select class="ic-select ic-select--sm" data-ic-th-mod>
                      ${this.shell.catalogModules.map((m) => `<option value="${esc(m.id)}" ${m.id === this.bindModuleId ? 'selected' : ''}>${esc(m.name || m.id)}</option>`).join('')}
                    </select>
                    <select class="ic-select ic-select--sm" data-ic-th-topic>
                      ${topics.map((t) => `<option value="${esc(t.id)}" ${t.id === this.bindTopicId ? 'selected' : ''}>${esc(t.name || t.id)}</option>`).join('')}
                    </select>
                  </div>
                ` : ''}
              </div>
            ` : ''}

            ${warnings.length ? `
              <div class="ic-alert ic-alert--warning" style="flex-direction:column;">
                <strong>${esc(wt('ic.theory_warnings_heading', 'Обратите внимание'))}</strong>
                <ul style="margin:4px 0 0 16px;padding:0;">
                  ${warnings.map((w) => {
                    const msg = typeof w === 'string'
                      ? w
                      : (w.message_key ? wt(w.message_key, w.message || w.code || '', w.message_params) : (w.message || w.code || ''));
                    return `<li>${esc(msg)}</li>`;
                  }).join('')}
                </ul>
              </div>
            ` : ''}
          </aside>

          <section class="ic-theory-doc-pane">
            <div class="ic-card" style="max-width:820px;margin:0 auto;">
              <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:var(--color-text-secondary);margin-bottom:8px;">
                ${esc(wt('ic.theory_preview_badge', 'Предпросмотр документа'))}
              </div>
              <h2 style="margin:0 0 14px;font-size:20px;font-weight:800;">${esc(this.title)}</h2>
              <div class="theory-rendered-view text-sm leading-relaxed space-y-2">${renderedDocHtml}</div>
            </div>
          </section>
        </div>
      `;

      const titleInput = this.hostEl.querySelector('[data-ic-th-title]');
      titleInput?.addEventListener('input', () => {
        this.title = titleInput.value;
        const h2 = this.hostEl.querySelector('.ic-theory-doc-pane h2');
        if (h2) h2.textContent = this.title;
        this._updateFooter();
      });

      this.hostEl.querySelector('[data-ic-th-bind]')?.addEventListener('change', (e) => {
        this.bindToTopic = e.target.checked;
        this.renderStep2Preview();
      });
      this.hostEl.querySelector('[data-ic-th-mod]')?.addEventListener('change', (e) => {
        this.bindModuleId = e.target.value;
        const m = this.shell.catalogModules.find((x) => x.id === this.bindModuleId);
        this.bindTopicId = m?.topics?.[0]?.id || '';
        this.renderStep2Preview();
      });
      this.hostEl.querySelector('[data-ic-th-topic]')?.addEventListener('change', (e) => {
        this.bindTopicId = e.target.value;
      });

      this._updateFooter();
    }

    async _commitTheory(continueToStudio) {
      if (!this.file || !this.title.trim() || this.isLoading) return;
      this.isLoading = true;
      this._updateFooter();

      try {
        const fd = new FormData();
        fd.append('file', this.file);
        fd.append('mode', 'new');
        fd.append('title', this.title.trim());
        fd.append('extract_title', this.extractTitle ? 'true' : 'false');

        const resp = await fetch('/api/theories/import/commit', {
          method: 'POST',
          credentials: 'same-origin',
          body: fd,
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data?.ok !== true) {
          const msg = (data?.message_key ? wt(data.message_key, data.message || data.error, data.message_params) : null)
            || data?.message || data?.error || wt('ic.err_theory_commit', 'Не удалось сохранить теорию.');
          throw new Error(msg);
        }

        const createdId = String(data?.item?.id || '').trim();
        let linked = false;
        if (createdId && this.bindToTopic && this.bindModuleId && this.bindTopicId) {
          try {
            const linkResp = await fetch(
              `/api/editor/topic/${encodeURIComponent(this.bindModuleId)}/${encodeURIComponent(this.bindTopicId)}/theory-link`,
              {
                method: 'PUT',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ theory_link: { theory_id: createdId } }),
              }
            );
            linked = linkResp.ok;
          } catch (_) {
            linked = false;
          }
        }

        this.isLoading = false;

        if (continueToStudio) {
          const plain = deltaToPlainText(this.preview?.delta);
          if (this.bindToTopic && this.bindModuleId && this.bindTopicId) {
            this.shell.selectedModuleId = this.bindModuleId;
            this.shell.selectedTopicId = this.bindTopicId;
          }
          this.shell.notify(wt('ic.theory_saved_opening_studio', 'Теория сохранена. Переходим к созданию заданий.'), 'success');
          this.shell.openFlow('studio', {
            initialTitle: this.title.trim(),
            materialText: plain,
          });
          return;
        }

        const stats = [
          { label: wt('ic.stat_words', 'Слов: {n}', { n: Number(data?.stats?.words || this.preview?.stats?.words || 0) }), tone: 'success' },
        ];
        if (linked) {
          stats.push({ label: wt('ic.stat_topic_linked', 'Привязано к теме'), tone: 'info' });
        }

        this.shell.renderSuccessScreen({
          title: wt('ic.success_theory_title', 'Теория импортирована'),
          subtitle: wt('ic.success_theory_sub', '«{title}» добавлена в Центр теории.', { title: this.title.trim() }),
          stats,
          primaryAction: createdId
            ? {
                label: wt('ic.btn_open_theory_editor', 'Открыть в Редакторе теории'),
                href: `/editor/Theory_Editor.html?theory_id=${encodeURIComponent(createdId)}`,
              }
            : {
                label: wt('ic.btn_open_theory_center', 'Открыть Центр теории'),
                href: '/theory-center',
              },
          secondaryAction: {
            label: wt('ic.btn_create_tasks_from_theory', 'Создать задания по этой теории'),
            onClick: () => {
              this.shell.openFlow('studio', {
                initialTitle: this.title.trim(),
                materialText: deltaToPlainText(this.preview?.delta),
              });
            },
          },
        });
      } catch (err) {
        this.isLoading = false;
        this.shell.notify(err?.message || wt('ic.err_theory_commit', 'Не удалось сохранить теорию.'), 'error');
        this._updateFooter();
      }
    }
  }

  global.ImportFlowTheoryFile = {
    create(shell, hostEl, options) {
      return new TheoryFileFlow(shell, hostEl, options);
    },
  };
})(window);
