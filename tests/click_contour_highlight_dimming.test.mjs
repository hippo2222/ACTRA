import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";
import fs from "fs";
import path from "path";

function loadText(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

function mountClickUi() {
  const dom = new JSDOM('<!DOCTYPE html><html><body><div id="app"></div></body></html>', {
    url: "http://localhost",
    runScripts: "dangerously",
    resources: "usable",
  });
  global.window = dom.window;
  global.document = dom.window.document;
  global.HTMLElement = dom.window.HTMLElement;
  global.HTMLInputElement = dom.window.HTMLInputElement;
  global.SVGElement = dom.window.SVGElement;
  global.Node = dom.window.Node;
  global.PointerEvent = dom.window.PointerEvent || dom.window.MouseEvent;
  if (!dom.window.PointerEvent) dom.window.PointerEvent = dom.window.MouseEvent;
  if (!dom.window.HTMLElement.prototype.setPointerCapture) {
    dom.window.HTMLElement.prototype.setPointerCapture = () => {};
  }
  if (!dom.window.HTMLElement.prototype.releasePointerCapture) {
    dom.window.HTMLElement.prototype.releasePointerCapture = () => {};
  }
  dom.window.requestAnimationFrame = (cb) => setTimeout(cb, 0);
  dom.window.cancelAnimationFrame = (id) => clearTimeout(id);
  dom.window.console = console;
  dom.window.TaskMetadataPanel = {
    create() {
      return {
        rootEl: dom.window.document.createElement("div"),
        api: { collect: () => null, setLocked: () => {}, updateAnnotationTotals: () => {} },
      };
    },
  };
  dom.window.eval(loadText("frontend/ClickUI/ClickUI.web.js"));
  return dom;
}

describe("Click contour highlight dimming (ClickUI + Click Editor)", () => {
  it("ClickUI dims non-highlighted .clickui-halo-underlay paths and strips glow filters on hover, then restores cleanly", () => {
    const dom = mountClickUi();
    const container = dom.window.document.getElementById("app");
    const task = {
      task_type: "click",
      difficulty: 1,
      task_data: {
        task_type: "click",
        _difficulty_level: 1,
        content: { prompt: "Найдите структуры", image_url: "", mode: "click" },
      },
      answer_key: {
        targets: [
          { label: "Правое легкое", shape: "polygon", points: [[0.1, 0.1], [0.3, 0.1], [0.3, 0.3], [0.1, 0.3]] },
          { label: "Трахея", shape: "polygon", points: [[0.45, 0.1], [0.55, 0.1], [0.55, 0.35], [0.45, 0.35]] },
          {
            label: "Билатеральный очаг",
            shape: "polygon",
            polygons: [
              [[0.65, 0.15], [0.8, 0.15], [0.8, 0.3], [0.65, 0.3]],
              [[0.65, 0.55], [0.8, 0.55], [0.8, 0.7], [0.65, 0.7]],
            ],
          },
        ],
      },
    };

    dom.window.ClickUI.render(container, task, { runtimeMode: true });
    dom.window.ClickUI.applyCheckFeedback({
      success: false,
      details: {
        found_targets: [0],
        click_results: [{ target_index: 0, click_success: true, matched_click_idx: 0 }],
      },
    });

    const halos = Array.from(container.querySelectorAll(".clickui-halo-underlay[data-halo-target-index]"));
    expect(halos.length).toBeGreaterThanOrEqual(4); // 1 + 1 + 2 composite parts
    halos.forEach((h) => {
      expect(h.getAttribute("data-base-stroke")).toBeTruthy();
    });

    // Hover target row 0 in Result Registry
    const rows = Array.from(container.querySelectorAll('[data-clickui="target-row"]'));
    expect(rows.length).toBe(3);
    rows[0].dispatchEvent(new dom.window.MouseEvent("mouseenter", { bubbles: true }));

    const halo0 = halos.filter((h) => h.getAttribute("data-halo-target-index") === "0");
    const haloOther = halos.filter((h) => h.getAttribute("data-halo-target-index") !== "0");
    expect(halo0.length).toBeGreaterThan(0);
    expect(haloOther.length).toBeGreaterThan(0);

    halo0.forEach((h) => expect(h.style.opacity).toBe("1"));
    haloOther.forEach((h) => expect(h.style.opacity).toBe("0.08"));

    // Non-highlighted colored paths also dim to 0.22 and drop their halo drop-shadow filter
    const otherPaths = Array.from(container.querySelectorAll('svg path[data-target-index="1"], svg path[data-target-index="2"]'));
    expect(otherPaths.length).toBeGreaterThanOrEqual(3);
    otherPaths.forEach((p) => {
      expect(p.style.opacity).toBe("0.22");
      expect(p.style.filter).toBe("none");
    });

    // Hover out restores halos and paths cleanly
    rows[0].dispatchEvent(new dom.window.MouseEvent("mouseleave", { bubbles: true }));
    halos.forEach((h) => expect(h.style.opacity).toBe(""));
    otherPaths.forEach((p) => expect(p.style.opacity).toBe(""));
  });

  it("Click Editor dims other contours on highlightAnnotation and keeps single-focus highlight", () => {
    const css = loadText("frontend/Editor/click_editor.css");
    expect(css).toContain(".annotation-shape.is-dimmed");
    expect(css).toContain(".annotation-label.is-dimmed");
    expect(css).not.toMatch(/@keyframes annotationHighlightPulse[\s\S]*?opacity:\s*0\.6/);

    const dom = new JSDOM(
      '<!DOCTYPE html><html><body><div id="canvas-container"><img id="main-image" /><svg id="annotation-overlay"></svg></div><div id="annotation-list"></div></body></html>',
      { url: "http://localhost", runScripts: "dangerously" }
    );
    global.window = dom.window;
    global.document = dom.window.document;
    global.HTMLElement = dom.window.HTMLElement;
    global.SVGElement = dom.window.SVGElement;
    global.Node = dom.window.Node;
    global.requestAnimationFrame = (cb) => cb();
    dom.window.requestAnimationFrame = (cb) => cb();
    dom.window.wt = (_k, fb) => fb;
    global.wt = (_k, fb) => fb;
    dom.window.__CLICK_EDITOR_AUTO_INIT_DISABLED__ = true;
    dom.window.BaseEditor = class BaseEditor {};
    global.BaseEditor = dom.window.BaseEditor;
    dom.window.eval(loadText("frontend/Editor/click_editor.js") + "\n;window.ClickEditor = ClickEditor;");
    const ClickEditor = dom.window.ClickEditor;

    const editor = Object.create(ClickEditor.prototype);
    editor.overlay = dom.window.document.getElementById("annotation-overlay");
    editor.annotationList = dom.window.document.getElementById("annotation-list");
    editor.img = dom.window.document.getElementById("main-image");
    editor.baseImageWidth = 800;
    editor.baseImageHeight = 600;
    editor.zoom = 1;
    editor.contourDisplayMode = "full";
    editor.labelDisplayMode = "default";
    editor.showHiddenAnnotations = false;
    editor.selectedAnnotationIndex = null;
    editor.selectedVertex = null;
    editor.currentPolygonPoints = [];
    editor.drawingFreehand = false;
    editor.freehandPoints = [];
    editor.annotationHighlights = new Map();
    editor.highlightTimers = new Map();
    editor.annotations = [
      { type: "polygon", label: "Контур 1", color: "#ef4444", points: [[100, 100], [250, 100], [250, 220], [100, 220]] },
      { type: "polygon", label: "Контур 2", color: "#3b82f6", points: [[350, 120], [500, 120], [500, 260], [350, 260]] },
      { type: "polygon", label: "Контур 3", color: "#10b981", points: [[550, 200], [700, 200], [700, 360], [550, 360]] },
    ];
    editor.syncDrawingActiveState = () => {};
    editor.logScaleEvent = () => {};
    editor.renderAnnotationList = () => {};
    editor.scrollAnnotationIntoView = () => {};
    editor.shouldRenderLabel = () => true;
    editor.naturalToDisplay = (pt) => pt;
    editor.getBaseLabelFontSize = () => 12;
    editor.getLabelScaleFactor = () => 1;
    editor.getLabelMaxWidth = () => 220;
    editor.getAdaptiveStrokeWidth = (w) => w;
    editor.getAdaptiveHandleRadius = (r) => r;
    editor.computeLabelLayout = () => ({ width: 80, height: 24, paddingX: 8, paddingY: 4, fontSize: 12, lineHeight: 16, lines: ["Label"] });
    editor.getCentroid = (pts) => [pts[0][0] + 20, pts[0][1] + 20];
    editor.getAnnotationPolygons = (ann) => [ann.points];

    editor.highlightAnnotation(0);

    const shapes0 = Array.from(editor.overlay.querySelectorAll('.annotation-shape[data-annotation-index="0"]'));
    const shapes1 = Array.from(editor.overlay.querySelectorAll('.annotation-shape[data-annotation-index="1"]'));
    const shapes2 = Array.from(editor.overlay.querySelectorAll('.annotation-shape[data-annotation-index="2"]'));
    const label0 = editor.overlay.querySelector('.annotation-label[data-annotation-index="0"]');
    const label1 = editor.overlay.querySelector('.annotation-label[data-annotation-index="1"]');

    expect(shapes0[0].classList.contains("is-highlighted")).toBe(true);
    expect(shapes0[0].classList.contains("is-dimmed")).toBe(false);
    expect(shapes1[0].classList.contains("is-dimmed")).toBe(true);
    expect(shapes2[0].classList.contains("is-dimmed")).toBe(true);
    expect(label0.classList.contains("is-highlighted")).toBe(true);
    expect(label1.classList.contains("is-dimmed")).toBe(true);

    // Highlighting contour 1 clears contour 0 highlight (single focus)
    editor.highlightAnnotation(1);
    expect(editor.annotationHighlights.size).toBe(1);
    expect(editor.overlay.querySelector('.annotation-shape[data-annotation-index="0"]').classList.contains("is-dimmed")).toBe(true);
    expect(editor.overlay.querySelector('.annotation-shape[data-annotation-index="1"]').classList.contains("is-highlighted")).toBe(true);

    // Clearing restores all contours cleanly
    editor.resetHighlightState();
    expect(editor.overlay.querySelectorAll(".is-dimmed").length).toBe(0);
    expect(editor.overlay.querySelectorAll(".is-highlighted").length).toBe(0);
  });
});
