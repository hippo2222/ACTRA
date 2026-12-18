/* @vitest-environment node */

import { describe, it, expect } from "vitest";
import { JSDOM } from "jsdom";
import fs from "fs";
import path from "path";

function loadScript(filePath) {
  return fs.readFileSync(path.resolve(process.cwd(), filePath), "utf8");
}

function createTestUIWindow() {
  const dom = new JSDOM(
    '<div id="app"></div><aside><ol id="question-panel-list"></ol></aside>',
    { runScripts: "outside-only", url: "http://localhost/session/test" }
  );
  const { window } = dom;

  window.eval(loadScript("frontend/TestUI/testui-core.js"));
  window.eval(loadScript("frontend/TestUI/testui-layout.js"));
  window.eval(loadScript("frontend/TestUI/TestUI.sidebar.js"));
  window.eval(`
    var TestUIQuestion = window.TestUIQuestion = {
      createQuestionRenderer: function (_state, main) {
        return {
          renderQuestionView: function () {
            main.innerHTML = '<div data-testui="stub-question"></div>';
          }
        };
      }
    };
  `);
  window.eval(`${loadScript("frontend/TestUI/TestUI.web.js")}\nwindow.TestUI = TestUI;`);

  return window;
}

function renderBasicTest(window, questions) {
  window.TestUI.render(window.document.getElementById("app"), {
    task_type: "test",
    difficulty: 1,
    task_data: {
      task_type: "test",
      content: {
        questions,
        test_type: "single_choice",
      },
    },
  });
}

describe("TestUI applyCheckFeedback", () => {
  it("includes backend index aliases for answers to questions without ids", () => {
    const window = createTestUIWindow();
    renderBasicTest(window, [
      { text: "First", answers: [{ text: "A", correct: true }, { text: "B", correct: false }] },
      { text: "Second", answers: [{ text: "A", correct: true }, { text: "B", correct: false }] },
    ]);

    window.TestUI.restoreInput({
      answers: {
        q_1: 0,
      },
    });

    const payload = window.TestUI.getUserAnswerPayload();
    expect(payload.answers.q_1).toBe(0);
    expect(payload.answers["0"]).toBe(0);
  });

  it("maps index-keyed per_question feedback onto synthetic UI question ids", () => {
    const window = createTestUIWindow();
    renderBasicTest(window, [
      { text: "First", answers: [{ text: "A", correct: true }, { text: "B", correct: false }] },
      { text: "Second", answers: [{ text: "A", correct: true }, { text: "B", correct: false }] },
    ]);

    window.TestUI.applyCheckFeedback({
      success: false,
      details: {
        per_question: {
          "0": { status: "correct" },
          "1": { status: "incorrect" },
        },
      },
    });

    const items = Array.from(window.document.querySelectorAll("#question-panel-list button"));
    expect(items).toHaveLength(2);
    expect(items[0]?.className || "").toContain("bg-success-light");
    expect(items[1]?.className || "").toContain("bg-error-light");
  });

  it("synthesizes review statuses when backend returns no per_question map", () => {
    const window = createTestUIWindow();
    renderBasicTest(window, [
      { id: "q1", text: "First", answers: [{ text: "A", correct: true }, { text: "B", correct: false }] },
      { id: "q2", text: "Second", answers: [{ text: "A", correct: true }, { text: "B", correct: false }] },
    ]);

    window.TestUI.restoreInput({
      answers: {
        q1: 0,
      },
    });
    window.TestUI.applyCheckFeedback({
      success: false,
      details: {
        error: "no_answers",
        level: 1,
      },
    });

    const items = Array.from(window.document.querySelectorAll("#question-panel-list button"));
    expect(items).toHaveLength(2);
    expect(items[0]?.className || "").toContain("bg-error-light");
    expect(items[1]?.className || "").toContain("bg-surface-2");
    expect(items[1]?.className || "").not.toContain("bg-error-light");
  });

  it("does not bind shuffled explicit-id question to another question result via display index fallback", () => {
    const window = createTestUIWindow();
    // Questions displayed in shuffled order: id="2" at index 0, id="0" at index 1
    renderBasicTest(window, [
      { id: "2", _orig_question_index: 2, text: "Third", answers: [{ text: "A", correct: true }, { text: "B", correct: false }] },
      { id: "0", _orig_question_index: 0, text: "First", answers: [{ text: "A", correct: true }, { text: "B", correct: false }] },
    ]);

    // Feedback has key "0" (for id="0" at index 1), but intentionally omits key "2"
    window.TestUI.applyCheckFeedback({
      success: false,
      details: {
        per_question_ui: {
          "0": { status: "correct", correct_option_ids: [0], user_option_ids: [0] },
        },
      },
    });

    const items = Array.from(window.document.querySelectorAll("#question-panel-list button"));
    expect(items).toHaveLength(2);
    // Slot 0 (id="2") must NOT steal key "0"'s correct status
    expect(items[0]?.className || "").not.toContain("bg-success-light");
    // Slot 1 (id="0") gets key "0"'s correct status
    expect(items[1]?.className || "").toContain("bg-success-light");
  });
});
