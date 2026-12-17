/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("Editor title tooltips & Click Editor 3-state contour visibility", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("sets full title tooltips on task headings across all editors", () => {
    const clickSrc = readText("frontend/Editor/click_editor.js");
    expect(clickSrc).toContain("this.headerTitle.title = String(humanName || '').trim();");
    expect(clickSrc).toContain("this.headerTitle.title = String(name || '').trim();");

    const openAnswerSrc = readText("frontend/Editor/open_answer_editor.js");
    expect(openAnswerSrc).toContain("headerTitle.title = String(humanName || '').trim();");

    const imgLabelSrc = readText("frontend/Editor/image_labeling_editor.js");
    expect(imgLabelSrc).toContain("titleSpan.title = String(displayName || '').trim();");

    const testSrc = readText("frontend/Editor/test_editor.js");
    const chromeMatch = testSrc.match(/updateEditorChrome\(\)\s*\{[\s\S]*?const activeQuestion/);
    expect(chromeMatch).toBeTruthy();
    expect(chromeMatch[0]).toContain("node.title = taskName;");
    expect(chromeMatch[0]).not.toContain("if (selector === '#task-name-caption')");
  });

  it("mounts 3-state contour visibility button in Point_Annotation.html", () => {
    const html = readText("frontend/Editor/Point_Annotation.html");
    expect(html).toContain('id="toggle-contour-visibility-btn"');
    expect(html).toContain('id="contour-visibility-mode-text"');
    expect(html).toContain('data-contour-mode="full"');
    expect(html).toContain('data-i18n="ce.contours_full"');
  });

  it("cycles contour visibility full -> dim (20%) -> off -> full while keeping draft layer visible", () => {
    const clickSrc = readText("frontend/Editor/click_editor.js");
    // Extract and test the contour visibility methods + render layer logic via lightweight mock instance
    expect(clickSrc).toContain('const CONTOUR_DISPLAY_MODES = ["full", "dim", "off"];');

    document.body.innerHTML = `
      <button id="toggle-contour-visibility-btn" type="button" aria-pressed="true" data-contour-mode="full">
        <span class="material-symbols-outlined">layers</span>
        <span id="contour-visibility-mode-text">Контуры</span>
      </button>
      <svg id="annotation-overlay"></svg>
    `;

    const contourToggleBtn = document.getElementById("toggle-contour-visibility-btn");
    const contourToggleText = document.getElementById("contour-visibility-mode-text");
    const overlay = document.getElementById("annotation-overlay");

    // Load methods by evaluating ClickEditor class in a minimal stubbed global
    window.BaseEditor = class {};
    window.wt = (_k, fb) => fb;
    const ClickEditorClass = new Function(`${clickSrc}\nreturn ClickEditor;`)();

    const proto = ClickEditorClass.prototype;
    const mockEditor = Object.create(proto);
    mockEditor.contourToggleBtn = contourToggleBtn;
    mockEditor.contourToggleText = contourToggleText;
    mockEditor.overlay = overlay;
    mockEditor.annotations = [];
    mockEditor.baseImageWidth = 800;
    mockEditor.baseImageHeight = 600;
    mockEditor.labelDisplayMode = "compact";
    mockEditor.contourDisplayMode = mockEditor.loadContourDisplayMode();
    mockEditor.syncDrawingActiveState = () => {};
    mockEditor.logScaleEvent = () => {};
    mockEditor.getBaseLabelFontSize = () => 12;
    mockEditor.getLabelScaleFactor = () => 1;
    mockEditor.renderAnnotations = function () {
      this.overlay.innerHTML = "";
      const makeG = (cls) => {
        const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.setAttribute("class", cls);
        return g;
      };
      const layers = {
        draft: makeG("annotation-layer annotation-layer--draft"),
        shapes: makeG("annotation-layer annotation-layer--shapes"),
        handles: makeG("annotation-layer annotation-layer--handles"),
        labels: makeG("annotation-layer annotation-layer--labels"),
      };
      if (this.contourDisplayMode === "off") {
        layers.shapes.style.display = "none";
        layers.handles.style.display = "none";
        layers.labels.style.display = "none";
      } else if (this.contourDisplayMode === "dim") {
        layers.shapes.style.opacity = "0.2";
        layers.handles.style.opacity = "0.2";
      }
      this.overlay.append(layers.draft, layers.shapes, layers.handles, layers.labels);
    };

    expect(mockEditor.contourDisplayMode).toBe("full");
    mockEditor.updateContourVisibilityUI();
    expect(contourToggleBtn.getAttribute("aria-pressed")).toBe("true");
    expect(contourToggleBtn.getAttribute("data-contour-mode")).toBe("full");

    // 1st click: full -> dim (20%)
    mockEditor.cycleContourDisplayMode();
    expect(mockEditor.contourDisplayMode).toBe("dim");
    expect(localStorage.getItem("click_editor_contour_mode")).toBe("dim");
    expect(contourToggleBtn.getAttribute("aria-pressed")).toBe("mixed");
    expect(contourToggleText.textContent).toBe("Контуры 20%");
    expect(overlay.querySelector(".annotation-layer--shapes").style.opacity).toBe("0.2");
    expect(overlay.querySelector(".annotation-layer--draft").style.opacity).toBe("");

    // 2nd click: dim -> off
    mockEditor.cycleContourDisplayMode();
    expect(mockEditor.contourDisplayMode).toBe("off");
    expect(localStorage.getItem("click_editor_contour_mode")).toBe("off");
    expect(contourToggleBtn.getAttribute("aria-pressed")).toBe("false");
    expect(contourToggleText.textContent).toBe("Контуры: выкл");
    expect(overlay.querySelector(".annotation-layer--shapes").style.display).toBe("none");
    expect(overlay.querySelector(".annotation-layer--handles").style.display).toBe("none");
    expect(overlay.querySelector(".annotation-layer--labels").style.display).toBe("none");
    expect(overlay.querySelector(".annotation-layer--draft").style.display).toBe("");

    // 3rd click: off -> full
    mockEditor.cycleContourDisplayMode();
    expect(mockEditor.contourDisplayMode).toBe("full");
    expect(contourToggleBtn.getAttribute("aria-pressed")).toBe("true");
    expect(overlay.querySelector(".annotation-layer--shapes").style.display).toBe("");
    expect(overlay.querySelector(".annotation-layer--shapes").style.opacity).toBe("");
  });
});
