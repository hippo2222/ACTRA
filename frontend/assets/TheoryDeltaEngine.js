/**
 * ACTRA — TheoryDeltaEngine (Single Source of Truth for TheoryDelta v2)
 *
 * Replaces duplicated Delta parsers/renderers across:
 *   - Theory_Editor.html / theory_editor.js
 *   - Theory_Center.html / theory_center.js
 *   - Complexes/create.html
 *   - Complexes/index.html / complexes.js
 *   - Catalog/index.html / catalog.js
 *   - S1/index.html / main.js
 */
(function (global) {
  "use strict";

  const EMPTY_DELTA = Object.freeze({ ops: [{ insert: "\n" }] });
  const MAX_TABLE_COLS = 20;
  const MAX_TABLE_ROWS = 150;
  const CALLOUT_KINDS = ["note", "tip", "important", "warning", "caution"];
  const CODE_LANGUAGES = [
    "", "python", "javascript", "typescript", "html", "css", "sql", "json", "bash", "latex", "markdown", "yaml", "c", "cpp", "java", "go", "rust",
  ];
  const SAFE_COLOR_RE = /^(?:#[0-9a-fA-F]{3,8}|(?:rgba?|hsla?)\(\s*[\d.%\s,/+-]+\)|var\(--[a-zA-Z0-9_-]+\)|[a-zA-Z]{3,32})$/;
  const SAFE_SIZE_RE = /^(?:small|large|huge|\d+(?:\.\d+)?(?:px|rem|em|%))$/i;

  function wt(key, fallback, params) {
    if (global.i18n && typeof global.i18n.t === "function") {
      const val = global.i18n.t(key, params || undefined);
      if (val && val !== key) return val;
    }
    let out = String(fallback != null ? fallback : key);
    if (params && typeof params === "object") {
      Object.keys(params).forEach((k) => {
        out = out.replace(new RegExp(`\\{${k}\\}`, "g"), String(params[k]));
      });
    }
    return out;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeLinkUrl(raw) {
    const vv = String(raw || "").trim();
    if (!vv) return "";
    const compact = vv.replace(/[\x00-\x20]+/g, "").toLowerCase();
    if (
      compact.startsWith("javascript:") ||
      compact.startsWith("data:") ||
      compact.startsWith("vbscript:") ||
      compact.startsWith("file:")
    ) {
      return "";
    }
    if (vv.startsWith("#")) return vv;
    if (compact.startsWith("https://") || compact.startsWith("http://") || compact.startsWith("mailto:")) {
      return vv;
    }
    return "";
  }

  function sanitizeColor(raw) {
    const vv = String(raw || "").trim();
    if (!vv || vv.length > 80) return "";
    return SAFE_COLOR_RE.test(vv) ? vv : "";
  }

  function sanitizeSize(raw) {
    const vv = String(raw || "").trim();
    if (!vv) return "";
    if (vv === "small") return "0.82em";
    if (vv === "large") return "1.25em";
    if (vv === "huge") return "1.6em";
    return SAFE_SIZE_RE.test(vv) ? vv : "";
  }

  function isHostedAssetRef(value) {
    return typeof value === "string" && value.startsWith("/api/assets/");
  }

  function normalizeImageRef(raw) {
    if (!raw || typeof raw !== "string") return "";
    let value = raw.trim();
    if (!value) return "";
    if (value.startsWith("/api/assets/")) return value;
    if (value.startsWith("/api/local-image?")) {
      try {
        const parsed = new URL(value, global.location ? global.location.origin : "http://localhost");
        const assetId = String(parsed.searchParams.get("asset_id") || "").trim();
        if (assetId && !assetId.split("/").includes("..")) {
          return `/api/assets/${encodeURIComponent(assetId)}/content`;
        }
        const pathParam = String(parsed.searchParams.get("path") || "").trim();
        if (!pathParam) return "";
        value = pathParam;
      } catch (_e) {
        return "";
      }
    }
    const lower = value.toLowerCase();
    if (lower.startsWith("javascript:") || lower.startsWith("vbscript:")) return "";
    if (lower.startsWith("data:") || lower.startsWith("blob:") || lower.startsWith("http://") || lower.startsWith("https://") || value.startsWith("/")) {
      return value;
    }
    return `/api/local-image?path=${encodeURIComponent(value)}`;
  }

  function storageImageRef(raw) {
    if (!raw || typeof raw !== "string") return "";
    let value = raw.trim();
    if (!value) return "";
    if (value.startsWith("/api/assets/")) return value;
    if (value.startsWith("/api/local-image?")) {
      try {
        const parsed = new URL(value, global.location ? global.location.origin : "http://localhost");
        const assetId = String(parsed.searchParams.get("asset_id") || "").trim();
        if (assetId) return `/api/assets/${assetId}/content`;
        const p = String(parsed.searchParams.get("path") || "").trim();
        return p.replace(/\\/g, "/").replace(/^\/+/, "");
      } catch (_e) {
        return "";
      }
    }
    if (value.toLowerCase().startsWith("data:")) return value;
    return value.replace(/\\/g, "/");
  }

  function getImageAttributes(attrs) {
    const out = {};
    if (!attrs || typeof attrs !== "object") return out;
    const width = String(attrs.width || "").trim();
    if (width) out.width = width;
    const align = String(attrs.align || "").trim();
    if (["left", "center", "right"].includes(align)) out.align = align;
    const rotate = String(attrs.rotate || "").trim();
    if (["90", "180", "270"].includes(rotate)) out.rotate = rotate;
    const fl = String(attrs.float || "").trim();
    if (["left", "right"].includes(fl)) out.float = fl;
    const flip = String(attrs.flip || "").trim();
    if (flip === "horizontal") out.flip = flip;
    return out;
  }

  function getLineAttributes(rawAttrs) {
    const out = {};
    const attrs = rawAttrs && typeof rawAttrs === "object" ? rawAttrs : {};
    if (["ordered", "bullet", "check", "checked", "unchecked"].includes(attrs.list)) {
      out.list = attrs.list;
    }
    const indentNum = Number(attrs.indent);
    if (Number.isInteger(indentNum) && indentNum >= 1 && indentNum <= 4) {
      out.indent = indentNum;
    }
    if (attrs.blockquote === true) out.blockquote = true;
    const header = Number(attrs.header);
    if (Number.isInteger(header) && header >= 1 && header <= 6) {
      out.header = header;
    }
    if (["left", "center", "right", "justify"].includes(attrs.align)) {
      out.align = attrs.align;
    }
    return out;
  }

  function getCalloutMeta(kind) {
    const norm = CALLOUT_KINDS.includes(kind) ? kind : "note";
    const map = {
      note: { icon: "info", label: wt("te.callout_note", "Примечание") },
      tip: { icon: "lightbulb", label: wt("te.callout_tip", "Совет") },
      important: { icon: "priority_high", label: wt("te.callout_important", "Важно") },
      warning: { icon: "warning", label: wt("te.callout_warning", "Предупреждение") },
      caution: { icon: "error", label: wt("te.callout_caution", "Осторожно") },
    };
    return map[norm];
  }

  function renderInline(text, attributes) {
    if (!text) return "";
    const attrs = attributes && typeof attributes === "object" ? attributes : {};
    const hasFormatting = Boolean(
      attrs.bold || attrs.italic || attrs.underline || attrs.strike || attrs.code ||
      attrs.color || attrs.background || attrs.size || attrs.link
    );
    const fmtText = (s) => escapeHtml(s).replace(/\u00A0/g, "&nbsp;").replace(/\r/g, "<br>");
    if (!hasFormatting) return fmtText(text);

    const match = String(text).match(/^(\s*)([\s\S]*?)(\s*)$/);
    const leading = match ? match[1] : "";
    const core = match ? match[2] : text;
    const trailing = match ? match[3] : "";
    if (!core) return fmtText(text);

    let html = fmtText(core);
    if (attrs.code) html = `<code class="theory-inline-code">${html}</code>`;
    if (attrs.bold) html = `<strong>${html}</strong>`;
    if (attrs.italic) html = `<em>${html}</em>`;
    if (attrs.underline) html = `<u>${html}</u>`;
    if (attrs.strike) html = `<s>${html}</s>`;

    const styles = [];
    const safeColor = sanitizeColor(attrs.color);
    const safeBg = sanitizeColor(attrs.background);
    const safeSize = sanitizeSize(attrs.size);
    if (safeColor) styles.push(`color:${escapeHtml(safeColor)}`);
    if (safeBg) styles.push(`background-color:${escapeHtml(safeBg)}`);
    if (safeSize) styles.push(`font-size:${escapeHtml(safeSize)}`);
    if (styles.length) html = `<span style="${styles.join(";")}">${html}</span>`;

    if (attrs.link) {
      const href = sanitizeLinkUrl(attrs.link);
      if (href) {
        const isExt = /^https?:/i.test(href);
        const relAttr = isExt ? ' target="_blank" rel="noopener noreferrer"' : "";
        html = `<a href="${escapeHtml(href)}"${relAttr}>${html}</a>`;
      }
    }
    return fmtText(leading) + html + fmtText(trailing);
  }

  function renderInlineSegments(segments, fallbackBr = false) {
    if (!Array.isArray(segments) || !segments.length) return fallbackBr ? "<br>" : "";
    let html = "";
    for (const seg of segments) {
      if (typeof seg === "string") {
        html += renderInline(seg, {});
      } else if (seg && typeof seg === "object" && typeof seg.text === "string") {
        html += renderInline(seg.text, seg.attrs || {});
      }
    }
    return html || (fallbackBr ? "<br>" : "");
  }

  function normalizeTableData(raw) {
    if (!raw || typeof raw !== "object") return null;
    const hasHeader = raw.has_header !== false;
    const rawHeaders = Array.isArray(raw.headers) ? raw.headers : [];
    const rawRows = Array.isArray(raw.rows) ? raw.rows : [];
    const rawAlign = Array.isArray(raw.align) ? raw.align : [];
    let cols = Math.max(rawAlign.length, hasHeader ? rawHeaders.length : 0);
    for (const row of rawRows.slice(0, MAX_TABLE_ROWS)) {
      if (Array.isArray(row)) cols = Math.max(cols, row.length);
    }
    cols = Math.min(cols, MAX_TABLE_COLS);
    if (cols <= 0) return null;

    const align = [];
    for (let c = 0; c < cols; c++) {
      const a = String(rawAlign[c] || "left").toLowerCase();
      align.push(["left", "center", "right"].includes(a) ? a : "left");
    }
    const normCell = (cell) => {
      if (Array.isArray(cell)) return cell;
      if (typeof cell === "string" && cell) return [{ text: cell }];
      return [];
    };
    const headers = [];
    if (hasHeader) {
      for (let c = 0; c < cols; c++) headers.push(normCell(rawHeaders[c]));
    }
    const rows = [];
    for (const row of rawRows.slice(0, MAX_TABLE_ROWS)) {
      if (!Array.isArray(row)) continue;
      const r = [];
      for (let c = 0; c < cols; c++) r.push(normCell(row[c]));
      rows.push(r);
    }
    if (!hasHeader && !rows.length) return null;
    return { has_header: hasHeader, align, headers, rows };
  }

  /**
   * Convert Delta ops to top-level line entries.
   * Each atomic block embed (`table`, `code_block`, `callout`, `divider`) ALWAYS produces
   * EXACTLY ONE line entry so Theory Blocks assign a single indivisible `data-line-idx`.
   */
  function deltaToLines(delta) {
    const ops = delta && Array.isArray(delta.ops) ? delta.ops : [];
    const lines = [];
    let segments = [];

    const flushTextLine = (attrs) => {
      lines.push({
        kind: "text",
        segments: segments.slice(),
        attrs: getLineAttributes(attrs),
      });
      segments = [];
    };

    const pushAtomic = (embedKind, value, opAttrs) => {
      if (segments.length) {
        flushTextLine({});
      }
      lines.push({
        kind: embedKind,
        value,
        segments: [],
        attrs: opAttrs || {},
      });
    };

    let skipSingleNewlineAfterAtomic = false;

    for (const op of ops) {
      if (!op || typeof op !== "object" || !("insert" in op)) continue;
      const attrs = op.attributes || {};
      const insert = op.insert;

      if (typeof insert === "string") {
        let str = insert;
        if (skipSingleNewlineAfterAtomic) {
          skipSingleNewlineAfterAtomic = false;
          if (str === "\n") continue;
          if (str.startsWith("\n")) str = str.slice(1);
          if (!str) continue;
        }
        const parts = str.split("\n");
        for (let i = 0; i < parts.length; i++) {
          const chunk = parts[i];
          if (chunk) segments.push({ kind: "text", value: chunk, attrs });
          if (i < parts.length - 1) flushTextLine(attrs);
        }
        continue;
      }

      skipSingleNewlineAfterAtomic = false;

      if (insert && typeof insert === "object") {
        if (typeof insert.image === "string") {
          const src = normalizeImageRef(insert.image);
          if (src) {
            segments.push({ kind: "image", value: src, raw: insert.image, attrs: getImageAttributes(attrs) });
          }
          continue;
        }
        if (insert.table && typeof insert.table === "object") {
          const norm = normalizeTableData(insert.table);
          if (norm) {
            pushAtomic("table", norm, {});
            skipSingleNewlineAfterAtomic = true;
          }
          continue;
        }
        if (insert.code_block && typeof insert.code_block === "object") {
          pushAtomic("code_block", {
            language: String(insert.code_block.language || "").trim().toLowerCase(),
            code: String(insert.code_block.code || ""),
          }, {});
          skipSingleNewlineAfterAtomic = true;
          continue;
        }
        if (insert.callout && typeof insert.callout === "object") {
          pushAtomic("callout", {
            kind: CALLOUT_KINDS.includes(insert.callout.kind) ? insert.callout.kind : "note",
            title: String(insert.callout.title || ""),
            body: Array.isArray(insert.callout.body) ? insert.callout.body : [],
          }, {});
          skipSingleNewlineAfterAtomic = true;
          continue;
        }
        if (insert.divider === true) {
          pushAtomic("divider", true, {});
          skipSingleNewlineAfterAtomic = true;
          continue;
        }
      }
    }

    if (segments.length || !lines.length) {
      lines.push({ kind: "text", segments: segments.slice(), attrs: {} });
    }
    return lines;
  }

  function renderBindChipHtml() {
    const label = escapeHtml(wt("create.bind_block_chip", "Link to task"));
    return `<button type="button" class="theory-block-bind-chip" contenteditable="false" data-theory-action="bind-atomic-block" title="${label}"><span class="material-symbols-outlined text-[13px]" aria-hidden="true">layers</span><span>${label}</span></button>`;
  }

  function renderTableHtml(tableData, opts = {}) {
    const norm = normalizeTableData(tableData);
    if (!norm) return "";
    const editable = opts.mode === "editor";
    const lineMeta = opts.lineMeta || "";
    const snippet = opts.mode === "snippet";

    if (snippet) {
      const thead = norm.has_header && norm.headers.length
        ? `<thead><tr>${norm.headers.map((c) => `<th>${renderInlineSegments(c)}</th>`).join("")}</tr></thead>`
        : "";
      const tbody = norm.rows.slice(0, 4).map((r) => `<tr>${r.map((c) => `<td>${renderInlineSegments(c)}</td>`).join("")}</tr>`).join("");
      const more = norm.rows.length > 4 ? `<div class="text-[10px] text-text-muted">+${norm.rows.length - 4}</div>` : "";
      return `<div class="theory-snippet-table-wrap"><table class="theory-snippet-table">${thead}<tbody>${tbody}</tbody></table>${more}</div>`;
    }

    const headerHtml = norm.has_header && norm.headers.length
      ? `<thead><tr>${norm.headers.map((cell, ci) => {
          const al = norm.align[ci] || "left";
          const inner = editable
            ? `<div class="theory-table-cell-editor" contenteditable="true" data-col-idx="${ci}" data-placeholder="${escapeHtml(wt("te.tbl_header_placeholder", "Заголовок"))}">${renderInlineSegments(cell, false)}</div>`
            : `<div class="theory-table-cell-view">${renderInlineSegments(cell, false) || "&nbsp;"}</div>`;
          return `<th scope="col" data-align="${al}">${inner}</th>`;
        }).join("")}</tr></thead>`
      : "";

    const bodyRowsHtml = norm.rows.map((row) => {
      const tds = row.map((cell, ci) => {
        const al = norm.align[ci] || "left";
        const inner = editable
          ? `<div class="theory-table-cell-editor" contenteditable="true" data-col-idx="${ci}" data-placeholder="">${renderInlineSegments(cell, false)}</div>`
          : `<div class="theory-table-cell-view">${renderInlineSegments(cell, false) || "&nbsp;"}</div>`;
        return `<td data-align="${al}">${inner}</td>`;
      }).join("");
      return `<tr>${tds}</tr>`;
    }).join("");

    const chip = opts.enableBlockBindChip ? renderBindChipHtml() : "";
    const ceAttr = editable ? ' contenteditable="false"' : "";
    const roleAttr = editable ? ' data-atomic-type="table"' : ' data-atomic-type="table"';
    return `<div class="theory-atomic-block theory-table-block${opts.lineClass || ""}"${ceAttr}${roleAttr}${lineMeta}>${chip}<div class="theory-table-scroll"><table class="theory-table" data-has-header="${norm.has_header ? "1" : "0"}">${headerHtml}<tbody>${bodyRowsHtml}</tbody></table></div></div>`;
  }

  function renderCodeBlockHtml(blockData, opts = {}) {
    const lang = String(blockData?.language || "").trim().toLowerCase();
    const code = String(blockData?.code || "");
    const editable = opts.mode === "editor";
    const lineMeta = opts.lineMeta || "";
    const snippet = opts.mode === "snippet";

    if (snippet) {
      const shortCode = code.length > 220 ? `${code.slice(0, 220)}…` : code;
      return `<pre class="theory-code-block__pre text-[11px] rounded-md border border-border-subtle my-1">${escapeHtml(shortCode)}</pre>`;
    }

    const chip = opts.enableBlockBindChip ? renderBindChipHtml() : "";
    const ceAttr = editable ? ' contenteditable="false"' : "";

    let headerRight = "";
    let headerLeft = "";
    if (editable) {
      const optsSet = CODE_LANGUAGES.includes(lang) ? CODE_LANGUAGES : [lang, ...CODE_LANGUAGES];
      const langOptions = optsSet.map((l) => {
        const label = l ? l : wt("te.code_lang_plain", "Текст");
        return `<option value="${escapeHtml(l)}"${l === lang ? " selected" : ""}>${escapeHtml(label)}</option>`;
      }).join("");
      headerLeft = `<select class="theory-code-block__lang-select" data-theory-action="code-lang" aria-label="${escapeHtml(wt("te.code_lang_label", "Язык кода"))}">${langOptions}</select>`;
      headerRight = `<button type="button" class="theory-atomic-remove-btn" data-theory-action="remove-atomic-block" title="${escapeHtml(wt("te.block_remove", "Удалить блок"))}" aria-label="${escapeHtml(wt("te.block_remove", "Удалить блок"))}"><span class="material-symbols-outlined text-[15px]">delete</span></button>`;
    } else {
      const displayLang = lang === "latex" ? "LaTeX" : (lang || wt("te.code_lang_code", "Код"));
      headerLeft = `<span class="theory-code-block__lang">${escapeHtml(displayLang)}</span>`;
      headerRight = `<button type="button" class="theory-code-block__btn" data-theory-action="copy-code" title="${escapeHtml(wt("te.copy_code", "Копировать"))}"><span class="material-symbols-outlined text-[13px]" aria-hidden="true">content_copy</span><span>${escapeHtml(wt("te.copy_code", "Копировать"))}</span></button>`;
    }

    const preInner = escapeHtml(code);
    const preEditable = editable ? ' contenteditable="true" spellcheck="false" data-placeholder="..."' : "";
    return `<div class="theory-atomic-block theory-code-block${opts.lineClass || ""}"${ceAttr} data-atomic-type="code_block" data-code-lang="${escapeHtml(lang)}"${lineMeta}>${chip}<div class="theory-code-block__header">${headerLeft}<div class="theory-code-block__actions">${headerRight}</div></div><pre class="theory-code-block__pre"${preEditable}><code>${preInner}</code></pre></div>`;
  }

  function renderCalloutHtml(calloutData, opts = {}) {
    const kind = CALLOUT_KINDS.includes(calloutData?.kind) ? calloutData.kind : "note";
    const meta = getCalloutMeta(kind);
    const title = String(calloutData?.title || "");
    const body = Array.isArray(calloutData?.body) ? calloutData.body : [];
    const editable = opts.mode === "editor";
    const lineMeta = opts.lineMeta || "";
    const snippet = opts.mode === "snippet";

    if (snippet) {
      return `<div class="theory-callout-block text-xs my-1 py-1.5 px-2.5 rounded-md" data-callout-kind="${kind}"><strong>${escapeHtml(title || meta.label)}:</strong> ${renderInlineSegments(body)}</div>`;
    }

    const chip = opts.enableBlockBindChip ? renderBindChipHtml() : "";
    const ceAttr = editable ? ' contenteditable="false"' : "";
    const header = editable
      ? `<div class="theory-callout-block__header">
           <select class="theory-callout-block__kind-select" data-theory-action="callout-kind" aria-label="${escapeHtml(wt("te.callout_kind_label", "Тип врезки"))}">
             ${CALLOUT_KINDS.map((k) => `<option value="${k}"${k === kind ? " selected" : ""}>${escapeHtml(getCalloutMeta(k).label)}</option>`).join("")}
           </select>
           <div class="theory-callout-block__title" contenteditable="true" data-placeholder="${escapeHtml(meta.label)}">${escapeHtml(title)}</div>
           <button type="button" class="theory-atomic-remove-btn" data-theory-action="remove-atomic-block" title="${escapeHtml(wt("te.block_remove", "Удалить блок"))}" aria-label="${escapeHtml(wt("te.block_remove", "Удалить блок"))}"><span class="material-symbols-outlined text-[15px]">delete</span></button>
         </div>`
      : `<div class="theory-callout-block__header">
           <span class="material-symbols-outlined text-[17px]" aria-hidden="true">${meta.icon}</span>
           <span>${escapeHtml(title || meta.label)}</span>
         </div>`;

    const bodyHtml = editable
      ? `<div class="theory-callout-block__body" contenteditable="true" data-placeholder="${escapeHtml(wt("te.callout_body_placeholder", "Текст врезки..."))}">${renderInlineSegments(body, false)}</div>`
      : `<div class="theory-callout-block__body">${renderInlineSegments(body, false)}</div>`;

    return `<div class="theory-atomic-block theory-callout-block${opts.lineClass || ""}"${ceAttr} data-atomic-type="callout" data-callout-kind="${kind}"${lineMeta}>${chip}${header}${bodyHtml}</div>`;
  }

  function renderDividerHtml(opts = {}) {
    const editable = opts.mode === "editor";
    const lineMeta = opts.lineMeta || "";
    if (opts.mode === "snippet") return `<hr class="my-1.5 border-border-subtle" />`;
    const chip = opts.enableBlockBindChip ? renderBindChipHtml() : "";
    const ceAttr = editable ? ' contenteditable="false"' : "";
    const rmBtn = editable
      ? `<button type="button" class="theory-atomic-remove-btn" data-theory-action="remove-atomic-block" title="${escapeHtml(wt("te.block_remove", "Удалить блок"))}" aria-label="${escapeHtml(wt("te.block_remove", "Удалить блок"))}"><span class="material-symbols-outlined text-[15px]">delete</span></button>`
      : "";
    return `<div class="theory-atomic-block theory-divider-block${opts.lineClass || ""}"${ceAttr} data-atomic-type="divider"${lineMeta}>${chip}<hr />${rmBtn}</div>`;
  }

  function normalizeImageWidthValue(raw, fallback) {
    const val = String(raw || "").trim();
    if (!val) return fallback;
    return val;
  }

  function buildImagePresentation(rawAttrs, opts = {}) {
    const editable = Boolean(opts.editable);
    const attrs = rawAttrs && typeof rawAttrs === "object" ? rawAttrs : {};
    const defaultWidth = editable ? "100%" : "min(100%, 720px)";
    const width = normalizeImageWidthValue(attrs.width, defaultWidth);
    const align = ["left", "center", "right"].includes(String(attrs.align || "").trim())
      ? String(attrs.align).trim()
      : "left";
    const float = ["left", "right"].includes(String(attrs.float || "").trim())
      ? String(attrs.float).trim()
      : "none";
    const rotate = ["90", "180", "270"].includes(String(attrs.rotate || "").trim())
      ? String(attrs.rotate).trim()
      : "0";
    const flip = String(attrs.flip || "").trim() === "horizontal" ? "horizontal" : "none";

    const isFloated = float === "left" || float === "right";
    const isQuarterTurn = rotate === "90" || rotate === "270";
    const flipScale = flip === "horizontal" ? " scaleX(-1)" : "";
    const transform = (rotate !== "0" || flip === "horizontal")
      ? `rotate(${rotate}deg)${flipScale}`
      : "";
    const alignClass = isFloated
      ? ""
      : (align === "center" ? "mx-auto" : align === "right" ? "ml-auto" : "");

    let wrapperStyle = "";
    if (float === "left") {
      wrapperStyle = `display:block;float:left;width:${width};max-width:${width};margin:0.5rem 1.15rem 0.65rem 0;position:relative;`;
    } else if (float === "right") {
      wrapperStyle = `display:block;float:right;width:${width};max-width:${width};margin:0.5rem 0 0.65rem 1.15rem;position:relative;`;
    } else {
      const ta = align === "center" ? "text-align:center;" : align === "right" ? "text-align:right;" : "";
      wrapperStyle = `display:block;float:none;width:auto;max-width:100%;margin:0.75rem 0;position:relative;${ta}`;
    }

    let imgStyle = "";
    if (isFloated) {
      imgStyle = "display:block;width:100%;max-width:100%;height:auto;margin:0;border-radius:12px;";
    } else {
      const marginRule = align === "center"
        ? "margin:0 auto;"
        : align === "right"
          ? "margin:0 0 0 auto;"
          : "margin:0;";
      imgStyle = `display:block;max-width:${width};width:${width};height:auto;${marginRule}border-radius:12px;`;
    }
    if (editable) {
      imgStyle += "cursor:pointer;";
    }
    if (isQuarterTurn) {
      imgStyle += "aspect-ratio:1 / 1;object-fit:contain;";
    }
    if (transform) {
      imgStyle += `transform:${transform};transform-origin:center center;`;
    }

    return {
      width,
      align,
      float,
      rotate,
      flip,
      isFloated,
      isQuarterTurn,
      alignClass,
      transform,
      wrapperStyle,
      imgStyle,
    };
  }

  function applyImagePresentation(img, settings = {}, opts = {}) {
    if (!img) return null;
    const editable = opts.editable !== false;
    const prevWidth = img.getAttribute("data-width") || "100%";
    const prevAlign = img.getAttribute("data-align") || "left";
    const prevRotate = img.getAttribute("data-rotate") || "0";
    const prevFloat = img.getAttribute("data-float") || "none";
    const prevFlip = img.getAttribute("data-flip") || "none";

    let nextWidth = settings.width !== undefined ? String(settings.width).trim() || "100%" : prevWidth;
    let nextAlign = settings.align !== undefined ? String(settings.align).trim() || "left" : prevAlign;
    let nextRotate = settings.rotate !== undefined ? String(settings.rotate).trim() || "0" : prevRotate;
    let nextFloat = settings.float !== undefined ? String(settings.float).trim() || "none" : prevFloat;
    let nextFlip = settings.flip !== undefined ? String(settings.flip).trim() || "none" : prevFlip;

    // Mutual exclusion between float and block align + auto-narrow on enabling float from >75%
    if (settings.float !== undefined) {
      nextFloat = ["left", "right"].includes(nextFloat) ? nextFloat : "none";
      if (prevFloat === "none" && nextFloat !== "none" && settings.width === undefined) {
        const pct = parseFloat(nextWidth);
        if (Number.isNaN(pct) || pct > 75) {
          nextWidth = "45%";
        }
      }
    } else if (settings.align !== undefined && prevFloat !== "none") {
      nextFloat = "none";
    }

    const pres = buildImagePresentation(
      {
        width: nextWidth,
        align: nextAlign,
        rotate: nextRotate,
        float: nextFloat,
        flip: nextFlip,
      },
      { editable }
    );

    const wasSelected = img.classList.contains("theory-image-selected");
    img.setAttribute("data-width", pres.width);
    img.setAttribute("data-align", pres.align);
    img.setAttribute("data-rotate", pres.rotate);
    img.setAttribute("data-float", pres.float);
    img.setAttribute("data-flip", pres.flip);

    img.className = `theory-image${pres.alignClass ? ` ${pres.alignClass}` : ""}${wasSelected ? " theory-image-selected" : ""}`;
    img.style.cssText = pres.imgStyle;

    const wrapper = img.closest(".theory-image-wrapper");
    if (wrapper) {
      wrapper.setAttribute("data-float", pres.float);
      wrapper.style.cssText = pres.wrapperStyle;
    }

    return pres;
  }

  function insertImageBlockAtSelection(editor, imgEl, savedRange) {
    if (!editor || !imgEl) return null;
    const wrapper = imgEl.closest(".theory-image-wrapper") || (() => {
      const span = document.createElement("span");
      span.className = "theory-image-wrapper";
      span.setAttribute("contenteditable", "false");
      span.setAttribute("data-float", imgEl.getAttribute("data-float") || "none");
      span.appendChild(imgEl);
      return span;
    })();
    applyImagePresentation(imgEl, {}, { editable: true });

    const block = document.createElement("p");
    block.appendChild(wrapper);

    let anchorBlock = null;
    let insertBeforeAnchor = false;
    try {
      const sel = global.getSelection();
      let range = null;
      if (savedRange && editor.contains(savedRange.commonAncestorContainer)) {
        range = savedRange;
      } else if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        range = sel.getRangeAt(0);
      }
      if (range) {
        let cur = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
        while (cur && cur.parentElement !== editor) {
          cur = cur.parentElement;
        }
        if (cur && cur.parentElement === editor) {
          anchorBlock = cur;
          const isBlankP = cur.tagName === "P"
            && !cur.querySelector(".theory-image-wrapper, img, .theory-atomic-block")
            && String(cur.textContent || "").replace(/[\s\u00A0\u200B]/g, "") === "";
          if (isBlankP) {
            cur.replaceWith(block);
            anchorBlock = null;
          } else {
            const preRange = document.createRange();
            preRange.selectNodeContents(cur);
            preRange.setEnd(range.startContainer, range.startOffset);
            const beforeText = preRange.toString().replace(/\u200B/g, "");
            insertBeforeAnchor = beforeText.length === 0;
          }
        }
      }
    } catch (_e) {
      anchorBlock = null;
    }

    if (!block.parentElement) {
      if (anchorBlock && anchorBlock.parentElement === editor) {
        if (insertBeforeAnchor) {
          anchorBlock.before(block);
        } else {
          anchorBlock.after(block);
        }
      } else {
        const lastChild = editor.lastElementChild;
        if (
          lastChild
          && lastChild.tagName === "P"
          && !lastChild.querySelector(".theory-image-wrapper, img")
          && String(lastChild.textContent || "").replace(/[\s\u00A0\u200B]/g, "") === ""
        ) {
          lastChild.replaceWith(block);
        } else {
          editor.appendChild(block);
        }
      }
    }

    let nextBlock = block.nextElementSibling;
    if (!nextBlock || nextBlock.classList.contains("theory-atomic-block")) {
      nextBlock = document.createElement("p");
      nextBlock.innerHTML = "<br>";
      block.after(nextBlock);
    }

    ensureDocumentEdges(editor);
    tagEditorLines(editor);
    return { block, wrapper, nextBlock };
  }

  function renderLineSegments(segments, opts = {}) {
    if (!Array.isArray(segments) || !segments.length) return opts.mode === "editor" ? "<br>" : "";
    let html = "";
    const editable = opts.mode === "editor";
    for (const seg of segments) {
      if (!seg || typeof seg !== "object") continue;
      if (seg.kind === "text") {
        html += renderInline(seg.value || "", seg.attrs || {});
        continue;
      }
      if (seg.kind === "image" && seg.value) {
        const pres = buildImagePresentation(seg.attrs || {}, { editable });
        const safeSrc = escapeHtml(seg.value);
        const cls = `theory-image${pres.alignClass ? ` ${pres.alignClass}` : ""}`;
        if (editable) {
          const rawRef = storageImageRef(seg.raw || seg.value);
          const refAttr = isHostedAssetRef(rawRef)
            ? ` data-asset-url="${escapeHtml(rawRef)}"`
            : ` data-path="${escapeHtml(rawRef)}"`;
          html += `<span class="theory-image-wrapper" contenteditable="false" data-float="${escapeHtml(pres.float)}" style="${escapeHtml(pres.wrapperStyle)}"><img${refAttr} data-width="${escapeHtml(pres.width)}" data-align="${escapeHtml(pres.align)}" data-rotate="${escapeHtml(pres.rotate)}" data-float="${escapeHtml(pres.float)}" data-flip="${escapeHtml(pres.flip)}" src="${safeSrc}" alt="" class="${cls}" style="${escapeHtml(pres.imgStyle)}" onmousedown="event.preventDefault()" onclick="if(typeof theoryImageClick==='function')theoryImageClick(this,event)" /></span>`;
        } else {
          html += `<span class="theory-image-wrapper" data-float="${escapeHtml(pres.float)}" style="${escapeHtml(pres.wrapperStyle)}"><img data-width="${escapeHtml(pres.width)}" data-align="${escapeHtml(pres.align)}" data-rotate="${escapeHtml(pres.rotate)}" data-float="${escapeHtml(pres.float)}" data-flip="${escapeHtml(pres.flip)}" src="${safeSrc}" alt="" class="${cls}" style="${escapeHtml(pres.imgStyle)}" /></span>`;
        }
      }
    }
    return html || (opts.mode === "editor" ? "<br>" : "");
  }

  function renderDeltaToHtml(delta, options = {}) {
    const mode = options.mode || "viewer"; // "viewer" | "editor" | "snippet"
    const theoryId = options.theoryId ? String(options.theoryId).trim() : "";
    const includeLineMeta = Boolean(options.includeLineMeta);
    const enableBlockBindChip = Boolean(options.enableBlockBindChip);
    const emptyText = options.emptyText != null ? options.emptyText : wt("s1.theory_empty_content", "Контент теории пока недоступен.");

    if (!delta || !Array.isArray(delta.ops) || !delta.ops.length) {
      if (mode === "editor") return "<p><br></p>";
      return `<p style="margin:0;color:var(--color-text-secondary);">${escapeHtml(emptyText)}</p>`;
    }

    const lines = deltaToLines(delta);
    const blocks = [];
    let activeListType = null;
    let activeListItems = [];

    const flushList = () => {
      if (!activeListType || !activeListItems.length) {
        activeListType = null;
        activeListItems = [];
        return;
      }
      const listTag = activeListType === "ordered" ? "ol" : "ul";
      const cls = activeListType === "checklist" ? ' class="theory-checklist"' : "";
      blocks.push(`<${listTag}${cls}>${activeListItems.join("")}</${listTag}>`);
      activeListType = null;
      activeListItems = [];
    };

    const thAttr = theoryId ? ` data-theory-id="${escapeHtml(theoryId)}"` : "";
    const lineClass = includeLineMeta ? " theory-view-line" : "";

    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx];
      const lineMeta = includeLineMeta
        ? `${thAttr} data-line-idx="${idx}"`
        : (mode === "editor" ? ` data-line-idx="${idx}"` : "");

      if (line.kind !== "text") {
        flushList();
        const blockOpts = { mode, lineMeta, lineClass, enableBlockBindChip };
        if (line.kind === "table") blocks.push(renderTableHtml(line.value, blockOpts));
        else if (line.kind === "code_block") blocks.push(renderCodeBlockHtml(line.value, blockOpts));
        else if (line.kind === "callout") blocks.push(renderCalloutHtml(line.value, blockOpts));
        else if (line.kind === "divider") blocks.push(renderDividerHtml(blockOpts));
        continue;
      }

      const attrs = line.attrs || {};
      const lineHtml = renderLineSegments(line.segments, { mode });
      const align = attrs.align ? ` style="text-align:${escapeHtml(attrs.align)}"` : "";
      const indentAttr = attrs.indent ? ` data-theory-indent="${attrs.indent}"` : "";

      let listType = null;
      if (attrs.list === "ordered") listType = "ordered";
      else if (attrs.list === "bullet") listType = "bullet";
      else if (attrs.list === "checked" || attrs.list === "unchecked" || attrs.list === "check") listType = "checklist";

      if (listType) {
        if (activeListType && activeListType !== listType) flushList();
        activeListType = listType;
        if (listType === "checklist") {
          const isChecked = attrs.list === "checked";
          if (mode === "editor") {
            activeListItems.push(
              `<li class="theory-checklist-item${lineClass}" data-checked="${isChecked ? "true" : "false"}"${indentAttr}${lineMeta} contenteditable="false"><input type="checkbox" class="theory-checklist-toggle" data-theory-action="toggle-check"${isChecked ? " checked" : ""} /><span class="theory-checklist-text" contenteditable="true">${lineHtml || "<br>"}</span></li>`
            );
          } else {
            activeListItems.push(
              `<li class="theory-checklist-item theory-checklist-item--static${lineClass}" data-checked="${isChecked ? "true" : "false"}"${indentAttr}${lineMeta}><span class="theory-checklist-marker" data-checked="${isChecked ? "true" : "false"}" aria-hidden="true"></span><span class="theory-checklist-text">${lineHtml || ""}</span></li>`
            );
          }
        } else {
          const clsAttr = includeLineMeta ? ' class="theory-view-line"' : "";
          activeListItems.push(`<li${clsAttr}${align}${indentAttr}${lineMeta}>${lineHtml || "<br>"}</li>`);
        }
        continue;
      }

      flushList();
      const headerLevel = Number(attrs.header);
      const clsAttr = includeLineMeta ? ' class="theory-view-line"' : "";
      if (Number.isInteger(headerLevel) && headerLevel >= 1 && headerLevel <= 6) {
        blocks.push(`<h${headerLevel}${clsAttr}${align}${lineMeta}>${lineHtml || "<br>"}</h${headerLevel}>`);
      } else if (attrs.blockquote) {
        blocks.push(`<blockquote${clsAttr}${align}${lineMeta}>${lineHtml || "<br>"}</blockquote>`);
      } else {
        blocks.push(`<p${clsAttr}${align}${lineMeta}>${lineHtml || "<br>"}</p>`);
      }
    }
    flushList();

    if (mode === "editor") {
      return blocks.length ? blocks.join("") : "<p><br></p>";
    }
    return blocks.length ? blocks.join("") : `<p style="margin:0;color:var(--color-text-secondary);">${escapeHtml(emptyText)}</p>`;
  }

  function ensureDocumentEdges(editor) {
    if (!editor) return;
    const isAtomic = (el) => el && el.nodeType === 1 && el.classList.contains("theory-atomic-block");
    if (!editor.firstElementChild) {
      editor.innerHTML = "<p><br></p>";
      return;
    }
    if (isAtomic(editor.firstElementChild)) {
      const p = document.createElement("p");
      p.innerHTML = "<br>";
      editor.insertBefore(p, editor.firstElementChild);
    }
    if (isAtomic(editor.lastElementChild)) {
      const p = document.createElement("p");
      p.innerHTML = "<br>";
      editor.appendChild(p);
    }
  }

  function tagEditorLines(editor) {
    if (!editor) return 0;
    const textTags = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "blockquote"]);
    let idx = 0;
    const walk = (parent) => {
      for (const child of Array.from(parent.children || [])) {
        if (child.classList && child.classList.contains("theory-atomic-block")) {
          // NEVER descend into table/code/callout/divider — strictly ONE index per atomic block!
          child.setAttribute("data-line-idx", String(idx));
          idx += 1;
          continue;
        }
        const tag = child.tagName ? child.tagName.toLowerCase() : "";
        if (textTags.has(tag)) {
          child.setAttribute("data-line-idx", String(idx));
          idx += 1;
        } else if (tag === "ul" || tag === "ol" || tag === "div") {
          walk(child);
        }
      }
    };
    walk(editor);
    return idx;
  }

  function renderDeltaToEditor(editor, delta, options = {}) {
    if (!editor) return;
    const renderMode = options.mode === "viewer" ? "viewer" : "editor";
    editor.innerHTML = renderDeltaToHtml(delta || EMPTY_DELTA, {
      mode: renderMode,
      enableBlockBindChip: Boolean(options.enableBlockBindChip),
    });
    if (renderMode === "editor") {
      ensureDocumentEdges(editor);
    } else if (typeof bindCopyCodeButtons === "function") {
      bindCopyCodeButtons(editor);
    }
    tagEditorLines(editor);
  }

  // ---------------------------------------------------------------------------
  // DOM -> TheoryDelta v2 Serializer
  // ---------------------------------------------------------------------------
  function areAttrsEqual(a, b) {
    const aObj = a && typeof a === "object" ? a : {};
    const bObj = b && typeof b === "object" ? b : {};
    const aKeys = Object.keys(aObj);
    const bKeys = Object.keys(bObj);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((k) => aObj[k] === bObj[k]);
  }

  function extractInlineAttrs(node, currentAttrs) {
    const next = Object.assign({}, currentAttrs || {});
    if (!node || node.nodeType !== 1) return next;
    const tag = node.tagName.toLowerCase();
    const style = node.style;
    const styleAttr = String(node.getAttribute("style") || "");

    if (tag === "strong" || tag === "b") next.bold = true;
    if (style && style.fontWeight) {
      const fw = String(style.fontWeight).toLowerCase().trim();
      if (fw === "bold" || fw === "bolder" || parseInt(fw, 10) >= 600) next.bold = true;
      else if (fw === "normal" || fw === "400" || fw === "lighter") delete next.bold;
    } else if (/font-weight\s*:\s*(bold|bolder|[6-9]00)/i.test(styleAttr)) next.bold = true;

    if (tag === "em" || tag === "i") next.italic = true;
    if (style && style.fontStyle) {
      const fs = String(style.fontStyle).toLowerCase().trim();
      if (fs === "italic" || fs === "oblique") next.italic = true;
      else if (fs === "normal") delete next.italic;
    } else if (/font-style\s*:\s*(italic|oblique)/i.test(styleAttr)) next.italic = true;

    if (tag === "u" || tag === "ins") next.underline = true;
    if (tag === "s" || tag === "strike" || tag === "del") next.strike = true;
    const td = String((style && (style.textDecoration || style.textDecorationLine)) || "").toLowerCase();
    if (td.includes("underline")) next.underline = true;
    if (td.includes("line-through")) next.strike = true;

    if (tag === "code") next.code = true;
    if (tag === "mark") next.background = "var(--color-warning-light)";

    if (tag === "a") {
      const safeUrl = sanitizeLinkUrl(node.getAttribute("href") || "");
      if (safeUrl) next.link = safeUrl;
    }

    if (style && style.color) {
      const c = sanitizeColor(style.color);
      if (c) next.color = c;
    } else if (tag === "font" && node.getAttribute("color")) {
      const c = sanitizeColor(node.getAttribute("color"));
      if (c) next.color = c;
    }

    if (style && style.backgroundColor) {
      const bg = sanitizeColor(style.backgroundColor);
      if (bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)") next.background = bg;
    }

    return next;
  }

  function collectInlineOps(node, attrs, out, options = {}) {
    if (!node) return;
    if (node.nodeType === 3) {
      const raw = (node.nodeValue || "").replace(/\u200B/g, "");
      if (!raw) return;
      const text = options.inCell ? raw.replace(/[\r\n]+/g, "\r") : raw.replace(/[\r\n]+/g, " ");
      if (!text) return;
      const op = { insert: text };
      if (attrs && Object.keys(attrs).length) op.attributes = Object.assign({}, attrs);
      out.push(op);
      return;
    }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toLowerCase();
    if (tag === "button" || tag === "input" || tag === "select") return;
    if (tag === "img") {
      if (options.inCell) return;
      const dataAssetUrl = node.getAttribute("data-asset-url");
      const dataPath = node.getAttribute("data-path");
      const src = storageImageRef(dataAssetUrl || dataPath || node.getAttribute("src") || "");
      if (src) {
        const imgOp = { insert: { image: src } };
        const imgAttrs = getImageAttributes({
          width: node.getAttribute("data-width"),
          align: node.getAttribute("data-align"),
          rotate: node.getAttribute("data-rotate"),
          float: node.getAttribute("data-float"),
          flip: node.getAttribute("data-flip"),
        });
        if (Object.keys(imgAttrs).length) imgOp.attributes = imgAttrs;
        out.push(imgOp);
      }
      return;
    }
    if (tag === "br") {
      if (!node.nextSibling) return;
      out.push({ insert: "\r" });
      return;
    }
    if (tag === "ul" || tag === "ol") return;
    if (tag === "div" || tag === "p") {
      if (options.inCell && out.length) {
        out.push({ insert: "\r" });
      }
    }
    const nextAttrs = extractInlineAttrs(node, attrs);
    for (const child of Array.from(node.childNodes || [])) {
      collectInlineOps(child, nextAttrs, out, options);
    }
  }

  function opsToInlineSegments(ops) {
    const segs = [];
    for (const op of ops) {
      if (typeof op.insert !== "string" || !op.insert) continue;
      const text = op.insert.replace(/\n/g, "\r");
      const seg = { text };
      if (op.attributes && typeof op.attributes === "object") {
        const allowed = {};
        ["bold", "italic", "underline", "strike", "code", "link", "color", "background", "size"].forEach((k) => {
          if (op.attributes[k] !== undefined) allowed[k] = op.attributes[k];
        });
        if (Object.keys(allowed).length) seg.attrs = allowed;
      }
      if (segs.length && areAttrsEqual(segs[segs.length - 1].attrs, seg.attrs)) {
        segs[segs.length - 1].text += seg.text;
      } else {
        segs.push(seg);
      }
    }
    return segs;
  }

  function serializeTableBlock(blockEl) {
    const tableEl = blockEl.querySelector("table.theory-table") || blockEl.querySelector("table");
    if (!tableEl) return null;
    const theadRow = tableEl.querySelector("thead tr");
    const tbodyRows = Array.from(tableEl.querySelectorAll("tbody tr"));
    const allRows = theadRow ? [theadRow, ...tbodyRows] : Array.from(tableEl.querySelectorAll("tr"));
    if (!allRows.length) return null;

    const hasHeader = Boolean(theadRow && tableEl.getAttribute("data-has-header") !== "0");
    let colCount = 0;
    allRows.forEach((tr) => {
      colCount = Math.max(colCount, tr.querySelectorAll(":scope > th, :scope > td").length);
    });
    colCount = Math.min(colCount, MAX_TABLE_COLS);
    if (colCount <= 0) return null;

    const align = [];
    const firstCells = Array.from(allRows[0].querySelectorAll(":scope > th, :scope > td"));
    for (let c = 0; c < colCount; c++) {
      const a = String(firstCells[c]?.getAttribute("data-align") || firstCells[c]?.style?.textAlign || "left").toLowerCase();
      align.push(["left", "center", "right"].includes(a) ? a : "left");
    }

    const extractCell = (cellEl) => {
      if (!cellEl) return [];
      const inner = cellEl.querySelector(".theory-table-cell-editor, .theory-table-cell-view") || cellEl;
      const cellOps = [];
      collectInlineOps(inner, {}, cellOps, { inCell: true });
      return opsToInlineSegments(cellOps);
    };

    const headers = [];
    if (hasHeader) {
      const ths = Array.from(theadRow.querySelectorAll(":scope > th, :scope > td"));
      for (let c = 0; c < colCount; c++) headers.push(extractCell(ths[c]));
    }
    const rows = [];
    const dataTrs = hasHeader ? tbodyRows : allRows;
    for (const tr of dataTrs.slice(0, MAX_TABLE_ROWS)) {
      const tds = Array.from(tr.querySelectorAll(":scope > th, :scope > td"));
      const rowSegs = [];
      for (let c = 0; c < colCount; c++) rowSegs.push(extractCell(tds[c]));
      rows.push(rowSegs);
    }
    if (!hasHeader && !rows.length) return null;
    return { has_header: hasHeader, align, headers, rows };
  }

  function editorHtmlToDelta(editor) {
    if (!editor) return { ops: [{ insert: "\n" }] };
    const ops = [];
    const blockTags = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "blockquote"]);

    const emitTextBlock = (nodeOrArr, lineAttrs) => {
      const bOps = [];
      if (Array.isArray(nodeOrArr)) nodeOrArr.forEach((n) => collectInlineOps(n, {}, bOps));
      else collectInlineOps(nodeOrArr, {}, bOps);

      for (let i = 0; i < bOps.length; i++) {
        if (typeof bOps[i].insert === "string") {
          bOps[i].insert = bOps[i].insert.replace(/^ +/, "");
          if (bOps[i].insert.length) break;
        }
      }
      for (let i = bOps.length - 1; i >= 0; i--) {
        if (typeof bOps[i].insert === "string") {
          bOps[i].insert = bOps[i].insert.replace(/ +$/, "");
          if (bOps[i].insert.length) break;
        }
      }
      for (const op of bOps) {
        if (typeof op.insert === "string" && !op.insert) continue;
        ops.push(op);
      }
      if (lineAttrs && Object.keys(lineAttrs).length) ops.push({ insert: "\n", attributes: lineAttrs });
      else ops.push({ insert: "\n" });
    };

    const walkList = (listEl, listType, depth) => {
      const indent = Math.min(4, depth);
      for (const child of Array.from(listEl.children || [])) {
        const cTag = (child.tagName || "").toLowerCase();
        if (cTag === "ul" || cTag === "ol") {
          const nestedType = cTag === "ol" ? "ordered" : (child.classList.contains("theory-checklist") ? "checklist" : "bullet");
          walkList(child, nestedType, depth + 1);
          continue;
        }
        if (cTag !== "li") continue;

        const ownIndent = Number(child.getAttribute("data-theory-indent"));
        const effectiveIndent = Number.isInteger(ownIndent) && ownIndent > 0 ? Math.min(4, ownIndent) : indent;
        const liAttrs = {};
        if (listType === "checklist" || child.classList.contains("theory-checklist-item")) {
          const cb = child.querySelector('input[type="checkbox"]');
          liAttrs.list = (cb ? cb.checked : child.getAttribute("data-checked") === "true") ? "checked" : "unchecked";
        } else {
          liAttrs.list = listType;
        }
        if (effectiveIndent > 0) liAttrs.indent = effectiveIndent;
        if (child.style && child.style.textAlign) liAttrs.align = child.style.textAlign;

        const textSpan = child.querySelector(":scope > .theory-checklist-text");
        if (textSpan) {
          emitTextBlock(textSpan, liAttrs);
          continue;
        }

        const hasNested = Array.from(child.children || []).some((c) => ["ul", "ol"].includes((c.tagName || "").toLowerCase()));
        if (!hasNested) {
          emitTextBlock(child, liAttrs);
        } else {
          let buf = [];
          const flushBuf = () => {
            if (!buf.length) return;
            const meaningful = buf.some((n) => (n.nodeType === 3 ? /\S/.test(n.nodeValue || "") : n.tagName?.toLowerCase() !== "br" || buf.length > 1));
            if (meaningful) emitTextBlock(buf, liAttrs);
            buf = [];
          };
          for (const sub of Array.from(child.childNodes || [])) {
            if (sub.nodeType === 1 && ["ul", "ol"].includes(sub.tagName.toLowerCase())) {
              flushBuf();
              walkList(sub, sub.tagName.toLowerCase() === "ol" ? "ordered" : (sub.classList.contains("theory-checklist") ? "checklist" : "bullet"), depth + 1);
            } else {
              buf.push(sub);
            }
          }
          flushBuf();
        }
      }
    };

    const processNodes = (nodes) => {
      let inlineBuf = [];
      const flushInline = () => {
        if (inlineBuf.length) {
          emitTextBlock(inlineBuf);
          inlineBuf = [];
        }
      };

      for (const node of nodes) {
        if (node.nodeType === 1) {
          const tag = node.tagName.toLowerCase();

          // Atomic block embeds
          if (node.classList.contains("theory-atomic-block")) {
            flushInline();
            const type = node.getAttribute("data-atomic-type");
            if (type === "table") {
              const tData = serializeTableBlock(node);
              if (tData) {
                ops.push({ insert: { table: tData } });
                ops.push({ insert: "\n" });
              }
            } else if (type === "code_block") {
              const langSelect = node.querySelector(".theory-code-block__lang-select");
              const lang = String((langSelect ? langSelect.value : node.getAttribute("data-code-lang")) || "").trim().toLowerCase();
              const pre = node.querySelector("pre");
              const codeText = pre ? String(pre.textContent || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n") : "";
              ops.push({ insert: { code_block: { language: lang, code: codeText } } });
              ops.push({ insert: "\n" });
            } else if (type === "callout") {
              const kindSel = node.querySelector(".theory-callout-block__kind-select");
              const kind = String((kindSel ? kindSel.value : node.getAttribute("data-callout-kind")) || "note").toLowerCase();
              const titleEl = node.querySelector(".theory-callout-block__title");
              const bodyEl = node.querySelector(".theory-callout-block__body");
              const bodyOps = [];
              if (bodyEl) collectInlineOps(bodyEl, {}, bodyOps, { inCell: true });
              ops.push({
                insert: {
                  callout: {
                    kind: CALLOUT_KINDS.includes(kind) ? kind : "note",
                    title: titleEl ? String(titleEl.textContent || "").trim() : "",
                    body: opsToInlineSegments(bodyOps),
                  },
                },
              });
              ops.push({ insert: "\n" });
            } else if (type === "divider") {
              ops.push({ insert: { divider: true } });
              ops.push({ insert: "\n" });
            }
            continue;
          }

          if (tag === "table") {
            flushInline();
            const tData = serializeTableBlock(node.parentElement || node);
            if (tData) {
              ops.push({ insert: { table: tData } });
              ops.push({ insert: "\n" });
            }
            continue;
          }

          if (tag === "hr") {
            flushInline();
            ops.push({ insert: { divider: true } });
            ops.push({ insert: "\n" });
            continue;
          }

          if (tag === "div") {
            const hasBlockChildren = Array.from(node.children).some((c) => blockTags.has(c.tagName.toLowerCase()) || c.tagName.toLowerCase() === "div" || c.classList.contains("theory-atomic-block"));
            if (hasBlockChildren) {
              flushInline();
              processNodes(Array.from(node.childNodes));
              continue;
            }
            inlineBuf.push(node);
            continue;
          }

          if (blockTags.has(tag)) {
            flushInline();
            if (tag === "ol" || tag === "ul") {
              const lType = tag === "ol" ? "ordered" : (node.classList.contains("theory-checklist") ? "checklist" : "bullet");
              walkList(node, lType, 0);
            } else {
              const lAttrs = {};
              const hMatch = /^h([1-6])$/.exec(tag);
              if (hMatch) lAttrs.header = Number(hMatch[1]);
              if (tag === "blockquote") lAttrs.blockquote = true;
              if (node.style && node.style.textAlign) lAttrs.align = node.style.textAlign;
              emitTextBlock(node, lAttrs);
            }
            continue;
          }

          inlineBuf.push(node);
        } else if (node.nodeType === 3) {
          const text = node.nodeValue || "";
          if (!text) continue;
          if (!text.trim() && !inlineBuf.length) {
            const idx = nodes.indexOf(node);
            const nextM = nodes.slice(idx + 1).find((n) => n.nodeType === 1 || String(n.nodeValue || "").trim());
            const isNextBlock = nextM && nextM.nodeType === 1 && (blockTags.has(nextM.tagName.toLowerCase()) || nextM.classList?.contains("theory-atomic-block"));
            if (!nextM || isNextBlock) continue;
          }
          inlineBuf.push(node);
        }
      }
      flushInline();
    };

    processNodes(Array.from(editor.childNodes || []));

    // Coalesce adjacent string ops with identical attrs
    const normalized = [];
    for (const op of ops) {
      if (!op || !("insert" in op)) continue;
      if (typeof op.insert === "object" && op.insert) {
        normalized.push(op);
        continue;
      }
      if (typeof op.insert !== "string" || !op.insert) continue;
      const prev = normalized[normalized.length - 1];
      if (
        prev &&
        typeof prev.insert === "string" &&
        op.insert !== "\n" &&
        !prev.insert.endsWith("\n") &&
        areAttrsEqual(prev.attributes, op.attributes)
      ) {
        prev.insert += op.insert;
      } else {
        normalized.push(op);
      }
    }
    return normalized.length ? { ops: normalized } : { ops: [{ insert: "\n" }] };
  }

  // ---------------------------------------------------------------------------
  // Delta Stats
  // ---------------------------------------------------------------------------
  function extractDeltaStats(delta) {
    const out = { words: 0, chars: 0, images: 0, tables: 0, codeBlocks: 0, callouts: 0, dividers: 0, preview: "" };
    if (!delta || !Array.isArray(delta.ops)) return out;
    const chunks = [];
    const pushSegs = (segs) => {
      if (!Array.isArray(segs)) return;
      for (const s of segs) {
        if (s && typeof s.text === "string" && s.text) chunks.push(s.text);
      }
    };
    for (const op of delta.ops) {
      const ins = op && op.insert;
      if (typeof ins === "string") chunks.push(ins);
      else if (ins && typeof ins === "object") {
        if (ins.image) out.images++;
        else if (ins.table) {
          out.tables++;
          (ins.table.headers || []).forEach(pushSegs);
          (ins.table.rows || []).forEach((r) => (r || []).forEach(pushSegs));
        } else if (ins.code_block) {
          out.codeBlocks++;
          if (ins.code_block.code) chunks.push(String(ins.code_block.code));
        } else if (ins.callout) {
          out.callouts++;
          if (ins.callout.title) chunks.push(String(ins.callout.title));
          pushSegs(ins.callout.body);
        } else if (ins.divider === true) {
          out.dividers++;
        }
      }
    }
    const joined = chunks.join(" ").replace(/\r/g, " ").replace(/\n/g, " ").replace(/\s+/g, " ").trim();
    out.chars = joined.length;
    out.words = joined ? joined.split(/\s+/).filter(Boolean).length : 0;
    out.preview = joined.slice(0, 300);
    return out;
  }

  // ---------------------------------------------------------------------------
  // Client-side GFM Markdown parser (for smart Paste)
  // ---------------------------------------------------------------------------
  function splitGfmRow(line) {
    let raw = String(line || "").trim();
    if (raw.startsWith("|")) raw = raw.slice(1);
    if (raw.endsWith("|")) {
      let bs = 0;
      for (let k = raw.length - 2; k >= 0 && raw[k] === "\\"; k--) bs++;
      if (bs % 2 === 0) raw = raw.slice(0, -1);
    }
    const cells = [];
    let buf = "";
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] === "\\" && i + 1 < raw.length && raw[i + 1] === "|") {
        buf += "|";
        i++;
      } else if (raw[i] === "|") {
        cells.push(buf.trim());
        buf = "";
      } else {
        buf += raw[i];
      }
    }
    cells.push(buf.trim());
    return cells;
  }

  function parseGfmDelim(line) {
    if (!line || !line.includes("-")) return null;
    const cells = splitGfmRow(line);
    if (!cells.length) return null;
    const aligns = [];
    for (const c of cells) {
      if (!/^:?-{1,}:?$/.test(c.trim())) return null;
      const l = c.startsWith(":");
      const r = c.endsWith(":");
      aligns.push(l && r ? "center" : r ? "right" : "left");
    }
    return aligns;
  }

  function looksLikeBlockMarkdown(text) {
    if (!text || text.length < 4) return false;
    const lines = String(text).replace(/\r\n/g, "\n").split("\n");
    if (lines.some((ln) => /^ {0,3}(`{3,}|~{3,})/.test(ln))) return true;
    if (lines.some((ln) => /^ {0,3}> \[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i.test(ln))) return true;
    for (let i = 0; i < lines.length - 1; i++) {
      if (lines[i].includes("|") && parseGfmDelim(lines[i + 1])) return true;
    }
    const blockHits = lines.filter((ln) => /^ {0,3}(#{1,6}\s+|-\s+\[[ xX]\]\s+|(?:---|\*\*\*|___)\s*$)/.test(ln)).length;
    return blockHits >= 1 && lines.length >= 2;
  }

  function parseMdInlineSegments(text) {
    const segs = [];
    const push = (txt, attrs) => {
      if (!txt) return;
      const s = { text: txt };
      if (attrs && Object.keys(attrs).length) s.attrs = attrs;
      if (segs.length && areAttrsEqual(segs[segs.length - 1].attrs, s.attrs)) segs[segs.length - 1].text += txt;
      else segs.push(s);
    };
    const tokenRe = /<br\s*\/?>|`([^`]+)`|\*\*([^*]+)\*\*|~~([^~]+)~~|\*([^*\n]+)\*|\[([^\]]+)\]\(([^)\s]+)\)/gi;
    let lastIdx = 0;
    let m;
    while ((m = tokenRe.exec(text)) !== null) {
      if (m.index > lastIdx) push(text.slice(lastIdx, m.index));
      if (/^<br/i.test(m[0])) push("\r");
      else if (m[1] !== undefined) push(m[1], { code: true });
      else if (m[2] !== undefined) push(m[2], { bold: true });
      else if (m[3] !== undefined) push(m[3], { strike: true });
      else if (m[4] !== undefined) push(m[4], { italic: true });
      else if (m[5] !== undefined) {
        const safeUrl = sanitizeLinkUrl(m[6]);
        push(m[5], safeUrl ? { link: safeUrl } : undefined);
      }
      lastIdx = tokenRe.lastIndex;
    }
    if (lastIdx < text.length) push(text.slice(lastIdx));
    return segs;
  }

  function parseMarkdownToDelta(rawText) {
    const lines = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    const ops = [];
    const pushInline = (str, lineAttrs) => {
      parseMdInlineSegments(str).forEach((s) => {
        const op = { insert: s.text };
        if (s.attrs) op.attributes = s.attrs;
        ops.push(op);
      });
      if (lineAttrs && Object.keys(lineAttrs).length) ops.push({ insert: "\n", attributes: lineAttrs });
      else ops.push({ insert: "\n" });
    };

    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) { i++; continue; }

      const fenceM = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (fenceM) {
        const ch = fenceM[1][0];
        const flen = fenceM[1].length;
        const lang = (fenceM[2] || "").trim().split(/\s+/)[0].toLowerCase();
        const codeLines = [];
        i++;
        while (i < lines.length) {
          if (new RegExp(`^ {0,3}${ch}{${flen},}[ \\t]*$`).test(lines[i])) { i++; break; }
          codeLines.push(lines[i]);
          i++;
        }
        ops.push({ insert: { code_block: { language: lang, code: codeLines.join("\n") } } });
        ops.push({ insert: "\n" });
        continue;
      }

      if (/^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line)) {
        ops.push({ insert: { divider: true } });
        ops.push({ insert: "\n" });
        i++;
        continue;
      }

      const hM = /^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/.exec(line);
      if (hM) {
        pushInline(hM[2].trim(), { header: hM[1].length });
        i++;
        continue;
      }

      if (i + 1 < lines.length && line.includes("|")) {
        const aligns = parseGfmDelim(lines[i + 1]);
        if (aligns) {
          const hRaw = splitGfmRow(line);
          const cols = Math.min(MAX_TABLE_COLS, Math.max(aligns.length, hRaw.length));
          const normAlign = [];
          const headers = [];
          for (let c = 0; c < cols; c++) {
            normAlign.push(aligns[c] || "left");
            headers.push(parseMdInlineSegments(hRaw[c] || ""));
          }
          i += 2;
          const rows = [];
          while (i < lines.length && lines[i].trim() && lines[i].includes("|") && rows.length < MAX_TABLE_ROWS) {
            const rRaw = splitGfmRow(lines[i]);
            const row = [];
            for (let c = 0; c < cols; c++) row.push(parseMdInlineSegments(rRaw[c] || ""));
            rows.push(row);
            i++;
          }
          ops.push({ insert: { table: { has_header: true, align: normAlign, headers, rows } } });
          ops.push({ insert: "\n" });
          continue;
        }
      }

      const bqM = /^ {0,3}> ?(.*)$/.exec(line);
      if (bqM) {
        const bqLines = [];
        while (i < lines.length) {
          const m = /^ {0,3}> ?(.*)$/.exec(lines[i]);
          if (!m) break;
          bqLines.push(m[1]);
          i++;
        }
        const aM = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:[ \t]+(.*))?$/i.exec((bqLines[0] || "").trim());
        if (aM) {
          ops.push({
            insert: {
              callout: {
                kind: aM[1].toLowerCase(),
                title: (aM[2] || "").trim(),
                body: parseMdInlineSegments(bqLines.slice(1).join("\r")),
              },
            },
          });
          ops.push({ insert: "\n" });
        } else {
          bqLines.forEach((bl) => { if (bl.trim()) pushInline(bl.trim(), { blockquote: true }); });
        }
        continue;
      }

      const listM = /^([ \t]*)([-*+]|\d+[.)])[ \t]+(.*)$/.exec(line);
      if (listM) {
        const indent = Math.min(4, Math.floor(listM[1].replace(/\t/g, "    ").length / 2));
        const attrs = {};
        let body = listM[3];
        if (/^\d/.test(listM[2])) attrs.list = "ordered";
        else {
          const tM = /^\[([ xX])\][ \t]+(.*)$/.exec(body);
          if (tM) {
            attrs.list = tM[1].toLowerCase() === "x" ? "checked" : "unchecked";
            body = tM[2];
          } else attrs.list = "bullet";
        }
        if (indent > 0) attrs.indent = indent;
        pushInline(body.trim(), attrs);
        i++;
        continue;
      }

      pushInline(line.trim(), {});
      i++;
    }
    return ops.length ? { ops } : EMPTY_DELTA;
  }

  // ---------------------------------------------------------------------------
  // Clean Word / HTML Paste (now preserves <table>, <pre><code>, <hr>, links)
  // ---------------------------------------------------------------------------
  function cleanWordHtml(html, legacyNormalizer) {
    if (!html) return "";
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");
    if (typeof legacyNormalizer === "function") legacyNormalizer(doc);

    // Drop dangerous/meta nodes
    doc.body.querySelectorAll("script, style, meta, link, title, iframe, object, embed, noscript").forEach((el) => el.remove());

    // Convert Word headings
    doc.body.querySelectorAll("p, div").forEach((el) => {
      const cls = String(el.getAttribute("class") || "");
      const m = cls.match(/(?:MsoHeading|Heading)([1-6])/i);
      if (m) {
        const h = doc.createElement(`h${m[1]}`);
        while (el.firstChild) h.appendChild(el.firstChild);
        el.parentNode.replaceChild(h, el);
      }
    });

    // Convert <table> into isolated TheoryDelta v2 table wrapper
    doc.body.querySelectorAll("table").forEach((tbl) => {
      if (tbl.closest(".theory-table-block")) return;
      const trs = Array.from(tbl.querySelectorAll("tr"));
      if (!trs.length) { tbl.remove(); return; }
      const theadTr = tbl.querySelector("thead tr");
      const allRows = trs;
      const matrix = [];
      let maxCols = 0;
      allRows.forEach((tr) => {
        const cells = Array.from(tr.querySelectorAll(":scope > th, :scope > td"));
        const rowSegs = cells.map((cell) => {
          const ops = [];
          collectInlineOps(cell, {}, ops, { inCell: true });
          return opsToInlineSegments(ops);
        });
        maxCols = Math.max(maxCols, rowSegs.length);
        matrix.push({ isHeader: tr === theadTr || cells.every((c) => c.tagName.toLowerCase() === "th"), cells: rowSegs });
      });
      const cols = Math.min(MAX_TABLE_COLS, maxCols);
      if (cols <= 0) { tbl.remove(); return; }
      const padRow = (r) => {
        const out = [];
        for (let c = 0; c < cols; c++) out.push(r[c] || []);
        return out;
      };
      const hasHeader = matrix[0].isHeader || matrix.length >= 2;
      const tData = {
        has_header: hasHeader,
        align: new Array(cols).fill("left"),
        headers: hasHeader ? padRow(matrix[0].cells) : [],
        rows: (hasHeader ? matrix.slice(1) : matrix).slice(0, MAX_TABLE_ROWS).map((m) => padRow(m.cells)),
      };
      const wrap = doc.createElement("div");
      wrap.innerHTML = renderTableHtml(tData, { mode: "editor" });
      if (wrap.firstElementChild) tbl.parentNode.replaceChild(wrap.firstElementChild, tbl);
    });

    // Convert <pre><code> into atomic code block
    doc.body.querySelectorAll("pre").forEach((pre) => {
      if (pre.closest(".theory-code-block")) return;
      const codeEl = pre.querySelector("code");
      const cls = String((codeEl && codeEl.className) || "");
      const lm = cls.match(/(?:language|lang)-([a-zA-Z0-9_+#.-]+)/i);
      const wrap = doc.createElement("div");
      wrap.innerHTML = renderCodeBlockHtml({ language: lm ? lm[1].toLowerCase() : "", code: pre.textContent || "" }, { mode: "editor" });
      if (wrap.firstElementChild) pre.parentNode.replaceChild(wrap.firstElementChild, pre);
    });

    // Convert <hr> into atomic divider
    doc.body.querySelectorAll("hr").forEach((hr) => {
      if (hr.closest(".theory-divider-block")) return;
      const wrap = doc.createElement("div");
      wrap.innerHTML = renderDividerHtml({ mode: "editor" });
      if (wrap.firstElementChild) hr.parentNode.replaceChild(wrap.firstElementChild, hr);
    });

    // Clean non-atomic element attributes
    const cleanEl = (el) => {
      if (el.classList && el.classList.contains("theory-atomic-block")) return;
      const keepAttrs = ["src", "alt", "href", "title", "data-path", "data-asset-url"];
      const keepStyles = ["text-align", "color", "background-color", "font-weight", "font-style", "text-decoration"];
      const savedS = {};
      if (el.style) keepStyles.forEach((p) => { const v = el.style.getPropertyValue(p); if (v) savedS[p] = v; });
      const savedA = {};
      keepAttrs.forEach((a) => {
        const v = el.getAttribute(a);
        if (v !== null && v !== undefined) {
          if (a === "href") { const s = sanitizeLinkUrl(v); if (s) savedA[a] = s; }
          else savedA[a] = v;
        }
      });
      while (el.attributes && el.attributes.length) el.removeAttribute(el.attributes[0].name);
      Object.entries(savedA).forEach(([k, v]) => el.setAttribute(k, v));
      Object.entries(savedS).forEach(([k, v]) => el.style.setProperty(k, v));
      Array.from(el.children || []).forEach(cleanEl);
    };
    cleanEl(doc.body);

    return doc.body.innerHTML;
  }

  // ---------------------------------------------------------------------------
  // Interactive Table & Atomic Block Editing Controller
  // ---------------------------------------------------------------------------
  function placeCaret(el, atEnd = false) {
    if (!el) return;
    el.focus();
    const sel = global.getSelection();
    if (!sel) return;
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(!atEnd);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function createAtomicElement(html) {
    const tmp = document.createElement("div");
    tmp.innerHTML = html;
    return tmp.firstElementChild;
  }

  function createTableElement(cols, rows, hasHeader, opts = {}) {
    const c = Math.max(1, Math.min(MAX_TABLE_COLS, Number(cols) || 3));
    const r = Math.max(1, Math.min(MAX_TABLE_ROWS, Number(rows) || 3));
    const dataRows = hasHeader ? Math.max(1, r - 1) : r;
    const tableData = {
      has_header: Boolean(hasHeader),
      align: new Array(c).fill("left"),
      headers: hasHeader ? Array.from({ length: c }, () => []) : [],
      rows: Array.from({ length: dataRows }, () => Array.from({ length: c }, () => [])),
    };
    return createAtomicElement(renderTableHtml(tableData, { mode: "editor", enableBlockBindChip: Boolean(opts.enableBlockBindChip) }));
  }

  function insertAtomicBlockAtSelection(editor, blockEl, callbacks = {}) {
    if (!editor || !blockEl) return;
    if (typeof callbacks.beforeMutate === "function") callbacks.beforeMutate();

    const sel = global.getSelection();
    let anchorBlock = null;
    if (sel && sel.rangeCount && editor.contains(sel.anchorNode)) {
      const el = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
      if (el && el.closest(".theory-atomic-block")) {
        anchorBlock = el.closest(".theory-atomic-block");
      } else if (el) {
        let cur = el;
        while (cur && cur.parentElement !== editor) cur = cur.parentElement;
        if (cur && cur.parentElement === editor) anchorBlock = cur;
      }
    }

    const afterP = document.createElement("p");
    afterP.innerHTML = "<br>";
    if (anchorBlock && anchorBlock.parentElement === editor) {
      anchorBlock.after(blockEl);
      blockEl.after(afterP);
    } else {
      editor.appendChild(blockEl);
      editor.appendChild(afterP);
    }
    ensureDocumentEdges(editor);
    tagEditorLines(editor);

    const firstCell = blockEl.querySelector(".theory-table-cell-editor, .theory-code-block__pre, .theory-callout-block__body");
    if (firstCell) placeCaret(firstCell, false);
    else placeCaret(afterP, false);

    if (typeof callbacks.afterMutate === "function") callbacks.afterMutate();
  }

  function getActiveTableContext(editor) {
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount || !editor) return null;
    const node = sel.anchorNode;
    const el = node ? (node.nodeType === 1 ? node : node.parentElement) : null;
    if (!el || !editor.contains(el)) return null;
    const cellEditor = el.closest(".theory-table-cell-editor");
    if (!cellEditor) return null;
    const cell = cellEditor.closest("th, td");
    const row = cell ? cell.closest("tr") : null;
    const table = row ? row.closest("table.theory-table") : null;
    const block = table ? table.closest(".theory-table-block") : null;
    if (!cell || !row || !table || !block) return null;
    const allCells = Array.from(table.querySelectorAll("tr > th, tr > td"));
    const rowCells = Array.from(row.querySelectorAll(":scope > th, :scope > td"));
    const colIdx = rowCells.indexOf(cell);
    return { block, table, row, cell, cellEditor, allCells, rowCells, colIdx };
  }

  function makeCellEl(tagName, colIdx, align) {
    const cell = document.createElement(tagName);
    cell.setAttribute("data-align", align || "left");
    if (tagName === "th") cell.setAttribute("scope", "col");
    const inner = document.createElement("div");
    inner.className = "theory-table-cell-editor";
    inner.setAttribute("contenteditable", "true");
    inner.setAttribute("data-col-idx", String(colIdx));
    if (tagName === "th") inner.setAttribute("data-placeholder", wt("te.tbl_header_placeholder", "Заголовок"));
    cell.appendChild(inner);
    return cell;
  }

  function syncTableColumnMetadata(table) {
    const rows = Array.from(table.querySelectorAll("tr"));
    rows.forEach((tr) => {
      Array.from(tr.querySelectorAll(":scope > th, :scope > td")).forEach((cell, ci) => {
        const inner = cell.querySelector(".theory-table-cell-editor");
        if (inner) inner.setAttribute("data-col-idx", String(ci));
      });
    });
  }

  function performTableAction(editor, action, value, callbacks = {}) {
    const ctx = getActiveTableContext(editor);
    if (!ctx) return false;
    const { block, table, row, colIdx } = ctx;
    if (typeof callbacks.beforeMutate === "function") callbacks.beforeMutate();

    const getColCount = () => {
      const firstRow = table.querySelector("tr");
      return firstRow ? firstRow.querySelectorAll(":scope > th, :scope > td").length : 0;
    };
    const getColAlign = (ci) => {
      const firstRow = table.querySelector("tr");
      const c = firstRow ? firstRow.querySelectorAll(":scope > th, :scope > td")[ci] : null;
      return (c && c.getAttribute("data-align")) || "left";
    };

    if (action === "add-row-above" || action === "add-row-below") {
      if (action === "add-row-above" && row.closest("thead")) {
        return false;
      }
      const tbody = table.querySelector("tbody") || table;
      if (tbody.querySelectorAll("tr").length >= MAX_TABLE_ROWS) return false;
      const newTr = document.createElement("tr");
      const cols = getColCount();
      for (let c = 0; c < cols; c++) newTr.appendChild(makeCellEl("td", c, getColAlign(c)));
      if (row.closest("thead")) {
        tbody.insertBefore(newTr, tbody.firstElementChild);
      } else if (action === "add-row-above") {
        row.before(newTr);
      } else {
        row.after(newTr);
      }
      const focusTarget = newTr.querySelectorAll(".theory-table-cell-editor")[Math.min(colIdx, cols - 1)];
      if (focusTarget) placeCaret(focusTarget, false);
    } else if (action === "remove-row") {
      if (row.closest("thead")) {
        return false;
      }
      const allDataRows = Array.from(table.querySelectorAll("tbody tr"));
      if (allDataRows.length <= 1) {
        return false;
      }
      const targetRow = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      const targetCell = targetRow?.querySelectorAll(".theory-table-cell-editor")[colIdx];
      if (targetCell) placeCaret(targetCell, false);
    } else if (action === "add-col-left" || action === "add-col-right") {
      const cols = getColCount();
      if (cols >= MAX_TABLE_COLS) return false;
      const insertAt = action === "add-col-left" ? colIdx : colIdx + 1;
      Array.from(table.querySelectorAll("tr")).forEach((tr) => {
        const isHead = Boolean(tr.closest("thead"));
        const cells = Array.from(tr.querySelectorAll(":scope > th, :scope > td"));
        const newCell = makeCellEl(isHead ? "th" : "td", insertAt, "left");
        if (insertAt >= cells.length) tr.appendChild(newCell);
        else tr.insertBefore(newCell, cells[insertAt]);
      });
      syncTableColumnMetadata(table);
      const focusTarget = row.querySelectorAll(".theory-table-cell-editor")[insertAt];
      if (focusTarget) placeCaret(focusTarget, false);
    } else if (action === "remove-col") {
      const cols = getColCount();
      if (cols <= 1) return false;
      Array.from(table.querySelectorAll("tr")).forEach((tr) => {
        const cells = tr.querySelectorAll(":scope > th, :scope > td");
        if (cells[colIdx]) cells[colIdx].remove();
      });
      syncTableColumnMetadata(table);
      const focusIdx = Math.max(0, Math.min(colIdx, cols - 2));
      const focusTarget = row.querySelectorAll(".theory-table-cell-editor")[focusIdx];
      if (focusTarget) placeCaret(focusTarget, false);
    } else if (action === "toggle-header") {
      let thead = table.querySelector("thead");
      let tbody = table.querySelector("tbody");
      if (!tbody) {
        tbody = document.createElement("tbody");
        table.appendChild(tbody);
      }
      const wasInHead = Boolean(row.closest("thead"));
      const bodyRowsBefore = Array.from(tbody.querySelectorAll("tr"));
      const bodyRowIdx = wasInHead ? -1 : bodyRowsBefore.indexOf(row);

      if (thead && thead.querySelector("tr")) {
        const hRow = thead.querySelector("tr");
        const movedTr = document.createElement("tr");
        Array.from(hRow.querySelectorAll(":scope > th, :scope > td")).forEach((oldTh, ci) => {
          const td = document.createElement("td");
          td.setAttribute("data-align", oldTh.getAttribute("data-align") || "left");
          const oldInner = oldTh.querySelector(".theory-table-cell-editor");
          const inner = document.createElement("div");
          inner.className = "theory-table-cell-editor";
          inner.setAttribute("contenteditable", "true");
          inner.setAttribute("data-col-idx", String(ci));
          inner.innerHTML = oldInner ? oldInner.innerHTML : oldTh.innerHTML;
          td.appendChild(inner);
          movedTr.appendChild(td);
        });
        tbody.insertBefore(movedTr, tbody.firstElementChild);
        thead.remove();
        table.setAttribute("data-has-header", "0");
        syncTableColumnMetadata(table);
        const focusRow = wasInHead ? movedTr : row;
        const f = focusRow?.querySelectorAll(".theory-table-cell-editor")[colIdx];
        if (f) placeCaret(f, false);
      } else {
        const firstBodyTr = tbody.querySelector("tr");
        if (!firstBodyTr) return false;
        thead = document.createElement("thead");
        const newHRow = document.createElement("tr");
        Array.from(firstBodyTr.querySelectorAll(":scope > td, :scope > th")).forEach((oldTd, ci) => {
          const th = document.createElement("th");
          th.setAttribute("scope", "col");
          th.setAttribute("data-align", oldTd.getAttribute("data-align") || "left");
          const oldInner = oldTd.querySelector(".theory-table-cell-editor");
          const inner = document.createElement("div");
          inner.className = "theory-table-cell-editor";
          inner.setAttribute("contenteditable", "true");
          inner.setAttribute("data-col-idx", String(ci));
          inner.setAttribute("data-placeholder", wt("te.tbl_header_placeholder", "Заголовок"));
          inner.innerHTML = oldInner ? oldInner.innerHTML : oldTd.innerHTML;
          th.appendChild(inner);
          newHRow.appendChild(th);
        });
        thead.appendChild(newHRow);
        table.insertBefore(thead, tbody);
        firstBodyTr.remove();
        if (!tbody.querySelector("tr")) {
          const blankTr = document.createElement("tr");
          for (let c = 0; c < getColCount(); c++) blankTr.appendChild(makeCellEl("td", c, getColAlign(c)));
          tbody.appendChild(blankTr);
        }
        table.setAttribute("data-has-header", "1");
        syncTableColumnMetadata(table);
        const focusRow = bodyRowIdx === 0 ? newHRow : row;
        const f = focusRow?.querySelectorAll(".theory-table-cell-editor")[colIdx];
        if (f) placeCaret(f, false);
      }
    } else if (action === "align-col") {
      const nextAlign = ["left", "center", "right"].includes(value) ? value : "left";
      Array.from(table.querySelectorAll("tr")).forEach((tr) => {
        const cell = tr.querySelectorAll(":scope > th, :scope > td")[colIdx];
        if (cell) cell.setAttribute("data-align", nextAlign);
      });
    } else if (action === "delete-table") {
      const fallback = block.nextElementSibling || block.previousElementSibling;
      block.remove();
      ensureDocumentEdges(editor);
      if (fallback) placeCaret(fallback, false);
    }

    tagEditorLines(editor);
    if (typeof callbacks.afterMutate === "function") callbacks.afterMutate();
    return true;
  }

  function handleTableAndAtomicKeydown(event, editor, callbacks = {}) {
    if (!editor) return false;
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount) return false;
    const el = sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement;
    if (!el || !editor.contains(el)) return false;

    // Code block Tab inserts 4 spaces instead of leaving editor
    const codePre = el.closest(".theory-code-block__pre");
    if (codePre && event.key === "Tab") {
      event.preventDefault();
      document.execCommand("insertText", false, "    ");
      if (typeof callbacks.afterMutate === "function") callbacks.afterMutate();
      return true;
    }

    // Checklist Enter / Backspace / Tab keyboard ergonomics
    const checkText = el.closest(".theory-checklist-text");
    const checkItem = checkText ? checkText.closest("li.theory-checklist-item") : null;
    if (checkText && checkItem && editor.contains(checkItem)) {
      const ul = checkItem.closest("ul.theory-checklist");
      const exitChecklistItemToParagraph = (htmlContent) => {
        const p = document.createElement("p");
        p.innerHTML = htmlContent && htmlContent.replace(/<br\s*\/?>/gi, "").trim() ? htmlContent : "<br>";
        if (ul) {
          const siblings = Array.from(ul.children);
          const idx = siblings.indexOf(checkItem);
          const afterItems = siblings.slice(idx + 1);
          checkItem.remove();
          if (ul.children.length === 0) {
            ul.replaceWith(p);
          } else if (afterItems.length === 0) {
            ul.after(p);
          } else {
            const tailUl = document.createElement("ul");
            tailUl.className = "theory-checklist";
            afterItems.forEach((it) => tailUl.appendChild(it));
            ul.after(p);
            p.after(tailUl);
          }
        } else {
          checkItem.replaceWith(p);
        }
        ensureDocumentEdges(editor);
        tagEditorLines(editor);
        placeCaret(p, false);
      };

      if (event.key === "Tab") {
        event.preventDefault();
        if (typeof callbacks.beforeMutate === "function") callbacks.beforeMutate();
        const curIndent = Math.max(0, Math.min(4, Number(checkItem.getAttribute("data-theory-indent")) || 0));
        const nextIndent = event.shiftKey ? Math.max(0, curIndent - 1) : Math.min(4, curIndent + 1);
        if (nextIndent > 0) checkItem.setAttribute("data-theory-indent", String(nextIndent));
        else checkItem.removeAttribute("data-theory-indent");
        if (typeof callbacks.afterMutate === "function") callbacks.afterMutate();
        return true;
      }

      if (event.key === "Enter" && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        if (typeof callbacks.beforeMutate === "function") callbacks.beforeMutate();
        const plainText = (checkText.textContent || "").replace(/[\s\u00A0\u200B]+/g, "");
        if (!plainText) {
          exitChecklistItemToParagraph("<br>");
          if (typeof callbacks.afterMutate === "function") callbacks.afterMutate();
          return true;
        }
        const range = sel.getRangeAt(0);
        const tailRange = document.createRange();
        tailRange.selectNodeContents(checkText);
        tailRange.setStart(range.endContainer, range.endOffset);
        const tailFrag = tailRange.extractContents();
        if (!checkText.innerHTML.trim()) checkText.innerHTML = "<br>";

        const newLi = document.createElement("li");
        newLi.className = "theory-checklist-item";
        newLi.setAttribute("data-checked", "false");
        newLi.setAttribute("contenteditable", "false");
        const curIndent = checkItem.getAttribute("data-theory-indent");
        if (curIndent) newLi.setAttribute("data-theory-indent", curIndent);
        newLi.innerHTML = `<input type="checkbox" class="theory-checklist-toggle" data-theory-action="toggle-check" /><span class="theory-checklist-text" contenteditable="true"></span>`;
        const newSpan = newLi.querySelector(".theory-checklist-text");
        newSpan.appendChild(tailFrag);
        if (!newSpan.innerHTML.trim()) newSpan.innerHTML = "<br>";
        checkItem.after(newLi);
        tagEditorLines(editor);
        placeCaret(newSpan, false);
        if (typeof callbacks.afterMutate === "function") callbacks.afterMutate();
        return true;
      }

      if (event.key === "Backspace" && sel.isCollapsed) {
        const range = sel.getRangeAt(0);
        const preRange = document.createRange();
        preRange.selectNodeContents(checkText);
        preRange.setEnd(range.startContainer, range.startOffset);
        const beforeText = preRange.toString().replace(/\u200B/g, "");
        if (!beforeText) {
          event.preventDefault();
          if (typeof callbacks.beforeMutate === "function") callbacks.beforeMutate();
          exitChecklistItemToParagraph(checkText.innerHTML);
          if (typeof callbacks.afterMutate === "function") callbacks.afterMutate();
          return true;
        }
      }
    }

    const ctx = getActiveTableContext(editor);
    if (!ctx) return false;
    const { block, table, row, cell, allCells, rowCells, colIdx } = ctx;

    // Ctrl+Enter / Cmd+Enter exits table to paragraph below
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      let nextP = block.nextElementSibling;
      if (!nextP || nextP.classList.contains("theory-atomic-block")) {
        nextP = document.createElement("p");
        nextP.innerHTML = "<br>";
        block.after(nextP);
      }
      tagEditorLines(editor);
      placeCaret(nextP, false);
      return true;
    }

    // Enter inside a cell inserts a soft <br> without creating nested block tags
    if (event.key === "Enter" && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      if (typeof callbacks.beforeMutate === "function") callbacks.beforeMutate();
      document.execCommand("insertLineBreak");
      if (typeof callbacks.afterMutate === "function") callbacks.afterMutate();
      return true;
    }

    // Tab / Shift+Tab navigation across cells; Tab in last cell appends a new row
    if (event.key === "Tab") {
      event.preventDefault();
      const idx = allCells.indexOf(cell);
      if (event.shiftKey) {
        if (idx > 0) {
          const prevInner = allCells[idx - 1].querySelector(".theory-table-cell-editor");
          if (prevInner) placeCaret(prevInner, true);
        }
      } else if (idx < allCells.length - 1) {
        const nextInner = allCells[idx + 1].querySelector(".theory-table-cell-editor");
        if (nextInner) placeCaret(nextInner, false);
      } else {
        performTableAction(editor, "add-row-below", null, callbacks);
      }
      return true;
    }

    // ArrowUp on first row / ArrowDown on last row moves caret out of table
    const allTrs = Array.from(table.querySelectorAll("tr"));
    const rowIdx = allTrs.indexOf(row);
    if (event.key === "ArrowUp" && rowIdx === 0 && sel.isCollapsed) {
      const range = sel.getRangeAt(0);
      const cellRect = ctx.cellEditor.getBoundingClientRect();
      const caretRect = range.getBoundingClientRect();
      if (!caretRect.height || caretRect.top - cellRect.top < 14) {
        const prev = block.previousElementSibling;
        if (prev) {
          event.preventDefault();
          const prevEditable = prev.classList.contains("theory-atomic-block")
            ? prev.querySelector(".theory-table-cell-editor, .theory-code-block__pre, .theory-callout-block__body")
            : prev;
          if (prevEditable) placeCaret(prevEditable, true);
          return true;
        }
      }
    }
    if (event.key === "ArrowDown" && rowIdx === allTrs.length - 1 && sel.isCollapsed) {
      const range = sel.getRangeAt(0);
      const cellRect = ctx.cellEditor.getBoundingClientRect();
      const caretRect = range.getBoundingClientRect();
      if (!caretRect.height || cellRect.bottom - caretRect.bottom < 14) {
        const next = block.nextElementSibling;
        if (next) {
          event.preventDefault();
          const nextEditable = next.classList.contains("theory-atomic-block")
            ? next.querySelector(".theory-table-cell-editor, .theory-code-block__pre, .theory-callout-block__body")
            : next;
          if (nextEditable) placeCaret(nextEditable, false);
          return true;
        }
      }
    }
    return false;
  }

  function handlePasteIntoTableCell(event, editor, callbacks = {}) {
    const ctx = getActiveTableContext(editor);
    if (!ctx) return false;
    const plain = event.clipboardData ? event.clipboardData.getData("text/plain") : "";
    if (!plain || (!plain.includes("\t") && !plain.includes("\n"))) return false;
    const tsvRows = plain.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
    if (tsvRows.length && !tsvRows[tsvRows.length - 1]) tsvRows.pop();
    if (tsvRows.length <= 1 && !tsvRows[0]?.includes("\t")) return false;

    event.preventDefault();
    if (typeof callbacks.beforeMutate === "function") callbacks.beforeMutate();

    const { table, row, colIdx } = ctx;
    const allTrs = Array.from(table.querySelectorAll("tr"));
    const startRowIdx = allTrs.indexOf(row);
    const tbody = table.querySelector("tbody") || table;
    const colCount = allTrs[0].querySelectorAll(":scope > th, :scope > td").length;

    tsvRows.forEach((line, rOff) => {
      const values = line.split("\t");
      const targetIdx = startRowIdx + rOff;
      let tr = table.querySelectorAll("tr")[targetIdx];
      if (!tr) {
        if (tbody.querySelectorAll("tr").length >= MAX_TABLE_ROWS) return;
        tr = document.createElement("tr");
        for (let c = 0; c < colCount; c++) tr.appendChild(makeCellEl("td", c, "left"));
        tbody.appendChild(tr);
      }
      const cells = Array.from(tr.querySelectorAll(":scope > th, :scope > td"));
      values.forEach((val, cOff) => {
        const tc = cells[colIdx + cOff];
        if (!tc) return;
        const inner = tc.querySelector(".theory-table-cell-editor");
        if (inner) inner.textContent = val;
      });
    });

    tagEditorLines(editor);
    if (typeof callbacks.afterMutate === "function") callbacks.afterMutate();
    return true;
  }

  function hasTableContent(table) {
    if (!table) return false;
    return Array.from(table.querySelectorAll(".theory-table-cell-editor")).some(
      (cell) => (cell.textContent || "").replace(/[\s\u00A0\u200B]+/g, "").length > 0
    );
  }

  function resetDeleteConfirmBtn(controlsBarEl) {
    if (!controlsBarEl) return;
    const delBtn = controlsBarEl.querySelector('[data-table-action="delete-table"]');
    if (!delBtn) return;
    if (delBtn._confirmTimer) {
      clearTimeout(delBtn._confirmTimer);
      delBtn._confirmTimer = null;
    }
    delete delBtn.dataset.confirmPending;
    delBtn.classList.remove("is-confirm-pending");
    const labelSpan = delBtn.querySelector("span[data-i18n], span:last-child");
    if (labelSpan) {
      labelSpan.textContent = wt("the.tbl_delete", "Удалить таблицу");
    }
  }

  function isSelectionInCodeBlock(editor) {
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount || !editor) return false;
    const node = sel.anchorNode;
    const el = node ? (node.nodeType === 1 ? node : node.parentElement) : null;
    return Boolean(el && editor.contains(el) && el.closest(".theory-code-block__pre"));
  }

  function syncTableControlsBar(editor, controlsBarEl, toolbarRoot) {
    const ctx = getActiveTableContext(editor);
    const inTable = Boolean(ctx);
    const inCode = !inTable && isSelectionInCodeBlock(editor);
    if (controlsBarEl) {
      const wasVisible = controlsBarEl.classList.contains("visible");
      controlsBarEl.classList.toggle("visible", inTable);
      if (!inTable && wasVisible) {
        resetDeleteConfirmBtn(controlsBarEl);
      }
      if (inTable) {
        const inHead = Boolean(ctx.row.closest("thead"));
        const hasHeader = Boolean(ctx.table.querySelector("thead tr"));
        const bodyRowCount = ctx.table.querySelectorAll("tbody tr").length;
        const firstRow = ctx.table.querySelector("tr");
        const colCount = firstRow ? firstRow.querySelectorAll(":scope > th, :scope > td").length : 0;

        const addRowAboveBtn = controlsBarEl.querySelector('[data-table-action="add-row-above"]');
        if (addRowAboveBtn) addRowAboveBtn.disabled = inHead;

        const removeRowBtn = controlsBarEl.querySelector('[data-table-action="remove-row"]');
        if (removeRowBtn) removeRowBtn.disabled = inHead || bodyRowCount <= 1;

        const removeColBtn = controlsBarEl.querySelector('[data-table-action="remove-col"]');
        if (removeColBtn) removeColBtn.disabled = colCount <= 1;

        const hdrBtn = controlsBarEl.querySelector('[data-table-action="toggle-header"]');
        if (hdrBtn) {
          hdrBtn.classList.toggle("active", hasHeader);
          hdrBtn.setAttribute("aria-pressed", String(hasHeader));
        }
        const colAlign = ctx.cell.getAttribute("data-align") || "left";
        controlsBarEl.querySelectorAll("[data-table-align]").forEach((b) => {
          b.classList.toggle("active", b.getAttribute("data-table-align") === colAlign);
        });
      }
    }
    if (toolbarRoot) {
      toolbarRoot.querySelectorAll("[data-disable-in-table]").forEach((el) => {
        el.disabled = inTable || inCode;
      });
      toolbarRoot.querySelectorAll("[data-disable-in-code]").forEach((el) => {
        if (!el.hasAttribute("data-disable-in-table")) {
          el.disabled = inCode;
        }
      });
    }
  }

  function attachRichEditorController(editor, config = {}) {
    if (!editor || editor.dataset.theoryRichAttached === "1") return;
    editor.dataset.theoryRichAttached = "1";

    const callbacks = {
      beforeMutate: config.beforeMutate || null,
      afterMutate: config.afterMutate || null,
    };
    const controlsBarEl = config.tableControlsBar || null;
    const toolbarRoot = config.toolbarRoot || null;

    if (controlsBarEl) {
      controlsBarEl.addEventListener("mousedown", (e) => e.preventDefault());
      controlsBarEl.addEventListener("click", (e) => {
        const btn = e.target instanceof Element ? e.target.closest("[data-table-action], [data-table-align]") : null;
        if (!btn || btn.disabled) return;
        e.preventDefault();
        const alignVal = btn.getAttribute("data-table-align");
        const action = btn.getAttribute("data-table-action");
        if (action === "delete-table") {
          const ctx = getActiveTableContext(editor);
          if (ctx && hasTableContent(ctx.table) && btn.dataset.confirmPending !== "1") {
            btn.dataset.confirmPending = "1";
            btn.classList.add("is-confirm-pending");
            const labelSpan = btn.querySelector("span[data-i18n], span:last-child");
            if (labelSpan) {
              labelSpan.textContent = wt("the.tbl_delete_confirm", "Точно удалить?");
            }
            if (btn._confirmTimer) clearTimeout(btn._confirmTimer);
            btn._confirmTimer = setTimeout(() => resetDeleteConfirmBtn(controlsBarEl), 3500);
            return;
          }
          resetDeleteConfirmBtn(controlsBarEl);
        } else {
          resetDeleteConfirmBtn(controlsBarEl);
        }
        if (alignVal) performTableAction(editor, "align-col", alignVal, callbacks);
        else performTableAction(editor, action, null, callbacks);
        syncTableControlsBar(editor, controlsBarEl, toolbarRoot);
      });
    }

    editor.addEventListener("click", (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;

      const rmBtn = target.closest('[data-theory-action="remove-atomic-block"]');
      if (rmBtn) {
        e.preventDefault();
        e.stopPropagation();
        const blk = rmBtn.closest(".theory-atomic-block");
        if (blk && editor.contains(blk)) {
          if (callbacks.beforeMutate) callbacks.beforeMutate();
          const fallback = blk.nextElementSibling || blk.previousElementSibling;
          blk.remove();
          ensureDocumentEdges(editor);
          tagEditorLines(editor);
          if (fallback) placeCaret(fallback, false);
          if (callbacks.afterMutate) callbacks.afterMutate();
        }
        return;
      }

      const bindChip = target.closest('[data-theory-action="bind-atomic-block"]');
      if (bindChip) {
        e.preventDefault();
        e.stopPropagation();
        const blk = bindChip.closest(".theory-atomic-block");
        if (blk && typeof config.onBindAtomicBlock === "function") {
          tagEditorLines(editor);
          const lineIdx = parseInt(blk.getAttribute("data-line-idx"), 10);
          if (!Number.isNaN(lineIdx)) {
            config.onBindAtomicBlock(lineIdx, blk.getBoundingClientRect(), blk);
          }
        }
        return;
      }

      // Clicking anywhere in a table cell (including empty lower area of a tall row) focuses its cell editor
      const tableCell = target.closest(".theory-table th, .theory-table td");
      if (tableCell && editor.contains(tableCell) && !target.closest(".theory-table-cell-editor")) {
        const cellEditor = tableCell.querySelector(".theory-table-cell-editor");
        if (cellEditor) {
          e.preventDefault();
          placeCaret(cellEditor, true);
          syncTableControlsBar(editor, controlsBarEl, toolbarRoot);
        }
        return;
      }

      // Clicking callout padding outside title/select/button focuses its editable body
      const calloutBlk = target.closest(".theory-callout-block");
      if (
        calloutBlk
        && editor.contains(calloutBlk)
        && !target.closest(".theory-callout-block__body, .theory-callout-block__title, select, button")
      ) {
        const calloutBody = calloutBlk.querySelector(".theory-callout-block__body");
        if (calloutBody) {
          e.preventDefault();
          placeCaret(calloutBody, true);
        }
      }
    });

    editor.addEventListener("change", (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target) return;
      if (target.matches('[data-theory-action="toggle-check"]')) {
        const li = target.closest(".theory-checklist-item");
        if (li) li.setAttribute("data-checked", target.checked ? "true" : "false");
        if (callbacks.afterMutate) callbacks.afterMutate();
      } else if (target.matches('[data-theory-action="code-lang"]')) {
        const blk = target.closest(".theory-code-block");
        if (blk) blk.setAttribute("data-code-lang", target.value || "");
        if (callbacks.afterMutate) callbacks.afterMutate();
      } else if (target.matches('[data-theory-action="callout-kind"]')) {
        const blk = target.closest(".theory-callout-block");
        if (blk) blk.setAttribute("data-callout-kind", target.value || "note");
        if (callbacks.afterMutate) callbacks.afterMutate();
      }
    });

    editor.addEventListener("keydown", (e) => {
      handleTableAndAtomicKeydown(e, editor, callbacks);
    });

    editor.addEventListener("paste", (e) => {
      if (handlePasteIntoTableCell(e, editor, callbacks)) return;
      // Plain text Markdown auto-parse outside tables/code blocks
      const html = e.clipboardData ? e.clipboardData.getData("text/html") : "";
      const plain = e.clipboardData ? e.clipboardData.getData("text/plain") : "";
      const inCode = e.target instanceof Element && e.target.closest(".theory-code-block__pre");
      if (inCode && plain) {
        e.preventDefault();
        if (callbacks.beforeMutate) callbacks.beforeMutate();
        document.execCommand("insertText", false, plain);
        if (callbacks.afterMutate) callbacks.afterMutate();
        return;
      }
      if (!html && plain && looksLikeBlockMarkdown(plain)) {
        const sel = global.getSelection();
        const inTable = sel && sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement)?.closest(".theory-table-cell-editor");
        if (!inTable) {
          e.preventDefault();
          if (callbacks.beforeMutate) callbacks.beforeMutate();
          const mdDelta = parseMarkdownToDelta(plain);
          const mdHtml = renderDeltaToHtml(mdDelta, { mode: "editor", enableBlockBindChip: Boolean(config.enableBlockBindChip) });
          document.execCommand("insertHTML", false, mdHtml);
          ensureDocumentEdges(editor);
          tagEditorLines(editor);
          if (callbacks.afterMutate) callbacks.afterMutate();
        }
      }
    });

    if (typeof config.onFileDrop === "function") {
      let dragDepth = 0;
      editor.addEventListener("dragenter", (e) => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files")) {
          dragDepth++;
          editor.classList.add("is-file-dragover");
        }
      });
      editor.addEventListener("dragover", (e) => {
        if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files")) {
          e.preventDefault();
        }
      });
      editor.addEventListener("dragleave", () => {
        dragDepth = Math.max(0, dragDepth - 1);
        if (!dragDepth) editor.classList.remove("is-file-dragover");
      });
      editor.addEventListener("drop", (e) => {
        dragDepth = 0;
        editor.classList.remove("is-file-dragover");
        const files = e.dataTransfer && e.dataTransfer.files;
        if (files && files.length) {
          const file = files[0];
          const name = String(file.name || "").toLowerCase();
          if (/\.(md|markdown|docx|html|htm|txt|zip)$/.test(name)) {
            e.preventDefault();
            config.onFileDrop(file);
          }
        }
      });
    }

    const syncNow = () => syncTableControlsBar(editor, controlsBarEl, toolbarRoot);
    document.addEventListener("selectionchange", () => {
      if (document.activeElement && (document.activeElement === editor || editor.contains(document.activeElement))) {
        syncNow();
      } else if (controlsBarEl && controlsBarEl.classList.contains("visible")) {
        syncNow();
      }
    });
    editor.addEventListener("focus", syncNow);
    editor.addEventListener("mouseup", syncNow);
    editor.addEventListener("keyup", syncNow);
  }

  function toggleChecklistAtSelection(editor, callbacks = {}) {
    if (!editor) return;
    if (getActiveTableContext(editor)) return;
    if (callbacks.beforeMutate) callbacks.beforeMutate();
    const sel = global.getSelection();
    let block = null;
    if (sel && sel.rangeCount && editor.contains(sel.anchorNode)) {
      const el = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
      block = el ? el.closest("li, p, div, h1, h2, h3, h4, h5, h6, blockquote") : null;
    }
    if (!block || block === editor) {
      const ul = document.createElement("ul");
      ul.className = "theory-checklist";
      ul.innerHTML = `<li class="theory-checklist-item" data-checked="false" contenteditable="false"><input type="checkbox" class="theory-checklist-toggle" data-theory-action="toggle-check" /><span class="theory-checklist-text" contenteditable="true"><br></span></li>`;
      editor.appendChild(ul);
      placeCaret(ul.querySelector(".theory-checklist-text"), false);
    } else if (block.classList.contains("theory-checklist-item")) {
      const p = document.createElement("p");
      const textSpan = block.querySelector(".theory-checklist-text");
      p.innerHTML = textSpan ? textSpan.innerHTML : "<br>";
      const ul = block.closest("ul");
      if (ul && ul.children.length === 1) ul.replaceWith(p);
      else {
        ul.after(p);
        block.remove();
      }
      placeCaret(p, false);
    } else {
      const ul = document.createElement("ul");
      ul.className = "theory-checklist";
      const li = document.createElement("li");
      li.className = "theory-checklist-item";
      li.setAttribute("data-checked", "false");
      li.setAttribute("contenteditable", "false");
      li.innerHTML = `<input type="checkbox" class="theory-checklist-toggle" data-theory-action="toggle-check" /><span class="theory-checklist-text" contenteditable="true">${block.innerHTML || "<br>"}</span>`;
      ul.appendChild(li);
      block.replaceWith(ul);
      placeCaret(li.querySelector(".theory-checklist-text"), true);
    }
    tagEditorLines(editor);
    if (callbacks.afterMutate) callbacks.afterMutate();
  }

  const HIGHLIGHT_SWATCHES = [
    { color: "rgba(250, 204, 21, 0.34)", labelKey: "the.hl_yellow", fallback: "Yellow" },
    { color: "rgba(34, 197, 94, 0.26)", labelKey: "the.hl_green", fallback: "Green" },
    { color: "rgba(59, 130, 246, 0.24)", labelKey: "the.hl_blue", fallback: "Blue" },
    { color: "rgba(244, 63, 94, 0.24)", labelKey: "the.hl_pink", fallback: "Pink" },
    { color: "rgba(168, 85, 247, 0.24)", labelKey: "the.hl_purple", fallback: "Purple" },
  ];

  const TEXT_COLOR_SWATCHES = [
    { color: "#475569", labelKey: "the.col_slate", fallback: "Slate" },
    { color: "#64748b", labelKey: "the.col_gray", fallback: "Gray" },
    { color: "#ef4444", labelKey: "the.col_red", fallback: "Red" },
    { color: "#f97316", labelKey: "the.col_orange", fallback: "Orange" },
    { color: "#eab308", labelKey: "the.col_amber", fallback: "Amber" },
    { color: "#22c55e", labelKey: "the.col_green", fallback: "Green" },
    { color: "#0ea5e9", labelKey: "the.col_sky", fallback: "Sky blue" },
    { color: "#3b82f6", labelKey: "the.col_blue", fallback: "Blue" },
    { color: "#a855f7", labelKey: "the.col_violet", fallback: "Violet" },
    { color: "#ec4899", labelKey: "the.col_pink", fallback: "Pink" },
  ];

  function unwrapElementKeepingChildren(el) {
    if (!el || !el.parentNode) return;
    while (el.firstChild) {
      el.parentNode.insertBefore(el.firstChild, el);
    }
    el.remove();
  }

  function clearInlineStyleOnSelection(editor, styleProp, tagNamesToUnwrap = []) {
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount || !editor) return;
    const range = sel.getRangeAt(0);
    const checkAndStrip = (el) => {
      if (!el || el.nodeType !== 1 || !editor.contains(el) || el === editor) return;
      if (el.classList.contains("theory-atomic-block") || el.classList.contains("theory-table-cell-editor")) return;
      const tag = el.tagName.toLowerCase();
      if (tagNamesToUnwrap.includes(tag)) {
        unwrapElementKeepingChildren(el);
        return;
      }
      if (el.style && el.style[styleProp]) {
        el.style[styleProp] = "";
        if (!el.getAttribute("style")?.trim()) {
          el.removeAttribute("style");
        }
        if (tag === "span" && !el.getAttribute("style")?.trim() && !el.className) {
          unwrapElementKeepingChildren(el);
        }
      }
    };
    const inlineTags = new Set(["span", "strong", "b", "em", "i", "u", "s", "strike", "del", "font", "mark", "a", "code"]);
    const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    let cur = startEl;
    while (cur && cur !== editor && editor.contains(cur)) {
      const parent = cur.parentElement;
      const tag = cur.tagName?.toLowerCase() || "";
      if (inlineTags.has(tag) || tagNamesToUnwrap.includes(tag)) {
        if (sel.isCollapsed || range.intersectsNode(cur)) {
          checkAndStrip(cur);
        }
      }
      cur = parent;
    }
    if (!sel.isCollapsed) {
      const scope = range.commonAncestorContainer.nodeType === 1
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement;
      if (scope && editor.contains(scope)) {
        Array.from(scope.querySelectorAll("span, strong, b, em, i, u, s, font, mark, a, code")).forEach((el) => {
          if (range.intersectsNode(el)) checkAndStrip(el);
        });
      }
    }
  }

  function getSelectionHighlightColor(editor) {
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount || !editor) return "";
    const node = sel.anchorNode;
    let cur = node ? (node.nodeType === 1 ? node : node.parentElement) : null;
    while (cur && cur !== editor && editor.contains(cur)) {
      if (cur.classList?.contains("theory-table-cell-editor") || cur.classList?.contains("theory-atomic-block")) break;
      if (cur.tagName?.toLowerCase() === "mark") return "rgba(250, 204, 21, 0.34)";
      if (cur.style && cur.style.backgroundColor && cur.style.backgroundColor !== "transparent" && cur.style.backgroundColor !== "rgba(0, 0, 0, 0)") {
        return cur.style.backgroundColor;
      }
      cur = cur.parentElement;
    }
    return "";
  }

  function applyHighlightColor(editor, color, callbacks = {}) {
    if (!editor) return false;
    if (isSelectionInCodeBlock(editor)) return false;
    if (typeof callbacks.beforeMutate === "function") callbacks.beforeMutate();
    try {
      document.execCommand("styleWithCSS", false, true);
    } catch (_e) {}
    if (!color) {
      try {
        document.execCommand("hiliteColor", false, "transparent");
      } catch (_e) {}
      clearInlineStyleOnSelection(editor, "backgroundColor", ["mark"]);
    } else {
      let applied = false;
      try {
        applied = Boolean(document.execCommand("hiliteColor", false, color));
      } catch (_e) {}
      if (!applied) {
        try {
          document.execCommand("backColor", false, color);
        } catch (_e) {}
      }
    }
    if (typeof callbacks.afterMutate === "function") callbacks.afterMutate();
    return true;
  }

  function applyTextColor(editor, color, callbacks = {}) {
    if (!editor) return false;
    if (isSelectionInCodeBlock(editor)) return false;
    if (typeof callbacks.beforeMutate === "function") callbacks.beforeMutate();
    try {
      document.execCommand("styleWithCSS", false, true);
    } catch (_e) {}
    if (!color) {
      clearInlineStyleOnSelection(editor, "color", ["font"]);
    } else {
      document.execCommand("foreColor", false, color);
    }
    if (typeof callbacks.afterMutate === "function") callbacks.afterMutate();
    return true;
  }

  function isSelectionInInlineCode(editor) {
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount || !editor) return false;
    const node = sel.anchorNode;
    const el = node ? (node.nodeType === 1 ? node : node.parentElement) : null;
    if (!el || !editor.contains(el)) return false;
    const codeEl = el.closest("code.theory-inline-code, code");
    return Boolean(codeEl && !codeEl.closest(".theory-code-block") && editor.contains(codeEl));
  }

  function isSelectionInLink(editor) {
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount || !editor) return false;
    const node = sel.anchorNode;
    const el = node ? (node.nodeType === 1 ? node : node.parentElement) : null;
    return Boolean(el && editor.contains(el) && el.closest("a"));
  }

  function isSelectionInChecklist(editor) {
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount || !editor) return false;
    const node = sel.anchorNode;
    const el = node ? (node.nodeType === 1 ? node : node.parentElement) : null;
    return Boolean(el && editor.contains(el) && el.closest(".theory-checklist-item"));
  }

  function isSelectionExplicitBoldInTableHeader(editor) {
    const ctx = getActiveTableContext(editor);
    if (!ctx || !ctx.row.closest("thead")) return null;
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount) return false;
    let cur = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
    while (cur && cur !== ctx.cellEditor && ctx.cellEditor.contains(cur)) {
      const tag = cur.tagName?.toLowerCase();
      if (tag === "strong" || tag === "b") return true;
      const fw = cur.style?.fontWeight;
      if (fw === "bold" || fw === "bolder" || parseInt(fw, 10) >= 600) return true;
      cur = cur.parentElement;
    }
    return false;
  }

  function toggleInlineCode(editor, callbacks = {}) {
    if (!editor || isSelectionInCodeBlock(editor)) return false;
    const sel = global.getSelection();
    if (!sel || !sel.rangeCount) return false;
    if (typeof callbacks.beforeMutate === "function") callbacks.beforeMutate();

    const range = sel.getRangeAt(0);
    const startEl = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    const curCode = startEl?.closest("code.theory-inline-code, code");
    if (curCode && !curCode.closest(".theory-code-block") && editor.contains(curCode)) {
      const txt = document.createTextNode(curCode.textContent || "");
      curCode.replaceWith(txt);
      const nr = document.createRange();
      nr.setStart(txt, txt.nodeValue.length);
      nr.collapse(true);
      sel.removeAllRanges();
      sel.addRange(nr);
    } else {
      const selectedText = range.toString();
      const codeEl = document.createElement("code");
      codeEl.className = "theory-inline-code";
      codeEl.textContent = selectedText || "code";
      range.deleteContents();
      range.insertNode(codeEl);
      const escapeNode = document.createTextNode("\u200B");
      codeEl.after(escapeNode);
      const nr = document.createRange();
      if (selectedText) {
        nr.setStart(escapeNode, 1);
        nr.collapse(true);
      } else {
        nr.selectNodeContents(codeEl);
      }
      sel.removeAllRanges();
      sel.addRange(nr);
    }

    if (typeof callbacks.afterMutate === "function") callbacks.afterMutate();
    return true;
  }

  function applyLinkAtSelection(editor, url, callbacks = {}) {
    if (!editor || isSelectionInCodeBlock(editor)) return false;
    if (typeof callbacks.beforeMutate === "function") callbacks.beforeMutate();
    const sel = global.getSelection();
    if (!url) {
      const node = sel && sel.rangeCount ? sel.anchorNode : null;
      const el = node ? (node.nodeType === 1 ? node : node.parentElement) : null;
      const aEl = el ? el.closest("a") : null;
      if (aEl && editor.contains(aEl)) {
        unwrapElementKeepingChildren(aEl);
      } else {
        document.execCommand("unlink", false, null);
      }
    } else if (sel && sel.isCollapsed) {
      const isExt = /^https?:/i.test(url);
      const relAttr = isExt ? ' target="_blank" rel="noopener noreferrer"' : "";
      document.execCommand("insertHTML", false, `<a href="${escapeHtml(url)}"${relAttr}>${escapeHtml(url)}</a>`);
    } else {
      document.execCommand("createLink", false, url);
      editor.querySelectorAll("a[href]").forEach((a) => {
        if (/^https?:/i.test(a.getAttribute("href") || "")) {
          a.setAttribute("target", "_blank");
          a.setAttribute("rel", "noopener noreferrer");
        }
      });
    }
    if (typeof callbacks.afterMutate === "function") callbacks.afterMutate();
    return true;
  }

  function openHighlightPopover(anchorBtn, currentColor, onSelect) {
    if (!anchorBtn) return;
    if (activePopoverEl && activePopoverEl.dataset.popoverType === "highlight") {
      closeActivePopover();
      return;
    }
    closeActivePopover();
    const pop = document.createElement("div");
    pop.className = "theory-floating-popover";
    pop.dataset.popoverType = "highlight";
    pop.style.minWidth = "190px";
    const swatchesHtml = HIGHLIGHT_SWATCHES.map((s) => {
      const lbl = escapeHtml(wt(s.labelKey, s.fallback));
      return `<button type="button" class="theory-hl-swatch" data-hl-color="${escapeHtml(s.color)}" style="background:${escapeHtml(s.color)}" title="${lbl}" aria-label="${lbl}"></button>`;
    }).join("");
    pop.innerHTML = `
      <div class="text-xs font-bold text-text-main mb-2">${escapeHtml(wt("the.fmt_highlight", "Выделить маркером"))}</div>
      <div class="flex items-center gap-1.5 mb-2">${swatchesHtml}</div>
      <button type="button" data-hl-clear class="theory-table-ctrl-btn w-full justify-center">
        <span class="material-symbols-outlined text-[14px]">format_color_reset</span>
        <span>${escapeHtml(wt("the.hl_clear", "Убрать выделение"))}</span>
      </button>
    `;
    pop.addEventListener("mousedown", (e) => e.preventDefault());
    pop.addEventListener("click", (e) => {
      const sw = e.target instanceof Element ? e.target.closest("[data-hl-color]") : null;
      if (sw) {
        const col = sw.getAttribute("data-hl-color");
        closeActivePopover();
        onSelect(col);
        return;
      }
      if (e.target instanceof Element && e.target.closest("[data-hl-clear]")) {
        closeActivePopover();
        onSelect(null);
      }
    });
    document.body.appendChild(pop);
    positionPopover(pop, anchorBtn);
    activePopoverEl = pop;
    attachPopoverDismiss(pop, anchorBtn);
  }

  function attachPopoverDismiss(pop, anchorBtn) {
    setTimeout(() => {
      const onDocMouseDown = (ev) => {
        if (!pop.isConnected) {
          document.removeEventListener("mousedown", onDocMouseDown);
          document.removeEventListener("keydown", onDocKeyDown);
          return;
        }
        if (!pop.contains(ev.target) && ev.target !== anchorBtn && !anchorBtn.contains(ev.target)) {
          closeActivePopover();
          document.removeEventListener("mousedown", onDocMouseDown);
          document.removeEventListener("keydown", onDocKeyDown);
        }
      };
      const onDocKeyDown = (ev) => {
        if (!pop.isConnected) {
          document.removeEventListener("mousedown", onDocMouseDown);
          document.removeEventListener("keydown", onDocKeyDown);
          return;
        }
        if (ev.key === "Escape") {
          closeActivePopover();
          document.removeEventListener("mousedown", onDocMouseDown);
          document.removeEventListener("keydown", onDocKeyDown);
        }
      };
      document.addEventListener("mousedown", onDocMouseDown);
      document.addEventListener("keydown", onDocKeyDown);
    }, 0);
  }

  // ---------------------------------------------------------------------------
  // Popovers: Table Grid Picker & Link Editor
  // ---------------------------------------------------------------------------
  let activePopoverEl = null;
  function closeActivePopover() {
    if (activePopoverEl) {
      activePopoverEl.remove();
      activePopoverEl = null;
    }
  }

  function positionPopover(pop, anchorBtn) {
    const rect = anchorBtn.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    const pad = 8;
    let left = Math.max(pad, Math.min(rect.left, global.innerWidth - pr.width - pad));
    let top = rect.bottom + 6;
    if (top + pr.height > global.innerHeight - pad) {
      top = Math.max(pad, rect.top - pr.height - 6);
    }
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
  }

  function openTableGridPopover(anchorBtn, onConfirm) {
    if (!anchorBtn) return;
    if (activePopoverEl && activePopoverEl.dataset.popoverType === "table-grid") {
      closeActivePopover();
      return;
    }
    closeActivePopover();
    const pop = document.createElement("div");
    pop.className = "theory-floating-popover";
    pop.dataset.popoverType = "table-grid";
    pop.innerHTML = `
      <div class="flex items-center justify-between gap-2 mb-1">
        <span class="text-xs font-bold text-text-main">${escapeHtml(wt("te.tbl_insert_title", "Вставить таблицу"))}</span>
        <span class="text-xs font-semibold text-primary" data-grid-label>3 × 3</span>
      </div>
      <div class="theory-grid-picker-cells" role="grid" aria-label="${escapeHtml(wt("te.tbl_grid_aria", "Выбор размера таблицы"))}"></div>
      <div class="flex items-center gap-2 pt-2 border-t border-border-subtle text-xs">
        <label class="flex items-center gap-1 text-text-secondary">
          <span>${escapeHtml(wt("te.tbl_rows", "Строк"))}</span>
          <input type="number" min="1" max="${MAX_TABLE_ROWS}" value="3" data-tbl-rows class="w-14 rounded border border-border-strong bg-surface-2 px-1.5 py-0.5 text-text-main" />
        </label>
        <label class="flex items-center gap-1 text-text-secondary">
          <span>${escapeHtml(wt("te.tbl_cols", "Столб."))}</span>
          <input type="number" min="1" max="${MAX_TABLE_COLS}" value="3" data-tbl-cols class="w-14 rounded border border-border-strong bg-surface-2 px-1.5 py-0.5 text-text-main" />
        </label>
      </div>
      <label class="flex items-center gap-1.5 mt-2 text-xs text-text-secondary cursor-pointer select-none">
        <input type="checkbox" checked data-tbl-header style="accent-color:var(--color-primary)" />
        <span>${escapeHtml(wt("te.tbl_with_header", "Строка заголовка"))}</span>
      </label>
      <div class="flex justify-end gap-1.5 mt-2.5">
        <button type="button" data-pop-cancel class="theory-table-ctrl-btn">${escapeHtml(wt("te.import_cancel", "Отмена"))}</button>
        <button type="button" data-pop-confirm class="theory-table-ctrl-btn active">${escapeHtml(wt("te.tbl_create", "Создать"))}</button>
      </div>
    `;
    const grid = pop.querySelector(".theory-grid-picker-cells");
    const label = pop.querySelector("[data-grid-label]");
    const rowsInput = pop.querySelector("[data-tbl-rows]");
    const colsInput = pop.querySelector("[data-tbl-cols]");
    const headerCb = pop.querySelector("[data-tbl-header]");

    const highlight = (rMax, cMax) => {
      label.textContent = `${rMax} × ${cMax}`;
      rowsInput.value = String(rMax);
      colsInput.value = String(cMax);
      grid.querySelectorAll(".theory-grid-cell").forEach((cell) => {
        const cr = Number(cell.dataset.r);
        const cc = Number(cell.dataset.c);
        cell.classList.toggle("is-hovered", cr <= rMax && cc <= cMax);
      });
    };

    for (let r = 1; r <= 6; r++) {
      for (let c = 1; c <= 6; c++) {
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "theory-grid-cell";
        cell.dataset.r = String(r);
        cell.dataset.c = String(c);
        cell.title = `${r} × ${c}`;
        cell.addEventListener("mouseenter", () => highlight(r, c));
        cell.addEventListener("click", (e) => {
          e.preventDefault();
          closeActivePopover();
          onConfirm({ cols: c, rows: r, hasHeader: Boolean(headerCb.checked) });
        });
        grid.appendChild(cell);
      }
    }
    highlight(3, 3);

    pop.querySelector("[data-pop-cancel]").addEventListener("click", closeActivePopover);
    pop.querySelector("[data-pop-confirm]").addEventListener("click", () => {
      const rows = Math.max(1, Math.min(MAX_TABLE_ROWS, parseInt(rowsInput.value, 10) || 3));
      const cols = Math.max(1, Math.min(MAX_TABLE_COLS, parseInt(colsInput.value, 10) || 3));
      closeActivePopover();
      onConfirm({ cols, rows, hasHeader: Boolean(headerCb.checked) });
    });

    document.body.appendChild(pop);
    positionPopover(pop, anchorBtn);
    activePopoverEl = pop;
    attachPopoverDismiss(pop, anchorBtn);
  }

  function openLinkPopover(anchorBtn, savedRange, onApply) {
    if (!anchorBtn) return;
    if (activePopoverEl && activePopoverEl.dataset.popoverType === "link") {
      closeActivePopover();
      return;
    }
    closeActivePopover();
    const pop = document.createElement("div");
    pop.className = "theory-floating-popover";
    pop.dataset.popoverType = "link";
    pop.style.width = "280px";
    pop.innerHTML = `
      <div class="text-xs font-bold text-text-main mb-1.5">${escapeHtml(wt("te.link_insert_title", "Вставить ссылку"))}</div>
      <input type="url" data-link-url placeholder="https://example.com" class="w-full rounded-lg border border-border-strong bg-surface-2 px-2.5 py-1.5 text-xs text-text-main mb-2" />
      <p class="text-[11px] text-error hidden mb-1.5" data-link-err></p>
      <div class="flex justify-end gap-1.5">
        <button type="button" data-pop-remove class="theory-table-ctrl-btn">${escapeHtml(wt("te.link_remove", "Убрать"))}</button>
        <button type="button" data-pop-cancel class="theory-table-ctrl-btn">${escapeHtml(wt("te.import_cancel", "Отмена"))}</button>
        <button type="button" data-pop-confirm class="theory-table-ctrl-btn active">${escapeHtml(wt("te.link_apply", "Применить"))}</button>
      </div>
    `;
    document.body.appendChild(pop);
    positionPopover(pop, anchorBtn);
    activePopoverEl = pop;
    const input = pop.querySelector("[data-link-url]");
    const errEl = pop.querySelector("[data-link-err]");

    // Prefill if caret is on an existing link
    const sel = savedRange || (global.getSelection()?.rangeCount ? global.getSelection().getRangeAt(0) : null);
    if (sel) {
      const aEl = (sel.startContainer.nodeType === 1 ? sel.startContainer : sel.startContainer.parentElement)?.closest("a");
      if (aEl) input.value = aEl.getAttribute("href") || "";
    }
    input.focus();

    const apply = (remove) => {
      if (remove) {
        closeActivePopover();
        onApply(null);
        return;
      }
      const raw = input.value.trim();
      const safe = sanitizeLinkUrl(raw);
      if (!safe) {
        errEl.textContent = wt("te.link_invalid", "Allowed: https://, http://, mailto:, #anchor");
        errEl.classList.remove("hidden");
        return;
      }
      closeActivePopover();
      onApply(safe);
    };

    pop.querySelector("[data-pop-confirm]").addEventListener("click", () => apply(false));
    pop.querySelector("[data-pop-remove]").addEventListener("click", () => apply(true));
    pop.querySelector("[data-pop-cancel]").addEventListener("click", closeActivePopover);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); apply(false); }
      if (e.key === "Escape") { e.preventDefault(); closeActivePopover(); }
    });
    attachPopoverDismiss(pop, anchorBtn);
  }

  // ---------------------------------------------------------------------------
  // Copy Code button handler for read-only viewers
  // ---------------------------------------------------------------------------
  function bindCopyCodeButtons(root) {
    if (!root || root.dataset.theoryCopyBound === "1") return;
    root.dataset.theoryCopyBound = "1";
    root.addEventListener("click", async (e) => {
      const btn = e.target instanceof Element ? e.target.closest('[data-theory-action="copy-code"]') : null;
      if (!btn) return;
      const blk = btn.closest(".theory-code-block");
      const code = blk?.querySelector("pre")?.textContent || "";
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
          await navigator.clipboard.writeText(code);
        }
        const labelSpan = btn.querySelector("span:last-child");
        if (labelSpan) {
          const prev = labelSpan.textContent;
          labelSpan.textContent = wt("te.code_copied", "Скопировано");
          setTimeout(() => { labelSpan.textContent = prev; }, 1400);
        }
      } catch (_err) {}
    });
  }

  // ---------------------------------------------------------------------------
  // Unified Theory File Import Modal (<dialog>)
  // ---------------------------------------------------------------------------
  function openImportModal(options = {}) {
    const existing = document.getElementById("theory-file-import-dialog");
    if (existing) existing.remove();

    const allowModes = Array.isArray(options.allowModes) && options.allowModes.length
      ? options.allowModes
      : ["new", "append", "replace"];
    const defaultMode = options.defaultMode || allowModes[0];
    const targetTheoryId = String(options.targetTheoryId || "").trim();
    const expectedVersion = options.expectedVersion || null;
    const isLinkedWarning = Boolean(options.isLinkedWarning);
    const hasBlocksWarning = Boolean(options.hasBlocksWarning);
    const parseOnly = Boolean(options.parseOnly);

    const dialog = document.createElement("dialog");
    dialog.id = "theory-file-import-dialog";
    dialog.className = "theory-import-dialog";
    dialog.innerHTML = `
      <div class="flex items-center justify-between gap-3 px-5 py-4 border-b border-border-strong bg-surface-2 flex-shrink-0">
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="material-symbols-outlined text-[22px] text-primary">upload_file</span>
          <div class="min-w-0">
            <h3 class="text-base font-bold text-text-main truncate">${escapeHtml(wt("te.import_modal_title", "Импорт теории из файла"))}</h3>
            <p class="text-xs text-text-secondary truncate">${escapeHtml(wt("te.import_supported_hint", "Поддерживаются .md, .markdown, .zip (с картинками), .docx, .html, .txt"))}</p>
          </div>
        </div>
        <button type="button" data-import-close class="inline-flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-1 hover:text-text-main" aria-label="${escapeHtml(wt("te.import_cancel", "Отмена"))}">
          <span class="material-symbols-outlined text-[20px]">close</span>
        </button>
      </div>
      <div class="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        <input type="file" data-import-file-input accept=".md,.markdown,.docx,.html,.htm,.txt,.zip" class="hidden" />
        <div class="theory-import-dropzone" data-import-dropzone tabindex="0" role="button">
          <span class="material-symbols-outlined text-[32px] text-primary mb-1">description</span>
          <p class="text-sm font-semibold text-text-main">${escapeHtml(wt("te.import_drop_title", "Перетащите файл сюда или нажмите для выбора"))}</p>
          <p class="text-xs text-text-secondary mt-1">${escapeHtml(wt("te.import_drop_hint", "Таблицы, заголовки, списки, блоки кода и врезки преобразуются автоматически. Максимум 20 МБ."))}</p>
        </div>

        <div data-import-error class="hidden rounded-xl border border-error bg-surface-2 px-3.5 py-2.5 text-xs text-error"></div>
        <div data-import-loading class="hidden py-6 text-center text-sm text-text-secondary">${escapeHtml(wt("te.import_parsing", "Разбираем файл..."))}</div>

        <div data-import-preview-section class="hidden space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-baseline min-w-0" style="gap:0.2rem 0.7rem;">
              <span class="text-xs font-bold text-text-main truncate" data-import-filename></span>
              <span class="theory-import-stat-summary" data-import-stats></span>
            </div>
            <button type="button" data-import-change-file class="theory-table-ctrl-btn">${escapeHtml(wt("te.import_choose_other", "Выбрать другой файл"))}</button>
          </div>
          <div data-import-warnings class="hidden theory-import-warning-box space-y-1"></div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label class="flex flex-col gap-1 text-xs">
              <span class="font-semibold text-text-secondary">${escapeHtml(wt("te.import_title_label", "Название теории"))}</span>
              <input type="text" data-import-title class="rounded-lg border border-border-strong bg-surface-1 px-3 py-2 text-sm text-text-main" maxlength="200" />
            </label>
            <label class="flex flex-col gap-1 text-xs ${allowModes.length <= 1 ? "hidden" : ""}">
              <span class="font-semibold text-text-secondary">${escapeHtml(wt("te.import_mode_label", "Куда импортировать"))}</span>
              <select data-import-mode class="rounded-lg border border-border-strong bg-surface-1 px-3 py-2 text-sm text-text-main">
                ${allowModes.includes("new") ? `<option value="new"${defaultMode === "new" ? " selected" : ""}>${escapeHtml(wt("te.import_mode_new", "Создать как новую теорию"))}</option>` : ""}
                ${allowModes.includes("append") ? `<option value="append"${defaultMode === "append" ? " selected" : ""}>${escapeHtml(wt("te.import_mode_append", "Добавить в конец текущей"))}</option>` : ""}
                ${allowModes.includes("replace") ? `<option value="replace"${defaultMode === "replace" ? " selected" : ""}>${escapeHtml(wt("te.import_mode_replace", "Заменить содержимое текущей"))}</option>` : ""}
              </select>
            </label>
          </div>

          <label class="flex items-center gap-2 text-xs text-text-secondary cursor-pointer select-none">
            <input type="checkbox" checked data-import-extract-title style="accent-color:var(--color-primary)" />
            <span>${escapeHtml(wt("te.import_extract_h1", "Use the first heading as the title and remove the duplicate from the body"))}</span>
          </label>

          <div data-import-replace-warning class="hidden theory-import-warning-box"></div>

          <div class="pt-1">
            <p class="text-[11px] font-bold uppercase tracking-wider text-text-secondary mb-2">${escapeHtml(wt("te.import_preview_label", "Предпросмотр результата"))}</p>
            <div class="theory-scroll-wrap rounded-[0.75rem]" data-import-preview-scroll-wrap>
              <div class="theory-import-preview-pane theory-rendered-view text-sm leading-relaxed space-y-2" data-import-preview-body></div>
              <span class="theory-scroll-hint-pill" aria-hidden="true"><span class="material-symbols-outlined text-[13px]">keyboard_arrow_down</span><span>${escapeHtml(wt("te.scroll_more", "Scroll for more"))}</span></span>
            </div>
          </div>
        </div>
      </div>
      <div class="flex items-center justify-end gap-2 px-5 py-3.5 border-t border-border-strong bg-surface-2 flex-shrink-0">
        <button type="button" data-import-close class="btn-secondary rounded-xl px-4 py-2 text-xs font-semibold">${escapeHtml(wt("te.import_cancel", "Отмена"))}</button>
        <button type="button" data-import-submit class="btn-primary rounded-xl px-4 py-2 text-xs font-bold" disabled>${escapeHtml(wt("te.import_apply_btn", "Импортировать"))}</button>
      </div>
    `;

    const fileInput = dialog.querySelector("[data-import-file-input]");
    const dropzone = dialog.querySelector("[data-import-dropzone]");
    const errBox = dialog.querySelector("[data-import-error]");
    const loadingEl = dialog.querySelector("[data-import-loading]");
    const previewSection = dialog.querySelector("[data-import-preview-section]");
    const filenameEl = dialog.querySelector("[data-import-filename]");
    const statsEl = dialog.querySelector("[data-import-stats]");
    const warningsEl = dialog.querySelector("[data-import-warnings]");
    const titleInput = dialog.querySelector("[data-import-title]");
    const modeSelect = dialog.querySelector("[data-import-mode]");
    const extractTitleCb = dialog.querySelector("[data-import-extract-title]");
    const replaceWarnEl = dialog.querySelector("[data-import-replace-warning]");
    const previewBody = dialog.querySelector("[data-import-preview-body]");
    const previewScrollWrap = dialog.querySelector("[data-import-preview-scroll-wrap]");
    const syncPreviewScrollHint = () => {
      if (!previewBody || !previewScrollWrap) return;
      const hasMore = previewBody.scrollHeight - previewBody.scrollTop - previewBody.clientHeight > 6;
      previewScrollWrap.classList.toggle("has-scroll-below", hasMore);
    };
    const submitBtn = dialog.querySelector("[data-import-submit]");

    let selectedFile = null;
    let previewData = null;

    const showErr = (msg) => {
      errBox.textContent = msg;
      errBox.classList.remove("hidden");
    };
    const clearErr = () => {
      errBox.textContent = "";
      errBox.classList.add("hidden");
    };

    const syncReplaceWarning = () => {
      const m = modeSelect ? modeSelect.value : defaultMode;
      const notes = [];
      if (m === "replace") {
        if (isLinkedWarning) notes.push(wt("te.import_warn_replace_linked", "Текущая теория привязана к темам или комплексам — замена обновит её везде (предыдущая версия сохранится в истории)."));
        if (hasBlocksWarning) notes.push(wt("te.import_warn_replace_blocks", "При полной замене содержимого текущие диапазоны блоков теории будут сброшены (сами блоки и связи с заданиями сохранятся)."));
      }
      if (notes.length) {
        replaceWarnEl.innerHTML = notes.map((n) => `<div>${escapeHtml(n)}</div>`).join("");
        replaceWarnEl.classList.remove("hidden");
      } else {
        replaceWarnEl.classList.add("hidden");
      }
    };

    const runPreview = async (file) => {
      if (!file) return;
      selectedFile = file;
      clearErr();
      dropzone.classList.add("hidden");
      previewSection.classList.add("hidden");
      loadingEl.classList.remove("hidden");
      submitBtn.disabled = true;

      try {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("extract_title", extractTitleCb.checked ? "1" : "0");
        const resp = await fetch("/api/theories/import/preview", { method: "POST", body: fd });
        const data = await resp.json();
        if (!resp.ok || !data?.ok) {
          const errKey = data?.message_key || "te.import_err_failed";
          const fallbackMsg = wt("te.import_err_failed", "Failed to import file");
          throw new Error(wt(errKey, fallbackMsg, data?.message_params));
        }
        previewData = data;
        filenameEl.textContent = data.filename || file.name;
        filenameEl.title = data.filename || file.name;
        titleInput.value = data.suggested_title || "";

        const st = data.stats || {};
        const parts = [
          `${st.words || 0} ${wt("te.k137", "слов")}`,
          st.tables ? `${wt("te.import_stat_tables_full", "таблиц")}: ${st.tables}` : "",
          st.code_blocks ? `${wt("te.import_stat_code", "блоков кода")}: ${st.code_blocks}` : "",
          st.callouts ? `${wt("te.import_stat_callouts_full", "врезок")}: ${st.callouts}` : "",
          st.images_found ? `${wt("te.import_stat_images_full", "изображений")}: ${st.images_found}` : "",
        ].filter(Boolean);
        statsEl.textContent = parts.join(" · ");

        const warns = Array.isArray(data.warnings) ? data.warnings : [];
        if (warns.length) {
          warningsEl.innerHTML = warns
            .map((w) => `<div>• ${escapeHtml(wt(w.message_key, w.code, w.message_params))}</div>`)
            .join("");
          warningsEl.classList.remove("hidden");
        } else {
          warningsEl.classList.add("hidden");
        }

        previewBody.innerHTML = renderDeltaToHtml(data.delta, { mode: "viewer" });
        syncReplaceWarning();
        previewSection.classList.remove("hidden");
        previewBody.querySelectorAll("img").forEach((img) => {
          if (!img.complete) img.addEventListener("load", syncPreviewScrollHint, { once: true });
        });
        requestAnimationFrame(syncPreviewScrollHint);
        submitBtn.disabled = false;
      } catch (err) {
        dropzone.classList.remove("hidden");
        showErr(err?.message || wt("te.import_err_failed", "Не удалось разобрать файл."));
      } finally {
        loadingEl.classList.add("hidden");
      }
    };

    dropzone.addEventListener("click", () => fileInput.click());
    previewBody.addEventListener("scroll", syncPreviewScrollHint, { passive: true });
    dropzone.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); fileInput.click(); } });
    dropzone.addEventListener("dragover", (e) => { e.preventDefault(); dropzone.classList.add("is-dragover"); });
    dropzone.addEventListener("dragleave", () => dropzone.classList.remove("is-dragover"));
    dropzone.addEventListener("drop", (e) => {
      e.preventDefault();
      dropzone.classList.remove("is-dragover");
      const f = e.dataTransfer?.files?.[0];
      if (f) runPreview(f);
    });
    fileInput.addEventListener("change", () => {
      const f = fileInput.files?.[0];
      if (f) runPreview(f);
      fileInput.value = "";
    });
    dialog.querySelector("[data-import-change-file]").addEventListener("click", () => {
      previewData = null;
      selectedFile = null;
      previewSection.classList.add("hidden");
      dropzone.classList.remove("hidden");
      submitBtn.disabled = true;
      fileInput.click();
    });
    extractTitleCb.addEventListener("change", () => { if (selectedFile) runPreview(selectedFile); });
    if (modeSelect) modeSelect.addEventListener("change", syncReplaceWarning);

    const close = () => {
      dialog.close();
      dialog.remove();
    };
    dialog.querySelectorAll("[data-import-close]").forEach((b) => b.addEventListener("click", close));
    dialog.addEventListener("click", (e) => { if (e.target === dialog) close(); });
    dialog.addEventListener("cancel", (e) => { e.preventDefault(); close(); });

    submitBtn.addEventListener("click", async () => {
      if (!selectedFile || !previewData) return;
      clearErr();
      submitBtn.disabled = true;
      const mode = parseOnly ? "parse_only" : (modeSelect ? modeSelect.value : defaultMode);
      try {
        const fd = new FormData();
        fd.append("file", selectedFile);
        fd.append("mode", mode);
        fd.append("title", titleInput.value.trim());
        fd.append("extract_title", extractTitleCb.checked ? "1" : "0");
        if (targetTheoryId && mode !== "new") fd.append("target_theory_id", targetTheoryId);
        if (expectedVersion && (mode === "replace" || mode === "append")) fd.append("expected_version", expectedVersion);

        const resp = await fetch("/api/theories/import/commit", { method: "POST", body: fd });
        const data = await resp.json();
        if (!resp.ok || !data?.ok) {
          const errKey = data?.message_key || "te.import_err_failed";
          const fallbackMsg = wt("te.import_err_failed", "Failed to import file");
          throw new Error(wt(errKey, fallbackMsg, data?.message_params));
        }
        close();
        if (typeof options.onImported === "function") {
          options.onImported(data, { requestedMode: modeSelect ? modeSelect.value : defaultMode });
        }
      } catch (err) {
        showErr(err?.message || wt("te.import_err_failed", "Не удалось импортировать файл."));
        submitBtn.disabled = false;
      }
    });

    document.body.appendChild(dialog);
    dialog.showModal();
    if (options.initialFile) {
      runPreview(options.initialFile);
    }
  }

  global.TheoryDeltaEngine = {
    EMPTY_DELTA,
    CALLOUT_KINDS,
    CODE_LANGUAGES,
    HIGHLIGHT_SWATCHES,
    TEXT_COLOR_SWATCHES,
    escapeHtml,
    sanitizeLinkUrl,
    sanitizeColor,
    normalizeImageRef,
    storageImageRef,
    getImageAttributes,
    buildImagePresentation,
    applyImagePresentation,
    insertImageBlockAtSelection,
    getLineAttributes,
    deltaToLines,
    renderInline,
    renderInlineSegments,
    renderTableHtml,
    renderCodeBlockHtml,
    renderCalloutHtml,
    renderDividerHtml,
    renderDeltaToHtml,
    renderDeltaToEditor,
    ensureDocumentEdges,
    tagEditorLines,
    editorHtmlToDelta,
    extractDeltaStats,
    looksLikeBlockMarkdown,
    parseMarkdownToDelta,
    cleanWordHtml,
    createAtomicElement,
    createTableElement,
    insertAtomicBlockAtSelection,
    getActiveTableContext,
    hasTableContent,
    isSelectionInCodeBlock,
    isSelectionInInlineCode,
    isSelectionInLink,
    isSelectionInChecklist,
    isSelectionExplicitBoldInTableHeader,
    getSelectionHighlightColor,
    applyHighlightColor,
    applyTextColor,
    toggleInlineCode,
    applyLinkAtSelection,
    performTableAction,
    syncTableControlsBar,
    attachRichEditorController,
    toggleChecklistAtSelection,
    openTableGridPopover,
    openLinkPopover,
    openHighlightPopover,
    bindCopyCodeButtons,
    openImportModal,
    closeActivePopover,
  };
})(typeof window !== "undefined" ? window : globalThis);
