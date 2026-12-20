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
    expect(shell.classList.contains("hidden")).toBe(true);

    const feedbackContainer = container.querySelector(".oa-single-feedback-container");
    expect(feedbackContainer).toBeTruthy();
    expect(shell.contains(feedbackContainer)).toBe(false);
    expect(feedbackContainer.classList.contains("hidden")).toBe(false);
    expect(feedbackContainer.querySelector('[data-openanswerui="compare-grid"]')).toBeTruthy();

    const inlineEvaluated = feedbackContainer.querySelector(".oa-inline-evaluated-text");
    expect(inlineEvaluated).toBeTruthy();
    expect(inlineEvaluated.textContent).toContain("плевральный");
    expect(inlineEvaluated.textContent).toContain("выпот");
    expect(inlineEvaluated.querySelectorAll("mark.oa-inline-mark-found").length).toBe(2);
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

    // A2: side-by-side compare without circle-X or red chip clutter; missing phrase emphasized in reference
    const footerIcons = Array.from(container.querySelectorAll(".oa-inline-footer .material-symbols-outlined"));
    expect(footerIcons.some((el) => el.textContent.trim() === "cancel")).toBe(false);
    const refCallout = container.querySelector('[data-openanswerui="reference-answer"]');
    expect(refCallout).toBeTruthy();
    expect(refCallout.textContent).toContain("Хлорофилл поглощает энергию света.");
    const refEmph = refCallout.querySelector("mark.oa-ref-missing-emph");
    expect(refEmph).toBeTruthy();
    expect(refEmph.textContent.toLowerCase()).toContain("энергию света");
    expect(container.querySelector(".oa-kw-chip-missing")).toBeNull();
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

  it("blocks premature submit on sequential step 1, routes Ctrl+Enter via handlePrimaryShortcut, and supports per-step self-judgement", async () => {
    const container = document.getElementById("open-answer-root");
    window.SessionState = { sessionId: "sess-seq-1" };
    let stepCheckCalls = 0;
    window.SessionAPI = {
      checkTaskStep: async (_sid, payload) => {
        stepCheckCalls += 1;
        return {
          status: 200,
          data: {
            ok: true,
            result: {
              success: false,
              score: 0,
              details: {
                success: false,
                found_keywords: [],
                missing_keywords: ["многокистозное"],
                reference_answer: "Крупное просветлённое многокистозное образование",
                requires_user_judgement: true,
                pending_user_judgement: true,
                question_id: payload.question_id,
              },
            },
          },
        };
      },
    };

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          display_mode: "sequential",
          questions: [
            { id: "q_1", question: "Вопрос 1", reference_answer: "Эталон 1" },
            { id: "q_2", question: "Вопрос 2", reference_answer: "Эталон 2" },
          ],
        },
      },
    });

    const textarea1 = container.querySelector('textarea[data-qid="q_1"]');
    expect(textarea1).toBeTruthy();
    textarea1.value = "Крупное поликистозное образование";
    textarea1.dispatchEvent(new Event("input", { bubbles: true }));

    // On step 1 of 2, final submission MUST be blocked
    expect(OpenAnswerUI.isAnswerValid()).toBe(false);

    // Ctrl+Enter on step 1 triggers local step check (NOT full-task submit)
    let prevented = false;
    const consumed = OpenAnswerUI.handlePrimaryShortcut({ preventDefault: () => { prevented = true; } });
    expect(consumed).toBe(true);
    expect(prevented).toBe(true);
    await new Promise((r) => setTimeout(r, 10));
    expect(stepCheckCalls).toBe(1);

    // Self-judgement box appears on step 1 and hides "Следующий вопрос" until user decides
    const judgeBox = container.querySelector('[data-openanswerui="manual-judgement"]');
    expect(judgeBox).toBeTruthy();
    expect(container.querySelector(".oa-next-step-btn")).toBeNull();
    expect(OpenAnswerUI.hasPendingStepJudgement()).toBe(true);

    // User accepts own answer on step 1 -> "Следующий вопрос" appears
    judgeBox.querySelector('[data-openanswerui="judgement-accept"]').click();
    expect(OpenAnswerUI.hasPendingStepJudgement()).toBe(false);
    const nextStepBtn = container.querySelector(".oa-next-step-btn");
    expect(nextStepBtn).toBeTruthy();

    // Enter / Ctrl+Enter advances to step 2
    expect(OpenAnswerUI.handlePrimaryShortcut({ preventDefault: () => {} })).toBe(true);
    const textarea2 = container.querySelector('textarea[data-qid="q_2"]');
    expect(textarea2).toBeTruthy();
    textarea2.value = "Нормальное количество газа в животе";
    textarea2.dispatchEvent(new Event("input", { bubbles: true }));

    // Now on last step with all answers filled -> final submit allowed & carries question_overrides
    expect(OpenAnswerUI.isAnswerValid()).toBe(true);
    expect(OpenAnswerUI.handlePrimaryShortcut({ preventDefault: () => {} })).toBe(false);
    const payload = OpenAnswerUI.getUserAnswerPayload();
    expect(payload.question_overrides).toEqual({ q_1: "accept" });

    delete window.SessionAPI;
    delete window.SessionState;
  });
});
