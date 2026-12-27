(function (global) {
  'use strict';

  function wt(key, fallback, params) {
    let out = fallback;
    if (global.i18n && typeof global.i18n.t === 'function') {
      const v = global.i18n.t(key);
      if (v && v !== key) out = v;
    }
    if (params && typeof out === 'string') {
      out = out.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : `{${k}}`));
    }
    return out;
  }

  function resolveDisplayKind(task) {
    if (!task || typeof task !== 'object') return 'unknown';
    const explicit = String(task.display_kind || '').trim().toLowerCase();
    if (explicit && explicit !== 'click') return explicit;

    const rawType = String(task.type || task.task_type || '').trim().toLowerCase();
    const data = (task.data && typeof task.data === 'object') ? task.data : task;
    const content = (data.content && typeof data.content === 'object') ? data.content : {};
    const mode = String(data.mode || content.mode || '').trim().toLowerCase();
    const subtype = String(data.subtype || task.subtype || content.subtype || '').trim().toLowerCase();

    if (rawType === 'click' || rawType === 'error_detection' || rawType === 'click_words' || rawType === 'click_text') {
      if (
        rawType === 'click_words' ||
        mode === 'text_errors' ||
        mode === 'word_errors' ||
        Array.isArray(data.error_spans) ||
        Array.isArray(data.error_indices) ||
        Array.isArray(content.error_spans)
      ) {
        return 'text_errors';
      }
      if (
        rawType === 'click_text' ||
        mode === 'text_choice' ||
        (subtype === 'error_detection' && (Array.isArray(data.options) || Array.isArray(content.options)))
      ) {
        return 'text_choice';
      }
      if (subtype === 'error_detection') return 'text_errors';
      return 'click_image';
    }

    if (rawType === 'sequence' || rawType === 'sequence_assembly') return 'sequence_assembly';
    if (rawType === 'open_answer' || rawType === 'open') return 'open_answer';
    if (rawType === 'test') return 'test';
    if (rawType === 'draw') return 'draw';
    if (rawType === 'image_labeling') return 'image_labeling';
    return rawType || 'unknown';
  }

  function getKindMeta(taskOrKind) {
    const kind = typeof taskOrKind === 'string' ? taskOrKind : resolveDisplayKind(taskOrKind);
    const catalog = {
      text_errors: {
        kind: 'text_errors',
        icon: 'spellcheck',
        label: wt('ic.kind_text_errors', 'Поиск ошибок в тексте'),
      },
      text_choice: {
        kind: 'text_choice',
        icon: 'fact_check',
        label: wt('ic.kind_text_choice', 'Выбор утверждений'),
      },
      click_image: {
        kind: 'click_image',
        icon: 'ads_click',
        label: wt('ic.kind_click_image', 'Клик по изображению'),
      },
      test: {
        kind: 'test',
        icon: 'quiz',
        label: wt('ic.kind_test', 'Тест'),
      },
      open_answer: {
        kind: 'open_answer',
        icon: 'edit_note',
        label: wt('ic.kind_open_answer', 'Открытый ответ'),
      },
      sequence_assembly: {
        kind: 'sequence_assembly',
        icon: 'format_list_numbered',
        label: wt('ic.kind_sequence', 'Последовательность'),
      },
      draw: {
        kind: 'draw',
        icon: 'draw',
        label: wt('ic.kind_draw', 'Рисование на изображении'),
      },
      image_labeling: {
        kind: 'image_labeling',
        icon: 'label',
        label: wt('ic.kind_image_labeling', 'Подписи на рисунке'),
      },
    };
    return catalog[kind] || {
      kind: kind || 'unknown',
      icon: 'task',
      label: kind || wt('ic.kind_unknown', 'Задание'),
    };
  }

  global.ImportTaskKindRegistry = {
    wt,
    resolveDisplayKind,
    getKindMeta,
  };
})(window);
