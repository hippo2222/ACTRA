/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import fs from "fs";
import path from "path";

function loadScript(filePath) {
  const fullPath = path.resolve(process.cwd(), filePath);
  return fs.readFileSync(fullPath, "utf8");
}

function buildShell() {
  document.body.innerHTML = `
    <div id="status-banner"></div>
    <div id="current-task-title"></div>
    <div id="current-task-type"></div>
    <div id="task-progress-meta"></div>
    <button id="current-task-title-toggle" class="hidden" type="button"></button>
    <div id="task-title"></div>
    <div id="task-meta"></div>
    <div id="task-ref-label"></div>
    <div id="task-description"></div>
    <div id="task-image"></div>
    <div id="progress-label"></div>
    <div id="difficulty-label"></div>
    <div id="progress-bar"></div>
    <div id="task-header-meta"></div>
    <div id="task-header-block"></div>
    <div id="task-header-label"></div>
    <button id="check-answer-btn" type="button"></button>
    <button id="next-task-btn" type="button"></button>
    <div id="result-box">
      <div id="result-inner">
        <div id="result-header">
          <div id="result-icon-wrap"><span id="result-icon"></span></div>
          <div id="result-title"></div>
        </div>
        <div id="result-body">
          <div id="result-message"></div>
          <div id="result-details"></div>
          <div id="result-keywords"></div>
          <div id="result-user-answer"></div>
          <div id="result-decision-context"></div>
          <div id="result-reference">
            <div id="result-reference-card">
              <div id="result-reference-title"></div>
              <div id="result-reference-text"></div>
            </div>
          </div>
          <div id="result-decision-actions">
            <button id="result-decision-accept" type="button"></button>
            <button id="result-decision-reject" type="button"></button>
          </div>
        </div>
      </div>
    </div>
    <div id="task-content"></div>
  `;
}

function initTaskRenderer() {
  window.requestAnimationFrame =
    window.requestAnimationFrame || ((cb) => cb());
  global.requestAnimationFrame = window.requestAnimationFrame;

    window.SessionState = {
      currentTask: null,
      paused: false,
      isLoading: false,
      canGoNext: false,
      currentTaskChecked: false,
      sessionId: "sess-1",
    };
  window.UIHelpers = {
    setCanGoNext: vi.fn(),
    showStatus: vi.fn(),
  };
  window.DraftStorage = {
    loadDraft: vi.fn(() => null),
  };

  delete window.TaskRenderer;
  window.eval(loadScript("frontend/S1/task-renderer.js"));
  return window.TaskRenderer;
}

describe("TaskRenderer UI state", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    buildShell();
  });

  afterEach(() => {
    delete global.requestAnimationFrame;
  });

  it("clears stale task UI when no task is available", () => {
    const TaskRenderer = initTaskRenderer();
    document.getElementById("task-content").innerHTML =
      '<button id="stale-content">Old task</button>';
    document.getElementById("result-box").classList.remove("hidden");
    document.getElementById("status-banner").textContent = "Old error";
    document.getElementById("status-banner").classList.remove("hidden");
    window.SessionState.currentTask = { task_type: "open_answer" };

    TaskRenderer.renderTask(null);

    expect(window.UIHelpers.setCanGoNext).toHaveBeenCalledWith(false);
    expect(window.SessionState.currentTask).toBeNull();
    expect(document.getElementById("stale-content")).toBeNull();
    expect(document.getElementById("task-content").textContent).toContain(
      "Для этой сессии больше нет доступных заданий."
    );
    expect(
      document.getElementById("result-box").classList.contains("hidden")
    ).toBe(true);
    expect(
      document.getElementById("status-banner").classList.contains("hidden")
    ).toBe(true);
    expect(document.getElementById("check-answer-btn").disabled).toBe(true);
    expect(
      document.getElementById("check-answer-btn").classList.contains("hidden")
    ).toBe(true);
  });

  it("clears stale open-answer result fragments when new payload omits them", () => {
    const TaskRenderer = initTaskRenderer();
    window.SessionState.currentTask = {
      task_type: "open_answer",
      task_id: "t1",
      task_data: {},
    };

    const keywordsBox = document.getElementById("result-keywords");
    const userAnswerBox = document.getElementById("result-user-answer");
    const referenceWrap = document.getElementById("result-reference");
    const referenceTitle = document.getElementById("result-reference-title");
    const referenceText = document.getElementById("result-reference-text");

    keywordsBox.classList.remove("hidden");
    userAnswerBox.classList.remove("hidden");
    referenceWrap.classList.remove("hidden");
    keywordsBox.textContent = "old keywords";
    userAnswerBox.textContent = "old answer";
    referenceTitle.textContent = "old title";
    referenceText.textContent = "old reference";

    TaskRenderer.showEvaluationResult({
      success: false,
      message: "Nope",
      details: {},
    });

    expect(keywordsBox.textContent).toBe("");
    expect(userAnswerBox.textContent).toBe("");
    expect(referenceTitle.textContent).toBe("");
    expect(referenceText.textContent).toBe("");
    expect(keywordsBox.classList.contains("hidden")).toBe(true);
    expect(userAnswerBox.classList.contains("hidden")).toBe(true);
    expect(referenceWrap.classList.contains("hidden")).toBe(true);
    expect(document.getElementById("result-message").textContent).toBe("Nope");
  });

  it("loads local drafts by task ref and queue slot for retry copies", () => {
    window.SequenceUI = {
      render: vi.fn(),
      restoreInput: vi.fn(),
    };

    try {
      const TaskRenderer = initTaskRenderer();
      const draftPayload = {
        levels: [{ level_id: "level_1", blocks: ["wolf_a"] }],
      };
      window.DraftStorage.loadDraft.mockReturnValue(draftPayload);

      TaskRenderer.renderTask({
        task_type: "sequence_assembly",
        task_id: "task-seq-1",
        task_ref: "m1/t1/task-seq-1",
        module_id: "m1",
        topic_id: "t1",
        iteration: 2,
        queue: { index: 4, total: 8 },
        task_data: {
          content: {
            prompt: "Расположите элементы",
            elements: [{ id: "wolf_a", text: "Волк" }],
            levels: [{ level_id: "level_1", label: "Уровень", blocks: ["slot_1"] }],
          },
        },
      });

      expect(window.DraftStorage.loadDraft).toHaveBeenCalledWith(
        "sess-1",
        "m1/t1/task-seq-1@4#iter2"
      );
    } finally {
      delete window.SequenceUI;
    }
  });

  it("normalizes stale contradictory sequence counters when level order is confirmed", () => {
    const TaskRenderer = initTaskRenderer();
    window.SessionState.currentTask = {
      task_type: "sequence_assembly",
      difficulty: 1,
      task_id: "seq_1",
      task_data: {},
    };

    TaskRenderer.showEvaluationResult({
      success: false,
      message:
        "✅ Последовательность уровней правильная, но проверьте блоки (1/5 уровней правильно, 6/10 блоков правильно)",
      details: {
        levels_order_correct: true,
        total_levels: 5,
        correct_levels_data: [
          { level_id: "level_1" },
          { level_id: "level_2" },
          { level_id: "level_3" },
          { level_id: "level_4" },
          { level_id: "level_5" },
        ],
      },
    });

    expect(document.getElementById("result-message").textContent).toBe(
      "✅ Последовательность уровней правильная, но проверьте блоки (5/5 уровней правильно, 6/10 блоков правильно)"
    );
  });

  it("normalizes raw click_fail_partial evaluation message to user-friendly Russian message", () => {
    const TaskRenderer = initTaskRenderer();
    window.SessionState.currentTask = {
      task_type: "click",
      difficulty: 1,
      task_id: "click_1",
      task_data: {},
    };

    TaskRenderer.showEvaluationResult({
      success: false,
      message: "click_fail_partial\nНайдено: Правый желудочек, Верхняя полая вена, Легочная артерия, Левый желудочек, Восходящая аорта",
      details: {
        found_count: 5,
        required_correct: 6,
        total_targets: 7,
      },
    });

    const msg = document.getElementById("result-message").textContent;
    expect(msg).not.toContain("click_fail_partial");
    expect(msg).toContain("❌ Вы нашли 5 из 6 требуемых аннотаций (всего 7). Попробуйте еще раз!");
    expect(msg).toContain("Найдено: Правый желудочек, Верхняя полая вена, Легочная артерия, Левый желудочек, Восходящая аорта");
  });

  it("renders unsupported task fallback without injecting task metadata", () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const TaskRenderer = initTaskRenderer();

    TaskRenderer.renderTask({
      task_type: '"><img src=x onerror=1>',
      task_id: 'task"><img src=x onerror=1>',
      module_id: "m1",
      topic_id: "t1",
      task_data: {},
    });

    const taskContent = document.getElementById("task-content");
    expect(taskContent.querySelector("img")).toBeNull();
    expect(taskContent.textContent).toContain('"><img src=x onerror=1>');
    expect(window.UIHelpers.showStatus).toHaveBeenCalled();

    warnSpy.mockRestore();
    errorSpy.mockRestore();
  });

  it("keeps the open-answer task name in the header and renders the prompt inside the task surface", () => {
    window.eval(loadScript("frontend/OpenAnswerUI/OpenAnswerUI.web.js"));
    const TaskRenderer = initTaskRenderer();

    TaskRenderer.renderTask({
      task_type: "open_answer",
      task_id: "task_oa_1",
      module_id: "m1",
      topic_id: "t1",
      iteration: 1,
      queue: { index: 0, total: 5 },
      task_data: {
        meta: { name: "Generic open answer title" },
        content: {
          question: "Who ruled after Robert Baratheon?",
          image_path: "/uploads/chart.png",
        },
      },
    });

    const promptEl = document.querySelector('[data-openanswerui="task-prompt"]');

    expect(document.getElementById("task-title").textContent).toBe(
      "Generic open answer title"
    );
    expect(document.getElementById("current-task-title").textContent).toBe(
      "Generic open answer title"
    );
    expect(document.getElementById("current-task-title").getAttribute("title")).toBe(
      "Generic open answer title"
    );
    expect(document.getElementById("current-task-type").textContent).toBe(
      "Открытый ответ"
    );
    expect(document.getElementById("task-progress-meta").classList.contains("hidden")).toBe(true);
    expect(document.getElementById("task-meta").textContent).toBe(
      "Generic open answer title"
    );
    expect(document.getElementById("task-description").textContent).toBe("");
    expect(promptEl?.textContent || "").toContain(
      "Who ruled after Robert Baratheon?"
    );
    expect(promptEl?.tagName).toBe("H3");
    expect(promptEl?.textContent || "").not.toContain("Текст задания");
    expect(promptEl?.nextElementSibling?.querySelector("img")).toBeTruthy();
  });

  it("renders hosted open-answer media through the canonical asset content URL", () => {
    window.eval(loadScript("frontend/OpenAnswerUI/OpenAnswerUI.web.js"));
    const TaskRenderer = initTaskRenderer();

    TaskRenderer.renderTask({
      task_type: "open_answer",
      task_id: "task_oa_asset",
      module_id: "m1",
      topic_id: "t1",
      task_data: {
        meta: { name: "Asset-backed open answer" },
        content: {
          question: "Inspect hosted image",
          image_asset_id: "asset_open_answer_1",
        },
      },
    });

    const image = document.querySelector("#task-content .group.relative img");
    expect(image).toBeTruthy();
    expect(image.getAttribute("src")).toBe("/api/assets/asset_open_answer_1/content");
  });

  it("prefers canonical asset refs over legacy image_path in hosted open-answer render flow", () => {
    window.eval(loadScript("frontend/OpenAnswerUI/OpenAnswerUI.web.js"));
    const TaskRenderer = initTaskRenderer();

    TaskRenderer.renderTask({
      task_type: "open_answer",
      task_id: "task_oa_asset_path",
      module_id: "m1",
      topic_id: "t1",
      task_data: {
        meta: { name: "Asset-path mixed open answer" },
        content: {
          question: "Inspect hosted image",
          image_asset_id: "asset_open_answer_2",
          image_path: "legacy/open-answer.png",
        },
      },
    });

    const image = document.querySelector("#task-content .group.relative img");
    expect(image).toBeTruthy();
    expect(image.getAttribute("src")).toBe("/api/assets/asset_open_answer_2/content");
  });

  it("renders task name and task type into the S1 header for click tasks", () => {
    const TaskRenderer = initTaskRenderer();

    TaskRenderer.renderTask({
      task_type: "click",
      task_id: "task_click_1",
      module_id: "m1",
      topic_id: "t1",
      iteration: 2,
      queue: { index: 1, total: 4 },
      difficulty: 3,
      task_data: {
        meta: { name: "Найди области на схеме" },
        content: {
          prompt: "Найди две области на изображении",
        },
      },
    });

    expect(document.getElementById("current-task-title").textContent).toBe(
      "Найди области на схеме"
    );
    expect(document.getElementById("current-task-type").textContent).toBe("Клик");
    expect(document.getElementById("task-progress-meta").classList.contains("hidden")).toBe(true);
    expect(document.getElementById("progress-label").textContent).toBe(
      "Задание 2/4 • Проход 2"
    );
    expect(document.getElementById("task-header-block").classList.contains("hidden")).toBe(true);
    expect(document.getElementById("task-header-label").textContent).toBe("Что нужно сделать");
    expect(document.getElementById("task-title").textContent).toBe(
      "Найди две области на изображении"
    );
    expect(document.getElementById("task-meta").textContent).toBe(
      "Найди области на схеме"
    );
  });

  it("keeps the sequence prompt inside the task surface and uses the task name in the header", () => {
    window.SequenceUI = {
      render: vi.fn(),
    };

    try {
      const TaskRenderer = initTaskRenderer();

      TaskRenderer.renderTask({
        task_type: "sequence_assembly",
        task_id: "task_73fd150b",
        task_name: "Тест Задание Последовательность",
        module_id: "m1",
        topic_id: "t1",
        iteration: 1,
        queue: { index: 0, total: 3 },
        task_data: {
          type: "sequence_assembly",
          prompt: "Опишите правильную последовательность наложения электродов при снятии ЭКГ",
          elements: [],
          levels: [],
          settings: {},
        },
      });

      expect(document.getElementById("current-task-title").textContent).toBe(
        "Тест Задание Последовательность"
      );
      expect(document.getElementById("current-task-title").getAttribute("title")).toBe(
        "Тест Задание Последовательность"
      );
    } finally {
      delete window.SequenceUI;
    }
  });

  it("hides the duplicated instruction card for draw tasks routed through ClickUI", () => {
    window.TaskRendererSelector = {
      pickTaskType: (rawType) => (rawType === "draw" ? "click" : rawType),
    };

    try {
      const TaskRenderer = initTaskRenderer();
      TaskRenderer.renderTask({
        task_type: "draw",
        task_id: "task_draw_via_click",
        module_id: "m1",
        topic_id: "t1",
        iteration: 1,
        queue: { index: 0, total: 2 },
        task_data: {
          meta: { name: "Тест Задание Рисование" },
          content: {
            prompt: "Обведи центральную область мишени",
          },
        },
      });

      expect(document.getElementById("current-task-title").textContent).toBe(
        "Тест Задание Рисование"
      );
      expect(document.getElementById("current-task-type").textContent).toBe("Рисование");
      expect(document.getElementById("task-header-block").classList.contains("hidden")).toBe(true);
    } finally {
      delete window.TaskRendererSelector;
    }
  });

  it("delegates draw draft restoration to DrawUI when draw tasks are rendered directly", () => {
    window.DrawUI = {
      restoreInput: vi.fn(),
    };

    try {
      const TaskRenderer = initTaskRenderer();
      const draft = {
        polygons: [{ points: [[10, 10], [20, 10], [10, 20]] }],
      };

      TaskRenderer.restoreDraftToUI("draw", draft);

      expect(window.DrawUI.restoreInput).toHaveBeenCalledWith(draft);
    } finally {
      delete window.DrawUI;
    }
  });

  it("delegates sequence view-state restoration to SequenceUI", () => {
    window.SequenceUI = {
      restoreViewState: vi.fn(),
    };

    try {
      const TaskRenderer = initTaskRenderer();
      const viewState = {
        selected_available_id: "elem_2",
        scroll_positions: {
          availableTop: 10,
          levelsTop: 20,
        },
      };

      TaskRenderer.restoreViewStateToUI("sequence_assembly", viewState);

      expect(window.SequenceUI.restoreViewState).toHaveBeenCalledWith(viewState);
    } finally {
      delete window.SequenceUI;
    }
  });

  it("keeps the header title toggle hidden when the title fits without clamping", () => {
    const titleEl = document.getElementById("current-task-title");
    const toggleEl = document.getElementById("current-task-title-toggle");

    Object.defineProperty(titleEl, "clientHeight", {
      configurable: true,
      get: () => 54,
    });
    Object.defineProperty(titleEl, "scrollHeight", {
      configurable: true,
      get: () => 54,
    });
    Object.defineProperty(titleEl, "clientWidth", {
      configurable: true,
      get: () => 320,
    });
    Object.defineProperty(titleEl, "scrollWidth", {
      configurable: true,
      get: () => 320,
    });

    const TaskRenderer = initTaskRenderer();
    TaskRenderer.renderTask({
      task_type: "click",
      task_id: "task_click_short",
      module_id: "m1",
      topic_id: "t1",
      iteration: 1,
      queue: { index: 0, total: 3 },
      task_data: {
        meta: { name: "Short title" },
        content: { prompt: "Prompt" },
      },
    });

    expect(toggleEl.classList.contains("hidden")).toBe(true);
    expect(toggleEl.getAttribute("aria-expanded")).toBe("false");
    expect(toggleEl.textContent).toBe("");
  });

  it("keeps the toggle hidden for long titles and relies on the native tooltip", () => {
    const titleEl = document.getElementById("current-task-title");
    const toggleEl = document.getElementById("current-task-title-toggle");
    const longTitle =
      "Very long task title that must stay truncated in the S1 header while the full text remains available in the tooltip";

    const TaskRenderer = initTaskRenderer();
    TaskRenderer.renderTask({
      task_type: "draw",
      task_id: "task_draw_long",
      module_id: "m1",
      topic_id: "t1",
      iteration: 1,
      queue: { index: 0, total: 3 },
      task_data: {
        meta: {
          name: longTitle,
        },
        content: {},
      },
    });

    expect(toggleEl.classList.contains("hidden")).toBe(true);
    expect(toggleEl.textContent).toBe("");
    expect(toggleEl.getAttribute("aria-expanded")).toBe("false");
    expect(toggleEl.getAttribute("aria-hidden")).toBe("true");
    expect(titleEl.classList.contains("is-expanded")).toBe(false);
    expect(titleEl.getAttribute("title")).toBe(longTitle);
  });

  it("prioritizes full_name and expands legacy truncated ellipsis in the header tooltip without marquee track", () => {
    const titleEl = document.getElementById("current-task-title");
    const TaskRenderer = initTaskRenderer();

    // 1. Prioritizes explicit full_name
    TaskRenderer.renderTask({
      task_type: "click",
      task_id: "task_full_name_test",
      task_name: "Клиника - Укажите...",
      full_name: "Клиника - Укажите локализацию перелома ключицы со смещением отломков",
      module_id: "m1",
      topic_id: "t1",
      iteration: 1,
      queue: { index: 0, total: 1 },
      task_data: {},
    });

    expect(titleEl.textContent).toBe("Клиника - Укажите...");
    expect(titleEl.getAttribute("title")).toBe(
      "Клиника - Укажите локализацию перелома ключицы со смещением отломков"
    );
    expect(titleEl.querySelector(".marquee-track")).toBeNull();

    // 2. Reconstructs legacy truncated ellipsis from prompt
    TaskRenderer.renderTask({
      task_type: "click",
      task_id: "task_legacy_ellipsis_test",
      task_name: "Тест - Определите...",
      module_id: "m1",
      topic_id: "t1",
      iteration: 1,
      queue: { index: 0, total: 1 },
      task_data: {
        meta: { name: "Тест - Определите..." },
        content: {
          prompt: "Определите признаки гидроторакса на представленной рентгенограмме",
        },
      },
    });

    expect(titleEl.getAttribute("title")).toBe(
      "Тест - Определите признаки гидроторакса на представленной рентгенограмме"
    );
  });

  it("keeps the result box above the task content and highlights keywords inside the reference answer", () => {
    const TaskRenderer = initTaskRenderer();
    window.SessionState.currentTask = {
      task_type: "open_answer",
      task_id: "t_open_2",
      task_data: {},
    };

    const resultBox = document.getElementById("result-box");
    const taskContent = document.getElementById("task-content");
    expect(
      resultBox.compareDocumentPosition(taskContent) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    TaskRenderer.showEvaluationResult({
      success: false,
      message: "Not all keywords found",
      details: {
        keywords: ["Joffrey", "Baratheon"],
        found_keywords: ["Joffrey"],
        missing_keywords: ["Baratheon"],
        user_answer: "Joffrey",
        reference_answer: "After Robert Baratheon, the king was Joffrey Baratheon.",
      },
    });

    expect(document.getElementById("result-keywords").classList.contains("hidden")).toBe(true);
    expect(document.getElementById("result-reference").classList.contains("hidden")).toBe(false);
    const referenceHtml = document.getElementById("result-reference-text").innerHTML;
    expect(referenceHtml).toContain("bg-success-light/35");
    expect(referenceHtml).toContain("bg-error-light/30");
    expect(referenceHtml).not.toContain("<mark");
    expect(referenceHtml.match(/bg-success-light\/35/g)?.length || 0).toBe(1);
    expect(referenceHtml.match(/bg-error-light\/30/g)?.length || 0).toBe(1);
    expect(referenceHtml).toContain("After Robert Baratheon, the king was <span");
    expect(referenceHtml).toContain("Joffrey");
    expect(referenceHtml).toContain("Baratheon");
  });

  it("marks restored checked tasks as locked and disables the check button", () => {
    const TaskRenderer = initTaskRenderer();
    const checkBtn = document.getElementById("check-answer-btn");

    TaskRenderer.restoreCheckedTaskState(
      {
        task_type: "click",
        task_id: "task_click_checked",
        module_id: "m1",
        topic_id: "t1",
        task_data: {},
      },
      {
        success: true,
        message: "Correct",
        details: {
          found_targets: [0],
        },
      }
    );

    expect(window.SessionState.currentTaskChecked).toBe(true);
    expect(checkBtn.disabled).toBe(true);
    expect(checkBtn.getAttribute("title")).toBe("Задание уже проверено");
  });
  it("renders draw manual judgement actions inside the S1 result card", () => {
    const TaskRenderer = initTaskRenderer();
    const judgementSpy = vi.fn();
    window.SessionControls = {
      handleDrawLabelJudgementChoice: judgementSpy,
    };
    window.SessionState.currentTask = {
      task_type: "draw",
      task_id: "draw-1",
      difficulty: 2,
      task_data: {
        task_type: "draw",
        _difficulty_level: 2,
        content: {},
      },
    };

    TaskRenderer.showEvaluationResult({
      success: false,
      message: "",
      details: {
        requires_user_judgement: true,
        manual_label_judgement: {
          message: "В одном или нескольких названиях пропущено 1–2 слова. Решите, считать ли ответ верным.",
          soft_mismatches: [
            {
              user_answer: "Передний отдел мозга",
              correct_answer: "Передний отдел головного мозга",
              omitted_phrase: "головного",
            },
          ],
        },
      },
    });

    expect(document.getElementById("result-title").textContent).toBe("Нужно ваше решение");
    expect(document.getElementById("result-message").textContent).toContain("пропущено 1–2 слова");
    expect(document.getElementById("result-decision-context").textContent).toContain("Ваш ответ: Передний отдел мозга");
    expect(document.getElementById("result-decision-context").textContent).toContain("Эталон: Передний отдел головного мозга");
    expect(document.getElementById("result-decision-actions").classList.contains("hidden")).toBe(false);

    document.getElementById("result-decision-accept").click();
    document.getElementById("result-decision-reject").click();

    expect(judgementSpy).toHaveBeenNthCalledWith(1, "accept");
    expect(judgementSpy).toHaveBeenNthCalledWith(2, "reject");
  });

  it("renders draw manual judgement actions even when draw is routed through ClickUI", () => {
    const TaskRenderer = initTaskRenderer();
    const judgementSpy = vi.fn();
    window.TaskRendererSelector = {
      pickTaskType: (rawType) => (rawType === "draw" ? "click" : rawType),
    };
    window.SessionControls = {
      handleDrawLabelJudgementChoice: judgementSpy,
    };
    window.SessionState.currentTask = {
      task_type: "draw",
      task_id: "draw-routed-1",
      difficulty: 2,
      task_data: {
        task_type: "draw",
        _difficulty_level: 2,
        content: {},
      },
    };

    TaskRenderer.showEvaluationResult({
      success: false,
      message: "",
      details: {
        requires_user_judgement: true,
        manual_label_judgement: {
          message: "В одном или нескольких названиях пропущено 1–2 слова. Решите, считать ли ответ верным.",
          soft_mismatches: [
            {
              user_answer: "Передний отдел мозга",
              correct_answer: "Передний отдел головного мозга",
              omitted_phrase: "головного",
            },
          ],
        },
      },
    });

    expect(document.getElementById("result-decision-context").textContent).toContain("Ваш ответ: Передний отдел мозга");
    expect(document.getElementById("result-decision-actions").classList.contains("hidden")).toBe(false);

    document.getElementById("result-decision-accept").click();
    expect(judgementSpy).toHaveBeenCalledWith("accept");

    delete window.TaskRendererSelector;
  });

  it("delegates canGoNext=true and hides check button when task evaluation is completed without pending judgement (DEF-01)", () => {
    const TaskRenderer = initTaskRenderer();
    window.SessionState.currentTask = {
      task_type: "click",
      task_id: "click-eval-1",
      task_data: {},
    };

    const checkBtn = document.getElementById("check-answer-btn");

    TaskRenderer.showEvaluationResult({
      success: true,
      message: "Верно",
      details: {},
    });

    expect(window.SessionState.currentTaskChecked).toBe(true);
    expect(window.UIHelpers.setCanGoNext).toHaveBeenCalledWith(true);
    expect(checkBtn.classList.contains("hidden")).toBe(true);
  });

  it("delegates canGoNext=false when manual judgement is pending (DEF-01)", () => {
    const TaskRenderer = initTaskRenderer();
    window.SessionState.currentTask = {
      task_type: "click",
      task_id: "click-pending-1",
      task_data: {},
    };

    TaskRenderer.showEvaluationResult({
      success: false,
      message: "Требуется оценка",
      details: {
        requires_user_judgement: true,
      },
    });

    expect(window.SessionState.currentTaskChecked).toBe(false);
    expect(window.UIHelpers.setCanGoNext).toHaveBeenCalledWith(false);
  });

  it("hides 1/1 progress label and track on single-task sessions while syncing toolbar/stage widths and #s1-action-bar", () => {
    document.body.innerHTML = `
      <header class="s1-toolbar max-w-6xl mx-auto">
        <div class="s1-progress-cluster">
          <div id="progress-label"></div>
          <div id="difficulty-label"></div>
          <div id="progress-track"><div id="progress-bar"></div></div>
        </div>
      </header>
      <div id="status-banner"></div>
      <div id="current-task-title"></div>
      <div id="current-task-type"></div>
      <div id="task-progress-meta"></div>
      <button id="current-task-title-toggle" class="hidden" type="button"></button>
      <div id="s1-task-stage">
        <div id="task-header-block"><div id="task-header-label"></div><div id="task-title"></div><div id="task-meta"></div><div id="task-ref-label"></div><div id="task-description"></div></div>
        <div id="task-image"></div>
        <div id="task-header-meta"></div>
        <div id="result-box"><div id="result-inner"><div id="result-header"><div id="result-icon-wrap"><span id="result-icon"></span></div><div id="result-title"></div></div><div id="result-body"><div id="result-message"></div><div id="result-details"></div><div id="result-keywords"></div><div id="result-user-answer"></div><div id="result-decision-context"></div><div id="result-reference"><div id="result-reference-card"><div id="result-reference-title"></div><div id="result-reference-text"></div></div></div><div id="result-decision-actions"><button id="result-decision-accept" type="button"></button><button id="result-decision-reject" type="button"></button></div></div></div></div>
        <div id="task-content"></div>
        <div id="s1-action-bar" class="hidden">
          <div id="toolbar-verdict-pill" class="hidden"><span class="verdict-icon"></span><span class="verdict-text"></span></div>
          <button id="check-answer-btn" type="button"></button>
          <button id="next-task-btn" type="button" class="hidden"></button>
        </div>
      </div>
    `;
    window.MistakesUI = { render: vi.fn(), cleanup: vi.fn() };
    window.SequenceUI = { render: vi.fn(), hasUserAnswer: () => false };

    try {
      const TaskRenderer = initTaskRenderer();
      const stage = document.getElementById("s1-task-stage");
      const toolbar = document.querySelector(".s1-toolbar");
      const cluster = document.querySelector(".s1-progress-cluster");
      const progressLabel = document.getElementById("progress-label");
      const difficultyLabel = document.getElementById("difficulty-label");
      const progressTrack = document.getElementById("progress-track");
      const actionBar = document.getElementById("s1-action-bar");

      TaskRenderer.renderTask({
        task_type: "click",
        task_id: "err-single-1",
        difficulty: 1,
        adaptive_difficulty: false,
        available_levels: [1, 2],
        queue: { index: 0, total: 1 },
        task_data: { subtype: "error_detection", text: "Текст" },
      });

      expect(progressLabel.classList.contains("hidden")).toBe(true);
      expect(progressTrack.classList.contains("hidden")).toBe(true);
      expect(cluster.getAttribute("data-single-task")).toBe("true");
      expect(difficultyLabel.classList.contains("hidden")).toBe(true);
      expect(difficultyLabel.textContent).toBe("Уровень 1/2");
      expect(stage.classList.contains("max-w-4xl")).toBe(true);
      expect(toolbar.classList.contains("max-w-4xl")).toBe(true);
      expect(actionBar.classList.contains("hidden")).toBe(true);

      TaskRenderer.showEvaluationResult({ success: false, message: "Есть ошибка", details: {} });
      expect(actionBar.classList.contains("hidden")).toBe(false);

      TaskRenderer.renderTask({
        task_type: "open_answer",
        task_id: "open-adapt-1",
        difficulty: 2,
        adaptive_difficulty: true,
        available_levels: [1, 2, 3],
        queue: { index: 0, total: 1 },
        task_data: { content: { question: "Опишите механизм" } },
      });

      expect(difficultyLabel.classList.contains("hidden")).toBe(false);
      expect(difficultyLabel.textContent).toBe("Уровень 2/3");
      expect(stage.classList.contains("max-w-4xl")).toBe(true);
      expect(toolbar.classList.contains("max-w-4xl")).toBe(true);

      TaskRenderer.renderTask({
        task_type: "sequence_assembly",
        task_id: "seq-multi-1",
        difficulty: 1,
        adaptive_difficulty: false,
        queue: { index: 0, total: 3 },
        task_data: { items: ["A", "B"] },
      });

      expect(progressLabel.classList.contains("hidden")).toBe(false);
      expect(progressLabel.textContent).toBe("Задание 1/3");
      expect(progressTrack.classList.contains("hidden")).toBe(false);
      expect(cluster.hasAttribute("data-single-task")).toBe(false);
      expect(difficultyLabel.classList.contains("hidden")).toBe(true);
      expect(stage.classList.contains("max-w-5xl")).toBe(true);
      expect(toolbar.classList.contains("max-w-5xl")).toBe(true);
      expect(actionBar.classList.contains("hidden")).toBe(false);
    } finally {
      delete window.MistakesUI;
      delete window.SequenceUI;
    }
  });

  it("docks #s1-action-bar into [data-s1-action-slot] and reclaims it before clearing task content", () => {
    document.body.innerHTML = `
      <div class="s1-toolbar max-w-6xl mx-auto">
        <div class="s1-progress-cluster">
          <span id="progress-label"></span>
          <div id="progress-track"><div id="progress-fill"></div></div>
        </div>
        <span id="difficulty-label"></span>
        <span id="current-task-title"></span>
        <button id="finish-complex-btn" type="button"></button>
      </div>
      <div id="s1-task-stage" class="max-w-6xl mx-auto">
        <div id="task-content"></div>
        <div id="s1-action-bar" class="hidden" aria-hidden="true">
          <div id="toolbar-verdict-pill" class="hidden"></div>
          <button id="check-answer-btn" type="button"></button>
          <button id="next-task-btn" type="button" class="hidden"></button>
        </div>
      </div>
    `;

    window.OpenAnswerUI = {
      render: vi.fn((container) => {
        const card = document.createElement("div");
        const slot = document.createElement("div");
        slot.id = "oa-slot";
        slot.className = "s1-action-slot";
        slot.setAttribute("data-s1-action-slot", "inline");
        card.appendChild(slot);
        container.appendChild(card);
      }),
      hasUserAnswer: () => false,
    };
    window.SequenceUI = {
      render: vi.fn((container) => {
        const plain = document.createElement("div");
        plain.id = "seq-no-slot";
        container.appendChild(plain);
      }),
      hasUserAnswer: () => false,
    };

    try {
      const TaskRenderer = initTaskRenderer();
      const stage = document.getElementById("s1-task-stage");
      const actionBar = document.getElementById("s1-action-bar");

      TaskRenderer.renderTask({
        task_type: "open_answer",
        task_id: "oa-dock-1",
        queue: { index: 0, total: 2 },
        task_data: { content: { question: "Вопрос" } },
      });

      const oaSlot = document.getElementById("oa-slot");
      expect(actionBar.parentElement).toBe(oaSlot);
      expect(actionBar.getAttribute("data-docked")).toBe("inline");
      expect(oaSlot.classList.contains("hidden")).toBe(false);

      // Simulate internal TestUI/OpenAnswerUI step transition reclaiming before wipe
      TaskRenderer.reclaimActionBar();
      expect(actionBar.parentElement).toBe(stage);
      expect(actionBar.hasAttribute("data-docked")).toBe(false);

      // Re-dock then switch to a mode without a slot: bar must survive wipe intact
      TaskRenderer.syncActionBarHost();
      expect(actionBar.parentElement).toBe(oaSlot);

      TaskRenderer.renderTask({
        task_type: "sequence_assembly",
        task_id: "seq-fallback-1",
        queue: { index: 1, total: 2 },
        task_data: { items: ["A", "B"] },
      });

      expect(document.getElementById("s1-action-bar")).toBe(actionBar);
      expect(actionBar.parentElement).toBe(stage);
      expect(actionBar.hasAttribute("data-docked")).toBe(false);
    } finally {
      delete window.OpenAnswerUI;
      delete window.SequenceUI;
    }
  });

  it("shows aggregate test score on #toolbar-verdict-pill for multi-question test and resets header progress before next task calculation", () => {
    document.body.innerHTML = `
      <div class="s1-toolbar max-w-6xl mx-auto">
        <div class="s1-progress-cluster">
          <span id="progress-label"></span>
          <div id="progress-track"><div id="progress-bar" style="width: 0%"></div></div>
        </div>
        <span id="difficulty-label"></span>
        <span id="current-task-title"></span>
        <button id="finish-complex-btn" type="button"></button>
      </div>
      <div id="s1-task-stage" class="max-w-6xl mx-auto">
        <div id="task-header-block"><div id="task-header-label"></div><div id="task-title"></div><div id="task-meta"></div><div id="task-ref-label"></div><div id="task-description"></div></div>
        <div id="task-image"></div>
        <div id="task-header-meta"></div>
        <div id="result-box"><div id="result-inner"><div id="result-header"><div id="result-icon-wrap"><span id="result-icon"></span></div><div id="result-title"></div></div><div id="result-body"><div id="result-message"></div><div id="result-details"></div><div id="result-keywords"></div><div id="result-user-answer"></div><div id="result-decision-context"></div><div id="result-reference"><div id="result-reference-card"><div id="result-reference-title"></div><div id="result-reference-text"></div></div></div><div id="result-decision-actions"><button id="result-decision-accept" type="button"></button><button id="result-decision-reject" type="button"></button></div></div></div></div>
        <div id="task-content"></div>
        <div id="s1-action-bar" class="hidden">
          <div id="toolbar-verdict-pill" class="hidden"><span class="verdict-icon"></span><span class="verdict-text"></span></div>
          <button id="check-answer-btn" type="button"></button>
          <button id="next-task-btn" type="button" class="hidden"></button>
        </div>
      </div>
    `;

    window.TestUI = { render: vi.fn(), getUserAnswerPayload: () => ({}), cleanup: vi.fn() };
    window.OpenAnswerUI = { render: vi.fn(), hasUserAnswer: () => false, cleanup: vi.fn() };
    try {
      const TaskRenderer = initTaskRenderer();
      const progressBar = document.getElementById("progress-bar");
      const verdictPill = document.getElementById("toolbar-verdict-pill");

      TaskRenderer.renderTask({
        task_type: "test",
        task_id: "test-l2-multi",
        queue: { index: 0, total: 2 },
        task_data: {
          type: "test",
          content: {
            questions: [
              { id: "q1", text: "Вопрос 1" },
              { id: "q2", text: "Вопрос 2" },
            ],
          },
        },
      });
      expect(progressBar.style.width).toBe("0%");

      TaskRenderer.showEvaluationResult({
        success: false,
        message: "Некоторые ответы неверны",
        details: {
          question_results: [
            { question_id: "q1", is_correct: true },
            { question_id: "q2", is_correct: false },
          ],
        },
      });
      expect(progressBar.style.width).toBe("50%");
      expect(verdictPill.querySelector(".verdict-text").textContent).toBe("Тест: 1 из 2 верно");
      expect(verdictPill.querySelector(".verdict-icon").textContent).toBe("info");

      // Advancing to task 2/2 right after checking task 1/2 must NOT show 100% on header bar
      TaskRenderer.renderTask({
        task_type: "open_answer",
        task_id: "oa-step-2",
        queue: { index: 1, total: 2 },
        task_data: { content: { question: "Второй шаг" } },
      });
      expect(progressBar.style.width).toBe("50%");

      // Segmented progress track renders 2 read-only segments and preserves task 1 verdict ("fail")
      const progressTrack = document.getElementById("progress-track");
      expect(progressTrack.classList.contains("has-segments")).toBe(true);
      const segs = Array.from(progressTrack.querySelectorAll(".s1-progress-seg"));
      expect(segs.length).toBe(2);
      expect(segs[0].getAttribute("data-seg-state")).toBe("fail");
      expect(segs[1].getAttribute("data-seg-state")).toBe("current");
      expect(segs[0].tagName).toBe("SPAN");
    } finally {
      delete window.TestUI;
      delete window.OpenAnswerUI;
    }
  });
});
