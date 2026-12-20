(function (global) {
  "use strict";

  const TARGET_PALETTE = [
    "#2563eb",
    "#10b981",
    "#8b5cf6",
    "#f59e0b",
    "#06b6d4",
    "#ec4899",
    "#14b8a6",
    "#f97316",
  ];

  function defaultWt(key, fallback) {
    if (global.i18n && typeof global.i18n.t === "function") {
      const value = global.i18n.t(key);
      if (value && value !== key) return value;
    }
    return fallback;
  }

  function formatPlural(count, one, few, many) {
    const abs = Math.abs(Number(count) || 0);
    const mod100 = abs % 100;
    const mod10 = abs % 10;
    if (mod100 >= 11 && mod100 <= 19) return many;
    if (mod10 === 1) return one;
    if (mod10 >= 2 && mod10 <= 4) return few;
    return many;
  }

  function getTargetColor(idx) {
    return TARGET_PALETTE[Math.abs(Number(idx) || 0) % TARGET_PALETTE.length];
  }

  function withAlphaColor(color, alpha) {
    if (!color) return `rgba(37, 99, 235, ${alpha})`;
    if (color.startsWith("#")) {
      const hex = color.slice(1);
      const r = parseInt(hex.length === 3 ? hex[0] + hex[0] : hex.slice(0, 2), 16) || 0;
      const g = parseInt(hex.length === 3 ? hex[1] + hex[1] : hex.slice(2, 4), 16) || 0;
      const b = parseInt(hex.length === 3 ? hex[2] + hex[2] : hex.slice(4, 6), 16) || 0;
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
    return color;
  }

  function resolveHighlightScope(scopeEl, selectors) {
    if (scopeEl && typeof scopeEl.closest === "function") {
      const list = Array.isArray(selectors) && selectors.length
        ? selectors
        : [".s2-review-answers", ".s2-inline-review-card", ".s3-review-answers", ".s3-review-item", ".s3-review-card"];
      for (let i = 0; i < list.length; i += 1) {
        const found = scopeEl.closest(list[i]);
        if (found) return found;
      }
    }
    return scopeEl || document;
  }

  function applyTargetHighlight(scopeEl, targetIndex, selectors) {
    const parentContainer = resolveHighlightScope(scopeEl, selectors);
    const allTargetElements = parentContainer.querySelectorAll("[data-target-index]");
    allTargetElements.forEach(function (el) {
      const elTid = el.getAttribute("data-target-index");
      if (elTid === String(targetIndex)) {
        el.style.opacity = "1";
        el.style.zIndex = "30";
        if (!el.matches("g, polygon, polyline, circle, path, text")) {
          el.style.boxShadow = "0 0 0 2px rgba(59, 130, 246, 0.55)";
        } else if (el.matches("polygon, polyline, circle")) {
          el.style.filter = "drop-shadow(0 0 4px rgba(37, 99, 235, 0.5))";
        }
      } else {
        el.style.opacity = "0.22";
        el.style.boxShadow = "";
        el.style.filter = "";
        el.style.zIndex = "";
      }
    });
  }

  function clearTargetHighlight(scopeEl, selectors) {
    const parentContainer = resolveHighlightScope(scopeEl, selectors);
    const allTargetElements = parentContainer.querySelectorAll("[data-target-index]");
    allTargetElements.forEach(function (el) {
      el.style.opacity = "";
      el.style.boxShadow = "";
      el.style.filter = "";
      el.style.zIndex = "";
    });
  }

  function makeSvgEl(tag) {
    return document.createElementNS("http://www.w3.org/2000/svg", tag);
  }

  function buildTargetMaps(targetsInfo) {
    const targetInfoMap = {};
    const clickToTargetMap = {};
    (Array.isArray(targetsInfo) ? targetsInfo : []).forEach(function (info, i) {
      const idx = info && typeof info.index === "number" ? info.index : i;
      targetInfoMap[idx] = info;
      if (info && typeof info.matched_click_idx === "number" && info.matched_click_idx >= 0) {
        clickToTargetMap[info.matched_click_idx] = idx;
      }
    });
    return { targetInfoMap: targetInfoMap, clickToTargetMap: clickToTargetMap };
  }

  function renderTargetsIntoLayer(layerEl, targets, targetInfoMap, normPt, wt) {
    (Array.isArray(targets) ? targets : []).forEach(function (target, targetIdx) {
      if (!target) return;
      const info = targetInfoMap[targetIdx];
      const isMissed = info ? info.found === false : false;
      const baseColor = isMissed ? "#ef4444" : getTargetColor(targetIdx);

      const shape =
        target.shape ||
        target.type ||
        (Array.isArray(target.points) && target.points.length >= 3 ? "polygon" : "point");

      const statusLabel = isMissed
        ? wt("s2.target_missed", "Не найдено")
        : wt("s2.target_found", "Найдено");
      const titleText = `${target.label || wt("s2.target_default", "Мишень")} (${statusLabel})`;

      if (shape === "polygon" || (Array.isArray(target.points) && target.points.length >= 3)) {
        const rawPts = target.points || [];
        const pts = rawPts.map(normPt).filter(Boolean);
        if (pts.length >= 3) {
          const polyEl = makeSvgEl("polygon");
          polyEl.setAttribute("points", pts.map(function (p) { return `${p.x},${p.y}`; }).join(" "));
          polyEl.setAttribute("fill", isMissed ? "rgba(239, 68, 68, 0.14)" : withAlphaColor(baseColor, 0.18));
          polyEl.setAttribute("stroke", baseColor);
          polyEl.setAttribute("stroke-width", isMissed ? "4" : "3");
          polyEl.setAttribute("stroke-linejoin", "round");
          polyEl.setAttribute("data-target-index", String(targetIdx));
          polyEl.setAttribute("data-review-target-shape", "polygon");
          polyEl.setAttribute("class", "s2-target-shape");
          polyEl.style.cursor = "pointer";
          polyEl.style.pointerEvents = "auto";
          polyEl.style.transition = "opacity 0.15s ease, filter 0.15s ease";

          const titleEl = makeSvgEl("title");
          titleEl.textContent = titleText;
          polyEl.appendChild(titleEl);
          layerEl.appendChild(polyEl);
        }
      } else if (shape === "freehand" || (Array.isArray(target.points) && target.points.length >= 2)) {
        const rawPts = target.points || [];
        const pts = rawPts.map(normPt).filter(Boolean);
        if (pts.length >= 2) {
          const polylineEl = makeSvgEl("polyline");
          polylineEl.setAttribute("points", pts.map(function (p) { return `${p.x},${p.y}`; }).join(" "));
          polylineEl.setAttribute("fill", "none");
          polylineEl.setAttribute("stroke", baseColor);
          polylineEl.setAttribute("stroke-width", isMissed ? "4" : "3");
          polylineEl.setAttribute("stroke-dasharray", "10 6");
          polylineEl.setAttribute("stroke-linecap", "round");
          polylineEl.setAttribute("data-target-index", String(targetIdx));
          polylineEl.setAttribute("data-review-target-shape", "freehand");
          polylineEl.setAttribute("class", "s2-target-shape");
          polylineEl.style.cursor = "pointer";
          polylineEl.style.pointerEvents = "auto";
          polylineEl.style.transition = "opacity 0.15s ease, filter 0.15s ease";

          const titleEl = makeSvgEl("title");
          titleEl.textContent = titleText;
          polylineEl.appendChild(titleEl);
          layerEl.appendChild(polylineEl);
        }
      } else {
        const pt = normPt(target.point || target.coordinates || (target.x != null ? [target.x, target.y] : null));
        if (pt) {
          // Point target rendered as a dashed tolerance ring (distinct from user click dot)
          const ring = makeSvgEl("circle");
          ring.setAttribute("cx", String(pt.x));
          ring.setAttribute("cy", String(pt.y));
          ring.setAttribute("r", "22");
          ring.setAttribute("fill", isMissed ? "rgba(239, 68, 68, 0.10)" : withAlphaColor(baseColor, 0.12));
          ring.setAttribute("stroke", baseColor);
          ring.setAttribute("stroke-width", isMissed ? "3.5" : "3");
          ring.setAttribute("stroke-dasharray", "6 4");
          ring.setAttribute("data-target-index", String(targetIdx));
          ring.setAttribute("data-review-target-shape", "point-ring");
          ring.setAttribute("class", "s2-target-shape");
          ring.style.cursor = "pointer";
          ring.style.pointerEvents = "auto";
          ring.style.transition = "opacity 0.15s ease, filter 0.15s ease";

          const titleEl = makeSvgEl("title");
          titleEl.textContent = titleText;
          ring.appendChild(titleEl);
          layerEl.appendChild(ring);
        }
      }
    });
  }

  function renderUserMarksIntoLayer(layerEl, userData, targets, clickToTargetMap, normPt, wt) {
    const polygons = Array.isArray(userData.polygons) ? userData.polygons : [];
    const lines = Array.isArray(userData.lines) ? userData.lines : [];
    const clicks = Array.isArray(userData.clicks) ? userData.clicks : [];

    polygons.forEach(function (poly) {
      const rawPts = poly && (poly.points || poly);
      if (!Array.isArray(rawPts) || rawPts.length < 3) return;
      const pts = rawPts.map(normPt).filter(Boolean);
      if (pts.length < 3) return;
      const polygonEl = makeSvgEl("polygon");
      polygonEl.setAttribute("points", pts.map(function (p) { return `${p.x},${p.y}`; }).join(" "));
      polygonEl.setAttribute("fill", "rgba(37, 99, 235, 0.14)");
      polygonEl.setAttribute("stroke", "#2563eb");
      polygonEl.setAttribute("stroke-width", "3");
      polygonEl.style.pointerEvents = "auto";
      layerEl.appendChild(polygonEl);
    });

    lines.forEach(function (line) {
      const rawPts = line && (line.points || line);
      if (!Array.isArray(rawPts) || rawPts.length < 2) return;
      const pts = rawPts.map(normPt).filter(Boolean);
      if (pts.length < 2) return;
      const polylineEl = makeSvgEl("polyline");
      polylineEl.setAttribute("points", pts.map(function (p) { return `${p.x},${p.y}`; }).join(" "));
      polylineEl.setAttribute("fill", "none");
      polylineEl.setAttribute("stroke", "#2563eb");
      polylineEl.setAttribute("stroke-width", "3");
      polylineEl.setAttribute("stroke-dasharray", "8 4");
      polylineEl.style.pointerEvents = "auto";
      layerEl.appendChild(polylineEl);
    });

    clicks.forEach(function (click, clickIdx) {
      const pt = normPt(click);
      if (!pt) return;

      const matchedTargetIdx = clickToTargetMap[clickIdx];
      const isHit = matchedTargetIdx !== undefined && matchedTargetIdx !== null;
      const color = isHit ? getTargetColor(matchedTargetIdx) : "#ef4444";

      const g = makeSvgEl("g");
      g.setAttribute("class", "s2-click-marker");
      g.style.cursor = "pointer";
      g.style.pointerEvents = "auto";
      g.style.transition = "opacity 0.15s ease";
      if (isHit) {
        g.setAttribute("data-target-index", String(matchedTargetIdx));
      }
      g.setAttribute("data-click-index", String(clickIdx));

      const shadowCircle = makeSvgEl("circle");
      shadowCircle.setAttribute("cx", String(pt.x));
      shadowCircle.setAttribute("cy", String(pt.y));
      shadowCircle.setAttribute("r", "15");
      shadowCircle.setAttribute("fill", "rgba(0, 0, 0, 0.25)");

      const circle = makeSvgEl("circle");
      circle.setAttribute("cx", String(pt.x));
      circle.setAttribute("cy", String(pt.y));
      circle.setAttribute("r", "13");
      circle.setAttribute("fill", color);
      circle.setAttribute("stroke", "#ffffff");
      circle.setAttribute("stroke-width", "2.5");

      const text = makeSvgEl("text");
      text.setAttribute("x", String(pt.x));
      text.setAttribute("y", String(pt.y + 1));
      text.setAttribute("fill", "#ffffff");
      text.setAttribute("font-size", "11");
      text.setAttribute("font-weight", "700");
      text.setAttribute("font-family", "Inter, system-ui, sans-serif");
      text.setAttribute("text-anchor", "middle");
      text.setAttribute("dominant-baseline", "central");
      text.textContent = String(clickIdx + 1);

      const titleEl = makeSvgEl("title");
      const targetName =
        isHit && targets[matchedTargetIdx] && targets[matchedTargetIdx].label
          ? targets[matchedTargetIdx].label
          : "";
      titleEl.textContent = isHit
        ? `${wt("s2.click_n", "Клик")} ${clickIdx + 1}: ${wt("s2.hit", "Попадание")} (${targetName || wt("s2.target_default", "Цель")})`
        : `${wt("s2.click_n", "Клик")} ${clickIdx + 1}: ${wt("s2.miss", "Промах")}`;

      g.appendChild(shadowCircle);
      g.appendChild(circle);
      g.appendChild(text);
      g.appendChild(titleEl);
      layerEl.appendChild(g);
    });
  }

  function appendTargetsLegend(container, targets, targetInfoMap, wt) {
    if (!targets.length) return;
    const legend = document.createElement("div");
    legend.className = "review-click-legend";
    legend.style.marginTop = "12px";
    legend.style.display = "grid";
    legend.style.gridTemplateColumns = "repeat(auto-fit, minmax(220px, 1fr))";
    legend.style.gap = "8px";
    legend.style.width = "100%";

    targets.forEach(function (target, targetIdx) {
      const info = targetInfoMap[targetIdx];
      const isMissed = info ? info.found === false : false;
      const color = isMissed ? "#ef4444" : getTargetColor(targetIdx);
      const matchedClickIdx =
        info && typeof info.matched_click_idx === "number" && info.matched_click_idx >= 0
          ? info.matched_click_idx
          : null;

      const row = document.createElement("div");
      row.setAttribute("data-target-index", String(targetIdx));
      row.style.display = "flex";
      row.style.alignItems = "center";
      row.style.justifyContent = "space-between";
      row.style.gap = "8px";
      row.style.padding = "8px 10px";
      row.style.borderRadius = "10px";
      row.style.fontSize = "12px";
      row.style.lineHeight = "1.3";
      row.style.cursor = "pointer";
      row.style.minWidth = "0";
      row.style.boxSizing = "border-box";
      row.style.transition = "opacity 0.15s ease, box-shadow 0.15s ease";
      row.style.border = isMissed
        ? "1px solid rgba(239, 68, 68, 0.25)"
        : "1px solid var(--color-border-subtle, rgba(15, 23, 42, 0.1))";
      row.style.background = isMissed
        ? "rgba(239, 68, 68, 0.06)"
        : "var(--color-surface-2, rgba(15, 23, 42, 0.03))";

      const left = document.createElement("div");
      left.style.display = "flex";
      left.style.alignItems = "center";
      left.style.gap = "8px";
      left.style.minWidth = "0";

      const swatch = document.createElement("span");
      swatch.style.display = "inline-block";
      swatch.style.width = "10px";
      swatch.style.height = "10px";
      swatch.style.borderRadius = "3px";
      swatch.style.flexShrink = "0";
      swatch.style.backgroundColor = color;

      const nameSpan = document.createElement("span");
      nameSpan.style.fontWeight = "600";
      nameSpan.style.color = "var(--color-text-main, #0f172a)";
      nameSpan.style.overflow = "hidden";
      nameSpan.style.textOverflow = "ellipsis";
      nameSpan.style.whiteSpace = "nowrap";
      const labelText =
        (target && target.label) || `${wt("s2.target_default", "Мишень")} ${targetIdx + 1}`;
      nameSpan.textContent = labelText;
      nameSpan.title = labelText;

      left.appendChild(swatch);
      left.appendChild(nameSpan);

      const right = document.createElement("div");
      right.style.display = "flex";
      right.style.alignItems = "center";
      right.style.gap = "6px";
      right.style.flexShrink = "0";

      if (matchedClickIdx !== null) {
        const clickTag = document.createElement("span");
        clickTag.style.fontSize = "11px";
        clickTag.style.fontWeight = "600";
        clickTag.style.color = "var(--color-text-secondary, #475569)";
        clickTag.textContent = `${wt("s2.click_n", "Клик")} №${matchedClickIdx + 1}`;
        right.appendChild(clickTag);
      }

      const statusBadge = document.createElement("span");
      statusBadge.style.padding = "2px 7px";
      statusBadge.style.borderRadius = "6px";
      statusBadge.style.fontSize = "11px";
      statusBadge.style.fontWeight = "700";
      statusBadge.style.background = isMissed
        ? "rgba(239, 68, 68, 0.12)"
        : "rgba(16, 185, 129, 0.12)";
      statusBadge.style.color = isMissed ? "#b91c1c" : "#047857";
      statusBadge.textContent = isMissed
        ? wt("s2.target_missed", "Не найдено")
        : wt("s2.target_found", "Найдено");

      right.appendChild(statusBadge);
      row.appendChild(left);
      row.appendChild(right);
      legend.appendChild(row);
    });

    container.appendChild(legend);
  }

  function appendHoverHighlight(card, scopeSelectors) {
    card.addEventListener(
      "mouseenter",
      function (e) {
        const targetEl =
          e.target && typeof e.target.closest === "function"
            ? e.target.closest("[data-target-index]")
            : null;
        if (!targetEl) return;
        const tid = targetEl.getAttribute("data-target-index");
        if (tid === null || tid === "") return;
        applyTargetHighlight(card, tid, scopeSelectors);
      },
      true
    );
    card.addEventListener(
      "mouseleave",
      function () {
        clearTargetHighlight(card, scopeSelectors);
      },
      true
    );
  }

  function createUnifiedClickComparisonReviewMediaItem(userItem, refItem, options) {
    const opts = options && typeof options === "object" ? options : {};
    const wt = typeof opts.wt === "function" ? opts.wt : defaultWt;
    const scopeSelectors = opts.scopeSelectors;

    const uItem = userItem && typeof userItem === "object" ? userItem : {};
    const rItem = refItem && typeof refItem === "object" ? refItem : uItem;

    const targets = Array.isArray(rItem.targets) && rItem.targets.length
      ? rItem.targets
      : Array.isArray(uItem.targets) ? uItem.targets : [];
    const clicks = Array.isArray(uItem.clicks) ? uItem.clicks : [];
    const polygons = Array.isArray(uItem.polygons) ? uItem.polygons : [];
    const lines = Array.isArray(uItem.lines) ? uItem.lines : [];
    const targetsInfo = Array.isArray(rItem.targets_info) && rItem.targets_info.length
      ? rItem.targets_info
      : Array.isArray(uItem.targets_info) ? uItem.targets_info : [];
    const imageUrl = uItem.imageUrl || uItem.image_url || rItem.imageUrl || rItem.image_url || "";

    const maps = buildTargetMaps(targetsInfo);
    const targetInfoMap = maps.targetInfoMap;
    const clickToTargetMap = maps.clickToTargetMap;

    const card = document.createElement("article");
    card.className =
      opts.cardClassName ||
      "review-click-unified w-full max-w-full";
    card.style.gridColumn = "1 / -1";
    card.style.width = "100%";
    card.style.maxWidth = "100%";
    card.style.minWidth = "0";
    card.style.boxSizing = "border-box";
    card.setAttribute("data-review-click", "unified");

    // Compact toolbar: counters on the left, layer toggles on the right (no duplicate titles)
    const toolbar = document.createElement("div");
    toolbar.style.display = "flex";
    toolbar.style.flexWrap = "wrap";
    toolbar.style.alignItems = "center";
    toolbar.style.justifyContent = "space-between";
    toolbar.style.gap = "8px";
    toolbar.style.marginBottom = "10px";

    const badgesWrap = document.createElement("div");
    badgesWrap.style.display = "flex";
    badgesWrap.style.flexWrap = "wrap";
    badgesWrap.style.alignItems = "center";
    badgesWrap.style.gap = "6px";

    const totalTargets = targets.length;
    const totalClicks = clicks.length;
    const totalShapes = polygons.length + lines.length;
    const foundTargets = Object.keys(targetInfoMap).filter(function (k) {
      return targetInfoMap[k] && targetInfoMap[k].found === true;
    }).length;

    const clicksBadge = document.createElement("span");
    clicksBadge.style.display = "inline-flex";
    clicksBadge.style.alignItems = "center";
    clicksBadge.style.padding = "3px 9px";
    clicksBadge.style.borderRadius = "999px";
    clicksBadge.style.fontSize = "12px";
    clicksBadge.style.fontWeight = "700";
    if (totalClicks === 0 && totalShapes > 0) {
      clicksBadge.style.background = "rgba(37, 99, 235, 0.10)";
      clicksBadge.style.color = "#1d4ed8";
      clicksBadge.textContent = `${totalShapes} / ${totalTargets}`;
    } else {
      const allExact = totalTargets > 0 && foundTargets === totalTargets && totalClicks === foundTargets;
      clicksBadge.style.background = allExact ? "rgba(16, 185, 129, 0.12)" : "rgba(245, 158, 11, 0.14)";
      clicksBadge.style.color = allExact ? "#047857" : "#b45309";
      clicksBadge.textContent = `${totalClicks} ${formatPlural(
        totalClicks,
        wt("s2.click_one", "клик"),
        wt("s2.click_few", "клика"),
        wt("s2.click_many", "кликов")
      )}`;
    }

    const targetsBadge = document.createElement("span");
    targetsBadge.style.display = "inline-flex";
    targetsBadge.style.alignItems = "center";
    targetsBadge.style.padding = "3px 9px";
    targetsBadge.style.borderRadius = "999px";
    targetsBadge.style.fontSize = "12px";
    targetsBadge.style.fontWeight = "700";
    targetsBadge.style.background = "rgba(37, 99, 235, 0.10)";
    targetsBadge.style.color = "#1d4ed8";
    targetsBadge.textContent = `${wt("s2.click_found_summary", "Найдено")}: ${foundTargets} / ${totalTargets}`;

    badgesWrap.appendChild(clicksBadge);
    if (totalTargets > 0) {
      badgesWrap.appendChild(targetsBadge);
    }

    const controlsWrap = document.createElement("div");
    controlsWrap.style.display = "flex";
    controlsWrap.style.flexWrap = "wrap";
    controlsWrap.style.alignItems = "center";
    controlsWrap.style.gap = "6px";

    let showClicks = true;
    // 0 = 100%, 1 = 20%, 2 = hidden
    let refMode = 0;

    function styleToggleBtn(btn, active) {
      btn.type = "button";
      btn.style.padding = "4px 10px";
      btn.style.borderRadius = "8px";
      btn.style.fontSize = "12px";
      btn.style.fontWeight = "600";
      btn.style.cursor = "pointer";
      btn.style.border = active
        ? "1px solid rgba(37, 99, 235, 0.35)"
        : "1px solid var(--color-border-subtle, rgba(15, 23, 42, 0.14))";
      btn.style.background = active
        ? "rgba(37, 99, 235, 0.10)"
        : "var(--color-surface-1, #ffffff)";
      btn.style.color = active
        ? "#1d4ed8"
        : "var(--color-text-secondary, #475569)";
      btn.style.transition = "background 0.15s ease, color 0.15s ease, border-color 0.15s ease";
    }

    const clicksToggle = document.createElement("button");
    clicksToggle.setAttribute("data-toggle-layer", "clicks");
    const refToggle = document.createElement("button");
    refToggle.setAttribute("data-toggle-layer", "targets");

    function updateToggleButtons() {
      clicksToggle.textContent = showClicks
        ? wt("s2.click_toggle_clicks_on", "Клики: вкл")
        : wt("s2.click_toggle_clicks_off", "Клики: выкл");
      clicksToggle.setAttribute("aria-pressed", showClicks ? "true" : "false");
      styleToggleBtn(clicksToggle, showClicks);

      if (refMode === 0) {
        refToggle.textContent = wt("s2.click_toggle_ref_full", "Эталон: 100%");
        styleToggleBtn(refToggle, true);
      } else if (refMode === 1) {
        refToggle.textContent = wt("s2.click_toggle_ref_dim", "Эталон: 20%");
        styleToggleBtn(refToggle, true);
      } else {
        refToggle.textContent = wt("s2.click_toggle_ref_off", "Эталон: выкл");
        styleToggleBtn(refToggle, false);
      }
      refToggle.setAttribute("aria-pressed", refMode !== 2 ? "true" : "false");
    }

    controlsWrap.appendChild(clicksToggle);
    controlsWrap.appendChild(refToggle);
    toolbar.appendChild(badgesWrap);
    toolbar.appendChild(controlsWrap);
    card.appendChild(toolbar);

    // Single full-width image frame with bounded height
    const frame = document.createElement("div");
    frame.style.position = "relative";
    frame.style.width = "100%";
    frame.style.maxWidth = "100%";
    frame.style.minHeight = "220px";
    frame.style.maxHeight = "480px";
    frame.style.aspectRatio = "4 / 3";
    frame.style.borderRadius = "14px";
    frame.style.overflow = "hidden";
    frame.style.background = "var(--color-surface-1, #0f172a)";
    frame.style.border = "1px solid var(--color-border-strong, rgba(15, 23, 42, 0.14))";
    frame.style.userSelect = "none";
    frame.style.boxSizing = "border-box";
    frame.style.margin = "0 auto";

    const img = document.createElement("img");
    img.style.position = "absolute";
    img.style.inset = "0";
    img.style.width = "100%";
    img.style.height = "100%";
    img.style.objectFit = "contain";
    img.style.pointerEvents = "none";
    img.style.userSelect = "none";
    img.src = imageUrl;
    img.alt = wt("s2.click_unified_alt", "Сравнение кликов и эталона");
    frame.appendChild(img);

    const svg = makeSvgEl("svg");
    svg.style.position = "absolute";
    svg.style.inset = "0";
    svg.style.width = "100%";
    svg.style.height = "100%";
    svg.style.pointerEvents = "none";
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    frame.appendChild(svg);

    function syncLayerVisibility() {
      const targetLayer = svg.querySelector('[data-layer="targets"]');
      const clicksLayer = svg.querySelector('[data-layer="clicks"]');
      if (targetLayer) {
        if (refMode === 0) {
          targetLayer.style.opacity = "1";
          targetLayer.style.display = "";
        } else if (refMode === 1) {
          targetLayer.style.opacity = "0.2";
          targetLayer.style.display = "";
        } else {
          targetLayer.style.display = "none";
        }
      }
      if (clicksLayer) {
        clicksLayer.style.display = showClicks ? "" : "none";
      }
    }

    function renderSvgOverlay() {
      const nw = img.naturalWidth || 800;
      const nh = img.naturalHeight || 600;
      frame.style.aspectRatio = `${nw} / ${nh}`;
      svg.setAttribute("viewBox", `0 0 ${nw} ${nh}`);
      svg.innerHTML = "";

      function normPt(rawPt) {
        if (!rawPt) return null;
        const rx = rawPt.x ?? rawPt[0];
        const ry = rawPt.y ?? rawPt[1];
        if (rx == null || ry == null) return null;
        return {
          x: rx <= 1 && nw > 1 ? rx * nw : Number(rx),
          y: ry <= 1 && nh > 1 ? ry * nh : Number(ry),
        };
      }

      const targetLayer = makeSvgEl("g");
      targetLayer.setAttribute("data-layer", "targets");
      targetLayer.style.transition = "opacity 0.15s ease";
      renderTargetsIntoLayer(targetLayer, targets, targetInfoMap, normPt, wt);
      svg.appendChild(targetLayer);

      const clicksLayer = makeSvgEl("g");
      clicksLayer.setAttribute("data-layer", "clicks");
      clicksLayer.style.transition = "opacity 0.15s ease";
      renderUserMarksIntoLayer(clicksLayer, uItem, targets, clickToTargetMap, normPt, wt);
      svg.appendChild(clicksLayer);

      syncLayerVisibility();
    }

    clicksToggle.addEventListener("click", function () {
      showClicks = !showClicks;
      updateToggleButtons();
      syncLayerVisibility();
    });

    refToggle.addEventListener("click", function () {
      refMode = (refMode + 1) % 3;
      updateToggleButtons();
      syncLayerVisibility();
    });

    updateToggleButtons();
    renderSvgOverlay();
    if (!img.complete) {
      img.addEventListener("load", renderSvgOverlay);
    }

    if (typeof opts.createZoomButton === "function") {
      const zoomBtn = opts.createZoomButton(
        imageUrl,
        wt("s2.click_unified_alt", "Сравнение кликов и эталона")
      );
      if (zoomBtn) {
        frame.appendChild(zoomBtn);
      }
    }
    card.appendChild(frame);

    appendTargetsLegend(card, targets, targetInfoMap, wt);

    if (Array.isArray(uItem.labels_clicks) && uItem.labels_clicks.some(Boolean)) {
      const userLabelsBlock = document.createElement("div");
      userLabelsBlock.style.marginTop = "10px";
      userLabelsBlock.style.display = "flex";
      userLabelsBlock.style.flexWrap = "wrap";
      userLabelsBlock.style.gap = "6px";
      uItem.labels_clicks.forEach(function (userLabel, labelIdx) {
        if (!userLabel) return;
        const matchedTgt = clickToTargetMap[labelIdx];
        const chip = document.createElement("div");
        chip.style.display = "inline-flex";
        chip.style.alignItems = "center";
        chip.style.gap = "6px";
        chip.style.padding = "4px 9px";
        chip.style.borderRadius = "8px";
        chip.style.fontSize = "12px";
        chip.style.border = "1px solid var(--color-border-subtle, rgba(15, 23, 42, 0.12))";
        chip.style.background = "var(--color-surface-2, rgba(15, 23, 42, 0.03))";
        if (matchedTgt !== undefined && matchedTgt !== null) {
          chip.setAttribute("data-target-index", String(matchedTgt));
        }

        const numBadge = document.createElement("span");
        numBadge.style.display = "inline-flex";
        numBadge.style.alignItems = "center";
        numBadge.style.justifyContent = "center";
        numBadge.style.width = "18px";
        numBadge.style.height = "18px";
        numBadge.style.borderRadius = "999px";
        numBadge.style.fontSize = "11px";
        numBadge.style.fontWeight = "700";
        numBadge.style.color = "#ffffff";
        numBadge.style.background =
          matchedTgt !== undefined && matchedTgt !== null
            ? getTargetColor(matchedTgt)
            : "#ef4444";
        numBadge.textContent = String(labelIdx + 1);

        const textSpan = document.createElement("span");
        textSpan.textContent = userLabel;

        chip.appendChild(numBadge);
        chip.appendChild(textSpan);
        userLabelsBlock.appendChild(chip);
      });
      card.appendChild(userLabelsBlock);
    }

    appendHoverHighlight(card, scopeSelectors);
    return card;
  }

  function createClickComparisonReviewMediaItem(item, options) {
    const opts = options && typeof options === "object" ? options : {};
    const wt = typeof opts.wt === "function" ? opts.wt : defaultWt;
    const scopeSelectors = opts.scopeSelectors;

    const card = document.createElement("article");
    card.className =
      opts.cardClassName ||
      "s2-review-media-card s2-review-media-card--image s2-review-media-card--full w-full max-w-full";
    card.style.gridColumn = "1 / -1";
    card.style.width = "100%";
    card.style.maxWidth = "100%";
    card.style.minWidth = "0";
    card.style.boxSizing = "border-box";

    const isUser = Boolean(item.is_user);
    card.setAttribute("data-review-click", isUser ? "user-clicks" : "ref-targets");

    const targets = Array.isArray(item.targets) ? item.targets : [];
    const clicks = Array.isArray(item.clicks) ? item.clicks : [];
    const polygons = Array.isArray(item.polygons) ? item.polygons : [];
    const lines = Array.isArray(item.lines) ? item.lines : [];
    const targetsInfo = Array.isArray(item.targets_info) ? item.targets_info : [];

    const maps = buildTargetMaps(targetsInfo);
    const targetInfoMap = maps.targetInfoMap;
    const clickToTargetMap = maps.clickToTargetMap;

    // Compact badge row without duplicating outer column titles
    const header = document.createElement("div");
    header.style.display = "flex";
    header.style.alignItems = "center";
    header.style.justifyContent = "flex-end";
    header.style.gap = "8px";
    header.style.marginBottom = "8px";

    const badge = document.createElement("span");
    badge.style.display = "inline-flex";
    badge.style.alignItems = "center";
    badge.style.padding = "2px 9px";
    badge.style.borderRadius = "999px";
    badge.style.fontSize = "12px";
    badge.style.fontWeight = "700";

    if (isUser) {
      const hitCount = Object.keys(clickToTargetMap).length;
      const totalClicks = clicks.length;
      const totalShapes = polygons.length + lines.length;
      if (totalClicks === 0 && totalShapes > 0) {
        badge.style.background = "rgba(37, 99, 235, 0.10)";
        badge.style.color = "#1d4ed8";
        badge.textContent = `${totalShapes} / ${targets.length}`;
      } else {
        const isExact = hitCount === targets.length && totalClicks === hitCount;
        badge.style.background = isExact ? "rgba(16, 185, 129, 0.12)" : "rgba(245, 158, 11, 0.14)";
        badge.style.color = isExact ? "#047857" : "#b45309";
        badge.textContent = `${totalClicks} ${formatPlural(
          totalClicks,
          wt("s2.click_one", "клик"),
          wt("s2.click_few", "клика"),
          wt("s2.click_many", "кликов")
        )}`;
      }
    } else {
      const totalTargets = targets.length;
      badge.style.background = "rgba(37, 99, 235, 0.10)";
      badge.style.color = "#1d4ed8";
      badge.textContent = `${totalTargets} ${formatPlural(
        totalTargets,
        wt("s2.target_one", "мишень"),
        wt("s2.target_few", "мишени"),
        wt("s2.target_many", "мишеней")
      )}`;
    }

    header.appendChild(badge);
    card.appendChild(header);

    const imageUrl = item.imageUrl || item.image_url || "";
    const frame = document.createElement("div");
    frame.style.position = "relative";
    frame.style.width = "100%";
    frame.style.maxWidth = "100%";
    frame.style.minHeight = "220px";
    frame.style.maxHeight = "460px";
    frame.style.aspectRatio = "4 / 3";
    frame.style.borderRadius = "14px";
    frame.style.overflow = "hidden";
    frame.style.background = "var(--color-surface-1, #0f172a)";
    frame.style.border = "1px solid var(--color-border-strong, rgba(15, 23, 42, 0.14))";
    frame.style.userSelect = "none";
    frame.style.boxSizing = "border-box";

    const img = document.createElement("img");
    img.style.position = "absolute";
    img.style.inset = "0";
    img.style.width = "100%";
    img.style.height = "100%";
    img.style.objectFit = "contain";
    img.style.pointerEvents = "none";
    img.style.userSelect = "none";
    img.src = imageUrl;
    img.alt = isUser
      ? wt("s2.click_your_answer", "Твоё решение")
      : wt("s2.click_reference", "Эталон");
    frame.appendChild(img);

    const svg = makeSvgEl("svg");
    svg.style.position = "absolute";
    svg.style.inset = "0";
    svg.style.width = "100%";
    svg.style.height = "100%";
    svg.style.pointerEvents = "none";
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    frame.appendChild(svg);

    function renderSvgOverlay() {
      const nw = img.naturalWidth || 800;
      const nh = img.naturalHeight || 600;
      frame.style.aspectRatio = `${nw} / ${nh}`;
      svg.setAttribute("viewBox", `0 0 ${nw} ${nh}`);
      svg.innerHTML = "";

      function normPt(rawPt) {
        if (!rawPt) return null;
        const rx = rawPt.x ?? rawPt[0];
        const ry = rawPt.y ?? rawPt[1];
        if (rx == null || ry == null) return null;
        return {
          x: rx <= 1 && nw > 1 ? rx * nw : Number(rx),
          y: ry <= 1 && nh > 1 ? ry * nh : Number(ry),
        };
      }

      if (isUser) {
        renderUserMarksIntoLayer(svg, item, targets, clickToTargetMap, normPt, wt);
      } else {
        renderTargetsIntoLayer(svg, targets, targetInfoMap, normPt, wt);
      }
    }

    renderSvgOverlay();
    if (!img.complete) {
      img.addEventListener("load", renderSvgOverlay);
    }

    if (typeof opts.createZoomButton === "function") {
      const zoomTitle = isUser
        ? wt("s2.click_your_answer", "Твоё решение")
        : wt("s2.click_reference", "Эталон");
      const zoomBtn = opts.createZoomButton(imageUrl, zoomTitle);
      if (zoomBtn) {
        frame.appendChild(zoomBtn);
      }
    }
    card.appendChild(frame);

    if (!isUser && targets.length > 0) {
      appendTargetsLegend(card, targets, targetInfoMap, wt);
    }

    appendHoverHighlight(card, scopeSelectors);
    return card;
  }

  global.ActraReviewClickMedia = {
    createClickComparisonReviewMediaItem: createClickComparisonReviewMediaItem,
    createUnifiedClickComparisonReviewMediaItem: createUnifiedClickComparisonReviewMediaItem,
  };
})(typeof window !== "undefined" ? window : globalThis);
