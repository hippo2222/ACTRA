(function (root) {
  "use strict";

  function wt(key, fallback) {
    if (!window.i18n || typeof window.i18n.t !== 'function') return fallback;
    var v = window.i18n.t(key);
    return v !== key ? v : fallback;
  }

  const state = {
    initialized: false,
    sessionId: null,
    iteration: null,
    hasNextIteration: false,
    latestSummary: null,
    currentUserId: null,
    currentUserPromise: null,
    menuOpen: false,
    detailsOpen: false,
    reviewOpen: false,
    reviewExpanded: false,
    imagePreviewOpen: false,
    toggledProblems: {},
    failedCount: 0,
    problemOpen: false,
  };

  function isObject(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }

  function getById(id) {
    return document.getElementById(id);
  }

  function setText(id, value) {
    const el = typeof id === "string" ? getById(id) : id;
    if (!el) return;
    el.textContent = value == null || value === "" ? "—" : String(value);
  }

  function setHidden(id, hidden) {
    const el = typeof id === "string" ? getById(id) : id;
    if (!el) return;
    el.classList.toggle("hidden", !!hidden);
    el.setAttribute("aria-hidden", hidden ? "true" : "false");
  }

  function toNumberOrNull(value) {
    if (value == null || value === "") return null;
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : null;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function safeDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
  }

  function computeDurationSecondsFromTimestamps(startTime, endTime) {
    const start = safeDate(startTime);
    const end = safeDate(endTime);
    if (!start || !end) return null;
    const diffMs = end.getTime() - start.getTime();
    if (!Number.isFinite(diffMs) || diffMs < 0) return null;
    return Math.round(diffMs / 1000);
  }

  function formatDuration(seconds) {
    const totalSeconds = toNumberOrNull(seconds);
    if (totalSeconds == null || totalSeconds < 0) return "—";

    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const remainderSeconds = Math.floor(totalSeconds % 60);
    const pad = (value) => String(value).padStart(2, "0");

    if (hours > 0) {
      return `${hours}:${pad(minutes)}:${pad(remainderSeconds)}`;
    }
    return `${minutes}:${pad(remainderSeconds)}`;
  }

  function formatPlural(count, one, few, many) {
    const value = Math.abs(Number(count) || 0) % 100;
    const last = value % 10;

    if (value > 10 && value < 20) return many;
    if (last > 1 && last < 5) return few;
    if (last === 1) return one;
    return many;
  }

  function formatErrorCount(count) {
    const value = Math.max(0, Number(count) || 0);
    return `${value} ${formatPlural(value, wt('s2.error_one', 'ошибка'), wt('s2.error_few', 'ошибки'), wt('s2.error_many', 'ошибок'))}`;
  }

  function compactText(value, maxLength) {
    const text = String(value == null ? "" : value).replace(/\s+/g, " ").trim();
    const limit = Math.max(12, Number(maxLength) || 80);
    if (!text) return "";
    if (text.length <= limit) return text;
    return `${text.slice(0, limit - 1).trim()}…`;
  }

  function looksTechnical(value) {
    const text = String(value == null ? "" : value).trim();
    if (!text) return true;
    return (
      /(^|[\s/_-])(task|complex|module|topic|session|iteration|level|l[1-9])([\s/_-]|$)/i.test(text) ||
      /[a-f0-9]{8,}/i.test(text) ||
      text.split(/[/_-]/).length >= 4
    );
  }

  function humanLabel(value, fallback, maxLength) {
    const text = compactText(value, maxLength || 72);
    if (!text) return fallback;
    return looksTechnical(text) ? fallback : text;
  }

  function normalizeAnswer(value) {
    if (value == null) return "";
    if (typeof value === "string") return value.trim();
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    if (Array.isArray(value)) {
      return value.map(normalizeAnswer).filter(Boolean).join(", ");
    }
    if (isObject(value)) {
      const candidate = [
        value.text,
        value.label,
        value.value,
        value.answer,
        value.correct_answer,
        value.user_answer,
      ].find(function (item) {
        return String(item || "").trim();
      });
      return candidate ? String(candidate).trim() : "";
    }
    return "";
  }

  function normalizeReviewLines(value) {
    if (value == null) return [];
    if (Array.isArray(value)) {
      return value
        .map(function (item) {
          return normalizeAnswer(item);
        })
        .map(function (item) {
          return item.replace(/\s+/g, " ").trim();
        })
        .filter(Boolean);
    }

    const text = normalizeAnswer(value);
    if (!text) return [];
    return text
      .split(/\r?\n/)
      .map(function (line) {
        return line.replace(/\s+/g, " ").trim();
      })
      .filter(Boolean);
  }

  function resolveReviewImageUrl(value) {
    if (!value && value !== 0) return "";

    if (isObject(value)) {
      const nested = isObject(value.image) ? value.image : null;
      const directUrl =
        value.asset_url ||
        value.image_asset_url ||
        value.image_url ||
        value.imageUrl ||
        value.url ||
        value.image_path ||
        value.imagePath ||
        value.path ||
        value.src ||
        (nested &&
          (nested.asset_url ||
            nested.image_asset_url ||
            nested.image_url ||
            nested.url ||
            nested.image_path ||
            nested.path ||
            nested.src)) ||
        "";
      if (directUrl) return resolveReviewImageUrl(directUrl);

      const assetId =
        value.asset_id ||
        value.image_asset_id ||
        (nested && (nested.asset_id || nested.image_asset_id)) ||
        "";
      if (assetId) {
        return `/api/assets/${encodeURIComponent(String(assetId))}/content`;
      }
      return "";
    }

    const raw = String(value == null ? "" : value).trim();
    if (!raw) return "";
    if (/^https?:\/\//i.test(raw) || raw.startsWith("/")) return raw;
    return `/api/local-image?path=${encodeURIComponent(raw)}`;
  }

  function isGenericOptionLabel(value) {
    return /^(вариант|варіант|option)\s+\d+$/i.test(String(value == null ? "" : value).trim());
  }

  function normalizeReviewItems(value) {
    if (!Array.isArray(value)) return [];
    return value
      .map(function (item) {
        if (!isObject(item)) {
          const textValue = normalizeAnswer(item);
          return textValue ? { type: "text", text: textValue, imageUrl: "", fallbackLabel: "" } : null;
        }

        const textValue = normalizeAnswer(
          item.text ||
            item.label ||
            item.value ||
            item.title
        );
        const hasHostedAssetRef =
          item.image_asset_url != null ||
          item.image_asset_id != null ||
          item.asset_url != null ||
          item.asset_id != null;
        const imageRaw = hasHostedAssetRef
          ? item
          : (
            item.image_url ||
            item.imageUrl ||
            item.image_path ||
            item.imagePath ||
            item.image ||
            item.src ||
            ""
          );
        const optionIndex = toNumberOrNull(item.option_index ?? item.optionIndex);
        const fallbackLabel = normalizeAnswer(item.fallback_label || item.fallbackLabel);
        const imageUrl = imageRaw ? resolveReviewImageUrl(imageRaw) : "";
        if (!textValue && !imageUrl) return null;
        return {
          ...item,
          type: item.type || item.kind || (imageUrl ? "choice_option" : "text"),
          text: textValue,
          imageUrl,
          imagePath: imageRaw,
          optionIndex,
          fallbackLabel,
          zones: Array.isArray(item.zones) ? item.zones : [],
          zone_results: isObject(item.zone_results) ? item.zone_results : item.zoneResults || {},
          user_answers: isObject(item.user_answers) ? item.user_answers : item.userAnswers || {},
          is_user: Boolean(item.is_user || item.isUser)
        };
      })
      .filter(Boolean);
  }

  function normalizeReviewEntry(value, taskName, prompt, fallbackUserAnswer, fallbackCorrectAnswer, explanation) {
    const source = isObject(value) ? value : {};
    const reviewPrompt = compactText(
      source.prompt ||
        source.question ||
        prompt,
      320
    );
    const userLines = normalizeReviewLines(
      source.user_lines ||
        source.userLines ||
        source.user_answer ||
        source.userAnswer ||
        fallbackUserAnswer
    );
    const referenceLines = normalizeReviewLines(
      source.reference_lines ||
        source.referenceLines ||
        source.correct_answer ||
        source.correctAnswer ||
        fallbackCorrectAnswer
    );
    const userItems = normalizeReviewItems(
      source.user_items ||
        source.userItems
    );
    const referenceItems = normalizeReviewItems(
      source.reference_items ||
        source.referenceItems
    );
    const note = compactText(source.note || source.explanation || explanation, 220);

    return {
      title: humanLabel(source.title || taskName, taskName || wt('s2.task_fallback_label', 'Задание'), 96),
      prompt: reviewPrompt,
      userLabel: compactText(source.user_label || source.userLabel, 48) || wt('s2.user_label', 'Твоё решение'),
      referenceLabel: compactText(source.reference_label || source.referenceLabel, 48) || wt('s2.reference_label', 'Эталон'),
      userLines,
      referenceLines,
      userItems,
      referenceItems,
      note,
      kind: compactText(source.kind || source.type, 48),
      status: compactText(source.status, 32),
    };
  }

  function hasNormalizedReviewContent(review) {
    if (!review || typeof review !== "object") return false;
    return Boolean(
      String(review.prompt || "").trim() ||
      (Array.isArray(review.userLines) && review.userLines.length) ||
      (Array.isArray(review.referenceLines) && review.referenceLines.length) ||
      (Array.isArray(review.userItems) && review.userItems.length) ||
      (Array.isArray(review.referenceItems) && review.referenceItems.length)
    );
  }

  function normalizeReview(value, taskName, prompt, fallbackUserAnswer, fallbackCorrectAnswer, explanation) {
    const source = isObject(value) ? value : {};
    const review = normalizeReviewEntry(
      source,
      taskName,
      prompt,
      fallbackUserAnswer,
      fallbackCorrectAnswer,
      explanation
    );

    review.entries = Array.isArray(source.entries)
      ? source.entries
          .map(function (entry) {
            return normalizeReviewEntry(
              entry,
              review.title || taskName,
              review.prompt || prompt,
              "",
              "",
              explanation
            );
          })
          .filter(hasNormalizedReviewContent)
      : [];

    return review;
  }

  function mergeZoneGeometry(zones, source, details, taskData, content) {
    if (!Array.isArray(zones) || zones.length === 0) return zones || [];

    const geometrySources = [
      content && content.zones,
      taskData && taskData.content && taskData.content.zones,
      taskData && taskData.zones,
      source && source.content && source.content.zones,
      source && source.zones,
      source && source.task && source.task.zones,
      source && source.task && source.task.content && source.task.content.zones,
      details && details.content && details.content.zones,
      details && details.zones,
    ].filter(function (arr) { return Array.isArray(arr) && arr.length > 0; });

    const geoMap = new Map();
    geometrySources.forEach(function (arr) {
      arr.forEach(function (def) {
        if (!def || typeof def !== "object") return;
        const zid = String(def.id || def.zone_id || "");
        if (zid && !geoMap.has(zid)) {
          geoMap.set(zid, def);
        }
      });
    });

    return zones.map(function (z) {
      if (!z || typeof z !== "object") return z;
      const zid = String(z.id || z.zone_id || "");
      const def = geoMap.get(zid);
      let rect = z.rect || (def ? def.rect : null);
      if (!rect || typeof rect !== "object") {
        const x = z.x ?? z.rect_x ?? (def ? (def.x ?? def.rect_x ?? (def.rect ? def.rect.x : null)) : null);
        const y = z.y ?? z.rect_y ?? (def ? (def.y ?? def.rect_y ?? (def.rect ? def.rect.y : null)) : null);
        const width = z.width ?? z.w ?? z.rect_width ?? (def ? (def.width ?? def.w ?? def.rect_width ?? (def.rect ? def.rect.width : null)) : null);
        const height = z.height ?? z.h ?? z.rect_height ?? (def ? (def.height ?? def.h ?? def.rect_height ?? (def.rect ? def.rect.height : null)) : null);
        if (x != null && y != null) {
          rect = { x: Number(x), y: Number(y), width: Number(width ?? 16), height: Number(height ?? 8) };
        }
      }
      return {
        ...z,
        rect: rect
      };
    });
  }

  function findTaskZones(source, details, taskData, content, review) {
    let result = [];
    const candidates = [
      source && source.zones,
      source && source.content && source.content.zones,
      source && source.task_data && source.task_data.zones,
      source && source.task_data && source.task_data.content && source.task_data.content.zones,
      source && source.task && source.task.zones,
      source && source.task && source.task.content && source.task.content.zones,
      source && source.task && source.task.task_data && source.task.task_data.content && source.task.task_data.content.zones,
      details && details.zones,
      details && details.content && details.content.zones,
      taskData && taskData.zones,
      taskData && taskData.content && taskData.content.zones,
      content && content.zones,
      review && review.userItems && review.userItems[0] && review.userItems[0].zones,
      review && review.referenceItems && review.referenceItems[0] && review.referenceItems[0].zones,
    ];
    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      if (Array.isArray(cand) && cand.length > 0) {
        result = cand;
        break;
      }
    }

    if (result.length === 0) {
      const zRes = (details && isObject(details.zone_results))
        ? details.zone_results
        : (source && isObject(source.zone_results))
          ? source.zone_results
          : (review && isObject(review.zone_results))
            ? review.zone_results
            : null;

      if (zRes) {
        const keys = Object.keys(zRes);
        if (keys.length > 0) {
          result = keys.map(function (zid) {
            const itemVal = zRes[zid];
            const isDict = isObject(itemVal);
            return {
              id: zid,
              label: isDict ? (itemVal.expected || itemVal.label || zid) : zid,
              rect: isDict && itemVal.rect ? itemVal.rect : null
            };
          });
        }
      }
    }

    return mergeZoneGeometry(result, source, details, taskData, content);
  }

  function normalizeTask(task, index) {
    const source = isObject(task) ? task : {};
    const details = isObject(source.details) ? source.details : {};
    const meta = isObject(source.meta) ? source.meta : {};
    const nestedTask = isObject(source.task) ? source.task : {};
    const taskData = isObject(source.task_data)
      ? source.task_data
      : isObject(nestedTask.task_data)
        ? nestedTask.task_data
        : isObject(source.task)
          ? source.task
          : {};
    const content = isObject(taskData.content) ? taskData.content : isObject(source.content) ? source.content : {};
    const name = humanLabel(
      source.task_name ||
        source.taskName ||
        meta.name ||
        meta.title ||
        source.name ||
        source.title ||
        details.name ||
        details.title ||
        taskData.name ||
        taskData.title,
      wt('s2.task_number', 'Задание {n}').replace('{n}', Number(index) + 1),
      84
    );
    const prompt = compactText(
      source.question ||
        source.prompt ||
        source.task_text ||
        source.text ||
        details.question ||
        details.prompt ||
        details.task_text ||
        taskData.question ||
        taskData.prompt ||
        content.question ||
        content.prompt ||
        content.text ||
        content.task_text,
      260
    );
    const difficulty = clamp(
      toNumberOrNull(
        source.difficulty ||
        details.difficulty ||
        taskData.difficulty ||
        taskData._difficulty_level ||
        source.difficulty_level
      ) || 2,
      1,
      3
    );
    const explicitSuccess =
      source.success === true || details.success === true
        ? true
        : source.success === false || details.success === false
          ? false
          : false;
    const errors = Math.max(
      explicitSuccess ? 0 : 1,
      toNumberOrNull(source.errors) || toNumberOrNull(details.errors) || 0
    );
    const userAnswer = normalizeAnswer(
      source.user_answer ||
        source.userAnswer ||
        details.user_answer ||
        details.userAnswer ||
        details.answer
    );
    const correctAnswer = normalizeAnswer(
      source.correct_answer ||
        source.correctAnswer ||
        details.correct_answer ||
        details.correctAnswer
    );
    const explanation = normalizeAnswer(
      source.feedback ||
        source.message ||
        source.result_note ||
        details.feedback ||
        details.message ||
        details.explanation ||
        details.result_note
    );
    const review = normalizeReview(
      source.review || details.review,
      name,
      prompt,
      userAnswer,
      correctAnswer,
      explanation
    );

    const taskType = source.task_type || source.type || details.task_type || details.type || taskData.type || "";
    const zonesFromItems = (review && Array.isArray(review.userItems) && review.userItems[0] && Array.isArray(review.userItems[0].zones)) ? review.userItems[0].zones : [];
    const isImageLabeling = taskType === "image_labeling" || Boolean(details.zone_results) || Boolean(source.zone_results) || zonesFromItems.length > 0 || (Array.isArray(taskData.zones) && taskData.zones.length > 0) || (content && Array.isArray(content.zones) && content.zones.length > 0);

    if (isImageLabeling) {
      const itemImgUrl = (review && Array.isArray(review.userItems) && review.userItems[0] && review.userItems[0].imageUrl) ? review.userItems[0].imageUrl : "";
      const imageUrlRaw = source.image_url || source.imageUrl || source.image_path || details.image_url || details.imageUrl || details.image_path || taskData.image_url || taskData.imageUrl || taskData.image_path || content.image_url || content.imageUrl || itemImgUrl || "";
      const imageUrl = imageUrlRaw ? resolveReviewImageUrl(imageUrlRaw) : "";
      const zones = findTaskZones(source, details, taskData, content, review);

      const zoneResults = isObject(details.zone_results) ? details.zone_results : isObject(source.zone_results) ? source.zone_results : (review && isObject(review.zone_results)) ? review.zone_results : {};
      const userAnswers = isObject(details.user_answers) ? details.user_answers : isObject(details.answers) ? details.answers : isObject(source.answers) ? source.answers : (review && isObject(review.user_answers)) ? review.user_answers : {};

      if (imageUrl) {
        review.userItems = [
          {
            type: "image_labeling_comparison",
            imageUrl: imageUrl,
            zones: zones,
            zone_results: zoneResults,
            user_answers: userAnswers,
            is_user: true
          }
        ];
        review.referenceItems = [
          {
            type: "image_labeling_comparison",
            imageUrl: imageUrl,
            zones: zones,
            zone_results: zoneResults,
            is_user: false
          }
        ];
        review.userLines = [];
        review.referenceLines = [];
      }
    }

    const existingClickItem = (review && Array.isArray(review.userItems) && review.userItems.find(function (it) { return it && it.type === "click_comparison"; })) || null;
    const existingClickRefItem = (review && Array.isArray(review.referenceItems) && review.referenceItems.find(function (it) { return it && it.type === "click_comparison"; })) || null;

    const rawTargets =
      (existingClickItem && Array.isArray(existingClickItem.targets) && existingClickItem.targets) ||
      (existingClickRefItem && Array.isArray(existingClickRefItem.targets) && existingClickRefItem.targets) ||
      (taskData.answer_key && Array.isArray(taskData.answer_key.targets) && taskData.answer_key.targets) ||
      (Array.isArray(taskData.targets) && taskData.targets) ||
      (content && Array.isArray(content.targets) && content.targets) ||
      (details && Array.isArray(details.targets) && details.targets) ||
      (source && Array.isArray(source.targets) && source.targets) ||
      [];

    const isClickTask = !isImageLabeling && (
      taskType === "click" ||
      Boolean(existingClickItem) ||
      (rawTargets.length > 0 && (Boolean(details.clicks) || Boolean(source.clicks) || Boolean(taskData.image_url) || Boolean(content.image_url)))
    );

    if (isClickTask) {
      const itemImgUrl = (existingClickItem && (existingClickItem.imageUrl || existingClickItem.image_url)) || (existingClickRefItem && (existingClickRefItem.imageUrl || existingClickRefItem.image_url)) || "";
      const imageUrlRaw =
        itemImgUrl ||
        (content && (content.image_asset_url || content.asset_url || content.image_asset_id || content.asset_id)) ||
        (taskData && (taskData.image_asset_url || taskData.asset_url || taskData.image_asset_id || taskData.asset_id)) ||
        source.image_url || source.imageUrl || source.image_path ||
        details.image_url || details.imageUrl || details.image_path ||
        taskData.image_url || taskData.imageUrl || taskData.image_path ||
        (content && (content.image_url || content.imageUrl || content.image_path)) ||
        "";
      const imageUrl = imageUrlRaw ? resolveReviewImageUrl(imageUrlRaw) : "";

      const userInput = (details && isObject(details.user_input)) ? details.user_input : (source && isObject(source.user_input)) ? source.user_input : {};
      const clicks =
        (existingClickItem && Array.isArray(existingClickItem.clicks) && existingClickItem.clicks) ||
        (details && Array.isArray(details.clicks) && details.clicks) ||
        (userInput && Array.isArray(userInput.clicks) && userInput.clicks) ||
        (source && Array.isArray(source.clicks) && source.clicks) ||
        [];
      const polygons =
        (existingClickItem && Array.isArray(existingClickItem.polygons) && existingClickItem.polygons) ||
        (details && Array.isArray(details.polygons) && details.polygons) ||
        (userInput && Array.isArray(userInput.polygons) && userInput.polygons) ||
        (source && Array.isArray(source.polygons) && source.polygons) ||
        [];
      const lines =
        (existingClickItem && Array.isArray(existingClickItem.lines) && existingClickItem.lines) ||
        (details && Array.isArray(details.lines) && details.lines) ||
        (userInput && Array.isArray(userInput.lines) && userInput.lines) ||
        (source && Array.isArray(source.lines) && source.lines) ||
        [];
      const targetsInfo =
        (existingClickItem && Array.isArray(existingClickItem.targets_info) && existingClickItem.targets_info) ||
        (existingClickRefItem && Array.isArray(existingClickRefItem.targets_info) && existingClickRefItem.targets_info) ||
        (details && Array.isArray(details.targets_info) && details.targets_info) ||
        (source && Array.isArray(source.targets_info) && source.targets_info) ||
        [];
      const labelsClicks =
        (existingClickItem && Array.isArray(existingClickItem.labels_clicks) && existingClickItem.labels_clicks) ||
        (details && Array.isArray(details.labels_clicks) && details.labels_clicks) ||
        (userInput && Array.isArray(userInput.labels_clicks) && userInput.labels_clicks) ||
        [];

      if (imageUrl && rawTargets.length > 0) {
        review.userItems = [
          {
            type: "click_comparison",
            imageUrl: imageUrl,
            targets: rawTargets,
            clicks: clicks,
            polygons: polygons,
            lines: lines,
            targets_info: targetsInfo,
            labels_clicks: labelsClicks,
            is_user: true,
            is_full_width: true,
          }
        ];
        review.referenceItems = [
          {
            type: "click_comparison",
            imageUrl: imageUrl,
            targets: rawTargets,
            clicks: clicks,
            polygons: polygons,
            lines: lines,
            targets_info: targetsInfo,
            labels_clicks: labelsClicks,
            is_user: false,
            is_full_width: true,
          }
        ];
      }
    }

    return {
      key: source.key || source.id || `task-${index}`,
      name,
      prompt,
      difficulty,
      success: explicitSuccess,
      errors,
      userAnswer,
      correctAnswer,
      explanation,
      review,
    };
  }

  function hasReviewData(task) {
    if (!task || typeof task !== "object") return false;
    return Boolean(
      hasNormalizedReviewContent(task.review) ||
      (Array.isArray(task.review && task.review.entries) && task.review.entries.some(hasNormalizedReviewContent)) ||
      String(task.userAnswer || "").trim() ||
      String(task.correctAnswer || "").trim()
    );
  }

  function expandReviewTasks(tasks) {
    if (!Array.isArray(tasks)) return [];

    const expanded = [];
    tasks.forEach(function (task, taskIndex) {
      const review = task && isObject(task.review) ? task.review : null;
      const entries =
        review && Array.isArray(review.entries)
          ? review.entries.filter(hasNormalizedReviewContent)
          : [];

      if (entries.length && review.kind !== "full_test") {
        entries.forEach(function (entry, entryIndex) {
          expanded.push({
            ...task,
            key: `${task.key || `task-${taskIndex}`}-review-${entryIndex}`,
            review: entry,
          });
        });
        return;
      }

      expanded.push(task);
    });

    return expanded.filter(hasReviewData);
  }

  function appendInlineReviewContent(target, review) {
    if (!target || !review) return;

    const question = document.createElement("p");
    question.className = "s2-review-question";
    question.textContent = review.prompt || review.title || "";
    target.appendChild(question);

    if (review.note) {
      const note = document.createElement("p");
      note.className = "s2-review-note";
      note.textContent = review.note;
      target.appendChild(note);
    }

    const answersWrap = document.createElement("div");
    const uClick = Array.isArray(review.userItems)
      ? review.userItems.find(function (it) { return it && it.type === "click_comparison" && (it.imageUrl || it.image_url); })
      : null;
    const rClick = Array.isArray(review.referenceItems)
      ? review.referenceItems.find(function (it) { return it && it.type === "click_comparison" && (it.imageUrl || it.image_url); })
      : null;
    if (
      (uClick || rClick) &&
      window.ActraReviewClickMedia &&
      typeof window.ActraReviewClickMedia.createUnifiedClickComparisonReviewMediaItem === "function"
    ) {
      answersWrap.className = "s2-review-answers s2-review-answers--unified";
      answersWrap.appendChild(
        window.ActraReviewClickMedia.createUnifiedClickComparisonReviewMediaItem(uClick, rClick, {
          cardClassName: "s2-review-media-card s2-review-media-card--image s2-review-media-card--full w-full max-w-full",
          scopeSelectors: [".s2-review-answers", ".s2-inline-review-card"],
          wt: wt,
          createZoomButton: function (imgUrl, zoomTitle) {
            return createReviewImageZoomButton(function () {
              openSharedReviewImageLightbox(imgUrl, zoomTitle);
            });
          },
        })
      );
    } else {
      answersWrap.className = "s2-review-answers";

      appendReviewAnswerContent(
        answersWrap,
        review.userLabel || wt('s2.user_label', 'Твоё решение'),
        Array.isArray(review.userLines) ? review.userLines : [],
        Array.isArray(review.userItems) ? review.userItems : [],
        review.status === "correct" ? "s2-review-answer--success" : "s2-review-answer--error"
      );

      appendReviewAnswerContent(
        answersWrap,
        review.referenceLabel || wt('s2.reference_label', 'Эталон'),
        Array.isArray(review.referenceLines) ? review.referenceLines : [],
        Array.isArray(review.referenceItems) ? review.referenceItems : [],
        "s2-review-answer--success"
      );
    }

    target.appendChild(answersWrap);
  }

  function extractLegacyFailedTaskNames(data) {
    return (Array.isArray(data && data.iteration_results) ? data.iteration_results : [])
      .filter(function (task) {
        return !(task && task.success);
      })
      .map(function (task, index) {
        const source = isObject(task) ? task : {};
        const review = isObject(source.review) ? source.review : {};
        const details = isObject(source.details) ? source.details : {};
        const meta = isObject(source.meta) ? source.meta : {};
        return compactText(
          source.task_name ||
            source.taskName ||
            review.title ||
            meta.name ||
            meta.title ||
            source.name ||
            source.title ||
            details.name ||
            details.title,
          96
        ) || wt('s2.task_number', 'Задание {n}').replace('{n}', index + 1);
      })
      .filter(Boolean)
      .join(", ");
  }

  function normalizeIterationResults(data) {
    const source = isObject(data) ? data : {};
    const tasksSource = Array.isArray(source.iteration_results)
      ? source.iteration_results
      : Array.isArray(source.tasks)
        ? source.tasks
        : Array.isArray(source.task_results)
          ? source.task_results
          : [];

    const tasks = tasksSource.map(normalizeTask).filter(Boolean);
    let total = toNumberOrNull(source.total_tasks ?? source.tasks_total ?? source.unique_tasks);
    let success = toNumberOrNull(source.successful_tasks ?? source.successes ?? source.completed_tasks);
    let failed = toNumberOrNull(source.failed_tasks ?? source.errors ?? source.tasks_failed);

    if ((total == null || total <= 0) && tasks.length) {
      total = tasks.length;
    }
    if (success == null && tasks.length) {
      success = tasks.filter(function (task) {
        return task.success;
      }).length;
    }
    if (failed == null && tasks.length) {
      failed = tasks.filter(function (task) {
        return !task.success;
      }).length;
    }

    total = Math.max(0, total || 0);
    success = Math.max(0, success || 0);
    failed = Math.max(0, failed != null ? failed : Math.max(0, total - success));

    const ratePercent = total ? Math.round((success / total) * 100) : clamp(toNumberOrNull(source.success_rate) || 0, 0, 100);
    const durationSeconds =
      toNumberOrNull(source.duration_seconds) ??
      computeDurationSecondsFromTimestamps(source.start_time, source.end_time);
    const difficulty =
      clamp(
        toNumberOrNull(
          source.current_difficulty ||
            source.difficulty ||
            source.iteration_difficulty ||
            source.difficulty_level
        ) || (
          tasks.length
            ? tasks.reduce(function (sum, task) {
                return sum + (task.difficulty || 2);
              }, 0) / tasks.length
            : 2
        ),
        1,
        3
      );

    return {
      sessionId: String(source.session_id || state.sessionId || ""),
      iteration: toNumberOrNull(source.iteration ?? source.iteration_index ?? state.iteration) || 1,
      complexName: humanLabel(source.complex_name || source.complex_title, wt('s2.complex_fallback', 'Комплекс'), 40),
      total,
      success,
      failed,
      ratePercent,
      durationSeconds,
      difficulty,
      hasNextIteration:
        source.has_next_iteration != null ? Boolean(source.has_next_iteration) : Boolean(state.hasNextIteration),
      tasks,
      failedTasks: tasks.filter(function (task) {
        return !task.success;
      }),
    };
  }

  function deriveOutcome(summary) {
    const failed = summary.failed;
    const rate = summary.ratePercent;
    const firstFailed = summary.failedTasks[0] || null;

    if (summary.total === 0) {
      return {
        tone: "neutral",
        status: wt('s2.outcome_neutral_status', 'результат готов'),
        summary: wt('s2.outcome_neutral_summary', 'Сводка загрузилась не полностью. Можно открыть итоги и проверить детали.'),
        focusLabel: wt('s2.outcome_neutral_focus_label', 'Внимание'),
        focusTitle: wt('s2.outcome_neutral_focus_title', 'Проверь сводку'),
        focusCopy: wt('s2.outcome_neutral_focus_copy', 'Данных по этой итерации меньше, чем обычно.'),
        recommendationTitle: wt('s2.outcome_neutral_rec_title', 'Открой итоги'),
        recommendationCopy: wt('s2.outcome_neutral_rec_copy', 'Если всё на месте, переходи дальше.'),
      };
    }

    if (failed === 0 && rate >= 95) {
      return {
        tone: "success",
        status: wt('s2.outcome_clean_status', 'без ошибок'),
        summary: wt('s2.outcome_clean_summary_perfect', 'Все задания этой итерации решены верно.'),
        focusLabel: wt('s2.outcome_clean_focus_label', 'Чисто'),
        focusTitle: wt('s2.outcome_clean_focus_title', 'Ошибок нет'),
        focusCopy: wt('s2.outcome_clean_focus_copy', 'Ничего критичного учитывать не нужно.'),
        recommendationTitle: wt('s2.outcome_clean_rec_title_perfect', 'Следующая итерация готова'),
        recommendationCopy: wt('s2.outcome_clean_rec_copy_perfect', 'Можно сразу переходить дальше.'),
      };
    }

    if (failed === 0) {
      return {
        tone: "success",
        status: wt('s2.outcome_clean_status', 'без ошибок'),
        summary: wt('s2.outcome_clean_summary', 'Итерация пройдена без ошибок.'),
        focusLabel: wt('s2.outcome_clean_focus_label', 'Чисто'),
        focusTitle: wt('s2.outcome_clean_focus_title', 'Ошибок нет'),
        focusCopy: wt('s2.outcome_clean_focus_copy', 'Ничего критичного учитывать не нужно.'),
        recommendationTitle: wt('s2.outcome_clean_rec_title', 'Можно идти дальше'),
        recommendationCopy: wt('s2.outcome_clean_rec_copy', 'Ничего дополнительно разбирать не нужно.'),
      };
    }

    if (failed === 1 && rate >= 80) {
      return {
        tone: "error",
        status: wt('s2.outcome_one_error_status', '1 ошибка'),
        summary: wt('s2.outcome_one_error_summary', 'В целом хорошо, осталась одна точная правка.'),
        focusLabel: wt('s2.outcome_error_focus_label', 'Критично'),
        focusTitle: wt('s2.outcome_one_error_focus_title', 'Есть 1 ошибка'),
        focusCopy: firstFailed
          ? wt('s2.outcome_one_error_focus_copy_named', 'Перед следующим раундом вернись к заданию «{name}».').replace('{name}', firstFailed.name)
          : wt('s2.outcome_one_error_focus_copy', 'Перед следующим раундом стоит коротко разобрать ошибку.'),
        recommendationTitle: wt('s2.outcome_one_error_rec_title', 'Одна ошибка на заметку'),
        recommendationCopy: wt('s2.outcome_one_error_rec_copy', 'При желании открой разбор ниже или сразу переходи дальше.'),
      };
    }

    if (rate >= 70) {
      return {
        tone: "error",
        status: formatErrorCount(failed),
        summary: wt('s2.outcome_few_errors_summary', 'Есть несколько ошибок, их стоит разобрать перед следующей попыткой.'),
        focusLabel: wt('s2.outcome_error_focus_label', 'Критично'),
        focusTitle: `${wt('s2.outcome_errors_focus_prefix', 'Есть')} ${formatErrorCount(failed)}`,
        focusCopy: wt('s2.outcome_few_errors_focus_copy', 'Лучше учесть ошибки до следующей итерации.'),
        recommendationTitle: wt('s2.outcome_few_errors_rec_title', 'Есть несколько ошибок'),
        recommendationCopy: wt('s2.outcome_few_errors_rec_copy', 'Детали доступны в списке ниже — их можно открыть до следующего шага.'),
      };
    }

    return {
      tone: "error",
      status: formatErrorCount(failed),
      summary: wt('s2.outcome_many_errors_summary', 'Много ошибок: сначала лучше восстановить слабые места.'),
      focusLabel: wt('s2.outcome_error_focus_label', 'Критично'),
      focusTitle: `${wt('s2.outcome_errors_focus_prefix', 'Есть')} ${formatErrorCount(failed)}`,
      focusCopy: wt('s2.outcome_many_errors_focus_copy', 'Сейчас важнее понять ошибки, чем ускоряться.'),
      recommendationTitle: wt('s2.outcome_many_errors_rec_title', 'Стоит заглянуть в разбор'),
      recommendationCopy: wt('s2.outcome_many_errors_rec_copy', 'Список ошибок доступен ниже — открой его при желании или продолжай сейчас.'),
    };
  }

  function animateNumber(el, target, options) {
    if (!el) return;

    const numericTarget = Number(target) || 0;
    const duration = (options && options.duration) || 720;
    const prefix = (options && options.prefix) || "";
    const suffix = (options && options.suffix) || "";
    const formatter = options && typeof options.formatter === "function" ? options.formatter : null;
    const reducedMotion =
      typeof root.matchMedia === "function" &&
      root.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      el.textContent = formatter ? formatter(numericTarget) : `${prefix}${numericTarget}${suffix}`;
      return;
    }

    const start = performance.now();

    function tick(now) {
      const progress = clamp((now - start) / duration, 0, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(numericTarget * eased);
      el.textContent = formatter ? formatter(current) : `${prefix}${current}${suffix}`;
      if (progress < 1) {
        root.requestAnimationFrame(tick);
      }
    }

    root.requestAnimationFrame(tick);
  }

  function createSvgNode(name) {
    return document.createElementNS("http://www.w3.org/2000/svg", name);
  }

  function polarToCartesian(centerX, centerY, radius, angleInDegrees) {
    const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
    return {
      x: centerX + radius * Math.cos(angleInRadians),
      y: centerY + radius * Math.sin(angleInRadians),
    };
  }

  function describeArc(x, y, radius, startAngle, endAngle) {
    const start = polarToCartesian(x, y, radius, endAngle);
    const end = polarToCartesian(x, y, radius, startAngle);
    const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";
    return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArcFlag} 0 ${end.x} ${end.y}`;
  }

  function arcColor(tone) {
    return "var(--color-success)";
  }

  function syncArc(percent, tone) {
    const container = getById("hero-arc");
    if (!container) return;

    const size = 84;
    const stroke = 12;
    const radius = 31;
    const startAngle = -220;
    const endAngle = 40;
    const totalAngle = endAngle - startAngle;
    const clampedPercent = clamp(Number(percent) || 0, 0, 100);
    const progressAngle = startAngle + (totalAngle * clampedPercent) / 100;
    const reducedMotion =
      typeof root.matchMedia === "function" &&
      root.matchMedia("(prefers-reduced-motion: reduce)").matches;

    container.innerHTML = "";
    container.style.setProperty("--s2-arc-color", arcColor(tone));

    const svg = createSvgNode("svg");
    svg.setAttribute("viewBox", `0 0 ${size} ${size}`);

    const track = createSvgNode("path");
    track.setAttribute("d", describeArc(size / 2, size / 2, radius, startAngle, endAngle));
    track.classList.add("s2-hero-arc-track");

    const value = createSvgNode("path");
    value.setAttribute("d", describeArc(size / 2, size / 2, radius, startAngle, endAngle));
    value.classList.add("s2-hero-arc-value");
    const length = value.getTotalLength();
    const offset = length - (clampedPercent / 100) * length;
    value.style.strokeDasharray = String(length);
    value.style.strokeDashoffset = String(length);
    if (reducedMotion) {
      value.style.transition = "none";
    }

    svg.appendChild(track);
    svg.appendChild(value);

    const marker = createSvgNode("circle");
    const markerPoint = polarToCartesian(size / 2, size / 2, radius, progressAngle);
    marker.setAttribute("cx", String(markerPoint.x));
    marker.setAttribute("cy", String(markerPoint.y));
    marker.setAttribute("r", "4");
    marker.setAttribute("fill", "var(--s2-arc-color)");
    marker.style.opacity = clampedPercent > 0 ? "1" : "0";
    svg.appendChild(marker);

    container.appendChild(svg);

    root.requestAnimationFrame(function () {
      value.style.strokeDashoffset = String(offset);
    });
  }

  function updateProgressBars(summary) {
    const total = Math.max(1, summary.total || 0);
    const successWidth = `${(summary.success / total) * 100}%`;
    const failedWidth = `${(summary.failed / total) * 100}%`;

    const successBar = getById("progress-success-bar");
    const failedBar = getById("progress-failed-bar");
    const detailsSuccessBar = getById("details-success-bar");
    const detailsFailedBar = getById("details-failed-bar");

    if (successBar) successBar.style.width = successWidth;
    if (failedBar) failedBar.style.width = failedWidth;
    if (detailsSuccessBar) detailsSuccessBar.style.width = successWidth;
    if (detailsFailedBar) detailsFailedBar.style.width = failedWidth;
  }

  function syncLayoutState(summary) {
    const shell = document.querySelector(".s2-page-shell");
    const main = getById("s2-main");
    const hasErrors = !!(summary && summary.failed > 0);
    const reviewExpanded = hasErrors && state.reviewExpanded;
    const balancedLayout = !!(summary && summary.failed === 0);

    if (shell) {
      shell.classList.toggle("is-review-open", reviewExpanded);
    }
    if (main) {
      main.classList.toggle("s2-main--balanced", balancedLayout);
    }
  }

  function ensureLegacyDifficultyStat() {
    const metaStrip = document.querySelector(".s2-meta-strip");
    if (!metaStrip || typeof document === "undefined") return null;

    let statEl = getById("stat-difficulty");
    let wrapper = statEl ? statEl.closest(".s2-meta-inline") : null;

    if (!statEl) {
      wrapper = document.createElement("span");
      wrapper.className = "s2-meta-inline";
      const label = document.createElement("span");
      label.className = "s2-meta-pill-label";
      label.textContent = wt('s2.meta_difficulty', 'Сложность');
      statEl = document.createElement("strong");
      statEl.id = "stat-difficulty";
      statEl.textContent = "—";
      wrapper.appendChild(label);
      wrapper.appendChild(statEl);
    }

    if (wrapper && !metaStrip.contains(wrapper)) {
      const timeEl = getById("stat-iteration-time");
      const timeWrapper = timeEl ? timeEl.closest(".s2-meta-inline") : null;
      if (timeWrapper && timeWrapper.parentElement === metaStrip) {
        metaStrip.insertBefore(wrapper, timeWrapper);
      } else {
        metaStrip.appendChild(wrapper);
      }
    }

    return statEl;
  }

  function renderSummary(summary) {
    const outcome = deriveOutcome(summary);
    const failedChip = getById("hero-failed-chip");
    const reviewPanel = getById("result-review-panel");
    const showReviewPanel = summary.failed > 0;

    setText("complex-name", summary.complexName);
    setText("iteration-number-label", summary.iteration);
    if (typeof document !== "undefined") {
      const iterPrefix = wt('s2.title_iteration_prefix', 'Итерация');
      const iterNum = summary.iteration ? ` ${summary.iteration}` : "";
      const cName = summary.complexName ? `: ${summary.complexName}` : "";
      document.title = `${iterPrefix}${iterNum}${cName} — ACTRA`;
    }
    setText("hero-summary", outcome.summary);
    setText("stat-total-tasks", summary.total);
    setText("stat-total-tasks-main", summary.total);
    setText("stat-failed-tasks", summary.failed);
    ensureLegacyDifficultyStat();
    setText("stat-difficulty", Math.round(summary.difficulty || 0) || 0);
    setText("stat-iteration-time", formatDuration(summary.durationSeconds));
    const triggerTasksEl = getById("trigger-tasks-list");
    if (triggerTasksEl && !String(triggerTasksEl.textContent || "").trim()) {
      setText(
        "trigger-tasks-list",
        expandReviewTasks(summary.failedTasks || [])
          .map(function (task) {
            return task && task.name ? task.name : "";
          })
          .filter(Boolean)
          .join(", ")
      );
    }

    animateNumber(getById("stat-success-rate"), summary.ratePercent, { suffix: "%" });
    animateNumber(getById("hero-success-count"), summary.success);
    if (failedChip) {
      failedChip.classList.toggle("s2-count-chip--error", summary.failed > 0);
      failedChip.classList.toggle("s2-count-chip--calm", summary.failed === 0);
      failedChip.innerHTML = `<strong id="hero-failed-count">${summary.failed}</strong> ${formatPlural(summary.failed, wt('s2.error_one', 'ошибка'), wt('s2.error_few', 'ошибки'), wt('s2.error_many', 'ошибок'))}`;
      animateNumber(getById("hero-failed-count"), summary.failed);
    }
    syncArc(summary.ratePercent, outcome.tone);
    updateProgressBars(summary);

    if (!showReviewPanel) {
      state.reviewExpanded = false;
    }
    if (reviewPanel) {
      reviewPanel.setAttribute("data-tone", summary.failed > 0 ? outcome.tone : "success");
    }
    setHidden("result-review-panel", !showReviewPanel);
    setHidden("result-review-copy", summary.failed === 0);
    const reviewEyebrow = document.querySelector("#result-review-panel .s2-eyebrow");
    if (reviewEyebrow) {
      reviewEyebrow.textContent = summary.failed === 0 ? wt('s2.eyebrow_iteration_result', 'Итог итерации') : wt('s2.eyebrow_review', 'Разбор ошибок');
    }
    setText(
      "result-review-title",
      summary.failed === 0
        ? wt('s2.review_title_clean', 'Чистая итерация')
        : summary.failed === 1
          ? wt('s2.review_title_one_error', '1 ошибка требует короткого разбора')
          : `${formatErrorCount(summary.failed)} ${wt('s2.review_title_n_errors_suffix', 'требуют короткого разбора')}`
    );
    setText(
      "result-review-copy",
      summary.failed > 0
        ? wt('s2.review_copy', 'Показываем твоё решение рядом с эталоном, чтобы быстро понять, что поправить перед следующей итерацией.')
        : ""
    );
    setText("recommendation-title", outcome.recommendationTitle);
    setText("recommendation-copy", outcome.recommendationCopy);
    renderReviewInline(summary);
    syncLayoutState(summary);
  }

  function renderDetailsDialog(summary) {
    const outcome = deriveOutcome(summary);
    const errorsContainer = getById("details-errors");
    const reviewTasks = expandReviewTasks(summary.failedTasks || []);

    setText("details-dialog-subtitle", `${summary.ratePercent}% — ${outcome.status}`);
    setText("details-rate", `${summary.ratePercent}%`);
    setText("details-success", `${summary.success}`);
    setText("details-failed", `${summary.failed}`);
    setText("details-time", formatDuration(summary.durationSeconds));

    if (!errorsContainer) return;
    errorsContainer.innerHTML = "";

    if (!reviewTasks.length) {
      const card = document.createElement("div");
      card.className = "s2-dialog-item";

      const title = document.createElement("p");
      title.className = "s2-dialog-item-title";
      title.textContent = wt('s2.all_tasks_accepted', 'Все задания приняты');

      const copy = document.createElement("p");
      copy.className = "s2-dialog-item-copy";
      copy.textContent = wt('s2.no_errors_in_iteration', 'В этой итерации ошибок не было.');

      card.appendChild(title);
      card.appendChild(copy);
      errorsContainer.appendChild(card);
      return;
    }

    reviewTasks.forEach(function (task) {
      const card = document.createElement("div");
      card.className = "s2-dialog-item";

      const title = document.createElement("p");
      title.className = "s2-dialog-item-title";
      title.textContent = task.name;

      const copy = document.createElement("p");
      copy.className = "s2-dialog-item-copy";
      copy.textContent = task.explanation
        ? compactText(task.explanation, 180)
        : wt('s2.task_error_hint', 'Есть ошибка, к которой стоит вернуться перед следующим раундом.');

      card.appendChild(title);
      card.appendChild(copy);
      errorsContainer.appendChild(card);
    });
  }

  function filterReviewLinesForDisplay(lines, items) {
    const safeLines = Array.isArray(lines) ? lines.filter(Boolean) : [];
    const hasImageItems = Array.isArray(items) && items.some(function (item) {
      return item && item.imageUrl;
    });
    if (!hasImageItems) return safeLines;
    return safeLines.filter(function (line) {
      return !isGenericOptionLabel(line);
    });
  }

  function openSharedReviewImageLightbox(imgSrc, caption) {
    if (!imgSrc) return;

    const sharedLightbox =
      root.OpenAnswerUIImageLightbox &&
      typeof root.OpenAnswerUIImageLightbox.open === "function"
        ? root.OpenAnswerUIImageLightbox
        : null;

    if (sharedLightbox) {
      sharedLightbox.open(imgSrc, caption);
      return;
    }

    openImagePreview(imgSrc, caption);
  }

  function createReviewImageZoomButton(onClick) {
    const zoomBtn = document.createElement("button");
    zoomBtn.type = "button";
    zoomBtn.className = "s2-review-media-zoom";
    zoomBtn.style.position = "absolute";
    zoomBtn.style.right = "10px";
    zoomBtn.style.bottom = "10px";
    zoomBtn.style.zIndex = "20";
    zoomBtn.style.pointerEvents = "auto";
    zoomBtn.style.display = "inline-flex";
    zoomBtn.style.height = "42px";
    zoomBtn.style.width = "42px";
    zoomBtn.style.alignItems = "center";
    zoomBtn.style.justifyContent = "center";
    zoomBtn.style.padding = "8px";
    zoomBtn.style.borderRadius = "14px";
    zoomBtn.style.background = "rgba(15, 23, 42, 0.38)";
    zoomBtn.style.border = "1px solid rgba(255, 255, 255, 0.22)";
    zoomBtn.style.outline = "1px solid rgba(255, 255, 255, 0.08)";
    zoomBtn.style.outlineOffset = "0";
    zoomBtn.style.backdropFilter = "blur(6px)";
    zoomBtn.style.WebkitBackdropFilter = "blur(6px)";
    zoomBtn.style.boxShadow = "0 8px 18px rgba(15, 23, 42, 0.16)";
    zoomBtn.style.color = "var(--color-text-on-dark, #f8fafc)";
    zoomBtn.style.cursor = "pointer";
    zoomBtn.style.transition = "transform 0.16s ease";
    zoomBtn.setAttribute("aria-label", "Open image viewer");
    zoomBtn.title = "Open image viewer";

    const icon = document.createElement("span");
    icon.setAttribute("aria-hidden", "true");
    icon.style.display = "inline-flex";
    icon.style.width = "22px";
    icon.style.height = "22px";
    icon.innerHTML =
      '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M11 5a6 6 0 1 0 0 12a6 6 0 0 0 0-12Z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 20l-4.35-4.35" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M11 8.5v5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M8.5 11h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    zoomBtn.appendChild(icon);

    zoomBtn.addEventListener("mouseenter", function () {
      zoomBtn.style.transform = "scale(1.03)";
    });
    zoomBtn.addEventListener("mouseleave", function () {
      zoomBtn.style.transform = "";
    });
    zoomBtn.addEventListener("focus", function () {
      zoomBtn.style.transform = "scale(1.03)";
    });
    zoomBtn.addEventListener("blur", function () {
      zoomBtn.style.transform = "";
    });
    zoomBtn.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (typeof onClick === "function") {
        onClick();
      }
    });

    return zoomBtn;
  }

  function resolveZoneRect(zone, index) {
    const idx = Number(index || 0);
    if (!zone || typeof zone !== "object") {
      return {
        x: 10 + (idx % 3) * 28,
        y: 15 + Math.floor(idx / 3) * 16,
        width: 24,
        height: 10
      };
    }
    const r = zone.rect && typeof zone.rect === "object" ? zone.rect : zone;
    const x = r.x ?? r.left ?? r.rect_x ?? zone.x ?? zone.left ?? zone.rect_x ?? (10 + (idx % 3) * 28);
    const y = r.y ?? r.top ?? r.rect_y ?? zone.y ?? zone.top ?? zone.rect_y ?? (15 + Math.floor(idx / 3) * 16);
    const width = r.width ?? r.w ?? r.rect_width ?? zone.width ?? zone.w ?? zone.rect_width ?? 24;
    const height = r.height ?? r.h ?? r.rect_height ?? zone.height ?? zone.h ?? zone.rect_height ?? 10;
    return {
      x: Number(x),
      y: Number(y),
      width: Number(width),
      height: Number(height)
    };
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

  function applyTargetHighlight(scopeEl, targetIndex) {
    const parentContainer = (scopeEl && typeof scopeEl.closest === "function")
      ? (scopeEl.closest(".s2-review-answers") || scopeEl.closest(".s2-inline-review-card") || document)
      : document;
    const allTargetElements = parentContainer.querySelectorAll("[data-target-index]");
    allTargetElements.forEach(function (el) {
      const elTid = el.getAttribute("data-target-index");
      if (elTid === String(targetIndex)) {
        el.style.opacity = "1";
        el.style.transform = "scale(1.08)";
        el.style.zIndex = "30";
        if (!el.matches("g, polygon, polyline, circle, path, text")) {
          el.style.boxShadow = "0 0 0 2px rgba(59, 130, 246, 0.6)";
        }
      } else {
        el.style.opacity = "0.2";
        el.style.transform = "";
        el.style.boxShadow = "";
        el.style.zIndex = "";
      }
    });
  }

  function clearTargetHighlight(scopeEl) {
    const parentContainer = (scopeEl && typeof scopeEl.closest === "function")
      ? (scopeEl.closest(".s2-review-answers") || scopeEl.closest(".s2-inline-review-card") || document)
      : document;
    const allTargetElements = parentContainer.querySelectorAll("[data-target-index]");
    allTargetElements.forEach(function (el) {
      el.style.opacity = "";
      el.style.transform = "";
      el.style.boxShadow = "";
      el.style.zIndex = "";
    });
  }

  function createClickComparisonReviewMediaItem(item) {
    const card = document.createElement("article");
    card.className = "s2-review-media-card s2-review-media-card--image s2-review-media-card--full w-full max-w-full";
    card.style.gridColumn = "1 / -1";
    card.style.width = "100%";

    const isUser = Boolean(item.is_user);
    card.setAttribute("data-s2-review", isUser ? "user-clicks" : "ref-targets");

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
    function getTargetColor(idx) {
      return TARGET_PALETTE[Math.abs(Number(idx) || 0) % TARGET_PALETTE.length];
    }

    const targets = Array.isArray(item.targets) ? item.targets : [];
    const clicks = Array.isArray(item.clicks) ? item.clicks : [];
    const polygons = Array.isArray(item.polygons) ? item.polygons : [];
    const lines = Array.isArray(item.lines) ? item.lines : [];
    const targetsInfo = Array.isArray(item.targets_info) ? item.targets_info : [];

    const targetInfoMap = {};
    const clickToTargetMap = {};
    targetsInfo.forEach(function (info, i) {
      const idx = (info && typeof info.index === "number") ? info.index : i;
      targetInfoMap[idx] = info;
      if (info && typeof info.matched_click_idx === "number" && info.matched_click_idx >= 0) {
        clickToTargetMap[info.matched_click_idx] = idx;
      }
    });

    const header = document.createElement("div");
    header.className = "flex items-center justify-between gap-2 mb-2 px-1";

    const title = document.createElement("span");
    title.className = "text-xs font-bold uppercase tracking-wider text-text-secondary";
    title.textContent = isUser ? wt("s2.click_your_answer", "Твоё решение") : wt("s2.click_reference", "Эталон");

    const badge = document.createElement("span");
    if (isUser) {
      const hitCount = Object.keys(clickToTargetMap).length;
      const totalClicks = clicks.length;
      badge.className = "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold " +
        (hitCount === targets.length && totalClicks === hitCount
          ? "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20"
          : "bg-amber-500/10 text-amber-600 border border-amber-500/20");
      badge.textContent = `${totalClicks} ${formatPlural(totalClicks, wt("s2.click_one", "клик"), wt("s2.click_few", "клика"), wt("s2.click_many", "кликов"))}`;
    } else {
      const totalTargets = targets.length;
      badge.className = "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-500/10 text-blue-600 border border-blue-500/20";
      badge.textContent = `${totalTargets} ${formatPlural(totalTargets, wt("s2.target_one", "мишень"), wt("s2.target_few", "мишени"), wt("s2.target_many", "мишеней"))}`;
    }

    header.appendChild(title);
    header.appendChild(badge);
    card.appendChild(header);

    const imageUrl = item.imageUrl || item.image_url || "";
    const frame = document.createElement("div");
    frame.className = "relative w-full rounded-2xl overflow-hidden bg-surface-1 border border-border-strong select-none shadow-sm";
    frame.style.minHeight = "220px";
    frame.style.aspectRatio = "4 / 3";

    const img = document.createElement("img");
    img.className = "absolute inset-0 w-full h-full object-contain pointer-events-none select-none";
    img.src = imageUrl;
    img.alt = isUser ? wt("s2.click_your_answer", "Твоё решение") : wt("s2.click_reference", "Эталон");
    frame.appendChild(img);

    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "absolute inset-0 w-full h-full");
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
          x: (rx <= 1 && nw > 1) ? rx * nw : Number(rx),
          y: (ry <= 1 && nh > 1) ? ry * nh : Number(ry)
        };
      }

      if (isUser) {
        // Draw user polygons if any
        polygons.forEach(function (poly) {
          const rawPts = poly && (poly.points || poly);
          if (!Array.isArray(rawPts) || rawPts.length < 3) return;
          const pts = rawPts.map(normPt).filter(Boolean);
          if (pts.length < 3) return;
          const polygonEl = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
          polygonEl.setAttribute("points", pts.map(p => `${p.x},${p.y}`).join(" "));
          polygonEl.setAttribute("fill", "rgba(37, 99, 235, 0.16)");
          polygonEl.setAttribute("stroke", "#2563eb");
          polygonEl.setAttribute("stroke-width", "3");
          polygonEl.style.pointerEvents = "auto";
          svg.appendChild(polygonEl);
        });

        // Draw user lines if any
        lines.forEach(function (line) {
          const rawPts = line && (line.points || line);
          if (!Array.isArray(rawPts) || rawPts.length < 2) return;
          const pts = rawPts.map(normPt).filter(Boolean);
          if (pts.length < 2) return;
          const polylineEl = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
          polylineEl.setAttribute("points", pts.map(p => `${p.x},${p.y}`).join(" "));
          polylineEl.setAttribute("fill", "none");
          polylineEl.setAttribute("stroke", "#2563eb");
          polylineEl.setAttribute("stroke-width", "3");
          polylineEl.setAttribute("stroke-dasharray", "8 4");
          polylineEl.style.pointerEvents = "auto";
          svg.appendChild(polylineEl);
        });

        // Draw user clicks
        clicks.forEach(function (click, clickIdx) {
          const pt = normPt(click);
          if (!pt) return;

          const matchedTargetIdx = clickToTargetMap[clickIdx];
          const isHit = matchedTargetIdx !== undefined && matchedTargetIdx !== null;
          const color = isHit ? getTargetColor(matchedTargetIdx) : "#ef4444";

          const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
          g.setAttribute("class", "s2-click-marker cursor-pointer transition-transform");
          g.style.pointerEvents = "auto";
          if (isHit) {
            g.setAttribute("data-target-index", String(matchedTargetIdx));
          }
          g.setAttribute("data-click-index", String(clickIdx));

          const shadowCircle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
          shadowCircle.setAttribute("cx", String(pt.x));
          shadowCircle.setAttribute("cy", String(pt.y));
          shadowCircle.setAttribute("r", "16");
          shadowCircle.setAttribute("fill", "rgba(0, 0, 0, 0.25)");

          const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
          circle.setAttribute("cx", String(pt.x));
          circle.setAttribute("cy", String(pt.y));
          circle.setAttribute("r", "14");
          circle.setAttribute("fill", color);
          circle.setAttribute("stroke", "#ffffff");
          circle.setAttribute("stroke-width", "2.5");

          const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
          text.setAttribute("x", String(pt.x));
          text.setAttribute("y", String(pt.y + 1));
          text.setAttribute("fill", "#ffffff");
          text.setAttribute("font-size", "11");
          text.setAttribute("font-weight", "700");
          text.setAttribute("font-family", "Inter, system-ui, sans-serif");
          text.setAttribute("text-anchor", "middle");
          text.setAttribute("dominant-baseline", "central");
          text.textContent = String(clickIdx + 1);

          const titleEl = document.createElementNS("http://www.w3.org/2000/svg", "title");
          const targetName = isHit && targets[matchedTargetIdx] && targets[matchedTargetIdx].label
            ? targets[matchedTargetIdx].label
            : "";
          titleEl.textContent = isHit
            ? `${wt("s2.click_n", "Клик")} ${clickIdx + 1}: ${wt("s2.hit", "Попадание")} (${targetName || wt("s2.target_default", "Цель")})`
            : `${wt("s2.click_n", "Клик")} ${clickIdx + 1}: ${wt("s2.miss", "Промах")}`;

          g.appendChild(shadowCircle);
          g.appendChild(circle);
          g.appendChild(text);
          g.appendChild(titleEl);
          svg.appendChild(g);
        });
      } else {
        // Reference targets
        targets.forEach(function (target, targetIdx) {
          if (!target) return;
          const info = targetInfoMap[targetIdx];
          const isMissed = info ? (info.found === false) : false;
          const baseColor = isMissed ? "#ef4444" : getTargetColor(targetIdx);

          const shape = target.shape || target.type || (Array.isArray(target.points) && target.points.length >= 3 ? "polygon" : "point");

          if (shape === "polygon" || (Array.isArray(target.points) && target.points.length >= 3)) {
            const rawPts = target.points || [];
            const pts = rawPts.map(normPt).filter(Boolean);
            if (pts.length >= 3) {
              const polyEl = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
              polyEl.setAttribute("points", pts.map(p => `${p.x},${p.y}`).join(" "));
              polyEl.setAttribute("fill", isMissed ? "rgba(239, 68, 68, 0.18)" : withAlphaColor(baseColor, 0.20));
              polyEl.setAttribute("stroke", baseColor);
              polyEl.setAttribute("stroke-width", isMissed ? "4" : "3");
              polyEl.setAttribute("stroke-linejoin", "round");
              polyEl.setAttribute("data-target-index", String(targetIdx));
              polyEl.setAttribute("class", "s2-target-shape cursor-pointer transition-all");
              polyEl.style.pointerEvents = "auto";

              const titleEl = document.createElementNS("http://www.w3.org/2000/svg", "title");
              titleEl.textContent = `${target.label || wt("s2.target_default", "Мишень")} (${isMissed ? wt("s2.target_missed", "Не найдено") : wt("s2.target_found", "Найдено")})`;
              polyEl.appendChild(titleEl);
              svg.appendChild(polyEl);

              // Center label marker
              let sumX = 0, sumY = 0;
              pts.forEach(p => { sumX += p.x; sumY += p.y; });
              const cx = sumX / pts.length;
              const cy = sumY / pts.length;

              const badgeG = document.createElementNS("http://www.w3.org/2000/svg", "g");
              badgeG.setAttribute("data-target-index", String(targetIdx));
              badgeG.setAttribute("class", "cursor-pointer");
              badgeG.style.pointerEvents = "auto";

              const badgeCircle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
              badgeCircle.setAttribute("cx", String(cx));
              badgeCircle.setAttribute("cy", String(cy));
              badgeCircle.setAttribute("r", "12");
              badgeCircle.setAttribute("fill", baseColor);
              badgeCircle.setAttribute("stroke", "#ffffff");
              badgeCircle.setAttribute("stroke-width", "2");

              const badgeText = document.createElementNS("http://www.w3.org/2000/svg", "text");
              badgeText.setAttribute("x", String(cx));
              badgeText.setAttribute("y", String(cy + 1));
              badgeText.setAttribute("fill", "#ffffff");
              badgeText.setAttribute("font-size", "10");
              badgeText.setAttribute("font-weight", "700");
              badgeText.setAttribute("font-family", "Inter, system-ui, sans-serif");
              badgeText.setAttribute("text-anchor", "middle");
              badgeText.setAttribute("dominant-baseline", "central");
              badgeText.textContent = String(targetIdx + 1);

              badgeG.appendChild(badgeCircle);
              badgeG.appendChild(badgeText);
              svg.appendChild(badgeG);
            }
          } else if (shape === "freehand" || (Array.isArray(target.points) && target.points.length >= 2)) {
            const rawPts = target.points || [];
            const pts = rawPts.map(normPt).filter(Boolean);
            if (pts.length >= 2) {
              const polylineEl = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
              polylineEl.setAttribute("points", pts.map(p => `${p.x},${p.y}`).join(" "));
              polylineEl.setAttribute("fill", "none");
              polylineEl.setAttribute("stroke", baseColor);
              polylineEl.setAttribute("stroke-width", isMissed ? "4" : "3");
              polylineEl.setAttribute("stroke-dasharray", "10 6");
              polylineEl.setAttribute("stroke-linecap", "round");
              polylineEl.setAttribute("data-target-index", String(targetIdx));
              polylineEl.setAttribute("class", "s2-target-shape cursor-pointer transition-all");
              polylineEl.style.pointerEvents = "auto";

              const titleEl = document.createElementNS("http://www.w3.org/2000/svg", "title");
              titleEl.textContent = `${target.label || wt("s2.target_default", "Мишень")} (${isMissed ? wt("s2.target_missed", "Не найдено") : wt("s2.target_found", "Найдено")})`;
              polylineEl.appendChild(titleEl);
              svg.appendChild(polylineEl);
            }
          } else {
            // Point target
            const pt = normPt(target.point || target.coordinates || (target.x != null ? [target.x, target.y] : null));
            if (pt) {
              const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
              g.setAttribute("class", "s2-target-marker cursor-pointer transition-transform");
              g.setAttribute("data-target-index", String(targetIdx));
              g.style.pointerEvents = "auto";

              const shadowCircle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
              shadowCircle.setAttribute("cx", String(pt.x));
              shadowCircle.setAttribute("cy", String(pt.y));
              shadowCircle.setAttribute("r", "17");
              shadowCircle.setAttribute("fill", "rgba(0, 0, 0, 0.25)");

              const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
              circle.setAttribute("cx", String(pt.x));
              circle.setAttribute("cy", String(pt.y));
              circle.setAttribute("r", "15");
              circle.setAttribute("fill", baseColor);
              circle.setAttribute("stroke", "#ffffff");
              circle.setAttribute("stroke-width", "2.5");

              const text = document.createElementNS("http://www.w3.org/2000/svg", "text");
              text.setAttribute("x", String(pt.x));
              text.setAttribute("y", String(pt.y + 1));
              text.setAttribute("fill", "#ffffff");
              text.setAttribute("font-size", "11");
              text.setAttribute("font-weight", "700");
              text.setAttribute("font-family", "Inter, system-ui, sans-serif");
              text.setAttribute("text-anchor", "middle");
              text.setAttribute("dominant-baseline", "central");
              text.textContent = String(targetIdx + 1);

              const titleEl = document.createElementNS("http://www.w3.org/2000/svg", "title");
              titleEl.textContent = `${target.label || wt("s2.target_default", "Мишень")} (${isMissed ? wt("s2.target_missed", "Не найдено") : wt("s2.target_found", "Найдено")})`;

              g.appendChild(shadowCircle);
              g.appendChild(circle);
              g.appendChild(text);
              g.appendChild(titleEl);
              svg.appendChild(g);
            }
          }
        });
      }
    }

    renderSvgOverlay();
    if (!img.complete) {
      img.addEventListener("load", renderSvgOverlay);
    }

    const zoomTitle = isUser ? wt("s2.click_your_answer", "Твоё решение") : wt("s2.click_reference", "Эталон");
    const zoomBtn = createReviewImageZoomButton(function () {
      openSharedReviewImageLightbox(imageUrl, zoomTitle);
    });
    frame.appendChild(zoomBtn);
    card.appendChild(frame);

    if (!isUser && targets.length > 0) {
      const legend = document.createElement("div");
      legend.className = "mt-3 flex flex-col gap-1.5 w-full";

      targets.forEach(function (target, targetIdx) {
        const info = targetInfoMap[targetIdx];
        const isMissed = info ? (info.found === false) : false;
        const color = isMissed ? "#ef4444" : getTargetColor(targetIdx);

        const row = document.createElement("div");
        row.className = "flex items-center justify-between gap-2 p-2 rounded-xl text-xs font-medium border transition-all cursor-pointer select-none " +
          (isMissed ? "bg-red-500/5 border-red-500/20 text-text-main dark:text-white" : "bg-surface-2 border-border-subtle text-text-main dark:text-white");
        row.setAttribute("data-target-index", String(targetIdx));

        const left = document.createElement("div");
        left.className = "flex items-center gap-2 min-w-0";

        const numBadge = document.createElement("span");
        numBadge.className = "inline-flex items-center justify-center w-5 h-5 rounded-full text-xs font-bold text-white shrink-0";
        numBadge.style.backgroundColor = color;
        numBadge.textContent = String(targetIdx + 1);

        const nameSpan = document.createElement("span");
        nameSpan.className = "truncate font-semibold";
        nameSpan.textContent = target.label || `${wt("s2.target_default", "Мишень")} ${targetIdx + 1}`;

        left.appendChild(numBadge);
        left.appendChild(nameSpan);

        const statusBadge = document.createElement("span");
        statusBadge.className = "shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-bold " +
          (isMissed ? "bg-red-500/10 text-red-600" : "bg-emerald-500/10 text-emerald-600");
        statusBadge.textContent = isMissed ? wt("s2.target_missed", "Не найдено") : wt("s2.target_found", "Найдено");

        row.appendChild(left);
        row.appendChild(statusBadge);
        legend.appendChild(row);
      });

      card.appendChild(legend);
    }

    if (isUser && Array.isArray(item.labels_clicks) && item.labels_clicks.some(Boolean)) {
      const userLabelsBlock = document.createElement("div");
      userLabelsBlock.className = "mt-3 flex flex-col gap-1.5 w-full";
      item.labels_clicks.forEach(function (userLabel, labelIdx) {
        if (!userLabel) return;
        const matchedTgt = clickToTargetMap[labelIdx];
        const row = document.createElement("div");
        row.className = "flex items-center gap-2 p-2 rounded-xl text-xs font-medium border border-border-subtle bg-surface-2 text-text-main dark:text-white";
        if (matchedTgt !== undefined && matchedTgt !== null) {
          row.setAttribute("data-target-index", String(matchedTgt));
        }

        const numBadge = document.createElement("span");
        numBadge.className = "inline-flex items-center justify-center w-5 h-5 rounded-full text-xs font-bold text-white shrink-0 bg-primary";
        numBadge.textContent = String(labelIdx + 1);

        const textSpan = document.createElement("span");
        textSpan.className = "truncate";
        textSpan.textContent = userLabel;

        row.appendChild(numBadge);
        row.appendChild(textSpan);
        userLabelsBlock.appendChild(row);
      });
      card.appendChild(userLabelsBlock);
    }

    // Hover synchronization inside task card
    card.addEventListener("mouseenter", function (e) {
      const targetEl = (e.target && typeof e.target.closest === "function") ? e.target.closest("[data-target-index]") : null;
      if (!targetEl) return;
      const tid = targetEl.getAttribute("data-target-index");
      if (tid === null || tid === "") return;
      applyTargetHighlight(card, tid);
    }, true);

    card.addEventListener("mouseleave", function () {
      clearTargetHighlight(card);
    }, true);

    return card;
  }

  function createReviewMediaItem(item) {
    if (item && item.type === "click_comparison" && (item.imageUrl || item.image_url) && Array.isArray(item.targets)) {
      if (window.ActraReviewClickMedia && typeof window.ActraReviewClickMedia.createClickComparisonReviewMediaItem === "function") {
        return window.ActraReviewClickMedia.createClickComparisonReviewMediaItem(item, {
          cardClassName: "s2-review-media-card s2-review-media-card--image s2-review-media-card--full w-full max-w-full",
          scopeSelectors: [".s2-review-answers", ".s2-inline-review-card"],
          wt: wt,
          createZoomButton: function (imgUrl, zoomTitle) {
            return createReviewImageZoomButton(function () {
              openSharedReviewImageLightbox(imgUrl, zoomTitle);
            });
          },
        });
      }
      return createClickComparisonReviewMediaItem(item);
    }
    if (item && item.type === "image_labeling_comparison" && item.imageUrl && Array.isArray(item.zones)) {
      const card = document.createElement("article");
      card.className = "s2-review-media-card s2-review-media-card--image s2-review-media-card--full w-full max-w-full";
      card.style.gridColumn = "1 / -1";
      card.style.width = "100%";

      const imgContainer = document.createElement("div");
      imgContainer.className = "relative w-full rounded-xl overflow-hidden bg-bg-main p-1 cursor-pointer select-none";
      imgContainer.style.minHeight = "200px";

      const image = document.createElement("img");
      image.className = "w-full h-auto block rounded-lg pointer-events-none select-none";
      image.src = item.imageUrl;
      imgContainer.appendChild(image);

      const overlayLayer = document.createElement("div");
      overlayLayer.className = "absolute inset-0 pointer-events-none";

      const isUser = Boolean(item.is_user);
      const zoneResults = item.zone_results || {};
      const userAnswers = item.user_answers || {};

      item.zones.forEach(function (zone, index) {
        if (!zone) return;
        const rect = resolveZoneRect(zone, index);

        const zid = String(zone.id || zone.zone_id || "");
        const zEntry = zoneResults[zid] || zoneResults[zone.id];
        const isCorrect = isUser ? (zEntry && (typeof zEntry === "object" ? zEntry.is_correct === true : zEntry === true)) : true;
        const assignedText = isUser
          ? (userAnswers[zid] || (zEntry && typeof zEntry === "object" && (zEntry.actual || zEntry.user_answer)) || "")
          : (zone.label || zone.expected || (zEntry && typeof zEntry === "object" && (zEntry.expected || zEntry.correct_answer)) || "");

        const isAnswerEmpty = !assignedText || String(assignedText).trim() === "" || String(assignedText).trim() === "?";
        const isTypo = isUser && zEntry && typeof zEntry === "object" && (zEntry.is_typo === true || zEntry.status === "typo");

        const zoneEl = document.createElement("div");
        zoneEl.className = "absolute border rounded-full flex items-center justify-center p-0.5 box-border pointer-events-auto transition-all shadow-sm select-none";
        zoneEl.style.left = `${rect.x}%`;
        zoneEl.style.top = `${rect.y}%`;
        zoneEl.style.width = `${rect.width || 16}%`;
        zoneEl.style.height = `${rect.height || 8}%`;
        zoneEl.style.minWidth = `${rect.width || 16}%`;
        zoneEl.style.minHeight = `${rect.height || 8}%`;
        zoneEl.style.WebkitFontSmoothing = "antialiased";
        zoneEl.setAttribute("data-s2-zone-id", zid);

        if (isCorrect) {
          zoneEl.style.borderColor = "#047857";
          zoneEl.style.backgroundColor = "#10b981";
          zoneEl.style.boxShadow = "0 1px 3px rgba(4, 120, 87, 0.5)";
        } else if (isTypo) {
          zoneEl.style.borderColor = "#b45309";
          zoneEl.style.backgroundColor = "#f59e0b";
          zoneEl.style.boxShadow = "0 1px 3px rgba(180, 83, 9, 0.5)";
        } else {
          zoneEl.style.borderColor = "#b91c1c";
          zoneEl.style.backgroundColor = "#ef4444";
          zoneEl.style.boxShadow = "0 1px 3px rgba(185, 28, 28, 0.5)";
        }

        const labelSpan = document.createElement("span");
        labelSpan.className = "text-center font-extrabold text-white text-xs leading-none max-w-full break-words select-none px-1 py-0.5 tracking-tight";
        labelSpan.style.textShadow = "0 1px 2px rgba(0, 0, 0, 0.35)";
        labelSpan.textContent = isAnswerEmpty ? "—" : assignedText;
        zoneEl.appendChild(labelSpan);

        if (isUser && !isCorrect) {
          const expectedText = (zEntry && typeof zEntry === "object" && zEntry.expected) || zone.label || "";
            zoneEl.title = isTypo
              ? wt('s2.zone_typo', 'Опечатка! Правильно: {expected}').replace('{expected}', expectedText)
              : wt('s2.zone_wrong', 'Неверно! Должно быть: {expected}').replace('{expected}', expectedText);
        }

        zoneEl.addEventListener("mouseenter", function () {
          const matching = document.querySelectorAll(`[data-s2-zone-id="${zid}"]`);
          matching.forEach(function (el) {
            el.style.transform = "scale(1.08)";
            el.style.zIndex = "50";
            el.style.boxShadow = "0 0 0 3px rgba(99, 102, 241, 0.6)";
          });
        });
        zoneEl.addEventListener("mouseleave", function () {
          const matching = document.querySelectorAll(`[data-s2-zone-id="${zid}"]`);
          matching.forEach(function (el) {
            el.style.transform = "";
            el.style.zIndex = "";
            el.style.boxShadow = "";
          });
        });

        overlayLayer.appendChild(zoneEl);
      });

      imgContainer.appendChild(overlayLayer);
      card.appendChild(imgContainer);

      return card;
    }

    const card = document.createElement("article");
    card.className = item && item.imageUrl
      ? "s2-review-media-card s2-review-media-card--image"
      : "s2-review-media-card s2-review-media-card--text";

    const titleTextRaw = item && item.text ? String(item.text).trim() : "";
    const fallbackText = item && item.fallbackLabel ? String(item.fallbackLabel).trim() : "";
    const titleText = item && item.imageUrl && isGenericOptionLabel(titleTextRaw)
      ? ""
      : titleTextRaw || (!item || item.imageUrl ? "" : fallbackText);

    if (item && item.imageUrl) {
      const thumb = document.createElement("div");
      thumb.className = "s2-review-media-thumb";
      thumb.setAttribute("role", "button");
      thumb.tabIndex = 0;
      thumb.setAttribute("aria-label", titleText || fallbackText || wt('s2.image_open_label', 'Open image'));

      const image = document.createElement("img");
      image.className = "s2-review-media-image";
      image.src = item.imageUrl;
      image.alt = titleText || fallbackText || wt('s2.image_answer_alt', 'Answer option');
      thumb.appendChild(image);

      const openPreview = function () {
        openSharedReviewImageLightbox(item.imageUrl, image.alt);
      };

      thumb.addEventListener("click", function () {
        openPreview();
      });
      thumb.addEventListener("keydown", function (event) {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        openPreview();
      });
      thumb.appendChild(createReviewImageZoomButton(openPreview));

      card.appendChild(thumb);
    }

    if (titleText) {
      const caption = document.createElement("p");
      caption.className = "s2-review-media-caption";
      caption.textContent = titleText;
      card.appendChild(caption);
    }

    return card;
  }

  function ensureImagePreview() {
    let backdrop = getById("image-preview-backdrop");
    if (backdrop) return backdrop;

    backdrop = document.createElement("div");
    backdrop.id = "image-preview-backdrop";
    backdrop.className = "s2-dialog-backdrop s2-image-preview hidden";
    backdrop.setAttribute("aria-hidden", "true");

    const panel = document.createElement("section");
    panel.className = "s2-image-preview-panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", "image-preview-title");

    const head = document.createElement("div");
    head.className = "s2-image-preview-head";

    const title = document.createElement("p");
    title.id = "image-preview-title";
    title.className = "s2-image-preview-title";
    title.textContent = wt('s2.image_preview_title', 'Image preview');

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.id = "image-preview-close-btn";
    closeBtn.className = "s2-dialog-close";
    closeBtn.setAttribute("aria-label", wt('s2.image_preview_close', 'Close preview'));
    closeBtn.textContent = "\u00D7";

    const body = document.createElement("div");
    body.className = "s2-image-preview-body";

    const image = document.createElement("img");
    image.id = "image-preview-image";
    image.className = "s2-image-preview-image";
    image.alt = "";

    body.appendChild(image);
    head.appendChild(title);
    head.appendChild(closeBtn);
    panel.appendChild(head);
    panel.appendChild(body);
    backdrop.appendChild(panel);
    document.body.appendChild(backdrop);

    backdrop.addEventListener("click", function (event) {
      if (event.target === backdrop) {
        closeImagePreview();
      }
    });

    closeBtn.addEventListener("click", function () {
      closeImagePreview();
    });

    return backdrop;
  }

  function openImagePreview(src, alt) {
    if (!src) return;
    ensureImagePreview();
    const image = getById("image-preview-image");
    const title = getById("image-preview-title");
    if (image) {
      image.src = src;
      image.alt = alt || wt('s2.image_alt_fallback', 'Answer image');
    }
    if (title) {
      title.textContent = alt || wt('s2.image_preview_title', 'Image preview');
    }
    state.imagePreviewOpen = true;
    setHidden("image-preview-backdrop", false);
  }

  function closeImagePreview() {
    const backdrop = getById("image-preview-backdrop");
    const image = getById("image-preview-image");
    state.imagePreviewOpen = false;
    if (!backdrop) return;
    setHidden(backdrop, true);
    if (image) {
      image.removeAttribute("src");
    }
  }

  function appendReviewAnswerContent(card, label, lines, items, toneClass) {
    const answerCard = document.createElement("div");
    answerCard.className = `s2-review-answer ${toneClass}`;

    const answerLabel = document.createElement("p");
    answerLabel.className = "s2-review-answer-label";
    answerLabel.textContent = label;
    answerCard.appendChild(answerLabel);

    const safeItems = Array.isArray(items) ? items.filter(Boolean) : [];
    const hasFullWidthItem = safeItems.some(function (it) {
      return it && (it.type === "image_labeling_comparison" || it.type === "click_comparison" || it.is_full_width);
    });

    if (safeItems.length) {
      const mediaGrid = document.createElement("div");
      mediaGrid.className = hasFullWidthItem
        ? "s2-review-media-grid s2-review-media-grid--full w-full"
        : "s2-review-media-grid";
      safeItems.forEach(function (item) {
        mediaGrid.appendChild(createReviewMediaItem(item));
      });
      answerCard.appendChild(mediaGrid);
    }

    if (!hasFullWidthItem) {
      filterReviewLinesForDisplay(lines, safeItems).forEach(function (line) {
        const answerCopy = document.createElement("p");
        answerCopy.className = "s2-review-answer-copy";
        answerCopy.textContent = line;
        answerCard.appendChild(answerCopy);
      });
    }

    card.appendChild(answerCard);
  }

  function createReviewEmptyState() {
    const empty = document.createElement("div");
    empty.className = "s2-review-empty";

    const hero = document.createElement("div");
    hero.className = "s2-review-empty-hero";

    const icon = document.createElement("span");
    icon.className = "material-symbols-outlined s2-review-empty-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "task_alt";

    const badge = document.createElement("div");
    badge.className = "s2-review-empty-badge";
    badge.textContent = wt('s2.no_errors_badge', 'Без ошибок');

    const title = document.createElement("p");
    title.className = "s2-review-empty-title";
    title.textContent = wt('s2.all_answers_accepted', 'Все ответы приняты');

    const rail = document.createElement("div");
    rail.className = "s2-review-empty-rail";

    const railFill = document.createElement("span");
    railFill.className = "s2-review-empty-rail-fill";
    rail.appendChild(railFill);

    const copy = document.createElement("p");
    copy.className = "s2-review-empty-copy";
    copy.textContent = wt('s2.clean_pass_copy', 'Точный проход без замечаний. Разбор ошибок не нужен.');

    hero.appendChild(icon);
    hero.appendChild(badge);
    empty.appendChild(hero);
    empty.appendChild(title);
    empty.appendChild(rail);
    empty.appendChild(copy);
    return empty;
  }

  function renderReviewInline(summary) {
    const container = getById("review-inline");
    const reviewBtn = getById("review-btn");
    if (!container) return;

    const reviewTasks = expandReviewTasks(summary.failedTasks || []);

    if (reviewBtn) {
      reviewBtn.textContent = state.reviewExpanded
        ? wt('s2.review_btn_collapse', 'Свернуть ошибки')
        : summary.failed > 0
          ? wt('s2.btn_view_errors', 'Посмотреть ошибки')
          : wt('s2.review_btn_none', 'Разбор не нужен');
      reviewBtn.setAttribute("aria-expanded", state.reviewExpanded && summary.failed > 0 ? "true" : "false");
      setHidden(reviewBtn, summary.failed === 0);
    }

    setHidden(container, summary.failed === 0);
    container.classList.toggle("is-open", summary.failed > 0 && state.reviewExpanded);
    container.setAttribute("aria-hidden", summary.failed === 0 || !state.reviewExpanded ? "true" : "false");

    if (summary.failed > 0 && !state.reviewExpanded && container.childElementCount > 0) {
      syncLayoutState(summary);
      return;
    }

    container.innerHTML = "";
    if (summary.failed === 0) {
      syncLayoutState(summary);
      return;
    }

    reviewTasks.forEach(function (task) {
      const card = document.createElement("div");
      card.className = "s2-inline-review-card";

      const title = document.createElement("div");
      title.className = "s2-dialog-item-title flex items-center justify-between gap-2 flex-wrap mb-2";

      const titleText = document.createElement("span");
      titleText.className = "font-bold text-xs uppercase tracking-wider text-text-tertiary";
      titleText.textContent = task.review && task.review.title ? task.review.title : task.name;
      title.appendChild(titleText);

      const diffBadge = document.createElement("span");
      diffBadge.className = "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/10 text-amber-600 border border-amber-500/20";
      diffBadge.textContent = wt('s2.meta_difficulty_val', 'Сложность {d}').replace('{d}', task.difficulty || 2);
      title.appendChild(diffBadge);

      card.appendChild(title);

      const fullTestEntries = task.review && task.review.kind === "full_test" && Array.isArray(task.review.entries)
        ? task.review.entries.filter(hasNormalizedReviewContent)
        : [];
      if (fullTestEntries.length) {
        fullTestEntries.forEach(function (entry) {
          const section = document.createElement("section");
          section.className = "s2-review-full-test-entry";
          appendInlineReviewContent(section, entry);
          card.appendChild(section);
        });
        container.appendChild(card);
        return;
      }

      const question = document.createElement("p");
      question.className = "s2-review-question";
      question.textContent = task.review && task.review.prompt ? task.review.prompt : task.prompt || task.name;
      card.appendChild(question);

      if (task.review && task.review.note) {
        const note = document.createElement("p");
        note.className = "s2-review-note";
        note.textContent = task.review.note;
        card.appendChild(note);
      }

      const answersWrap = document.createElement("div");
      const uClick = task.review && Array.isArray(task.review.userItems)
        ? task.review.userItems.find(function (it) { return it && it.type === "click_comparison" && (it.imageUrl || it.image_url); })
        : null;
      const rClick = task.review && Array.isArray(task.review.referenceItems)
        ? task.review.referenceItems.find(function (it) { return it && it.type === "click_comparison" && (it.imageUrl || it.image_url); })
        : null;
      if (
        (uClick || rClick) &&
        window.ActraReviewClickMedia &&
        typeof window.ActraReviewClickMedia.createUnifiedClickComparisonReviewMediaItem === "function"
      ) {
        answersWrap.className = "s2-review-answers s2-review-answers--unified";
        answersWrap.appendChild(
          window.ActraReviewClickMedia.createUnifiedClickComparisonReviewMediaItem(uClick, rClick, {
            cardClassName: "s2-review-media-card s2-review-media-card--image s2-review-media-card--full w-full max-w-full",
            scopeSelectors: [".s2-review-answers", ".s2-inline-review-card"],
            wt: wt,
            createZoomButton: function (imgUrl, zoomTitle) {
              return createReviewImageZoomButton(function () {
                openSharedReviewImageLightbox(imgUrl, zoomTitle);
              });
            },
          })
        );
      } else {
        answersWrap.className = "s2-review-answers";

        appendReviewAnswerContent(
          answersWrap,
          task.review && task.review.userLabel ? task.review.userLabel : wt('s2.user_label', 'Твоё решение'),
          task.review && Array.isArray(task.review.userLines) ? task.review.userLines : [],
          task.review && Array.isArray(task.review.userItems) ? task.review.userItems : [],
          "s2-review-answer--error"
        );

        appendReviewAnswerContent(
          answersWrap,
          task.review && task.review.referenceLabel ? task.review.referenceLabel : wt('s2.reference_label', 'Эталон'),
          task.review && Array.isArray(task.review.referenceLines) ? task.review.referenceLines : [],
          task.review && Array.isArray(task.review.referenceItems) ? task.review.referenceItems : [],
          "s2-review-answer--success"
        );
      }

      card.appendChild(answersWrap);

      container.appendChild(card);
    });

    syncLayoutState(summary);
  }

  function renderReviewDialog(summary) {
    const dialogTitle = getById("review-dialog-title");
    const subtitle = getById("review-dialog-subtitle");
    const body = getById("review-dialog-body");
    const reviewTasks = expandReviewTasks(summary.failedTasks || []);
    if (!subtitle || !body) return;
    if (dialogTitle) {
      dialogTitle.textContent = reviewTasks.length === 1
        ? reviewTasks[0].name
        : wt('s2.review_dialog_title', 'Что учесть перед следующим раундом');
    }
    subtitle.textContent = summary.failed
      ? wt('s2.review_subtitle_errors', 'Короткий снимок ошибки перед следующей итерацией.')
      : wt('s2.review_subtitle_no_errors', 'Критичных замечаний нет.');
    body.innerHTML = "";

    if (!summary.failedTasks.length) {
      const item = document.createElement("div");
      item.className = "s2-dialog-item";

      const title = document.createElement("p");
      title.className = "s2-dialog-item-title";
      title.textContent = wt('s2.all_tasks_accepted', 'Все задания приняты');

      const copy = document.createElement("p");
      copy.className = "s2-dialog-item-copy";
      copy.textContent = wt('s2.can_continue', 'Можно переходить дальше.');

      item.appendChild(title);
      item.appendChild(copy);
      body.appendChild(item);
      return;
    }

    summary.failedTasks.forEach(function (task) {
      const item = document.createElement("div");
      item.className = "s2-dialog-item s2-review-card";

      if (reviewTasks.length > 1) {
        const title = document.createElement("p");
        title.className = "s2-dialog-item-title";
        title.textContent = task.name;
        item.appendChild(title);
      }

      const question = document.createElement("p");
      question.className = "s2-review-question";
      question.textContent = task.prompt || wt('s2.prompt_not_available', 'Формулировка задания появится в полном разборе.');
      item.appendChild(question);

      const note = document.createElement("p");
      note.className = "s2-review-note";
      note.textContent = task.explanation
        ? compactText(task.explanation, 220)
        : wt('s2.error_note_fallback', 'Ошибка точечная: достаточно быстро свериться с ответом и идти дальше.');
      item.appendChild(note);

      const answers = document.createElement("div");
      answers.className = "s2-review-answers";

      const userAnswerCard = document.createElement("div");
      userAnswerCard.className = "s2-review-answer s2-review-answer--error";

      const userAnswerLabel = document.createElement("p");
      userAnswerLabel.className = "s2-review-answer-label";
      userAnswerLabel.textContent = wt('s2.your_answer_label', 'Твой ответ');

      const userAnswerCopy = document.createElement("p");
      userAnswerCopy.className = "s2-review-answer-copy";
      userAnswerCopy.textContent = task.userAnswer || wt('s2.answer_not_recorded', 'Ответ не был зафиксирован.');

      userAnswerCard.appendChild(userAnswerLabel);
      userAnswerCard.appendChild(userAnswerCopy);
      answers.appendChild(userAnswerCard);

      const correctAnswerCard = document.createElement("div");
      correctAnswerCard.className = "s2-review-answer s2-review-answer--success";

      const correctAnswerLabel = document.createElement("p");
      correctAnswerLabel.className = "s2-review-answer-label";
      correctAnswerLabel.textContent = wt('s2.correct_answer_label', 'Правильный ответ');

      const correctAnswerCopy = document.createElement("p");
      correctAnswerCopy.className = "s2-review-answer-copy";
      correctAnswerCopy.textContent = task.correctAnswer || wt('s2.correct_answer_not_available', 'Появится в полном разборе.');

      correctAnswerCard.appendChild(correctAnswerLabel);
      correctAnswerCard.appendChild(correctAnswerCopy);
      answers.appendChild(correctAnswerCard);

      item.appendChild(answers);
      body.appendChild(item);
    });
    return;

    subtitle.textContent = summary.failed
      ? wt('s2.review_subtitle_errors', 'Короткий снимок ошибки перед следующей итерацией.')
      : wt('s2.review_subtitle_no_errors', 'Критичных замечаний нет.');
    body.innerHTML = "";

    if (!summary.failedTasks.length) {
      const item = document.createElement("div");
      item.className = "s2-dialog-item";

      const title = document.createElement("p");
      title.className = "s2-dialog-item-title";
      title.textContent = wt('s2.all_tasks_accepted', 'Все задания приняты');

      const copy = document.createElement("p");
      copy.className = "s2-dialog-item-copy";
      copy.textContent = wt('s2.can_continue', 'Можно переходить дальше.');

      item.appendChild(title);
      item.appendChild(copy);
      body.appendChild(item);
      return;
    }

    summary.failedTasks.forEach(function (task) {
      const item = document.createElement("div");
      item.className = "s2-dialog-item";

      const title = document.createElement("p");
      title.className = "s2-dialog-item-title";
      title.textContent = task.name;

      if (task.explanation) {
        const copy = document.createElement("p");
        copy.className = "s2-dialog-item-copy";
        copy.textContent = compactText(task.explanation, 220);
        item.appendChild(copy);
      }

      if (task.userAnswer) {
        const copy = document.createElement("p");
        copy.className = "s2-dialog-item-copy";
        const label = document.createElement("strong");
        label.textContent = wt('s2.your_answer_label', 'Твой ответ') + ': ';
        copy.appendChild(label);
        copy.appendChild(document.createTextNode(compactText(task.userAnswer, 140)));
        item.appendChild(copy);
      }

      if (task.correctAnswer) {
        const copy = document.createElement("p");
        copy.className = "s2-dialog-item-copy";
        const label = document.createElement("strong");
        label.textContent = wt('s2.correct_answer_label', 'Правильный ответ') + ': ';
        copy.appendChild(label);
        copy.appendChild(document.createTextNode(compactText(task.correctAnswer, 140)));
        item.appendChild(copy);
      }

      item.prepend(title);
      body.appendChild(item);
    });
  }

  function openDialog(kind) {
    if (kind === "details") {
      state.detailsOpen = true;
      setHidden("details-dialog-backdrop", false);
      return;
    }
    if (kind === "review") {
      state.reviewOpen = true;
      setHidden("review-dialog-backdrop", false);
      return;
    }
    if (kind === "problem") {
      state.problemOpen = true;
      setHidden("problem-dialog-backdrop", false);
    }
  }

  function closeDialog(kind) {
    if (kind === "details") {
      state.detailsOpen = false;
      setHidden("details-dialog-backdrop", true);
      return;
    }
    if (kind === "review") {
      state.reviewOpen = false;
      setHidden("review-dialog-backdrop", true);
      return;
    }
    if (kind === "problem") {
      state.problemOpen = false;
      setHidden("problem-dialog-backdrop", true);
    }
  }

  function closeMenu() {
    state.menuOpen = false;
    setHidden("toolbar-menu-panel", true);
    const btn = getById("toolbar-menu-btn");
    if (btn) btn.setAttribute("aria-expanded", "false");
  }

  function toggleMenu() {
    state.menuOpen = !state.menuOpen;
    setHidden("toolbar-menu-panel", !state.menuOpen);
    const btn = getById("toolbar-menu-btn");
    if (btn) btn.setAttribute("aria-expanded", state.menuOpen ? "true" : "false");
  }

  async function handleContinue() {
    if (!state.sessionId || state.isNavigating) return;
    state.isNavigating = true;

    if (state.hasNextIteration) {
      try {
        const nextResp = await root.fetch(`/api/session/${encodeURIComponent(state.sessionId)}/task/next`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        });
        if (nextResp && typeof nextResp.json === "function") {
          const nextPayload = await nextResp.json().catch(function () {
            return null;
          });
          if (nextResp.ok && nextPayload && nextPayload.ok === true && nextPayload.task && root.sessionStorage) {
            try {
              root.sessionStorage.setItem(
                `actra_s1_prefetched_task_v1:${state.sessionId}`,
                JSON.stringify({
                  ts: Date.now(),
                  sessionId: String(state.sessionId),
                  payload: { ok: true, paused: false, task: nextPayload.task },
                })
              );
            } catch (_) {
              // ignore storage errors
            }
          }
        }
      } catch (err) {
        console.error("[S2] Failed to advance to next task/iteration:", err);
      }
      navigateTo(`/session/${encodeURIComponent(state.sessionId)}`);
      return;
    }

    navigateTo(`/session/${encodeURIComponent(state.sessionId)}/results`);
  }

  function navigateTo(url) {
    if (!url) return;
    state.skipUnloadPause = true;
    if (typeof root.navigateWithTransition === "function") {
      root.navigateWithTransition(url);
      return;
    }
    root.location.href = url;
  }

  const S2_PENDING_UNLOAD_PAUSE_PREFIX = "s2_pending_unload_pause_v1:";
  const S2_PENDING_UNLOAD_PAUSE_MAX_AGE_MS = 15000;

  function buildS2ResumeTarget() {
    if (!state.sessionId || state.iteration == null) return null;
    return {
      screen_type: "iteration_results",
      iteration_number: state.iteration,
      url: `/session/${encodeURIComponent(state.sessionId)}/iteration/${encodeURIComponent(String(state.iteration))}`,
    };
  }

  function rememberS2PendingUnloadPause(sessionId) {
    if (!sessionId || !root.sessionStorage) return;
    try {
      root.sessionStorage.setItem(
        `${S2_PENDING_UNLOAD_PAUSE_PREFIX}${String(sessionId).trim()}`,
        JSON.stringify({
          timestamp: Date.now(),
          path: String((root.location && root.location.pathname) || ""),
        })
      );
    } catch (_) {
      // best-effort
    }
  }

  function consumeS2PendingUnloadPause(sessionId) {
    if (!sessionId || !root.sessionStorage) return false;
    const key = `${S2_PENDING_UNLOAD_PAUSE_PREFIX}${String(sessionId).trim()}`;
    let raw = null;
    try {
      raw = root.sessionStorage.getItem(key);
      root.sessionStorage.removeItem(key);
    } catch (_) {
      return false;
    }
    if (!raw) return false;
    try {
      const parsed = JSON.parse(raw);
      const ts = Number(parsed && parsed.timestamp);
      const ageMs = Date.now() - ts;
      if (!Number.isFinite(ts) || ageMs < 0 || ageMs > S2_PENDING_UNLOAD_PAUSE_MAX_AGE_MS) {
        return false;
      }
      const savedPath = String((parsed && parsed.path) || "").trim();
      const currentPath = String((root.location && root.location.pathname) || "").trim();
      if (savedPath && currentPath && savedPath !== currentPath) {
        return false;
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  function sendS2UnloadPauseBeacon() {
    if (
      !state.sessionId ||
      state.skipUnloadPause ||
      state.unloadPauseDispatched ||
      state.hasNextIteration === false
    ) {
      return false;
    }
    state.unloadPauseDispatched = true;

    const pauseUrl = `/api/session/${encodeURIComponent(state.sessionId)}/pause`;
    const payload = {
      pause_source: "unload_beacon",
      client_ts: Date.now(),
    };
    const resumeTarget = buildS2ResumeTarget();
    if (resumeTarget) {
      payload.resume_target = resumeTarget;
    }
    if (state.currentUserId) {
      payload.user_id = state.currentUserId;
    }
    const bodyStr = JSON.stringify(payload);

    let sent = false;
    try {
      if (root.navigator && typeof root.navigator.sendBeacon === "function") {
        const blob = typeof Blob !== "undefined"
          ? new Blob([bodyStr], { type: "application/json" })
          : bodyStr;
        sent = root.navigator.sendBeacon(pauseUrl, blob) === true;
      }
    } catch (_) {
      sent = false;
    }

    if (!sent && typeof root.fetch === "function") {
      try {
        root.fetch(pauseUrl, {
          method: "POST",
          credentials: "same-origin",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: bodyStr,
        }).catch(function () {});
        sent = true;
      } catch (_) {
        sent = false;
      }
    }

    if (sent) {
      rememberS2PendingUnloadPause(state.sessionId);
    }
    return sent;
  }

  function bindS2UnloadLifecycle() {
    if (state.unloadLifecycleBound) return;
    state.unloadLifecycleBound = true;
    root.addEventListener("beforeunload", sendS2UnloadPauseBeacon);
    root.addEventListener("pagehide", sendS2UnloadPauseBeacon);
    root.addEventListener("pageshow", function () {
      state.unloadPauseDispatched = false;
      state.skipUnloadPause = false;
    });
  }

  async function restoreS2SameTabReloadPause() {
    if (!state.sessionId) return;
    if (!consumeS2PendingUnloadPause(state.sessionId)) return;
    try {
      const userId = await resolveCurrentUserId(false);
      await root.fetch(`/api/session/${encodeURIComponent(state.sessionId)}/resume`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          userId
            ? { user_id: userId, source: "s2_reload_restore" }
            : { source: "s2_reload_restore" }
        ),
      });
    } catch (_) {
      // best-effort
    }
  }

  function showToast(message, variant, duration) {
    if (root.NotificationUI && typeof root.NotificationUI.toast === "function") {
      root.NotificationUI.toast(message, variant || "info", duration || 3200);
    }
  }

  function showConfirm(options) {
    if (root.NotificationUI && typeof root.NotificationUI.confirm === "function") {
      return root.NotificationUI.confirm(options || {});
    }
    return Promise.resolve(root.confirm(String((options && options.message) || "")));
  }

  async function resolveCurrentUserId(forceRefresh) {
    if (!forceRefresh && state.currentUserId) {
      return state.currentUserId;
    }
    if (!forceRefresh && state.currentUserPromise) {
      return state.currentUserPromise;
    }

    state.currentUserPromise = (async function () {
      try {
        const response = await root.fetch("/api/users/current", { credentials: "same-origin" });
        const payload = await response.json().catch(function () {
          return {};
        });
        const userId = String((payload && payload.user && payload.user.user_id) || "").trim();
        state.currentUserId = userId || null;
        return state.currentUserId;
      } catch (_) {
        return state.currentUserId;
      } finally {
        state.currentUserPromise = null;
      }
    })();

    return state.currentUserPromise;
  }

  async function pauseAndReturnToComplexes() {
    if (!state.sessionId) {
      navigateTo("/complexes");
      return;
    }

    try {
      const userId = await resolveCurrentUserId(false);
      const resumeTarget =
        state.sessionId && state.iteration != null
          ? {
              screen_type: "iteration_results",
              iteration_number: state.iteration,
              url: `/session/${encodeURIComponent(state.sessionId)}/iteration/${encodeURIComponent(String(state.iteration))}`,
            }
          : null;
      const response = await root.fetch(`/api/session/${encodeURIComponent(state.sessionId)}/pause`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          userId
            ? (resumeTarget ? { user_id: userId, resume_target: resumeTarget } : { user_id: userId })
            : (resumeTarget ? { resume_target: resumeTarget } : {})
        ),
      });

      if (!response.ok) {
        showToast(wt('s2.pause_failed', 'Не удалось поставить сессию на паузу.'), "error");
        return;
      }

      navigateTo("/complexes");
    } catch (_) {
      showToast(wt('s2.pause_failed', 'Не удалось поставить сессию на паузу.'), "error");
    }
  }

  async function cancelComplex() {
    if (!state.sessionId) return;

    const confirmed = await showConfirm({
      title: wt('s2.cancel_title', 'Завершить комплекс?'),
      message: wt('s2.cancel_message', 'Сессия закроется, а комплекс завершится досрочно. Продолжить?'),
      confirmText: wt('s2.cancel_confirm', 'Завершить'),
      cancelText: wt('s2.cancel_cancel', 'Отмена'),
      variant: "error",
    });

    if (!confirmed) return;

    try {
      const userId = await resolveCurrentUserId(false);
      const response = await root.fetch(`/api/session/${encodeURIComponent(state.sessionId)}/cancel`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(userId ? { user_id: userId } : {}),
      });

      const payload = await response.json().catch(function () {
        return null;
      });

      if (!response.ok || (payload && payload.ok === false)) {
        showToast(wt('s2.cancel_failed', 'Не удалось завершить комплекс.'), "error");
        return;
      }

      navigateTo("/complexes");
    } catch (_) {
      showToast(wt('s2.cancel_failed', 'Не удалось завершить комплекс.'), "error");
    }
  }

  function renderIterationResults(data, options) {
    const skipEnrich = !!(options && options.skipEnrich);
    const hasFailedTasks = Array.isArray(data && data.iteration_results) && data.iteration_results.some(function (task) {
      return !(task && task.success);
    });
    const rawFailedTaskNames = (Array.isArray(data && data.iteration_results) ? data.iteration_results : [])
      .filter(function (task) {
        return !(task && task.success);
      })
      .map(function (task, index) {
        const source = isObject(task) ? task : {};
        const review = isObject(source.review) ? source.review : {};
        const details = isObject(source.details) ? source.details : {};
        const meta = isObject(source.meta) ? source.meta : {};
        return humanLabel(
          source.task_name ||
            source.taskName ||
            review.title ||
            meta.name ||
            meta.title ||
            source.name ||
            source.title ||
            details.name ||
            details.title,
          wt('s2.task_number', 'Задание {n}').replace('{n}', index + 1),
          96
        );
      })
      .filter(Boolean)
      .join(", ");
    if (rawFailedTaskNames) {
      setText("trigger-tasks-list", rawFailedTaskNames);
    }

    const summary = normalizeIterationResults(data);
    state.sessionId = summary.sessionId || state.sessionId;
    state.iteration = summary.iteration;
    state.hasNextIteration = summary.hasNextIteration;
    state.reviewExpanded = false;
    state.latestSummary = summary;

    renderSummary(summary);
    renderDetailsDialog(summary);
    renderReviewDialog(summary);
    renderProblemPreview(summary);
    updateIterationNextStepGuidance();
    if (
      !skipEnrich &&
      state.sessionId &&
      hasFailedTasks &&
      (!rawFailedTaskNames || /^(Задание|Завдання|Task) \d+(,\s*(Задание|Завдання|Task) \d+)*$/.test(rawFailedTaskNames))
    ) {
      const query = new URLSearchParams();
      if (summary.iteration) {
        query.set("iteration", String(summary.iteration));
      }
      const requestUrl = `/api/session/${encodeURIComponent(state.sessionId)}/iteration-results${query.toString() ? `?${query.toString()}` : ""}`;
      root.fetch(requestUrl, { credentials: "same-origin" })
        .then(function (response) {
          return response.json().catch(function () {
            return null;
          });
        })
        .then(function (payload) {
          if (payload && payload.ok) {
            const enrichedSummary = normalizeIterationResults(payload.results || payload);
            state.latestSummary = enrichedSummary;
            renderProblemPreview(enrichedSummary);
          }
        })
        .catch(function () {});
    }

    const continueLabel = summary.hasNextIteration ? wt('s2.continue_btn_label', 'К следующей итерации') : wt('s2.finish_btn_label', 'К итогам комплекса');
    setText("continue-btn-label", continueLabel);
    const continueCard = getById("continue-btn");
    if (continueCard) {
      continueCard.setAttribute("aria-label", continueLabel);
    }
    setHidden("toolbar-menu-wrap", !summary.hasNextIteration);
    if (!summary.hasNextIteration) {
      closeMenu();
    }
  }

  async function loadIterationResults() {
    if (!state.sessionId) {
      return null;
    }

    if (root.sessionStorage && state.iteration != null) {
      try {
        const cacheKey = `actra_s2_prefetched_results_v1:${state.sessionId}:${state.iteration}`;
        const rawCache = root.sessionStorage.getItem(cacheKey);
        if (rawCache) {
          root.sessionStorage.removeItem(cacheKey);
          const parsed = JSON.parse(rawCache);
          if (
            parsed &&
            isObject(parsed.results) &&
            (!parsed.ts || (Date.now() - Number(parsed.ts)) <= 15000)
          ) {
            renderIterationResults(parsed.results, { skipEnrich: true });
            return parsed.results;
          }
        }
      } catch (_) {
        // fallback to network fetch
      }
    }

    try {
      const query = new URLSearchParams();
      if (state.iteration != null) {
        query.set("iteration", String(state.iteration));
      }
      const requestUrl = `/api/session/${encodeURIComponent(state.sessionId)}/iteration-results${query.toString() ? `?${query.toString()}` : ""}`;
      const response = await root.fetch(requestUrl, { credentials: "same-origin" });
      const payload = await response.json().catch(function () {
        return null;
      });

      if (!response.ok || !payload || payload.ok === false || !isObject(payload.results)) {
        showToast(wt('s2.load_failed', 'Не удалось загрузить результаты итерации.'), "error");
        return null;
      }

      renderIterationResults(payload.results, { skipEnrich: true });
      return payload.results;
    } catch (_) {
      showToast(wt('s2.load_failed', 'Не удалось загрузить результаты итерации.'), "error");
      return null;
    }
  }

  function getSessionAndIterationFromLocation() {
    const pathname = String((root.location && root.location.pathname) || "");
    const match = pathname.match(/\/(?:ui\/)?session\/([^/]+)\/iteration\/([^/?#]+)/i);
    if (!match) {
      return { sessionId: null, iteration: null };
    }
    return {
      sessionId: decodeURIComponent(match[1]),
      iteration: toNumberOrNull(decodeURIComponent(match[2])),
    };
  }

  function bindStaticEventHandlers() {
    const detailsBtn = getById("details-btn");
    const continueBtn = getById("continue-btn");
    const reviewBtn = getById("review-btn");
    const pauseInlineBtn = getById("pause-btn-inline");
    const finishInlineBtn = getById("finish-complex-btn-inline");
    const menuBtn = getById("toolbar-menu-btn");
    const menuWrap = getById("toolbar-menu-wrap");
    const pauseBtn = getById("pause-btn");
    const finishBtn = getById("finish-complex-btn");
    const reviewConfirmBtn = getById("review-dialog-confirm-btn");

    if (detailsBtn) {
      detailsBtn.addEventListener("click", function () {
        closeMenu();
        openDialog("details");
      });
    }

    if (continueBtn) {
      continueBtn.addEventListener("click", function () {
        closeMenu();
        document.body.classList.remove("review-open");
        handleContinue();
      });
      continueBtn.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          closeMenu();
          document.body.classList.remove("review-open");
          handleContinue();
        }
      });
    }

    if (reviewBtn) {
      reviewBtn.addEventListener("click", function () {
        closeMenu();
        state.reviewExpanded = !state.reviewExpanded;
        document.body.classList.toggle("review-open", state.reviewExpanded);
        if (state.latestSummary) {
          renderReviewInline(state.latestSummary);
        }
        if (state.reviewExpanded) {
          setTimeout(function () {
            var inlineReview = getById("review-inline");
            if (inlineReview && typeof inlineReview.getBoundingClientRect === "function") {
              var rect = inlineReview.getBoundingClientRect();
              var viewportH = root.innerHeight || 720;
              if (rect.top > viewportH - 96) {
                inlineReview.scrollIntoView({ behavior: "smooth", block: "start" });
              }
            }
          }, 60);
        }
      });
    }

    if (menuBtn) {
      menuBtn.addEventListener("click", function (event) {
        event.stopPropagation();
        toggleMenu();
      });
    }

    if (pauseBtn) {
      pauseBtn.addEventListener("click", function () {
        closeMenu();
        pauseAndReturnToComplexes();
      });
    }

    if (pauseInlineBtn) {
      pauseInlineBtn.addEventListener("click", function () {
        closeMenu();
        pauseAndReturnToComplexes();
      });
    }

    if (finishBtn) {
      finishBtn.addEventListener("click", function () {
        closeMenu();
        cancelComplex();
      });
    }

    if (finishInlineBtn) {
      finishInlineBtn.addEventListener("click", function () {
        closeMenu();
        cancelComplex();
      });
    }

    const toComplexListBtn = getById("to-complex-list-btn");
    const openProblemDialogBtn = getById("open-problem-dialog-btn");

    if (toComplexListBtn) {
      toComplexListBtn.addEventListener("click", function () {
        closeMenu();
        pauseAndReturnToComplexes();
      });
    }

    if (openProblemDialogBtn) {
      openProblemDialogBtn.addEventListener("click", function () {
        closeMenu();
        if (state.latestSummary) {
          renderProblemDialog(state.latestSummary);
        }
        openDialog("problem");
      });
    }

    ["details", "problem"].forEach(function (kind) {
      const backdrop = getById(`${kind}-dialog-backdrop`);
      const closeBtn = getById(`${kind}-dialog-close-btn`);
      if (backdrop) {
        backdrop.addEventListener("click", function (event) {
          if (event.target === backdrop) {
            closeDialog(kind);
          }
        });
      }
      if (closeBtn) {
        closeBtn.addEventListener("click", function () {
          closeDialog(kind);
        });
      }
    });

    if (reviewConfirmBtn) {
      reviewConfirmBtn.addEventListener("click", function () {
        closeDialog("review");
      });
    }

    document.addEventListener("click", function (event) {
      if (state.menuOpen && menuWrap && !menuWrap.contains(event.target)) {
        closeMenu();
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        if (state.imagePreviewOpen) {
          closeImagePreview();
          return;
        }
        if (state.menuOpen) {
          closeMenu();
          return;
        }
        if (state.reviewOpen) {
          closeDialog("review");
          return;
        }
        if (state.detailsOpen) {
          closeDialog("details");
          return;
        }
        if (state.problemOpen) {
          closeDialog("problem");
        }
      }
    });

  }

  function updateIterationNextStepGuidance() {
    const continueLabel = state.hasNextIteration
      ? wt('s2.continue_btn_label', 'К следующей итерации')
      : wt('s2.finish_btn_label', 'К итогам комплекса');

    const continueBtnLabel = getById("continue-btn-label");
    if (continueBtnLabel) {
      continueBtnLabel.textContent = continueLabel;
    }
    const continueBtn = getById("continue-btn");
    if (continueBtn) {
      continueBtn.setAttribute("aria-label", continueLabel);
    }

    const pauseBtnLabel = document.querySelector("#to-complex-list-btn .truncate");
    if (pauseBtnLabel) {
      pauseBtnLabel.textContent = wt('s2.pause_btn_label', 'Сделать паузу');
    }

    const pauseCard = getById("to-complex-list-btn");
    if (pauseCard) {
      setHidden("to-complex-list-btn", !state.hasNextIteration);
    }
  }

  function renderProblemPreview(summary) {
    const listEl = getById("trigger-tasks-list");
    const previewNoteEl = getById("problem-preview-note");
    const emptyStateEl = getById("problem-empty-state");
    const failedStateEl = getById("problem-failed-state");
    const openBtnEl = getById("open-problem-dialog-btn");

    if (!listEl) return;
    listEl.innerHTML = "";

    const failedTasks = summary.failedTasks || [];
    const N = failedTasks.length;

    if (N === 0) {
      if (emptyStateEl) emptyStateEl.classList.remove("hidden");
      if (failedStateEl) failedStateEl.classList.add("hidden");
      if (openBtnEl) openBtnEl.classList.add("hidden");
      if (previewNoteEl) previewNoteEl.textContent = "";
      return;
    }

    if (emptyStateEl) emptyStateEl.classList.add("hidden");
    if (failedStateEl) failedStateEl.classList.remove("hidden");
    if (openBtnEl) openBtnEl.classList.remove("hidden");

    const previewCount = Math.min(3, N);
    for (let i = 0; i < previewCount; i++) {
      const task = failedTasks[i];
      const li = document.createElement("li");
      li.className = "s2-dialog-item";

      const title = document.createElement("p");
      title.className = "s2-dialog-item-title";
      title.textContent = task.name;

      const copy = document.createElement("p");
      copy.className = "s2-dialog-item-copy";
      copy.textContent = task.explanation
        ? compactText(task.explanation, 180)
        : wt('s2.task_error_hint', 'Есть ошибка, к которой стоит вернуться перед следующим раундом.');

      li.appendChild(title);
      li.appendChild(copy);
      listEl.appendChild(li);
    }

    if (previewNoteEl) {
      if (N > 3) {
        previewNoteEl.textContent = wt('s2.errors_shown_of', 'Показаны 3 из {n} ошибок').replace('{n}', N);
      } else {
        previewNoteEl.textContent = "";
      }
    }
  }

  function renderProblemDialog(summary) {
    const listEl = getById("problem-dialog-list");
    if (!listEl) return;
    listEl.innerHTML = "";

    const failedTasks = summary.failedTasks || [];
    failedTasks.forEach(function (task) {
      const li = document.createElement("li");
      li.className = "s2-dialog-item";

      const title = document.createElement("p");
      title.className = "s2-dialog-item-title";
      title.textContent = task.name;

      const copy = document.createElement("p");
      copy.className = "s2-dialog-item-copy";
      copy.textContent = task.explanation
        ? compactText(task.explanation, 180)
        : wt('s2.task_error_hint', 'Есть ошибка, к которой стоит вернуться перед следующим раундом.');

      li.appendChild(title);
      li.appendChild(copy);

      const isToggled = Boolean(state.toggledProblems[task.key]);
      const toggleBtn = document.createElement("button");
      toggleBtn.className = "s2-answer-toggle s2-btn s2-ghost-btn mt-2";
      toggleBtn.type = "button";
      toggleBtn.textContent = isToggled
        ? wt('s2.hide_answer', 'Скрыть')
        : wt('s2.show_answer', 'Показать');

      toggleBtn.addEventListener("click", function () {
        state.toggledProblems[task.key] = !isToggled;
        renderProblemDialog(summary);
      });
      li.appendChild(toggleBtn);

      if (isToggled) {
        const detailDiv = document.createElement("div");
        detailDiv.className = "s2-answer-detail mt-2 p-3 bg-bg-surface-neutral-subtle rounded-md border border-border-subtle";

        const correctLabel = document.createElement("strong");
        correctLabel.textContent = wt('s2.correct_answer_label', 'Правильный ответ: ');

        const correctVal = document.createElement("span");
        correctVal.textContent = task.correctAnswer || "—";

        detailDiv.appendChild(correctLabel);
        detailDiv.appendChild(correctVal);

        if (task.userAnswer) {
          const userBlock = document.createElement("div");
          userBlock.className = "mt-1 text-sm text-text-secondary";

          const userLabel = document.createElement("strong");
          userLabel.textContent = wt('s2.user_answer_label', 'Ваш ответ: ');

          const userVal = document.createElement("span");
          userVal.textContent = task.userAnswer;

          userBlock.appendChild(userLabel);
          userBlock.appendChild(userVal);
          detailDiv.appendChild(userBlock);
        }

        li.appendChild(detailDiv);
      }

      listEl.appendChild(li);
    });
  }

  function init() {
    if (state.initialized) return;
    state.initialized = true;

    const sessionInfo = getSessionAndIterationFromLocation();
    state.sessionId = sessionInfo.sessionId;
    state.iteration = sessionInfo.iteration;
    state.skipUnloadPause = false;
    state.unloadPauseDispatched = false;

    bindStaticEventHandlers();
    bindS2UnloadLifecycle();
    void resolveCurrentUserId(false);
    void restoreS2SameTabReloadPause();
    loadIterationResults();
  }

  root.S2Page = {
    state,
    formatDuration,
    computeDurationSecondsFromTimestamps,
    normalizeIterationResults,
    renderIterationResults,
    loadIterationResults,
    updateIterationNextStepGuidance,
    init,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
}(typeof self !== "undefined" ? self : this));
