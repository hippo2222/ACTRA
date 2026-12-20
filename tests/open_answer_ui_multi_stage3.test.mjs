/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach } from "vitest";
import "../frontend/OpenAnswerUI/OpenAnswerUI.web.js";

const OpenAnswerUI = window.OpenAnswerUI;

describe("OpenAnswerUI Stage 3 Multi-Question & Progression", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <button id="check-answer-btn" type="button"></button>
      <div id="open-answer-root"></div>
    `;
    OpenAnswerUI.cleanup();
  });

  it("renders case context preamable when case_text is present", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          case_text: "Пациент 45 лет поступил с жалобами на одышку.",
          questions: [
            { id: "q1", question: "Какой предположительный диагноз?", keywords: ["пневмония"] },
            { id: "q2", question: "Какие исследования назначить?", keywords: ["кт"] },
          ],
          display_mode: "simultaneous",
        },
      },
    });

    const caseBlock = container.querySelector('[data-openanswerui="case-context"]');
    expect(caseBlock).toBeTruthy();
    expect(caseBlock.textContent).toContain("Пациент 45 лет поступил с жалобами на одышку");
  });

  it("renders simultaneous mode with multiple question cards and collects all answers in payload", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          case_text: "Клинический кейс",
          questions: [
            { id: "q1", question: "Вопрос 1: Локализация?", max_length: 50 },
            { id: "q2", question: "Вопрос 2: Дифференциальный диагноз?", max_length: 100 },
          ],
          display_mode: "simultaneous",
        },
      },
    });

    const textareas = container.querySelectorAll("textarea");
    expect(textareas.length).toBe(2);
    expect(textareas[0].getAttribute("data-qid")).toBe("q1");
    expect(textareas[1].getAttribute("data-qid")).toBe("q2");

    // Initially check button stays enabled with "Не знаю · Показать ответ"
    const checkBtn = document.getElementById("check-answer-btn");
    expect(checkBtn.disabled).toBe(false);
    expect(checkBtn.getAttribute("data-openanswer-empty")).toBe("true");
    expect(OpenAnswerUI.isAnswerValid()).toBe(true);

    // Fill first question -> switches to standard "Проверить"
    textareas[0].value = "Правое легкое";
    textareas[0].dispatchEvent(new window.Event("input"));
    expect(checkBtn.disabled).toBe(false);
    expect(checkBtn.hasAttribute("data-openanswer-empty")).toBe(false);
    expect(OpenAnswerUI.isAnswerValid()).toBe(true);

    // Fill second question
    textareas[1].value = "Пневмония или туберкулез";
    textareas[1].dispatchEvent(new window.Event("input"));
    expect(checkBtn.disabled).toBe(false);
    expect(OpenAnswerUI.isAnswerValid()).toBe(true);

    const payload = OpenAnswerUI.getUserAnswerPayload();
    expect(payload.answers).toEqual({
      q1: "Правое легкое",
      q2: "Пневмония или туберкулез",
    });
    expect(payload.answer).toBe("Правое легкое");
  });

  it("restores draft answers for multiple questions in simultaneous mode", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          questions: [
            { id: "q1", question: "Вопрос 1" },
            { id: "q2", question: "Вопрос 2" },
          ],
          display_mode: "simultaneous",
        },
      },
    });

    OpenAnswerUI.restoreInput({
      answers: {
        q1: "Ответ на первый вопрос",
        q2: "Ответ на второй вопрос",
      },
    });

    const textareas = container.querySelectorAll("textarea");
    expect(textareas[0].value).toBe("Ответ на первый вопрос");
    expect(textareas[1].value).toBe("Ответ на второй вопрос");
    expect(document.getElementById("check-answer-btn").disabled).toBe(false);
  });

  it("handles sequential mode step-by-step reasoning with reference answer reveal", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          questions: [
            { id: "q1", question: "Шаг 1: Опишите тень", reference_answer: "Очаговая тень 2 см" },
            { id: "q2", question: "Шаг 2: Какая тактика?", reference_answer: "Биопсия" },
          ],
          display_mode: "sequential",
        },
      },
    });

    // Step indicator
    expect(container.textContent).toContain("1 из 2");

    // Initially on step 1
    const ta1 = container.querySelector('textarea[data-qid="q1"]');
    expect(ta1).toBeTruthy();
    expect(container.querySelector('textarea[data-qid="q2"]')).toBeNull();

    const nextBtn = container.querySelector(".oa-next-step-btn");
    expect(nextBtn).toBeTruthy();
    expect(nextBtn.disabled).toBe(false);
    expect(nextBtn.getAttribute("data-openanswer-empty")).toBe("true");
    expect(nextBtn.textContent).toContain("Не знаю");

    // Type answer for step 1 -> switches out of empty mode
    ta1.value = "Круглая тень в верхней доле";
    ta1.dispatchEvent(new window.Event("input"));
    expect(nextBtn.disabled).toBe(false);
    expect(nextBtn.hasAttribute("data-openanswer-empty")).toBe(false);

    // Advance to step 2
    nextBtn.click();

    // Now step 2 is active
    expect(container.textContent).toContain("2 из 2");
    const ta2 = container.querySelector('textarea[data-qid="q2"]');
    expect(ta2).toBeTruthy();

    // Past step 1 is displayed in read-only with reference answer revealed
    expect(container.textContent).toContain("Круглая тень в верхней доле");
    expect(container.textContent).toContain("Очаговая тень 2 см");

    // Enter answer for step 2
    ta2.value = "Выполнить биопсию узла";
    ta2.dispatchEvent(new window.Event("input"));

    const payload = OpenAnswerUI.getUserAnswerPayload();
    expect(payload.answers.q1).toBe("Круглая тень в верхней доле");
    expect(payload.answers.q2).toBe("Выполнить биопсию узла");
  });

  it("applies check feedback per question and locks passed questions for smart partial retry", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          questions: [
            { id: "q1", question: "Вопрос 1", keywords: ["пневмония", "долевая"] },
            { id: "q2", question: "Вопрос 2", keywords: ["антибиотики"] },
          ],
          display_mode: "simultaneous",
        },
      },
    });

    const textareas = container.querySelectorAll("textarea");
    textareas[0].value = "пневмония долевая";
    textareas[1].value = "витамины";

    // Simulate evaluator result: q1 passed, q2 failed
    const evaluationResult = {
      success: false,
      score: 50.0,
      details: {
        questions: {
          q1: {
            success: true,
            score: 100.0,
            found_keywords: ["пневмония", "долевая"],
            missing_keywords: [],
            reference_answer: "Пневмония долевая",
          },
          q2: {
            success: false,
            score: 0.0,
            found_keywords: [],
            missing_keywords: ["антибиотики"],
            reference_answer: "Антибактериальная терапия",
          },
        },
      },
    };

    OpenAnswerUI.applyCheckFeedback(evaluationResult);

    // Q1 textarea should be locked (passed)
    expect(textareas[0].readOnly).toBe(true);
    expect(textareas[0].disabled).toBe(true);

    // Q2 textarea should remain editable for retry without false resize-y grip
    expect(textareas[1].readOnly).toBe(false);
    expect(textareas[1].disabled).toBe(false);
    expect(textareas[1].classList.contains("resize-none")).toBe(true);
    expect(textareas[1].classList.contains("resize-y")).toBe(false);

    // Anti-Matryoshka: feedback renders directly on the question card as a sibling below .oa-answer-shell
    const q1Feedback = container.querySelector('[data-feedback-qid="q1"]');
    expect(q1Feedback.closest(".oa-answer-shell")).toBeNull();
    const q1Shell = q1Feedback.previousElementSibling;
    expect(q1Shell && q1Shell.classList.contains("oa-answer-shell")).toBe(true);
    const q1InlineEval = q1Feedback.querySelector(".oa-inline-evaluated-text") || q1Shell.querySelector(".oa-inline-evaluated-text");
    expect(q1InlineEval).not.toBeNull();
    expect(q1InlineEval.textContent).toContain("пневмония");
    expect(Array.from(q1InlineEval.querySelectorAll("mark")).map((m) => m.textContent)).toContain("пневмония");
    expect(q1Feedback.textContent).toContain("Ответ принят");

    const q2Feedback = container.querySelector('[data-feedback-qid="q2"]');
    expect(q2Feedback.closest(".oa-answer-shell")).toBeNull();
    expect(q2Feedback.textContent).toContain("антибиотики");
    expect(q2Feedback.textContent).toContain("В ответе отсутствует необходимое ключевое понятие");
  });

  it("evaluates sequential intermediate step via SessionAPI.checkTaskStep, locks step, reveals reference, and advances", async () => {
    const container = document.getElementById("open-answer-root");
    const calls = [];
    window.SessionAPI = {
      async checkTaskStep(sessionId, payload) {
        calls.push({ sessionId, payload });
        return {
          status: 200,
          data: {
            ok: true,
            result: {
              success: true,
              score: 100,
              details: {
                success: true,
                found_keywords: ["из клетки"],
                missing_keywords: [],
                reference_answer: "Вода выходит из клетки.",
              },
            },
          },
        };
      },
    };

    try {
      OpenAnswerUI.render(container, {
        session_id: "sess_seq_test",
        task_data: {
          content: {
            display_mode: "sequential",
            questions: [
              { id: "q1", question: "Куда движется вода?" },
              { id: "q2", question: "Как изменится форма?" },
            ],
          },
        },
      });

      const ta1 = container.querySelector('textarea[data-qid="q1"]');
      ta1.value = "Вода выходит из клетки.";
      ta1.dispatchEvent(new window.Event("input"));

      const stepBtn = container.querySelector(".oa-next-step-btn");
      expect(stepBtn.textContent).toContain("Ответить");
      stepBtn.click();

      await new Promise((r) => setTimeout(r, 0));

      expect(calls.length).toBe(1);
      expect(calls[0].sessionId).toBe("sess_seq_test");
      expect(calls[0].payload.question_id).toBe("q1");

      // Step 1 is now locked with evaluated feedback & revealed reference answer
      const fb1 = container.querySelector('[data-feedback-qid="q1"]');
      expect(fb1.classList.contains("hidden")).toBe(false);
      expect(fb1.textContent).toContain("Ответ принят");
      expect(fb1.textContent).toContain("Вода выходит из клетки.");

      // Single primary CTA switches to "Следующий вопрос"
      const goNextBtn = container.querySelector(".oa-next-step-btn");
      expect(goNextBtn.textContent).toContain("Следующий вопрос");
      goNextBtn.click();

      // Now on Step 2 with evaluated Step 1 context above
      expect(container.querySelector('textarea[data-qid="q2"]')).toBeTruthy();
      expect(container.textContent).toContain("Ответ принят");
      expect(container.textContent).toContain("Вода выходит из клетки.");
    } finally {
      delete window.SessionAPI;
    }
  });

  it("renders previously mastered retry_context_steps above active failed step on sequential partial retry", () => {
    const container = document.getElementById("open-answer-root");

    OpenAnswerUI.render(container, {
      session_id: "sess_seq_retry",
      task_data: {
        content: {
          display_mode: "sequential",
          case_text: "Эритроциты в 3% NaCl.",
          original_total_steps: 2,
          retry_context_steps: [
            {
              step_number: 1,
              id: "q1",
              question: "Куда движется вода?",
              reference_answer: "Вода выходит из клетки.",
            },
          ],
          questions: [
            { id: "q2", original_step_number: 2, question: "Как изменится форма эритроцита?" },
          ],
        },
      },
    });

    const ctxCard = container.querySelector('[data-openanswerui="retry-context-step"]');
    expect(ctxCard).toBeTruthy();
    expect(ctxCard.textContent).toContain("Пройдено ранее");
    expect(ctxCard.textContent).toContain("Вода выходит из клетки.");
    expect(container.querySelector('textarea[data-qid="q2"]')).toBeTruthy();
    const stepsProgress = container.querySelector('[data-openanswerui="steps-progress"]');
    const activeCounter = container.querySelector('[data-openanswerui="active-step-counter"]');
    expect(stepsProgress?.textContent).toContain("Выполнено шагов: 1 из 2");
    expect(activeCounter?.textContent).toContain("Вопрос 2 из 2");
    expect(container.textContent).toContain("2 из 2");
  });
});
