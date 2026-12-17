/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach, vi } from "vitest";
import fs from "fs";
import path from "path";

const stateCode = fs.readFileSync(
  path.resolve(process.cwd(), "frontend/S1/session-state.js"),
  "utf8"
);
const routesCode = fs.readFileSync(
  path.resolve(process.cwd(), "frontend/S1/routes.js"),
  "utf8"
);
const flowCode = fs.readFileSync(
  path.resolve(process.cwd(), "frontend/S1/session_flow.js"),
  "utf8"
);
const controlsCode = fs.readFileSync(
  path.resolve(process.cwd(), "frontend/S1/session-controls.js"),
  "utf8"
);

function loadS1Modules() {
  delete window.SessionState;
  delete window.SessionRoutes;
  delete window.SessionFlow;
  delete window.SessionControls;
  window.eval(stateCode);
  window.eval(routesCode);
  window.eval(flowCode);
  window.eval(controlsCode);
  return {
    SessionState: window.SessionState,
    SessionRoutes: window.SessionRoutes,
    SessionFlow: window.SessionFlow,
    SessionControls: window.SessionControls,
  };
}

describe("S1 ephemeral preview session exit flow", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <button id="back-to-complexes-btn" type="button">Back</button>
      <button id="finish-complex-btn" type="button">Finish</button>
      <button id="check-answer-btn" type="button">Check</button>
    `;
    window.history.replaceState({}, "", "/session/prev-42?return_to=%2Feditor%2F%3Fmodule%3Dm1%26topic%3Dt1");
    window.navigateWithTransition = vi.fn();
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve({ ok: true }) }));
    window.fetch = global.fetch;
    window.navigator.sendBeacon = vi.fn(() => true);
    window.NotificationUI = {
      confirm: vi.fn(() => Promise.resolve(true)),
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
      setButtonBusy: vi.fn(),
      openPauseModal: vi.fn(),
    };
    window.TaskRenderer = {
      renderTask: vi.fn(),
      getTaskSubtype: vi.fn(() => null),
      getRawTaskType: vi.fn(() => "click"),
      getCurrentEffectiveTaskType: vi.fn(() => "click"),
      showEvaluationResult: vi.fn(),
    };
    window.DraftStorage = {
      saveDraft: vi.fn(),
    };
  });

  it("exits preview session immediately on Back click without opening pause modal", async () => {
    const { SessionState, SessionControls } = loadS1Modules();
    SessionState.sessionId = "prev-42";
    SessionState.isPreview = true;
    SessionState.currentTask = { complex_id: "task_preview", is_preview: true };

    SessionControls.handleBackToListClick();
    await vi.waitFor(() => {
      expect(window.navigateWithTransition).toHaveBeenCalledWith("/editor/?module=m1&topic=t1");
    });

    expect(window.UIHelpers.openPauseModal).not.toHaveBeenCalled();
    expect(global.fetch).toHaveBeenCalledWith("/api/session/prev-42/cancel", { method: "POST" });
  });

  it("opens pause modal on Back click for regular complex sessions", () => {
    const { SessionState, SessionControls } = loadS1Modules();
    SessionState.sessionId = "cx-99";
    SessionState.isPreview = false;
    SessionState.currentTask = { complex_id: "anatomy-1", is_preview: false };

    SessionControls.handleBackToListClick();

    expect(window.UIHelpers.openPauseModal).toHaveBeenCalledTimes(1);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("skips NotificationUI.confirm in handleCancelSession for preview sessions", async () => {
    const { SessionState, SessionControls } = loadS1Modules();
    SessionState.sessionId = "prev-42";
    SessionState.currentTask = { complex_id: "task_preview", is_preview: true };

    await SessionControls.handleCancelSession();

    expect(window.NotificationUI.confirm).not.toHaveBeenCalled();
    expect(global.fetch).toHaveBeenCalledWith("/api/session/prev-42/cancel", { method: "POST" });
    expect(window.navigateWithTransition).toHaveBeenCalledWith("/editor/?module=m1&topic=t1");
  });

  it("hides duplicate finish-complex button in preview mode and restores it for regular sessions", () => {
    const { SessionState, SessionControls } = loadS1Modules();
    const finishBtn = document.getElementById("finish-complex-btn");

    SessionState.isPreview = true;
    SessionControls.syncPreviewExitUI();
    expect(finishBtn.classList.contains("hidden")).toBe(true);

    SessionState.isPreview = false;
    SessionState.currentTask = { complex_id: "anatomy-1", is_preview: false };
    SessionControls.syncPreviewExitUI();
    expect(finishBtn.classList.contains("hidden")).toBe(false);
  });

  it("cancels preview session instead of pausing it on beforeunload", () => {
    const { SessionState, SessionControls } = loadS1Modules();
    SessionState.sessionId = "prev-42";
    SessionState.isPreview = true;
    SessionState.currentTask = { complex_id: "task_preview", is_preview: true };

    SessionControls.initBeforeUnloadGuard();
    window.dispatchEvent(new Event("beforeunload"));

    expect(window.DraftStorage.saveDraft).not.toHaveBeenCalled();
    expect(window.navigator.sendBeacon).toHaveBeenCalledTimes(1);
    expect(window.navigator.sendBeacon).toHaveBeenCalledWith("/api/session/prev-42/cancel");
  });

  it("preserves return_to query parameter in buildSessionResultsUrl", () => {
    const { SessionFlow } = loadS1Modules();
    expect(SessionFlow.buildSessionResultsUrl("prev-42")).toBe(
      "/session/prev-42/results?return_to=%2Feditor%2F%3Fmodule%3Dm1%26topic%3Dt1"
    );
  });
});
