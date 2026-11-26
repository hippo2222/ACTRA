/**
 * Whole-root perceptual DOM sensors for ACTRA visual gate (Principle P1).
 *
 * Designed to run inside Playwright `page.evaluate(...)` against `#task-content`
 * (or any workspace root) without relying on task-specific private selectors.
 */

export function collectWholeRootFindingsInBrowser(options = {}) {
  const rootSelector = options.rootSelector || "#task-content";
  const toolbarSelector = options.toolbarSelector || ".s1-toolbar";
  const maxFontSizesPerPanel = Number.isFinite(options.maxFontSizesPerPanel) ? options.maxFontSizesPerPanel : 3;
  const allowVerticalScroll = Boolean(options.allowVerticalScroll);

  const root = document.querySelector(rootSelector) || document.body;
  const toolbar = document.querySelector(toolbarSelector);
  const findings = [];
  const metrics = { panels: [], completedState: false, viewport: { width: window.innerWidth, height: window.innerHeight } };

  if (!root) {
    findings.push({
      id: "sensor:missing_root",
      sensor: "dom_root",
      severity: "Blocker",
      zone: rootSelector,
      message: `Workspace root "${rootSelector}" not found in DOM.`,
    });
    return { passed: false, findings, metrics };
  }

  function isVisible(el) {
    if (!el || !(el instanceof Element)) return false;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity || "1") <= 0.02) {
      return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1;
  }

  function isIconElement(el) {
    if (!el) return false;
    if (el.closest && el.closest("svg")) return true;
    return el.classList && (el.classList.contains("material-symbols-outlined") || el.classList.contains("material-icons"));
  }

  function parseRgb(colorStr) {
    if (!colorStr || typeof colorStr !== "string") return null;
    const m = colorStr.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (m) {
      return {
        r: Number(m[1]),
        g: Number(m[2]),
        b: Number(m[3]),
        a: m[4] == null ? 1 : Number(m[4]),
      };
    }
    const srgb = colorStr.match(/color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/i);
    if (srgb) {
      return {
        r: Number(srgb[1]) * 255,
        g: Number(srgb[2]) * 255,
        b: Number(srgb[3]) * 255,
        a: srgb[4] == null ? 1 : Number(srgb[4]),
      };
    }
    return null;
  }

  function isErrorSpectrumRgb(rgb) {
    if (!rgb || rgb.a <= 0.25) return false;
    return rgb.r >= 115 && rgb.r >= rgb.g * 1.25 && rgb.r >= rgb.b * 1.45;
  }

  function isPrimaryBlueIndigoRgb(rgb) {
    if (!rgb || rgb.a <= 0.25) return false;
    return rgb.b >= 135 && rgb.b >= rgb.r * 1.25 && rgb.b >= rgb.g * 1.15;
  }

  function hasVisibleBorder(el) {
    if (!el) return false;
    const cs = window.getComputedStyle(el);
    const top = parseFloat(cs.borderTopWidth || "0");
    const right = parseFloat(cs.borderRightWidth || "0");
    const bottom = parseFloat(cs.borderBottomWidth || "0");
    const left = parseFloat(cs.borderLeftWidth || "0");
    const hasWidth = top >= 0.75 || right >= 0.75 || bottom >= 0.75 || left >= 0.75;
    if (!hasWidth) return false;
    const c = parseRgb(cs.borderTopColor || cs.borderLeftColor);
    return !c || c.a > 0.08;
  }

  function hasOpaqueCardBg(el) {
    if (!el) return false;
    const c = parseRgb(window.getComputedStyle(el).backgroundColor);
    return Boolean(c && c.a > 0.2);
  }

  // Locate primary top-level visual panels inside workspace root
  function discoverPanels(container) {
    const found = [];
    const queue = [container];
    while (queue.length > 0 && found.length < 12) {
      const cur = queue.shift();
      if (!isVisible(cur)) continue;
      const children = Array.from(cur.children).filter(isVisible);
      // Look for multi-column grid or card rows
      const visibleCols = children.filter((c) => {
        const r = c.getBoundingClientRect();
        return r.width >= 160 && r.height >= 80;
      });
      if (visibleCols.length >= 2 && cur.getBoundingClientRect().width >= 480) {
        for (const col of visibleCols) {
          // If column itself wraps a single visual card, unwrap one level for tighter bounds
          const innerVisible = Array.from(col.children).filter((ch) => isVisible(ch) && ch.getBoundingClientRect().height >= 60);
          if (innerVisible.length === 1 && !hasVisibleBorder(col) && !hasOpaqueCardBg(col)) {
            found.push(innerVisible[0]);
          } else {
            found.push(col);
          }
        }
        break;
      }
      for (const ch of children) {
        if (ch.getBoundingClientRect().height >= 80) queue.push(ch);
      }
    }
    if (found.length === 0) found.push(container);
    return found;
  }

  function getTextLeaves(panel) {
    const leaves = [];
    const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT, null);
    let node;
    const seen = new Set();
    while ((node = walker.nextNode())) {
      const text = (node.nodeValue || "").replace(/\s+/g, " ").trim();
      if (!text) continue;
      const el = node.parentElement;
      if (!el || seen.has(el) || !isVisible(el) || isIconElement(el)) continue;
      seen.add(el);
      const cs = window.getComputedStyle(el);
      const fontSize = Math.round(parseFloat(cs.fontSize || "14") * 2) / 2;
      const fontWeight = cs.fontWeight || "400";
      const textTransform = cs.textTransform || "none";
      const tag = el.tagName.toLowerCase();
      leaves.push({
        el,
        text: text.slice(0, 80),
        fullLength: text.length,
        fontSize,
        fontWeight,
        textTransform,
        tag,
        rect: el.getBoundingClientRect(),
      });
    }
    return leaves;
  }

  // Detect whether current screen is in checked/completed state
  const toolbarText = toolbar && isVisible(toolbar) ? toolbar.innerText || "" : "";
  const rootText = root.innerText || "";
  const hasVerdictBadge = /\b(ВЕРНО|НЕВЕРНО|ТРЕБУЕТСЯ РЕШЕНИЕ|CORRECT|INCORRECT)\b/i.test(toolbarText);
  const hasNextButton = Boolean(
    toolbar &&
      Array.from(toolbar.querySelectorAll("button, a")).find(
        (b) => isVisible(b) && /(Следующее|Завершить|Next|Finish)/i.test(b.textContent || "")
      )
  );
  const isCompletedOrChecked =
    hasVerdictBadge ||
    (/\b(Следующее|Next)\b/i.test(toolbarText) && hasNextButton) ||
    /(Ошибки найдены|Задание выполнено|Верно элементов|Ошибок найдено:\s*\d+\/\d+|Эталон)/i.test(rootText);
  metrics.completedState = isCompletedOrChecked;

  const isErrorVerdict = /\b(НЕВЕРНО|INCORRECT)\b/i.test(toolbarText);

  const panels = discoverPanels(root);

  // ── Sensor 1: Typographic Hierarchy Tiers ──
  panels.forEach((panel, pIdx) => {
    const leaves = getTextLeaves(panel);
    const distinctSizeMap = new Map();
    const distinctStyleMap = new Map();

    for (const leaf of leaves) {
      // Ignore single-digit counters / tiny numeric badges (e.g., "0", "1") if isolated inside small badge
      const isTinyNumericBadge = /^\d{1,2}$/.test(leaf.text) && leaf.rect.width <= 40 && leaf.rect.height <= 40;
      if (!isTinyNumericBadge) {
        if (!distinctSizeMap.has(leaf.fontSize)) {
          distinctSizeMap.set(leaf.fontSize, leaf.text);
        }
        const styleKey = `${leaf.fontSize}px/${leaf.fontWeight}/${leaf.textTransform}`;
        if (!distinctStyleMap.has(styleKey)) {
          distinctStyleMap.set(styleKey, leaf.text);
        }
      }
      if (leaf.fontSize < 11 && !isTinyNumericBadge && leaf.fullLength > 4) {
        findings.push({
          id: `sensor:tiny_text_p${pIdx}`,
          sensor: "typographic_tiers",
          severity: "Major",
          zone: `panel_${pIdx}`,
          message: `Text "${leaf.text}" is below 11px (${leaf.fontSize}px), hurting legibility.`,
        });
      }
    }

    const sizes = Array.from(distinctSizeMap.keys()).sort((a, b) => b - a);
    const styles = Array.from(distinctStyleMap.entries()).map(([k, sample]) => `${k} ("${sample}")`);
    metrics.panels.push({ panelIndex: pIdx, sizes, styleCount: distinctStyleMap.size });

    if (sizes.length > maxFontSizesPerPanel) {
      findings.push({
        id: `sensor:too_many_font_sizes_p${pIdx}`,
        sensor: "typographic_tiers",
        severity: "Major",
        zone: `panel_${pIdx}`,
        message: `Panel ${pIdx} uses ${sizes.length} distinct font sizes [${sizes.join(", ")}px] (limit ${maxFontSizesPerPanel}): ${styles.join("; ")}`,
      });
    } else if (distinctStyleMap.size >= 5) {
      findings.push({
        id: `sensor:too_many_text_styles_p${pIdx}`,
        sensor: "typographic_tiers",
        severity: "Major",
        zone: `panel_${pIdx}`,
        message: `Panel ${pIdx} mixes ${distinctStyleMap.size} distinct typographic styles: ${styles.join("; ")}`,
      });
    }

    // Check prose parity (working text vs reference text within same panel; ignore Tier 3 <=12px micro-hints)
    const proseLeaves = leaves.filter((l) => l.fullLength >= 25 && l.fontSize >= 13 && !/^h[1-6]$/.test(l.tag));
    const proseSizes = Array.from(new Set(proseLeaves.map((l) => l.fontSize)));
    if (proseSizes.length >= 2 && Math.max(...proseSizes) - Math.min(...proseSizes) >= 1.5) {
      findings.push({
        id: `sensor:inconsistent_prose_scale_p${pIdx}`,
        sensor: "typographic_tiers",
        severity: "Major",
        zone: `panel_${pIdx}`,
        message: `Prose blocks in panel ${pIdx} use conflicting font sizes (${proseSizes.join("px vs ")}px): "${proseLeaves[0].text}" vs "${proseLeaves[proseLeaves.length - 1].text}"`,
      });
    }

    // Check heading out-sizing main task body when there is a large body text
    const headings = leaves.filter((l) => /^h[1-3]$/.test(l.tag) && l.fontSize >= 18);
    if (headings.length > 0 && proseLeaves.length > 0) {
      const topHeading = headings[0];
      const mainProse = proseLeaves[0];
      if (topHeading.fontSize - mainProse.fontSize >= 1.5 && topHeading.fullLength <= 36) {
        findings.push({
          id: `sensor:heading_outweighs_task_body_p${pIdx}`,
          sensor: "typographic_tiers",
          severity: "Major",
          zone: `panel_${pIdx}`,
          message: `Generic section heading "${topHeading.text}" (${topHeading.fontSize}px) outweighs primary task prose "${mainProse.text}" (${mainProse.fontSize}px).`,
        });
      }
    }
  });

  // ── Sensor 2: Signal Redundancy & Duplicate UI Instructions ──
  const statusSignals = [];
  const tutorialPhrases = [];

  if (toolbar && isVisible(toolbar)) {
    const statusPill = toolbar.querySelector(".s1-status-pill, [data-status], [role='status']");
    if (statusPill && isVisible(statusPill)) {
      const txt = (statusPill.textContent || "").trim();
      if (/(НЕВЕРНО|ВЕРНО|ОШИБ|INCORRECT|CORRECT)/i.test(txt)) {
        statusSignals.push({ region: "toolbar", text: txt });
      }
    } else if (hasVerdictBadge) {
      const m = toolbarText.match(/\b(НЕВЕРНО|ВЕРНО|INCORRECT|CORRECT)\b/i);
      if (m) statusSignals.push({ region: "toolbar", text: m[1] });
    }
  }

  panels.forEach((panel, pIdx) => {
    const seenTextsInPanel = new Set();
    const candidates = Array.from(panel.querySelectorAll("div, p, span, h3, strong")).filter(
      (el) => isVisible(el) && !isIconElement(el) && el.children.length <= 3
    );
    for (const el of candidates) {
      // Skip individual clickable sentence words when counting status banners
      if (el.classList.contains("word-token") || el.hasAttribute("data-word-idx")) continue;
      const txt = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (!txt || txt.length > 180 || seenTextsInPanel.has(txt)) continue;
      // Only take tight leaf-ish blocks (avoid parent containers repeating child text)
      const parentEl = el.parentElement;
      if (parentEl && seenTextsInPanel.has((parentEl.textContent || "").replace(/\s+/g, " ").trim())) continue;

      if (/(лишн(их|ие)\s+слов|ошибк|неверн|отмечены лишние|false positive|extra word)/i.test(txt)) {
        // Avoid matching task prompt itself like "Отметьте ошибки в тексте" or "Поиск ошибки"
        if (!/^(Отметьте ошибки|Поиск|Выберите|Нажмите)/i.test(txt)) {
          seenTextsInPanel.add(txt);
          statusSignals.push({ region: `panel_${pIdx}`, text: txt });
        }
      }
      if (/(перетащ|клик(айте|ните)|нажмите на него|перетяг|drag|click on)/i.test(txt)) {
        seenTextsInPanel.add(txt);
        tutorialPhrases.push({ region: `panel_${pIdx}`, text: txt });
      }
    }
  });

  // Deduplicate overlapping substring captures from ancestor/descendant within same region
  const uniqueStatusSignals = statusSignals.filter(
    (item, idx, arr) =>
      !arr.some((other, oIdx) => oIdx !== idx && other.region === item.region && other.text.length < item.text.length && item.text.includes(other.text))
  );
  if (uniqueStatusSignals.length >= 4) {
    findings.push({
      id: "sensor:redundant_status_signals",
      sensor: "duplicate_signals",
      severity: "Major",
      zone: "workspace",
      message: `Verdict/error status is repeated ${uniqueStatusSignals.length} times across toolbar and panels: ${uniqueStatusSignals.map((s) => `[${s.region}] "${s.text}"`).join(" | ")}`,
    });
  }

  const distinctTutorialRegions = new Set(tutorialPhrases.map((t) => t.region));
  if (distinctTutorialRegions.size >= 2) {
    findings.push({
      id: "sensor:duplicate_ui_tutorial",
      sensor: "duplicate_signals",
      severity: "Major",
      zone: "workspace",
      message: `UI mechanics instructions appear in ${distinctTutorialRegions.size} separate panels: ${tutorialPhrases.map((t) => `[${t.region}] "${t.text}"`).join(" | ")}`,
    });
  }

  // ── Sensor 3: Prompt vs Tutorial Mixing & Dead Post-Action Surfaces ──
  const primaryPanel = panels[0];
  if (primaryPanel) {
    const promptCandidate =
      primaryPanel.querySelector('[data-sequenceui="task-prompt"], [data-task-prompt]')?.parentElement ||
      primaryPanel.querySelector(".seq-levels-header");
    if (promptCandidate && isVisible(promptCandidate)) {
      const fullPromptText = (promptCandidate.textContent || "").replace(/\s+/g, " ").trim();
      if (
        fullPromptText.length >= 90 &&
        /(перетаскиван|кликов|нажмите на него в слоте|перетащите обратно)/i.test(fullPromptText)
      ) {
        findings.push({
          id: "sensor:prompt_mixed_with_ui_tutorial",
          sensor: "prompt_tutorial_mixing",
          severity: "Major",
          zone: "primary_prompt",
          message: `Task prompt box mixes the learning task with UI drag-and-drop instructions ("${fullPromptText.slice(0, 120)}...").`,
        });
      }
    }
  }

  if (isCompletedOrChecked) {
    // Active-interaction tutorials are only dead after checking/completion
    for (const tp of tutorialPhrases) {
      if (/(подсказка:|кликайте на слова|перетащите элемент|click on)/i.test(tp.text)) {
        findings.push({
          id: `sensor:dead_post_action_tutorial_${tp.region}`,
          sensor: "dead_post_action_surface",
          severity: "Major",
          zone: tp.region,
          message: `Task is already checked/completed, but an active-interaction tutorial hint remains visible: "${tp.text}"`,
        });
        break;
      }
    }
  }

  // Right/auxiliary sidebar with 0 available items is dead area in BOTH pre-check and post-check states
  for (let pIdx = 1; pIdx < panels.length; pIdx++) {
    const side = panels[pIdx];
    const sr = side.getBoundingClientRect();
    const sideText = (side.textContent || "").replace(/\s+/g, " ").trim();
    if (
      sr.width >= 180 &&
      /(Нет доступных элементов|No available items)/i.test(sideText)
    ) {
      findings.push({
        id: `sensor:empty_auxiliary_panel_${pIdx}`,
        sensor: "dead_post_action_surface",
        severity: "Major",
        zone: `panel_${pIdx}`,
        message: `Auxiliary sidebar (${Math.round(sr.width)}px wide) has 0 available items ("${sideText.slice(0, 90)}").`,
      });
    }
  }

  // ── Layer 2: State & Modality Coherence Invariants ──
  const retryCueEl = document.getElementById("toolbar-retry-cue");
  const nextTaskBtnEl = document.getElementById("next-task-btn");
  if (
    retryCueEl &&
    isVisible(retryCueEl) &&
    (retryCueEl.textContent || "").trim().length > 0 &&
    nextTaskBtnEl &&
    isVisible(nextTaskBtnEl) &&
    /(К результатам|Завершить|Finish|Results)/i.test(nextTaskBtnEl.textContent || "")
  ) {
    findings.push({
      id: "sensor:footer_action_contradiction",
      sensor: "state_coherence",
      severity: "Blocker",
      zone: "toolbar",
      message: `Footer promises a later retry ("${(retryCueEl.textContent || "").trim()}") while the primary CTA finishes to results ("${(nextTaskBtnEl.textContent || "").trim()}").`,
    });
  }

  if (options.inputModality === "free_text" && isCompletedOrChecked) {
    const choiceLeaves = getTextLeaves(root).filter((l) => /(Ваш выбор|Your choice|Ваш вибір)/i.test(l.text));
    if (choiceLeaves.length > 0) {
      findings.push({
        id: "sensor:modality_terminology_mismatch",
        sensor: "state_coherence",
        severity: "Major",
        zone: "workspace",
        message: `Free-text input review uses selection terminology ("${choiceLeaves[0].text}").`,
      });
    }
  }

  // ── Sensor 4: Gestalt Proximity Chasm Between Prompt Card & Slots/Body ──
  if (primaryPanel) {
    const childCards = Array.from(primaryPanel.children).filter(
      (el) => isVisible(el) && el.getBoundingClientRect().height >= 36 && (hasVisibleBorder(el) || hasOpaqueCardBg(el))
    );
    if (childCards.length >= 2) {
      const promptBox = childCards[0];
      const workBox = childCards[1];
      const gap = Math.round(workBox.getBoundingClientRect().top - promptBox.getBoundingClientRect().bottom);
      if (gap >= 14) {
        findings.push({
          id: "sensor:proximity_split_card_chasm",
          sensor: "proximity_chasm",
          severity: "Major",
          zone: "primary_panel",
          message: `Prompt card and answer/slot card are split by a ${gap}px background gap across separate bordered containers.`,
        });
      }
    } else if (primaryPanel) {
      // Also catch case where prompt box is bordered, comparison toolbar floats borderless, and levels container sits below
      const promptHeader = primaryPanel.querySelector(".seq-levels-header");
      const levelsWrap = primaryPanel.querySelector(".seq-levels-container");
      if (promptHeader && levelsWrap && isVisible(promptHeader) && isVisible(levelsWrap)) {
        const gap = Math.round(levelsWrap.getBoundingClientRect().top - promptHeader.getBoundingClientRect().bottom);
        if (gap >= 24 && hasVisibleBorder(promptHeader)) {
          findings.push({
            id: "sensor:proximity_split_card_chasm",
            sensor: "proximity_chasm",
            severity: "Major",
            zone: "primary_panel",
            message: `Prompt header and sequence level container are separated by a ${gap}px gap with floating controls on the page background.`,
          });
        }
      }
    }
  }

  // ── Sensor 5: Semantic Accent Color Clash on Neutral Badges & Verdict Bars ──
  const neutralIndexBadges = Array.from(root.querySelectorAll('[data-sequenceui="level-index-badge"], .seq-level-index')).filter(isVisible);
  for (const badge of neutralIndexBadges) {
    const parentLevel = badge.closest(".seq-level-panel");
    const levelHasError =
      parentLevel &&
      (/(bg-error|border-error)/i.test(parentLevel.className || "") ||
        Boolean(parentLevel.querySelector('[data-sequenceui="level-error-badge"]')));
    if (levelHasError) continue;

    const cs = window.getComputedStyle(badge);
    const textRgb = parseRgb(cs.color);
    const borderRgb = parseRgb(cs.borderTopColor);
    if (isErrorSpectrumRgb(textRgb) || isErrorSpectrumRgb(borderRgb)) {
      findings.push({
        id: "sensor:neutral_badge_error_hue_clash",
        sensor: "semantic_color_clash",
        severity: "Major",
        zone: "level_index_badge",
        message: `Neutral level index badge "${(badge.textContent || "").trim()}" is rendered in an error/rust hue (${cs.color}) despite having no level error state.`,
      });
    }
  }

  if (isErrorVerdict) {
    const progressBars = Array.from(root.querySelectorAll("div")).filter((el) => {
      if (!isVisible(el)) return false;
      const r = el.getBoundingClientRect();
      if (r.height < 3 || r.height > 12 || r.width < 40) return false;
      const cs = window.getComputedStyle(el);
      return parseFloat(cs.borderRadius || "0") >= 2 && hasOpaqueCardBg(el);
    });
    for (const bar of progressBars) {
      const bgRgb = parseRgb(window.getComputedStyle(bar).backgroundColor);
      if (isPrimaryBlueIndigoRgb(bgRgb)) {
        findings.push({
          id: "sensor:progress_bar_verdict_mismatch",
          sensor: "semantic_color_clash",
          severity: "Major",
          zone: "status_progress_bar",
          message: `Progress bar fill stays primary blue/indigo (${window.getComputedStyle(bar).backgroundColor}) despite an overall error verdict.`,
        });
        break;
      }
    }
  }

  // ── Sensor 6: Geometry Truncation, Viewport Overflow & Anti-Matryoshka Depth ──
  const overflowX = document.documentElement.scrollWidth > window.innerWidth + 2;
  const overflowY = !allowVerticalScroll && document.documentElement.scrollHeight > window.innerHeight + 2;
  if (overflowX || overflowY) {
    findings.push({
      id: "sensor:viewport_overflow",
      sensor: "geometry",
      severity: "Blocker",
      zone: "viewport",
      message: `Viewport overflow at ${window.innerWidth}x${window.innerHeight}: scroll=${document.documentElement.scrollWidth}x${document.documentElement.scrollHeight}.`,
    });
  }

  // ── Layer 1 Micro-Geometry: Input Clipping, Border Collision & Squeezed Flex Columns ──
  const textInputs = Array.from(root.querySelectorAll("input, textarea")).filter((el) => {
    if (!isVisible(el)) return false;
    if (el.tagName === "INPUT") {
      const t = (el.getAttribute("type") || "text").toLowerCase();
      if (/^(checkbox|radio|range|hidden|file|color)$/.test(t)) return false;
    }
    return true;
  });
  for (const el of textInputs) {
    const val = (el.value || "").trim();
    if (!val) continue;
    if (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2) {
      findings.push({
        id: "sensor:input_value_clipped",
        sensor: "micro_geometry",
        severity: "Major",
        zone: el.id || el.className?.split(" ")[0] || el.tagName.toLowerCase(),
        message: `Input/textarea value "${val.slice(0, 40)}" is clipped (${el.scrollWidth}x${el.scrollHeight} > ${el.clientWidth}x${el.clientHeight}).`,
      });
      break;
    }
  }

  const interactiveAndHeadings = Array.from(root.querySelectorAll("h1, h2, h3, button, [role='tab']")).filter(
    (el) => isVisible(el) && !isIconElement(el)
  );
  if (toolbar) {
    toolbar.querySelectorAll("h1, h2, h3").forEach((el) => {
      if (isVisible(el) && !isIconElement(el)) interactiveAndHeadings.push(el);
    });
  }
  for (const el of interactiveAndHeadings) {
    const cs = window.getComputedStyle(el);
    const clipsHorizontally = cs.overflowX === "hidden" || cs.textOverflow === "ellipsis";
    if (clipsHorizontally && el.scrollWidth > el.clientWidth + 2 && !/line-clamp/.test(el.className || "")) {
      findings.push({
        id: "sensor:text_truncation",
        sensor: "geometry",
        severity: "Major",
        zone: el.id || el.tagName.toLowerCase(),
        message: `Element "${(el.textContent || el.value || "").trim().slice(0, 40)}" is horizontally truncated (${el.scrollWidth}px > ${el.clientWidth}px).`,
      });
      break;
    }
  }

  // Detect children colliding with or overflowing tight bordered parent boxes (even when overflow: visible)
  const tightBorderedBoxes = Array.from(root.querySelectorAll(".player-zone-overlay, .seqh-tier, .seqh-slot")).filter((el) => {
    if (!isVisible(el) || !hasVisibleBorder(el)) return false;
    const cs = window.getComputedStyle(el);
    if (cs.overflowY === "auto" || cs.overflowY === "scroll") return false;
    const r = el.getBoundingClientRect();
    return r.height >= 16 && r.height <= 180;
  });
  for (const box of tightBorderedBoxes) {
    const br = box.getBoundingClientRect();
    const bcs = window.getComputedStyle(box);
    const bTop = parseFloat(bcs.borderTopWidth || "0");
    const bBottom = parseFloat(bcs.borderBottomWidth || "0");
    const children = Array.from(box.querySelectorAll("*")).filter((ch) => {
      if (!isVisible(ch) || isIconElement(ch)) return false;
      const ccs = window.getComputedStyle(ch);
      if (ccs.position === "absolute" || ccs.position === "fixed") return false;
      if (ch.closest && ch.closest(".lvl1-zone-index, .lvl2-zone-index, .status-check-badge, .hint-q-badge")) return false;
      const hasDirectText = Array.from(ch.childNodes).some((n) => n.nodeType === 3 && (n.nodeValue || "").trim().length > 0);
      return hasDirectText || ch.tagName === "INPUT" || ch.tagName === "TEXTAREA";
    });
    for (const ch of children) {
      const cr = ch.getBoundingClientRect();
      const isField = ch.tagName === "INPUT" || ch.tagName === "TEXTAREA";
      if (isField && !(ch.value || "").trim()) continue;
      const margin = isField ? -0.5 : 1.5;
      if (cr.bottom > br.bottom - bBottom - margin || cr.top < br.top + bTop + margin) {
        findings.push({
          id: "sensor:child_border_collision",
          sensor: "micro_geometry",
          severity: "Blocker",
          zone: box.getAttribute("data-zone-id") || box.className.split(" ")[0],
          message: `Child "${(ch.textContent || ch.value || "").trim().slice(0, 35)}" collides with parent border (child=[${Math.round(cr.top)}..${Math.round(cr.bottom)}], innerParent=[${Math.round(br.top + bTop)}..${Math.round(br.bottom - bBottom)}]).`,
        });
        break;
      }
    }
    if (findings.some((f) => f.id === "sensor:child_border_collision")) break;
  }

  // Detect multiline value squeezed beside a fixed prefix column inside a narrow flex row
  const flexRows = Array.from(root.querySelectorAll("div")).filter((el) => {
    if (!isVisible(el)) return false;
    if (el.getAttribute("role") === "tablist" || el.classList.contains("seqh-tabs")) return false;
    const cs = window.getComputedStyle(el);
    return cs.display === "flex" && cs.flexDirection === "row";
  });
  for (const row of flexRows) {
    const rr = row.getBoundingClientRect();
    if (rr.width < 120 || rr.width > 520) continue;
    const visChildren = Array.from(row.children).filter(isVisible);
    if (visChildren.length < 3) continue;
    const prevChild = visChildren[visChildren.length - 2];
    const lastChild = visChildren[visChildren.length - 1];
    if (prevChild.tagName === "BUTTON" || lastChild.tagName === "BUTTON") continue;
    const prevTxt = (prevChild.textContent || "").trim();
    const lastTxt = (lastChild.textContent || "").trim();
    if (!prevTxt || lastTxt.length < 10) continue;
    const lr = lastChild.getBoundingClientRect();
    const lcs = window.getComputedStyle(lastChild);
    const fs = parseFloat(lcs.fontSize || "12");
    const lh = parseFloat(lcs.lineHeight || String(fs * 1.35)) || fs * 1.35;
    const leftOffset = lr.left - rr.left;
    if (lr.height >= lh * 1.65 && leftOffset >= 44 && lr.width < rr.width * 0.62) {
      findings.push({
        id: "sensor:squeezed_multiline_column",
        sensor: "micro_geometry",
        severity: "Major",
        zone: row.className?.split(" ")[0] || "flex_row",
        message: `Multiline text "${lastTxt.slice(0, 35)}" is squeezed to ${Math.round(lr.width)}px (${Math.round(leftOffset)}px right of row start) beside prefix "${prevTxt.slice(0, 20)}".`,
      });
      break;
    }
  }

  // Universal UI Physics 1: Sticky/fixed floating chrome bars must be opaque (alpha >= 0.85)
  function parseCssAlpha(bgStr) {
    if (!bgStr || bgStr === "transparent") return 0;
    const rgba = bgStr.match(/^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)$/i);
    if (rgba) return parseFloat(rgba[1]);
    if (/^rgb\(/i.test(bgStr)) return 1;
    const slash = bgStr.match(/\/\s*([\d.]+)(%?)\s*\)$/);
    if (slash) {
      const v = parseFloat(slash[1]);
      return slash[2] === "%" ? v / 100 : v;
    }
    return 1;
  }
  const physicsScope = document.getElementById("s1-task-stage") || root || document.body;
  const stickyCandidates = Array.from(physicsScope.querySelectorAll("*")).filter((el) => {
    if (!isVisible(el)) return false;
    const cs = window.getComputedStyle(el);
    if (cs.position !== "sticky" && cs.position !== "fixed") return false;
    const r = el.getBoundingClientRect();
    if (r.width < 240 || r.height < 34 || r.height > 150) return false;
    return hasVisibleBorder(el) || (cs.boxShadow && cs.boxShadow !== "none");
  });
  for (const bar of stickyCandidates) {
    const ownAlpha = parseCssAlpha(window.getComputedStyle(bar).backgroundColor);
    if (ownAlpha < 0.85) {
      findings.push({
        id: "sensor:transparent_sticky_overlay",
        sensor: "ui_physics",
        severity: "Blocker",
        zone: bar.id || bar.className?.split(" ")[0] || "sticky_bar",
        message: `Sticky/fixed bar has translucent/transparent background (${window.getComputedStyle(bar).backgroundColor}, alpha=${ownAlpha.toFixed(2)}), allowing underlying content to bleed through.`,
      });
      break;
    }
  }

  // Universal UI Physics 2: Selectable answer choices must never truncate text behind line-clamp/ellipsis
  const optionCards = Array.from(
    physicsScope.querySelectorAll('[data-sequenceui="available-item"], .choice-card')
  ).filter(isVisible);
  for (const card of optionCards) {
    const textEls = [card, ...Array.from(card.querySelectorAll("div, span, p"))].filter(isVisible);
    let clampedSample = null;
    for (const te of textEls) {
      const cs = window.getComputedStyle(te);
      const isClamped =
        (cs.webkitLineClamp && cs.webkitLineClamp !== "none") ||
        cs.textOverflow === "ellipsis" ||
        cs.overflowY === "hidden";
      if (isClamped && te.scrollHeight > te.clientHeight + 3) {
        clampedSample = (te.textContent || "").trim().slice(0, 45);
        break;
      }
    }
    if (clampedSample) {
      findings.push({
        id: "sensor:option_text_clamped",
        sensor: "ui_physics",
        severity: "Major",
        zone: card.getAttribute("data-sequenceui") || card.className?.split(" ")[0] || "option_card",
        message: `Selectable option truncates visible text ("${clampedSample}..."), preventing visual comparison without hover tooltips.`,
      });
      break;
    }
  }

  // Count nested bordered containers inside primary workspace panels
  panels.forEach((panel, pIdx) => {
    function walkBorders(node, depth) {
      if (!isVisible(node)) return;
      const isControl = /^(button|input|select|textarea)$/i.test(node.tagName);
      const isBorderedBox = !isControl && hasVisibleBorder(node) && node.getBoundingClientRect().height >= 34;
      const nextDepth = isBorderedBox ? depth + 1 : depth;
      if (nextDepth >= 3) {
        findings.push({
          id: `sensor:matryoshka_nesting_p${pIdx}`,
          sensor: "matryoshka_nesting",
          severity: "Major",
          zone: `panel_${pIdx}`,
          message: `Detected nested bordered containers at depth ${nextDepth} inside panel ${pIdx} (tag=${node.tagName.toLowerCase()}, class="${String(node.className || "").slice(0, 60)}").`,
        });
        return;
      }
      for (const ch of node.children) walkBorders(ch, nextDepth);
    }
    walkBorders(panel, 0);
  });

  const hasFailure = findings.some((f) => f.severity === "Blocker" || f.severity === "Major");
  return {
    passed: !hasFailure,
    findings,
    metrics,
  };
}

export async function runWholeRootSensors(page, options = {}) {
  return page.evaluate(collectWholeRootFindingsInBrowser, options);
}
