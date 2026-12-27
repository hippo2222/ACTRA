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

  function resolveTextErrorSpans(text, data) {
    const rawSpans = Array.isArray(data.error_spans) && data.error_spans.length
      ? data.error_spans
      : (Array.isArray(data.content?.error_spans) ? data.content.error_spans : []);
    if (rawSpans.length) {
      return rawSpans
        .map((s) => ({ start: Number(s.start), end: Number(s.end) }))
        .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start)
        .sort((a, b) => a.start - b.start);
    }

    const indices = Array.isArray(data.error_indices) && data.error_indices.length
      ? data.error_indices
      : (Array.isArray(data.content?.error_indices) ? data.content.error_indices : []);
    if (!indices.length || !text) return [];

    const idxSet = new Set(indices.map((n) => Number(n)));
    const spans = [];
    const wordRe = /\S+/g;
    let m;
    let wi = 0;
    while ((m = wordRe.exec(text)) !== null) {
      if (idxSet.has(wi)) {
        spans.push({ start: m.index, end: m.index + m[0].length });
      }
      wi += 1;
    }
    return spans;
  }

  function mergeAdjacentSpans(text, spans) {
    if (!spans.length) return [];
    const out = [{ start: spans[0].start, end: spans[0].end }];
    for (let i = 1; i < spans.length; i += 1) {
      const prev = out[out.length - 1];
      const cur = spans[i];
      const between = text.slice(prev.end, cur.start);
      if (cur.start <= prev.end || /^\s+$/.test(between)) {
        prev.end = Math.max(prev.end, cur.end);
      } else {
        out.push({ start: cur.start, end: cur.end });
      }
    }
    return out;
  }

  function renderTextErrors(task, data, isSolution) {
    const content = data.content || {};
    const promptText = String(data.prompt || content.prompt || task.prompt || '').trim();
    const rawText = String(data.text || content.text || '').trim();
    const refText = String(data.reference_text || content.reference_text || '').trim();
    const spans = resolveTextErrorSpans(rawText, data);
    const merged = mergeAdjacentSpans(rawText, spans);

    let passageHtml = '';
    if (!rawText) {
      passageHtml = `<div class="ic-passage" style="color:var(--color-text-muted);">${esc(wt('ic.preview_empty_text', 'Текст задания не указан'))}</div>`;
    } else if (isSolution) {
      let cur = 0;
      const parts = [];
      merged.forEach((sp) => {
        const s = Math.max(cur, Math.min(rawText.length, sp.start));
        const e = Math.max(s, Math.min(rawText.length, sp.end));
        if (s > cur) parts.push(esc(rawText.slice(cur, s)));
        if (e > s) parts.push(`<mark class="ic-err-mark">${esc(rawText.slice(s, e))}</mark>`);
        cur = e;
      });
      if (cur < rawText.length) parts.push(esc(rawText.slice(cur)));
      passageHtml = `<div class="ic-passage">${parts.join('')}</div>`;
    } else {
      const tokens = rawText.split(/(\s+)/);
      let wi = 0;
      const rendered = tokens.map((tok) => {
        if (!tok || /^\s+$/.test(tok)) return esc(tok);
        const idx = wi;
        wi += 1;
        return `<span class="ic-word-btn" data-try-word="${idx}">${esc(tok)}</span>`;
      }).join('');
      passageHtml = `
        <div class="ic-passage" data-try-passage>${rendered}</div>
        <div style="font-size:11.5px;color:var(--color-text-secondary);display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px;">
          <span data-try-feedback>${esc(wt('ic.preview_try_words_hint', 'Нажимайте на ошибочные слова, чтобы проверить механику как ученик.'))}</span>
          <button type="button" class="ic-btn ic-btn--sm" data-try-check>${esc(wt('ic.preview_try_check', 'Проверить выбор'))}</button>
        </div>
      `;
    }

    const fragmentsHtml = isSolution && merged.length
      ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11.5px;">
          <span style="color:var(--color-text-secondary);font-weight:600;">${esc(wt('ic.preview_error_fragments', 'Ошибочные фрагменты ({count}):', { count: merged.length }))}</span>
          ${merged.map((sp, i) => `<span class="ic-pill ic-pill--neutral">${i + 1}. ${esc(rawText.slice(sp.start, sp.end).trim())}</span>`).join('')}
        </div>`
      : '';

    const refHtml = isSolution && refText
      ? `<div class="ic-alert ic-alert--success" style="flex-direction:column;gap:4px;">
          <strong>${esc(wt('ic.preview_reference_text', 'Верная формулировка'))}</strong>
          <span>${esc(refText)}</span>
        </div>`
      : '';

    return `
      ${promptText ? `<div style="font-size:14px;font-weight:600;color:var(--color-text-main);">${esc(promptText)}</div>` : ''}
      ${passageHtml}
      ${fragmentsHtml}
      ${refHtml}
    `;
  }

  function buildCorrectIndexSet(rawIndices) {
    if (!Array.isArray(rawIndices)) return null;
    const set = new Set();
    rawIndices.forEach((v) => {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 0) set.add(n);
    });
    return set.size ? set : null;
  }

  function renderChoiceOptions(options, isSolution, correctIndexSet = null) {
    if (!Array.isArray(options) || !options.length) {
      return `<div style="font-size:12.5px;color:var(--color-text-muted);">${esc(wt('ic.preview_no_options', 'Варианты ответов отсутствуют'))}</div>`;
    }
    return options.map((opt, idx) => {
      const isObj = opt && typeof opt === 'object';
      const text = isObj ? String(opt.text || opt.label || opt.value || '') : String(opt || '');
      const isCorr = Boolean((isObj && (opt.is_correct || opt.correct)) || (correctIndexSet && correctIndexSet.has(idx)));
      const show = isSolution && isCorr;
      return `
        <div class="ic-opt ${show ? 'is-correct' : ''}">
          <span class="material-symbols-outlined" style="font-size:17px;flex-shrink:0;">${show ? 'check_circle' : 'radio_button_unchecked'}</span>
          <span>${esc(text)}</span>
        </div>
      `;
    }).join('');
  }

  function renderTest(task, data, isSolution, activeQIndex) {
    const content = data.content || {};
    const questions = Array.isArray(data.questions) && data.questions.length
      ? data.questions
      : (Array.isArray(content.questions) && content.questions.length
        ? content.questions
        : [{ question: data.prompt || content.question || task.prompt || '', answers: data.options || content.options || [], correct_answers: data.correct_answers || content.correct_answers }]);

    const idx = Math.max(0, Math.min(Number(activeQIndex) || 0, questions.length - 1));
    const q = questions[idx] || {};
    const qText = String(q.question || q.text || q.prompt || data.prompt || '').trim();
    const opts = Array.isArray(q.answers) && q.answers.length
      ? q.answers
      : (Array.isArray(q.options) ? q.options : []);
    const corrSet = buildCorrectIndexSet(
      q.correct_answers || q.correct_indices || (questions.length === 1 ? (data.correct_answers || data.correct_indices) : null)
    );

    const navHtml = questions.length > 1
      ? `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          <span style="font-size:11.5px;font-weight:600;color:var(--color-text-secondary);">${esc(wt('ic.preview_questions_label', 'Вопросы:'))}</span>
          ${questions.map((_, i) => `<button type="button" class="ic-btn ic-btn--sm ${i === idx ? 'ic-btn--primary' : ''}" data-preview-q="${i}">${i + 1}</button>`).join('')}
        </div>`
      : '';

    return `
      ${navHtml}
      ${qText ? `<div style="font-size:14px;font-weight:600;color:var(--color-text-main);">${esc(qText)}</div>` : ''}
      <div>${renderChoiceOptions(opts, isSolution, corrSet)}</div>
    `;
  }

  function renderOpenAnswer(task, data, isSolution) {
    const content = data.content || {};
    const q0 = (Array.isArray(data.questions) && data.questions[0]) || (Array.isArray(content.questions) && content.questions[0]) || {};
    const promptText = String(q0.question || data.question || data.prompt || content.question || task.prompt || '').trim();
    const refText = String(q0.reference_answer || data.reference_answer || data.ideal_answer || content.reference_answer || '').trim();
    const rawKw = q0.keywords || data.keywords || content.keywords || [];
    const keywords = (Array.isArray(rawKw) ? rawKw : [])
      .flatMap((k) => String(typeof k === 'object' && k ? (k.text || k.keyword || '') : k).split(','))
      .map((s) => s.trim())
      .filter(Boolean);

    return `
      ${promptText ? `<div style="font-size:14px;font-weight:600;color:var(--color-text-main);">${esc(promptText)}</div>` : ''}
      <div class="ic-passage" style="color:${isSolution ? 'var(--color-text-main)' : 'var(--color-text-muted)'};">
        ${isSolution
          ? (refText ? esc(refText) : esc(wt('ic.preview_no_reference', 'Эталонный ответ не указан')))
          : esc(wt('ic.preview_student_open_placeholder', 'Поле для свободного ответа ученика…'))}
      </div>
      ${isSolution && keywords.length ? `
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:11.5px;">
          <span style="color:var(--color-text-secondary);font-weight:600;">${esc(wt('ic.preview_keywords', 'Ключевые понятия:'))}</span>
          ${keywords.map((k) => `<span class="ic-pill ic-pill--neutral">${esc(k)}</span>`).join('')}
        </div>` : ''}
    `;
  }

  function renderSequence(task, data, isSolution) {
    const content = data.content || {};
    const promptText = String(data.prompt || content.prompt || task.prompt || '').trim();
    const elementsMap = {};
    const rawElements = data.elements || content.elements || {};
    if (Array.isArray(rawElements)) {
      rawElements.forEach((el, i) => {
        if (el && typeof el === 'object') {
          elementsMap[String(el.id || `element_${i + 1}`)] = String(el.text || el.label || el.name || el.id || '');
        } else {
          elementsMap[String(el)] = String(el);
        }
      });
    } else if (rawElements && typeof rawElements === 'object') {
      Object.entries(rawElements).forEach(([k, v]) => {
        elementsMap[String(k)] = typeof v === 'object' && v ? String(v.text || v.label || k) : String(v);
      });
    }

    const levelNames = data.level_names || content.level_names || {};
    const rawLevels = data.levels || content.levels || {};
    const levels = [];
    if (Array.isArray(rawLevels)) {
      rawLevels.forEach((lvl, i) => {
        const blocks = Array.isArray(lvl?.blocks) ? lvl.blocks : (Array.isArray(lvl?.correct_blocks) ? lvl.correct_blocks : []);
        levels.push({
          num: i + 1,
          name: String(lvl?.label || lvl?.name || levelNames[String(i + 1)] || ''),
          items: blocks.map((b) => (typeof b === 'object' && b ? (elementsMap[b.id] || b.text || b.id) : (elementsMap[String(b)] || String(b)))),
        });
      });
    } else if (rawLevels && typeof rawLevels === 'object') {
      Object.keys(rawLevels)
        .sort((a, b) => Number(a) - Number(b))
        .forEach((k, i) => {
          const arr = Array.isArray(rawLevels[k]) ? rawLevels[k] : [rawLevels[k]];
          levels.push({
            num: Number(k) || (i + 1),
            name: String(levelNames[k] || ''),
            items: arr.map((id) => elementsMap[String(id)] || String(id)),
          });
        });
    }

    const allTexts = Object.values(elementsMap).filter(Boolean);
    const levelsHtml = levels.length
      ? levels.map((lvl) => `
          <div class="ic-seq-level">
            <div class="ic-seq-level__title">${esc(wt('ic.preview_level_num', 'Уровень {n}', { n: lvl.num }))}${lvl.name ? ` · ${esc(lvl.name)}` : ''}</div>
            ${isSolution
              ? `<div style="display:flex;flex-wrap:wrap;gap:6px;">${lvl.items.map((it) => `<span class="ic-pill ic-pill--success" style="white-space:normal;">${esc(it)}</span>`).join('')}</div>`
              : `<div style="font-size:12px;color:var(--color-text-secondary);">${esc(wt('ic.preview_level_slots', 'Слотов: {n}', { n: lvl.items.length }))}</div>`}
          </div>
        `).join('')
      : (allTexts.length
        ? allTexts.map((t, i) => `<div class="ic-opt ${isSolution ? 'is-correct' : ''}"><strong>${i + 1}.</strong><span>${esc(t)}</span></div>`).join('')
        : `<div style="font-size:12.5px;color:var(--color-text-muted);">${esc(wt('ic.preview_empty_sequence', 'Элементы последовательности не указаны'))}</div>`);

    const poolHtml = !isSolution && allTexts.length && levels.length
      ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
          <span style="width:100%;font-size:11.5px;font-weight:600;color:var(--color-text-secondary);">${esc(wt('ic.preview_pool_elements', 'Доступные элементы:'))}</span>
          ${allTexts.map((it) => `<span class="ic-pill ic-pill--neutral" style="white-space:normal;">${esc(it)}</span>`).join('')}
        </div>`
      : '';

    return `
      ${promptText ? `<div style="font-size:14px;font-weight:600;color:var(--color-text-main);">${esc(promptText)}</div>` : ''}
      <div>${levelsHtml}${poolHtml}</div>
    `;
  }

  function collectVisualShapes(data, content) {
    const rawTargets = Array.isArray(data.targets) ? data.targets
      : (Array.isArray(content.targets) ? content.targets : []);
    const rawRegions = Array.isArray(data.regions) ? data.regions
      : (Array.isArray(content.regions) ? content.regions : []);
    const rawAnnotations = Array.isArray(data.annotations) ? data.annotations
      : (Array.isArray(content.annotations) ? content.annotations : []);

    const source = rawTargets.length ? rawTargets : (rawRegions.length ? rawRegions : rawAnnotations);
    const palette = ['#2563eb', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4'];
    return source
      .filter((s) => s && typeof s === 'object')
      .map((s, idx) => {
        const shapeType = String(s.shape || s.type || '').toLowerCase();
        const points = Array.isArray(s.points) ? s.points : null;
        let x = typeof s.x === 'number' ? s.x : null;
        let y = typeof s.y === 'number' ? s.y : null;
        if (x === null && Array.isArray(s.point) && s.point.length >= 2) {
          x = Number(s.point[0]);
          y = Number(s.point[1]);
        }
        const radius = typeof s.radius === 'number' ? s.radius : null;
        const color = s.color || palette[idx % palette.length];
        const label = String(s.label || s.name || s.title || `${wt('ic.preview_target', 'Цель')} ${idx + 1}`).trim();
        let kind = 'polygon';
        if (shapeType === 'point' || shapeType === 'circle' || (!points && x !== null && y !== null)) {
          kind = 'circle';
        } else if (shapeType === 'freehand') {
          kind = 'freehand';
        }
        return { kind, points, x, y, radius, color, label, idx };
      });
  }

  function renderVisualImageTask(task, data, isSolution, displayKind) {
    const content = data.content || {};
    const promptText = String(data.prompt || content.prompt || task.prompt || '').trim();
    const zones = Array.isArray(data.zones) ? data.zones : (Array.isArray(content.zones) ? content.zones : []);
    const shapes = collectVisualShapes(data, content);

    const directDataImg = (typeof data.image === 'string' && data.image.startsWith('data:image/'))
      ? data.image
      : ((typeof content.image === 'string' && content.image.startsWith('data:image/')) ? content.image : '');
    const imgUrl = data.preview_image_data_url
      || data.image_asset_url
      || content.image_asset_url
      || data.image_url
      || content.image_url
      || directDataImg
      || '';

    const isLabeling = displayKind === 'image_labeling' || zones.length > 0;

    let overlayHtml = '';
    if (isLabeling && zones.length) {
      const zoneBoxes = zones.map((z, i) => {
        const r = z?.rect || {};
        const x = Number(r.x ?? 0);
        const y = Number(r.y ?? 0);
        const w = Number(r.width ?? 16);
        const h = Number(r.height ?? 8);
        const bg = isSolution ? (z.color || '#2563eb') : 'var(--color-surface-1)';
        const fg = isSolution ? '#ffffff' : 'var(--color-text-main)';
        const border = isSolution ? 'rgba(255,255,255,0.85)' : 'var(--color-primary)';
        const labelText = isSolution ? String(z.label || `#${i + 1}`) : `${i + 1}. ?`;
        return `<div style="position:absolute;left:${x}%;top:${y}%;width:${w}%;height:${h}%;background:${esc(bg)};color:${esc(fg)};border:1.5px solid ${esc(border)};border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:10.5px;font-weight:700;padding:0 4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,0.2);" title="${esc(z.label || '')}">${esc(labelText)}</div>`;
      }).join('');
      overlayHtml = `<div data-ic-vis-zones style="position:absolute;inset:0;pointer-events:none;">${zoneBoxes}</div>`;
    } else if (isSolution && shapes.length) {
      overlayHtml = `<svg data-ic-vis-svg="1" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;"></svg>`;
    }

    const imgHtml = imgUrl
      ? `<div style="text-align:center;background:var(--color-bg-main);border:1px solid var(--color-border-normal,var(--color-border-subtle));border-radius:0.65rem;padding:12px;">
          <div style="position:relative;display:inline-block;max-width:100%;line-height:0;">
            <img data-ic-vis-img src="${esc(imgUrl)}" alt="" style="display:block;max-height:300px;max-width:100%;height:auto;border-radius:6px;" />
            ${overlayHtml}
          </div>
        </div>`
      : `<div style="padding:24px;text-align:center;border-radius:0.65rem;background:var(--color-bg-main);border:1px dashed var(--color-border-strong);color:var(--color-text-secondary);font-size:12.5px;">
          <span class="material-symbols-outlined" style="font-size:28px;color:var(--color-primary);display:block;margin-bottom:6px;">image</span>
          <span>${esc(wt('ic.preview_image_attached_in_zip', 'Изображение из архива будет сохранено вместе с заданием'))}</span>
        </div>`;

    let metaChipsHtml = '';
    if (isLabeling && zones.length) {
      metaChipsHtml = `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
        ${zones.map((z, i) => `<span class="ic-pill ${isSolution ? 'ic-pill--success' : 'ic-pill--neutral'}">${i + 1}. ${isSolution ? esc(z.label || '') : '?'}</span>`).join('')}
      </div>`;
    } else if (shapes.length) {
      metaChipsHtml = `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;">
        ${shapes.map((sh, i) => `<span class="ic-pill ${isSolution ? 'ic-pill--success' : 'ic-pill--neutral'}">${i + 1}. ${esc(sh.label)}</span>`).join('')}
      </div>`;
    }

    return `
      ${promptText ? `<div style="font-size:14px;font-weight:600;color:var(--color-text-main);">${esc(promptText)}</div>` : ''}
      ${imgHtml}
      ${metaChipsHtml}
    `;
  }

  function renderTaskPreviewHtml(task, options = {}) {
    const isSolution = options.mode !== 'student';
    const data = (task && task.data && typeof task.data === 'object') ? task.data : (task || {});
    const kind = global.ImportTaskKindRegistry
      ? global.ImportTaskKindRegistry.resolveDisplayKind(task)
      : String(task?.type || 'unknown');

    if (kind === 'text_errors') return renderTextErrors(task, data, isSolution);
    if (kind === 'text_choice') {
      const promptText = String(data.prompt || data.content?.prompt || task.prompt || '').trim();
      const opts = Array.isArray(data.options) ? data.options : (Array.isArray(data.content?.options) ? data.content.options : []);
      const corrSet = buildCorrectIndexSet(data.correct_indices || data.content?.correct_indices || data.correct_answers || data.content?.correct_answers);
      return `${promptText ? `<div style="font-size:14px;font-weight:600;color:var(--color-text-main);">${esc(promptText)}</div>` : ''}<div>${renderChoiceOptions(opts, isSolution, corrSet)}</div>`;
    }
    if (kind === 'test') return renderTest(task, data, isSolution, options.activeQuestionIndex || 0);
    if (kind === 'open_answer') return renderOpenAnswer(task, data, isSolution);
    if (kind === 'sequence_assembly') return renderSequence(task, data, isSolution);
    return renderVisualImageTask(task, data, isSolution, kind);
  }

  function hydrateVisualSvgOverlay(container, data) {
    const svg = container.querySelector('[data-ic-vis-svg]');
    const img = container.querySelector('[data-ic-vis-img]');
    if (!svg || !img) return;
    const content = data.content || {};
    const shapes = collectVisualShapes(data, content);
    if (!shapes.length) return;

    const draw = () => {
      const nw = img.naturalWidth || 480;
      const nh = img.naturalHeight || 300;
      svg.setAttribute('viewBox', `0 0 ${nw} ${nh}`);
      const strokeW = Math.max(2, Math.round(Math.max(nw, nh) * 0.006));
      const badgeR = Math.max(10, Math.round(Math.max(nw, nh) * 0.028));
      const parts = [];

      shapes.forEach((sh, i) => {
        let cx = 0;
        let cy = 0;
        if (sh.kind === 'circle' && sh.x !== null && sh.y !== null) {
          const r = sh.radius && sh.radius > 0 ? sh.radius : Math.max(14, Math.round(nw * 0.04));
          cx = sh.x;
          cy = sh.y;
          parts.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${esc(sh.color)}" fill-opacity="0.24" stroke="${esc(sh.color)}" stroke-width="${strokeW}" />`);
        } else if (Array.isArray(sh.points) && sh.points.length >= 2) {
          const ptsStr = sh.points.map((pt) => `${Number(pt[0])},${Number(pt[1])}`).join(' ');
          cx = sh.points.reduce((a, p) => a + Number(p[0]), 0) / sh.points.length;
          cy = sh.points.reduce((a, p) => a + Number(p[1]), 0) / sh.points.length;
          if (sh.kind === 'freehand') {
            parts.push(`<polyline points="${ptsStr}" fill="none" stroke="${esc(sh.color)}" stroke-width="${strokeW + 1}" stroke-linecap="round" stroke-linejoin="round" />`);
          } else {
            parts.push(`<polygon points="${ptsStr}" fill="${esc(sh.color)}" fill-opacity="0.24" stroke="${esc(sh.color)}" stroke-width="${strokeW}" stroke-linejoin="round" />`);
          }
        }
        if (cx || cy) {
          parts.push(`<circle cx="${cx}" cy="${cy}" r="${badgeR}" fill="${esc(sh.color)}" stroke="#ffffff" stroke-width="${Math.max(1.5, strokeW * 0.6)}" />`);
          parts.push(`<text x="${cx}" y="${cy}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-size="${Math.round(badgeR * 1.1)}" font-weight="700" font-family="Inter, sans-serif">${i + 1}</text>`);
        }
      });

      svg.innerHTML = parts.join('');
    };

    if (img.complete && img.naturalWidth > 0) draw();
    else img.addEventListener('load', draw, { once: true });
  }

  function bindInteractivePreview(container, task, options = {}) {
    if (!container || !task) return;
    const data = (task.data && typeof task.data === 'object') ? task.data : task;
    hydrateVisualSvgOverlay(container, data);

    container.querySelectorAll('[data-preview-q]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (typeof options.onQuestionSelect === 'function') {
          options.onQuestionSelect(Number(btn.dataset.previewQ));
        }
      });
    });

    const passage = container.querySelector('[data-try-passage]');
    const checkBtn = container.querySelector('[data-try-check]');
    const feedback = container.querySelector('[data-try-feedback]');
    if (passage && checkBtn) {
      const picked = new Set();
      passage.querySelectorAll('[data-try-word]').forEach((el) => {
        el.addEventListener('click', () => {
          const i = Number(el.dataset.tryWord);
          if (picked.has(i)) {
            picked.delete(i);
            el.classList.remove('is-picked');
          } else {
            picked.add(i);
            el.classList.add('is-picked');
          }
        });
      });
      checkBtn.addEventListener('click', () => {
        const rawText = String(data.text || data.content?.text || '').trim();
        const spans = resolveTextErrorSpans(rawText, data);
        const targetWordSet = new Set();
        const wordRe = /\S+/g;
        let m;
        let wi = 0;
        while ((m = wordRe.exec(rawText)) !== null) {
          const ws = m.index;
          const we = ws + m[0].length;
          if (spans.some((sp) => Math.max(ws, sp.start) < Math.min(we, sp.end))) {
            targetWordSet.add(wi);
          }
          wi += 1;
        }
        let hits = 0;
        let misses = 0;
        picked.forEach((idx) => {
          if (targetWordSet.has(idx)) hits += 1;
          else misses += 1;
        });
        if (feedback) {
          feedback.textContent = wt(
            'ic.preview_try_result',
            'Найдено ошибочных слов: {hits} из {total} (лишних кликов: {misses}).',
            { hits, total: targetWordSet.size, misses }
          );
        }
      });
    }
  }

  global.ImportTaskPreviewRenderer = {
    renderTaskPreviewHtml,
    bindInteractivePreview,
  };
})(window);
