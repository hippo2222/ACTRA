(function () {
  "use strict";

  const CLICK_TARGET_COLORS = [
    "#EA580C",
    "#0284C7",
    "#16A34A",
    "#7C3AED",
    "#DB2777",
    "#CA8A04",
    "#0D9488",
    "#DC2626",
  ];

  function t(key, fallback, params) {
    if (typeof window.wt === "function") {
      return window.wt(key, fallback, params);
    }
    if (window.I18n && typeof window.I18n.t === "function") {
      return window.I18n.t(key, fallback, params);
    }
    let out = String(fallback ?? key);
    if (params && typeof params === "object") {
      for (const [k, v] of Object.entries(params)) {
        out = out.replace(new RegExp(`\\{${k}\\}`, "g"), String(v));
      }
    }
    return out;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isErrorDetectionTask(taskType, taskSubtype, taskData, answerKey) {
    const tType = String(taskType || "").trim().toLowerCase();
    const sub = String(taskSubtype || "").trim().toLowerCase();
    const content = (taskData && taskData.content) || {};
    const mode = String(content.mode || taskData?.mode || "").trim().toLowerCase();
    return (
      tType === "error_detection" ||
      sub === "error_detection" ||
      sub === "text_errors" ||
      sub === "text_choice" ||
      mode === "text_errors" ||
      mode === "text_choice" ||
      Array.isArray(content.error_spans) ||
      Array.isArray(content.errorSpans) ||
      Array.isArray(answerKey?.error_spans)
    );
  }

  function getCanonicalTypeLabel(taskType, taskSubtype, taskData, answerKey) {
    const normalized = String(taskType || "").trim().toLowerCase();
    if (isErrorDetectionTask(normalized, taskSubtype, taskData, answerKey)) {
      return t("complexes.task_type_error_detection", "Поиск ошибок");
    }
    const map = {
      test: t("complexes.task_type_test", "Тест"),
      click: t("complexes.task_type_click", "Клик"),
      draw: t("complexes.task_type_draw", "Рисование"),
      sequence_assembly: t("complexes.task_type_sequence", "Последовательность"),
      image_labeling: t("complexes.task_type_image_labeling", "Подписи на рисунке"),
      open_answer: t("complexes.task_type_open", "Открытый ответ"),
    };
    return map[normalized] || normalized || t("complexes.task_fallback", "Задание");
  }

  function resolveImageUrl(rawValue) {
    if (!rawValue) return "";
    if (Array.isArray(rawValue)) {
      for (const item of rawValue) {
        const res = resolveImageUrl(item);
        if (res) return res;
      }
      return "";
    }
    if (typeof rawValue === "object") {
      const nested = rawValue.image && typeof rawValue.image === "object" ? rawValue.image : null;
      const directUrl =
        rawValue.asset_url ||
        rawValue.image_asset_url ||
        rawValue.image_url ||
        rawValue.url ||
        rawValue.src ||
        (nested && (nested.asset_url || nested.image_asset_url || nested.image_url || nested.url || nested.src)) ||
        "";
      if (directUrl) return resolveImageUrl(directUrl);
      const assetId =
        rawValue.asset_id ||
        rawValue.image_asset_id ||
        (nested && (nested.asset_id || nested.image_asset_id)) ||
        "";
      if (assetId) return `/api/assets/${encodeURIComponent(String(assetId))}/content`;
      const legacyPath =
        rawValue.image_path ||
        rawValue.path ||
        (nested && (nested.image_path || nested.path)) ||
        "";
      if (legacyPath) return resolveImageUrl(legacyPath);
      return "";
    }
    const raw = String(rawValue).trim();
    if (!raw) return "";
    if (/^(https?:|data:)/i.test(raw) || raw.startsWith("/")) return raw;
    return `/api/local-image?path=${encodeURIComponent(raw)}`;
  }

  function collectImageUrls(...sources) {
    const out = [];
    const seen = new Set();
    const visit = (val) => {
      if (!val) return;
      if (Array.isArray(val)) {
        val.forEach(visit);
        return;
      }
      const url = resolveImageUrl(val);
      if (url && !seen.has(url)) {
        seen.add(url);
        out.push(url);
      }
    };
    sources.forEach(visit);
    return out;
  }

  function renderPreviewImagesHtml(urls, altText, maxHeightRem) {
    const list = Array.isArray(urls) ? urls.filter(Boolean) : [];
    if (list.length === 0) return "";
    const alt = escapeHtml(altText || "");
    const maxH = maxHeightRem || 16;
    if (list.length === 1) {
      return `
        <div class="ltm-clickui-stage" style="padding:0.5rem;min-height:0">
          <div class="ltm-clickui-img-wrap">
            <img src="${escapeHtml(list[0])}" alt="${alt}" style="max-height:${maxH}rem;object-fit:contain" />
          </div>
        </div>`;
    }
    const gridItems = list
      .map(
        (u) => `
          <div class="ltm-clickui-img-wrap" style="flex:1 1 11rem;max-width:100%">
            <img src="${escapeHtml(u)}" alt="${alt}" style="max-height:${Math.max(10, maxH - 3)}rem;max-width:100%;object-fit:contain" />
          </div>`
      )
      .join("");
    return `<div class="ltm-clickui-stage" style="padding:0.5rem;min-height:0;display:flex;flex-wrap:wrap;gap:0.5rem;justify-content:center">${gridItems}</div>`;
  }

  function extractTaskImageUrl(taskData) {
    const td = taskData || {};
    const content = td.content || {};
    return resolveImageUrl(
      td.image_asset_url ||
        content.image_asset_url ||
        td.image_url ||
        content.image_url ||
        (td.image_asset_id ? { asset_id: td.image_asset_id } : "") ||
        (content.image_asset_id ? { asset_id: content.image_asset_id } : "") ||
        (td.asset_id ? { asset_id: td.asset_id } : "") ||
        (content.asset_id ? { asset_id: content.asset_id } : "") ||
        td.image_path ||
        content.image_path ||
        td.image ||
        content.image ||
        content.images ||
        ""
    );
  }

  function unwrapPreviewPayload(payload) {
    const rawTd = payload && typeof payload.task_data === "object" && payload.task_data ? payload.task_data : {};
    const innerTd = rawTd && typeof rawTd.task_data === "object" && rawTd.task_data ? rawTd.task_data : rawTd;
    const answerKey =
      (payload && typeof payload.answer_key === "object" && payload.answer_key && Object.keys(payload.answer_key).length
        ? payload.answer_key
        : null) ||
      (rawTd && typeof rawTd.answer_key === "object" && rawTd.answer_key ? rawTd.answer_key : null) ||
      (innerTd && typeof innerTd.answer_key === "object" && innerTd.answer_key ? innerTd.answer_key : null) ||
      {};
    const metadata =
      (payload && typeof payload.metadata === "object" && payload.metadata && Object.keys(payload.metadata).length
        ? payload.metadata
        : null) ||
      (rawTd && typeof rawTd.metadata === "object" && rawTd.metadata ? rawTd.metadata : null) ||
      (innerTd && typeof innerTd.metadata === "object" && innerTd.metadata ? innerTd.metadata : null) ||
      {};
    return { taskData: innerTd, answerKey, metadata };
  }

  function extractPointPair(raw) {
    if (!raw) return null;
    if (Array.isArray(raw) && raw.length >= 2) {
      const x = Number(raw[0]);
      const y = Number(raw[1]);
      return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
    }
    if (typeof raw === "object") {
      const x = Number(raw.x);
      const y = Number(raw.y);
      return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
    }
    return null;
  }

  function scalePointToNatural(pt, isNormalized, naturalW, naturalH) {
    return {
      x: isNormalized ? pt.x * naturalW : pt.x,
      y: isNormalized ? pt.y * naturalH : pt.y,
    };
  }

  function buildTargetSvgContent(targets, naturalW, naturalH) {
    if (!Array.isArray(targets) || targets.length === 0) return "";
    const w = Math.max(1, Number(naturalW) || 100);
    const h = Math.max(1, Number(naturalH) || 100);
    const unit = Math.max(w, h) / 100;
    const strokeW = (unit * 0.45).toFixed(2);
    const lineW = (unit * 0.6).toFixed(2);
    const outerR = (unit * 2.5).toFixed(2);
    const innerR = (unit * 1.65).toFixed(2);
    const badgeStroke = (unit * 0.28).toFixed(2);
    const fontSize = (unit * 2.05).toFixed(2);

    return targets
      .map((tgt) => {
        const rawPts = Array.isArray(tgt.points) ? tgt.points.map(extractPointPair).filter(Boolean) : [];
        let shapeSvg = "";
        let cx = null;
        let cy = null;

        if (rawPts.length >= 2) {
          const maxCoord = rawPts.reduce((m, p) => Math.max(m, p.x, p.y), -Infinity);
          const isNorm = maxCoord <= 1.05;
          const pts = rawPts.map((p) => scalePointToNatural(p, isNorm, w, h));
          const ptsAttr = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
          const shape = String(tgt.shape || "").toLowerCase();
          if (pts.length >= 3 && shape !== "freehand" && shape !== "line") {
            shapeSvg = `<polygon points="${ptsAttr}" fill="${tgt.color}" fill-opacity="0.24" stroke="${tgt.color}" stroke-width="${strokeW}" stroke-linejoin="round" />`;
          } else {
            shapeSvg = `<polyline points="${ptsAttr}" fill="none" stroke="${tgt.color}" stroke-width="${lineW}" stroke-linecap="round" stroke-linejoin="round" />`;
          }
          cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
          cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
        } else {
          const directPt =
            extractPointPair(tgt.point) ||
            extractPointPair(tgt.coordinates) ||
            (typeof tgt.x === "number" && typeof tgt.y === "number" ? { x: tgt.x, y: tgt.y } : null);
          if (directPt) {
            let rx = directPt.x;
            let ry = directPt.y;
            const hasRect = typeof tgt.width === "number" && typeof tgt.height === "number" && tgt.width > 0 && tgt.height > 0;
            const maxCoord = hasRect
              ? Math.max(rx, ry, rx + tgt.width, ry + tgt.height)
              : Math.max(rx, ry);
            const isNorm = maxCoord <= 1.05;
            if (hasRect) {
              const bx = isNorm ? rx * w : rx;
              const by = isNorm ? ry * h : ry;
              const bw = isNorm ? tgt.width * w : tgt.width;
              const bh = isNorm ? tgt.height * h : tgt.height;
              shapeSvg = `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="${(unit * 0.6).toFixed(1)}" fill="${tgt.color}" fill-opacity="0.2" stroke="${tgt.color}" stroke-width="${strokeW}" />`;
              cx = bx + bw / 2;
              cy = by + bh / 2;
            } else {
              const scaled = scalePointToNatural(directPt, isNorm, w, h);
              cx = scaled.x;
              cy = scaled.y;
            }
          }
        }

        if (cx === null || cy === null || !Number.isFinite(cx) || !Number.isFinite(cy)) return shapeSvg;
        return `<g>
          ${shapeSvg}
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${outerR}" fill="${tgt.color}" fill-opacity="0.28" stroke="${tgt.color}" stroke-width="${badgeStroke}" />
          <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${innerR}" fill="${tgt.color}" />
          <text x="${cx.toFixed(1)}" y="${cy.toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#FFFFFF" font-size="${fontSize}" font-weight="700">${tgt.index}</text>
        </g>`;
      })
      .filter(Boolean)
      .join("");
  }

  let activeOverlayTargets = null;

  function hydratePreviewSvgOverlay(rootEl) {
    if (!rootEl || !Array.isArray(activeOverlayTargets) || activeOverlayTargets.length === 0) return;
    const svg = rootEl.querySelector("svg[data-preview-overlay]");
    const img = rootEl.querySelector("img[data-preview-img]");
    if (!svg || !img) return;
    const targets = activeOverlayTargets;

    const paint = () => {
      const nw = img.naturalWidth || img.clientWidth || 100;
      const nh = img.naturalHeight || img.clientHeight || 100;
      svg.setAttribute("viewBox", `0 0 ${nw} ${nh}`);
      svg.innerHTML = buildTargetSvgContent(targets, nw, nh);
    };

    if (img.complete && img.naturalWidth > 0) {
      paint();
    } else {
      img.addEventListener("load", paint, { once: true });
    }
  }

  function buildClickTargets(taskData, answerKey) {
    const td = taskData || {};
    const ak = answerKey || {};
    const content = td.content || {};
    const zones = Array.isArray(ak.targets) && ak.targets.length > 0
      ? ak.targets
      : Array.isArray(content.targets) && content.targets.length > 0
        ? content.targets
        : Array.isArray(content.annotations) && content.annotations.length > 0
          ? content.annotations
          : Array.isArray(content.regions) && content.regions.length > 0
            ? content.regions
            : Array.isArray(content.zones) && content.zones.length > 0
              ? content.zones
              : Array.isArray(content.areas) && content.areas.length > 0
                ? content.areas
                : Array.isArray(td.targets) && td.targets.length > 0
                  ? td.targets
                  : Array.isArray(td.zones) && td.zones.length > 0
                    ? td.zones
                    : [];

    if (zones.length > 0) {
      return zones.map((zone, idx) => ({
        index: idx + 1,
        label: String(zone.label || zone.name || zone.title || zone.text || `${t("complexes.preview_target_fallback", "Цель")} ${idx + 1}`),
        color: CLICK_TARGET_COLORS[idx % CLICK_TARGET_COLORS.length],
        shape: String(zone.shape || zone.type || ""),
        x: typeof zone.x === "number" ? zone.x : null,
        y: typeof zone.y === "number" ? zone.y : null,
        width: typeof zone.width === "number" ? zone.width : null,
        height: typeof zone.height === "number" ? zone.height : null,
        radius: typeof zone.radius === "number" ? zone.radius : null,
        point: zone.point || null,
        coordinates: zone.coordinates || null,
        points: Array.isArray(zone.points) ? zone.points : null,
      }));
    }

    // Subtype error_detection (text_errors)
    const errors =
      (Array.isArray(content.errors) && content.errors.length > 0 ? content.errors : null) ||
      (Array.isArray(content.error_spans) && content.error_spans.length > 0 ? content.error_spans : null) ||
      (Array.isArray(content.reference_spans) && content.reference_spans.length > 0 ? content.reference_spans : null) ||
      (Array.isArray(ak.error_spans) && ak.error_spans.length > 0 ? ak.error_spans : null) ||
      (Array.isArray(ak.reference_spans) && ak.reference_spans.length > 0 ? ak.reference_spans : null) ||
      [];
    if (errors.length > 0) {
      return errors.map((err, idx) => ({
        index: idx + 1,
        label: String(err.wrong || err.text || err.original || err.fragment || err.correction || `${t("complexes.preview_target_fallback", "Цель")} ${idx + 1}`),
        correction: String(err.correct || err.correction || err.replacement || ""),
        color: CLICK_TARGET_COLORS[idx % CLICK_TARGET_COLORS.length],
      }));
    }

    return [];
  }

  function renderClickPreview(taskData, answerKey, isSolution) {
    const td = taskData || {};
    const content = td.content || {};
    const promptText = String(content.question || content.prompt || content.instruction || td.question || td.prompt || td.description || "").trim();
    const imageUrl = extractTaskImageUrl(td);
    const targets = buildClickTargets(td, answerKey);
    const textBody = String(content.text || content.passage || "").trim();

    // Text-based click (error detection)
    if (!imageUrl && textBody) {
      const renderedText = escapeHtml(textBody);
      return `
        <div class="ltm-clickui-grid">
          <div class="ltm-clickui-stage" style="place-items:start;text-align:left;">
            <p style="margin:0;line-height:1.65;font-size:0.9375rem;color:var(--color-text-main);">${renderedText}</p>
          </div>
          <aside class="ltm-clickui-sidebar">
            <div class="ltm-clickui-panel-head">
              <div class="ltm-clickui-panel-title-row">
                <span class="material-symbols-outlined" aria-hidden="true">ads_click</span>
                <span>${escapeHtml(t("complexes.preview_click_targets", "Цели для поиска"))}</span>
              </div>
              ${promptText ? `<div class="ltm-clickui-prompt-wash">${escapeHtml(promptText)}</div>` : ""}
            </div>
            <div class="ltm-clickui-target-list">
              ${targets.length ? targets.map((tgt) => `
                <div class="ltm-clickui-target-row">
                  <span class="ltm-clickui-target-lead">
                    <span class="ltm-clickui-target-badge" style="background:${tgt.color}">${tgt.index}</span>
                    <span>${escapeHtml(tgt.label)}${isSolution && tgt.correction ? ` → ${escapeHtml(tgt.correction)}` : ""}</span>
                  </span>
                  ${isSolution ? '<span class="material-symbols-outlined ltm-clickui-found-check" aria-hidden="true">check_circle</span>' : ""}
                </div>
              `).join("") : `<p class="ltm-tasks-empty">${escapeHtml(t("complexes.preview_no_targets", "Цели не указаны"))}</p>`}
            </div>
          </aside>
        </div>
      `;
    }

    activeOverlayTargets = isSolution && targets.length > 0 ? targets : null;

    return `
      <div class="ltm-clickui-grid">
        <div class="ltm-clickui-stage">
          ${imageUrl ? `
            <div class="ltm-clickui-img-wrap">
              <img data-preview-img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(td.name || td.meta?.name || "")}" />
              ${activeOverlayTargets ? `<svg class="ltm-clickui-overlay" data-preview-overlay preserveAspectRatio="none"></svg>` : ""}
            </div>
          ` : `<p class="ltm-tasks-empty">${escapeHtml(t("complexes.preview_no_image", "Изображение не прикреплено"))}</p>`}
        </div>
        <aside class="ltm-clickui-sidebar">
          <div class="ltm-clickui-panel-head">
            <div class="ltm-clickui-panel-title-row">
              <span class="material-symbols-outlined" aria-hidden="true">ads_click</span>
              <span>${escapeHtml(t("complexes.preview_click_targets", "Цели для поиска"))}</span>
            </div>
            ${promptText ? `<div class="ltm-clickui-prompt-wash">${escapeHtml(promptText)}</div>` : ""}
          </div>
          <div class="ltm-clickui-target-list">
            ${targets.length ? targets.map((tgt) => `
              <div class="ltm-clickui-target-row">
                <span class="ltm-clickui-target-lead">
                  <span class="ltm-clickui-target-badge" style="background:${tgt.color}">${tgt.index}</span>
                  <span>${escapeHtml(tgt.label)}</span>
                </span>
                ${isSolution ? '<span class="material-symbols-outlined ltm-clickui-found-check" aria-hidden="true">check_circle</span>' : ""}
              </div>
            `).join("") : `<p class="ltm-tasks-empty">${escapeHtml(t("complexes.preview_no_targets", "Цели не указаны"))}</p>`}
          </div>
        </aside>
      </div>
    `;
  }

  function renderTestPreview(taskData, isSolution, activeQIndex) {
    const td = taskData || {};
    const content = td.content || {};
    const questions = Array.isArray(content.questions) && content.questions.length > 0
      ? content.questions
      : [{
          question: content.question || td.question || td.name || "",
          options: Array.isArray(content.options) ? content.options : [],
          correct_answers: content.correct_answers || content.correctAnswers || [],
        }];

    const safeIdx = Math.max(0, Math.min(activeQIndex || 0, questions.length - 1));
    const q = questions[safeIdx] || {};
    const qText = String(q.question || q.text || q.prompt || "").trim();
    const options = Array.isArray(q.options) ? q.options : (Array.isArray(q.answers) ? q.answers : []);
    const rawCorrect = q.correct_answers ?? q.correctAnswers ?? q.correct_answer ?? q.correct ?? [];
    const correctSet = new Set(
      (Array.isArray(rawCorrect) ? rawCorrect : [rawCorrect])
        .filter((v) => v !== null && v !== undefined)
        .map((v) => String(v))
    );

    const isLevel2TextMode = Boolean(
      content.requires_text_input === true ||
      content.show_options === false ||
      Number(td?.settings?.difficulty || td?.difficulty || 1) >= 2
    );

    const qImages = collectImageUrls(
      q.image_asset_url,
      q.image_url,
      q.image_asset_id ? { asset_id: q.image_asset_id } : "",
      q.asset_id ? { asset_id: q.asset_id } : "",
      q.image_path,
      q.image,
      q.images,
      content.images,
      extractTaskImageUrl(td)
    );

    const correctTextAnswers = [];
    const optionsHtml = options.map((opt, idx) => {
      const isObj = typeof opt === "object" && opt !== null;
      const optText = isObj ? String(opt.text || opt.label || opt.value || "") : String(opt);
      const optImgUrl = isObj
        ? resolveImageUrl(
            opt.image_asset_url ||
            opt.image_url ||
            (opt.image_asset_id ? { asset_id: opt.image_asset_id } : "") ||
            (opt.asset_id ? { asset_id: opt.asset_id } : "") ||
            opt.image_path ||
            opt.image ||
            ""
          )
        : "";
      const isCorrect =
        (isObj && (opt.is_correct || opt.correct)) ||
        correctSet.has(String(idx)) ||
        correctSet.has(optText);
      if (isCorrect && optText) correctTextAnswers.push(optText);
      const showCorrect = isSolution && isCorrect;
      return `
        <div class="ltm-testui-opt${showCorrect ? " is-correct" : ""}">
          <span class="ltm-testui-radio" aria-hidden="true">${showCorrect ? '<span class="material-symbols-outlined" style="font-size:0.8rem">check</span>' : ""}</span>
          <span style="display:flex;flex-direction:column;gap:0.35rem;min-width:0">
            ${optImgUrl ? `<img src="${escapeHtml(optImgUrl)}" alt="" style="max-height:7.5rem;max-width:100%;object-fit:contain;border-radius:0.45rem;align-self:flex-start" />` : ""}
            ${optText ? `<span>${escapeHtml(optText)}</span>` : ""}
          </span>
        </div>
      `;
    }).join("");

    const qImageHtml = renderPreviewImagesHtml(qImages, qText, 15);

    const bodyContentHtml = isLevel2TextMode
      ? `${qImageHtml}<textarea class="ltm-oaui-textarea${isSolution ? " is-correct" : ""}" readonly placeholder="${escapeHtml(t("complexes.preview_open_placeholder", "Поле для ввода ответа ученика…"))}">${isSolution ? escapeHtml(correctTextAnswers.join("; ") || String(q.reference_answer || "")) : ""}</textarea>`
      : `${qImageHtml}<div class="ltm-testui-options">${optionsHtml || `<p class="ltm-tasks-empty">${escapeHtml(t("complexes.preview_no_options", "Варианты ответа отсутствуют"))}</p>`}</div>`;

    const sidebarHtml = questions.length > 1 ? `
      <aside class="ltm-testui-sidebar">
        <div class="ltm-testui-sidebar-head">
          <span>${escapeHtml(t("complexes.preview_test_questions", "Вопросы"))}</span>
          <span class="ltm-testui-sidebar-count">${safeIdx + 1} / ${questions.length}</span>
        </div>
        <div class="ltm-testui-qgrid" role="group" aria-label="${escapeHtml(t("complexes.preview_test_nav_aria", "Навигация по вопросам теста"))}">
          ${questions.map((_, i) => {
            const cls = [
              "ltm-testui-qbtn",
              i === safeIdx ? "is-current" : "",
              isSolution ? "is-correct" : "",
            ].filter(Boolean).join(" ");
            return `<button type="button" class="${cls}" data-preview-test-q="${i}" aria-pressed="${i === safeIdx ? "true" : "false"}">${i + 1}</button>`;
          }).join("")}
        </div>
      </aside>
    ` : "";

    if (questions.length > 1) {
      return `
        <div class="ltm-testui-layout">
          <div class="ltm-testui-shell">
            <p class="ltm-testui-q">${escapeHtml(qText || t("complexes.preview_question_fallback", "Вопрос теста"))}</p>
            ${bodyContentHtml}
          </div>
          ${sidebarHtml}
        </div>
      `;
    }

    return `
      <div class="ltm-testui-shell">
        <p class="ltm-testui-q">${escapeHtml(qText || t("complexes.preview_question_fallback", "Вопрос теста"))}</p>
        ${bodyContentHtml}
      </div>
    `;
  }

  function renderOpenAnswerPreview(taskData, answerKey, isSolution) {
    const td = taskData || {};
    const ak = answerKey || {};
    const content = td.content || {};
    const questions = Array.isArray(content.questions) && content.questions.length > 0 ? content.questions : null;
    const firstQ = questions ? questions[0] : content;
    const akQuestions = Array.isArray(ak.questions) && ak.questions.length > 0 ? ak.questions : null;
    const firstAk = akQuestions ? akQuestions[0] : ak;
    const promptText = String(firstQ.question || firstQ.prompt || content.question || content.prompt || td.question || td.description || "").trim();
    const formatKeywords = (kw) =>
      Array.isArray(kw)
        ? kw
            .map((k) => (typeof k === "object" && k !== null ? String(k.text || k.keyword || k.value || "") : String(k || "")))
            .map((s) => s.trim())
            .filter(Boolean)
            .join(", ")
        : "";
    const reference = String(
      firstQ.reference_answer ||
      firstQ.correct_answer ||
      firstQ.expected_answer ||
      (Array.isArray(firstQ.accepted_answers) ? firstQ.accepted_answers[0] : "") ||
      content.reference_answer ||
      content.correct_answer ||
      firstAk.reference_answer ||
      firstAk.expected_answer ||
      firstAk.correct_answer ||
      (Array.isArray(firstAk.accepted_answers) ? firstAk.accepted_answers[0] : "") ||
      formatKeywords(firstAk.keywords) ||
      formatKeywords(firstQ.keywords) ||
      formatKeywords(content.keywords) ||
      ak.reference_answer ||
      ak.expected_answer ||
      ""
    ).trim();
    const hintText = String(firstQ.hint || content.hint || "").trim();
    const openImages = collectImageUrls(
      firstQ.image_asset_url,
      firstQ.image_url,
      firstQ.image_asset_id ? { asset_id: firstQ.image_asset_id } : "",
      firstQ.asset_id ? { asset_id: firstQ.asset_id } : "",
      firstQ.image_path,
      firstQ.image,
      firstQ.images,
      content.images,
      extractTaskImageUrl(td)
    );

    return `
      <div class="ltm-oaui-shell">
        <div class="ltm-oaui-body">
          <p class="ltm-testui-q">${escapeHtml(promptText || td.name || td.meta?.name || "")}</p>
          ${renderPreviewImagesHtml(openImages, td.name || td.meta?.name || "", 17)}
          <textarea class="ltm-oaui-textarea${isSolution ? " is-correct" : ""}" readonly placeholder="${escapeHtml(t("complexes.preview_open_placeholder", "Поле для ввода ответа ученика…"))}">${isSolution ? escapeHtml(reference) : ""}</textarea>
        </div>
        ${hintText ? `<div class="ltm-oaui-hint-bar">${escapeHtml(hintText)}</div>` : ""}
      </div>
    `;
  }

  function renderTextErrorsPreview(taskData, answerKey, isSolution) {
    const td = taskData || {};
    const ak = answerKey || {};
    const content = td.content || {};
    const promptText = String(content.prompt || content.question || content.choice_prompt || td.prompt || td.description || "").trim();

    // Variant A: Choice mode (multiple text options)
    if (Array.isArray(content.options) && content.options.length >= 2) {
      const optionsHtml = content.options
        .map((opt) => {
          const text = typeof opt === "object" && opt !== null ? String(opt.text || opt.label || "") : String(opt);
          const isCorrect = Boolean(typeof opt === "object" && opt !== null && opt.is_correct);
          const showCorrect = isSolution && isCorrect;
          return `
            <div class="ltm-testui-opt${showCorrect ? " is-correct" : ""}">
              <span class="ltm-testui-radio" aria-hidden="true">${showCorrect ? '<span class="material-symbols-outlined" style="font-size:0.8rem">check</span>' : ""}</span>
              <span>${escapeHtml(text)}</span>
            </div>`;
        })
        .join("");
      const refText = String(content.reference_text || content.referenceText || ak.reference_text || "").trim();
      return `
        <div class="ltm-errtext-wrap">
          ${promptText ? `<p class="ltm-testui-q">${escapeHtml(promptText)}</p>` : ""}
          <div class="ltm-testui-options">${optionsHtml}</div>
          ${isSolution && refText ? `
            <div class="ltm-errtext-ref">
              <span class="ltm-errtext-ref-title">${escapeHtml(t("mistakesui.reference_text_title", "Верная формулировка"))}</span>
              <p class="ltm-errtext-ref-body">${escapeHtml(refText)}</p>
            </div>` : ""}
        </div>`;
    }

    // Variant B: Text span error detection (MistakesUI)
    const rawText = String(content.text || content.passage || "").trim();
    const rawSpans =
      (Array.isArray(content.error_spans) && content.error_spans) ||
      (Array.isArray(content.errorSpans) && content.errorSpans) ||
      (Array.isArray(ak.error_spans) && ak.error_spans) ||
      [];
    const spans = rawSpans
      .map((s) => ({
        start: Number(s?.start),
        end: Number(s?.end),
        is_correct: s?.is_correct !== false ? s?.is_correct : false,
      }))
      .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start && s.is_correct === false)
      .sort((a, b) => a.start - b.start);

    let textHtml = "";
    if (!isSolution || spans.length === 0) {
      textHtml = escapeHtml(rawText);
    } else {
      let cursor = 0;
      const parts = [];
      spans.forEach((sp) => {
        const s = Math.max(cursor, Math.min(rawText.length, sp.start));
        const e = Math.max(s, Math.min(rawText.length, sp.end));
        if (s > cursor) parts.push(escapeHtml(rawText.slice(cursor, s)));
        if (e > s) parts.push(`<mark class="ltm-errtext-mark">${escapeHtml(rawText.slice(s, e))}</mark>`);
        cursor = e;
      });
      if (cursor < rawText.length) parts.push(escapeHtml(rawText.slice(cursor)));
      textHtml = parts.join("");
    }

    const refText = String(content.reference_text || content.referenceText || ak.reference_text || "").trim();
    const explanation = String(content.explanation || td.explanation || ak.explanation || "").trim();

    return `
      <div class="ltm-errtext-wrap">
        ${promptText ? `<p class="ltm-testui-q">${escapeHtml(promptText)}</p>` : ""}
        <div class="ltm-errtext-card">${textHtml || escapeHtml(t("complexes.preview_no_targets", "Текст не указан"))}</div>
        ${isSolution && refText ? `
          <div class="ltm-errtext-ref">
            <span class="ltm-errtext-ref-title">${escapeHtml(t("mistakesui.reference_text_title", "Верная формулировка"))}</span>
            <p class="ltm-errtext-ref-body">${escapeHtml(refText)}</p>
          </div>` : ""}
        ${isSolution && explanation ? `
          <div class="ltm-oaui-hint-bar">${escapeHtml(explanation)}</div>` : ""}
      </div>
    `;
  }

  function renderSequencePreview(taskData, answerKey, isSolution) {
    const td = taskData || {};
    const ak = answerKey || {};
    const content = td.content || {};
    const promptText = String(content.prompt || content.question || content.instruction || td.prompt || td.description || "").trim();

    const elementsRaw =
      (Array.isArray(content.elements) && content.elements.length > 0 && content.elements) ||
      (Array.isArray(td.elements) && td.elements.length > 0 && td.elements) ||
      (Array.isArray(ak.elements) && ak.elements.length > 0 && ak.elements) ||
      [];
    const elementsMap = new Map();
    const allElementTexts = [];
    elementsRaw.forEach((el, idx) => {
      if (el && typeof el === "object") {
        const id = el.id != null ? String(el.id) : `elem_${idx + 1}`;
        const text = String(el.text || el.label || el.title || el.name || el.content || id).trim();
        elementsMap.set(id, text);
        if (text) allElementTexts.push(text);
      } else if (el != null) {
        const text = String(el).trim();
        elementsMap.set(text, text);
        if (text) allElementTexts.push(text);
      }
    });

    const resolveBlockText = (b) => {
      if (b && typeof b === "object") {
        const id = b.id != null ? String(b.id) : "";
        return (id && elementsMap.get(id)) || String(b.text || b.label || b.title || b.name || id || "").trim();
      }
      const key = String(b ?? "").trim();
      return elementsMap.get(key) || key;
    };

    // Build structured groups from nodes (hierarchy/classification) or levels (linear/grouped)
    const nodesSrc =
      (Array.isArray(ak.nodes) && ak.nodes.length > 0 && ak.nodes) ||
      (Array.isArray(content.nodes) && content.nodes.length > 0 && content.nodes) ||
      [];
    const levelsSrc =
      (Array.isArray(ak.correct_levels) && ak.correct_levels.length > 0 && ak.correct_levels) ||
      (Array.isArray(ak.levels) && ak.levels.length > 0 && ak.levels) ||
      (Array.isArray(content.levels) && content.levels.length > 0 && content.levels) ||
      (Array.isArray(td.levels) && td.levels.length > 0 && td.levels) ||
      [];

    const groups = [];
    if (nodesSrc.length > 0) {
      nodesSrc.forEach((node, idx) => {
        const rawBlocks = Array.isArray(node?.blocks)
          ? node.blocks
          : Array.isArray(node?.correct_blocks)
            ? node.correct_blocks
            : Array.isArray(node?.slots)
              ? node.slots
              : [];
        const title = String(node?.column_title || node?.columnTitle || node?.label || node?.name || `${idx + 1}`).trim();
        groups.push({ title, blocks: rawBlocks.map(resolveBlockText).filter(Boolean) });
      });
    } else if (levelsSrc.length > 0) {
      levelsSrc.forEach((lvl, idx) => {
        const rawBlocks = Array.isArray(lvl?.blocks)
          ? lvl.blocks
          : Array.isArray(lvl?.correct_blocks)
            ? lvl.correct_blocks
            : Array.isArray(lvl?.slots)
              ? lvl.slots
              : [];
        const title = String(lvl?.label || lvl?.name || lvl?.level_name || `${idx + 1}`).trim();
        groups.push({ title, blocks: rawBlocks.map(resolveBlockText).filter(Boolean) });
      });
    }

    const seqImgUrl = extractTaskImageUrl(td);
    const seqImgHtml = seqImgUrl
      ? `<div class="ltm-clickui-stage" style="padding:0.5rem;min-height:0"><div class="ltm-clickui-img-wrap"><img src="${escapeHtml(seqImgUrl)}" alt="" style="max-height:15rem;object-fit:contain" /></div></div>`
      : "";

    if (groups.length > 0) {
      const poolItems = isSolution
        ? []
        : (allElementTexts.length > 0 ? allElementTexts : groups.flatMap((g) => g.blocks)).slice().reverse();
      const groupsHtml = groups
        .map(
          (g, gi) => `
          <div class="ltm-seq-group">
            <div class="ltm-seq-group-head">
              <span class="ltm-sequi-num">${gi + 1}</span>
              <span>${escapeHtml(g.title)}</span>
            </div>
            <div class="ltm-seq-group-slots">
              ${
                g.blocks.length > 0
                  ? g.blocks
                      .map(
                        (text) => `
                        <div class="ltm-sequi-slot${isSolution ? " is-filled" : ""}">
                          <span>${isSolution ? escapeHtml(text) : escapeHtml(t("complexes.preview_slot_placeholder", "Перетащите шаг сюда"))}</span>
                        </div>`
                      )
                      .join("")
                  : `<div class="ltm-sequi-slot"><span>${escapeHtml(t("complexes.preview_slot_placeholder", "Перетащите шаг сюда"))}</span></div>`
              }
            </div>
          </div>`
        )
        .join("");

      return `
        <div class="ltm-sequi-wrap">
          ${promptText ? `<p class="ltm-testui-q">${escapeHtml(promptText)}</p>` : ""}
          ${seqImgHtml}
          <div class="ltm-seq-groups">${groupsHtml}</div>
          ${!isSolution && poolItems.length ? `
            <div class="ltm-sequi-pool">
              ${poolItems.map((text) => `<span class="ltm-sequi-chip">${escapeHtml(text)}</span>`).join("")}
            </div>` : ""}
        </div>`;
    }

    // Fallback for flat legacy items/steps/sequence
    const rawItems =
      (Array.isArray(content.items) && content.items.length > 0 && content.items) ||
      (Array.isArray(content.sequence) && content.sequence.length > 0 && content.sequence) ||
      (Array.isArray(content.steps) && content.steps.length > 0 && content.steps) ||
      [];
    const items = rawItems.length > 0 ? rawItems.map(resolveBlockText).filter(Boolean) : allElementTexts;

    const slotsHtml = items
      .map(
        (text, idx) => `
      <div class="ltm-sequi-slot${isSolution ? " is-filled" : ""}">
        <span class="ltm-sequi-num">${idx + 1}</span>
        <span>${isSolution ? escapeHtml(text) : escapeHtml(t("complexes.preview_slot_placeholder", "Перетащите шаг сюда"))}</span>
      </div>
    `
      )
      .join("");

    const poolItems = isSolution ? [] : items.slice().reverse();

    return `
      <div class="ltm-sequi-wrap">
        ${promptText ? `<p class="ltm-testui-q">${escapeHtml(promptText)}</p>` : ""}
        <div class="ltm-sequi-slots">${slotsHtml || `<p class="ltm-tasks-empty">${escapeHtml(t("complexes.preview_no_steps", "Шаги последовательности не заданы"))}</p>`}</div>
        ${!isSolution && poolItems.length ? `
          <div class="ltm-sequi-pool">
            ${poolItems.map((text) => `<span class="ltm-sequi-chip">${escapeHtml(text)}</span>`).join("")}
          </div>
        ` : ""}
      </div>
    `;
  }

  function renderImageLabelingPreview(taskData, answerKey, isSolution) {
    const td = taskData || {};
    const ak = answerKey || {};
    const content = td.content || {};
    const promptText = String(content.question || content.prompt || content.instruction || td.description || "").trim();
    const imageUrl = extractTaskImageUrl(td);
    const zones =
      (Array.isArray(content.zones) && content.zones.length > 0 ? content.zones : null) ||
      (Array.isArray(content.labels) && content.labels.length > 0 ? content.labels : null) ||
      (Array.isArray(ak.zones) && ak.zones.length > 0 ? ak.zones : null) ||
      (Array.isArray(ak.labels) && ak.labels.length > 0 ? ak.labels : null) ||
      [];
    activeOverlayTargets = isSolution && zones.length > 0
      ? zones.map((z, idx) => {
          const r = z && typeof z.rect === "object" && z.rect ? z.rect : z || {};
          return {
            index: idx + 1,
            color: CLICK_TARGET_COLORS[idx % CLICK_TARGET_COLORS.length],
            x: typeof r.x === "number" ? r.x : null,
            y: typeof r.y === "number" ? r.y : null,
            width: typeof r.width === "number" ? r.width : null,
            height: typeof r.height === "number" ? r.height : null,
          };
        })
      : null;

    return `
      <div class="ltm-clickui-grid">
        <div class="ltm-clickui-stage">
          ${imageUrl ? `
            <div class="ltm-clickui-img-wrap">
              <img data-preview-img src="${escapeHtml(imageUrl)}" alt="${escapeHtml(td.name || td.meta?.name || "")}" />
              ${activeOverlayTargets ? `<svg class="ltm-clickui-overlay" data-preview-overlay preserveAspectRatio="none"></svg>` : ""}
            </div>
          ` : `<p class="ltm-tasks-empty">${escapeHtml(t("complexes.preview_no_image", "Изображение не прикреплено"))}</p>`}
        </div>
        <aside class="ltm-clickui-sidebar">
          <div class="ltm-clickui-panel-head">
            <div class="ltm-clickui-panel-title-row">
              <span class="material-symbols-outlined" aria-hidden="true">label</span>
              <span>${escapeHtml(t("complexes.preview_labels_title", "Подписи на рисунке"))}</span>
            </div>
            ${promptText ? `<div class="ltm-clickui-prompt-wash">${escapeHtml(promptText)}</div>` : ""}
          </div>
          <div class="ltm-clickui-target-list">
            ${zones.length ? zones.map((z, idx) => {
              const label = String(z.label || z.correct_label || z.text || z.answer || `${idx + 1}`);
              return `
                <div class="ltm-imglabel-pool-card">
                  <span class="ltm-sequi-num" style="${isSolution ? "background:var(--color-success);color:#fff" : ""}">${idx + 1}</span>
                  <span>${escapeHtml(label)}</span>
                </div>
              `;
            }).join("") : `<p class="ltm-tasks-empty">${escapeHtml(t("complexes.preview_no_labels", "Подписи не указаны"))}</p>`}
          </div>
        </aside>
      </div>
    `;
  }

  function renderDrawPreview(taskData, answerKey, isSolution) {
    const td = taskData || {};
    const content = td.content || {};
    const promptText = String(content.question || content.prompt || content.instruction || td.description || "").trim();
    const baseImage = extractTaskImageUrl(td);
    const referenceImage = resolveImageUrl(
      content.reference_image_url || content.reference_image || content.solution_image || td.reference_image || ""
    );
    const shownImage = isSolution && referenceImage ? referenceImage : baseImage;
    const targets = buildClickTargets(td, answerKey);
    activeOverlayTargets = isSolution && !referenceImage && targets.length > 0 ? targets : null;

    if (targets.length > 0) {
      return `
        <div class="ltm-clickui-grid">
          <div class="ltm-clickui-stage">
            ${shownImage ? `
              <div class="ltm-clickui-img-wrap">
                <img data-preview-img src="${escapeHtml(shownImage)}" alt="${escapeHtml(td.name || td.meta?.name || "")}" />
                ${activeOverlayTargets ? `<svg class="ltm-clickui-overlay" data-preview-overlay preserveAspectRatio="none"></svg>` : ""}
              </div>
            ` : `<p class="ltm-tasks-empty">${escapeHtml(t("complexes.preview_draw_canvas", "Холст для рисования"))}</p>`}
          </div>
          <aside class="ltm-clickui-sidebar">
            <div class="ltm-clickui-panel-head">
              <div class="ltm-clickui-panel-title-row">
                <span class="material-symbols-outlined" aria-hidden="true">draw</span>
                <span>${escapeHtml(t("complexes.preview_click_targets", "Цели для поиска"))}</span>
              </div>
              ${promptText ? `<div class="ltm-clickui-prompt-wash">${escapeHtml(promptText)}</div>` : ""}
            </div>
            <div class="ltm-clickui-target-list">
              ${targets.map((tgt) => `
                <div class="ltm-clickui-target-row">
                  <span class="ltm-clickui-target-lead">
                    <span class="ltm-clickui-target-badge" style="background:${tgt.color}">${tgt.index}</span>
                    <span>${escapeHtml(tgt.label)}</span>
                  </span>
                  ${isSolution ? '<span class="material-symbols-outlined ltm-clickui-found-check" aria-hidden="true">check_circle</span>' : ""}
                </div>
              `).join("")}
            </div>
          </aside>
        </div>
      `;
    }

    return `
      <div class="ltm-sequi-wrap">
        ${promptText ? `<p class="ltm-testui-q">${escapeHtml(promptText)}</p>` : ""}
        <div class="ltm-clickui-stage">
          ${shownImage ? `
            <div class="ltm-clickui-img-wrap">
              <img src="${escapeHtml(shownImage)}" alt="${escapeHtml(td.name || td.meta?.name || "")}" />
            </div>
          ` : `<p class="ltm-tasks-empty">${escapeHtml(t("complexes.preview_draw_canvas", "Холст для рисования"))}</p>`}
        </div>
      </div>
    `;
  }

  function renderTaskBody(payload, mode, activeTestQ) {
    const { taskData, answerKey, metadata } = unwrapPreviewPayload(payload);
    const content = taskData?.content || {};
    const taskType = String(
      payload?.task_type ||
        taskData?.type ||
        taskData?.task_type ||
        taskData?.meta?.task_type ||
        taskData?.meta?.type ||
        metadata?.task_type ||
        metadata?.type ||
        content?.type ||
        ""
    ).trim().toLowerCase();
    const taskSubtype = String(
      payload?.task_subtype ||
        taskData?.subtype ||
        content?.subtype ||
        taskData?.meta?.subtype ||
        metadata?.subtype ||
        ""
    ).trim().toLowerCase();
    const isSolution = mode === "solution";

    const isTextErrors = isErrorDetectionTask(taskType, taskSubtype, taskData, answerKey);

    if (isTextErrors) return renderTextErrorsPreview(taskData, answerKey, isSolution);
    if (taskType === "click") return renderClickPreview(taskData, answerKey, isSolution);
    if (taskType === "test") return renderTestPreview(taskData, isSolution, activeTestQ);
    if (taskType === "open_answer") return renderOpenAnswerPreview(taskData, answerKey, isSolution);
    if (taskType === "sequence_assembly") return renderSequencePreview(taskData, answerKey, isSolution);
    if (taskType === "image_labeling") return renderImageLabelingPreview(taskData, answerKey, isSolution);
    if (taskType === "draw") return renderDrawPreview(taskData, answerKey, isSolution);

    const fallbackText = String(taskData?.description || content?.question || content?.prompt || "").trim();
    return `<p class="ltm-tasks-empty">${escapeHtml(fallbackText || t("complexes.preview_unsupported", "Предпросмотр для этого типа задания недоступен."))}</p>`;
  }

  // Singleton modal controller
  const cache = new Map();
  let backdropEl = null;
  let state = {
    isOpen: false,
    complexId: "",
    complexName: "",
    taskIndex: 0,
    taskTotal: 0,
    difficulty: 1,
    availableLevels: [1],
    mode: "task",
    activeTestQ: 0,
    payload: null,
    loading: false,
    error: "",
  };

  function ensureModalDom() {
    if (backdropEl) return backdropEl;
    backdropEl = document.createElement("div");
    backdropEl.className = "ltm-preview-backdrop";
    backdropEl.setAttribute("role", "dialog");
    backdropEl.setAttribute("aria-modal", "true");
    backdropEl.setAttribute("aria-label", t("complexes.preview_modal_aria", "Предпросмотр задания"));
    backdropEl.innerHTML = `
      <div class="ltm-preview-modal">
        <div class="ltm-preview-head">
          <div class="ltm-preview-ident">
            <span class="ltm-preview-type-pill" data-preview-type></span>
            <h3 class="ltm-preview-title" data-preview-title></h3>
          </div>
          <div class="ltm-preview-controls">
            <div class="ltm-preview-seg" data-preview-diff-group role="group" aria-label="${escapeHtml(t("complexes.preview_diff_aria", "Уровень сложности"))}"></div>
            <div class="ltm-preview-seg" data-preview-mode-group role="group" aria-label="${escapeHtml(t("complexes.preview_mode_aria", "Режим отображения"))}">
              <button type="button" class="ltm-preview-seg-btn" data-preview-mode="task" aria-pressed="true">${escapeHtml(t("complexes.preview_mode_task", "Задание"))}</button>
              <button type="button" class="ltm-preview-seg-btn" data-preview-mode="solution" aria-pressed="false">${escapeHtml(t("complexes.preview_mode_solution", "Эталон"))}</button>
            </div>
            <button type="button" class="ltm-preview-close" data-preview-close aria-label="${escapeHtml(t("complexes.btn_close", "Закрыть"))}">
              <span class="material-symbols-outlined" aria-hidden="true">close</span>
            </button>
          </div>
        </div>
        <div class="ltm-preview-body" data-preview-body></div>
        <div class="ltm-preview-foot">
          <span data-preview-counter></span>
          <div class="ltm-preview-nav-group">
            <button type="button" class="ltm-preview-nav-btn" data-preview-prev>← ${escapeHtml(t("complexes.preview_prev", "Пред."))}</button>
            <button type="button" class="ltm-preview-nav-btn" data-preview-next>${escapeHtml(t("complexes.preview_next", "След."))} →</button>
          </div>
        </div>
      </div>
    `;

    backdropEl.addEventListener("click", (e) => {
      if (e.target === backdropEl) close();
    });
    backdropEl.querySelector("[data-preview-close]").addEventListener("click", close);
    backdropEl.querySelector("[data-preview-prev]").addEventListener("click", () => {
      if (state.taskIndex > 0) loadTask(state.taskIndex - 1, state.difficulty);
    });
    backdropEl.querySelector("[data-preview-next]").addEventListener("click", () => {
      if (state.taskIndex + 1 < state.taskTotal) loadTask(state.taskIndex + 1, state.difficulty);
    });
    backdropEl.querySelector("[data-preview-mode-group]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-preview-mode]");
      if (!btn) return;
      state.mode = btn.getAttribute("data-preview-mode") || "task";
      render();
    });
    backdropEl.querySelector("[data-preview-diff-group]").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-preview-diff]");
      if (!btn) return;
      const lvl = Number(btn.getAttribute("data-preview-diff"));
      if (lvl && lvl !== state.difficulty) {
        loadTask(state.taskIndex, lvl);
      }
    });
    backdropEl.querySelector("[data-preview-body]").addEventListener("click", (e) => {
      const qBtn = e.target.closest("[data-preview-test-q]");
      if (!qBtn) return;
      state.activeTestQ = Number(qBtn.getAttribute("data-preview-test-q")) || 0;
      render();
    });

    document.addEventListener("keydown", (e) => {
      if (!state.isOpen) return;
      if (e.key === "Escape") {
        e.preventDefault();
        close();
      } else if (e.key === "ArrowLeft" && state.taskIndex > 0) {
        loadTask(state.taskIndex - 1, state.difficulty);
      } else if (e.key === "ArrowRight" && state.taskIndex + 1 < state.taskTotal) {
        loadTask(state.taskIndex + 1, state.difficulty);
      }
    });

    document.body.appendChild(backdropEl);
    return backdropEl;
  }

  function render() {
    const el = ensureModalDom();
    const typePill = el.querySelector("[data-preview-type]");
    const titleEl = el.querySelector("[data-preview-title]");
    const diffGroup = el.querySelector("[data-preview-diff-group]");
    const bodyEl = el.querySelector("[data-preview-body]");
    const counterEl = el.querySelector("[data-preview-counter]");
    const prevBtn = el.querySelector("[data-preview-prev]");
    const nextBtn = el.querySelector("[data-preview-next]");

    const payload = state.payload;
    const { taskData: unwrappedTd, answerKey: unwrappedAk, metadata: unwrappedMeta } = unwrapPreviewPayload(payload);
    const rawTitle = String(
      unwrappedTd?.meta?.name ||
      unwrappedTd?.meta?.title ||
      unwrappedMeta?.name ||
      unwrappedMeta?.title ||
      unwrappedTd?.name ||
      unwrappedTd?.title ||
      `${t("complexes.task_fallback", "Задание")} #${state.taskIndex + 1}`
    ).trim();
    const fullPrompt = String(
      unwrappedTd?.content?.prompt ||
      unwrappedTd?.content?.question ||
      unwrappedTd?.content?.instruction ||
      unwrappedTd?.description ||
      unwrappedTd?.prompt ||
      ""
    ).trim();
    const looksTruncated = /(?:\.{3}|…)\s*$/.test(rawTitle);
    const displayTitle = looksTruncated && fullPrompt ? fullPrompt : rawTitle;
    const resolvedSubtype =
      payload?.task_subtype ||
      unwrappedTd?.subtype ||
      unwrappedTd?.content?.subtype ||
      unwrappedMeta?.subtype ||
      "";
    typePill.textContent = getCanonicalTypeLabel(payload?.task_type || "", resolvedSubtype, unwrappedTd, unwrappedAk);
    titleEl.textContent = displayTitle;
    titleEl.title = fullPrompt && fullPrompt.length > displayTitle.length ? fullPrompt : displayTitle;

    const levels = Array.isArray(state.availableLevels) && state.availableLevels.length ? state.availableLevels : [1];
    if (levels.length <= 1) {
      diffGroup.hidden = true;
    } else {
      diffGroup.hidden = false;
      const diffKey = `${levels.join(",")}:${state.difficulty}`;
      if (diffGroup.dataset.diffKey !== diffKey) {
        diffGroup.dataset.diffKey = diffKey;
        diffGroup.innerHTML = `
          <span class="ltm-preview-seg-label">${escapeHtml(t("complexes.preview_difficulty_label", "Сложность:"))}</span>
          ${levels
            .map(
              (lvl) =>
                `<button type="button" class="ltm-preview-seg-btn" data-preview-diff="${lvl}" aria-pressed="${lvl === state.difficulty ? "true" : "false"}">${lvl}</button>`
            )
            .join("")}
        `;
      }
    }

    el.querySelectorAll("[data-preview-mode]").forEach((btn) => {
      btn.setAttribute("aria-pressed", String(btn.getAttribute("data-preview-mode") === state.mode));
    });

    if (state.loading) {
      activeOverlayTargets = null;
      bodyEl.innerHTML = `<p class="ltm-tasks-empty">${escapeHtml(t("complexes.preview_loading", "Загружаем предпросмотр задания…"))}</p>`;
    } else if (state.error) {
      activeOverlayTargets = null;
      bodyEl.innerHTML = `<p class="ltm-tasks-empty" style="color:var(--ltm-urgent-fg)">${escapeHtml(state.error)}</p>`;
    } else if (payload) {
      activeOverlayTargets = null;
      bodyEl.innerHTML = renderTaskBody(payload, state.mode, state.activeTestQ);
      hydratePreviewSvgOverlay(bodyEl);
    }

    const numLabel = `${t("complexes.task_fallback", "Задание")} ${state.taskIndex + 1} / ${Math.max(1, state.taskTotal)}`;
    counterEl.textContent = state.complexName ? `${state.complexName} · ${numLabel}` : numLabel;
    prevBtn.disabled = state.loading || state.taskIndex <= 0;
    nextBtn.disabled = state.loading || state.taskIndex + 1 >= state.taskTotal;
  }

  async function loadTask(taskIndex, difficulty) {
    state.taskIndex = taskIndex;
    state.difficulty = difficulty;
    state.activeTestQ = 0;
    state.error = "";

    const cacheKey = `${state.complexId}:${taskIndex}:${difficulty}`;
    if (cache.has(cacheKey)) {
      const cached = cache.get(cacheKey);
      state.payload = cached;
      state.taskTotal = Number(cached.task_total || state.taskTotal || 1);
      state.difficulty = Number(cached.difficulty || difficulty);
      state.availableLevels = Array.isArray(cached.available_levels) ? cached.available_levels : [1];
      state.loading = false;
      render();
      return;
    }

    state.loading = true;
    render();

    try {
      const url = `/api/complexes/${encodeURIComponent(state.complexId)}/tasks/${encodeURIComponent(taskIndex)}/preview?difficulty=${encodeURIComponent(difficulty)}`;
      const resp = await fetch(url, { credentials: "same-origin" });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        state.error = t("complexes.preview_load_error", "Не удалось загрузить предпросмотр задания.");
        state.loading = false;
        render();
        return;
      }
      cache.set(cacheKey, data);
      state.payload = data;
      state.taskTotal = Number(data.task_total || state.taskTotal || 1);
      state.difficulty = Number(data.difficulty || difficulty);
      state.availableLevels = Array.isArray(data.available_levels) && data.available_levels.length ? data.available_levels : [1];
      state.loading = false;
      render();
    } catch (_) {
      state.error = t("complexes.preview_load_error", "Не удалось загрузить предпросмотр задания.");
      state.loading = false;
      render();
    }
  }

  let closeTimer = null;

  function open({ complexId, complexName = "", taskIndex = 0, taskTotal = 1, difficulty = 1 } = {}) {
    if (!complexId) return;
    const el = ensureModalDom();
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }
    state.isOpen = true;
    state.complexId = String(complexId);
    state.complexName = String(complexName || "");
    state.taskTotal = Math.max(1, Number(taskTotal) || 1);
    state.mode = "task";
    el.classList.remove("is-closing");
    el.classList.add("is-open");
    loadTask(Math.max(0, Number(taskIndex) || 0), Number(difficulty) || 1);
  }

  function close() {
    if (!state.isOpen) return;
    state.isOpen = false;
    if (backdropEl) {
      backdropEl.classList.remove("is-open");
      backdropEl.classList.add("is-closing");
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = setTimeout(() => {
        if (backdropEl) backdropEl.classList.remove("is-closing");
        closeTimer = null;
      }, 160);
    }
  }

  window.ComplexTaskPreviewModal = { open, close };
})();
