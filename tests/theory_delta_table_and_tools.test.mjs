import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

const root = process.cwd();
const engineSrc = fs.readFileSync(
  path.join(root, "frontend/assets/TheoryDeltaEngine.js"),
  "utf8"
);

function createEngineDom(initialHtml = "") {
  const dom = new JSDOM(`<!DOCTYPE html><html><body>
    <div id="toolbar">
      <button id="btn-bold" data-disable-in-code></button>
      <select id="sel-heading" data-disable-in-table data-disable-in-code></select>
      <button id="btn-ul" data-disable-in-table data-disable-in-code></button>
      <div id="table-bar">
        <button data-table-action="add-row-above">+ Row Up</button>
        <button data-table-action="add-row-below">+ Row Down</button>
        <button data-table-action="remove-row">- Row</button>
        <button data-table-action="add-col-left">+ Col Left</button>
        <button data-table-action="add-col-right">+ Col Right</button>
        <button data-table-action="remove-col">- Col</button>
        <button data-table-action="toggle-header">Header</button>
        <button data-table-action="delete-table"><span>Delete table</span></button>
      </div>
    </div>
    <div id="editor" contenteditable="true">${initialHtml}</div>
  </body></html>`, { url: "http://localhost/theory-editor", runScripts: "dangerously" });
  dom.window.eval(engineSrc);
  const { window } = dom;
  const { document } = window;
  const engine = window.TheoryDeltaEngine;
  const editor = document.getElementById("editor");
  const toolbar = document.getElementById("toolbar");
  const tableBar = document.getElementById("table-bar");

  const focusNode = (el) => {
    const r = document.createRange();
    r.selectNodeContents(el);
    r.collapse(true);
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(r);
  };

  return { dom, window, document, engine, editor, toolbar, tableBar, focusNode };
}

describe("TheoryDeltaEngine table rules, code-block isolation, and clean serialization", () => {
  it("disables add-row-above and remove-row in thead, and refuses silent destructive row delete", () => {
    const { engine, editor, toolbar, tableBar, focusNode } = createEngineDom();
    const tbl = engine.createTableElement(2, 2, true); // 1 header row + 1 body row
    editor.appendChild(tbl);

    const headCell = editor.querySelector("thead .theory-table-cell-editor");
    focusNode(headCell);
    engine.syncTableControlsBar(editor, tableBar, toolbar);

    expect(tableBar.classList.contains("visible")).toBe(true);
    expect(tableBar.querySelector('[data-table-action="add-row-above"]').disabled).toBe(true);
    expect(tableBar.querySelector('[data-table-action="remove-row"]').disabled).toBe(true);
    expect(tableBar.querySelector('[data-table-action="remove-col"]').disabled).toBe(false);
    expect(toolbar.querySelector("#sel-heading").disabled).toBe(true);
    expect(toolbar.querySelector("#btn-bold").disabled).toBe(false);

    // Calling add-row-above or remove-row directly from thead must return false without mutating
    expect(engine.performTableAction(editor, "add-row-above")).toBe(false);
    expect(engine.performTableAction(editor, "remove-row")).toBe(false);
    expect(editor.querySelectorAll("thead tr")).toHaveLength(1);
    expect(editor.querySelectorAll("tbody tr")).toHaveLength(1);

    // In the sole body row, remove-row must also be disabled and must NOT delete the table
    const bodyCell = editor.querySelector("tbody .theory-table-cell-editor");
    focusNode(bodyCell);
    engine.syncTableControlsBar(editor, tableBar, toolbar);
    expect(tableBar.querySelector('[data-table-action="add-row-above"]').disabled).toBe(false);
    expect(tableBar.querySelector('[data-table-action="remove-row"]').disabled).toBe(true);
    expect(engine.performTableAction(editor, "remove-row")).toBe(false);
    expect(editor.querySelectorAll("table")).toHaveLength(1);

    // After adding a second body row, remove-row becomes enabled
    expect(engine.performTableAction(editor, "add-row-below")).toBe(true);
    engine.syncTableControlsBar(editor, tableBar, toolbar);
    expect(editor.querySelectorAll("tbody tr")).toHaveLength(2);
    expect(tableBar.querySelector('[data-table-action="remove-row"]').disabled).toBe(false);
  });

  it("disables remove-col when only 1 column remains", () => {
    const { engine, editor, toolbar, tableBar, focusNode } = createEngineDom();
    const tbl = engine.createTableElement(1, 2, true);
    editor.appendChild(tbl);
    focusNode(editor.querySelector("tbody .theory-table-cell-editor"));
    engine.syncTableControlsBar(editor, tableBar, toolbar);

    expect(tableBar.querySelector('[data-table-action="remove-col"]').disabled).toBe(true);
    expect(engine.performTableAction(editor, "remove-col")).toBe(false);
  });

  it("requires 2-step confirmation to delete a non-empty table, but deletes empty table immediately", () => {
    const { engine, editor, toolbar, tableBar, focusNode } = createEngineDom();
    engine.attachRichEditorController(editor, { tableControlsBar: tableBar, toolbarRoot: toolbar });

    // Non-empty table
    const tbl1 = engine.createTableElement(2, 2, true);
    editor.appendChild(tbl1);
    const cell1 = editor.querySelector("tbody .theory-table-cell-editor");
    cell1.textContent = "Important data";
    focusNode(cell1);
    engine.syncTableControlsBar(editor, tableBar, toolbar);

    const delBtn = tableBar.querySelector('[data-table-action="delete-table"]');
    delBtn.click();
    // 1st click arms confirmation, table still exists
    expect(delBtn.dataset.confirmPending).toBe("1");
    expect(editor.querySelectorAll("table")).toHaveLength(1);

    // 2nd click deletes table and hides bar
    delBtn.click();
    expect(editor.querySelectorAll("table")).toHaveLength(0);
    expect(tableBar.classList.contains("visible")).toBe(false);

    // Empty table deletes on 1st click
    const tbl2 = engine.createTableElement(2, 2, true);
    editor.appendChild(tbl2);
    focusNode(editor.querySelector("tbody .theory-table-cell-editor"));
    engine.syncTableControlsBar(editor, tableBar, toolbar);
    delBtn.click();
    expect(editor.querySelectorAll("table")).toHaveLength(0);
  });

  it("disables formatting controls when caret is inside a code block", () => {
    const { engine, editor, toolbar, tableBar, focusNode } = createEngineDom();
    const codeBlk = engine.createAtomicElement(
      engine.renderCodeBlockHtml({ language: "js", code: "const a = 1;" }, { mode: "editor" })
    );
    editor.appendChild(codeBlk);
    focusNode(codeBlk.querySelector(".theory-code-block__pre"));
    engine.syncTableControlsBar(editor, tableBar, toolbar);

    expect(toolbar.querySelector("#btn-bold").disabled).toBe(true);
    expect(toolbar.querySelector("#sel-heading").disabled).toBe(true);
    expect(toolbar.querySelector("#btn-ul").disabled).toBe(true);
  });

  it("strips zero-width space escape nodes when serializing inline code to Delta", () => {
    const { engine, editor } = createEngineDom(
      '<p><code class="theory-inline-code">foo</code>\u200B bar</p>'
    );
    const delta = engine.editorHtmlToDelta(editor);
    const serializedText = delta.ops.map((o) => (typeof o.insert === "string" ? o.insert : "")).join("");
    expect(serializedText).not.toContain("\u200B");
    expect(serializedText).toBe("foo bar\n");
  });

  it("maintains 100% locale parity for all new theory editor keys across ru, en, uk", () => {
    const keys = [
      "fmt_align_menu",
      "tbl_delete_confirm",
      "hl_yellow",
      "hl_green",
      "hl_blue",
      "hl_pink",
      "hl_purple",
      "hl_clear",
      "col_reset",
      "col_slate",
      "col_red",
      "col_blue",
      "img_delete",
    ];
    for (const lang of ["ru", "en", "uk"]) {
      const json = JSON.parse(
        fs.readFileSync(path.join(root, `frontend/assets/locales/${lang}.json`), "utf8")
      );
      for (const key of keys) {
        expect(json.the?.[key], `${lang}.json missing the.${key}`).toBeTruthy();
      }
    }
  });

  it("applies percentage width to floated wrapper (not inner img) and auto-narrows from >75% to 45%", () => {
    const { dom, engine, editor } = createEngineDom(
      '<p><span class="theory-image-wrapper" contenteditable="false" data-float="none"><img src="/api/assets/test-img/content" data-asset-url="/api/assets/test-img/content" data-width="100%" data-align="center" data-float="none" data-rotate="0" data-flip="none" class="theory-image mx-auto" /></span></p><p>Обтекаемый текст.</p>'
    );
    const img = editor.querySelector("img");
    const wrapper = editor.querySelector(".theory-image-wrapper");

    // Enable float left on 100% centered image -> auto-narrows to 45%, strips mx-auto, width on wrapper, img width 100%
    const presLeft = engine.applyImagePresentation(img, { float: "left" }, { editable: true });
    expect(presLeft.float).toBe("left");
    expect(presLeft.width).toBe("45%");
    expect(img.getAttribute("data-width")).toBe("45%");
    expect(img.getAttribute("data-float")).toBe("left");
    expect(img.classList.contains("mx-auto")).toBe(false);
    expect(wrapper.getAttribute("data-float")).toBe("left");
    expect(wrapper.style.float).toBe("left");
    expect(wrapper.style.width).toBe("45%");
    expect(img.style.width).toBe("100%");

    // Switching to float right keeps custom 35% width instead of resetting
    engine.applyImagePresentation(img, { width: "35%" }, { editable: true });
    const presRight = engine.applyImagePresentation(img, { float: "right" }, { editable: true });
    expect(presRight.width).toBe("35%");
    expect(wrapper.style.float).toBe("right");
    expect(wrapper.style.width).toBe("35%");
    expect(img.style.width).toBe("100%");

    // Clicking block align resets float to none and restores mx-auto
    const presCenter = engine.applyImagePresentation(img, { align: "center" }, { editable: true });
    expect(presCenter.float).toBe("none");
    expect(img.getAttribute("data-float")).toBe("none");
    expect(img.classList.contains("mx-auto")).toBe(true);
    expect(wrapper.style.float).toBe("none");
    expect(img.style.width).toBe("35%");

    // 90-deg rotation sets aspect-ratio 1/1 & object-fit contain to prevent vertical overlap
    const presRot = engine.applyImagePresentation(img, { rotate: "90" }, { editable: true });
    expect(presRot.isQuarterTurn).toBe(true);
    expect(img.style.cssText).toContain("aspect-ratio");
    expect(img.style.objectFit).toBe("contain");

    // Round-trip: Delta -> viewer HTML preserves floated wrapper width & inner img 100%
    engine.applyImagePresentation(img, { float: "left", width: "40%", rotate: "0" }, { editable: true });
    const delta = engine.editorHtmlToDelta(editor);
    const imgOp = delta.ops.find((op) => op.insert && op.insert.image);
    expect(imgOp?.attributes?.float).toBe("left");
    expect(imgOp?.attributes?.width).toBe("40%");

    const viewerHtml = engine.renderDeltaToHtml(delta, { mode: "viewer" });
    const viewerBox = dom.window.document.createElement("div");
    viewerBox.innerHTML = viewerHtml;
    const vWrap = viewerBox.querySelector(".theory-image-wrapper");
    const vImg = viewerBox.querySelector(".theory-image");
    expect(vWrap.getAttribute("data-float")).toBe("left");
    expect(vWrap.style.float).toBe("left");
    expect(vWrap.style.width).toBe("40%");
    expect(vImg.style.width).toBe("100%");
  });

  it("insertImageBlockAtSelection never nests <p> inside <p>", () => {
    const { dom, engine, editor } = createEngineDom("<p>Существующий абзац текста</p>");
    const p = editor.querySelector("p");
    const range = dom.window.document.createRange();
    range.setStart(p.firstChild, 5);
    range.collapse(true);

    const img = dom.window.document.createElement("img");
    img.src = "/api/assets/demo/content";
    img.setAttribute("data-asset-url", "/api/assets/demo/content");
    img.setAttribute("data-width", "100%");

    engine.insertImageBlockAtSelection(editor, img, range);
    expect(editor.querySelector("p p")).toBeNull();
    expect(editor.querySelectorAll("img").length).toBe(1);
    const imgP = editor.querySelector("img").closest("p");
    expect(imgP.parentElement).toBe(editor);
  });

  it("delegates clicks on <td> directly into .theory-table-cell-editor and highlights full cell via :focus-within", () => {
    const css = fs.readFileSync(path.join(root, "frontend/assets/theory-rich-content.css"), "utf8");
    expect(css).toContain("border-collapse: separate;");
    expect(css).toContain(".theory-table tbody tr:nth-child(even) td:focus-within");
    expect(css).not.toMatch(/\.theory-table-cell-editor:focus\s*\{[^}]*box-shadow:/s);

    const { dom, engine, editor } = createEngineDom(
      '<div class="theory-atomic-block theory-table-block" contenteditable="false" data-atomic-type="table"><div class="theory-table-scroll"><table class="theory-table" data-has-header="1"><thead><tr><th><div class="theory-table-cell-editor" contenteditable="true" data-col-idx="0">A</div></th><th><div class="theory-table-cell-editor" contenteditable="true" data-col-idx="1">B</div></th></tr></thead><tbody><tr><td><div class="theory-table-cell-editor" contenteditable="true" data-col-idx="0">Long multi-line text</div></td><td><div class="theory-table-cell-editor" contenteditable="true" data-col-idx="1"><br></div></td></tr></tbody></table></div></div>'
    );
    engine.attachRichEditorController(editor, {});
    const emptyTd = editor.querySelectorAll("tbody td")[1];
    const emptyCellEditor = emptyTd.querySelector(".theory-table-cell-editor");
    let focused = false;
    emptyCellEditor.focus = () => { focused = true; };

    emptyTd.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true }));
    expect(focused).toBe(true);
  });
});
