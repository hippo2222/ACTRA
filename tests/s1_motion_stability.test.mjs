/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach } from "vitest";
import fs from "fs";
import path from "path";

function readRepoFile(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("S1 Motion & Stability Layer", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("defines reusable motion tokens and reduced-motion guards in animations.css and S1/index.html", () => {
    const css = readRepoFile("frontend/assets/animations.css");
    const html = readRepoFile("frontend/S1/index.html");

    expect(css).toContain("--motion-micro:");
    expect(css).toContain("--motion-fast:");
    expect(css).toContain("--motion-base:");
    expect(css).toContain("--ease-out-smooth:");
    expect(css).toContain(".actra-color-smooth");
    expect(css).toContain(".actra-reveal");
    expect(css).toContain(".actra-pop");
    expect(css).toContain(".actra-collapse");
    expect(css).toContain(".actra-stage-transition");
    expect(css).toContain("::view-transition-old(s1-task-stage)");
    expect(css).toContain("::view-transition-new(s1-task-stage)");

    const reducedIdx = css.lastIndexOf("@media (prefers-reduced-motion: reduce)");
    expect(reducedIdx).toBeGreaterThan(-1);
    const reducedTail = css.slice(reducedIdx);
    ["actra-color-smooth", "actra-collapse", "actra-stage-transition", "actra-reveal", "actra-pop"].forEach((cls) => {
      expect(reducedTail).toContain(`.${cls}`);
    });

    expect(html).not.toContain("@keyframes s1FeedbackEnter");
    expect(html).toContain("view-transition-name: s1-task-stage;");
  });

  it("eliminates 0ms opacity-50 strobe in UIHelpers.setLoading and provides sync fallback for runViewTransition", () => {
    document.body.innerHTML = `
      <div id="status-banner"></div>
      <div id="task-content"></div>
      <button id="check-answer-btn" type="button"></button>
      <button id="next-task-btn" type="button" class="hidden"></button>
    `;
    window.SessionState = { isLoading: false, canGoNext: false, currentTaskChecked: false };
    window.eval(readRepoFile("frontend/S1/ui-helpers.js"));

    const content = document.getElementById("task-content");
    window.UIHelpers.setLoading(true);
    expect(content.classList.contains("opacity-50")).toBe(false);
    expect(content.style.opacity).toBe("");
    expect(content.classList.contains("pointer-events-none")).toBe(true);
    expect(content.getAttribute("aria-busy")).toBe("true");

    let mutated = false;
    window.UIHelpers.runViewTransition(() => {
      mutated = true;
    });
    expect(mutated).toBe(true);

    window.UIHelpers.setLoading(false);
    expect(content.classList.contains("pointer-events-none")).toBe(false);
    expect(content.hasAttribute("aria-busy")).toBe(false);
  });

  it("morphs TestUI L1 and L2 in-place on applyCheckFeedback without recreating card or moving action bar", () => {
    document.body.innerHTML = '<div id="app"></div><div id="s1-action-bar"></div>';
    window.eval(readRepoFile("frontend/TestUI/TestUI.sidebar.js"));
    window.eval(readRepoFile("frontend/TestUI/TestUI.question.js"));
    window.eval(readRepoFile("frontend/TestUI/TestUI.web.js") + "\nwindow.TestUI = TestUI;");

    const app = document.getElementById("app");
    window.TestUI.render(app, {
      task_type: "test",
      difficulty: 1,
      task_data: {
        content: {
          questions: [
            { id: "q1", text: "Q1", answers: [{ text: "A", correct: true }, { text: "B", correct: false }] },
            { id: "q2", text: "Q2", answers: [{ text: "C", correct: true }, { text: "D", correct: false }] },
          ],
        },
      },
    });

    const cardBefore = app.querySelector('[data-testui="question-card"]');
    const label0Before = app.querySelectorAll("label")[0];
    const sbBtn0Before = app.querySelectorAll("#question-panel-list button")[0];
    const slot = app.querySelector("[data-s1-action-slot]");
    const bar = document.getElementById("s1-action-bar");
    slot.appendChild(bar);

    let barMoved = false;
    const observer = new MutationObserver(() => {
      barMoved = true;
    });
    observer.observe(slot, { childList: true });

    label0Before.click();
    expect(label0Before.className).toContain("border-2");
    expect(label0Before.className).toContain("px-4 py-3.5");

    window.TestUI.applyCheckFeedback({
      success: true,
      details: {
        per_question: {
          q1: { status: "correct", correct_option_ids: [0], user_option_ids: [0] },
          q2: { status: "unanswered", correct_option_ids: [0], user_option_ids: [] },
        },
      },
    });
    observer.disconnect();

    expect(app.querySelector('[data-testui="question-card"]')).toBe(cardBefore);
    expect(app.querySelectorAll("label")[0]).toBe(label0Before);
    expect(app.querySelectorAll("#question-panel-list button")[0]).toBe(sbBtn0Before);
    expect(barMoved).toBe(false);
    expect(bar.parentElement).toBe(slot);
    expect(label0Before.className).toContain("border-2");
    expect(label0Before.className).toContain("px-4 py-3.5");

    // L2 open-answer in-place morph
    app.innerHTML = "";
    window.TestUI.render(app, {
      task_type: "test",
      difficulty: 2,
      task_data: {
        content: {
          questions: [{ id: "q1", text: "Open Q", answers: [{ text: "Liver", correct: true }] }],
        },
      },
    });

    const taBefore = app.querySelector("textarea");
    window.TestUI.applyCheckFeedback({
      success: false,
      details: { per_question: { q1: { status: "incorrect", reference_answer: "Liver" } } },
    });
    expect(app.querySelector("textarea")).toBe(taBefore);
    expect(app.querySelector('[data-testui="l2-reference-answer"]')).toBeTruthy();
  });

  it("keeps ClickUI attempt workspace visible until img.decode() resolves or 250ms timeout fires", async () => {
    const resolvers = [];
    const origDecode = window.HTMLImageElement.prototype.decode;
    window.HTMLImageElement.prototype.decode = function () {
      return new Promise((r) => resolvers.push(r));
    };

    try {
      document.body.innerHTML = '<div id="app"></div>';
      window.eval(readRepoFile("frontend/ClickUI/ClickUI.web.js"));
      const app = document.getElementById("app");
      const task = {
        task_type: "click",
        difficulty: 1,
        image_url: "/img/test.png",
        answer_key: { targets: [{ type: "point", x: 0.5, y: 0.5, label: "T1" }] },
        task_data: { image_url: "/img/test.png", content: { targets: [{ type: "point", x: 0.5, y: 0.5, label: "T1" }] } },
      };
      const res = {
        success: true,
        details: { found_targets: [0], found_count: 1, total_targets: 1, click_results: [{ target_index: 0, click_success: true }] },
      };

      window.ClickUI.render(app, task, { runtimeMode: true });
      const wrapperRow = app.querySelector(".clickui-main-column").firstElementChild;
      window.ClickUI.applyCheckFeedback(res);

      const section = app.querySelector('[data-clickui="review-comparison"]');
      expect(wrapperRow.classList.contains("hidden")).toBe(false);
      expect(section.style.opacity).toBe("0");

      resolvers.forEach((r) => r());
      await new Promise((r) => setTimeout(r, 20));
      expect(wrapperRow.classList.contains("hidden")).toBe(true);
      expect(section.style.opacity).toBe("1");
      window.ClickUI.cleanup();
    } finally {
      window.HTMLImageElement.prototype.decode = origDecode;
    }
  });

  it("attaches smooth feedback entrance classes in OpenAnswerUI and MistakesUI", () => {
    document.body.innerHTML = '<div id="oa-root"></div>';
    window.eval(readRepoFile("frontend/OpenAnswerUI/OpenAnswerUI.web.js"));
    const oaRoot = document.getElementById("oa-root");
    window.OpenAnswerUI.render(oaRoot, {
      task_type: "open_answer",
      difficulty: 1,
      task_data: { content: { prompt: "Name organ", reference_answer: "Liver", explanation: "Info" } },
    });
    window.OpenAnswerUI.applyCheckFeedback({
      success: true,
      details: { reference_answer: "Liver", explanation: "Info", found_keywords: ["Liver"] },
    });
    expect(oaRoot.querySelector(".oa-inline-footer.s1-feedback-enter")).toBeTruthy();
    expect(oaRoot.querySelector(".oa-inline-footer.s1-feedback-enter .oa-inline-evaluated-text")).toBeTruthy();
    window.OpenAnswerUI.cleanup();

    document.body.innerHTML = '<div id="m-root"></div>';
    window.eval(readRepoFile("frontend/MistakesUI/MistakesUI.web.js"));
    const mRoot = document.getElementById("m-root");
    window.MistakesUI.render(mRoot, {
      task_type: "click",
      subtype: "error_detection",
      task_data: {
        content: {
          mode: "text_choice",
          explanation: "Explanation text",
          options: [
            { id: "1", text: "Opt 1", is_correct: true },
            { id: "2", text: "Opt 2", is_correct: false },
          ],
        },
      },
    });
    window.MistakesUI.applyCheckFeedback({ success: true, details: { correct_option_ids: ["1"] } });
    expect(mRoot.querySelector(".choice-card.actra-color-smooth")).toBeTruthy();
    expect(mRoot.querySelector('[data-mistakesui="explanation"].s1-feedback-enter')).toBeTruthy();
    window.MistakesUI.cleanup();
  });
});
