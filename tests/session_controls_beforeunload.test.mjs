/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach, vi } from "vitest";
import fs from "fs";
import path from "path";

const scriptCode = fs.readFileSync(
  path.resolve(process.cwd(), "frontend/S1/session-controls.js"),
  "utf8"
);

function loadSessionControls() {
  delete window.SessionControls;
  window.eval(scriptCode);
  return window.SessionControls;
}

describe("SessionControls beforeunload guard", () => {
  beforeEach(() => {
    document.body.innerHTML = `<button id="check-answer-btn" type="button"></button>`;
    global.fetch = vi.fn(() => Promise.resolve({ ok: true }));
    window.fetch = global.fetch;
    window.navigator.sendBeacon = vi.fn(() => true);
    window.SessionState = {
      sessionId: "sess-1",
      currentTask: {
        task_id: "task-1",
        task_ref: "module/topic/task-1",
        iteration: 1,
        queue: { index: 2, total: 5 },
      },
      canGoNext: false,
      skipBeforeUnloadPrompt: false,
      paused: false,
    };
    window.SessionAPI = {};
    window.UIHelpers = {
      showStatus: vi.fn(),
      showRetryOption: vi.fn(),
      showResumeModal: vi.fn(),
      hideResumeModal: vi.fn(),
      setPauseInFlight: vi.fn(),
      setCanGoNext: vi.fn(),
      setLoading: vi.fn(),
      showTaskSkeleton: vi.fn(),
      setPausedUI: vi.fn(),
    };
    window.TaskRenderer = {
      renderTask: vi.fn(),
      getTaskSubtype: vi.fn(() => null),
      getRawTaskType: vi.fn(() => "open_answer"),
      getCurrentEffectiveTaskType: vi.fn(() => "open_answer"),
      showEvaluationResult: vi.fn(),
    };
    window.DraftStorage = {
      saveDraft: vi.fn(),
    };
    window.SessionRoutes = {
      API: {
        PAUSE: vi.fn((sessionId) => `/api/session/${sessionId}/pause`),
      },
    };
    window.SessionFlow = {};
    window.OpenAnswerUI = {
      getUserAnswerPayload: vi.fn(() => ({ answer: "draft" })),
    };
  });

  it("autosaves and pauses silently, then stays silent during intentional navigation bypass", () => {
    const SessionControls = loadSessionControls();
    SessionControls.initBeforeUnloadGuard();

    const guardedEvent = new Event("beforeunload", { cancelable: true });
    guardedEvent.preventDefault = vi.fn();
    Object.defineProperty(guardedEvent, "returnValue", {
      configurable: true,
      writable: true,
      value: undefined,
    });

    window.dispatchEvent(guardedEvent);

    expect(window.DraftStorage.saveDraft).toHaveBeenCalledWith(
      "sess-1",
      "module/topic/task-1@2#iter1",
      { answer: "draft" }
    );
    expect(window.navigator.sendBeacon).toHaveBeenCalledTimes(1);
    expect(window.navigator.sendBeacon).toHaveBeenCalledWith(
      "/api/session/sess-1/pause",
      expect.anything()
    );
    expect(window.SessionState.paused).toBe(true);
    expect(guardedEvent.preventDefault).not.toHaveBeenCalled();
    expect(guardedEvent.returnValue).toBeUndefined();

    window.DraftStorage.saveDraft.mockClear();
    SessionControls.allowNavigationWithoutPrompt();

    const bypassedEvent = new Event("beforeunload", { cancelable: true });
    bypassedEvent.preventDefault = vi.fn();
    Object.defineProperty(bypassedEvent, "returnValue", {
      configurable: true,
      writable: true,
      value: undefined,
    });

    window.dispatchEvent(bypassedEvent);

    expect(window.DraftStorage.saveDraft).not.toHaveBeenCalled();
    expect(window.navigator.sendBeacon).toHaveBeenCalledTimes(1);
    expect(bypassedEvent.preventDefault).not.toHaveBeenCalled();
    expect(bypassedEvent.returnValue).toBeUndefined();
  });

  it("falls back to keepalive fetch when sendBeacon is unavailable", () => {
    window.navigator.sendBeacon = undefined;
    const SessionControls = loadSessionControls();
    SessionControls.initBeforeUnloadGuard();

    const guardedEvent = new Event("beforeunload", { cancelable: true });
    guardedEvent.preventDefault = vi.fn();
    Object.defineProperty(guardedEvent, "returnValue", {
      configurable: true,
      writable: true,
      value: undefined,
    });

    window.dispatchEvent(guardedEvent);

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [calledUrl, calledOpts] = global.fetch.mock.calls[0];
    expect(calledUrl).toBe("/api/session/sess-1/pause");
    expect(calledOpts).toMatchObject({
      method: "POST",
      credentials: "same-origin",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
    });
    expect(JSON.parse(calledOpts.body)).toMatchObject({
      task_ref: "module/topic/task-1",
      task_index: 2,
      user_input: { answer: "draft" },
      pause_source: "unload_beacon",
      client_ts: expect.any(Number),
    });
    expect(window.SessionState.paused).toBe(true);
    expect(guardedEvent.preventDefault).not.toHaveBeenCalled();
    expect(guardedEvent.returnValue).toBeUndefined();
  });

  it("pauses on pagehide and deduplicates when beforeunload also fires", () => {
    const SessionControls = loadSessionControls();
    SessionControls.initBeforeUnloadGuard();

    window.dispatchEvent(new Event("pagehide"));
    window.dispatchEvent(new Event("beforeunload"));

    expect(window.navigator.sendBeacon).toHaveBeenCalledTimes(1);
    expect(window.SessionState.paused).toBe(true);
  });

  it("flushes draft with auto_resume=false on visibilitychange hidden without pausing tab", () => {
    window.navigator.sendBeacon = undefined;
    window.SessionRoutes.API.SAVE_UI_STATE = vi.fn((sid) => `/api/session/${sid}/ui-state`);
    const SessionControls = loadSessionControls();
    SessionControls.initBeforeUnloadGuard();

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    });
    document.dispatchEvent(new Event("visibilitychange"));

    expect(window.SessionState.paused).toBe(false);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, opts] = global.fetch.mock.calls[0];
    expect(url).toBe("/api/session/sess-1/ui-state");
    expect(opts.keepalive).toBe(true);
    expect(JSON.parse(opts.body)).toMatchObject({
      task_ref: "module/topic/task-1",
      task_index: 2,
      user_input: { answer: "draft" },
      auto_resume: false,
      client_ts: expect.any(Number),
    });

    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "visible",
    });
  });

  it("persists activeTaskSnapshot instead of historical slot when unloading in historyReviewMode", () => {
    window.navigator.sendBeacon = undefined;
    window.SessionState.historyReviewMode = true;
    window.SessionState.currentTask = {
      task_id: "old-task-0",
      task_ref: "module/topic/old-task-0",
      iteration: 1,
      queue: { index: 0, total: 5 },
    };
    window.SessionState.activeTaskSnapshot = {
      task: {
        task_id: "active-task-4",
        task_ref: "module/topic/active-task-4",
        iteration: 1,
        queue: { index: 4, total: 5 },
      },
      currentTaskChecked: false,
      pendingManualJudgement: false,
      currentEvaluationResult: null,
      userAnswer: { answer: "frontier answer" },
    };
    const SessionControls = loadSessionControls();
    SessionControls.initBeforeUnloadGuard();

    window.dispatchEvent(new Event("pagehide"));

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [, opts] = global.fetch.mock.calls[0];
    expect(JSON.parse(opts.body)).toMatchObject({
      task_ref: "module/topic/active-task-4",
      task_index: 4,
      user_input: { answer: "frontier answer" },
      pause_source: "unload_beacon",
    });
  });

  it("strips heavy questions array from test unload payload to stay under 64KB beacon limit", () => {
    window.navigator.sendBeacon = undefined;
    window.TaskRenderer.getCurrentEffectiveTaskType.mockReturnValue("test");
    window.TestUI = {
      getUserAnswerPayload: vi.fn(() => ({
        type: "test",
        questions: [{ id: "q1", text: "x".repeat(80000) }],
        answers: { q1: 2 },
        text_answers: {},
      })),
    };
    const SessionControls = loadSessionControls();
    SessionControls.initBeforeUnloadGuard();

    window.dispatchEvent(new Event("pagehide"));

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [, opts] = global.fetch.mock.calls[0];
    const parsed = JSON.parse(opts.body);
    expect(parsed.user_input).toEqual({
      type: "test",
      answers: { q1: 2 },
      text_answers: {},
    });
    expect(parsed.user_input.questions).toBeUndefined();
    delete window.TestUI;
  });
});
