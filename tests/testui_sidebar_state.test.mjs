/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach } from "vitest";
import fs from "fs";
import path from "path";

function loadScript(filePath) {
  return fs.readFileSync(path.resolve(process.cwd(), filePath), "utf8");
}

describe("TestUI sidebar states", () => {
  beforeEach(() => {
    document.body.innerHTML = '<ol id="question-panel-list"></ol>';
    window.eval(loadScript("frontend/TestUI/TestUI.sidebar.js"));
  });

  it("renders unvisited questions with a dashed border and visited ones with a solid border", () => {
    const listElement = document.getElementById("question-panel-list");
    const state = {
      currentIndex: 0,
      mode: "answering",
      questions: [{ id: "q1" }, { id: "q2" }, { id: "q3" }],
      selections: {},
      questionResults: {},
      visitedIndices: { 0: true, 1: true },
      flags: {},
    };

    window.TestUISidebar.renderSidebar({
      state,
      listElement,
      onSelectQuestion: () => {},
    });

    const items = Array.from(listElement.querySelectorAll("button"));
    expect(items).toHaveLength(3);
    expect(items[1]?.className || "").not.toContain("border-dashed");
    expect(items[2]?.className || "").toContain("border-dashed");
  });

  it("renders incorrect review questions with the error palette even when status is inferred", () => {
    const listElement = document.getElementById("question-panel-list");
    const state = {
      currentIndex: 0,
      mode: "review",
      questions: [{ id: "q1" }],
      selections: { q1: true },
      questionResults: {
        q1: {
          correct_option_ids: [2],
          user_option_ids: [0],
        },
      },
      visitedIndices: { 0: true },
      flags: {},
    };

    window.TestUISidebar.renderSidebar({
      state,
      listElement,
      onSelectQuestion: () => {},
    });

    const item = listElement.querySelector("button");
    expect(item?.className || "").toContain("bg-error-light");
  });

  it("highlights pending unanswered questions before review", () => {
    const listElement = document.getElementById("question-panel-list");
    const state = {
      currentIndex: 0,
      mode: "answering",
      questions: [{ id: "q1" }, { id: "q2" }],
      selections: {},
      questionResults: {},
      visitedIndices: { 0: true, 1: true },
      flags: {},
      pendingUnansweredQuestionIds: ["q2"],
    };

    window.TestUISidebar.renderSidebar({
      state,
      listElement,
      onSelectQuestion: () => {},
    });

    const items = Array.from(listElement.querySelectorAll("button"));
    expect(items).toHaveLength(2);
    expect(items[1]?.className || "").toContain("border-warning");
    expect(items[1]?.className || "").toContain("bg-warning-lighter");
    expect(items[1]?.className || "").toContain("text-warning-text");
  });

  it("renders collapsible sidebar legend, explicit answered progress, and question counter in TestUI.web (Wave 3A)", () => {
    document.body.innerHTML = '<div id="testui-root"></div>';
    window.eval(loadScript("frontend/TestUI/testui-core.js"));
    window.eval(loadScript("frontend/TestUI/TestUI.question.js"));
    const TestUIRuntime = window.eval(loadScript("frontend/TestUI/TestUI.web.js") + "\nTestUI;");

    const root = document.getElementById("testui-root");
    TestUIRuntime.render(root, {
      task_data: {
        type: "test",
        content: {
          test_type: "single_choice",
          questions: [
            { id: "q1", text: "Первый вопрос", answers: [{ text: "A", correct: true }, { text: "B", correct: false }] },
            { id: "q2", text: "Второй вопрос", answers: [{ text: "C", correct: true }, { text: "D", correct: false }] },
          ],
        },
      },
    });

    // Question counter "Вопрос N из M" is omitted (sidebar grid already shows index & total)
    const counter = root.querySelector('[data-testui="question-counter"]');
    expect(counter).toBeNull();

    // R2: Inner vertical side rails live directly inside the question card
    const prevRail = root.querySelector('[data-testui-nav="prev"]');
    const nextRail = root.querySelector('[data-testui-nav="next"]');
    expect(prevRail?.classList.contains("tui-side-rail--prev")).toBe(true);
    expect(prevRail?.disabled).toBe(true);
    expect(nextRail?.classList.contains("tui-side-rail--next")).toBe(true);
    expect(nextRail?.disabled).toBe(false);

    // 2A: Action bar slot is placed inside the right sidebar card, not inside the question card
    const sidebarSlot = root.querySelector('aside [data-s1-action-slot="sidebar"]');
    expect(sidebarSlot).toBeTruthy();
    expect(root.querySelector('.tui-card-with-rails [data-s1-action-slot]')).toBeNull();

    const progressEl = root.querySelector("#testui-sidebar-progress");
    expect(progressEl).toBeTruthy();
    expect(progressEl.textContent).toBe("Отвечено: 0/2");

    const legend = root.querySelector('details[data-testui="sidebar-legend"]');
    expect(legend).toBeTruthy();
    expect(legend.open).toBe(false);

    const reviewLegendItems = Array.from(root.querySelectorAll('[data-testui-legend="review"]'));
    expect(reviewLegendItems.length).toBe(2);
    expect(reviewLegendItems.every((el) => el.classList.contains("hidden"))).toBe(true);

    // Reveal review legend items after feedback is applied
    TestUIRuntime.applyCheckFeedback({
      success: false,
      details: {
        per_question_ui: {
          q1: { status: "incorrect", correct_option_ids: [0], user_option_ids: [1] },
          q2: { status: "correct", correct_option_ids: [0], user_option_ids: [0] },
        },
      },
    });
    expect(reviewLegendItems.every((el) => !el.classList.contains("hidden"))).toBe(true);
  });
});
