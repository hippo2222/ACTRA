/**
 * ACTRA — Import Center Shell Orchestrator
 * Manages Start Hub, Paused Drafts, Catalog (modules/topics), Sub-toolbar, Footer, and Flow Lifecycle.
 */
(function (global) {
  'use strict';

  const TEXT_DRAFTS_KEY = 'actra_import_center_text_drafts_v1';
  const MAX_TEXT_DRAFTS = 5;
  const VISIBLE_DRAFTS_COLLAPSED = 4;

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

  function makeId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function formatRelativeTime(iso) {
    if (!iso) return '';
    try {
      const dt = new Date(iso);
      if (Number.isNaN(dt.getTime())) return '';
      const diffMs = Date.now() - dt.getTime();
      const mins = Math.max(0, Math.round(diffMs / 60000));
      if (mins < 1) return wt('ic.time_just_now', 'только что');
      if (mins < 60) return wt('ic.time_min_ago', '{n} мин назад', { n: mins });
      const hours = Math.round(mins / 60);
      if (hours < 24) return wt('ic.time_hours_ago', '{n} ч назад', { n: hours });
      return dt.toLocaleDateString();
    } catch (_) {
      return '';
    }
  }

  class ImportCenterShell {
    constructor() {
      this.subbarEl = document.getElementById('ic-subbar');
      this.backBtn = document.getElementById('ic-btn-back-hub');
      this.backLabelEl = document.getElementById('ic-back-label');
      this.subbarTitleEl = document.getElementById('ic-subbar-title');
      this.stepperEl = document.getElementById('ic-stepper');
      this.subbarRightEl = document.getElementById('ic-subbar-right');
      this.stageEl = document.getElementById('ic-stage');
      this.footerEl = document.getElementById('ic-footer');
      this.footerLeftEl = document.getElementById('ic-footer-left');
      this.footerRightEl = document.getElementById('ic-footer-right');

      this.catalogModules = [];
      this.selectedModuleId = '';
      this.selectedTopicId = '';
      this.workspaceLimits = null;
      this.pausedExpanded = false;
      this.serverStudioSessions = [];
      this.activeFlowKey = null;
      this.activeFlowInstance = null;
      this._backHandler = null;
      this._onboardingDemoActive = false;
      this._onboardingDemoWorkbench = null;
      this._flowKeyBeforeDemo = null;
    }

    async init() {
      this.backBtn?.addEventListener('click', () => {
        if (typeof this._backHandler === 'function') {
          this._backHandler();
        } else {
          this.openHub();
        }
      });

      window.addEventListener('i18n:languageChanged', () => {
        if (this._onboardingDemoActive) {
          this._syncOnboardingDemoState();
        } else if (!this.activeFlowKey) {
          this.renderHub();
        } else if (this.activeFlowInstance && typeof this.activeFlowInstance.rerender === 'function') {
          this.activeFlowInstance.rerender();
        }
      });

      this._bindOnboardingHooks();

      const params = new URLSearchParams(window.location.search);
      const preModule = params.get('module') || '';
      const preTopic = params.get('topic') || '';
      const initialFlow = (params.get('flow') || '').trim().toLowerCase();
      const onboardingPreview = (params.get('onboarding_preview') || '').trim();

      await Promise.all([
        this.loadCatalog(preModule, preTopic),
        this.loadStudioSessions(),
      ]);

      if (onboardingPreview === 'import-center-guide') {
        const stepIdx = Number(params.get('onboarding_step') || 0);
        this._renderOnboardingDemoStep(stepIdx === 2 ? 'import-acceptance-workbench' : (stepIdx === 1 ? 'import-hub-paused' : 'import-hub-sources'));
        return;
      }

      if (initialFlow && this.getFlowFactory(initialFlow)) {
        this.openFlow(initialFlow, {
          moduleId: this.selectedModuleId,
          topicId: this.selectedTopicId,
        });
      } else {
        this.renderHub();
      }
    }

    _bindOnboardingHooks() {
      window.addEventListener('onboarding:before-start', (e) => {
        if (e?.detail?.tourId === 'import-center-guide') {
          this._renderOnboardingDemoStep('import-hub-sources');
        }
      });
      window.addEventListener('onboarding:before-step', (e) => {
        const detail = e?.detail || {};
        const tourId = detail.tourId || document.body.dataset.onboardingTourId || '';
        const stepId = detail.stepId || detail.step?.id || document.body.dataset.onboardingStepId || '';
        if (tourId === 'import-center-guide') {
          this._renderOnboardingDemoStep(stepId);
        }
      });
      window.addEventListener('onboarding:finish', () => {
        if (this._onboardingDemoActive) {
          this._exitOnboardingDemo();
        }
      });
      if (document.body && typeof MutationObserver !== 'undefined') {
        const obs = new MutationObserver(() => this._syncOnboardingDemoState());
        obs.observe(document.body, {
          attributes: true,
          attributeFilter: ['data-onboarding-tour-id', 'data-onboarding-step-id'],
        });
      }
    }

    _syncOnboardingDemoState() {
      const tourId = document.body?.dataset?.onboardingTourId || '';
      const stepId = document.body?.dataset?.onboardingStepId || '';
      if (tourId === 'import-center-guide') {
        this._renderOnboardingDemoStep(stepId || 'import-hub-sources');
      } else if (this._onboardingDemoActive) {
        this._exitOnboardingDemo();
      }
    }

    _renderOnboardingDemoStep(stepId) {
      if (!this._onboardingDemoActive && this.activeFlowKey) {
        this._flowKeyBeforeDemo = this.activeFlowKey;
      }
      this._onboardingDemoActive = true;
      if (this._onboardingDemoWorkbench) {
        this._onboardingDemoWorkbench.detachKeyboard();
        this._onboardingDemoWorkbench = null;
      }

      if (stepId === 'import-acceptance-workbench') {
        this._cleanupActiveFlow();
        this.setSubbar({
          visible: true,
          title: wt('ic.card_text_title', 'Задания из текста'),
          backLabel: wt('ic.back_to_text', 'К тексту'),
          onBack: () => {},
          steps: [
            wt('ic.step_text_input', 'Ввод текста'),
            wt('ic.step_acceptance', 'Проверка и приёмка'),
          ],
          activeStep: 1,
          showTarget: false,
          rightHtml: `<span class="ic-pill ic-pill--neutral">${esc(wt('ic.demo_target_pill', 'Физика → Оптика'))}</span>`,
        });
        this.setFooter({
          visible: true,
          leftHtml: `<span>${esc(wt('ic.ready_to_import', 'К импорту: {n} из {total}', { n: 3, total: 3 }))}</span>`,
          rightHtml: `
            <button type="button" class="ic-btn" disabled>${esc(wt('ic.btn_pause', 'Отложить'))}</button>
            <button type="button" class="ic-btn ic-btn--primary" disabled>${esc(wt('ic.btn_import_selected', 'Импортировать выбранные ({n})', { n: 3 }))}</button>
          `,
        });
        this.stageEl.innerHTML = `<div style="flex:1;min-height:0;display:flex;flex-direction:column;" data-ic-demo-wb></div>`;
        const demoTasks = [
          {
            id: 'demo_err',
            name: wt('ic.demo_task_errors_title', 'Проверка фактов о планетах'),
            type: 'click',
            display_kind: 'text_errors',
            status: 'valid',
            data: {
              mode: 'text_errors',
              subtype: 'error_detection',
              prompt: wt('ic.demo_task_errors_prompt', 'Найдите два ошибочных слова в тексте.'),
              text: wt('ic.demo_task_errors_text', 'Меркурий является самой холодной планетой, а Юпитер — каменистым гигантом.'),
              error_word_indices: [2, 8],
            },
          },
          {
            id: 'demo_test',
            name: wt('ic.demo_task_test_title', 'Основы электрических цепей'),
            type: 'test',
            display_kind: 'test',
            status: 'valid',
            data: {
              questions: [
                {
                  question: wt('ic.demo_task_test_q', 'Какая единица измеряет силу тока?'),
                  options: [
                    wt('ic.demo_task_test_a1', 'Ампер'),
                    wt('ic.demo_task_test_a2', 'Вольт'),
                    wt('ic.demo_task_test_a3', 'Ом'),
                  ],
                  correct_answers: [0],
                },
              ],
            },
          },
          {
            id: 'demo_choice',
            name: wt('ic.demo_task_choice_title', 'Выбор верных утверждений'),
            type: 'click',
            display_kind: 'text_choice',
            status: 'valid',
            data: {
              mode: 'text_choice',
              prompt: wt('ic.demo_task_choice_prompt', 'Выберите только верные утверждения.'),
              options: [
                wt('ic.demo_task_choice_o1', 'Свет распространяется быстрее звука.'),
                wt('ic.demo_task_choice_o2', 'Звук распространяется в вакууме.'),
              ],
              correct_indices: [0],
            },
          },
        ];
        this._onboardingDemoWorkbench = new global.ImportTaskAcceptanceWorkbench(
          this.stageEl.querySelector('[data-ic-demo-wb]'),
          {}
        );
        this._onboardingDemoWorkbench.setData({
          tasks: demoTasks,
          workspaceLimits: { plan: 'free', tasks: { remaining_personal: 20 } },
          isArchive: false,
          allowPause: true,
        });
        return;
      }

      // Steps 1 & 2 show the Hub (with a demo paused draft if user has none)
      this._cleanupActiveFlow();
      this.renderHub({ forceDemoPaused: true });
    }

    _exitOnboardingDemo() {
      this._onboardingDemoActive = false;
      if (this._onboardingDemoWorkbench) {
        this._onboardingDemoWorkbench.detachKeyboard();
        this._onboardingDemoWorkbench = null;
      }
      const restoreFlow = this._flowKeyBeforeDemo;
      this._flowKeyBeforeDemo = null;
      if (restoreFlow && this.getFlowFactory(restoreFlow)) {
        this.openFlow(restoreFlow, {
          moduleId: this.selectedModuleId,
          topicId: this.selectedTopicId,
        });
      } else {
        this.renderHub();
      }
    }

    notify(message, type = 'info') {
      if (global.NotificationUI && typeof global.NotificationUI.show === 'function') {
        global.NotificationUI.show(message, type);
        return;
      }
      if (typeof global.showToast === 'function') {
        global.showToast(message, type);
        return;
      }
      console[type === 'error' ? 'error' : 'log']('[ImportCenter]', message);
    }

    async loadCatalog(preModuleId = '', preTopicId = '') {
      try {
        const resp = await fetch('/api/editor/catalog', { credentials: 'same-origin' });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data?.ok && Array.isArray(data.modules)) {
          this.catalogModules = data.modules;
        }
      } catch (err) {
        console.warn('[ImportCenter] Catalog load failed:', err);
      }

      if (preModuleId && this.catalogModules.some((m) => m.id === preModuleId)) {
        this.selectedModuleId = preModuleId;
      } else if (!this.selectedModuleId && this.catalogModules.length) {
        this.selectedModuleId = this.catalogModules[0].id;
      }

      const mod = this.getSelectedModule();
      const topics = Array.isArray(mod?.topics) ? mod.topics : [];
      if (preTopicId && topics.some((t) => t.id === preTopicId)) {
        this.selectedTopicId = preTopicId;
      } else if (!topics.some((t) => t.id === this.selectedTopicId)) {
        this.selectedTopicId = topics[0]?.id || '';
      }
    }

    getSelectedModule() {
      return this.catalogModules.find((m) => m.id === this.selectedModuleId) || null;
    }

    getSelectedTopic() {
      const mod = this.getSelectedModule();
      const topics = Array.isArray(mod?.topics) ? mod.topics : [];
      return topics.find((t) => t.id === this.selectedTopicId) || null;
    }

    getTargetLabel() {
      const mod = this.getSelectedModule();
      const topic = this.getSelectedTopic();
      if (mod && topic) return `${mod.name || mod.id} → ${topic.name || topic.id}`;
      if (mod) return mod.name || mod.id;
      return wt('ic.target_not_selected', 'Модуль и тема не выбраны');
    }

    /**
     * Render compact Module → Topic selects inside the sub-toolbar right slot.
     */
    renderTargetSelectors(container, onChange) {
      if (!container) return;
      const modules = this.catalogModules;
      const mod = this.getSelectedModule();
      const topics = Array.isArray(mod?.topics) ? mod.topics : [];

      if (!modules.length) {
        container.innerHTML = `
          <span class="ic-pill ic-pill--warning" title="${esc(wt('ic.no_modules_hint', 'Создайте модуль и тему в Редакторе'))}">${esc(wt('ic.no_modules', 'Нет модулей'))}</span>
          <a href="/editor" class="ic-btn ic-btn--sm">${esc(wt('ic.btn_create_in_editor', 'Создать в Редакторе'))}</a>
        `;
        return;
      }

      container.innerHTML = `
        <span style="font-size:11.5px;color:var(--color-text-secondary);white-space:nowrap;">${esc(wt('ic.target_label', 'Куда:'))}</span>
        <select class="ic-select ic-select--sm" data-ic-mod-sel aria-label="${esc(wt('ic.select_module', 'Модуль'))}" style="max-width:170px;">
          ${modules.map((m) => `<option value="${esc(m.id)}" ${m.id === this.selectedModuleId ? 'selected' : ''}>${esc(m.name || m.id)}</option>`).join('')}
        </select>
        <span style="font-size:12px;color:var(--color-text-muted);" aria-hidden="true">→</span>
        <select class="ic-select ic-select--sm" data-ic-topic-sel aria-label="${esc(wt('ic.select_topic', 'Тема'))}" style="max-width:190px;">
          ${topics.length
            ? topics.map((t) => `<option value="${esc(t.id)}" ${t.id === this.selectedTopicId ? 'selected' : ''}>${esc(t.name || t.id)}</option>`).join('')
            : `<option value="">${esc(wt('ic.no_topics', 'Нет тем в модуле'))}</option>`}
        </select>
      `;

      const modSel = container.querySelector('[data-ic-mod-sel]');
      const topicSel = container.querySelector('[data-ic-topic-sel]');

      modSel?.addEventListener('change', () => {
        this.selectedModuleId = modSel.value;
        const nextMod = this.getSelectedModule();
        const nextTopics = Array.isArray(nextMod?.topics) ? nextMod.topics : [];
        this.selectedTopicId = nextTopics[0]?.id || '';
        this.renderTargetSelectors(container, onChange);
        if (typeof onChange === 'function') onChange(this.selectedModuleId, this.selectedTopicId);
      });

      topicSel?.addEventListener('change', () => {
        this.selectedTopicId = topicSel.value;
        if (typeof onChange === 'function') onChange(this.selectedModuleId, this.selectedTopicId);
      });
    }

    /**
     * Read NDJSON progress/result stream (used by /api/editor/import/confirm and /api/complexes/import/confirm).
     */
    async readNdjsonStream(resp, onProgress) {
      const contentType = (resp.headers.get('content-type') || '').toLowerCase();
      if (!resp.ok || contentType.includes('application/json')) {
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || data?.ok === false) {
          throw new Error(data?.message || data?.error || `HTTP ${resp.status}`);
        }
        return data;
      }

      if (!resp.body || typeof resp.body.getReader !== 'function') {
        const raw = await resp.text();
        const lines = raw.split(/\r?\n/).filter((l) => l.trim());
        let finalResult = null;
        for (const line of lines) {
          const obj = JSON.parse(line);
          if (obj.type === 'progress' && typeof onProgress === 'function') onProgress(obj);
          if (obj.type === 'error') throw new Error(obj.error || 'Import stream error');
          if (obj.type === 'result') finalResult = obj.data;
        }
        return finalResult || { ok: true };
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let finalResult = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n');
        buffer = parts.pop() || '';
        for (const line of parts) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          let obj;
          try {
            obj = JSON.parse(trimmed);
          } catch (_) {
            continue;
          }
          if (obj.type === 'progress' && typeof onProgress === 'function') {
            onProgress(obj);
          } else if (obj.type === 'error') {
            throw new Error(obj.error || 'Import stream error');
          } else if (obj.type === 'result') {
            finalResult = obj.data;
          }
        }
      }

      if (buffer.trim()) {
        try {
          const obj = JSON.parse(buffer.trim());
          if (obj.type === 'error') throw new Error(obj.error || 'Import stream error');
          if (obj.type === 'result') finalResult = obj.data;
        } catch (err) {
          if (err && err.message && !String(err.message).includes('JSON')) throw err;
        }
      }

      return finalResult || { ok: true };
    }

    // -------------------------------------------------------------------------
    // Paused Drafts Management (Client Text Drafts FIFO max 5 + Server Studio FIFO max 3)
    // -------------------------------------------------------------------------

    readTextDrafts() {
      try {
        const raw = localStorage.getItem(TEXT_DRAFTS_KEY);
        const list = JSON.parse(raw || '[]');
        return Array.isArray(list) ? list : [];
      } catch (_) {
        return [];
      }
    }

    saveTextDraft({ id, title, text, moduleId, topicId, step = 1, taskCount = 0, parsedPayload = null, includedIndices = null }) {
      const drafts = this.readTextDrafts();
      const draftId = id || makeId('txtdraft');
      const next = {
        id: draftId,
        flow: 'text',
        title: title || wt('ic.draft_text_default', 'Черновик текстового импорта'),
        text: String(text || ''),
        moduleId: moduleId || this.selectedModuleId || '',
        topicId: topicId || this.selectedTopicId || '',
        step,
        taskCount: Number(taskCount || 0),
        parsedPayload: parsedPayload || null,
        includedIndices: Array.isArray(includedIndices) ? includedIndices : null,
        updatedAt: new Date().toISOString(),
      };
      const filtered = drafts.filter((d) => d.id !== draftId);
      filtered.unshift(next);
      try {
        localStorage.setItem(TEXT_DRAFTS_KEY, JSON.stringify(filtered.slice(0, MAX_TEXT_DRAFTS)));
      } catch (err) {
        console.warn('[ImportCenter] Failed to persist text draft:', err);
      }
      return next;
    }

    deleteTextDraft(draftId) {
      const drafts = this.readTextDrafts().filter((d) => d.id !== draftId);
      try {
        localStorage.setItem(TEXT_DRAFTS_KEY, JSON.stringify(drafts));
      } catch (_) {}
    }

    async loadStudioSessions() {
      try {
        const resp = await fetch('/api/editor/studio/sessions?limit=3', { credentials: 'same-origin' });
        const data = await resp.json().catch(() => ({}));
        if (resp.ok && data?.ok && Array.isArray(data.sessions)) {
          this.serverStudioSessions = data.sessions;
        } else {
          this.serverStudioSessions = [];
        }
      } catch (_) {
        this.serverStudioSessions = [];
      }
    }

    async deleteStudioSession(sessionId) {
      try {
        await fetch(`/api/editor/studio/sessions/${encodeURIComponent(sessionId)}`, {
          method: 'DELETE',
          credentials: 'same-origin',
        });
      } catch (_) {}
      this.serverStudioSessions = this.serverStudioSessions.filter((s) => (s.session_id || s.id) !== sessionId);
    }

    _resolveCatalogPathLabel(moduleId, topicId) {
      if (!moduleId && !topicId) return '';
      const mod = this.catalogModules.find((m) => m.id === moduleId);
      const topic = mod && Array.isArray(mod.topics) ? mod.topics.find((t) => t.id === topicId) : null;
      const modName = mod?.name || moduleId || '';
      const topicName = topic?.name || topicId || '';
      if (modName && topicName) return `${modName} → ${topicName}`;
      return topicName || modName;
    }

    getAllPausedDrafts() {
      const textItems = this.readTextDrafts().map((d) => {
        const rel = formatRelativeTime(d.updatedAt);
        const parts = [wt('ic.card_text_title', 'Задания из текста')];
        if (d.taskCount > 0) parts.push(wt('ic.stat_tasks_n', 'Заданий: {n}', { n: d.taskCount }));
        if (rel) parts.push(rel);
        return {
          id: d.id,
          kind: 'text',
          icon: 'abc',
          title: d.title || this._resolveCatalogPathLabel(d.moduleId, d.topicId) || wt('ic.draft_text_default', 'Черновик текстового импорта'),
          meta: parts.join(' · '),
          updatedAt: d.updatedAt || '',
          raw: d,
        };
      });

      const studioItems = (this.serverStudioSessions || []).map((s, idx) => {
        const sid = String(s.session_id || s.id || `studio_${idx}`).trim();
        const modId = s.module_id || s.selectedModuleId || '';
        const topId = s.topic_id || s.selectedTopicId || '';
        const targetLabel = this._resolveCatalogPathLabel(modId, topId);
        const summaryLine = String(s.human_summary || s.title || '').split(/\r?\n/)[0].trim();
        const recsCount = Array.isArray(s.recommendations) ? s.recommendations.length : 0;
        const tasksCount = Array.isArray(s.tasks) ? s.tasks.length : 0;
        const ts = s.updated_at || s.created_at || '';
        const rel = formatRelativeTime(ts);

        const label = summaryLine
          || targetLabel
          || `${wt('ic.draft_studio_default', 'Незавершённая генерация по теории')} #${idx + 1}`;
        const parts = [wt('ic.card_studio_title', 'Задания из теории (ИИ)')];
        if (targetLabel && label !== targetLabel) parts.push(targetLabel);
        if (tasksCount > 0) parts.push(wt('ic.stat_tasks_n', 'Заданий: {n}', { n: tasksCount }));
        else if (recsCount > 0) parts.push(wt('ic.studio_recs_found', 'Рекомендаций: {n}', { n: recsCount }));
        if (rel) parts.push(rel);

        return {
          id: sid,
          kind: 'studio',
          icon: 'auto_awesome',
          title: label,
          meta: parts.join(' · '),
          updatedAt: ts,
          raw: s,
        };
      });

      return [...textItems, ...studioItems].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    }

    // -------------------------------------------------------------------------
    // Subbar, Stepper & Footer Orchestration
    // -------------------------------------------------------------------------

    setSubbar({ visible = true, title = '', backLabel = null, onBack = null, steps = [], activeStep = 0, showTarget = false, onTargetChange = null, rightHtml = '' } = {}) {
      if (!visible) {
        this.subbarEl?.classList.add('is-hidden');
        this._backHandler = null;
        return;
      }
      this.subbarEl?.classList.remove('is-hidden');
      this._backHandler = onBack || (() => this.openHub());
      if (this.backLabelEl) {
        this.backLabelEl.textContent = backLabel || wt('ic.back_hub', 'К выбору источника');
      }
      if (this.subbarTitleEl) {
        this.subbarTitleEl.textContent = title;
        this.subbarTitleEl.title = title;
      }
      if (this.stepperEl) {
        if (!steps.length) {
          this.stepperEl.innerHTML = '';
        } else {
          this.stepperEl.innerHTML = steps.map((label, idx) => {
            const stateClass = idx < activeStep ? 'is-done' : (idx === activeStep ? 'is-active' : '');
            return `
              <span class="ic-step-chip ${stateClass}">
                <span class="ic-step-chip__num">${idx < activeStep ? '✓' : idx + 1}</span>
                <span>${esc(label)}</span>
              </span>
            `;
          }).join('');
        }
      }
      if (this.subbarRightEl) {
        if (showTarget) {
          this.renderTargetSelectors(this.subbarRightEl, onTargetChange);
        } else {
          this.subbarRightEl.innerHTML = rightHtml || '';
        }
      }
    }

    setFooter({ visible = false, leftHtml = '', rightHtml = '' } = {}) {
      if (!visible) {
        this.footerEl?.classList.add('is-hidden');
        if (this.footerLeftEl) this.footerLeftEl.innerHTML = '';
        if (this.footerRightEl) this.footerRightEl.innerHTML = '';
        return;
      }
      this.footerEl?.classList.remove('is-hidden');
      if (this.footerLeftEl) this.footerLeftEl.innerHTML = leftHtml;
      if (this.footerRightEl) this.footerRightEl.innerHTML = rightHtml;
    }

    // -------------------------------------------------------------------------
    // Start Hub View
    // -------------------------------------------------------------------------

    openHub() {
      this._cleanupActiveFlow();
      this._updateUrlQuery('');
      this.loadStudioSessions().then(() => {
        if (!this.activeFlowKey) this.renderHub();
      });
      this.renderHub();
    }

    renderHub(options = {}) {
      this.setSubbar({ visible: false });
      this.setFooter({ visible: false });

      let drafts = this.getAllPausedDrafts();
      if (options.forceDemoPaused && !drafts.length) {
        drafts = [
          {
            id: 'demo_paused_1',
            kind: 'text',
            icon: 'abc',
            title: wt('ic.demo_paused_title', 'Контрольный пакет по механике'),
            meta: `${wt('ic.card_text_title', 'Задания из текста')} · ${wt('ic.stat_tasks_n', 'Заданий: {n}', { n: 4 })} · ${wt('ic.time_just_now', 'только что')}`,
            updatedAt: new Date().toISOString(),
            raw: null,
          },
        ];
      }
      const visibleDrafts = this.pausedExpanded ? drafts : drafts.slice(0, VISIBLE_DRAFTS_COLLAPSED);
      const hiddenCount = Math.max(0, drafts.length - VISIBLE_DRAFTS_COLLAPSED);

      const cards = [
        {
          flow: 'text',
          icon: 'abc',
          wide: false,
          title: wt('ic.card_text_title', 'Задания из текста'),
          desc: wt('ic.card_text_desc', 'Вставьте разметку заданий и проверьте каждое перед сохранением.'),
          meta: wt('ic.card_text_meta', 'Тест · Открытый ответ · Последовательность · Поиск ошибок · Утверждения'),
        },
        {
          flow: 'zip',
          icon: 'folder_zip',
          wide: false,
          title: wt('ic.card_zip_title', 'Задания из архива'),
          desc: wt('ic.card_zip_desc', 'Загрузите ZIP-архив ACTRA с заданиями и изображениями.'),
          meta: wt('ic.card_zip_meta', 'ZIP до 200 МБ · изображения и области клика сохраняются'),
        },
        {
          flow: 'studio',
          icon: 'auto_awesome',
          wide: false,
          title: wt('ic.card_studio_title', 'Задания из теории (ИИ)'),
          desc: wt('ic.card_studio_desc', 'Разберите конспект на учебные единицы и соберите задания через ИИ.'),
          meta: wt('ic.card_studio_meta', 'Любой текст или конспект · промпты для ИИ · проверка перед сохранением'),
        },
        {
          flow: 'theory',
          icon: 'description',
          wide: true,
          title: wt('ic.card_theory_title', 'Теория из файла'),
          desc: wt('ic.card_theory_desc', 'Импортируйте конспект из документа в Центр теории с предпросмотром.'),
          meta: wt('ic.card_theory_meta', 'Markdown · DOCX · HTML · TXT · ZIP с изображениями'),
        },
        {
          flow: 'complex',
          icon: 'inventory_2',
          wide: true,
          title: wt('ic.card_complex_title', 'Импорт комплекса'),
          desc: wt('ic.card_complex_desc', 'Добавьте готовый комплекс по коду доступа автора или из ZIP-архива.'),
          meta: wt('ic.card_complex_meta', 'Код доступа · ZIP-архив комплекса'),
        },
      ];

      this.stageEl.innerHTML = `
        <div class="ic-hub">
          <div class="ic-hub__inner">
            <div>
              <h1 class="ic-hub__title">${esc(wt('ic.hub_title', 'Центр импорта'))}</h1>
              <p class="ic-hub__sub">${esc(wt('ic.hub_subtitle', 'Выберите, что и откуда нужно добавить в рабочее пространство.'))}</p>
            </div>

            <div class="ic-cards-grid" role="list" data-onboarding-target="import-hub-cards">
              ${cards.map((c) => `
                <button type="button" class="ic-entry-card ${c.wide ? 'ic-entry-card--wide' : ''}" data-ic-open-flow="${esc(c.flow)}" data-onboarding-target="import-hub-${esc(c.flow)}-card" role="listitem">
                  <div class="ic-entry-card__top">
                    <div class="ic-entry-card__lead">
                      <span class="ic-entry-card__icon" aria-hidden="true">
                        <span class="material-symbols-outlined" style="font-size:22px">${esc(c.icon)}</span>
                      </span>
                      <h2 class="ic-entry-card__title">${esc(c.title)}</h2>
                    </div>
                    <span class="material-symbols-outlined" style="font-size:18px;color:var(--color-text-muted)" aria-hidden="true">arrow_forward</span>
                  </div>
                  <p class="ic-entry-card__desc">${esc(c.desc)}</p>
                  <div class="ic-entry-card__meta">${esc(c.meta)}</div>
                </button>
              `).join('')}
            </div>

            <section class="ic-paused ${drafts.length ? '' : 'is-hidden'}" data-onboarding-target="import-paused-section" aria-label="${esc(wt('ic.paused_title', 'Незавершённые импорты'))}">
              <div class="ic-paused__head">
                <div style="display:flex;align-items:center;gap:8px;">
                  <span class="material-symbols-outlined" style="font-size:18px;color:var(--color-text-secondary)" aria-hidden="true">pause_circle</span>
                  <strong style="font-size:13px;">${esc(wt('ic.paused_title', 'Незавершённые импорты'))}</strong>
                  <span class="ic-pill ic-pill--neutral">${drafts.length}</span>
                </div>
                ${hiddenCount > 0 ? `
                  <button type="button" class="ic-btn ic-btn--sm" data-ic-toggle-paused>
                    ${this.pausedExpanded
                      ? esc(wt('ic.paused_collapse', 'Свернуть'))
                      : esc(wt('ic.paused_show_more', 'Показать ещё {n}', { n: hiddenCount }))}
                  </button>
                ` : ''}
              </div>
              <div class="ic-paused__list">
                ${visibleDrafts.map((d) => `
                  <div class="ic-paused__item">
                    <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                      <span class="material-symbols-outlined" style="font-size:18px;color:var(--color-primary);flex-shrink:0" aria-hidden="true">${esc(d.icon)}</span>
                      <div style="min-width:0;">
                        <div class="ic-truncate" style="font-weight:600;color:var(--color-text-main);" title="${esc(d.title)}">${esc(d.title)}</div>
                        <div class="ic-truncate" style="font-size:11px;color:var(--color-text-secondary);margin-top:2px;" title="${esc(d.meta)}">${esc(d.meta)}</div>
                      </div>
                    </div>
                    <div style="display:flex;align-items:center;gap:10px;flex-shrink:0;">
                      <button type="button" class="ic-btn ic-btn--sm ic-btn--primary" data-ic-resume-kind="${esc(d.kind)}" data-ic-resume-id="${esc(d.id)}">
                        ${esc(wt('ic.paused_resume', 'Продолжить'))}
                      </button>
                      <button type="button" class="ic-btn ic-btn--sm ic-btn--icon ic-btn--ghost" data-ic-delete-kind="${esc(d.kind)}" data-ic-delete-id="${esc(d.id)}" title="${esc(wt('ic.paused_delete', 'Удалить черновик'))}" aria-label="${esc(wt('ic.paused_delete', 'Удалить черновик'))}">
                        <span class="material-symbols-outlined" style="font-size:16px" aria-hidden="true">close</span>
                      </button>
                    </div>
                  </div>
                `).join('')}
              </div>
            </section>
          </div>
        </div>
      `;

      this.stageEl.querySelectorAll('[data-ic-open-flow]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.openFlow(btn.getAttribute('data-ic-open-flow'));
        });
      });

      this.stageEl.querySelector('[data-ic-toggle-paused]')?.addEventListener('click', () => {
        this.pausedExpanded = !this.pausedExpanded;
        this.renderHub();
      });

      this.stageEl.querySelectorAll('[data-ic-resume-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const kind = btn.getAttribute('data-ic-resume-kind');
          const id = btn.getAttribute('data-ic-resume-id');
          const draft = drafts.find((d) => d.kind === kind && d.id === id);
          if (!draft) return;
          if (kind === 'text') {
            this.openFlow('text', { draft: draft.raw });
          } else if (kind === 'studio') {
            this.openFlow('studio', { session: draft.raw });
          }
        });
      });

      this.stageEl.querySelectorAll('[data-ic-delete-id]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const kind = btn.getAttribute('data-ic-delete-kind');
          const id = btn.getAttribute('data-ic-delete-id');
          const confirmed = (global.NotificationUI && typeof global.NotificationUI.confirm === 'function')
            ? await global.NotificationUI.confirm({
                title: wt('ic.paused_delete', 'Удалить черновик'),
                message: wt('ic.paused_delete_confirm', 'Удалить этот незавершённый импорт без возможности восстановления?'),
                confirmText: wt('ic.btn_delete', 'Удалить'),
                cancelText: wt('ic.btn_cancel', 'Отмена'),
              })
            : window.confirm(wt('ic.paused_delete_confirm', 'Удалить этот незавершённый импорт без возможности восстановления?'));
          if (!confirmed) return;
          if (kind === 'text') {
            this.deleteTextDraft(id);
          } else if (kind === 'studio') {
            await this.deleteStudioSession(id);
          }
          this.renderHub();
        });
      });
    }

    // -------------------------------------------------------------------------
    // Flow Routing & Success Screen
    // -------------------------------------------------------------------------

    getFlowFactory(flowKey) {
      const map = {
        text: global.ImportFlowTasksText,
        zip: global.ImportFlowTasksZip,
        theory: global.ImportFlowTheoryFile,
        studio: global.ImportFlowAiStudio,
        complex: global.ImportFlowComplexImport,
      };
      return map[flowKey] || null;
    }

    _cleanupActiveFlow() {
      if (this.activeFlowInstance && typeof this.activeFlowInstance.destroy === 'function') {
        try {
          this.activeFlowInstance.destroy();
        } catch (_) {}
      }
      this.activeFlowInstance = null;
      this.activeFlowKey = null;
    }

    _updateUrlQuery(flowKey) {
      try {
        const url = new URL(window.location.href);
        if (flowKey) {
          url.searchParams.set('flow', flowKey);
        } else {
          url.searchParams.delete('flow');
        }
        window.history.replaceState({}, document.title, url.pathname + (url.search || ''));
      } catch (_) {}
    }

    openFlow(flowKey, options = {}) {
      const factory = this.getFlowFactory(flowKey);
      if (!factory) {
        this.openHub();
        return;
      }
      this._cleanupActiveFlow();
      this.activeFlowKey = flowKey;
      this._updateUrlQuery(flowKey);
      this.activeFlowInstance = factory.create(this, this.stageEl, options);
      if (this.activeFlowInstance && typeof this.activeFlowInstance.start === 'function') {
        this.activeFlowInstance.start();
      }
    }

    renderSuccessScreen({ title, subtitle, stats = [], primaryAction = null, secondaryAction = null }) {
      this.setSubbar({
        visible: true,
        title: wt('ic.success_bar_title', 'Импорт завершён'),
        backLabel: wt('ic.back_hub', 'К выбору источника'),
        onBack: () => this.openHub(),
      });
      this.setFooter({ visible: false });

      this.stageEl.innerHTML = `
        <div class="ic-scroll-wrap" style="display:flex;">
          <div class="ic-card ic-center-card">
            <div style="width:56px;height:56px;border-radius:999px;display:inline-flex;align-items:center;justify-content:center;background:var(--color-component-pill-success-bg);color:var(--color-component-pill-success-fg);border:1px solid var(--color-component-pill-success-border);">
              <span class="material-symbols-outlined" style="font-size:28px" aria-hidden="true">check_circle</span>
            </div>
            <h2 style="margin:0;font-size:20px;font-weight:800;">${esc(title)}</h2>
            ${subtitle ? `<p style="margin:0;font-size:13.5px;color:var(--color-text-secondary);line-height:1.5;">${esc(subtitle)}</p>` : ''}
            ${stats.length ? `
              <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:8px;margin-top:4px;">
                ${stats.map((s) => `<span class="ic-pill ic-pill--${esc(s.tone || 'neutral')}">${esc(s.label)}</span>`).join('')}
              </div>
            ` : ''}
            <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:10px;">
              ${primaryAction ? `<button type="button" class="ic-btn ic-btn--primary" data-ic-success-primary>${esc(primaryAction.label)}</button>` : ''}
              ${secondaryAction ? `<button type="button" class="ic-btn" data-ic-success-secondary>${esc(secondaryAction.label)}</button>` : ''}
              <button type="button" class="ic-btn" data-ic-success-hub>${esc(wt('ic.import_more', 'Импортировать ещё'))}</button>
            </div>
          </div>
        </div>
      `;

      if (primaryAction) {
        this.stageEl.querySelector('[data-ic-success-primary]')?.addEventListener('click', () => {
          if (typeof primaryAction.onClick === 'function') primaryAction.onClick();
          else if (primaryAction.href) window.location.href = primaryAction.href;
        });
      }
      if (secondaryAction) {
        this.stageEl.querySelector('[data-ic-success-secondary]')?.addEventListener('click', () => {
          if (typeof secondaryAction.onClick === 'function') secondaryAction.onClick();
          else if (secondaryAction.href) window.location.href = secondaryAction.href;
        });
      }
      this.stageEl.querySelector('[data-ic-success-hub]')?.addEventListener('click', () => this.openHub());
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const shell = new ImportCenterShell();
    global.ActraImportCenter = shell;
    shell.init();
  });
})(window);
