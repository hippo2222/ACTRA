/**
 * ACTRA Import Center — Flow 2: Задания из архива (.zip)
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

  class ZipTasksFlow {
    constructor(shell, hostEl) {
      this.shell = shell;
      this.hostEl = hostEl;
      this.step = 1;
      this.file = null;
      this.cacheId = '';
      this.report = null;
      this.conflictResolution = 'skip';
      this.overrideTarget = false;
      this.overrideModuleId = shell.selectedModuleId || '';
      this.overrideTopicId = shell.selectedTopicId || '';
      this.errorMessage = '';
      this.isLoading = false;
      this.progress = null;
      this.workbench = null;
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
      this._discardCacheSilently();
    }

    _discardCacheSilently() {
      if (!this.cacheId) return;
      const id = this.cacheId;
      this.cacheId = '';
      fetch('/api/editor/import/discard-cache', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cache_id: id }),
      }).catch(() => {});
    }

    render() {
      if (this.step === 2 && this.report) {
        this.renderStep2Acceptance();
      } else {
        this.renderStep1Upload();
      }
    }

    renderStep1Upload() {
      if (this.workbench) {
        this.workbench.detachKeyboard();
        this.workbench = null;
      }

      this.shell.setSubbar({
        visible: true,
        title: wt('ic.card_zip_title', 'Задания из архива'),
        backLabel: wt('ic.back_hub', 'К выбору источника'),
        onBack: () => this.shell.openHub(),
        steps: [
          wt('ic.step_zip_upload', 'Загрузка архива'),
          wt('ic.step_acceptance', 'Проверка и приёмка'),
        ],
        activeStep: 0,
      });

      const mod = this.shell.catalogModules.find((m) => m.id === this.overrideModuleId) || this.shell.catalogModules[0] || null;
      const topics = Array.isArray(mod?.topics) ? mod.topics : [];
      if (mod && !this.overrideModuleId) this.overrideModuleId = mod.id;
      if (topics.length && !topics.some((t) => t.id === this.overrideTopicId)) {
        this.overrideTopicId = topics[0].id;
      }

      this.hostEl.innerHTML = `
        <div class="ic-scroll-wrap">
          <div class="ic-narrow">
            ${this.errorMessage ? `
              <div class="ic-alert ic-alert--error">
                <span class="material-symbols-outlined" style="font-size:16px;flex-shrink:0" aria-hidden="true">error</span>
                <span>${esc(this.errorMessage)}</span>
              </div>
            ` : ''}

            <div class="ic-dropzone" data-ic-zip-drop tabindex="0" role="button" aria-label="${esc(wt('ic.zip_drop_title', 'Перетащите ZIP-архив или выберите файл'))}">
              <span class="material-symbols-outlined" style="font-size:34px;color:var(--color-primary)" aria-hidden="true">folder_zip</span>
              <strong style="font-size:14.5px;">${this.file ? esc(this.file.name) : esc(wt('ic.zip_drop_title', 'Перетащите ZIP-архив или выберите файл'))}</strong>
              <span style="font-size:12.5px;color:var(--color-text-secondary);">
                ${this.file
                  ? esc(wt('ic.file_selected_size', 'Размер: {mb} МБ · нажмите, чтобы выбрать другой', { mb: (this.file.size / (1024 * 1024)).toFixed(2) }))
                  : esc(wt('ic.zip_drop_sub', 'Поддерживаются экспортированные архивы заданий ACTRA до 200 МБ, включая изображения.'))}
              </span>
              <input type="file" accept=".zip,application/zip" data-ic-zip-input style="display:none" />
            </div>

            <div class="ic-card" style="display:flex;flex-direction:column;gap:12px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                <div>
                  <div style="font-size:13px;font-weight:700;">${esc(wt('ic.zip_conflict_heading', 'Если задание с таким ID уже существует'))}</div>
                  <div style="font-size:12px;color:var(--color-text-secondary);margin-top:2px;">${esc(wt('ic.zip_conflict_hint', 'Правило можно будет уточнить для каждого задания на шаге приёмки.'))}</div>
                </div>
                <select class="ic-select" data-ic-zip-conflict>
                  <option value="skip" ${this.conflictResolution === 'skip' ? 'selected' : ''}>${esc(wt('ic.conflict_skip', 'Пропускать существующие'))}</option>
                  <option value="overwrite" ${this.conflictResolution === 'overwrite' ? 'selected' : ''}>${esc(wt('ic.conflict_replace', 'Заменять существующие'))}</option>
                  <option value="new_id" ${this.conflictResolution === 'new_id' ? 'selected' : ''}>${esc(wt('ic.conflict_new_id', 'Создавать копию с новым ID'))}</option>
                </select>
              </div>

              <div style="border-top:1px solid var(--color-border-normal,var(--color-border-subtle));padding-top:12px;">
                <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;font-weight:600;">
                  <input type="checkbox" data-ic-zip-override ${this.overrideTarget ? 'checked' : ''} />
                  <span>${esc(wt('ic.zip_override_label', 'Поместить все задания в конкретный модуль и тему вместо структуры архива'))}</span>
                </label>
                ${this.overrideTarget && this.shell.catalogModules.length ? `
                  <div style="display:flex;gap:10px;margin-top:10px;flex-wrap:wrap;">
                    <select class="ic-select" data-ic-zip-mod style="flex:1;min-width:180px;">
                      ${this.shell.catalogModules.map((m) => `<option value="${esc(m.id)}" ${m.id === this.overrideModuleId ? 'selected' : ''}>${esc(m.name || m.id)}</option>`).join('')}
                    </select>
                    <select class="ic-select" data-ic-zip-topic style="flex:1;min-width:180px;">
                      ${topics.map((t) => `<option value="${esc(t.id)}" ${t.id === this.overrideTopicId ? 'selected' : ''}>${esc(t.name || t.id)}</option>`).join('')}
                    </select>
                  </div>
                ` : ''}
              </div>
            </div>
          </div>
        </div>
      `;

      const drop = this.hostEl.querySelector('[data-ic-zip-drop]');
      const input = this.hostEl.querySelector('[data-ic-zip-input]');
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

      this.hostEl.querySelector('[data-ic-zip-conflict]')?.addEventListener('change', (e) => {
        this.conflictResolution = e.target.value;
      });
      this.hostEl.querySelector('[data-ic-zip-override]')?.addEventListener('change', (e) => {
        this.overrideTarget = e.target.checked;
        this.renderStep1Upload();
      });
      this.hostEl.querySelector('[data-ic-zip-mod]')?.addEventListener('change', (e) => {
        this.overrideModuleId = e.target.value;
        const m = this.shell.catalogModules.find((x) => x.id === this.overrideModuleId);
        this.overrideTopicId = m?.topics?.[0]?.id || '';
        this.renderStep1Upload();
      });
      this.hostEl.querySelector('[data-ic-zip-topic]')?.addEventListener('change', (e) => {
        this.overrideTopicId = e.target.value;
      });

      this._updateFooter();
    }

    _updateFooter() {
      if (this.step === 1) {
        this.shell.setFooter({
          visible: true,
          leftHtml: this.file
            ? `<span>${esc(wt('ic.file_ready', 'Выбран файл:'))} <strong style="color:var(--color-text-main)">${esc(this.file.name)}</strong></span>`
            : `<span>${esc(wt('ic.zip_choose_hint', 'Выберите ZIP-архив для проверки содержимого'))}</span>`,
          rightHtml: `
            <button type="button" class="ic-btn ic-btn--primary" data-ic-zip-check ${(!this.file || this.isLoading) ? 'disabled' : ''}>
              <span>${this.isLoading ? esc(wt('ic.checking_archive', 'Проверяем архив…')) : esc(wt('ic.btn_check_archive', 'Проверить архив'))}</span>
              <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">arrow_forward</span>
            </button>
          `,
        });
        this.shell.footerRightEl.querySelector('[data-ic-zip-check]')?.addEventListener('click', () => this._checkArchive());
        return;
      }

      const snap = this.workbench ? this.workbench.getStateSnapshot() : { includedCount: 0, total: 0, warningCount: 0, overLimit: false };
      const canConfirm = snap.includedCount > 0 && !snap.overLimit && !this.isLoading;
      const progressText = this.progress
        ? wt('ic.importing_progress_n', 'Импорт: {cur} из {tot}…', { cur: this.progress.current || 0, tot: this.progress.total || snap.includedCount })
        : '';

      this.shell.setFooter({
        visible: true,
        leftHtml: this.isLoading && progressText
          ? `<span>${esc(progressText)}</span>`
          : `
            <span>${esc(wt('ic.ready_to_import', 'К импорту: {n} из {total}', { n: snap.includedCount, total: snap.total }))}</span>
            ${snap.warningCount > 0 ? `<span class="ic-pill ic-pill--warning">${esc(wt('ic.warnings_count', 'Предупреждений: {n}', { n: snap.warningCount }))}</span>` : ''}
            ${snap.overLimit ? `<span class="ic-pill ic-pill--error">${esc(wt('ic.over_limit_short', 'Превышен лимит слотов'))}</span>` : ''}
          `,
        rightHtml: `
          <button type="button" class="ic-btn ic-btn--primary" data-ic-zip-confirm ${canConfirm ? '' : 'disabled'}>
            <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">check</span>
            <span>${this.isLoading
              ? esc(wt('ic.saving_progress', 'Сохраняем…'))
              : esc(wt('ic.btn_import_selected', 'Импортировать выбранные ({n})', { n: snap.includedCount }))}</span>
          </button>
        `,
      });
      this.shell.footerRightEl.querySelector('[data-ic-zip-confirm]')?.addEventListener('click', () => this._confirmImport());
    }

    async _checkArchive() {
      if (!this.file || this.isLoading) return;
      this.isLoading = true;
      this.errorMessage = '';
      this._updateFooter();

      try {
        const fd = new FormData();
        fd.append('file', this.file);
        const resp = await fetch('/api/editor/import/check', {
          method: 'POST',
          credentials: 'same-origin',
          body: fd,
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data?.ok === false) {
          throw new Error(data?.message || data?.error || wt('ic.err_archive_check', 'Не удалось проверить ZIP-архив.'));
        }
        this.cacheId = data.cache_id || '';
        this.report = data;
        this.initialTaskNames = (Array.isArray(data.tasks) ? data.tasks : []).map((t) => String(t?.name || '').trim());
        this.step = 2;
        this.isLoading = false;
        this.renderStep2Acceptance();
      } catch (err) {
        this.errorMessage = err?.message || wt('ic.err_archive_check', 'Не удалось проверить ZIP-архив.');
        this.isLoading = false;
        this.renderStep1Upload();
      }
    }

    renderStep2Acceptance() {
      this.shell.setSubbar({
        visible: true,
        title: wt('ic.card_zip_title', 'Задания из архива'),
        backLabel: wt('ic.back_to_archive', 'Другой архив'),
        onBack: () => {
          this._discardCacheSilently();
          this.step = 1;
          this.renderStep1Upload();
        },
        steps: [
          wt('ic.step_zip_upload', 'Загрузка архива'),
          wt('ic.step_acceptance', 'Проверка и приёмка'),
        ],
        activeStep: 1,
        rightHtml: this.file ? `<span class="ic-pill ic-pill--neutral ic-truncate" style="max-width:240px;" title="${esc(this.file.name)}">${esc(this.file.name)}</span>` : '',
      });

      this.hostEl.innerHTML = `<div style="flex:1;min-height:0;display:flex;flex-direction:column;" data-ic-wb-host></div>`;
      const wbHost = this.hostEl.querySelector('[data-ic-wb-host]');
      this.workbench = new global.ImportTaskAcceptanceWorkbench(wbHost, {
        onChange: () => this._updateFooter(),
      });
      this.workbench.setData({
        tasks: this.report?.tasks || [],
        workspaceLimits: this.report?.workspace_limits || null,
        isArchive: true,
        allowPause: false,
        conflictResolution: this.conflictResolution,
      });
      this.workbench.attachKeyboard();
      this._updateFooter();
    }

    async _confirmImport() {
      if (!this.workbench || this.isLoading) return;
      const snap = this.workbench.getStateSnapshot();
      if (!snap.includedCount) return;

      const allTasks = this.report?.tasks || [];
      const includedSet = new Set(snap.includedIndices);
      const excluded = [];
      const titleOverrides = {};
      allTasks.forEach((task, idx) => {
        if (!includedSet.has(idx)) {
          excluded.push(idx);
          return;
        }
        const curName = String(task?.name || '').trim();
        const origName = Array.isArray(this.initialTaskNames) ? String(this.initialTaskNames[idx] || '').trim() : '';
        if (curName && curName !== origName) {
          titleOverrides[String(idx)] = curName;
        }
      });

      this.isLoading = true;
      this.progress = { current: 0, total: snap.includedCount };
      this._updateFooter();

      try {
        const fd = new FormData();
        if (this.cacheId) {
          fd.append('cache_id', this.cacheId);
        } else if (this.file) {
          fd.append('file', this.file);
        }
        fd.append('conflict_resolution', snap.conflictResolution || this.conflictResolution);
        fd.append('skip_errors', 'true');
        fd.append('per_task_conflict', JSON.stringify(snap.perTaskConflict || {}));
        fd.append('excluded_tasks', JSON.stringify(excluded));
        if (Object.keys(titleOverrides).length) {
          fd.append('task_title_overrides', JSON.stringify(titleOverrides));
        }
        fd.append('idempotency_key', `ic_zip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
        if (this.overrideTarget && this.overrideModuleId && this.overrideTopicId) {
          fd.append('target_module_id', this.overrideModuleId);
          fd.append('target_topic_id', this.overrideTopicId);
        }

        const resp = await fetch('/api/editor/import/confirm', {
          method: 'POST',
          credentials: 'same-origin',
          body: fd,
        });
        const result = await this.shell.readNdjsonStream(resp, (p) => {
          this.progress = p;
          this._updateFooter();
        });

        if (result?.ok === false) {
          throw new Error(result?.message || result?.error || wt('ic.err_import_failed', 'Не удалось импортировать архив.'));
        }

        this.cacheId = '';
        this.isLoading = false;
        this.destroy();

        const importedCount = Number(result?.imported ?? result?.imported_count ?? snap.includedCount);
        const skippedCount = Number(result?.skipped ?? 0);
        const editorHref = (this.overrideTarget && this.overrideModuleId && this.overrideTopicId)
          ? `/editor?module=${encodeURIComponent(this.overrideModuleId)}&topic=${encodeURIComponent(this.overrideTopicId)}`
          : '/editor';

        const stats = [
          { label: wt('ic.stat_imported_tasks', 'Импортировано: {n}', { n: importedCount }), tone: 'success' },
        ];
        if (skippedCount > 0) {
          stats.push({ label: wt('ic.stat_skipped', 'Пропущено: {n}', { n: skippedCount }), tone: 'neutral' });
        }

        this.shell.renderSuccessScreen({
          title: wt('ic.success_zip_title', 'Архив заданий импортирован'),
          subtitle: wt('ic.success_zip_sub', 'Задания и приложенные изображения сохранены в рабочем пространстве.'),
          stats,
          primaryAction: {
            label: wt('ic.btn_open_editor', 'Перейти в Редактор'),
            href: editorHref,
          },
        });
      } catch (err) {
        this.isLoading = false;
        this.progress = null;
        this.shell.notify(err?.message || wt('ic.err_import_failed', 'Не удалось импортировать архив.'), 'error');
        this._updateFooter();
      }
    }
  }

  global.ImportFlowTasksZip = {
    create(shell, hostEl, options) {
      return new ZipTasksFlow(shell, hostEl, options);
    },
  };
})(window);
