import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { JSDOM } from "jsdom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const root = process.cwd();
const sessionStateCode = fs.readFileSync(path.join(root, "frontend/S1/session-state.js"), "utf8");
const routesCode = fs.readFileSync(path.join(root, "frontend/S1/routes.js"), "utf8");
const uiHelpersCode = fs.readFileSync(path.join(root, "frontend/S1/ui-helpers.js"), "utf8");
const taskRendererCode = fs.readFileSync(path.join(root, "frontend/S1/task-renderer.js"), "utf8");
const sessionControlsCode = fs.readFileSync(path.join(root, "frontend/S1/session-controls.js"), "utf8");

describe("S1 history review from progress bar", () => {
  let dom;
  let window;
  let document;

  beforeEach(() => {
    dom = new JSDOM(
      `<!doctype html><html><body>
        <p id="progress-label"></p>
        <div id="progress-track"><div id="progress-bar"></div></div>
        <div id="s1-history-popover" class="hidden" hidden></div>
        <div id="s1-history-review-banner" class="hidden">
          <span id="s1-history-review-banner-text"></span>
          <button id="s1-history-return-btn"><span id="s1-history-return-btn-text"></span></button>
        </div>
        <div id="task-content"></div>
        <div id="s1-action-bar">
          <button id="check-answer-btn"><span class="truncate">Проверить</span></button>
          <button id="next-task-btn" class="hidden"><span class="truncate">Следующее</span></button>
        </div>
        <div id="status-message"></div>
      </body></html>`,
      { url: "http://localhost:8000/session/sess_hist", runScripts: "outside-only" }
    );
    window = dom.window;
    document = window.document;
    global.window = window;
    global.document = document;
    global.HTMLElement = window.HTMLElement;
    global.Node = window.Node;

    const ctx = dom.getInternalVMContext();
    window.DraftStorage = { saveDraft: vi.fn(), loadDraft: vi.fn(() => null), clearDraft: vi.fn() };
    window.SessionFlow = { handleNextTaskCompletion: vi.fn(() => ({ handled: false })) };
    window.SessionAPI = {
      nextTask: vi.fn(),
      submitAnswer: vi.fn(),
      getHistoryTask: vi.fn(async () => ({
        status: 200,
        data: {
          ok: true,
          history_item: {
            queue_index: 0,
            task: {
              task_id: "t1",
              task_name: "Зелёное задание",
              module_id: "m",
              topic_id: "t",
              task_ref: "m/t/t1",
              queue: { index: 0, total: 5 },
              task_data: { type: "open_answer", name: "Зелёное задание", content: { question: "Q1" } },
            },
            user_answer: { answer: "Ответ 1" },
            evaluation_result: { success: true, message: "Верно", details: { user_answer: "Ответ 1" } },
          },
        },
      })),
    };
    window.OpenAnswerUI = {
      render: vi.fn((el) => { el.textContent = "OA rendered"; }),
      cleanup: vi.fn(),
      getUserAnswerPayload: vi.fn(() => ({ answer: "Мой черновик" })),
      restoreInput: vi.fn(),
      applyCheckFeedback: vi.fn(),
    };

    vm.runInContext(sessionStateCode, ctx);
    vm.runInContext(routesCode, ctx);
    vm.runInContext(uiHelpersCode, ctx);
    vm.runInContext(taskRendererCode, ctx);
    vm.runInContext(sessionControlsCode, ctx);
  });

  it("allows green slot review, blocks red slot, preserves active draft, and diverts next button to return", async () => {
    const activeTask = {
      session_id: "sess_hist",
      task_id: "t3",
      task_name: "Текущее задание",
      module_id: "m",
      topic_id: "t",
      task_ref: "m/t/t3",
      queue: {
        index: 2,
        total: 5,
        verdicts: ["ok", "fail"],
        history_meta: [
          { index: 0, verdict: "ok", reviewable: true, title: "Зелёное задание" },
          { index: 1, verdict: "fail", reviewable: false, title: "Красное задание" },
        ],
      },
      task_data: { type: "open_answer", name: "Текущее задание", content: { question: "Q3" } },
    };

    window.SessionState.sessionId = "sess_hist";
    window.TaskRenderer.renderTask(activeTask);

    const segs = document.querySelectorAll(".s1-progress-seg");
    expect(segs.length).toBe(5);
    expect(segs[0].getAttribute("data-seg-reviewable")).toBe("true");
    expect(segs[0].getAttribute("title")).toBe("Зелёное задание");
    expect(segs[1].getAttribute("data-seg-reviewable")).toBe("false");

    // Red slot is blocked
    const failEntered = await window.SessionControls.enterHistoryReview(1);
    expect(failEntered).toBe(false);
    expect(window.SessionState.historyReviewMode).toBe(false);

    // Green slot enters review mode and preserves draft
    const okEntered = await window.SessionControls.enterHistoryReview(0);
    expect(okEntered).toBe(true);
    expect(window.SessionState.historyReviewMode).toBe(true);
    expect(window.DraftStorage.saveDraft).toHaveBeenCalled();
    expect(document.getElementById("check-answer-btn").classList.contains("hidden")).toBe(true);
    expect(document.getElementById("next-task-btn").querySelector(".truncate").textContent).toContain("#3");
    expect(document.getElementById("s1-history-review-banner").classList.contains("hidden")).toBe(false);
    expect(document.querySelector('.s1-progress-seg[data-seg-index="0"]').getAttribute("data-seg-reviewing")).toBe("true");
    expect(document.getElementById("progress-label").textContent).toContain("3/5");

    // Blue current segment is clickable in review mode and returns to active task
    const blueSeg = document.querySelector('.s1-progress-seg[data-seg-index="2"]');
    expect(blueSeg.getAttribute("data-seg-return-current")).toBe("true");
    blueSeg.click();
    expect(window.SessionState.historyReviewMode).toBe(false);

    // Re-enter review mode and verify handleNextTask exits review instead of calling SessionAPI.nextTask
    await window.SessionControls.enterHistoryReview(0);
    await window.SessionControls.handleNextTask();
    expect(window.SessionAPI.nextTask).not.toHaveBeenCalled();
    expect(window.SessionState.historyReviewMode).toBe(false);
    expect(window.OpenAnswerUI.restoreInput).toHaveBeenCalledWith({ answer: "Мой черновик" });
    expect(document.getElementById("s1-history-review-banner").classList.contains("hidden")).toBe(true);
  });

  it("opens popover list for >48 tasks with green clickable and red locked items", () => {
    const longTask = {
      session_id: "sess_hist",
      task_id: "t4",
      task_name: "Длинный прогон",
      module_id: "m",
      topic_id: "t",
      task_ref: "m/t/t4",
      queue: {
        index: 2,
        total: 60,
        verdicts: ["ok", "fail"],
        history_meta: [
          { index: 0, verdict: "ok", reviewable: true, title: "Кейс 1" },
          { index: 1, verdict: "fail", reviewable: false, title: "Кейс 2" },
        ],
      },
      task_data: { type: "open_answer", name: "Длинный прогон", content: { question: "Q" } },
    };

    window.SessionState.sessionId = "sess_hist";
    window.TaskRenderer.renderTask(longTask);

    const track = document.getElementById("progress-track");
    expect(track.classList.contains("has-history-popover")).toBe(true);
    track.click();

    const pop = document.getElementById("s1-history-popover");
    expect(pop.classList.contains("hidden")).toBe(false);
    const items = pop.querySelectorAll(".s1-history-popover-item");
    expect(items.length).toBe(2);
    expect(items[0].disabled).toBe(false);
    expect(items[1].disabled).toBe(true);
  });
});
