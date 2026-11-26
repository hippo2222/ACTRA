/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach, vi } from "vitest";
import "../frontend/MistakesUI/MistakesUI.web.js";

describe("MistakesUI text_choice mode", () => {
  let container;
  let task;
  let onStateChange;

  beforeEach(() => {
    document.body.innerHTML = `<div id="root"></div>`;
    container = document.getElementById("root");
    onStateChange = vi.fn();

    task = {
      task_data: {
        content: {
          mode: "text_choice",
          choice_prompt: "Выберите правильный вариант текста",
          options: [
            { id: "opt_a", text: "Вариант А", is_correct: false },
            { id: "opt_b", text: "Вариант B", is_correct: true },
            { id: "opt_c", text: "Вариант C", is_correct: false },
          ],
        },
      },
    };
  });

  it("renders instruction and options, selection updates state and payload", () => {
    MistakesUI.render(container, task, { onStateChange });

    const heading = container.querySelector("h2");
    expect(heading?.textContent).toContain("Выберите правильный вариант текста");

    const cards = Array.from(container.querySelectorAll(".choice-card"));
    expect(cards).toHaveLength(3);
    expect(cards[1].textContent).toContain("Вариант B");

    // Initially no selection
    let payload = MistakesUI.getUserAnswerPayload();
    expect(payload.mode).toBe("text_choice");
    expect(payload.selected_option_id).toBeNull();
    expect(onStateChange).toHaveBeenCalled();
    onStateChange.mockClear();

    // Select option B by clicking button
    const button = cards[1].querySelector("button");
    button.click();

    payload = MistakesUI.getUserAnswerPayload();
    expect(payload.selected_option_id).toBe("opt_b");
    expect(payload.selected_option_index).toBe(1);

    expect(onStateChange).toHaveBeenCalled();
    const detail = onStateChange.mock.calls.at(-1)?.[0];
    expect(detail?.completed).toBe(true);
    expect(detail?.selectedOptionId).toBe("opt_b");
  });

  it("marks all wrong options consistently and highlights user selection with Ваш выбор", () => {
    MistakesUI.render(container, task, { onStateChange });
    const cards = Array.from(container.querySelectorAll(".choice-card"));
    cards[0].querySelector("button").click(); // выбран неверный A
    MistakesUI.applyCheckFeedback({ details: { correct_option_ids: ["opt_b"] } });

    const btnA = cards[0].querySelector(".choice-btn");
    const btnB = cards[1].querySelector(".choice-btn");
    const btnC = cards[2].querySelector(".choice-btn");
    expect(btnA.classList.contains("is-wrong")).toBe(true);
    expect(btnB.classList.contains("is-correct")).toBe(true);
    expect(btnC.classList.contains("is-wrong")).toBe(true);
    expect(btnC.disabled).toBe(true);
    expect(btnC.textContent).toContain("Неверно");
    expect(btnC.textContent).not.toContain("Выбрать");
    expect(cards[0].classList.contains("fail")).toBe(true);
    expect(cards[1].classList.contains("success")).toBe(true);
    expect(cards[2].classList.contains("fail")).toBe(true);
    expect(cards[0].querySelector('[data-mistakesui="your-choice"]')?.classList.contains("hidden")).toBe(false);
    expect(cards[1].querySelector('[data-mistakesui="your-choice"]')?.classList.contains("hidden")).toBe(true);
    expect(cards[2].querySelector('[data-mistakesui="your-choice"]')?.classList.contains("hidden")).toBe(true);
  });
});

describe("MistakesUI text_errors Wave 2 polish", () => {
  let container;

  beforeEach(() => {
    document.body.innerHTML = `<div id="root"></div>`;
    container = document.getElementById("root");
  });

  it("renders inline fix for found error and switches header to Разбор текста", () => {
    const text = "При фотосинтезе растения выделяют азот в атмосферу.";
    const referenceText = "При фотосинтезе растения выделяют кислород в атмосферу.";
    const errStart = text.indexOf("азот");
    MistakesUI.render(container, {
      task_data: {
        content: {
          mode: "text_errors",
          text,
          reference_text: referenceText,
          error_spans: [{ start: errStart, end: errStart + 4, is_correct: false }],
        },
      },
    });

    const words = Array.from(container.querySelectorAll(".word-btn"));
    const wrongPick = words.find((w) => w.textContent.includes("При"));
    const targetWord = words.find((w) => w.textContent.includes("азот"));
    wrongPick.click();
    targetWord.click();

    expect(wrongPick.classList.contains("word-incorrect")).toBe(true);
    expect(container.querySelector('[data-mistakesui="inline-fix"]')?.textContent).toBe("кислород");
    expect(container.querySelector("h2")?.textContent).toBe("Разбор текста");
  });

  it("shows full reference behind a button for multi-paragraph text", () => {
    const p1 = "Первый абзац полностью верный и содержит достаточно длинное описание процесса без каких-либо фактических неточностей.";
    const p2Err = "Второй абзац содержит ошибку: вода кипит при 50 градусах при нормальном давлении.";
    const p2Ref = "Второй абзац содержит ошибку: вода кипит при 100 градусах при нормальном давлении.";
    const p3 = "Третий абзац тоже полностью верный и служит итоговым выводом по теме занятия.";

    const text = `${p1}\n${p2Err}\n${p3}`;
    const referenceText = `${p1}\n${p2Ref}\n${p3}`;
    const errStart = text.indexOf("50");
    const refStart = referenceText.indexOf("100");

    MistakesUI.render(container, {
      task_data: {
        content: {
          mode: "text_errors",
          text,
          reference_text: referenceText,
          error_spans: [{ start: errStart, end: errStart + 2, is_correct: false }],
          reference_spans: [{ start: refStart, end: refStart + 3 }],
        },
      },
    });

    const targetWord = Array.from(container.querySelectorAll(".word-btn")).find((w) => w.textContent.includes("50"));
    targetWord.click();

    const refCard = container.querySelector("#mistakes-reference");
    // Длинный эталон не дублируется автоматически: правка видна inline, полный эталон — по кнопке.
    expect(refCard?.classList.contains("visible")).toBe(false);
    const refBtn = Array.from(container.querySelectorAll("button")).find((b) => b.textContent.includes("верный текст"));
    expect(refBtn).toBeTruthy();
    expect(refBtn.classList.contains("hidden")).toBe(false);
    refBtn.click();
    expect(refCard?.classList.contains("visible")).toBe(true);
    // Показывается эталон целиком, как его ввёл автор, без собственной нарезки.
    expect(refCard?.textContent).toContain("Первый абзац полностью верный");
    expect(refCard?.textContent).toContain("100");
    expect(refCard?.textContent).toContain("Третий абзац тоже полностью верный");
    expect(refCard?.textContent).toContain("Верная формулировка");
    expect(refCard?.textContent).not.toContain("исправленные фрагменты");
  });

  it("highlights found error in green when editor task has no reference_text", () => {
    const text = "Большой круг кровообращения начинается в правом желудочке.";
    const errStart = text.indexOf("правом");
    MistakesUI.render(container, {
      task_data: {
        content: {
          mode: "text_errors",
          text,
          reference_text: "",
          error_spans: [{ start: errStart, end: errStart + 6, label: null, is_correct: false }],
        },
      },
    });

    const targetWord = Array.from(container.querySelectorAll(".word-btn")).find((w) => w.textContent.includes("правом"));
    targetWord.click();

    expect(targetWord.classList.contains("word-correct")).toBe(true);
    expect(targetWord.classList.contains("word-correct-only")).toBe(true);
    expect(container.querySelector('[data-mistakesui="inline-fix"]')).toBeNull();
  });

  it("gracefully falls back to full reference card without broken inline splice when reference_text is paraphrased, and shows isomorphic legend on false positive", () => {
    const text = "При фотосинтезе растения поглощают углекислый газ и выделяют азот на свету.";
    const errStart = text.indexOf("азот");
    MistakesUI.render(container, {
      task_data: {
        content: {
          mode: "text_errors",
          text,
          reference_text: "Световая и темновая фазы фотосинтеза завершаются выделением свободного молекулярного кислорода в атмосферу.",
          error_spans: [{ start: errStart, end: errStart + 4, label: null, is_correct: false }],
        },
      },
    });

    const words = Array.from(container.querySelectorAll(".word-btn"));
    words[0].click(); // false positive on "При"
    const azotBtn = words.find((w) => w.textContent.includes("азот"));
    azotBtn.click();

    expect(container.querySelector('[data-mistakesui="inline-fix"]')).toBeNull();
    expect(azotBtn.classList.contains("word-correct-only")).toBe(true);
    const refCard = container.querySelector("#mistakes-reference");
    expect(refCard.classList.contains("visible")).toBe(true);

    const legend = container.querySelector('[data-mistakesui="review-legend"]');
    expect(legend.classList.contains("hidden")).toBe(false);
    expect(legend.querySelector(".word-incorrect")).toBeTruthy();
    expect(legend.textContent).toContain("верное слово");
  });
});
