/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach } from "vitest";
import "../frontend/OpenAnswerUI/OpenAnswerUI.web.js";

const OpenAnswerUI = window.OpenAnswerUI;

describe("OpenAnswerUI restoreInput", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <button id="check-answer-btn" type="button"></button>
      <div id="open-answer-root"></div>
    `;
    OpenAnswerUI.cleanup();
  });

  it("synchronizes textarea, button state, and counter when draft changes", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          question: "Question",
          max_length: 5,
        },
      },
    });

    OpenAnswerUI.restoreInput({ answer: "abcd" });

    const textarea = container.querySelector("textarea");
    const counter = [...container.querySelectorAll("div")].find((el) =>
      el.textContent === "4/5"
    );

    expect(textarea.value).toBe("abcd");
    expect(document.getElementById("check-answer-btn").disabled).toBe(false);
    expect(counter).toBeTruthy();

    OpenAnswerUI.restoreInput({ answer: "" });

    expect(textarea.value).toBe("");
    const checkBtn = document.getElementById("check-answer-btn");
    expect(checkBtn.disabled).toBe(false);
    expect(checkBtn.getAttribute("data-openanswer-empty")).toBe("true");
    expect(checkBtn.textContent).toContain("Не знаю");
    expect(container.textContent).toContain("0/5");
  });

  it("renders a constrained preview and opens a lightbox with zoom controls", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          title: "Question",
          question: "Inspect image",
          image_path: "/uploads/chart.png",
        },
      },
    });

    const preview = container.querySelector(".group.relative");
    expect(preview).toBeTruthy();
    expect(preview.className).toContain("max-w-4xl");
    expect(preview.querySelector(".bg-scrim")).toBeNull();
    expect(container.textContent).toContain("Inspect image");
    expect(container.textContent).not.toContain("Пустой ответ отправить нельзя");

    const openViewerButton = container.querySelector(
      'button[aria-label="Open image viewer"]'
    );
    expect(openViewerButton).toBeTruthy();

    openViewerButton.click();

    const lightboxImg = document.body.lastElementChild.querySelector("img");
    Object.defineProperty(lightboxImg, "naturalWidth", {
      configurable: true,
      value: 1600,
    });
    Object.defineProperty(lightboxImg, "naturalHeight", {
      configurable: true,
      value: 900,
    });
    lightboxImg.dispatchEvent(new window.Event("load"));

    const zoomIn = document.querySelector('button[aria-label="Zoom in"]');
    const zoomOut = document.querySelector('button[aria-label="Zoom out"]');
    const fit = document.querySelector('button[aria-label="Fit to screen"]');
    const close = document.querySelector(
      'button[aria-label="Close image viewer"]'
    );

    expect(zoomIn).toBeTruthy();
    expect(zoomOut).toBeTruthy();
    expect(fit).toBeTruthy();
    expect(close).toBeTruthy();
    expect(document.body.textContent).toContain("100%");

    zoomIn.click();
    expect(document.body.textContent).toContain("115%");
  });

  it("does not render an empty footer row when no max length is configured", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          question: "Question without limit",
        },
      },
    });

    expect(container.querySelector("textarea + div")).toBeNull();
  });

  it("locks the textarea after check feedback is applied", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          question: "Question",
        },
      },
    });

    OpenAnswerUI.restoreInput({ answer: "draft answer" });
    OpenAnswerUI.applyCheckFeedback({ success: false });

    const textarea = container.querySelector("textarea");
    expect(textarea.readOnly).toBe(true);
    expect(textarea.disabled).toBe(true);
    expect(document.getElementById("check-answer-btn").disabled).toBe(true);
  });

  it("resolves asset-backed images to the canonical hosted asset URL", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          title: "Question",
          question: "Inspect hosted image",
          image_asset_id: "asset_open_answer_42",
        },
      },
    });

    const image = container.querySelector(".group.relative img");
    expect(image).toBeTruthy();
    expect(image.getAttribute("src")).toBe("/api/assets/asset_open_answer_42/content");
  });

  it("prefers canonical asset refs over legacy image_path for open-answer media", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          title: "Question",
          question: "Prefer hosted image",
          image_asset_id: "asset_open_answer_43",
          image_path: "legacy/open-answer.png",
        },
      },
    });

    const image = container.querySelector(".group.relative img");
    expect(image).toBeTruthy();
    expect(image.getAttribute("src")).toBe("/api/assets/asset_open_answer_43/content");
  });

  it("keeps single active sequential question in multi mode, restores sequential step state, and resets cleanly across renders", () => {
    const container = document.getElementById("open-answer-root");

    // 1) Sequential task with 1 active question (e.g. after level filtering) stays in multi-question branch
    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          display_mode: "sequential",
          questions: [{ id: "q1", question: "Единственный шаг L1" }],
        },
      },
    });
    const q1Input = container.querySelector('textarea[data-qid="q1"]');
    expect(q1Input).toBeTruthy();
    q1Input.value = "Ответ L1";
    expect(OpenAnswerUI.getUserAnswerPayload()).toEqual({
      answers: { q1: "Ответ L1" },
      answer: "Ответ L1",
    });

    // 2) Sequential restoreInput restores step index, answers, locked status, and overrides
    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          display_mode: "sequential",
          retry_context_steps: [{ step_number: 1, id: "q0", question: "Контекст", reference_answer: "Реф" }],
          questions: [
            { id: "q1", question: "Шаг 1" },
            { id: "q2", question: "Шаг 2" },
          ],
        },
      },
    });
    OpenAnswerUI.restoreInput({
      answers: { q1: "Ответ 1", q2: "Ответ 2" },
      current_step_index: 1,
      step_locked: { q1: true },
      step_results: { q1: { success: true, details: { success: true } } },
      question_overrides: { q1: "accept" },
    });
    const q2Input = container.querySelector('textarea[data-qid="q2"]');
    expect(q2Input).toBeTruthy();
    expect(q2Input.value).toBe("Ответ 2");
    expect(OpenAnswerUI.getUserAnswerPayload().question_overrides).toEqual({ q1: "accept" });

    // 3) Re-rendering a fresh single task does not leak retryContextSteps or stepOverrides
    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          question: "Новый одиночный вопрос",
        },
      },
    });
    expect(container.querySelector('[data-openanswerui="retry-context-step"]')).toBeNull();
    expect(OpenAnswerUI.getUserAnswerPayload().question_overrides).toBeUndefined();
  });
});
