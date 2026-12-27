/**
 * ACTRA Import Center — Flow 5: Импорт комплекса (по коду доступа или из ZIP-архива)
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

  function formatCatalogError(data, fallback) {
    const code = String(data?.error || '').trim().toLowerCase();
    const map = {
      catalog_access_code_not_found: wt('ic.err_code_not_found', 'Комплекс по этому коду не найден. Проверьте код доступа.'),
      catalog_access_code_required: wt('ic.err_code_required', 'Введите код доступа.'),
      catalog_item_already_in_library: wt('ic.err_complex_already_in_library', 'Этот комплекс уже есть в вашей библиотеке.'),
      catalog_item_not_found: wt('ic.err_code_not_found', 'Комплекс по этому коду не найден. Проверьте код доступа.'),
      workspace_limit_reached: wt('ic.err_complex_limit_reached', 'Достигнут лимит комплексов для текущего тарифа.'),
      guest_cannot_import: wt('ic.err_guest_cannot_import', 'Для импорта нужно войти в аккаунт.'),
    };
    if (code && map[code]) return map[code];
    return data?.message || data?.error || fallback;
  }

  class ComplexImportFlow {
    constructor(shell, hostEl) {
      this.shell = shell;
      this.hostEl = hostEl;
      this.mode = 'code'; // 'code' | 'zip'
      this.accessCode = '';
      this.resolvedItem = null;

      this.zipFile = null;
      this.zipReport = null;
      this.zipCacheId = '';
      this.complexConflict = 'new_id';
      this.taskConflict = 'skip';
      this.theoryConflict = 'reuse_if_same_hash';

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
      this.shell.setSubbar({
        visible: true,
        title: wt('ic.card_complex_title', 'Импорт комплекса'),
        backLabel: wt('ic.back_hub', 'К выбору источника'),
        onBack: () => this.shell.openHub(),
        rightHtml: `
          <div class="ic-seg" role="tablist" aria-label="${esc(wt('ic.complex_mode_aria', 'Способ импорта комплекса'))}">
            <button type="button" class="${this.mode === 'code' ? 'is-active' : ''}" data-ic-cx-mode="code" role="tab" aria-selected="${this.mode === 'code' ? 'true' : 'false'}">
              ${esc(wt('ic.complex_tab_code', 'По коду доступа'))}
            </button>
            <button type="button" class="${this.mode === 'zip' ? 'is-active' : ''}" data-ic-cx-mode="zip" role="tab" aria-selected="${this.mode === 'zip' ? 'true' : 'false'}">
              ${esc(wt('ic.complex_tab_zip', 'Из ZIP-архива'))}
            </button>
          </div>
        `,
      });

      this.shell.subbarRightEl.querySelectorAll('[data-ic-cx-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.mode = btn.getAttribute('data-ic-cx-mode');
          this.errorMessage = '';
          this.render();
        });
      });

      if (this.mode === 'zip') {
        this._renderZipMode();
      } else {
        this._renderCodeMode();
      }
      this._updateFooter();
    }

    _renderCodeMode() {
      const item = this.resolvedItem;
      const manifest = item?.latest_manifest || {};
      const dep = manifest?.dependency_counts || {};
      const taskCount = Number(manifest.task_count ?? dep.tasks ?? 0);
      const theoryCount = Number(dep.theories ?? 0);
      const ownerLabel = String(item?.owner_display_name || item?.owner_user_id || wt('ic.author_unknown', 'Автор не указан')).trim();

      const reportErrors = Array.isArray(report?.errors) ? report.errors : [];
      const hasImportableComplex = complexes.length > 0
        ? complexes.some((c) => c && c.status !== 'error')
        : (report ? reportErrors.length === 0 : false);

      this.hostEl.innerHTML = `
        <div class="ic-scroll-wrap">
          <div class="ic-narrow">
            ${this.errorMessage ? `
              <div class="ic-alert ic-alert--error">
                <span class="material-symbols-outlined" style="font-size:16px;flex-shrink:0" aria-hidden="true">error</span>
                <span>${esc(this.errorMessage)}</span>
              </div>
            ` : ''}

            <div class="ic-card" style="display:flex;flex-direction:column;gap:12px;">
              <div>
                <h2 style="margin:0;font-size:16px;font-weight:700;">${esc(wt('ic.complex_code_heading', 'Добавить комплекс по коду доступа'))}</h2>
                <p style="margin:4px 0 0;font-size:13px;color:var(--color-text-secondary);line-height:1.45;">
                  ${esc(wt('ic.complex_code_desc', 'Введите код, который прислал автор. Прикреплённая теория также добавится в ваш Центр теории.'))}
                </p>
              </div>
              <form data-ic-cx-code-form style="display:flex;gap:8px;flex-wrap:wrap;">
                <input type="text" class="ic-input" data-ic-cx-code-input value="${esc(this.accessCode)}" autocomplete="off" placeholder="${esc(wt('ic.complex_code_placeholder', 'Например, AB12-CD34-EF56-GH78'))}" style="flex:1;min-width:220px;" />
                <button type="submit" class="ic-btn ic-btn--primary" ${(!this.accessCode.trim() || this.isLoading) ? 'disabled' : ''}>
                  <span>${this.isLoading ? esc(wt('ic.checking_code', 'Проверяем…')) : esc(wt('ic.btn_check_code', 'Проверить код'))}</span>
                </button>
              </form>
            </div>

            ${item ? `
              <div class="ic-card" style="display:flex;flex-direction:column;gap:10px;border-color:var(--color-primary);">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                  <span class="ic-pill ic-pill--info">${esc(wt('ic.complex_found_badge', 'Комплекс найден'))}</span>
                  <span style="font-size:12px;color:var(--color-text-secondary);">${esc(ownerLabel)}</span>
                </div>
                <h3 style="margin:0;font-size:17px;font-weight:800;">${esc(item.title || item.name || wt('ic.untitled_complex', 'Комплекс без названия'))}</h3>
                ${item.description ? `<p style="margin:0;font-size:13px;color:var(--color-text-secondary);line-height:1.5;">${esc(item.description)}</p>` : ''}
                <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:4px;">
                  <span class="ic-pill ic-pill--neutral">${esc(wt('ic.stat_tasks_n', 'Заданий: {n}', { n: taskCount }))}</span>
                  ${theoryCount > 0 ? `<span class="ic-pill ic-pill--neutral">${esc(wt('ic.stat_theories_n', 'Теорий: {n}', { n: theoryCount }))}</span>` : ''}
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      `;

      const input = this.hostEl.querySelector('[data-ic-cx-code-input]');
      const form = this.hostEl.querySelector('[data-ic-cx-code-form]');
      input?.addEventListener('input', () => {
        this.accessCode = input.value;
        this.errorMessage = '';
        const btn = form?.querySelector('button[type="submit"]');
        if (btn) btn.disabled = !this.accessCode.trim() || this.isLoading;
      });
      form?.addEventListener('submit', (e) => {
        e.preventDefault();
        this._resolveAccessCode();
      });
    }

    _renderZipMode() {
      const report = this.zipReport;
      const summary = report?.summary || {};
      const complexes = Array.isArray(report?.complexes) ? report.complexes : [];
      const firstComplex = complexes[0] || report?.complex || {};
      const complexTitle = complexes.length > 1
        ? `${firstComplex.name || firstComplex.title || wt('ic.untitled_complex', 'Комплекс')} (+${complexes.length - 1})`
        : (firstComplex.name || firstComplex.title || this.zipFile?.name || wt('ic.untitled_complex', 'Комплекс'));
      const tasksCount = complexes.length
        ? complexes.reduce((acc, c) => acc + Number(c?.task_count || 0), 0)
        : (Array.isArray(report?.tasks) ? report.tasks.length : Number(summary.tasks_total || 0));
      const theoriesCount = complexes.length
        ? complexes.reduce((acc, c) => acc + Number(c?.theory_count || 0), 0)
        : (Array.isArray(report?.theories) ? report.theories.length : Number(summary.theories_total || 0));

      const reportErrors = Array.isArray(report?.errors) ? report.errors : [];
      const hasImportableComplex = complexes.length > 0
        ? complexes.some((c) => c && c.status !== 'error')
        : (report ? reportErrors.length === 0 : false);

      this.hostEl.innerHTML = `
        <div class="ic-scroll-wrap">
          <div class="ic-narrow">
            ${this.errorMessage ? `
              <div class="ic-alert ic-alert--error">
                <span class="material-symbols-outlined" style="font-size:16px;flex-shrink:0" aria-hidden="true">error</span>
                <span>${esc(this.errorMessage)}</span>
              </div>
            ` : ''}

            <div class="ic-dropzone" data-ic-cx-drop tabindex="0" role="button" aria-label="${esc(wt('ic.complex_zip_drop_title', 'Перетащите ZIP-архив комплекса или выберите файл'))}">
              <span class="material-symbols-outlined" style="font-size:34px;color:var(--color-primary)" aria-hidden="true">inventory_2</span>
              <strong style="font-size:14.5px;">${this.zipFile ? esc(this.zipFile.name) : esc(wt('ic.complex_zip_drop_title', 'Перетащите ZIP-архив комплекса или выберите файл'))}</strong>
              <span style="font-size:12.5px;color:var(--color-text-secondary);">
                ${this.zipFile
                  ? esc(wt('ic.file_selected_size', 'Размер: {mb} МБ · нажмите, чтобы выбрать другой', { mb: (this.zipFile.size / (1024 * 1024)).toFixed(2) }))
                  : esc(wt('ic.complex_zip_drop_sub', 'Поддерживаются экспортированные комплексы ACTRA вместе с заданиями и теорией.'))}
              </span>
              <input type="file" accept=".zip,application/zip" data-ic-cx-input style="display:none" />
            </div>

            ${report ? `
              <div class="ic-card" style="display:flex;flex-direction:column;gap:12px;border-color:${hasImportableComplex ? 'var(--color-primary)' : 'var(--color-error)'};">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                  <span class="ic-pill ${hasImportableComplex ? 'ic-pill--success' : 'ic-pill--error'}">
                    ${hasImportableComplex
                      ? esc(wt('ic.archive_verified', 'Архив проверен'))
                      : esc(wt('ic.archive_has_errors', 'В архиве обнаружены ошибки'))}
                  </span>
                </div>
                <h3 style="margin:0;font-size:16px;font-weight:800;">${esc(complexTitle)}</h3>
                <div style="display:flex;flex-wrap:wrap;gap:8px;">
                  <span class="ic-pill ic-pill--neutral">${esc(wt('ic.stat_tasks_n', 'Заданий: {n}', { n: tasksCount }))}</span>
                  ${theoriesCount > 0 ? `<span class="ic-pill ic-pill--neutral">${esc(wt('ic.stat_theories_n', 'Теорий: {n}', { n: theoriesCount }))}</span>` : ''}
                </div>
                ${reportErrors.length ? `
                  <div class="ic-alert ic-alert--error" style="flex-direction:column;gap:4px;">
                    ${reportErrors.map((e) => `<div>• ${esc(typeof e === 'string' ? e : (e.error || e.message || JSON.stringify(e)))}</div>`).join('')}
                  </div>
                ` : ''}
                ${hasImportableComplex ? `
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px;border-top:1px solid var(--color-border-normal,var(--color-border-subtle));padding-top:12px;">
                  <div>
                    <div class="ic-rail-label">${esc(wt('ic.complex_conflict_label', 'При совпадении комплекса'))}</div>
                    <select class="ic-select ic-select--sm" data-ic-cx-cpol style="width:100%;">
                      <option value="new_id" ${this.complexConflict === 'new_id' ? 'selected' : ''}>${esc(wt('ic.conflict_new_id', 'Создавать копию с новым ID'))}</option>
                      <option value="overwrite" ${this.complexConflict === 'overwrite' ? 'selected' : ''}>${esc(wt('ic.conflict_replace', 'Заменять существующий'))}</option>
                      <option value="skip" ${this.complexConflict === 'skip' ? 'selected' : ''}>${esc(wt('ic.conflict_skip', 'Пропускать существующий'))}</option>
                    </select>
                  </div>
                  <div>
                    <div class="ic-rail-label">${esc(wt('ic.task_conflict_label', 'При совпадении заданий'))}</div>
                    <select class="ic-select ic-select--sm" data-ic-cx-tpol style="width:100%;">
                      <option value="skip" ${this.taskConflict === 'skip' ? 'selected' : ''}>${esc(wt('ic.conflict_skip', 'Пропускать существующие'))}</option>
                      <option value="overwrite" ${this.taskConflict === 'overwrite' ? 'selected' : ''}>${esc(wt('ic.conflict_replace', 'Заменять существующие'))}</option>
                    </select>
                  </div>
                </div>
                ` : ''}
              </div>
            ` : ''}
          </div>
        </div>
      `;

      const drop = this.hostEl.querySelector('[data-ic-cx-drop]');
      const input = this.hostEl.querySelector('[data-ic-cx-input]');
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
        if (f) this._selectZipFile(f);
      });
      input?.addEventListener('change', () => {
        const f = input.files?.[0];
        input.value = '';
        if (f) this._selectZipFile(f);
      });

      this.hostEl.querySelector('[data-ic-cx-cpol]')?.addEventListener('change', (e) => {
        this.complexConflict = e.target.value;
      });
      this.hostEl.querySelector('[data-ic-cx-tpol]')?.addEventListener('change', (e) => {
        this.taskConflict = e.target.value;
      });
    }

    _selectZipFile(file) {
      this.zipFile = file;
      this.zipReport = null;
      this.zipCacheId = '';
      this.errorMessage = '';
      this.render();
    }

    _updateFooter() {
      if (this.mode === 'code') {
        const ready = Boolean(this.resolvedItem) && !this.isLoading;
        this.shell.setFooter({
          visible: true,
          leftHtml: this.resolvedItem
            ? `<span>${esc(wt('ic.complex_ready_add', 'Готово к добавлению в вашу библиотеку комплексов.'))}</span>`
            : `<span>${esc(wt('ic.complex_code_footer_hint', 'Введите код доступа и нажмите «Проверить код».'))}</span>`,
          rightHtml: `
            <button type="button" class="ic-btn ic-btn--primary" data-ic-cx-add-code ${ready ? '' : 'disabled'}>
              <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">library_add</span>
              <span>${this.isLoading ? esc(wt('ic.saving_progress', 'Добавляем…')) : esc(wt('ic.btn_add_complex_library', 'Добавить комплекс в библиотеку'))}</span>
            </button>
          `,
        });
        this.shell.footerRightEl.querySelector('[data-ic-cx-add-code]')?.addEventListener('click', () => this._addResolvedComplex());
        return;
      }

      if (!this.zipReport) {
        this.shell.setFooter({
          visible: true,
          leftHtml: this.zipFile
            ? `<span>${esc(wt('ic.file_ready', 'Выбран файл:'))} <strong style="color:var(--color-text-main)">${esc(this.zipFile.name)}</strong></span>`
            : `<span>${esc(wt('ic.zip_choose_hint', 'Выберите ZIP-архив комплекса для проверки'))}</span>`,
          rightHtml: `
            <button type="button" class="ic-btn ic-btn--primary" data-ic-cx-check-zip ${(!this.zipFile || this.isLoading) ? 'disabled' : ''}>
              <span>${this.isLoading ? esc(wt('ic.checking_archive', 'Проверяем архив…')) : esc(wt('ic.btn_check_archive', 'Проверить архив'))}</span>
              <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">arrow_forward</span>
            </button>
          `,
        });
        this.shell.footerRightEl.querySelector('[data-ic-cx-check-zip]')?.addEventListener('click', () => this._checkComplexZip());
        return;
      }

      const complexes = Array.isArray(this.zipReport?.complexes) ? this.zipReport.complexes : [];
      const reportErrors = Array.isArray(this.zipReport?.errors) ? this.zipReport.errors : [];
      const canConfirmZip = !this.isLoading && (complexes.length ? complexes.some((c) => c && c.status !== 'error') : reportErrors.length === 0);

      this.shell.setFooter({
        visible: true,
        leftHtml: canConfirmZip
          ? `<span>${esc(wt('ic.complex_zip_ready', 'Архив проверен и готов к импорту.'))}</span>`
          : `<span style="color:var(--color-component-pill-error-fg)">${esc(wt('ic.archive_has_errors', 'В архиве обнаружены ошибки'))}</span>`,
        rightHtml: `
          <button type="button" class="ic-btn ic-btn--primary" data-ic-cx-confirm-zip ${canConfirmZip ? '' : 'disabled'}>
            <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">check</span>
            <span>${this.isLoading ? esc(wt('ic.saving_progress', 'Импортируем…')) : esc(wt('ic.btn_import_complex', 'Импортировать комплекс'))}</span>
          </button>
        `,
      });
      this.shell.footerRightEl.querySelector('[data-ic-cx-confirm-zip]')?.addEventListener('click', () => this._confirmComplexZip());
    }

    async _resolveAccessCode() {
      const code = this.accessCode.trim();
      if (!code || this.isLoading) return;
      this.isLoading = true;
      this.errorMessage = '';
      this.resolvedItem = null;
      this.render();

      try {
        const resp = await fetch('/api/catalog/access-code/resolve', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ access_code: code }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data?.ok !== true || !data?.item) {
          throw new Error(formatCatalogError(data, wt('ic.err_code_not_found', 'Комплекс по этому коду не найден. Проверьте код доступа.')));
        }
        this.resolvedItem = data.item;
        this.isLoading = false;
        this.render();
      } catch (err) {
        this.errorMessage = err?.message || wt('ic.err_code_not_found', 'Комплекс по этому коду не найден.');
        this.isLoading = false;
        this.render();
      }
    }

    async _addResolvedComplex() {
      if (!this.resolvedItem || this.isLoading) return;
      const itemId = String(this.resolvedItem.id || this.resolvedItem.item_id || '').trim();
      if (!itemId) return;

      this.isLoading = true;
      this._updateFooter();
      try {
        const resp = await fetch(`/api/catalog/items/${encodeURIComponent(itemId)}/library`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ access_code: this.accessCode.trim() }),
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data?.ok !== true) {
          throw new Error(formatCatalogError(data, wt('ic.err_complex_add', 'Не удалось добавить комплекс в библиотеку.')));
        }
        const title = this.resolvedItem.title || this.resolvedItem.name || wt('ic.untitled_complex', 'Комплекс');
        this.isLoading = false;
        this.shell.renderSuccessScreen({
          title: wt('ic.success_complex_title', 'Комплекс добавлен'),
          subtitle: wt('ic.success_complex_sub', '«{title}» появился в разделе «Комплексы».', { title }),
          primaryAction: {
            label: wt('ic.btn_open_complexes', 'Перейти к комплексам'),
            href: '/complexes',
          },
        });
      } catch (err) {
        this.isLoading = false;
        this.errorMessage = err?.message || wt('ic.err_complex_add', 'Не удалось добавить комплекс в библиотеку.');
        this.render();
      }
    }

    async _checkComplexZip() {
      if (!this.zipFile || this.isLoading) return;
      this.isLoading = true;
      this.errorMessage = '';
      this._updateFooter();

      try {
        const fd = new FormData();
        fd.append('file', this.zipFile);
        const resp = await fetch('/api/complexes/import/check', {
          method: 'POST',
          credentials: 'same-origin',
          body: fd,
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          throw new Error(formatCatalogError(data, wt('ic.err_archive_check', 'Не удалось проверить ZIP-архив комплекса.')));
        }
        if (data?.ok === false && !(Array.isArray(data?.complexes) && data.complexes.length) && !(Array.isArray(data?.errors) && data.errors.length)) {
          throw new Error(formatCatalogError(data, wt('ic.err_archive_check', 'Не удалось проверить ZIP-архив комплекса.')));
        }
        this.zipReport = data;
        this.zipCacheId = data.cache_id || '';
        this.isLoading = false;
        this.render();
      } catch (err) {
        this.errorMessage = err?.message || wt('ic.err_archive_check', 'Не удалось проверить ZIP-архив комплекса.');
        this.isLoading = false;
        this.render();
      }
    }

    async _confirmComplexZip() {
      if (!this.zipReport || this.isLoading) return;
      this.isLoading = true;
      this._updateFooter();

      try {
        const fd = new FormData();
        if (this.zipCacheId) fd.append('cache_id', this.zipCacheId);
        else if (this.zipFile) fd.append('file', this.zipFile);
        fd.append('complex_conflict_resolution', this.complexConflict);
        fd.append('task_conflict_resolution', this.taskConflict);
        fd.append('theory_conflict_resolution', this.theoryConflict);
        fd.append('skip_errors', 'true');
        fd.append('atomic_mode', 'bundle');
        fd.append('idempotency_key', `ic_cx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

        const resp = await fetch('/api/complexes/import/confirm', {
          method: 'POST',
          credentials: 'same-origin',
          body: fd,
        });
        const result = await this.shell.readNdjsonStream(resp);
        if (result?.ok === false) {
          throw new Error(result?.message || result?.error || wt('ic.err_complex_import', 'Не удалось импортировать комплекс.'));
        }
        this.isLoading = false;
        this.shell.renderSuccessScreen({
          title: wt('ic.success_complex_title', 'Комплекс импортирован'),
          subtitle: wt('ic.success_complex_zip_sub', 'Комплекс, его задания и теория сохранены в рабочем пространстве.'),
          primaryAction: {
            label: wt('ic.btn_open_complexes', 'Перейти к комплексам'),
            href: '/complexes',
          },
        });
      } catch (err) {
        this.isLoading = false;
        this.errorMessage = err?.message || wt('ic.err_complex_import', 'Не удалось импортировать комплекс.');
        this.render();
      }
    }
  }

  global.ImportFlowComplexImport = {
    create(shell, hostEl, options) {
      return new ComplexImportFlow(shell, hostEl, options);
    },
  };
})(window);
