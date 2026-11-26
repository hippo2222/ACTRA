/* @vitest-environment jsdom */

import { describe, it, expect, beforeEach } from "vitest";
import fs from "fs";
import path from "path";

const scriptCode = fs.readFileSync(
  path.resolve(process.cwd(), "frontend/S1/ui-helpers.js"),
  "utf8"
);

function loadUiHelpers() {
  delete window.UIHelpers;
  window.eval(scriptCode);
  return window.UIHelpers;
}

describe("UIHelpers navigation visibility", () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <div id="status-banner"></div>
      <div id="task-content"></div>
      <button id="check-answer-btn" type="button"></button>
      <button id="next-task-btn" type="button" class="hidden"></button>
    `;
    window.SessionState = {
      paused: false,
      isLoading: false,
      canGoNext: false,
      currentTaskChecked: true,
    };
  });

  it("keeps the next-task button hidden until progression is allowed", () => {
    const UIHelpers = loadUiHelpers();
    const nextBtn = document.getElementById("next-task-btn");

    UIHelpers.setCanGoNext(false);
    expect(nextBtn.classList.contains("hidden")).toBe(true);
    expect(nextBtn.disabled).toBe(true);

    UIHelpers.setCanGoNext(true);
    expect(nextBtn.classList.contains("hidden")).toBe(false);
    expect(nextBtn.disabled).toBe(false);
  });

  it("syncs #s1-action-bar visibility with visible buttons or verdict pill", () => {
    document.body.innerHTML = `
      <div id="status-banner"></div>
      <div id="s1-action-bar" class="hidden" aria-hidden="true">
        <div id="toolbar-verdict-pill" class="hidden"></div>
        <button id="check-answer-btn" type="button" class="hidden"></button>
        <button id="next-task-btn" type="button" class="hidden"></button>
      </div>
    `;
    window.SessionState = {
      paused: false,
      isLoading: false,
      canGoNext: false,
      currentTaskChecked: false,
    };
    const UIHelpers = loadUiHelpers();
    const actionBar = document.getElementById("s1-action-bar");
    const checkBtn = document.getElementById("check-answer-btn");
    const pill = document.getElementById("toolbar-verdict-pill");

    UIHelpers.syncActionBarVisibility();
    expect(actionBar.classList.contains("hidden")).toBe(true);
    expect(actionBar.getAttribute("aria-hidden")).toBe("true");

    checkBtn.classList.remove("hidden");
    UIHelpers.syncActionBarVisibility();
    expect(actionBar.classList.contains("hidden")).toBe(false);
    expect(actionBar.getAttribute("aria-hidden")).toBe("false");

    checkBtn.classList.add("hidden");
    UIHelpers.syncActionBarVisibility();
    expect(actionBar.classList.contains("hidden")).toBe(true);

    pill.classList.remove("hidden");
    window.SessionState.currentTaskChecked = true;
    UIHelpers.setCanGoNext(true);
    expect(actionBar.classList.contains("hidden")).toBe(false);
  });

  it("syncs host [data-s1-action-slot] visibility along with #s1-action-bar", () => {
    document.body.innerHTML = `
      <div id="status-banner"></div>
      <div id="action-slot" class="s1-action-slot hidden" data-s1-action-slot="card-footer">
        <div id="s1-action-bar" class="hidden" aria-hidden="true" data-docked="card-footer">
          <div id="toolbar-verdict-pill" class="hidden"></div>
          <button id="check-answer-btn" type="button" class="hidden"></button>
          <button id="next-task-btn" type="button" class="hidden"></button>
        </div>
      </div>
    `;
    window.SessionState = {
      paused: false,
      isLoading: false,
      canGoNext: false,
      currentTaskChecked: false,
    };
    const UIHelpers = loadUiHelpers();
    const slot = document.getElementById("action-slot");
    const actionBar = document.getElementById("s1-action-bar");
    const checkBtn = document.getElementById("check-answer-btn");

    UIHelpers.syncActionBarVisibility();
    expect(actionBar.classList.contains("hidden")).toBe(true);
    expect(slot.classList.contains("hidden")).toBe(true);

    checkBtn.classList.remove("hidden");
    UIHelpers.syncActionBarVisibility();
    expect(actionBar.classList.contains("hidden")).toBe(false);
    expect(slot.classList.contains("hidden")).toBe(false);
  });

  it("labels #next-task-btn as 'Следующее' instead of 'К результатам' when smart_retry is scheduled even if qTotal === 1", () => {
    document.body.innerHTML = `
      <div id="status-banner"></div>
      <div id="s1-action-bar" class="hidden" aria-hidden="true">
        <div id="toolbar-verdict-pill" class="hidden"></div>
        <button id="check-answer-btn" type="button" class="hidden"></button>
        <button id="next-task-btn" type="button" class="hidden"><span class="truncate"></span></button>
        <button id="finish-complex-btn" type="button" class="hidden"></button>
      </div>
    `;
    window.SessionState = {
      paused: false,
      isLoading: false,
      canGoNext: true,
      currentTaskChecked: true,
      currentTask: { queue: { index: 0, total: 1 } },
      currentEvaluationResult: { details: { smart_retry: { scheduled: true, copies_added: 1 } } },
    };
    const UIHelpers = loadUiHelpers();
    UIHelpers.updateNextButtonState();
    const nextLabel = document.querySelector("#next-task-btn .truncate").textContent;
    expect(nextLabel).toBe("Следующее");
    expect(nextLabel).not.toBe("К результатам");

    window.SessionState.currentEvaluationResult = { details: { smart_retry: { scheduled: false, copies_added: 0 } } };
    UIHelpers.updateNextButtonState();
    expect(document.querySelector("#next-task-btn .truncate").textContent).toBe("К результатам");
  });
});
