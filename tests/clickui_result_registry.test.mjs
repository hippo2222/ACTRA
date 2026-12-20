import { beforeEach, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import fs from "fs";
import path from "path";

function loadScript(filePath) {
  return fs.readFileSync(path.resolve(process.cwd(), filePath), "utf8");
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
  global.Node = dom.window.Node;
  global.PointerEvent = dom.window.PointerEvent || dom.window.MouseEvent;

  if (!dom.window.PointerEvent) {
    dom.window.PointerEvent = dom.window.MouseEvent;
  }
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
        api: {
          collect: () => null,
          setLocked: () => {},
          updateAnnotationTotals: () => {},
        },
      };
    },
  };

  dom.window.eval(loadScript("frontend/ClickUI/ClickUI.web.js"));
  return dom;
}

function createL1ClickTaskFixture() {
  return {
    task_type: "click",
    difficulty: 1,
    task_data: {
      task_type: "click",
      _difficulty_level: 1,
      content: {
        prompt: "Найдите правое легкое и трахею",
        image_url: "",
        mode: "click",
      },
    },
    answer_key: {
      targets: [
        {
          label: "Правое легкое",
          shape: "polygon",
          points: [[10, 10], [30, 10], [30, 30], [10, 30]],
        },
        {
          label: "Трахея",
          shape: "polygon",
          points: [[40, 10], [50, 10], [50, 30], [40, 30]],
        },
      ],
    },
  };
}

function createL2ClickTaskFixture() {
  return {
    task_type: "click",
    difficulty: 2,
    task_data: {
      task_type: "click",
      _difficulty_level: 2,
      content: {
        prompt: "Найдите структуры и укажите их названия",
        image_url: "",
        mode: "click_and_label",
        requires_labels: true,
      },
    },
    answer_key: {
      targets: [
        {
          label: "Правое легкое",
          shape: "polygon",
          points: [[10, 10], [30, 10], [30, 30], [10, 30]],
        },
        {
          label: "Трахея",
          shape: "polygon",
          points: [[40, 10], [50, 10], [50, 30], [40, 30]],
        },
      ],
    },
  };
}

function createL3DrawTaskFixture() {
  return {
    task_type: "draw",
    difficulty: 3,
    task_data: {
      task_type: "draw",
      _difficulty_level: 3,
      content: {
        prompt: "Обведите контур сердца",
        image_url: "",
        mode: "draw",
      },
    },
    answer_key: {
      targets: [
        {
          label: "Сердце",
          shape: "polygon",
          points: [[10, 10], [40, 10], [40, 40], [10, 40]],
        },
      ],
    },
  };
}

describe("ClickUI Result Registry (Stage 4)", () => {
  let dom;

  beforeEach(() => {
    dom = mountClickUi();
  });

  it("transforms sidebar header into Result Registry and adds filter tabs", () => {
    const task = createL1ClickTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    // Pre-check: targets panel title says "Цели для поиска"
    const titleBefore = container.querySelector('[data-clickui="targets-title"]');
    expect(titleBefore?.textContent).toContain("Цели для поиска");

    // Apply check feedback
    dom.window.ClickUI.applyCheckFeedback({
      success: true,
      details: {
        found_targets: [0, 1],
      },
    });

    // Header transformed
    const titleAfter = container.querySelector('[data-clickui="targets-title"]');
    expect(titleAfter?.textContent).toBe("Разбор ответа");

    // Filter controls present
    const btnAll = container.querySelector('[data-clickui-filter="all"]');
    const btnErrors = container.querySelector('[data-clickui-filter="errors"]');
    expect(btnAll).toBeTruthy();
    expect(btnErrors).toBeTruthy();
    expect(btnAll?.textContent).toContain("Все (2)");
    expect(btnErrors?.textContent).toContain("Ошибки (0)");
  });

  it("displays hit status and matched click details in target rows", () => {
    const task = createL1ClickTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    dom.window.ClickUI.applyCheckFeedback({
      success: false,
      details: {
        found_targets: [0],
        click_results: [
          { target_index: 0, click_success: true, matched_click_idx: 0 },
        ],
      },
    });

    const rows = Array.from(container.querySelectorAll('[data-clickui="target-row"]'));
    expect(rows).toHaveLength(2);

    // Target 0: found
    expect(rows[0]?.textContent).toContain("Правое легкое");
    expect(rows[0]?.textContent).toContain("Найдена");
    expect(rows[0]?.textContent).toContain("Клик №1");
    expect(rows[0]?.getAttribute("data-has-error")).toBe("false");

    // Target 1: missed
    expect(rows[1]?.textContent).toContain("Трахея");
    expect(rows[1]?.textContent).toContain("Пропущено");
    expect(rows[1]?.textContent).toContain("Отметка не была поставлена");
    expect(rows[1]?.getAttribute("data-has-error")).toBe("true");
  });

  it("populates target rows in Result Registry for Level 2 (where targets were hidden during attempt)", () => {
    const task = createL2ClickTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    // Pre-check: in L2 attempt phase, target rows were hidden
    const rowsBefore = container.querySelectorAll('[data-clickui="target-row"]');
    expect(rowsBefore).toHaveLength(0);

    // Provide check feedback with 1 matched label and 1 unmatched label
    dom.window.ClickUI.applyCheckFeedback({
      success: false,
      details: {
        found_targets: [0, 1],
        labels: {
          matched_labels: [[0, "правое легкое", "Правое легкое"]],
          unmatched_labels: [[1, "пищевод", "Трахея"]],
        },
      },
    });

    // After check: target rows are populated in Registry
    const rowsAfter = Array.from(container.querySelectorAll('[data-clickui="target-row"]'));
    expect(rowsAfter).toHaveLength(2);

    // Row 0: matched label
    expect(rowsAfter[0]?.textContent).toContain("Правое легкое");
    expect(rowsAfter[0]?.textContent).toContain("Найдена");
    expect(rowsAfter[0]?.getAttribute("data-has-error")).toBe("false");

    // Row 1: label error
    expect(rowsAfter[1]?.textContent).toContain("Трахея");
    expect(rowsAfter[1]?.textContent).toContain("Ошибка названия");
    expect(rowsAfter[1]?.textContent).toContain("Введено:");
    expect(rowsAfter[1]?.textContent).toContain("пищевод");
    expect(rowsAfter[1]?.textContent).toContain("Ожидалось:");
    expect(rowsAfter[1]?.textContent).toContain("Трахея");
    expect(rowsAfter[1]?.getAttribute("data-has-error")).toBe("true");
  });

  it("displays coverage percentage for Level 3 draw tasks in Registry", () => {
    const task = createL3DrawTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    dom.window.ClickUI.applyCheckFeedback({
      success: true,
      details: {
        found_targets: [0],
        polygon_results: [
          { target_index: 0, polygon_success: true, coverage: 92, threshold: 75 },
        ],
      },
    });

    const rows = Array.from(container.querySelectorAll('[data-clickui="target-row"]'));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toContain("Сердце");
    expect(rows[0]?.textContent).toContain("Покрытие: 92% (порог: 75%)");
  });

  it("rounds fractional coverage percentage to 1 decimal place in Registry", () => {
    const task = createL3DrawTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    dom.window.ClickUI.applyCheckFeedback({
      success: true,
      details: {
        found_targets: [0],
        polygon_results: [
          { target_index: 0, polygon_success: true, coverage: 87.36440163151957, threshold: 75 },
        ],
      },
    });

    const rows = Array.from(container.querySelectorAll('[data-clickui="target-row"]'));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toContain("Сердце");
    expect(rows[0]?.textContent).toContain("Покрытие: 87.4% (порог: 75%)");
  });

  it("rounds fractional low coverage percentage in status pill and detail in Registry", () => {
    const task = createL3DrawTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    dom.window.ClickUI.applyCheckFeedback({
      success: false,
      details: {
        found_targets: [],
        polygon_results: [
          { target_index: 0, polygon_success: false, coverage: 46.7891234, threshold: 75 },
        ],
      },
    });

    const rows = Array.from(container.querySelectorAll('[data-clickui="target-row"]'));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toContain("Сердце");
    expect(rows[0]?.textContent).toContain("46.8%");
    expect(rows[0]?.textContent).toContain("Покрытие: 46.8% (порог: 75%)");
  });

  it("filters items by errors and all when filter buttons are clicked", () => {
    const task = createL1ClickTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    dom.window.ClickUI.applyCheckFeedback({
      success: false,
      details: {
        found_targets: [0], // target 0 found, target 1 missed
      },
    });

    const btnAll = container.querySelector('[data-clickui-filter="all"]');
    const btnErrors = container.querySelector('[data-clickui-filter="errors"]');
    const rows = Array.from(container.querySelectorAll('[data-clickui="target-row"]'));

    // Default tab after check is "Все" -> both rows visible initially
    expect(rows[0]?.classList.contains("hidden")).toBe(false);
    expect(rows[1]?.classList.contains("hidden")).toBe(false);

    // Click "Ошибки" -> Target 0 (success) hidden, Target 1 (error) visible
    btnErrors?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(rows[0]?.classList.contains("hidden")).toBe(true);
    expect(rows[1]?.classList.contains("hidden")).toBe(false);

    // Click "Все" -> both rows visible again
    btnAll?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(rows[0]?.classList.contains("hidden")).toBe(false);
    expect(rows[1]?.classList.contains("hidden")).toBe(false);
  });

  it("displays placeholder when error filter is active but there are 0 errors", () => {
    const task = createL1ClickTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    dom.window.ClickUI.applyCheckFeedback({
      success: true,
      details: {
        found_targets: [0, 1], // all found, 0 errors
      },
    });

    const btnErrors = container.querySelector('[data-clickui-filter="errors"]');
    const placeholder = container.querySelector('[data-clickui="no-errors-placeholder"]');

    expect(placeholder?.classList.contains("hidden")).toBe(true);

    // Click "Ошибки"
    btnErrors?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));

    expect(placeholder?.classList.contains("hidden")).toBe(false);
    expect(placeholder?.textContent).toContain("Ошибок не обнаружено");
  });

  it("renders no hover inspector bar above workspace (1B) and auto-scrolls sidebar on canvas hover in both Все and Ошибки tabs", async () => {
    const task = createL1ClickTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    dom.window.ClickUI.applyCheckFeedback({
      success: false,
      details: {
        found_targets: [0],
        click_results: [{ target_index: 0, click_success: true, matched_click_idx: 0 }],
      },
    });

    // Variant 1B: no in-flow or floating inspector bar above the image
    expect(container.querySelector('[data-clickui="result-inspector"]')).toBeNull();

    // Auto-scroll on canvas hover in "Ошибки" tab
    const scrollEl = container.querySelector('[data-clickui="targets-list-section"]');
    expect(scrollEl).toBeTruthy();
    const scrollCalls = [];
    scrollEl.scrollTo = (opts) => scrollCalls.push(opts);
    scrollEl.getBoundingClientRect = () => ({ top: 0, bottom: 200, left: 0, right: 320, width: 320, height: 200 });

    const rows = Array.from(container.querySelectorAll('[data-clickui="target-row"]'));
    rows[1].getBoundingClientRect = () => ({ top: 320, bottom: 380, left: 0, right: 320, width: 320, height: 60 });

    const tabRefSvg = container.querySelector('[data-clickui="viewport-tab"] svg');
    const missedPath = tabRefSvg?.querySelector('path[data-target-index="1"]');
    expect(missedPath).toBeTruthy();
    missedPath.dispatchEvent(new dom.window.MouseEvent("mouseenter", { bubbles: true }));

    await new Promise((resolve) => setTimeout(resolve, 90));
    expect(scrollCalls.length).toBeGreaterThanOrEqual(1);
    expect(scrollCalls[0]?.top).toBeGreaterThan(0);

    // Switch to "Все" and verify hovering target 0 also auto-scrolls when off-screen
    const btnAll = container.querySelector('[data-clickui-filter="all"]');
    btnAll?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    rows[0].getBoundingClientRect = () => ({ top: -120, bottom: -60, left: 0, right: 320, width: 320, height: 60 });
    scrollEl.scrollTop = 200;
    const foundPath = tabRefSvg?.querySelector('path[data-target-index="0"]');
    foundPath?.dispatchEvent(new dom.window.MouseEvent("mouseenter", { bubbles: true }));

    await new Promise((resolve) => setTimeout(resolve, 90));
    expect(scrollCalls.length).toBeGreaterThanOrEqual(2);
  });

  it("updates all Result Workspace and Registry texts dynamically on i18n:changed", () => {
    const task = createL1ClickTaskFixture();
    const container = document.getElementById("app");

    const enLoc = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "frontend/assets/locales/en.json"), "utf8"));
    const ukLoc = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), "frontend/assets/locales/uk.json"), "utf8"));

    let activeLoc = enLoc;
    dom.window.i18n = {
      t: (key) => {
        if (typeof activeLoc[key] === "string") return activeLoc[key];
        const parts = key.split(".");
        let cur = activeLoc;
        for (const p of parts) {
          if (!cur || typeof cur !== "object") return key;
          cur = cur[p];
        }
        return typeof cur === "string" ? cur : key;
      }
    };

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    dom.window.ClickUI.applyCheckFeedback({
      success: true,
      score: 100,
      details: {
        found_targets: [0, 1],
      },
    });

    // Check English initial strings
    expect(container.querySelector('[data-clickui="targets-title"]')?.textContent).toBe("Answer Review");
    expect(container.querySelector('[data-clickui="result-verdict-badge"]')?.textContent).toContain("Passed");
    expect(container.querySelector('[data-clickui-filter="all"]')?.textContent).toContain("All (2)");
    expect(container.querySelector('[data-clickui-filter="errors"]')?.textContent).toContain("Errors (0)");

    // Switch to Ukrainian
    activeLoc = ukLoc;
    dom.window.dispatchEvent(new dom.window.CustomEvent("i18n:changed"));

    // Check Ukrainian translated strings (including 6A layer toggles)
    expect(container.querySelector('[data-clickui="targets-title"]')?.textContent).toBe("Розбір відповіді");
    expect(container.querySelector('[data-clickui="result-verdict-badge"]')?.textContent).toContain("Зараховано");
    expect(container.querySelector('[data-clickui-filter="all"]')?.textContent).toContain("Всі (2)");
    expect(container.querySelector('[data-clickui-filter="errors"]')?.textContent).toContain("Помилки (0)");
    expect(container.querySelector('[data-clickui="toggle-user-marks"]')?.textContent).toContain("Мої кліки");
    expect(container.querySelector('[data-clickui="toggle-reference"]')?.textContent).toContain("Еталон");
  });

  it("defaults to single large layered canvas (6A) and collapses split view on narrow containers", () => {
    let resizeCallback = null;
    const resizeCallbacks = [];
    dom.window.ResizeObserver = class {
      constructor(cb) {
        resizeCallbacks.push(cb);
      }
      observe() {}
      disconnect() {}
    };

    const task = createL1ClickTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    dom.window.ClickUI.applyCheckFeedback({
      success: true,
      details: {
        found_targets: [0, 1],
      },
    });

    const sbsGrid = container.querySelector('[data-clickui="result-side-by-side"]');
    const tabsContainer = container.querySelector('[data-clickui="result-tabs-container"]');
    const sideBtn = container.querySelector('[data-clickui="mode-side-by-side"]');

    expect(resizeCallbacks.length).toBeGreaterThanOrEqual(1);

    // Default mode is single layered view (not side-by-side)
    expect(sbsGrid?.classList.contains("hidden")).toBe(true);
    expect(tabsContainer?.classList.contains("hidden")).toBe(false);

    // User manually toggles split view on desktop
    sideBtn?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(sbsGrid?.classList.contains("hidden")).toBe(false);
    expect(tabsContainer?.classList.contains("hidden")).toBe(true);

    // Narrow container (< 640px) collapses split view back to single canvas
    resizeCallbacks.forEach((cb) => cb([{ contentRect: { width: 600 } }]));
    expect(sbsGrid?.classList.contains("hidden")).toBe(true);
    expect(tabsContainer?.classList.contains("hidden")).toBe(false);
  });

  it("counts errors strictly by targets (4A) and renders unmatched/duplicate clicks in compact diagnostic strip", () => {
    const task = createL1ClickTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    dom.window.ClickUI.restoreInput({
      clicks: [
        { x: 15, y: 15 },
        { x: 16, y: 16 },
        { x: 99, y: 99 },
      ],
      action_history: [{ kind: "click" }, { kind: "click" }, { kind: "click" }],
    });

    const userActionsBefore = container.querySelector('[data-clickui="user-actions-section"]');
    expect(userActionsBefore).toBeNull();

    dom.window.ClickUI.applyCheckFeedback({
      success: false,
      details: {
        found_targets: [0],
        target_matches: { "0": 0 },
        duplicate_clicks: [1],
        off_target_clicks: [2],
      },
    });

    const userActionsAfter = container.querySelector('[data-clickui="user-actions-section"]');
    expect(userActionsAfter).toBeNull();

    const targetRows = Array.from(container.querySelectorAll('[data-clickui="target-row"]'));
    const unmatchedChips = Array.from(container.querySelectorAll('[data-clickui="unmatched-action-row"]'));
    const strip = container.querySelector('[data-clickui="unmatched-actions-strip"]');

    expect(targetRows).toHaveLength(2);
    expect(unmatchedChips).toHaveLength(2);
    expect(strip).toBeTruthy();

    // 4A: 2 targets total, 1 missed target -> "Все (2)" and "Ошибки (1)" (no double count!)
    const btnAll = container.querySelector('[data-clickui-filter="all"]');
    const btnErrors = container.querySelector('[data-clickui-filter="errors"]');
    expect(btnAll?.textContent).toContain("Все (2)");
    expect(btnErrors?.textContent).toContain("Ошибки (1)");

    expect(unmatchedChips[0]?.textContent).toContain("Клик 2 — повтор");
    expect(unmatchedChips[1]?.textContent).toContain("Клик 3 — мимо");

    btnErrors?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));

    expect(targetRows[0]?.classList.contains("hidden")).toBe(true);
    expect(targetRows[1]?.classList.contains("hidden")).toBe(false);
    expect(unmatchedChips[0]?.classList.contains("hidden")).toBe(false);
    expect(unmatchedChips[1]?.classList.contains("hidden")).toBe(false);
  });

  it("properly displays draw task results with polygon, line, and extra user actions in Registry and sets badRefTargets on failure", () => {
    const task = {
      task_type: "draw",
      difficulty: 1,
      task_data: {
        task_type: "draw",
        _difficulty_level: 1,
        content: {
          prompt: "Обведите очаг и проведите ось",
          image_url: "",
          mode: "draw",
          requires_drawing: true,
        },
      },
      answer_key: {
        targets: [
          {
            label: "Очаг",
            shape: "polygon",
            points: [[10, 10], [40, 10], [40, 40], [10, 40]],
          },
          {
            label: "Ось",
            shape: "line",
            points: [[10, 10], [40, 40]],
          },
        ],
      },
    };
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    // Simulate user drawing 2 polygons and 1 line
    dom.window.ClickUI.restoreInput({
      polygons: [
        { points: [[10, 10], [40, 10], [40, 40], [10, 40]] },
        { points: [[200, 200], [250, 200], [250, 250], [200, 250]] },
      ],
      lines: [
        { points: [[300, 300], [350, 350]] },
      ],
      action_history: [
        { kind: "polygon" },
        { kind: "polygon" },
        { kind: "line" },
      ],
    });

    // Evaluation result: target 0 found (coverage 90%), target 1 missed (coverage 10%)
    dom.window.ClickUI.applyCheckFeedback({
      success: false,
      details: {
        found_targets: [0],
        polygon_results: [
          { target_index: 0, polygon_success: true, coverage: 90, threshold: 75, matched_polygon_idx: 0 },
        ],
        line_results: [
          { target_index: 1, line_success: false, coverage: 10, threshold: 75, matched_line_idx: null },
        ],
      },
    });

    const targetRows = Array.from(container.querySelectorAll('[data-clickui="target-row"]'));
    const unmatchedRows = Array.from(container.querySelectorAll('[data-clickui="unmatched-action-row"]'));

    expect(targetRows).toHaveLength(2);
    expect(unmatchedRows).toHaveLength(2);

    // Target 0: found with 90% coverage
    expect(targetRows[0]?.textContent).toContain("Очаг");
    expect(targetRows[0]?.textContent).toContain("Найдена");
    expect(targetRows[0]?.textContent).toContain("Покрытие: 90% (порог: 75%)");
    expect(targetRows[0]?.getAttribute("data-has-error")).toBe("false");

    // Target 1: line failed (10% coverage, threshold 75%)
    expect(targetRows[1]?.textContent).toContain("Ось");
    expect(targetRows[1]?.textContent).toContain("10%");
    expect(targetRows[1]?.getAttribute("data-has-error")).toBe("true");

    // Unmatched actions rendered as compact diagnostic chips (4A)
    expect(unmatchedRows[0]?.getAttribute("data-clickui-action-key")).toBe("polygon:1");
    expect(unmatchedRows[0]?.textContent).toContain("Контур 2");
    expect(unmatchedRows[1]?.getAttribute("data-clickui-action-key")).toBe("line:0");
    expect(unmatchedRows[1]?.textContent).toContain("Клик 1 — мимо");

    // badRefTargets should contain index 1
    const badTargets = dom.window.ClickUI.getState().badRefTargets;
    expect(badTargets).toBeInstanceOf(dom.window.Set);
    expect(badTargets.has(1)).toBe(true);
    expect(badTargets.has(0)).toBe(false);

    // Filter by errors
    const btnErrors = container.querySelector('[data-clickui-filter="errors"]');
    btnErrors?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));

    expect(targetRows[0]?.classList.contains("hidden")).toBe(true);
    expect(targetRows[1]?.classList.contains("hidden")).toBe(false);
    expect(unmatchedRows[0]?.classList.contains("hidden")).toBe(false);
    expect(unmatchedRows[1]?.classList.contains("hidden")).toBe(false);
  });

  it("renders 6A layered toolbar (My clicks, Reference, Split view) with independent layer visibility toggles", () => {
    const task = createL1ClickTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    dom.window.ClickUI.applyCheckFeedback({
      success: true,
      details: {
        found_targets: [0, 1],
      },
    });

    const toolbar = container.querySelector('[data-clickui="result-viewport-toolbar"]');
    expect(toolbar).toBeTruthy();

    const modeSwitch = container.querySelector('[data-clickui="result-mode-switch"]');
    expect(modeSwitch?.getAttribute("role")).toBe("toolbar");

    const toggleUserBtn = container.querySelector('[data-clickui="toggle-user-marks"]');
    const toggleRefBtn = container.querySelector('[data-clickui="toggle-reference"]');
    const sideBtn = container.querySelector('[data-clickui="mode-side-by-side"]');
    const resetViewBtn = container.querySelector('[data-clickui="result-reset-view"]');
    const zoomBtn = container.querySelector('[data-clickui="result-zoom-btn"]');

    expect(toggleUserBtn).toBeTruthy();
    expect(toggleRefBtn).toBeTruthy();
    expect(sideBtn).toBeTruthy();
    expect(resetViewBtn).toBeTruthy();
    expect(zoomBtn).toBeTruthy();

    const sbsGrid = container.querySelector('[data-clickui="result-side-by-side"]');
    const tabsContainer = container.querySelector('[data-clickui="result-tabs-container"]');
    const tabSvgs = Array.from(container.querySelectorAll('[data-clickui="viewport-tab"] svg'));
    expect(tabSvgs).toHaveLength(3); // [0] = ref, [1] = user, [2] = ref-labels (hidden by default)

    // Default mode: single large canvas with both layers visible, target labels off by default
    expect(sbsGrid?.classList.contains("hidden")).toBe(true);
    expect(tabsContainer?.classList.contains("hidden")).toBe(false);
    expect(toggleUserBtn?.getAttribute("aria-pressed")).toBe("true");
    expect(toggleRefBtn?.getAttribute("aria-pressed")).toBe("true");
    expect(sideBtn?.getAttribute("aria-pressed")).toBe("false");
    expect(tabSvgs[0].style.display).toBe("block");
    expect(tabSvgs[1].style.display).toBe("block");
    expect(tabSvgs[2].style.display).toBe("none");

    // Hide user clicks -> only reference remains visible
    toggleUserBtn?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(toggleUserBtn?.getAttribute("aria-pressed")).toBe("false");
    expect(tabSvgs[1].style.display).toBe("none");
    expect(tabSvgs[0].style.display).toBe("block");

    // Cycle reference: 1st click -> 20% opacity (dim) so background image stays clearly visible
    toggleRefBtn?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(toggleRefBtn?.getAttribute("data-ref-mode")).toBe("dim");
    expect(toggleRefBtn?.getAttribute("aria-pressed")).toBe("mixed");
    expect(toggleRefBtn?.textContent).toContain("20%");
    expect(tabSvgs[0].style.display).toBe("block");
    expect(tabSvgs[0].style.opacity).toBe("0.2");

    // 2nd click -> hide reference completely (clean image)
    toggleRefBtn?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(toggleRefBtn?.getAttribute("data-ref-mode")).toBe("off");
    expect(toggleRefBtn?.getAttribute("aria-pressed")).toBe("false");
    expect(tabSvgs[0].style.display).toBe("none");
    expect(tabSvgs[1].style.display).toBe("none");

    // 3rd click -> back to full 100% opacity
    toggleRefBtn?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(toggleRefBtn?.getAttribute("data-ref-mode")).toBe("full");
    expect(toggleRefBtn?.getAttribute("aria-pressed")).toBe("true");
    expect(tabSvgs[0].style.display).toBe("block");
    expect(tabSvgs[0].style.opacity).toBe("1");

    // Toggle split view (2 снимка)
    sideBtn?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(sideBtn?.getAttribute("aria-pressed")).toBe("true");
    expect(sbsGrid?.classList.contains("hidden")).toBe(false);
    expect(tabsContainer?.classList.contains("hidden")).toBe(true);

    // Toggle back to single canvas
    sideBtn?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(sideBtn?.getAttribute("aria-pressed")).toBe("false");
    expect(sbsGrid?.classList.contains("hidden")).toBe(true);
    expect(tabsContainer?.classList.contains("hidden")).toBe(false);
  });

  it("renders clean reference contours without target number badges (3A) and provides pre-check eye toggle with auto-reveal", () => {
    const task = createL1ClickTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    // Pre-check eye toggle is disabled when there are 0 clicks
    const eyeBtn = container.querySelector('[data-clickui="toolbar-toggle-marks"]');
    const hiddenBadge = container.querySelector('[data-clickui="marks-hidden-badge"]');
    expect(eyeBtn).toBeTruthy();
    expect(eyeBtn?.disabled).toBe(true);
    expect(hiddenBadge?.classList.contains("hidden")).toBe(true);

    eyeBtn?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(dom.window.ClickUI.getState().showUserMarks).toBe(true);
    expect(hiddenBadge?.classList.contains("hidden")).toBe(true);

    // Placing a click enables eye toggle; clicking it hides markers and shows hidden badge
    const img = container.querySelector("img");
    Object.defineProperty(img, "naturalWidth", { configurable: true, value: 100 });
    Object.defineProperty(img, "naturalHeight", { configurable: true, value: 100 });
    img.getBoundingClientRect = () => ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 });
    const viewport = container.querySelector('[data-clickui="viewport"]');
    viewport?.dispatchEvent(new dom.window.MouseEvent("click", { clientX: 20, clientY: 20, bubbles: true }));

    expect(eyeBtn?.disabled).toBe(false);
    eyeBtn?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(dom.window.ClickUI.getState().showUserMarks).toBe(false);
    expect(eyeBtn?.getAttribute("aria-pressed")).toBe("true");
    expect(hiddenBadge?.classList.contains("hidden")).toBe(false);

    // Placing a new click auto-reveals markers
    viewport?.dispatchEvent(new dom.window.MouseEvent("click", { clientX: 30, clientY: 30, bubbles: true }));

    expect(dom.window.ClickUI.getState().showUserMarks).toBe(true);
    expect(hiddenBadge?.classList.contains("hidden")).toBe(true);

    // After check: reference SVG has clean contours with ZERO numbered index badges
    dom.window.ClickUI.applyCheckFeedback({
      success: false,
      details: {
        found_targets: [0],
        click_results: [{ target_index: 0, click_success: true, matched_click_idx: 0 }],
      },
    });

    const tabSvgs = Array.from(container.querySelectorAll('[data-clickui="viewport-tab"] svg'));
    const refSvg = tabSvgs[0];
    const userSvg = tabSvgs[1];
    expect(refSvg?.querySelectorAll(".clickui-contour-index-badge")).toHaveLength(0);
    // Clean layer isolation: user overlay SVG must not duplicate found-target reference polygons
    expect(userSvg?.querySelector('[data-review-key="found-target:0"]')).toBeNull();
  });

  it("provides unified zoom cluster and context-aware fullscreen buttons without clutter", () => {
    const task = createL1ClickTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    dom.window.ClickUI.applyCheckFeedback({
      success: true,
      details: {
        found_targets: [0, 1],
      },
    });

    // 1. Zoom cluster in toolbar
    const zoomCluster = container.querySelector('[data-clickui="result-zoom-cluster"]');
    const zoomOutBtn = container.querySelector('[data-clickui="result-zoom-out"]');
    const zoomInBtn = container.querySelector('[data-clickui="result-zoom-in"]');
    const resetViewBtn = container.querySelector('[data-clickui="result-reset-view"]');
    const tabZoomBtn = container.querySelector('[data-clickui="result-zoom-btn"]');

    expect(zoomCluster).toBeTruthy();
    expect(zoomOutBtn).toBeTruthy();
    expect(zoomInBtn).toBeTruthy();
    expect(resetViewBtn).toBeTruthy();

    // 2. In single-canvas mode (default 6A), toolbar fullscreen button is visible
    expect(tabZoomBtn?.classList.contains("hidden")).toBe(false);

    // 3. Card headers have distinct open_in_full buttons for split view
    const userPreviewZoom = container.querySelector('[data-clickui="review-user-preview-zoom"]');
    const refPreviewZoom = container.querySelector('[data-clickui="review-reference-preview-zoom"]');
    expect(userPreviewZoom).toBeTruthy();
    expect(refPreviewZoom).toBeTruthy();
    expect(userPreviewZoom?.querySelector(".material-symbols-outlined")?.textContent).toBe("open_in_full");
    expect(refPreviewZoom?.querySelector(".material-symbols-outlined")?.textContent).toBe("open_in_full");
    expect(userPreviewZoom?.getAttribute("aria-label")).toBe("Развернуть ответ на весь экран");
    expect(refPreviewZoom?.getAttribute("aria-label")).toBe("Развернуть эталон на весь экран");

    // 4. Switching to split view (2 снимка) hides toolbar fullscreen button
    const sideBtn = container.querySelector('[data-clickui="mode-side-by-side"]');
    sideBtn?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(tabZoomBtn?.classList.contains("hidden")).toBe(true);

    // 5. Open modal and check modal zoom controls
    userPreviewZoom?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    const modalControls = dom.window.document.querySelector('[data-clickui="modal-zoom-controls"]');
    expect(modalControls).toBeTruthy();
    const modalButtons = Array.from(modalControls?.querySelectorAll("button") || []);
    expect(modalButtons.length).toBe(3); // Zoom out, Scale badge/reset, Zoom in
  });

  it("renders typo status pill, pedagogical diff, gentle hover opacity, and inset focus ring", () => {
    const task = createL2ClickTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });

    dom.window.ClickUI.restoreInput({
      labels_clicks: ["Правое легкае", "Трахея"],
      clicks: [
        { x: 20, y: 20, scale_factor: 1.0, offset_x: 0.0, offset_y: 0.0 },
        { x: 45, y: 20, scale_factor: 1.0, offset_x: 0.0, offset_y: 0.0 },
      ],
      action_history: [{ kind: "click" }, { kind: "click" }],
    });

    dom.window.ClickUI.applyCheckFeedback({
      success: true,
      score: 100,
      details: {
        level: 2,
        found_targets: [0, 1],
        total_targets: 2,
        click_results: [
          { target_index: 0, click_success: true, matched_click_idx: 0 },
          { target_index: 1, click_success: true, matched_click_idx: 1 },
        ],
        labels: {
          success: true,
          score: 100,
          matched_labels: [
            [0, "Правое легкае", "Правое легкое"],
            [1, "Трахея", "Трахея"],
          ],
          unmatched_labels: [],
          tolerance_matches: [
            {
              index: 0,
              type: "typo",
              user_answer: "Правое легкае",
              correct_answer: "Правое легкое",
              target_index: 0,
              matched_click_idx: 0,
            },
          ],
        },
      },
    });

    // 1. Result Registry row for target 0 should have typo pill
    const targetRows = Array.from(container.querySelectorAll('[data-clickui="target-row"]'));
    expect(targetRows.length).toBe(2);

    const typoRow = targetRows.find((r) => r.getAttribute("data-target-index") === "0");
    expect(typoRow).toBeTruthy();

    const pill = typoRow.querySelector('[data-clickui="status-pill"]');
    expect(pill?.textContent).toContain("Опечатка");
    expect(pill?.querySelector(".material-symbols-outlined")?.textContent).toBe("spellcheck");

    // 2. Typo diff box with fine-grained character highlighting
    expect(typoRow.textContent).toContain("Введено:");
    expect(typoRow.textContent).toContain("«Правое легкае»");
    expect(typoRow.textContent).toContain("Ожидалось:");
    expect(typoRow.textContent).toContain("«Правое легкое»");
    const charDiffDel = typoRow.querySelector(".text-rose-600, .dark\\:text-rose-400");
    expect(charDiffDel).toBeTruthy();
    expect(charDiffDel?.textContent).toBe("а");
    const charDiffIns = typoRow.querySelector(".text-emerald-600, .dark\\:text-emerald-400");
    expect(charDiffIns).toBeTruthy();
    expect(charDiffIns?.textContent).toBe("о");

    // 2b. Exact match row (target 1) must NEVER be marked as typo
    const exactRow = targetRows.find((r) => r.getAttribute("data-target-index") === "1");
    expect(exactRow).toBeTruthy();
    const exactPill = exactRow.querySelector('[data-clickui="status-pill"]');
    expect(exactPill?.textContent).toContain("Найдена");
    expect(exactPill?.textContent).not.toContain("Опечатка");
    expect(exactRow.textContent).not.toContain("Введено:");

    // 3. In runtimeMode review, bottom label lists are suppressed (registry is single source of truth)
    expect(container.querySelector('[data-clickui="review-user-labels"]')).toBeNull();
    expect(container.querySelector('[data-clickui="review-reference-labels"]')).toBeNull();

    // 4. Hovering on target row does not render an inspector bar (1B) and highlights row cleanly
    typoRow.dispatchEvent(new dom.window.MouseEvent("mouseenter", { bubbles: true }));
    expect(container.querySelector(".clickui-result-inspector")).toBeNull();
  });

  it("syncs missed target status-icon badge colors and renders compact unmatched diagnostic strip (4A)", () => {
    const task = createL1ClickTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });
    dom.window.ClickUI.restoreInput({
      clicks: [{ x: 95, y: 95 }],
      action_history: [{ kind: "click" }],
    });

    dom.window.ClickUI.applyCheckFeedback({
      success: false,
      details: {
        found_targets: [],
        click_results: [
          { target_index: 0, click_success: false },
          { target_index: 1, click_success: false },
        ],
        off_target_clicks: [0],
      },
    });

    const strip = container.querySelector('[data-clickui="unmatched-actions-strip"]');
    expect(strip?.textContent).toContain("Неточные клики:");

    const targetRows = Array.from(container.querySelectorAll('[data-clickui="target-row"]'));
    const unmatchedRows = Array.from(container.querySelectorAll('[data-clickui="unmatched-action-row"]'));
    const missedBadge = targetRows[0]?.querySelector(".task-chip");

    // Missed target status-icon badge uses slate-blue (#3b82f6 -> rgb(59, 130, 246)) and close icon (3A-1)
    expect(missedBadge?.style.backgroundColor).toBe("rgb(59, 130, 246)");
    expect(missedBadge?.textContent).toContain("close");
    // Compact miss chip shows "Клик 1 — мимо"
    expect(unmatchedRows[0]?.textContent).toContain("Клик 1 — мимо");

    // Filter switching keeps miss strip visible in "Ошибки" view without inflating error count (2 targets, 0 found -> 2 errors)
    const btnErrors = container.querySelector('[data-clickui-filter="errors"]');
    expect(btnErrors?.textContent).toContain("Ошибки (2)");
    btnErrors?.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(strip?.classList.contains("hidden")).toBe(false);
  });

  it("shows explicit label match count and hides opaque percentage when L2 fails on label text", () => {
    const task = createL2ClickTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });
    dom.window.ClickUI.restoreInput({
      clicks: [{ x: 20, y: 20 }, { x: 45, y: 20 }],
      labels_clicks: ["Правое легкое", "Пищевод"],
      action_history: [{ kind: "click" }, { kind: "click" }],
    });

    const feedback = {
      success: false,
      score: 85,
      details: {
        found_targets: [0, 1],
        labels: {
          matched_labels: [[0, "Правое легкое", "Правое легкое"]],
          unmatched_labels: [[1, "Пищевод", "Трахея"]],
        },
      },
    };
    dom.window.ClickUI.applyCheckFeedback(feedback);

    const workspace = container.querySelector('[data-clickui="review-comparison"]');
    const labelsCompact = workspace?.querySelector('[data-clickui="labels-found-compact"]');
    expect(labelsCompact?.textContent).toBe("Названия: 1/2");
    expect(workspace?.textContent).toContain("Цели: 2/2");
    expect(workspace?.textContent).not.toContain("85%");
    expect(container.textContent).toContain("edit_note");
    expect(container.textContent).toContain("Ошибка названия");
  });

  it("hides redundant filter tabs and idle hint on 0-error draw review, anchors 1-decimal coverage badge outside contour, and skips duplicate dashed target in user pane", () => {
    const task = createL3DrawTaskFixture();
    const container = document.getElementById("app");

    dom.window.ClickUI.render(container, task, { runtimeMode: true });
    dom.window.ClickUI.restoreInput({
      polygons: [
        {
          points: [
            { x: 20, y: 25 },
            { x: 50, y: 25 },
            { x: 50, y: 55 },
            { x: 20, y: 55 },
          ],
        },
      ],
      action_history: [{ kind: "polygon" }],
    });

    dom.window.ClickUI.applyCheckFeedback({
      success: true,
      details: {
        found_targets: [0],
        polygon_results: [
          {
            target_index: 0,
            matched_polygon_idx: 0,
            polygon_success: true,
            coverage: 91.54,
            threshold: 75,
          },
        ],
      },
    });

    const filterWrap = container.querySelector('[data-clickui="registry-filter-controls"]');
    expect(filterWrap?.classList.contains("hidden")).toBe(true);

    // 1B: no inspector bar rendered above workspace
    expect(container.querySelector('[data-clickui="result-inspector"]')).toBeNull();

    const userViewportSvg = container.querySelector('[data-clickui="viewport-user"] svg');
    const badge = userViewportSvg?.querySelector(".clickui-coverage-badge");
    expect(badge).toBeTruthy();
    expect(badge?.textContent).toBe("91.5%");
    // Contour top edge in default 100x100 natural space is y=25 -> badge sits outside above y=25
    expect(Number(badge?.getAttribute("data-cy"))).toBeLessThan(25);
    // "Ваш ответ" must not draw duplicate dashed target overlay over user contour
    expect(userViewportSvg?.querySelector('[data-review-key="found-target:0"]')).toBeNull();
  });

  it("accounts for #s1-action-bar in side-column maxHeight without locking height to mainColumn", () => {
    const task = createL1ClickTaskFixture();
    const container = document.getElementById("app");

    // Create a mock floating #s1-action-bar in the document
    const actionBar = dom.window.document.createElement("div");
    actionBar.id = "s1-action-bar";
    Object.defineProperty(actionBar, "offsetHeight", { configurable: true, value: 60 });
    dom.window.document.body.appendChild(actionBar);

    Object.defineProperty(dom.window, "innerWidth", { configurable: true, value: 1280 });
    Object.defineProperty(dom.window, "innerHeight", { configurable: true, value: 720 });

    dom.window.ClickUI.render(container, task, { runtimeMode: true });
    const sideColumnShell = container.querySelector('[data-clickui="side-column-shell"]');
    const sideColumn = container.querySelector('[data-clickui="side-column"]');
    const shellRect = () => ({ top: 80, bottom: 500, left: 850, right: 1226, width: 376, height: 420 });
    sideColumnShell.getBoundingClientRect = shellRect;
    sideColumn.getBoundingClientRect = shellRect;

    const st = dom.window.ClickUI.getState();
    st._updateSideColumnMaxHeight();

    // 720 - 80 - (60 + 28) = 552px maxHeight, and height must remain empty (auto)
    expect(sideColumn.style.maxHeight).toBe("552px");
    expect(sideColumn.style.height).toBe("");

    // Regression: calling _updateSideColumnMaxHeight on scroll must never clear
    // maxHeight or reset sideColumn.scrollTop.
    sideColumn.scrollTop = 140;
    const maxHeightWrites = [];
    const origSetMaxHeight = Object.getOwnPropertyDescriptor(dom.window.CSSStyleDeclaration.prototype, "maxHeight");
    if (origSetMaxHeight && origSetMaxHeight.set) {
      Object.defineProperty(sideColumn.style, "maxHeight", {
        configurable: true,
        get() { return origSetMaxHeight.get.call(this); },
        set(val) {
          maxHeightWrites.push(val);
          origSetMaxHeight.set.call(this, val);
        },
      });
    }
    st._updateSideColumnMaxHeight();
    expect(maxHeightWrites).not.toContain("");
    expect(sideColumn.scrollTop).toBe(140);
    expect(sideColumn.style.maxHeight).toBe("552px");

    actionBar.remove();
  });

  it("toggles independent workspace target labels (Button A) with full non-truncated text and anti-overlap", () => {
    const longLabel = "Левая передняя нисходящая коронарная артерия";
    const task = {
      task_id: "click-labels-full",
      task_type: "click",
      difficulty: 1,
      task_data: {
        task_type: "click",
        _difficulty_level: 1,
        content: {
          prompt: "Найдите структуры",
          image_url: "",
          mode: "click",
        },
      },
      answer_key: {
        targets: [
          {
            label: longLabel,
            shape: "polygon",
            points: [[200, 150], [260, 150], [260, 210], [200, 210]],
          },
          {
            label: "Легочный ствол",
            shape: "polygon",
            // Same centroid as target 0 to verify anti-overlap repulsion
            points: [[205, 155], [255, 155], [255, 205], [205, 205]],
          },
        ],
      },
    };
    const container = document.getElementById("app");
    dom.window.ClickUI.render(container, task, { runtimeMode: true });
    dom.window.ClickUI.restoreInput({
      clicks: [{ x: 230, y: 180 }],
      action_history: [{ kind: "click" }],
    });
    dom.window.ClickUI.applyCheckFeedback({
      success: false,
      details: {
        found_targets: [0],
        click_results: [
          { target_index: 0, click_success: true, matched_click_idx: 0 },
          { target_index: 1, click_success: false },
        ],
      },
    });

    const toggleLabelsBtn = container.querySelector('[data-clickui="toggle-ref-labels"]');
    const toggleRefBtn = container.querySelector('[data-clickui="toggle-reference"]');
    const svgTabLabels = container.querySelector('[data-clickui="svg-tab-labels"]');
    const svgTabRef = container.querySelector('[data-clickui="svg-tab-labels"]')?.parentElement?.querySelector("svg");

    // OFF by default
    expect(toggleLabelsBtn).toBeTruthy();
    expect(toggleLabelsBtn.classList.contains("hidden")).toBe(false);
    expect(toggleLabelsBtn.getAttribute("aria-pressed")).toBe("false");
    expect(svgTabLabels.style.display).toBe("none");

    // Toggle ON -> renders full wrapped label text without ellipsis truncation
    toggleLabelsBtn.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(toggleLabelsBtn.getAttribute("aria-pressed")).toBe("true");
    expect(svgTabLabels.style.display).toBe("block");

    const labelNodes = Array.from(svgTabLabels.querySelectorAll('[data-clickui-ref-label="true"]'));
    expect(labelNodes.length).toBe(2);
    const firstText = Array.from(labelNodes[0].querySelectorAll("tspan")).map((t) => t.textContent).join(" ");
    expect(firstText).toBe(longLabel);
    expect(firstText).not.toContain("…");
    expect(labelNodes[0].querySelectorAll("tspan").length).toBeGreaterThanOrEqual(2);

    // Anti-overlap separated the two coincident centroids
    const x0 = Number(labelNodes[0].getAttribute("data-cx"));
    const y0 = Number(labelNodes[0].getAttribute("data-cy"));
    const x1 = Number(labelNodes[1].getAttribute("data-cx"));
    const y1 = Number(labelNodes[1].getAttribute("data-cy"));
    expect(Math.hypot(x1 - x0, y1 - y0)).toBeGreaterThan(10);

    // Independent from "Эталон": cycling reference contours (full -> dim 20% -> off) keeps labels visible
    toggleRefBtn.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(svgTabRef.style.opacity).toBe("0.2");
    expect(svgTabLabels.style.display).toBe("block");
    toggleRefBtn.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true }));
    expect(svgTabRef.style.display).toBe("none");
    expect(svgTabLabels.style.display).toBe("block");
  });

  it("hides target labels toggle when no target has a custom label", () => {
    const task = {
      task_id: "click-unnamed",
      task_type: "click",
      difficulty: 1,
      task_data: {
        task_type: "click",
        _difficulty_level: 1,
        content: { prompt: "", image_url: "", mode: "click" },
      },
      answer_key: {
        targets: [{ label: "", shape: "polygon", points: [[10, 10], [40, 10], [40, 40], [10, 40]] }],
      },
    };
    const container = document.getElementById("app");
    dom.window.ClickUI.render(container, task, { runtimeMode: true });
    dom.window.ClickUI.applyCheckFeedback({ success: true, details: { found_targets: [0] } });
    const toggleLabelsBtn = container.querySelector('[data-clickui="toggle-ref-labels"]');
    expect(toggleLabelsBtn?.classList.contains("hidden")).toBe(true);
  });

  it("mounts 42px top/bottom scroll fade scrims and clears 48px safe zone during hover auto-scroll", () => {
    vi.useFakeTimers();
    try {
      const task = createL1ClickTaskFixture();
      const container = document.getElementById("app");
      dom.window.ClickUI.render(container, task, { runtimeMode: true });
      dom.window.ClickUI.applyCheckFeedback({
        success: false,
        details: { found_targets: [], click_results: [{ target_index: 0, click_success: false }, { target_index: 1, click_success: false }] },
      });

      const fadeTop = container.querySelector('[data-clickui="scroll-fade-top"]');
      const fadeBottom = container.querySelector('[data-clickui="scroll-fade-bottom"]');
      const listSection = container.querySelector('[data-clickui="targets-list-section"]');
      expect(fadeTop?.style.height).toBe("42px");
      expect(fadeBottom?.style.height).toBe("42px");
      expect(listSection?.style.scrollPaddingBlock).toBe("48px");

      // Simulate scrollable container where target row 1 sits inside the bottom 42px fade scrim
      Object.defineProperty(listSection, "scrollHeight", { configurable: true, value: 800 });
      Object.defineProperty(listSection, "clientHeight", { configurable: true, value: 300 });
      Object.defineProperty(listSection, "scrollTop", { configurable: true, writable: true, value: 0 });
      listSection.getBoundingClientRect = () => ({ top: 100, bottom: 400, left: 0, right: 340, width: 340, height: 300 });
      const scrollSpy = vi.fn();
      listSection.scrollTo = scrollSpy;

      // Update fades on scroll event -> bottom fade visible, top fade hidden
      listSection.dispatchEvent(new dom.window.Event("scroll"));
      expect(fadeTop.getAttribute("data-visible")).toBe("false");
      expect(fadeBottom.getAttribute("data-visible")).toBe("true");

      // Row 1 is at bottom 365..392 (only 8px above container bottom -> behind 42px fade scrim!)
      const row1 = container.querySelector('[data-clickui="target-row"][data-target-index="1"]');
      row1.getBoundingClientRect = () => ({ top: 365, bottom: 392, left: 0, right: 320, width: 320, height: 27 });

      // Hover target 1 on the canvas -> must auto-scroll clear of the 42px scrim!
      const refPath1 = container.querySelector('[data-clickui="viewport-tab"] svg [data-target-index="1"]');
      refPath1.dispatchEvent(new dom.window.MouseEvent("mouseenter", { bubbles: true }));
      vi.advanceTimersByTime(80);

      expect(scrollSpy).toHaveBeenCalledTimes(1);
      expect(scrollSpy.mock.calls[0][0].top).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("mounts 42px top/bottom scroll fade scrims on outer side-column when explanation causes outer scroll", () => {
    const task = createL1ClickTaskFixture();
    const container = document.getElementById("app");
    dom.window.ClickUI.render(container, task, { runtimeMode: true });
    dom.window.ClickUI.applyCheckFeedback({
      success: false,
      explanation: "Подробное пояснение по анатомии гортани, которое уводит боковую панель за пределы высоты экрана.",
      details: {
        found_targets: [],
        click_results: [
          { target_index: 0, click_success: false },
          { target_index: 1, click_success: false },
        ],
      },
    });

    const sideShell = container.querySelector('[data-clickui="side-column-shell"]');
    const sideColumn = container.querySelector('[data-clickui="side-column"]');
    const sideFadeTop = container.querySelector('[data-clickui="side-scroll-fade-top"]');
    const sideFadeBottom = container.querySelector('[data-clickui="side-scroll-fade-bottom"]');
    const expCard = sideColumn?.querySelector('[data-clickui="explanation"]');
    const reviewPanel = sideColumn?.querySelector('[data-clickui="summary-result"], [data-clickui="targets-panel"]');

    expect(sideShell).toBeTruthy();
    expect(expCard).toBeTruthy();
    expect(reviewPanel).toBeTruthy();
    expect(Boolean(expCard.compareDocumentPosition(reviewPanel) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    expect(sideColumn?.classList.contains("clickui-registry-scroll")).toBe(true);
    expect(sideColumn?.style.overflow).toBe("auto");
    expect(sideFadeTop?.style.height).toBe("42px");
    expect(sideFadeBottom?.style.height).toBe("42px");

    // Simulate outer sideColumn overflowing vertically (e.g. "Пояснение" card clipped at bottom)
    Object.defineProperty(sideColumn, "scrollHeight", { configurable: true, value: 820 });
    Object.defineProperty(sideColumn, "clientHeight", { configurable: true, value: 520 });
    Object.defineProperty(sideColumn, "scrollTop", { configurable: true, writable: true, value: 0 });

    sideColumn.dispatchEvent(new dom.window.Event("scroll"));
    expect(sideFadeTop.getAttribute("data-visible")).toBe("false");
    expect(sideFadeBottom.getAttribute("data-visible")).toBe("true");
    expect(sideFadeBottom.style.opacity).toBe("1");

    // Scroll down midway -> both top and bottom scrims become visible
    sideColumn.scrollTop = 120;
    sideColumn.dispatchEvent(new dom.window.Event("scroll"));
    expect(sideFadeTop.getAttribute("data-visible")).toBe("true");
    expect(sideFadeBottom.getAttribute("data-visible")).toBe("true");

    // Scroll to bottom -> top scrim visible, bottom scrim hidden
    sideColumn.scrollTop = 300;
    sideColumn.dispatchEvent(new dom.window.Event("scroll"));
    expect(sideFadeTop.getAttribute("data-visible")).toBe("true");
    expect(sideFadeBottom.getAttribute("data-visible")).toBe("false");
  });

  it("renders larger reference polygons underneath smaller nested polygons for reliable hover", () => {
    const task = {
      task_id: "click-nested-zorder",
      task_type: "click",
      difficulty: 1,
      task_data: {
        task_type: "click",
        _difficulty_level: 1,
        content: { prompt: "Найдите структуры", image_url: "", mode: "click" },
      },
      answer_key: {
        targets: [
          // Target 0: small nested square (40x40 = 1600)
          { label: "Очаг", shape: "polygon", points: [[80, 80], [120, 80], [120, 120], [80, 120]] },
          // Target 1: large outer square (200x200 = 40000) authored AFTER target 0
          { label: "Печень", shape: "polygon", points: [[0, 0], [200, 0], [200, 200], [0, 200]] },
        ],
      },
    };
    const container = document.getElementById("app");
    dom.window.ClickUI.render(container, task, { runtimeMode: true });
    dom.window.ClickUI.applyCheckFeedback({
      success: true,
      details: {
        found_targets: [0, 1],
        click_results: [
          { target_index: 0, click_success: true, matched_click_idx: 0 },
          { target_index: 1, click_success: true, matched_click_idx: 1 },
        ],
      },
    });

    const refSvg = container.querySelector('[data-clickui="viewport-tab"] svg');
    const renderedTargets = Array.from(refSvg.querySelectorAll("[data-target-index]"))
      .map((el) => el.getAttribute("data-target-index"))
      .filter((v, i, arr) => arr.indexOf(v) === i);

    // Target 1 (larger outer polygon) must come BEFORE Target 0 (smaller nested polygon) in DOM order
    expect(renderedTargets).toEqual(["1", "0"]);
  });
});



