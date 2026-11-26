/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { JSDOM } from "jsdom";
import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const s3Html = fs.readFileSync(path.resolve(ROOT, "frontend/S3/index.html"), "utf8");
const s3Css = fs.readFileSync(path.resolve(ROOT, "frontend/assets/s3-results.css"), "utf8");
const s1Html = fs.readFileSync(path.resolve(ROOT, "frontend/S1/index.html"), "utf8");
const ruLocale = JSON.parse(fs.readFileSync(path.resolve(ROOT, "frontend/assets/locales/ru.json"), "utf8"));
const enLocale = JSON.parse(fs.readFileSync(path.resolve(ROOT, "frontend/assets/locales/en.json"), "utf8"));
const ukLocale = JSON.parse(fs.readFileSync(path.resolve(ROOT, "frontend/assets/locales/uk.json"), "utf8"));

const s3Markup = s3Html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
const s3InlineMatch = s3Html.match(/<script>([\s\S]*?)<\/script>/i);
const s3Script = s3InlineMatch ? s3InlineMatch[1] : "";

function defineGlobal(name, value) {
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
}

function bindGlobals(dom) {
  defineGlobal("window", dom.window);
  defineGlobal("document", dom.window.document);
  defineGlobal("HTMLElement", dom.window.HTMLElement);
  defineGlobal("Node", dom.window.Node);
  defineGlobal("navigator", dom.window.navigator);
  defineGlobal("localStorage", dom.window.localStorage);
  defineGlobal("sessionStorage", dom.window.sessionStorage);
  defineGlobal("URL", dom.window.URL);
  defineGlobal("URLSearchParams", dom.window.URLSearchParams);
  defineGlobal("requestAnimationFrame", dom.window.requestAnimationFrame);
  defineGlobal("cancelAnimationFrame", dom.window.cancelAnimationFrame);
  defineGlobal("fetch", dom.window.fetch);
}

describe("Phase 2 audited scope unit contracts", () => {
  const createdDoms = [];

  afterEach(() => {
    while (createdDoms.length > 0) {
      createdDoms.pop().window.close();
    }
    vi.restoreAllMocks();
  });

  describe("Locales & S1 toolbar contract", () => {
    it("fixes sequenceui.status_score without {score} and syncs Phase 2 keys across ru/en/uk", () => {
      for (const locale of [ruLocale, enLocale, ukLocale]) {
        expect(locale.sequenceui.status_score).not.toContain("{score}");
        expect(locale.sequenceui.status_score).toContain("{elements_correct}");
        expect(locale.sequenceui.status_score_single_level).toBeTruthy();
        expect(locale.sequenceui.status_score_single_level).not.toContain("{levels_total}");
        expect(locale.sequenceui.explanation_title).toBeTruthy();
        expect(locale.openanswerui.explanation_title).toBeTruthy();
        expect(locale["imagelabel.explanation_title"]).toBeTruthy();
        expect(locale["clickui.explanation_title"]).toBeTruthy();
        expect(locale["drawui.explanation_title"]).toBeTruthy();
        expect(locale["mistakesui.explanation_title"]).toBeTruthy();
        expect(locale["mistakesui.multi_choice_progress"]).toContain("{selected}");
        expect(locale["mistakesui.multi_choice_progress"]).toContain("{required}");
        expect(locale["mistakesui.status_has_false_positives"]).toBeTruthy();
        expect(locale.s3.problems_panel_title_clear).toBeTruthy();
      }
    });

    it("removes single-line nowrap/ellipsis truncation from #current-task-title in S1", () => {
      const ruleMatch = s1Html.match(/#current-task-title\s*\{[\s\S]*?\}/);
      expect(ruleMatch).not.toBeNull();
      expect(ruleMatch[0]).not.toMatch(/text-overflow\s*:\s*ellipsis/i);
      expect(ruleMatch[0]).not.toMatch(/white-space\s*:\s*nowrap/i);
    });
  });

  describe("MistakesUI Phase 2 fixes", () => {
    beforeEach(async () => {
      document.body.innerHTML = `<div id="root"></div>`;
      await import("../frontend/MistakesUI/MistakesUI.web.js");
    });

    it("hides reference_text until applyCheckFeedback, enforces multi-choice count, removes .choice-check and toast", () => {
      const container = document.getElementById("root");
      const onStateChange = vi.fn();
      const task = {
        task_data: {
          content: {
            mode: "text_choice",
            choice_prompt: "Выберите два верных варианта",
            reference_text: "Эталонный разбор с диагнозом",
            explanation: "Коллатеральный кровоток сохраняется при медленной окклюзии.",
            options: [
              { id: "a", text: "Вариант А", is_correct: true },
              { id: "b", text: "Вариант Б", is_correct: false },
              { id: "c", text: "Вариант В", is_correct: true },
            ],
          },
        },
      };

      window.MistakesUI.render(container, task, { onStateChange });

      // No toast & no triple choice-check indicator
      expect(container.querySelector("#mistakes-toast")).toBeNull();
      expect(container.querySelector(".choice-check")).toBeNull();

      // Reference stays collapsed (.mistakes-ref without .visible) before check
      const refBox = container.querySelector("#mistakes-choice-reference");
      expect(refBox).not.toBeNull();
      expect(refBox.classList.contains("visible")).toBe(false);

      // Click inner <span> of button (mirrors real browser hit-testing during bubbling) -> 1 of 2 stays selected, not completed yet
      const buttons = container.querySelectorAll(".choice-card button");
      (buttons[0].querySelector("span") || buttons[0]).click();
      let payload = window.MistakesUI.getUserAnswerPayload();
      expect(payload.selected_option_ids).toEqual(["a"]);
      expect(onStateChange.mock.calls.at(-1)?.[0]?.completed).toBe(false);

      // Select second option -> completed becomes true
      (buttons[2].querySelector("span") || buttons[2]).click();
      payload = window.MistakesUI.getUserAnswerPayload();
      expect(payload.selected_option_ids).toEqual(["a", "c"]);
      expect(onStateChange.mock.calls.at(-1)?.[0]?.completed).toBe(true);

      // After check feedback, reference reveals & explanation renders borderless
      window.MistakesUI.applyCheckFeedback({
        success: true,
        details: { correct_option_ids: ["a", "c"] },
      });
      expect(refBox.classList.contains("visible")).toBe(true);
      const expEl = container.querySelector('[data-mistakesui="explanation"]');
      expect(expEl).not.toBeNull();
      expect(expEl.textContent).toContain("Коллатеральный кровоток");
      expect(expEl.className).not.toContain("border ");
    });

    it("updates sidebar in-place in text_errors mode and shows false-positive status & explanation", () => {
      const container = document.getElementById("root");
      const task = {
        task_data: {
          content: {
            mode: "text_errors",
            text: "Норма Ошибка Конец",
            explanation: "Слово «Ошибка» некорректно в этом протоколе.",
            error_spans: [{ start: 6, end: 12, is_correct: false }],
          },
        },
      };

      window.MistakesUI.render(container, task, {});
      const initialSidebar = container.querySelector("#mistakes-sidebar");
      expect(initialSidebar).not.toBeNull();

      const words = container.querySelectorAll(".word-btn");
      words[0].click(); // false positive
      words[1].click(); // true error

      // Same DOM node preserved (no full replacement flicker)
      expect(container.querySelector("#mistakes-sidebar")).toBe(initialSidebar);
      expect(container.querySelector("#mistakes-toast")).toBeNull();

      window.MistakesUI.applyCheckFeedback({
        success: false,
        details: {
          found_indices: [1],
          rejected_indices: [0],
          has_false_positives: true,
        },
      });

      const expEl = container.querySelector('[data-mistakesui="explanation"]');
      expect(expEl).not.toBeNull();
      expect(expEl.textContent).toContain("Слово «Ошибка»");
    });
  });

  describe("SequenceUI lock & explanation contract", () => {
    it("locks editing on failed check feedback by default and shows flat explanation box", async () => {
      const dom = new JSDOM(`<div id="seq-root"></div>`, {
        url: "http://127.0.0.1:8000/session/s1",
        runScripts: "dangerously",
      });
      createdDoms.push(dom);
      dom.window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
      dom.window.cancelAnimationFrame = (id) => clearTimeout(id);
      bindGlobals(dom);

      await import("../frontend/SequenceUI/SequenceUI.web.js");
      const root = dom.window.document.getElementById("seq-root");
      const seqTask = {
        task_id: "seq-1",
        task_data: {
          content: {
            instruction: "Соберите этапы",
            explanation: "Этап 1 всегда предшествует этапу 2.",
            levels: [[{ id: "e1", text: "Этап 1" }, { id: "e2", text: "Этап 2" }]],
          },
        },
      };

      dom.window.SequenceUI.render(root, seqTask, { mode: "interactive" });
      dom.window.SequenceUI.applyCheckFeedback({
        success: false,
        score: 0,
        details: {
          elements_correct: 0,
          elements_total: 2,
          levels_correct: 0,
          levels_total: 1,
          explanation: "Этап 1 всегда предшествует этапу 2.",
        },
      });

      const expEl = root.querySelector('[data-sequenceui="explanation"]');
      expect(expEl).not.toBeNull();
      expect(expEl.textContent).toContain("Этап 1 всегда предшествует этапу 2.");
      expect(expEl.className).not.toContain("border ");

      const slots = root.querySelectorAll(".seq-slot");
      if (slots.length > 0) {
        expect(slots[0].getAttribute("aria-disabled")).toBe("true");
      }
    });
  });

  describe("S3 dynamic success card, Anti-Matreshka borders, confetti z-index", () => {
    async function renderS3WithRate(successfulTasks, totalTasks, rate) {
      const dom = new JSDOM(s3Markup, {
        url: "http://localhost/complex-passage/session/sess-p2/results",
        runScripts: "dangerously",
      });
      createdDoms.push(dom);
      dom.window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
      dom.window.cancelAnimationFrame = (id) => clearTimeout(id);
      dom.window.matchMedia = () => ({ matches: false, media: "", addListener() {}, removeListener() {} });

      const celebrateCalls = [];
      dom.window.CelebrationEffects = {
        celebrate: (r, opts) => celebrateCalls.push({ rate: r, opts }),
      };
      dom.window.NotificationUI = { toast() {}, confirm: async () => true };
      dom.window.navigateWithTransition = () => {};
      dom.window.fetch = async (url) => {
        if (String(url).includes("/final-results")) {
          return {
            ok: true,
            json: async () => ({
              ok: true,
              results: {
                complex_name: "Тестовый комплекс",
                total_iterations: 1,
                total_tasks: totalTasks,
                successful_tasks: successfulTasks,
                failed_tasks: totalTasks - successfulTasks,
                duration_seconds: 120,
                success_rate: rate,
                iterations: [
                  {
                    iteration: 1,
                    total_tasks: totalTasks,
                    successful_tasks: successfulTasks,
                    failed_tasks: totalTasks - successfulTasks,
                    duration_seconds: 120,
                    success_rate: rate,
                  },
                ],
                problem_tasks: [],
              },
            }),
          };
        }
        return { ok: true, json: async () => ({ item: null }) };
      };

      bindGlobals(dom);
      dom.window.eval(s3Script);
      dom.window.document.dispatchEvent(new dom.window.Event("DOMContentLoaded", { bubbles: true }));
      for (let i = 0; i < 4; i += 1) {
        await new Promise((r) => setTimeout(r, 0));
      }
      return { dom, celebrateCalls };
    }

    it("applies error / warning / success classes and icons cleanly to #summary-success-card", async () => {
      const low = await renderS3WithRate(0, 5, 0);
      const lowCard = low.dom.window.document.getElementById("summary-success-card");
      const lowIcon = low.dom.window.document.getElementById("summary-success-icon");
      expect(lowCard.classList.contains("s3-stat-card--error")).toBe(true);
      expect(lowCard.classList.contains("s3-stat-card--success")).toBe(false);
      expect(lowIcon.textContent.trim()).toBe("error");
      expect(low.celebrateCalls[0]?.opts?.zIndex).toBe(1);

      const mid = await renderS3WithRate(3, 5, 0.6);
      const midCard = mid.dom.window.document.getElementById("summary-success-card");
      const midIcon = mid.dom.window.document.getElementById("summary-success-icon");
      expect(midCard.classList.contains("s3-stat-card--warning")).toBe(true);
      expect(midIcon.textContent.trim()).toBe("task_alt");

      const high = await renderS3WithRate(5, 5, 1.0);
      const highCard = high.dom.window.document.getElementById("summary-success-card");
      const highIcon = high.dom.window.document.getElementById("summary-success-icon");
      const highProbTitle = high.dom.window.document.getElementById("problem-panel-title");
      expect(highCard.classList.contains("s3-stat-card--success")).toBe(true);
      expect(highIcon.textContent.trim()).toBe("check_circle");
      expect(high.celebrateCalls[0]?.opts?.zIndex).toBe(1);
      expect(highProbTitle.textContent.trim()).toBe("Качество выполнения");
      expect(highProbTitle.getAttribute("data-i18n")).toBe("s3.problems_panel_title_clear");
    });

    it("removes nested 2nd/3rd-level borders in s3-results.css, raises .s3-kpi-label contrast, and keeps ImageLabel L1 zone fill unified", () => {
      expect(s3Css).toMatch(/\.s3-page-frame\s*\{[^}]*z-index:\s*2/s);
      expect(s3Css).toMatch(/\.s3-kpi-label\s*\{[^}]*--color-component-secondary-copy-strong/s);
      const ilSrc = fs.readFileSync(path.resolve(ROOT, "frontend/SequenceUI/ImageLabelUI.web.js"), "utf8");
      expect(ilSrc).toContain("labelSpan.style.backgroundColor = 'transparent'");
      for (const selector of [
        ".s3-iteration-card",
        ".s3-iteration-errors",
        ".s3-problem-task",
        ".s3-review-card",
        ".s3-review-answer",
        ".s3-review-media-card",
      ]) {
        const block = s3Css.match(new RegExp(`\\${selector}\\s*\\{[^}]*\\}`, "s"));
        expect(block, `${selector} rule missing`).not.toBeNull();
        expect(block[0], `${selector} must stay borderless`).toMatch(/border:\s*none/i);
      }
    });
  });
});
