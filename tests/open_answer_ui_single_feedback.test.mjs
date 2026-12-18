/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach } from "vitest";
import "../frontend/OpenAnswerUI/OpenAnswerUI.web.js";

const OpenAnswerUI = window.OpenAnswerUI;

describe("OpenAnswerUI Single-Question In-Workspace Feedback", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <button id="check-answer-btn" type="button"></button>
      <div id="open-answer-root"></div>
    `;
    OpenAnswerUI.cleanup();
  });

  it("renders feedback inside task card with success status and reference answer", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          question: "Какой предположительный диагноз?",
          reference_answer: "Плевральный выпот слева",
        },
      },
    });

    const textarea = container.querySelector("textarea");
    textarea.value = "плевральный выпот";

    const result = {
      success: true,
      score: 100.0,
      details: {
        success: true,
        found_keywords: ["плевральный", "выпот"],
        missing_keywords: [],
        reference_answer: "Плевральный выпот слева",
      },
    };

    OpenAnswerUI.applyCheckFeedback(result);

    const shell = container.querySelector(".oa-answer-shell");
    expect(shell).toBeTruthy();
    expect(shell.className).toContain("border-emerald-500");

    const inlineEvaluated = shell.querySelector(".oa-inline-evaluated-text");
    expect(inlineEvaluated).toBeTruthy();
    expect(inlineEvaluated.textContent).toContain("плевральный");
    expect(inlineEvaluated.textContent).toContain("выпот");
    expect(inlineEvaluated.querySelectorAll("mark.oa-inline-mark-found").length).toBe(2);

    const feedbackContainer = container.querySelector(".oa-single-feedback-container");
    expect(feedbackContainer).toBeTruthy();
    expect(shell.contains(feedbackContainer)).toBe(false);
    expect(feedbackContainer.classList.contains("hidden")).toBe(false);
    expect(feedbackContainer.textContent).toContain("Плевральный выпот слева");
    expect(textarea.readOnly).toBe(true);
  });

  it("renders failure feedback with missing keywords and retry hint", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          question: "Опишите рентгенологическую картину",
        },
      },
    });

    const textarea = container.querySelector("textarea");
    textarea.value = "Затемнение";

    const result = {
      success: false,
      score: 0.0,
      details: {
        success: false,
        found_keywords: [],
        missing_keywords: ["ателектаз", "инфильтрация"],
      },
    };

    OpenAnswerUI.applyCheckFeedback(result);

    const feedbackContainer = container.querySelector(".oa-single-feedback-container");
    expect(feedbackContainer).toBeTruthy();
    expect(feedbackContainer.textContent).toContain("В ответе отсутствуют необходимые ключевые слова");
    expect(feedbackContainer.textContent).toContain("ателектаз");
    expect(feedbackContainer.textContent).toContain("инфильтрация");
  });

  it("displays sequence violation notice when keywords are present but out of order", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          question: "Укажите стадии процесса",
        },
      },
    });

    const result = {
      success: false,
      score: 0.0,
      details: {
        success: false,
        sequence_matters: true,
        found_keywords: ["фаза 2", "фаза 1"],
        total_keywords: 2,
        missing_keywords: [],
      },
    };

    OpenAnswerUI.applyCheckFeedback(result);

    const feedbackContainer = container.querySelector(".oa-single-feedback-container");
    expect(feedbackContainer).toBeTruthy();
    expect(feedbackContainer.textContent).toContain("Нарушена требуемая последовательность ключевых слов");
  });

  it("displays tolerance warning when accepted with typos", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          question: "Какой диагноз?",
        },
      },
    });

    const result = {
      success: true,
      score: 100.0,
      details: {
        success: true,
        found_keywords: ["пневмания"],
        tolerance_matches: [{ type: "typo", user_word: "пневмания", correct_word: "пневмония" }],
        tolerance_explanation: "Ответ засчитан с учётом опечатки: «пневмания» → «пневмония».",
      },
    };

    OpenAnswerUI.applyCheckFeedback(result);

    const feedbackContainer = container.querySelector(".oa-single-feedback-container");
    expect(feedbackContainer).toBeTruthy();
    expect(feedbackContainer.textContent).toContain("Ответ засчитан с учётом опечатки");
  });

  it("single-question card adheres to Anti-Matryoshka rule and uses WCAG AA contrast (DEF-08 & DEF-11)", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          question: "Опишите симптом",
          tolerance_type: "typo",
          tolerance_explanation: "Допущена опечатка в слове",
        },
      },
    });

    const card = container.querySelector(".oa-card-entry");
    expect(card).toBeTruthy();
    // Anti-matryoshka: card is not wrapped in redundant heavy bg-surface-2
    expect(card.className).not.toContain("bg-surface-2");

    // Unified answer shell owns the crisp border (no inner double border on textarea)
    const shell = container.querySelector(".oa-answer-shell");
    expect(shell).toBeTruthy();
    expect(shell.className).toContain("border-border-strong");

    // Apply feedback with tolerance
    OpenAnswerUI.applyCheckFeedback({
      success: true,
      score: 100,
      details: {
        success: true,
        tolerance_type: "typo",
        tolerance_explanation: "Допущена опечатка в слове",
        found_keywords: ["симптом"],
      },
    });

    // Tolerance note has text-amber-800 for WCAG 2.2 AA compliance >= 4.5:1
    const toleranceRow = container.querySelector(".text-amber-800");
    expect(toleranceRow).toBeTruthy();
    expect(toleranceRow.textContent).toContain("Допущена опечатка");
  });

  it("renders unified surface-1 single card without eyebrow/icon clutter and keeps evaluated text compact (Wave 3A)", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          question: "Объясните роль хлорофилла.",
          reference_answer: "Хлорофилл поглощает энергию света.",
        },
      },
    });

    const card = container.querySelector(".oa-card-entry");
    expect(card).toBeTruthy();
    expect(card.className).toContain("bg-surface-1");
    expect(card.className).not.toContain("bg-surface-2");

    const heading = container.querySelector('h3[data-openanswerui="task-prompt"]');
    expect(heading).toBeTruthy();
    expect(heading.textContent).toBe("Объясните роль хлорофилла.");
    expect(container.querySelector(".oa-task-prompt-icon")).toBeNull();
    expect(container.querySelector(".oa-task-prompt-label")).toBeNull();

    const textarea = container.querySelector("textarea.oa-answer-input");
    textarea.value = "Поглощает свет.";

    OpenAnswerUI.applyCheckFeedback({
      success: false,
      score: 0,
      details: {
        success: false,
        found_keywords: [],
        missing_keywords: ["энергию света"],
        reference_answer: "Хлорофилл поглощает энергию света.",
      },
    });

    const inlineEval = container.querySelector(".oa-inline-evaluated-text");
    expect(inlineEval).toBeTruthy();
    expect(inlineEval.className).not.toContain("min-h-[120px]");

    // Single-question failure omits duplicate circle-X icon and emphasizes reference answer
    const footerIcons = Array.from(container.querySelectorAll(".oa-inline-footer .material-symbols-outlined"));
    expect(footerIcons.some((el) => el.textContent.trim() === "cancel")).toBe(false);
    const refCallout = container.querySelector('[data-openanswerui="reference-answer"].oa-reference-callout');
    expect(refCallout).toBeTruthy();
    expect(refCallout.textContent).toContain("Хлорофилл поглощает энергию света.");
    const missingChip = container.querySelector(".oa-kw-chip-missing");
    expect(missingChip).toBeTruthy();
    expect(missingChip.textContent).toBe("энергию света");
    expect(missingChip.querySelector(".material-symbols-outlined")).toBeNull();
  });

  it("renders solid opaque sticky simFooter in simultaneous multi-question mode", () => {
    document.body.insertAdjacentHTML("beforeend", '<div id="s1-action-bar"></div>');
    const container = document.getElementById("open-answer-root");
    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          mode: "simultaneous",
          questions: [
            { id: "q1", question: "Вопрос 1" },
            { id: "q2", question: "Вопрос 2" },
          ],
        },
      },
    });
    const simFooter = container.querySelector(".s1-action-slot.sticky");
    expect(simFooter).toBeTruthy();
    expect(simFooter.className).toContain("bg-surface-1");
    expect(simFooter.className).not.toContain("bg-surface-1/95");
    expect(simFooter.style.backgroundColor).toContain("--color-surface-1");
  });

  it("hides 'Ответ засчитан' tolerance notice when overall answer failed and renders manual judgement actions", () => {
    const container = document.getElementById("open-answer-root");
    const choices = [];
    window.SessionControls = {
      handleUserJudgementChoice: (choice) => choices.push(choice),
    };

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          question: "Какой ваш первый шаг?",
          reference_answer: "Повторить боковой снимок на вдохе с разгибанием шеи.",
        },
      },
    });

    const textarea = container.querySelector("textarea");
    textarea.value = "сделать повторный рентген с разогнутой шеей и на вдохе";

    OpenAnswerUI.applyCheckFeedback({
      success: false,
      score: 50.0,
      details: {
        success: false,
        found_keywords: ["вдох"],
        missing_keywords: ["разгибание"],
        tolerance_matches: [{ type: "ending", user_word: "вдохе", correct_word: "вдох" }],
        tolerance_type: "ending",
        tolerance_explanation: "",
        reference_answer: "Повторить боковой снимок на вдохе с разгибанием шеи.",
        requires_user_judgement: true,
        pending_user_judgement: true,
      },
    });

    const feedbackContainer = container.querySelector(".oa-single-feedback-container");
    expect(feedbackContainer).toBeTruthy();
    expect(feedbackContainer.textContent).not.toContain("Ответ засчитан");

    const judgeBox = feedbackContainer.querySelector('[data-openanswerui="manual-judgement"]');
    expect(judgeBox).toBeTruthy();

    const acceptBtn = judgeBox.querySelector('[data-openanswerui="judgement-accept"]');
    const rejectBtn = judgeBox.querySelector('[data-openanswerui="judgement-reject"]');
    expect(acceptBtn).toBeTruthy();
    expect(rejectBtn).toBeTruthy();

    acceptBtn.click();
    expect(choices).toEqual(["accept"]);
    expect(acceptBtn.disabled).toBe(true);
    expect(rejectBtn.disabled).toBe(true);

    delete window.SessionControls;
  });
});
