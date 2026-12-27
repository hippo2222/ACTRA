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

  class TaskAcceptanceWorkbench {
    constructor(hostEl, callbacks = {}) {
      this.hostEl = hostEl;
      this.callbacks = callbacks;
      this.tasks = [];
      this.includedSet = new Set();
      this.selectedIndex = 0;
      this.filterStatus = 'all';
      this.filterKind = 'all';
      this.viewMode = 'solution'; // 'student' | 'solution'
      this.activeQuestionIndex = 0;
      this.conflictResolution = 'skip';
      this.perTaskConflict = new Map();
      this.workspaceLimits = null;
      this.isArchive = false;
      this.allowPause = true;
      this._boundKeydown = this._onKeydown.bind(this);
    }

    setData({ tasks = [], workspaceLimits = null, isArchive = false, allowPause = true, initialIncluded = null, conflictResolution = 'skip' } = {}) {
      this.tasks = Array.isArray(tasks) ? tasks : [];
      this.workspaceLimits = workspaceLimits || null;
      this.isArchive = Boolean(isArchive);
      this.allowPause = Boolean(allowPause);
      this.conflictResolution = conflictResolution || 'skip';
      this.perTaskConflict.clear();
      this.includedSet.clear();
      this.tasks.forEach((t, i) => {
        if (this.getTaskStatus(t) === 'error') return;
        if (Array.isArray(initialIncluded)) {
          if (initialIncluded.includes(i)) this.includedSet.add(i);
        } else {
          this.includedSet.add(i);
        }
      });
      this.selectedIndex = 0;
      this.filterStatus = 'all';
      this.filterKind = 'all';
      this.activeQuestionIndex = 0;
      this.render();
    }

    attachKeyboard() {
      document.addEventListener('keydown', this._boundKeydown);
    }

    detachKeyboard() {
      document.removeEventListener('keydown', this._boundKeydown);
    }

    _onKeydown(e) {
      if (!this.hostEl || !this.hostEl.offsetParent) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      const visible = this.getFilteredIndices();
      if (!visible.length) return;
      const pos = visible.indexOf(this.selectedIndex);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.selectedIndex = visible[Math.min(visible.length - 1, pos + 1)];
        this.activeQuestionIndex = 0;
        this.render();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.selectedIndex = visible[Math.max(0, pos - 1)];
        this.activeQuestionIndex = 0;
        this.render();
      }
    }

    getTaskStatus(task) {
      return String(task?.status || 'valid').trim().toLowerCase();
    }

    getRemainingSlots() {
      const lim = this.workspaceLimits;
      if (!lim || lim.plan === 'premium' || lim.unlimited === true) return Infinity;
      const rem = lim.tasks?.remaining_personal;
      return Number.isFinite(Number(rem)) ? Number(rem) : Infinity;
    }

    getIncludedTasksWithIndices() {
      const out = [];
      this.tasks.forEach((task, index) => {
        if (this.getTaskStatus(task) !== 'error' && this.includedSet.has(index)) {
          out.push({ task, index });
        }
      });
      return out;
    }

    getStateSnapshot() {
      const included = this.getIncludedTasksWithIndices();
      const warningCount = included.filter((x) => this.getTaskStatus(x.task) === 'warning' || this.getTaskStatus(x.task) === 'conflict').length;
      const errorCount = this.tasks.filter((t) => this.getTaskStatus(t) === 'error').length;
      const remaining = this.getRemainingSlots();
      const overLimit = Number.isFinite(remaining) && included.length > remaining;
      return {
        total: this.tasks.length,
        includedCount: included.length,
        includedIndices: included.map((x) => x.index),
        warningCount,
        errorCount,
        remainingSlots: remaining,
        overLimit,
        conflictResolution: this.conflictResolution,
        perTaskConflict: Object.fromEntries(this.perTaskConflict.entries()),
      };
    }

    getFilteredIndices() {
      const reg = global.ImportTaskKindRegistry;
      const res = [];
      this.tasks.forEach((t, i) => {
        const st = this.getTaskStatus(t);
        if (this.filterStatus === 'issues' && st === 'valid') return;
        if (this.filterStatus === 'valid' && st !== 'valid') return;
        if (this.filterKind !== 'all' && reg && reg.resolveDisplayKind(t) !== this.filterKind) return;
        res.push(i);
      });
      return res;
    }

    render() {
      if (!this.hostEl) return;
      const reg = global.ImportTaskKindRegistry;
      const preview = global.ImportTaskPreviewRenderer;

      if (!this.tasks.length) {
        this.hostEl.innerHTML = `<div class="ic-step-body" style="justify-content:center;align-items:center;"><div class="ic-card">${esc(wt('ic.acceptance_empty', 'Нет распознанных заданий для проверки.'))}</div></div>`;
        this._notifyState();
        return;
      }

      const filtered = this.getFilteredIndices();
      if (filtered.length && !filtered.includes(this.selectedIndex)) {
        this.selectedIndex = filtered[0];
        this.activeQuestionIndex = 0;
      }

      const snap = this.getStateSnapshot();
      const validTotal = this.tasks.filter((t) => this.getTaskStatus(t) === 'valid').length;
      const issuesTotal = this.tasks.length - validTotal;

      const distinctKinds = [];
      const seenKinds = new Set();
      this.tasks.forEach((t) => {
        const k = reg.resolveDisplayKind(t);
        if (!seenKinds.has(k)) {
          seenKinds.add(k);
          distinctKinds.push(reg.getKindMeta(k));
        }
      });

      const queueRowsHtml = filtered.length
        ? filtered.map((idx) => {
            const t = this.tasks[idx];
            const st = this.getTaskStatus(t);
            const isErr = st === 'error';
            const inc = !isErr && this.includedSet.has(idx);
            const km = reg.getKindMeta(t);
            const title = String(t.name || t.id || `${wt('ic.task_fallback', 'Задание')} #${idx + 1}`);
            return `
              <div class="ic-taw__row ${idx === this.selectedIndex ? 'is-active' : ''} ${!inc ? 'is-excluded' : ''}" data-taw-row="${idx}">
                <input type="checkbox" data-taw-cb="${idx}" ${inc ? 'checked' : ''} ${isErr ? 'disabled' : ''} style="accent-color:var(--color-primary);margin-top:2px;cursor:${isErr ? 'not-allowed' : 'pointer'};" aria-label="${esc(title)}" />
                <div style="min-width:0;flex:1;">
                  <div class="ic-taw__rtitle" title="${esc(title)}">${esc(title)}</div>
                  <div class="ic-taw__rmeta">
                    <span class="ic-dot ic-dot--${esc(st)}"></span>
                    <span class="truncate" title="${esc(km.label)}">${esc(km.label)}</span>
                  </div>
                </div>
              </div>
            `;
          }).join('')
        : `<div style="padding:18px;text-align:center;font-size:12px;color:var(--color-text-secondary);">${esc(wt('ic.acceptance_no_filter_matches', 'Нет заданий по выбранному фильтру'))}</div>`;

      const activeTask = this.tasks[this.selectedIndex] || this.tasks[0];
      const activeIdx = this.tasks.indexOf(activeTask);
      const activeSt = this.getTaskStatus(activeTask);
      const activeKind = reg.getKindMeta(activeTask);
      const activeIncluded = activeSt !== 'error' && this.includedSet.has(activeIdx);
      const activeTitle = String(activeTask.name || activeTask.id || `${wt('ic.task_fallback', 'Задание')} #${activeIdx + 1}`);

      const statusPill = activeSt === 'error'
        ? `<span class="ic-pill ic-pill--error">${esc(wt('ic.status_error', 'Ошибка'))}</span>`
        : activeSt === 'conflict'
          ? `<span class="ic-pill ic-pill--warning">${esc(wt('ic.status_conflict', 'Конфликт'))}</span>`
          : activeSt === 'warning'
            ? `<span class="ic-pill ic-pill--warning">${esc(wt('ic.status_warning', 'Предупреждение'))}</span>`
            : `<span class="ic-pill ic-pill--success">${esc(wt('ic.status_ready', 'Готово'))}</span>`;

      const issuesList = [];
      if (activeTask.error) issuesList.push({ severity: 'error', message: String(activeTask.error) });
      if (Array.isArray(activeTask.warnings)) {
        activeTask.warnings.forEach((w) => { if (w) issuesList.push({ severity: 'warning', message: String(w) }); });
      }
      if (Array.isArray(activeTask.validation?.issues)) {
        activeTask.validation.issues.forEach((iss) => {
          if (iss && iss.message) issuesList.push({ severity: iss.severity === 'error' ? 'error' : 'warning', message: String(iss.message) });
        });
      }

      const issuesHtml = issuesList.map((iss) => `
        <div class="ic-alert ic-alert--${iss.severity === 'error' ? 'error' : 'warning'}">
          <span class="material-symbols-outlined" style="font-size:17px;">${iss.severity === 'error' ? 'error' : 'warning'}</span>
          <span>${esc(iss.message)}</span>
        </div>
      `).join('');

      const slotText = Number.isFinite(snap.remainingSlots)
        ? `${snap.remainingSlots} → ${snap.remainingSlots - snap.includedCount}`
        : wt('ic.slots_unlimited', 'Без ограничений');

      const previewBodyHtml = preview.renderTaskPreviewHtml(activeTask, {
        mode: this.viewMode,
        activeQuestionIndex: this.activeQuestionIndex,
      });

      this.hostEl.innerHTML = `
        <div class="ic-taw">
          <aside class="ic-taw__queue" data-onboarding-target="import-taw-queue">
            <div class="ic-taw__qhead">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                <strong style="font-size:12.5px;">${esc(wt('ic.queue_title', 'Очередь приёмки ({n})', { n: this.tasks.length }))}</strong>
                <span style="font-size:11px;color:var(--color-text-secondary);">${esc(wt('ic.checkbox_means_import', 'Чекбокс = в импорт'))}</span>
              </div>
              <div style="display:flex;gap:4px;flex-wrap:wrap;">
                <button type="button" class="ic-btn ic-btn--sm ${this.filterStatus === 'all' ? 'ic-btn--primary' : ''}" data-taw-f="all">${esc(wt('ic.filter_all', 'Все'))} ${this.tasks.length}</button>
                ${issuesTotal > 0 ? `<button type="button" class="ic-btn ic-btn--sm ${this.filterStatus === 'issues' ? 'ic-btn--primary' : ''}" data-taw-f="issues">${esc(wt('ic.filter_issues', 'Проблемы'))} ${issuesTotal}</button>` : ''}
                <button type="button" class="ic-btn ic-btn--sm ${this.filterStatus === 'valid' ? 'ic-btn--primary' : ''}" data-taw-f="valid">${esc(wt('ic.filter_ready', 'Готовы'))} ${validTotal}</button>
              </div>
              ${distinctKinds.length > 1 ? `
                <select class="ic-select ic-select--sm" data-taw-kind-filter style="width:100%;" aria-label="${esc(wt('ic.filter_by_type', 'Фильтр по типу'))}">
                  <option value="all">${esc(wt('ic.all_types', 'Все типы заданий'))}</option>
                  ${distinctKinds.map((k) => `<option value="${esc(k.kind)}" ${this.filterKind === k.kind ? 'selected' : ''}>${esc(k.label)}</option>`).join('')}
                </select>
              ` : ''}
            </div>
            <div class="ic-taw__list">${queueRowsHtml}</div>
          </aside>

          <div class="ic-taw__stage" data-onboarding-target="import-taw-stage">
            ${snap.overLimit ? `
              <div class="ic-alert ic-alert--error">
                <span class="material-symbols-outlined" style="font-size:18px;">block</span>
                <div>${esc(wt('ic.limit_exceeded_banner', 'Недостаточно свободных слотов: доступно {remaining}, выбрано {selected}. Снимите галочки с лишних заданий слева.', { remaining: snap.remainingSlots, selected: snap.includedCount }))}</div>
              </div>
            ` : ''}

            <div class="ic-card" style="display:flex;flex-direction:column;gap:12px;">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                <div style="display:flex;align-items:center;gap:8px;">
                  <span class="ic-pill ic-pill--neutral">
                    <span class="material-symbols-outlined" style="font-size:14px;">${esc(activeKind.icon)}</span>
                    <span>${esc(activeKind.label)}</span>
                  </span>
                  ${statusPill}
                </div>
                <div class="ic-seg">
                  <button type="button" class="${this.viewMode === 'student' ? 'is-active' : ''}" data-taw-mode="student">${esc(wt('ic.preview_mode_student', 'Как видит ученик'))}</button>
                  <button type="button" class="${this.viewMode === 'solution' ? 'is-active' : ''}" data-taw-mode="solution">${esc(wt('ic.preview_mode_solution', 'С эталоном'))}</button>
                </div>
              </div>

              <div>
                <label for="ic-task-title-input" style="display:block;font-size:11px;font-weight:600;color:var(--color-text-secondary);margin-bottom:4px;">${esc(wt('ic.task_title_label', 'Название задания в библиотеке'))}</label>
                <input id="ic-task-title-input" class="ic-input" style="width:100%;font-weight:700;" value="${esc(activeTitle)}" />
              </div>

              <div data-taw-preview-body style="display:flex;flex-direction:column;gap:10px;">
                ${previewBodyHtml}
              </div>

              ${issuesHtml}
            </div>
          </div>

          <aside class="ic-taw__rail" data-onboarding-target="import-taw-rail">
            <div>
              <div class="ic-rail-label">${esc(wt('ic.rail_params', 'Параметры'))}</div>
              <div class="ic-rail-box">
                <div>${esc(wt('ic.rail_type', 'Тип:'))} <strong>${esc(activeKind.label)}</strong></div>
                <div>${esc(wt('ic.rail_included', 'Включено:'))} <strong>${esc(activeIncluded ? wt('ic.yes', 'Да') : wt('ic.no', 'Нет'))}</strong></div>
              </div>
            </div>

            ${this.isArchive ? `
              <div>
                <div class="ic-rail-label">${esc(wt('ic.rail_duplicates', 'Если задание уже есть'))}</div>
                <select class="ic-select ic-select--sm" data-taw-conflict style="width:100%;">
                  <option value="skip" ${this.conflictResolution === 'skip' ? 'selected' : ''}>${esc(wt('ic.conflict_skip', 'Пропустить (по умолчанию)'))}</option>
                  <option value="overwrite" ${this.conflictResolution === 'overwrite' ? 'selected' : ''}>${esc(wt('ic.conflict_overwrite', 'Перезаписать'))}</option>
                  <option value="new_id" ${this.conflictResolution === 'new_id' ? 'selected' : ''}>${esc(wt('ic.conflict_new_id', 'Создать копию'))}</option>
                </select>
              </div>
            ` : ''}

            ${activeSt === 'conflict' ? `
              <div>
                <div class="ic-rail-label">${esc(wt('ic.rail_task_conflict', 'Для этого задания'))}</div>
                <select class="ic-select ic-select--sm" data-taw-per-task-conflict style="width:100%;">
                  <option value="" ${!this.perTaskConflict.has(activeIdx) ? 'selected' : ''}>${esc(wt('ic.conflict_inherit', 'Как в общих настройках'))}</option>
                  <option value="skip" ${this.perTaskConflict.get(activeIdx) === 'skip' ? 'selected' : ''}>${esc(wt('ic.conflict_skip_short', 'Пропустить'))}</option>
                  <option value="overwrite" ${this.perTaskConflict.get(activeIdx) === 'overwrite' ? 'selected' : ''}>${esc(wt('ic.conflict_overwrite', 'Перезаписать'))}</option>
                  <option value="new_id" ${this.perTaskConflict.get(activeIdx) === 'new_id' ? 'selected' : ''}>${esc(wt('ic.conflict_new_id', 'Создать копию'))}</option>
                </select>
              </div>
            ` : ''}

            <div>
              <div class="ic-rail-label">${esc(wt('ic.rail_summary', 'Сводка пакета'))}</div>
              <div class="ic-rail-box">
                <div>${esc(wt('ic.rail_to_add', 'К добавлению:'))} <strong>${snap.includedCount}</strong></div>
                <div>${esc(wt('ic.rail_warnings', 'С предупреждением:'))} <strong>${snap.warningCount}</strong></div>
                <div>${esc(wt('ic.rail_blocked', 'Заблокировано:'))} <strong>${snap.errorCount}</strong></div>
                <div style="border-top:1px solid var(--color-border-normal,var(--color-border-subtle));padding-top:6px;margin-top:4px;${snap.overLimit ? 'color:var(--color-error);' : ''}">
                  ${esc(wt('ic.rail_slots', 'Свободно слотов:'))} <strong>${esc(slotText)}</strong>
                </div>
              </div>
            </div>
          </aside>
        </div>
      `;

      // Bind queue clicks & checkboxes
      this.hostEl.querySelectorAll('[data-taw-row]').forEach((row) => {
        row.addEventListener('click', (e) => {
          if (e.target && e.target.tagName === 'INPUT') return;
          this.selectedIndex = Number(row.dataset.tawRow);
          this.activeQuestionIndex = 0;
          this.render();
        });
      });
      this.hostEl.querySelectorAll('[data-taw-cb]').forEach((cb) => {
        cb.addEventListener('change', () => {
          const idx = Number(cb.dataset.tawCb);
          if (cb.checked) this.includedSet.add(idx);
          else this.includedSet.delete(idx);
          this.render();
        });
      });

      // Filters
      this.hostEl.querySelectorAll('[data-taw-f]').forEach((b) => {
        b.addEventListener('click', () => {
          this.filterStatus = b.dataset.tawF;
          this.render();
        });
      });
      const kindSel = this.hostEl.querySelector('[data-taw-kind-filter]');
      if (kindSel) {
        kindSel.addEventListener('change', () => {
          this.filterKind = kindSel.value;
          this.render();
        });
      }

      // View mode toggle
      this.hostEl.querySelectorAll('[data-taw-mode]').forEach((b) => {
        b.addEventListener('click', () => {
          this.viewMode = b.dataset.tawMode;
          this.render();
        });
      });

      // Title editing
      const titleInput = this.hostEl.querySelector('#ic-task-title-input');
      if (titleInput) {
        titleInput.addEventListener('input', () => {
          activeTask.name = titleInput.value;
          const rowTitle = this.hostEl.querySelector(`[data-taw-row="${activeIdx}"] .ic-taw__rtitle`);
          if (rowTitle) {
            rowTitle.textContent = activeTask.name;
            rowTitle.title = activeTask.name;
          }
          if (typeof this.callbacks.onDirty === 'function') this.callbacks.onDirty();
        });
      }

      // Conflict policy
      const confSel = this.hostEl.querySelector('[data-taw-conflict]');
      if (confSel) {
        confSel.addEventListener('change', () => {
          this.conflictResolution = confSel.value;
          this._notifyState();
        });
      }
      const perTaskSel = this.hostEl.querySelector('[data-taw-per-task-conflict]');
      if (perTaskSel) {
        perTaskSel.addEventListener('change', () => {
          if (perTaskSel.value) this.perTaskConflict.set(activeIdx, perTaskSel.value);
          else this.perTaskConflict.delete(activeIdx);
          this._notifyState();
        });
      }

      // Interactive preview hooks (multi-question test + clickable words)
      const prevBody = this.hostEl.querySelector('[data-taw-preview-body]');
      preview.bindInteractivePreview(prevBody, activeTask, {
        onQuestionSelect: (qIdx) => {
          this.activeQuestionIndex = qIdx;
          this.render();
        },
      });

      this._notifyState();
    }

    _notifyState() {
      const snap = this.getStateSnapshot();
      if (typeof this.callbacks.onStateChange === 'function') {
        this.callbacks.onStateChange(snap);
      }
      if (typeof this.callbacks.onChange === 'function') {
        this.callbacks.onChange(snap);
      }
    }
  }

  global.ImportTaskAcceptanceWorkbench = TaskAcceptanceWorkbench;
})(window);
