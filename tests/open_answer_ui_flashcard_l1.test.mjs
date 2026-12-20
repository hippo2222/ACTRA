import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { JSDOM } from "jsdom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const root = process.cwd();
const scriptPath = path.join(root, "frontend/OpenAnswerUI/OpenAnswerUI.web.js");
const scriptCode = fs.readFileSync(scriptPath, "utf8");

describe("OpenAnswerUI L1 Flashcard mode (Variant B-Top)", () => {
  let dom;
  let window;
  let document;
  let OpenAnswerUI;

  beforeEach(() => {
    dom = new JSDOM(
      '<!doctype html><html><body><div id="open-answer-root"></div><button id="check-answer-btn"><span class="truncate">Проверить</span></button></body></html>',
      { url: "http://localhost:8000/session/sess_fc_1", runScripts: "outside-only" }
    );
    window = dom.window;
    document = window.document;
    global.window = window;
    global.document = document;
    global.HTMLElement = window.HTMLElement;
    global.Node = window.Node;

    vm.runInContext(scriptCode, dom.getInternalVMContext());
    OpenAnswerUI = window.OpenAnswerUI;
  });

  it("renders static image on top, hides check button, reveals answer on click/Space, and submits with autoAdvance", () => {
    const submitSpy = vi.fn();
    window.SessionControls = { handleSubmitAnswer: submitSpy };

    const container = document.getElementById("open-answer-root");
    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          interaction_mode: "flashcard",
          question: "Какие два признака пищеводной интубации?",
          reference_answer: "Кончик ЭТТ латеральнее трахеи и вздутие желудка.",
          image_path: "/uploads/xray.png",
        },
      },
    });

    expect(OpenAnswerUI.isFlashcardMode()).toBe(true);
    expect(document.getElementById("check-answer-btn").classList.contains("hidden")).toBe(true);
    const staticImg = container.querySelector('[data-openanswerui="flashcard-static-image"]');
    const fcCard = container.querySelector('[data-openanswerui="flashcard-card"]');
    expect(staticImg).toBeTruthy();
    expect(fcCard).toBeTruthy();
    // Image is above card in DOM
    expect(Boolean(staticImg.compareDocumentPosition(fcCard) & window.Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    const back = container.querySelector('[data-openanswerui="flashcard-back"]');
    expect(back.classList.contains("hidden")).toBe(true);
    // Untouched flashcard must not produce a fake draft payload
    expect(OpenAnswerUI.getUserAnswerPayload()).toBeNull();

    // Key-repeat events must not accidentally reveal the answer
    expect(OpenAnswerUI.handleFlashcardShortcut({ key: " ", repeat: true, preventDefault: vi.fn() })).toBe(false);
    expect(back.classList.contains("hidden")).toBe(true);

    // Space reveals reference answer; static image stays untouched
    const handledReveal = OpenAnswerUI.handleFlashcardShortcut({ key: " ", preventDefault: vi.fn() });
    expect(handledReveal).toBe(true);
    expect(back.classList.contains("hidden")).toBe(false);
    expect(back.textContent).toContain("Кончик ЭТТ латеральнее трахеи");
    expect(container.querySelector('[data-openanswerui="flashcard-static-image"]')).toBe(staticImg);

    // Key '2' rates as 'know' and triggers autoAdvance submit
    const handledRate = OpenAnswerUI.handleFlashcardShortcut({ key: "2", preventDefault: vi.fn() });
    expect(handledRate).toBe(true);
    expect(OpenAnswerUI.getUserAnswerPayload()).toEqual({
      mode: "flashcard",
      self_rating: "know",
    });
    expect(submitSpy).toHaveBeenCalledWith({ autoAdvance: true });
  });

  it("handles sequential multi-question flashcard series and submits per-question flashcard_ratings", () => {
    const submitSpy = vi.fn();
    window.SessionControls = { handleSubmitAnswer: submitSpy };

    const container = document.getElementById("open-answer-root");
    OpenAnswerUI.render(container, {
      task_data: {
        content: {
          interaction_mode: "flashcard",
          display_mode: "sequential",
          case_text: "Клинический случай: недоношенный на ИВЛ.",
          questions: [
            { id: "q1", question: "Шаг 1?", reference_answer: "Ответ 1" },
            { id: "q2", question: "Шаг 2?", reference_answer: "Ответ 2" },
          ],
        },
      },
    });

    expect(container.querySelector(".oa-fc-progress-bar")).toBeNull();
    expect(container.textContent).toContain("Шаг 1?");
    expect(container.querySelector('[data-openanswerui="case-context"]').textContent).toContain("Клинический случай");
    container.querySelector('[data-openanswerui="flashcard-reveal"]').click();
    container.querySelector('[data-openanswerui="flashcard-forgot"]').click();

    // Advances to step 2 without submitting yet; case_text and previous step question+answer stay visible
    expect(submitSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain("Шаг 2?");
    expect(container.querySelector('[data-openanswerui="case-context"]').textContent).toContain("Клинический случай");
    const pastStep = container.querySelector('[data-openanswerui="flashcard-past-step"]');
    expect(pastStep.textContent).toContain("Шаг 1?");
    expect(pastStep.textContent).toContain("Ответ 1");

    container.querySelector('[data-openanswerui="flashcard-reveal"]').click();
    container.querySelector('[data-openanswerui="flashcard-know"]').click();

    expect(submitSpy).toHaveBeenCalledWith({ autoAdvance: true });
    expect(OpenAnswerUI.getUserAnswerPayload()).toEqual({
      mode: "flashcard",
      flashcard_ratings: { q1: "forgot", q2: "know" },
      self_rating: "know",
    });

    // History review of multi-question L1 flashcard reveals ALL steps read-only
    OpenAnswerUI.applyCheckFeedback({
      success: true,
      details: {
        mode: "flashcard",
        questions: {
          q1: { success: true, self_rating: "know", reference_answer: "Ответ 1" },
          q2: { success: true, self_rating: "know", reference_answer: "Ответ 2" },
        },
      },
    });
    const reviewSteps = container.querySelectorAll('[data-openanswerui="flashcard-review-step"]');
    expect(reviewSteps.length).toBe(2);
    expect(reviewSteps[0].textContent).toContain("Ответ 1");
    expect(reviewSteps[1].textContent).toContain("Ответ 2");
  });
});
