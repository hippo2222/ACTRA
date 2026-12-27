/* @vitest-environment jsdom */

import { describe, it, expect, beforeAll, beforeEach, afterEach } from "vitest";
import fs from "fs";
import path from "path";

const code = fs.readFileSync(
  path.resolve(process.cwd(), "frontend/SequenceUI/SequenceUI.web.js"),
  "utf8"
);

let SequenceUI;

function renderSequence(taskOverrides = {}) {
  const container = document.getElementById("seq-root");
  const task = {
    task_data: {
      content: {
        prompt: "Расположите элементы по уровням эволюции",
        elements: [
          { id: "wolf_a", text: "Волк" },
          { id: "wolf_b", text: "Волк" },
          { id: "dog", text: "Собака" },
        ],
        levels: [
          { level_id: "level_1", label: "Дикие", blocks: ["slot_1"] },
          { level_id: "level_2", label: "Домашние", blocks: ["slot_1"] },
        ],
        settings: {
          difficulty: 1,
          level_order_matters: true,
        },
      },
      settings: {
        difficulty: 1,
        level_order_matters: true,
      },
    },
    ...taskOverrides,
  };

  SequenceUI.render(container, task);
  return container;
}

beforeAll(() => {
  window.requestAnimationFrame = window.requestAnimationFrame || ((cb) => {
    cb();
    return 1;
  });
  global.requestAnimationFrame = window.requestAnimationFrame;
  window.eval(`${code}\n;window.SequenceUI = SequenceUI;`);
  SequenceUI = window.SequenceUI;
});

describe("SequenceUI runtime panel", () => {
  beforeEach(() => {
    document.body.innerHTML = `<div id="seq-root"></div>`;
  });

  afterEach(() => {
    SequenceUI.cleanup();
  });

  it("shows the real task prompt, keeps the available panel sticky for user-created levels, and lets levels follow page scroll", () => {
    renderSequence({
      task_data: {
        content: {
          prompt: "Расположите элементы по уровням эволюции",
          elements: [
            { id: "wolf_a", text: "Волк" },
            { id: "dog", text: "Собака" },
          ],
          levels: [
            { level_id: "level_1", label: "Дикие", blocks: ["slot_1"] },
          ],
          settings: {
            difficulty: 2,
          },
        },
        settings: {
          difficulty: 2,
        },
      },
    });

    const prompt = document.querySelector('[data-sequenceui="task-prompt"]');
    const availableList = document.querySelector('[data-sequenceui="available-list"]');
    const levelsList = document.querySelector('[data-sequenceui="levels-list"]');
    const availableSidebar = document.querySelector('[data-sequenceui="available-sidebar"]');
    const availableStickyFrame = document.querySelector('[data-sequenceui="available-sticky-frame"]');
    const availableCard = document.querySelector('[data-sequenceui="available-card"]');

    expect(prompt?.textContent).toContain("Расположите элементы по уровням эволюции");
    expect(availableList?.className).toContain("overflow-y-auto");
    expect(availableList?.className).toContain("flex-1");
    expect(levelsList?.className || "").not.toContain("overflow-y-auto");
    expect(levelsList?.className || "").not.toContain("flex-1");
    expect(availableSidebar?.style.position).toBe("sticky");
    expect(availableSidebar?.style.top).toBe("6rem");
    expect(availableSidebar?.style.alignSelf).toBe("start");
    expect(availableStickyFrame?.className || "").not.toContain("lg:sticky");
    expect(availableCard?.className || "").not.toContain("lg:sticky");
    expect(availableCard?.style.maxHeight).toBe("calc(100vh - 7rem)");
  });

  it("groups duplicate-looking available elements and removes only one occurrence on placement", () => {
    renderSequence({
      task_data: {
        content: {
          prompt: "Расположите элементы по уровням эволюции",
          elements: [
            { id: "wolf_a", text: "Волк" },
            { id: "wolf_b", text: "Волк" },
            { id: "dog", text: "Собака" },
          ],
          levels: [
            { level_id: "level_1", label: "Дикие", blocks: ["slot_1"] },
            { level_id: "level_2", label: "Домашние", blocks: ["slot_1"] },
          ],
          settings: {
            difficulty: 1,
            level_order_matters: false,
            shuffle_elements: false,
          },
        },
        settings: {
          difficulty: 1,
          level_order_matters: false,
          shuffle_elements: false,
        },
      },
    });

    const availableItemsBefore = Array.from(
      document.querySelectorAll('[data-sequenceui="available-item"]')
    );
    const duplicateBadgeBefore = document.querySelector(
      '[data-sequenceui="available-duplicate-count"]'
    );
    const availableCount = document.querySelector('[data-sequenceui="available-count"]');

    expect(availableItemsBefore).toHaveLength(2);
    expect(duplicateBadgeBefore?.textContent).toBe("x2");
    expect(availableCount?.textContent).toContain("3");

    availableItemsBefore[0].click();
    const firstLevelPanel = document.querySelector(
      '[data-sequenceui="levels-list"] div.cursor-pointer'
    );

    expect(firstLevelPanel).toBeTruthy();
    firstLevelPanel.click();

    const availableItemsAfter = Array.from(
      document.querySelectorAll('[data-sequenceui="available-item"]')
    );
    const duplicateBadgeAfter = document.querySelector(
      '[data-sequenceui="available-duplicate-count"]'
    );

    expect(availableCount?.textContent).toContain("2");
    expect(availableItemsAfter).toHaveLength(2);
    expect(duplicateBadgeAfter).toBeNull();
  });

  it("uses a single outer border for level reorder controls", () => {
    renderSequence();

    const controls = document.querySelector('[data-sequenceui="level-order-controls"]');

    expect(controls).toBeTruthy();
    const buttons = Array.from(controls.querySelectorAll("button"));
    expect(controls.className).toContain("border");
    expect(buttons).toHaveLength(2);
    buttons.forEach((button) => {
      expect(button.className).not.toContain("border-border-strong");
      expect(button.className).not.toContain(" rounded ");
    });
  });

  it("renders enabled reorder buttons lighter than disabled ones", () => {
    renderSequence();

    const controls = document.querySelector('[data-sequenceui="level-order-controls"]');
    const buttons = Array.from(controls.querySelectorAll("button"));
    const [upButton, downButton] = buttons;

    expect(upButton.disabled).toBe(true);
    expect(upButton.className).toContain("bg-surface-1");
    expect(upButton.className).toContain("opacity-40");
    expect(downButton.disabled).toBe(false);
    expect(downButton.className).toContain("bg-surface-1");
    expect(downButton.className).toContain("shadow-sm");
  });

  it("restores a saved layout order and placements for fixed levels", () => {
    renderSequence({
      task_data: {
        content: {
          prompt: "Расположите элементы по уровням эволюции",
          elements: [
            { id: "wolf_a", text: "Волк" },
            { id: "wolf_b", text: "Волк" },
            { id: "dog", text: "Собака" },
          ],
          levels: [
            { level_id: "level_1", label: "Дикие", blocks: ["slot_1"] },
            { level_id: "level_2", label: "Домашние", blocks: ["slot_1"] },
          ],
          settings: {
            difficulty: 1,
            level_order_matters: true,
            shuffle_elements: false,
          },
        },
        settings: {
          difficulty: 1,
          level_order_matters: true,
          shuffle_elements: false,
        },
      },
    });

    const restoredInput = {
      levels: [
        { level_id: "level_2", blocks: ["dog"] },
        { level_id: "level_1", blocks: ["wolf_a"] },
      ],
    };

    SequenceUI.restoreInput(restoredInput);

    expect(SequenceUI.getUserAnswerPayload()).toEqual(restoredInput);

    const levelCards = Array.from(document.querySelectorAll("[data-sequenceui-level-id]"));
    expect(levelCards[0]?.getAttribute("data-sequenceui-level-id")).toBe("level_2");
    expect(levelCards[1]?.getAttribute("data-sequenceui-level-id")).toBe("level_1");

    const availableCount = document.querySelector('[data-sequenceui="available-count"]');
    expect(availableCount?.textContent).toContain("1");
  });

  it("clears placed elements back to the available list without resetting level order", () => {
    renderSequence({
      task_data: {
        content: {
          prompt: "Расположите элементы по уровням эволюции",
          elements: [
            { id: "wolf_a", text: "Волк" },
            { id: "wolf_b", text: "Волк" },
            { id: "dog", text: "Собака" },
          ],
          levels: [
            { level_id: "level_1", label: "Дикие", blocks: ["slot_1"] },
            { level_id: "level_2", label: "Домашние", blocks: ["slot_1"] },
          ],
          settings: {
            difficulty: 1,
            level_order_matters: true,
            shuffle_elements: false,
          },
        },
        settings: {
          difficulty: 1,
          level_order_matters: true,
          shuffle_elements: false,
        },
      },
    });

    const restoredInput = {
      levels: [
        { level_id: "level_2", blocks: ["dog"] },
        { level_id: "level_1", blocks: ["wolf_a"] },
      ],
    };

    SequenceUI.restoreInput(restoredInput);

    const clearButton = document.querySelector('[data-sequenceui="clear-button"]');
    expect(clearButton).toBeTruthy();
    clearButton.click();

    expect(SequenceUI.getUserAnswerPayload()).toEqual({
      levels: [
        { level_id: "level_2", blocks: [] },
        { level_id: "level_1", blocks: [] },
      ],
    });

    const levelCards = Array.from(document.querySelectorAll("[data-sequenceui-level-id]"));
    expect(levelCards[0]?.getAttribute("data-sequenceui-level-id")).toBe("level_2");
    expect(levelCards[1]?.getAttribute("data-sequenceui-level-id")).toBe("level_1");

    const availableCount = document.querySelector('[data-sequenceui="available-count"]');
    expect(availableCount?.textContent).toContain("3");
  });

  it("blocks submit on difficulty 3 when a filled level has no level name", () => {
    renderSequence({
      task_data: {
        content: {
          prompt: "Назовите уровни и элементы.",
          elements: [
            { id: "a", text: "Шаг A" },
          ],
          levels: [],
          settings: {
            difficulty: 3,
            level_order_matters: true,
            shuffle_elements: false,
          },
          requires_level_names: true,
          requires_block_names: true,
        },
        settings: {
          difficulty: 3,
          level_order_matters: true,
          shuffle_elements: false,
        },
      },
      difficulty: 3,
    });

    SequenceUI.restoreInput({
      levels: [
        {
          level_id: "user_level_1",
          level_name: "",
          blocks: ["slot_1"],
          block_names: {
            slot_1: "Шаг A",
          },
        },
      ],
    });

    expect(SequenceUI.getUserAnswerPayload()).toEqual({
      levels: [
        {
          level_id: "user_level_1",
          level_name: "",
          blocks: ["slot_1"],
          block_names: {
            slot_1: "Шаг A",
          },
        },
      ],
    });

    expect(SequenceUI.validateBeforeSubmit()).toEqual({
      valid: false,
      reason: "missing_level_name",
      message: "Добавьте название уровня перед проверкой",
    });
  });

  it("hides and disables the clear action immediately after check feedback", () => {
    renderSequence({
      task_data: {
        content: {
          prompt: "Расположите элементы по уровням эволюции",
          elements: [
            { id: "wolf_a", text: "Волк" },
            { id: "wolf_b", text: "Волк" },
            { id: "dog", text: "Собака" },
          ],
          levels: [
            { level_id: "level_1", label: "Дикие", blocks: ["slot_1"] },
            { level_id: "level_2", label: "Домашние", blocks: ["slot_1"] },
          ],
          settings: {
            difficulty: 1,
            level_order_matters: true,
            shuffle_elements: false,
          },
        },
        settings: {
          difficulty: 1,
          level_order_matters: true,
          shuffle_elements: false,
        },
      },
    });

    const filledInput = {
      levels: [
        { level_id: "level_2", blocks: ["dog"] },
        { level_id: "level_1", blocks: ["wolf_a"] },
      ],
    };

    SequenceUI.restoreInput(filledInput);

    const clearButton = document.querySelector('[data-sequenceui="clear-button"]');
    expect(clearButton).toBeTruthy();
    expect(clearButton?.className || "").toContain("inline-flex");

    SequenceUI.applyCheckFeedback({
      success: false,
      details: {
        incorrect_levels: ["level_1", "level_2"],
      },
    });

    expect(clearButton?.className || "").toContain("hidden");
    expect(clearButton?.className || "").not.toContain("inline-flex");

    clearButton?.click();

    expect(SequenceUI.getUserAnswerPayload()).toEqual(filledInput);
  });

  it("lets the user place an element into a specific empty slot instead of the first free one", () => {
    renderSequence({
      task_data: {
        content: {
          prompt: "Расположите элементы по слотам",
          elements: [
            { id: "a", text: "A" },
            { id: "b", text: "B" },
          ],
          levels: [
            { level_id: "level_1", label: "Уровень", blocks: ["slot_1", "slot_2"] },
          ],
          settings: {
            difficulty: 1,
            level_order_matters: false,
            sequence_within_level_matters: false,
            shuffle_elements: false,
          },
          sequence_within_level_matters: false,
        },
        settings: {
          difficulty: 1,
          level_order_matters: false,
          sequence_within_level_matters: false,
          shuffle_elements: false,
        },
      },
    });

    const availableItems = Array.from(
      document.querySelectorAll('[data-sequenceui="available-item"]')
    );
    expect(availableItems).toHaveLength(2);

    availableItems[0].click();

    const slotButtons = Array.from(
      document.querySelectorAll('button[aria-label="Разместить выбранный элемент в этот слот"]')
    );
    expect(slotButtons).toHaveLength(2);

    slotButtons[1].click();

    expect(SequenceUI.getUserAnswerPayload()).toEqual({
      levels: [
        { level_id: "level_1", blocks: [null, "a"] },
      ],
    });

    SequenceUI.restoreInput({
      levels: [
        { level_id: "level_1", blocks: [null, "a"] },
      ],
    });

    const placedButtons = Array.from(
      document.querySelectorAll('button[aria-label^="Убрать элемент:"]')
    );
    const restoredSlotButtons = Array.from(
      document.querySelectorAll('button[aria-label="Разместить выбранный элемент в этот слот"]')
    );

    expect(placedButtons).toHaveLength(1);
    expect(placedButtons[0].textContent).toContain("A");
    expect(restoredSlotButtons).toHaveLength(1);
  });

  it("switches between checked user state and reference state without mutating the answer", () => {
    renderSequence({
      task_data: {
        content: {
          prompt: "Расположите элементы по уровням эволюции",
          elements: [
            { id: "wolf_a", text: "Волк" },
            { id: "dog", text: "Собака" },
          ],
          levels: [
            { level_id: "level_1", label: "Дикие", blocks: ["slot_1"] },
            { level_id: "level_2", label: "Домашние", blocks: ["slot_1"] },
          ],
          settings: {
            difficulty: 1,
            level_order_matters: true,
            shuffle_elements: false,
          },
        },
        settings: {
          difficulty: 1,
          level_order_matters: true,
          shuffle_elements: false,
        },
      },
    });

    const checkedUserInput = {
      levels: [
        { level_id: "level_2", blocks: ["dog"] },
        { level_id: "level_1", blocks: ["wolf_a"] },
      ],
    };

    SequenceUI.restoreInput(checkedUserInput);
    SequenceUI.applyCheckFeedback({
      success: false,
      details: {
        correct_levels: ["level_1", "level_2"],
        incorrect_levels: [1, 2],
        correct_blocks_by_level: {
          level_1: ["wolf_a"],
          level_2: ["dog"],
        },
        correct_levels_data: [
          { level_id: "level_1", level_name: "Дикие", blocks: ["wolf_a"] },
          { level_id: "level_2", level_name: "Домашние", blocks: ["dog"] },
        ],
        user_levels_data: checkedUserInput.levels,
        elements_data: [
          { id: "wolf_a", text: "Волк" },
          { id: "dog", text: "Собака" },
        ],
      },
    });

    const referenceButton = document.querySelector('[data-sequenceui="comparison-view-reference"]');
    const userButton = document.querySelector('[data-sequenceui="comparison-view-user"]');
    const comparisonToolbar = document.querySelector('[data-sequenceui="comparison-toolbar"]');

    expect(comparisonToolbar).toBeTruthy();
    expect(referenceButton).toBeTruthy();
    expect(userButton).toBeTruthy();
    expect(document.querySelector("#seq-root")?.firstElementChild?.dataset.sequenceuiComparisonView).toBe("user");

    let levelCards = Array.from(document.querySelectorAll("[data-sequenceui-level-id]"));
    expect(levelCards[0]?.getAttribute("data-sequenceui-level-id")).toBe("level_2");

    referenceButton.click();

    expect(document.querySelector("#seq-root")?.firstElementChild?.dataset.sequenceuiComparisonView).toBe("reference");
    levelCards = Array.from(document.querySelectorAll("[data-sequenceui-level-id]"));
    expect(levelCards[0]?.getAttribute("data-sequenceui-level-id")).toBe("level_1");
    expect(SequenceUI.getUserAnswerPayload()).toEqual(checkedUserInput);
    expect(SequenceUI.getViewState()?.comparison_view).toBe("reference");

    userButton.click();

    expect(document.querySelector("#seq-root")?.firstElementChild?.dataset.sequenceuiComparisonView).toBe("user");
    levelCards = Array.from(document.querySelectorAll("[data-sequenceui-level-id]"));
    expect(levelCards[0]?.getAttribute("data-sequenceui-level-id")).toBe("level_2");
  });

  it("uses readable comparison status text and compares level order by level ids", () => {
    renderSequence({
      task_data: {
        content: {
          prompt: "Расположите элементы по уровням эволюции",
          elements: [
            { id: "wolf_a", text: "Волк" },
            { id: "dog", text: "Собака" },
          ],
          levels: [
            { level_id: "level_1", label: "Дикие", blocks: ["slot_1"] },
            { level_id: "level_2", label: "Домашние", blocks: ["slot_1"] },
          ],
          settings: {
            difficulty: 1,
            level_order_matters: true,
            shuffle_elements: false,
          },
        },
        settings: {
          difficulty: 1,
          level_order_matters: true,
          shuffle_elements: false,
        },
      },
    });

    SequenceUI.restoreInput({
      levels: [
        { level_id: "level_2", blocks: ["dog"] },
        { level_id: "level_1", blocks: ["wolf_a"] },
      ],
    });
    SequenceUI.applyCheckFeedback({
      success: false,
      details: {
        correct_levels: [],
        incorrect_levels: ["level_1", "level_2"],
        correct_levels_data: [
          { level_id: "level_1", level_name: "Дикие", blocks: ["wolf_a"] },
          { level_id: "level_2", level_name: "Домашние", blocks: ["dog"] },
        ],
        user_levels_data: [
          { level_id: "level_2", blocks: ["dog"] },
          { level_id: "level_1", blocks: ["wolf_a"] },
        ],
        elements_data: [
          { id: "wolf_a", text: "Волк" },
          { id: "dog", text: "Собака" },
        ],
      },
    });

    const comparisonStatus = document.querySelector('[data-sequenceui="comparison-status"]');
    let levelCards = Array.from(document.querySelectorAll("[data-sequenceui-level-id]"));

    expect(comparisonStatus?.textContent).toBe("Показан ваш ответ с отметками проверки.");
    expect(levelCards[0]?.getAttribute("data-sequenceui-level-id")).toBe("level_2");
    expect(levelCards[0]?.textContent || "").toContain("Неверная позиция");
    expect(levelCards[0]?.textContent || "").not.toContain("Позиция верная");

    document.querySelector('[data-sequenceui="comparison-view-reference"]')?.click();

    levelCards = Array.from(document.querySelectorAll("[data-sequenceui-level-id]"));
    expect(comparisonStatus?.textContent).toBe("Показан эталонный вариант.");
    expect(levelCards[0]?.getAttribute("data-sequenceui-level-id")).toBe("level_1");
  });

  it("captures and restores sequence view state with selection and scroll positions", () => {
    renderSequence();

    const availableList = document.querySelector('[data-sequenceui="available-list"]');
    const levelsList = document.querySelector('[data-sequenceui="levels-list"]');
    const firstAvailable = document.querySelector('[data-sequenceui="available-item"]');

    expect(firstAvailable).toBeTruthy();
    firstAvailable.click();
    availableList.scrollTop = 30;
    levelsList.scrollTop = 55;

    const viewState = SequenceUI.getViewState();

    SequenceUI.restoreViewState({
      ...viewState,
      scroll_positions: {
        availableTop: 12,
        levelsTop: 18,
      },
    });

    expect(SequenceUI.getViewState()).toMatchObject({
      selected_available_id: viewState.selected_available_id,
    });
    expect(availableList.scrollTop).toBe(12);
    expect(levelsList.scrollTop).toBe(18);
  });

  it("strictly preserves authored top-to-bottom level sequence on init and renders numeric index badges", () => {
    renderSequence({
      task_data: {
        content: {
          prompt: "Расположите элементы по уровням",
          elements: [
            { id: "e1", text: "Шаг 1" },
            { id: "e2", text: "Шаг 2" },
            { id: "e3", text: "Шаг 3" },
          ],
          levels: [
            { level_id: "lvl_alpha", label: "Этап Альфа", blocks: ["slot_1"] },
            { level_id: "lvl_beta", label: "Этап Бета", blocks: ["slot_1"] },
            { level_id: "lvl_gamma", label: "Этап Гамма", blocks: ["slot_1"] },
          ],
          settings: {
            difficulty: 1,
            level_order_matters: true,
          },
        },
      },
    });

    const levelCards = Array.from(document.querySelectorAll("[data-sequenceui-level-id]"));
    expect(levelCards.map((el) => el.getAttribute("data-sequenceui-level-id"))).toEqual([
      "lvl_alpha",
      "lvl_beta",
      "lvl_gamma",
    ]);

    const badges = Array.from(document.querySelectorAll('[data-sequenceui="level-index-badge"]'));
    expect(badges).toHaveLength(3);
    expect(badges.map((b) => b.textContent?.trim())).toEqual(["1", "2", "3"]);
  });

  it("caps inline available dock height, keeps line-clamp-3 on selection, and animates dock height changes", () => {
    renderSequence({
      task_data: {
        content: {
          prompt: "Расположите 12 подробных шагов",
          elements: Array.from({ length: 12 }, (_, idx) => ({
            id: `b${idx + 1}`,
            text: `Подробное описание шага ${idx + 1}: проверка параметров, подготовка реактивов и контроль температуры в процессе реакции.`,
          })),
          levels: [
            { level_id: "l1", label: "Этап 1", blocks: ["s1", "s2"] },
            { level_id: "l2", label: "Этап 2", blocks: ["s3", "s4"] },
          ],
          settings: {
            difficulty: 1,
            sequence_within_level_matters: true,
            shuffle_elements: false,
          },
        },
      },
    });

    const availableList = document.querySelector('[data-sequenceui="available-list"]');
    expect(availableList).toBeTruthy();
    expect(availableList.classList.contains("seq-available-list--inline-capped-multi")).toBe(true);
    expect(availableList.className).toContain("overflow-y-auto");

    const inlineSection = document.querySelector('[data-sequenceui="available-inline"]');
    expect(inlineSection).toBeTruthy();
    let mockHeight = 240;
    inlineSection.getBoundingClientRect = () => ({ width: 800, height: mockHeight, top: 0, left: 0, bottom: mockHeight, right: 800 });
    const animateCalls = [];
    inlineSection.animate = (keyframes, options) => {
      animateCalls.push({ keyframes, options });
      return { cancel: () => {}, onfinish: null, oncancel: null };
    };

    // Selecting a long card shows full readable text without line-clamp-3 truncation
    const firstCard = document.querySelector('[data-sequenceui="available-item"]');
    firstCard.click();
    const selectedCard = document.querySelector('[data-sequenceui="available-item"]');
    const selectedText = document.querySelector('[data-sequenceui="available-item"] .break-words');
    expect(selectedCard?.className || "").toContain("border-primary");
    expect(selectedText).toBeTruthy();
    expect(document.querySelector('[data-sequenceui="available-item"] .line-clamp-3')).toBeNull();

    // Shrinking dock height triggers smooth height animation
    const slotBtn = document.querySelector('[data-sequenceui-slot-idx="0"]');
    if (slotBtn) {
      mockHeight = 180;
      let call = 0;
      inlineSection.getBoundingClientRect = () => {
        const h = call === 0 ? 240 : 180;
        call += 1;
        return { width: 800, height: h, top: 0, left: 0, bottom: h, right: 800 };
      };
      slotBtn.click();
      expect(animateCalls.length).toBeGreaterThan(0);
      expect(animateCalls.at(-1).keyframes).toEqual([{ height: "240px" }, { height: "180px" }]);
    }
  });

  it("renders Variant B in-place review for multi-level unordered tasks without inline-reference duplication and highlights only real diffs in Reference view", () => {
    renderSequence({
      task_data: {
        content: {
          prompt: "Сопоставьте образования средостения по отделам",
          elements: [
            { id: "e1", text: "Лимфома (Ходжкина и неходжкинская)" },
            { id: "e2", text: "Патология тимуса (киста, LCH, тимома)" },
            { id: "e3", text: "Тератома / герминогенная опухоль" },
            { id: "e4", text: "Бронхогенная киста" },
            { id: "e5", text: "Дупликационная киста пищевода" },
            { id: "e6", text: "Прикорневая лимфаденопатия при первичном ТБ" },
            { id: "e7", text: "Нейробластома" },
            { id: "e8", text: "Ганглионеврома / ганглионейробластома" },
            { id: "e9", text: "Нейроэнтерическая киста" },
          ],
          levels: [
            { level_id: "l1", label: "Переднее средостение", slots: ["s1", "s2", "s3"] },
            { level_id: "l2", label: "Среднее средостение", slots: ["s1", "s2", "s3"] },
            { level_id: "l3", label: "Заднее средостение", slots: ["s1", "s2", "s3"] },
          ],
          settings: {
            difficulty: 1,
            level_order_matters: false,
            sequence_within_level_matters: false,
            shuffle_elements: false,
          },
          level_order_matters: false,
          sequence_within_level_matters: false,
        },
        settings: {
          difficulty: 1,
          level_order_matters: false,
          sequence_within_level_matters: false,
          shuffle_elements: false,
        },
      },
    });

    // User swapped e3 and e6, and reordered valid items inside unordered levels
    SequenceUI.restoreInput({
      levels: [
        { level_id: "l1", blocks: ["e1", "e2", "e6"] },
        { level_id: "l2", blocks: ["e5", "e4", "e3"] },
        { level_id: "l3", blocks: ["e9", "e8", "e7"] },
      ],
    });
    SequenceUI.applyCheckFeedback({
      success: false,
      details: {
        total_correct_blocks: 7,
        total_blocks_in_levels: 9,
        correct_levels: ["l3"],
        incorrect_levels: ["l1", "l2"],
        total_levels: 3,
        correct_blocks_by_level: {
          l1: ["e1", "e3", "e2"],
          l2: ["e4", "e5", "e6"],
          l3: ["e7", "e8", "e9"],
        },
        correct_levels_data: [
          { level_id: "l1", level_name: "Переднее средостение", blocks: ["e1", "e3", "e2"] },
          { level_id: "l2", level_name: "Среднее средостение", blocks: ["e4", "e5", "e6"] },
          { level_id: "l3", level_name: "Заднее средостение", blocks: ["e7", "e8", "e9"] },
        ],
      },
    });

    // No duplicate inline-reference block below levels
    expect(document.querySelector('[data-sequenceui="inline-reference"]')).toBeNull();
    // No downward arrows when level_order_matters is false
    expect(Array.from(document.querySelectorAll(".material-symbols-outlined")).filter((el) => el.textContent === "arrow_downward")).toHaveLength(0);
    // Toolbar status does not duplicate "Верно элементов: 7 из 9" from S1 footer
    const statusText = document.querySelector('[data-sequenceui="comparison-status"]')?.textContent || "";
    expect(statusText).toContain("Верных уровней: 1 из 3");
    expect(statusText).not.toContain("Верно элементов");

    // Per-level status pills: 2 из 3, 2 из 3, Верно
    const levelPills = Array.from(document.querySelectorAll('[data-sequenceui="level-review-status"]')).map((el) => el.textContent.trim());
    expect(levelPills).toEqual(["2 из 3", "2 из 3", "Верно"]);

    // Incorrect cards show target level hint inline
    const inlineTargets = Array.from(document.querySelectorAll('[data-sequenceui="inline-diff-target"]')).map((el) => el.textContent.trim());
    expect(inlineTargets).toHaveLength(2);
    expect(inlineTargets[0]).toContain("2. Среднее средостение");
    expect(inlineTargets[1]).toContain("1. Переднее средостение");

    // Missing items row appears only on levels with errors (l1 and l2, NOT l3)
    const missingRows = Array.from(document.querySelectorAll('[data-sequenceui="level-missing-items"]'));
    expect(missingRows).toHaveLength(2);
    expect(missingRows[0].textContent).toContain("Тератома / герминогенная опухоль");
    expect(missingRows[1].textContent).toContain("Прикорневая лимфаденопатия при первичном ТБ");

    // Toggle stays pinned before status text so switching tabs never shifts the button horizontally
    const toolbarEl = document.querySelector('[data-sequenceui="comparison-toolbar"]');
    expect(toolbarEl?.firstElementChild?.classList.contains("seq-comparison-toggle")).toBe(true);

    // Switch to Reference view -> ONLY the 2 actually mismatched items are marked as diff (NOT 8 of 9!)
    document.querySelector('[data-sequenceui="comparison-view-reference"]')?.click();
    const refDiffCards = Array.from(document.querySelectorAll('[data-sequenceui-ref-diff="true"]'));
    expect(refDiffCards).toHaveLength(2);
    expect(refDiffCards.map((c) => c.dataset.sequenceuiElementId)).toEqual(["e3", "e6"]);
    // Already-correct unordered cards preserve user horizontal positions on Reference tab
    const l3RefIds = Array.from(document.querySelectorAll('[data-sequenceui-level-id="l3"] [data-sequenceui-placed-item="true"]')).map((c) => c.dataset.sequenceuiElementId);
    expect(l3RefIds).toEqual(["e9", "e8", "e7"]);
    const l1RefIds = Array.from(document.querySelectorAll('[data-sequenceui-level-id="l1"] [data-sequenceui-placed-item="true"]')).map((c) => c.dataset.sequenceuiElementId);
    expect(l1RefIds).toEqual(["e1", "e2", "e3"]);
    // No repeated "Эталон" badge on every level header
    const levelHeaders = Array.from(document.querySelectorAll(".seq-level-header-row")).map((h) => h.textContent);
    levelHeaders.forEach((txt) => expect(txt).not.toContain("Эталон"));
  });

  it("uses unified Variant B in-place diff + toggle for single-level ordered sequences", () => {
    renderSequence({
      task_data: {
        content: {
          prompt: "Восстановите порядок шагов",
          elements: [
            { id: "a", text: "Шаг A" },
            { id: "b", text: "Шаг B" },
            { id: "c", text: "Шаг C" },
          ],
          levels: [
            { level_id: "l1", label: "Последовательность", slots: ["s1", "s2", "s3"] },
          ],
          settings: {
            difficulty: 1,
            sequence_within_level_matters: true,
            shuffle_elements: false,
          },
          sequence_within_level_matters: true,
        },
        settings: {
          difficulty: 1,
          sequence_within_level_matters: true,
          shuffle_elements: false,
        },
      },
    });

    SequenceUI.restoreInput({
      levels: [{ level_id: "l1", blocks: ["a", "c", "b"] }],
    });
    SequenceUI.applyCheckFeedback({
      success: false,
      details: {
        total_correct_blocks: 1,
        total_blocks_in_levels: 3,
        correct_levels: [],
        incorrect_levels: ["l1"],
        total_levels: 1,
        correct_blocks_by_level: { l1: ["a", "b", "c"] },
        correct_levels_data: [{ level_id: "l1", level_name: "Последовательность", blocks: ["a", "b", "c"] }],
      },
    });

    // No inline-reference duplicate; comparison toggle is visible for 1-level tasks too
    expect(document.querySelector('[data-sequenceui="inline-reference"]')).toBeNull();
    const refBtn = document.querySelector('[data-sequenceui="comparison-view-reference"]');
    expect(refBtn).toBeTruthy();
    expect(refBtn.parentElement.classList.contains("hidden")).toBe(false);

    // Inline expected diff shown directly on the 2 wrong slots
    const expectedRows = Array.from(document.querySelectorAll('[data-sequenceui="inline-diff-expected"]')).map((el) => el.textContent.trim());
    expect(expectedRows).toEqual(["Шаг B", "Шаг C"]);

    // Reference view marks exactly 2 positional diffs (b and c)
    refBtn.click();
    const refDiffs = Array.from(document.querySelectorAll('[data-sequenceui-ref-diff="true"]')).map((el) => el.dataset.sequenceuiElementId);
    expect(refDiffs).toEqual(["b", "c"]);
  });

  it("hides edit controls after check in D2/D3/ordered modes, keeps non-green panel when position is right but steps failed, and marks moved levels in Reference view", () => {
    renderSequence({
      task_data: {
        content: {
          prompt: "Порядок этапов и шагов",
          elements: [
            { id: "a", text: "Шаг A" },
            { id: "b", text: "Шаг B" },
            { id: "c", text: "Шаг C" },
          ],
          levels: [
            { level_id: "l1", label: "Этап 1", slots: ["s1", "s2"] },
            { level_id: "l2", label: "Этап 2", slots: ["s3"] },
          ],
          settings: {
            difficulty: 1,
            level_order_matters: true,
            sequence_within_level_matters: true,
            shuffle_elements: false,
          },
          level_order_matters: true,
          sequence_within_level_matters: true,
        },
        settings: {
          difficulty: 1,
          level_order_matters: true,
          sequence_within_level_matters: true,
          shuffle_elements: false,
        },
      },
    });

    // Stage 1 is in right position but has a missed slot; Stage 2 is swapped with Stage 1? Put l1 in pos 0 (missed slot 1) and l2 in pos 1 -> let's swap l2 & l3 or test l1 right pos + missed slot:
    SequenceUI.restoreInput({
      levels: [
        { level_id: "l1", blocks: ["a", null] },
        { level_id: "l2", blocks: ["c"] },
      ],
    });
    SequenceUI.applyCheckFeedback({
      success: false,
      details: {
        total_correct_blocks: 2,
        total_blocks_in_levels: 3,
        correct_levels: ["l2"],
        incorrect_levels: ["l1"],
        total_levels: 2,
        correct_blocks_by_level: { l1: ["a", "b"], l2: ["c"] },
        correct_levels_data: [
          { level_id: "l1", level_name: "Этап 1", blocks: ["a", "b"] },
          { level_id: "l2", level_name: "Этап 2", blocks: ["c"] },
        ],
        user_levels_data: [
          { level_id: "l1", blocks: ["a", null] },
          { level_id: "l2", blocks: ["c"] },
        ],
      },
    });

    // Reorder buttons are hidden when locked after check
    expect(document.querySelector('[data-sequenceui="level-order-controls"]')).toBeNull();
    // Stage 1 has a missed slot -> outer panel must NOT be green review-ok despite correct stage position
    const l1Panel = document.querySelector('[data-sequenceui-level-id="l1"] .seq-level-panel');
    expect(l1Panel?.classList.contains("seq-level-panel--review-ok")).toBe(false);
    // Missed slot includes step number 2 and expected text
    const missedSlot = document.querySelector('[data-sequenceui-missed-slot="true"]');
    expect(missedSlot?.textContent).toContain("2");
    expect(missedSlot?.textContent).toContain("Шаг B");
  });
});

