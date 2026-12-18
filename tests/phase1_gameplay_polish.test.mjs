import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { JSDOM } from "jsdom";
import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const sessionControlsCode = fs.readFileSync(path.resolve(ROOT, "frontend/S1/session-controls.js"), "utf8");
const taskRendererCode = fs.readFileSync(path.resolve(ROOT, "frontend/S1/task-renderer.js"), "utf8");
const successEffectsCode = fs.readFileSync(path.resolve(ROOT, "frontend/S1/success-effects.js"), "utf8");
const mainCode = fs.readFileSync(path.resolve(ROOT, "frontend/S1/main.js"), "utf8");
const s2Html = fs.readFileSync(path.resolve(ROOT, "frontend/S2/index.html"), "utf8");
const s2Script = fs.readFileSync(path.resolve(ROOT, "frontend/assets/s2-results.js"), "utf8");
const imageLabelUiCode = fs.readFileSync(path.resolve(ROOT, "frontend/SequenceUI/ImageLabelUI.web.js"), "utf8");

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
  defineGlobal("Event", dom.window.Event);
  defineGlobal("KeyboardEvent", dom.window.KeyboardEvent);
  defineGlobal("MouseEvent", dom.window.MouseEvent);
  defineGlobal("navigator", dom.window.navigator);
  defineGlobal("sessionStorage", dom.window.sessionStorage);
  defineGlobal("localStorage", dom.window.localStorage);
  defineGlobal("requestAnimationFrame", dom.window.requestAnimationFrame);
  defineGlobal("cancelAnimationFrame", dom.window.cancelAnimationFrame);
}

describe("Phase 1 gameplay polish regressions & contracts", () => {
  const createdDoms = [];

  afterEach(() => {
    while (createdDoms.length > 0) {
      const dom = createdDoms.pop();
      dom.window.close();
    }
    vi.restoreAllMocks();
  });

  function createS1KeyboardHarness(options = {}) {
    const dom = new JSDOM(
      `<!DOCTYPE html><html><body>
        <div class="s1-toolbar">
          <button id="back-to-complexes-btn" type="button">Back</button>
          <div id="toolbar-verdict-pill" class="hidden"><span class="verdict-text"></span></div>
          <button id="check-answer-btn" type="button"><span class="truncate">Проверить</span></button>
          <button id="next-task-btn" class="hidden" type="button"><span class="truncate">Следующее</span></button>
        </div>
        <div id="status-banner" class="hidden"></div>
        <div id="pause-confirm-modal" class="hidden"></div>
        <div id="resume-modal" class="hidden"></div>
        <div id="s1-theory-modal" class="hidden"></div>
        <div id="task-content"></div>
        <div id="result-box" class="hidden">
          <div id="result-inner">
            <div id="result-header"><div id="result-icon-wrap"><span id="result-icon"></span></div><h3 id="result-title"></h3></div>
            <div id="result-body">
              <p id="result-message"></p>
              <p id="result-details"></p>
              <div id="result-keywords" class="hidden"></div>
              <div id="result-user-answer" class="hidden"></div>
              <div id="result-decision-context" class="hidden"></div>
              <div id="result-reference" class="hidden"><h4 id="result-reference-title"></h4><p id="result-reference-text"></p></div>
              <div id="result-decision-actions" class="hidden">
                <button id="result-decision-accept" type="button">Accept</button>
                <button id="result-decision-reject" type="button">Reject</button>
              </div>
            </div>
          </div>
        </div>
      </body></html>`,
      { url: "http://127.0.0.1:8000/session/sess-p1", runScripts: "dangerously" }
    );
    createdDoms.push(dom);
    bindGlobals(dom);

    const w = dom.window;
    w.SessionState = {
      isLoading: false,
      sessionId: "sess-p1",
      paused: false,
      canGoNext: false,
      currentTaskChecked: false,
      pendingManualJudgement: false,
      skipBeforeUnloadPrompt: false,
      currentTask: {
        task_id: "t1",
        task_ref: "m1/t1/t1",
        iteration: 1,
        type: options.taskType || "open_answer",
        task_data: { type: options.taskType || "open_answer", content: {} },
        queue: { index: 0, total: 2 },
      },
      currentEvaluationResult: null,
    };
    w.SessionAPI = {
      submitAnswer: vi.fn().mockResolvedValue({
        status: 200,
        data: { ok: true, result: { success: true, message: "OK" } },
      }),
      nextTask: vi.fn().mockResolvedValue({
        status: 200,
        data: { ok: true, task: { task_id: "t2", iteration: 1, queue: { index: 1, total: 2 }, task_data: { type: "open_answer" } } },
      }),
      getIterationResults: vi.fn().mockResolvedValue({
        status: 200,
        data: { ok: true, results: { iteration: 1, has_next_iteration: true, tasks: [] } },
      }),
    };
    w.UIHelpers = {
      showStatus: vi.fn(),
      showRetryOption: vi.fn(),
      showResumeModal: vi.fn(),
      hideResumeModal: vi.fn(),
      setPauseInFlight: vi.fn(),
      setCanGoNext: vi.fn((val) => {
        w.SessionState.canGoNext = !!val;
      }),
      setLoading: vi.fn((val) => {
        w.SessionState.isLoading = !!val;
      }),
      showTaskSkeleton: vi.fn(),
      setPausedUI: vi.fn(),
      setButtonBusy: vi.fn(),
    };
    w.TaskRenderer = {
      renderTask: vi.fn(),
      getTaskSubtype: vi.fn(() => null),
      getRawTaskType: vi.fn(() => options.taskType || "open_answer"),
      getCurrentEffectiveTaskType: vi.fn(() => options.taskType || "open_answer"),
      getCurrentAnswerPayload: vi.fn(() => ({ answer: "answer", text: "answer" })),
      showEvaluationResult: vi.fn((res) => {
        w.SessionState.currentTaskChecked = !!res;
      }),
      applyTaskCheckFeedback: vi.fn(),
    };
    w.OpenAnswerUI = {
      isAnswerValid: vi.fn(() => true),
      getUserAnswerPayload: vi.fn(() => ({ answer: "answer" })),
      applyCheckFeedback: vi.fn(),
    };
    w.DraftStorage = { saveDraft: vi.fn(), clearDraft: vi.fn(), buildTaskKey: () => "k1" };
    w.SessionRoutes = { MAIN: "/main", COMPLEXES: "/complexes" };
    w.SessionFlow = { handleNextTaskCompletion: vi.fn(() => ({ handled: false })) };
    w.NotificationUI = { confirm: vi.fn().mockResolvedValue(true) };
    w.SuccessEffects = { recordSuccess: vi.fn(), recordFailure: vi.fn(), playResultEffects: vi.fn() };
    w.navigateWithTransition = vi.fn();

    w.eval(sessionControlsCode);
    w.SessionControls.initKeyboardControls();
    return { dom, w, doc: w.document };
  }

  it("applies 5-tier keyboard guards: Enter submits/advances, blocks inputs except Ctrl+Enter, ignores open modals & buttons, maps 1..9 & judgement", async () => {
    const { w, doc } = createS1KeyboardHarness({ taskType: "test" });
    const taskContent = doc.getElementById("task-content");
    taskContent.innerHTML = `
      <label data-testui-option-index="0">Opt 1</label>
      <label data-testui-option-index="1">Opt 2</label>
      <textarea id="free-text"></textarea>
    `;
    const opt2Click = vi.fn();
    taskContent.querySelector('[data-testui-option-index="1"]').addEventListener("click", opt2Click);

    // 1. Digit 2 selects TestUI option index 1 when not typing
    doc.dispatchEvent(new w.KeyboardEvent("keydown", { key: "2", bubbles: true, cancelable: true }));
    expect(opt2Click).toHaveBeenCalledTimes(1);

    // 2. Digit 2 & plain Enter inside textarea do NOT trigger option select or submit
    const ta = doc.getElementById("free-text");
    ta.focus();
    ta.dispatchEvent(new w.KeyboardEvent("keydown", { key: "2", bubbles: true, cancelable: true }));
    ta.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(opt2Click).toHaveBeenCalledTimes(1);
    expect(w.SessionAPI.submitAnswer).not.toHaveBeenCalled();

    // 3. Focused native button ignores global Enter hijack
    const backBtn = doc.getElementById("back-to-complexes-btn");
    backBtn.focus();
    backBtn.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(w.SessionAPI.submitAnswer).not.toHaveBeenCalled();

    // 4. Open modal blocks all shortcuts including Enter and Ctrl+Enter
    doc.getElementById("pause-confirm-modal").classList.remove("hidden");
    ta.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
    doc.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(w.SessionAPI.submitAnswer).not.toHaveBeenCalled();

    // Close modal -> Ctrl+Enter in textarea submits
    doc.getElementById("pause-confirm-modal").classList.add("hidden");
    w.TaskRenderer.getCurrentEffectiveTaskType.mockReturnValue("open_answer");
    ta.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(w.SessionAPI.submitAnswer).toHaveBeenCalledTimes(1);
    expect(w.SessionState.isLoading).toBe(false);

    // 5. After check & canGoNext, Enter advances
    w.SessionState.currentTaskChecked = true;
    w.SessionState.canGoNext = true;
    ta.blur();
    doc.body.focus();
    doc.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
    expect(w.SessionAPI.nextTask).toHaveBeenCalledTimes(1);
  });

  it("maps keys 1 and 2 to manual judgement buttons and blocks Enter while pendingManualJudgement", () => {
    const { w, doc } = createS1KeyboardHarness({ taskType: "click" });
    w.SessionState.pendingManualJudgement = true;
    w.SessionState.currentTaskChecked = false;
    w.SessionState.canGoNext = false;

    const acceptBtn = doc.createElement("button");
    acceptBtn.className = "clickui-judgement-btn-accept";
    const rejectBtn = doc.createElement("button");
    rejectBtn.className = "clickui-judgement-btn-reject";
    doc.getElementById("task-content").appendChild(acceptBtn);
    doc.getElementById("task-content").appendChild(rejectBtn);

    const onAccept = vi.fn();
    const onReject = vi.fn();
    acceptBtn.addEventListener("click", onAccept);
    rejectBtn.addEventListener("click", onReject);

    // In JSDOM offsetParent is null unless style.position === 'fixed'; verify fallback to handleUserJudgementChoice or visible style
    acceptBtn.style.position = "fixed";
    rejectBtn.style.position = "fixed";

    doc.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(w.SessionAPI.submitAnswer).not.toHaveBeenCalled();
    expect(w.SessionAPI.nextTask).not.toHaveBeenCalled();

    doc.dispatchEvent(new w.KeyboardEvent("keydown", { key: "1", bubbles: true, cancelable: true }));
    expect(onAccept).toHaveBeenCalledTimes(1);

    doc.dispatchEvent(new w.KeyboardEvent("keydown", { key: "2", bubbles: true, cancelable: true }));
    expect(onReject).toHaveBeenCalledTimes(1);
  });

  it("ignores S1 hotkeys while TestUI / OpenAnswerUI lightbox dialog is open", () => {
    const { w, doc } = createS1KeyboardHarness({ taskType: "test" });
    const lightbox = doc.createElement("div");
    lightbox.className = "fixed inset-0 z-[60] flex items-center justify-center";
    lightbox.setAttribute("role", "dialog");
    lightbox.setAttribute("aria-modal", "true");
    doc.body.appendChild(lightbox);

    doc.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(w.SessionAPI.submitAnswer).not.toHaveBeenCalled();
  });

  it("preserves image_labeling #result-user-answer chips instead of wiping them in showEvaluationResult, and runs WAAPI entrance", () => {
    const dom = new JSDOM(
      `<!DOCTYPE html><html><body>
        <div id="toolbar-verdict-pill" class="hidden"><span class="material-symbols-outlined verdict-icon"></span><span class="verdict-text"></span></div>
        <div id="result-box" class="hidden">
          <div id="result-inner">
            <div id="result-header"><div id="result-icon-wrap"><span id="result-icon"></span></div><h3 id="result-title"></h3></div>
            <div id="result-body">
              <p id="result-message"></p>
              <p id="result-details"></p>
              <div id="result-keywords" class="hidden"></div>
              <div id="result-user-answer" class="hidden"></div>
              <div id="result-decision-context" class="hidden"></div>
              <div id="result-reference" class="hidden"><h4 id="result-reference-title"></h4><p id="result-reference-text"></p></div>
              <div id="result-decision-actions" class="hidden">
                <button id="result-decision-accept" type="button"></button>
                <button id="result-decision-reject" type="button"></button>
              </div>
            </div>
          </div>
        </div>
        <div id="task-context"><h2 id="task-title"></h2><p id="task-description"></p><div id="task-tags"></div></div>
        <div id="task-content"></div>
      </body></html>`,
      { url: "http://127.0.0.1:8000/session/sess-1", runScripts: "dangerously" }
    );
    createdDoms.push(dom);
    bindGlobals(dom);

    const w = dom.window;
    w.SessionState = {
      currentTask: { task_id: "img1", type: "image_labeling", task_data: { type: "image_labeling", content: { zones: [] } } },
      currentTaskChecked: false,
    };
    w.UIHelpers = {
      setCanGoNext: vi.fn(),
      showStatus: vi.fn(),
      updateProgress: vi.fn(),
      updateTaskTitle: vi.fn(),
    };
    w.ImageLabelUI = { render: vi.fn(), applyCheckFeedback: vi.fn(), renderReviewComparison: vi.fn() };
    w.SuccessEffects = undefined;
    w.eval(taskRendererCode);

    const taskContent = w.document.getElementById("task-content");
    taskContent.innerHTML = '<div data-prev-task="1"></div>';
    const animateSpy = vi.fn(() => ({ cancel: vi.fn() }));
    taskContent.animate = animateSpy;
    w.matchMedia = vi.fn(() => ({ matches: false }));

    w.TaskRenderer.renderTask({
      task_id: "img1",
      type: "image_labeling",
      title: "Labeling",
      description: "Desc",
      task_data: { type: "image_labeling", content: { zones: [] } },
      queue: { index: 0, total: 1 },
    });
    expect(animateSpy).toHaveBeenCalledTimes(1);
    expect(taskContent.classList.contains("task-entering")).toBe(false);

    w.TaskRenderer.showEvaluationResult({
      success: false,
      message: "Некоторые области заполнены неверно",
      details: {
        zone_results: {
          z1: { is_correct: false, label: "Liver", actual: "Spleen", expected: "Liver" },
        },
      },
    });

    const userAnswerBox = w.document.getElementById("result-user-answer");
    expect(userAnswerBox.classList.contains("hidden")).toBe(false);
    expect(userAnswerBox.textContent).toContain("Spleen");
    expect(userAnswerBox.textContent).toContain("Liver");
  });

  it("redirects SuccessEffects from hidden #result-box onto visible #toolbar-verdict-pill", () => {
    const dom = new JSDOM(
      `<!DOCTYPE html><html><body>
        <div id="toolbar-verdict-pill" class="flex"><span class="verdict-text">Ошибка</span></div>
        <div id="result-box" class="hidden"><div id="result-inner"><h3 id="result-title"></h3></div></div>
        <div id="task-content"><div>Active card</div></div>
      </body></html>`,
      { url: "http://127.0.0.1:8000/session/sess-1", runScripts: "dangerously" }
    );
    createdDoms.push(dom);
    bindGlobals(dom);
    dom.window.eval(successEffectsCode);

    dom.window.SuccessEffects.shakeResultBox();
    dom.window.SuccessEffects.glowResultBox(false);

    expect(dom.window.document.getElementById("result-box").classList.contains("anim-shake")).toBe(false);
    expect(dom.window.document.getElementById("toolbar-verdict-pill").classList.contains("anim-shake")).toBe(true);
    expect(dom.window.document.getElementById("toolbar-verdict-pill").classList.contains("result-glow-error")).toBe(true);
  });

  it("consumes S1 prefetched next task once from sessionStorage without duplicate GET /current_task", async () => {
    const dom = new JSDOM(
      `<!DOCTYPE html><html><body>
        <div id="status-banner"></div>
        <div id="session-id-label"></div>
        <button id="s1-theory-btn" class="hidden"></button>
      </body></html>`,
      { url: "http://127.0.0.1:8000/session/sess-fast", runScripts: "dangerously" }
    );
    createdDoms.push(dom);
    bindGlobals(dom);

    const w = dom.window;
    w.SessionState = { state: { sessionId: null, currentTask: null } };
    w.SessionAPI = { getCurrentTask: vi.fn() };
    w.UIHelpers = {
      showStatus: vi.fn(),
      showRetryOption: vi.fn(),
      showResumeModal: vi.fn(),
      hideResumeModal: vi.fn(),
      setPaused: vi.fn(),
      setLoading: vi.fn(),
      setCanGoNext: vi.fn(),
      openPauseModal: vi.fn(),
      closePauseModal: vi.fn(),
    };
    w.TaskRenderer = {
      renderTask: vi.fn(),
      restoreCheckedTaskState: vi.fn(),
      restoreDraftToUI: vi.fn(),
      restoreViewStateToUI: vi.fn(),
      pickEffectiveTaskType: vi.fn(() => "open_answer"),
    };
    w.SessionControls = {
      handleCheckAnswerClick: vi.fn(),
      handleSubmitAnswer: vi.fn(),
      handleUserJudgementChoice: vi.fn(),
      handleNextTask: vi.fn(),
      handleCancelSession: vi.fn(),
      handlePauseConfirm: vi.fn(),
      handleResumeConfirm: vi.fn(),
      handleDiscardSession: vi.fn(),
      initTestSubmitGuard: vi.fn(),
      initKeyboardControls: vi.fn(),
      initUiStateAutosave: vi.fn(),
      refreshCheckButtonState: vi.fn(),
      initBeforeUnloadGuard: vi.fn(),
      resetUiStateAutosaveTracking: vi.fn(),
      consumePendingUnloadPauseMarker: vi.fn(() => false),
      navigateWithoutPrompt: vi.fn(),
    };
    w.SessionRoutes = { MAIN: "/main", COMPLEXES: "/complexes", SESSION_RESULTS: (id) => `/session/${id}/results` };
    w.SessionValidation = { validateSessionId: vi.fn(() => ({ valid: true })) };
    w.fetch = vi.fn().mockResolvedValue({ ok: true, json: vi.fn().mockResolvedValue({ ok: true, item: null }) });

    w.sessionStorage.setItem(
      "actra_s1_prefetched_task_v1:sess-fast",
      JSON.stringify({
        ts: Date.now(),
        sessionId: "sess-fast",
        payload: {
          ok: true,
          paused: false,
          task: { task_id: "t-fast", iteration: 2, task_data: { type: "open_answer", content: {} }, queue: { index: 0, total: 1 } },
        },
      })
    );

    w.eval(mainCode);
    await w.Main.loadInitialTask();

    expect(w.SessionAPI.getCurrentTask).not.toHaveBeenCalled();
    expect(w.TaskRenderer.renderTask).toHaveBeenCalledTimes(1);
    expect(w.TaskRenderer.renderTask.mock.calls[0][0].task_id).toBe("t-fast");
    expect(w.sessionStorage.getItem("actra_s1_prefetched_task_v1:sess-fast")).toBeNull();
  });

  it("consumes S2 prefetched iteration results once and advances via POST /task/next without redundant POST /resume", async () => {
    const markup = s2Html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
    const dom = new JSDOM(markup, {
      url: "http://127.0.0.1:8000/session/sess-s2/iteration/1",
      runScripts: "dangerously",
    });
    createdDoms.push(dom);
    bindGlobals(dom);

    dom.window.sessionStorage.setItem(
      "actra_s2_prefetched_results_v1:sess-s2:1",
      JSON.stringify({
        ts: Date.now(),
        sessionId: "sess-s2",
        iteration: 1,
        results: {
          iteration: 1,
          has_next_iteration: true,
          total_tasks: 1,
          successful_tasks: 1,
          failed_tasks: 0,
          success_rate: 1,
          iteration_results: [{ task_ref: "m/t/1", task_id: "1", task_name: "Task 1", success: true }],
        },
      })
    );

    const fetchMock = vi.fn().mockImplementation(async (url) => {
      if (String(url).includes("/task/next")) {
        return {
          ok: true,
          json: async () => ({
            ok: true,
            task: { task_id: "task-iter2", iteration: 2, task_data: { type: "test" }, queue: { index: 0, total: 1 } },
          }),
        };
      }
      return { ok: true, json: async () => ({ ok: true }) };
    });
    dom.window.fetch = fetchMock;
    defineGlobal("fetch", fetchMock);
    dom.window.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
    dom.window.cancelAnimationFrame = (id) => clearTimeout(id);
    dom.window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
    dom.window.NotificationUI = { confirm: async () => true, toast: () => ({ dismiss() {} }) };
    dom.window.CelebrationEffects = { animateCounter: vi.fn(), createProgressRing: () => dom.window.document.createElement("div"), celebrate: vi.fn() };
    dom.window.navigateWithTransition = vi.fn();

    dom.window.eval(s2Script);
    await dom.window.S2Page.init();
    await new Promise((r) => setTimeout(r, 10));

    // Did not call GET /iteration-results because prefetched cache was fresh!
    const iterResultGets = fetchMock.mock.calls.filter((c) => String(c[0]).includes("/iteration-results"));
    expect(iterResultGets).toHaveLength(0);
    expect(dom.window.sessionStorage.getItem("actra_s2_prefetched_results_v1:sess-s2:1")).toBeNull();

    // Clicking Continue calls POST /task/next directly without POST /resume, and seeds S1 cache!
    const continueBtn = dom.window.document.getElementById("continue-btn");
    continueBtn.click();
    await new Promise((r) => setTimeout(r, 20));

    const calledUrls = fetchMock.mock.calls.map((c) => String(c[0]));
    expect(calledUrls.some((u) => u.includes("/resume"))).toBe(false);
    expect(calledUrls.some((u) => u.includes("/task/next"))).toBe(true);
    const cachedNext = JSON.parse(dom.window.sessionStorage.getItem("actra_s1_prefetched_task_v1:sess-s2") || "null");
    expect(cachedNext?.payload?.task?.task_id).toBe("task-iter2");
  });

  it("scrolls and focuses first missing ImageLabelUI zone before allowing forced submit", () => {
    const dom = new JSDOM(`<!DOCTYPE html><html><body><div id="host"></div></body></html>`, {
      url: "http://127.0.0.1:8000/session/sess-lbl",
      runScripts: "dangerously",
    });
    createdDoms.push(dom);
    bindGlobals(dom);
    dom.window.eval(imageLabelUiCode);

    const host = dom.window.document.getElementById("host");
    dom.window.ImageLabelUI.render(host, {
      task_id: "il1",
      difficulty: 2,
      task_data: {
        type: "image_labeling",
        content: {
          image_url: "data:image/png;base64,iVBORw0KGgo=",
          zones: [
            { id: "z1", label: "A", rect: { x: 10, y: 10, width: 20, height: 10 } },
            { id: "z2", label: "B", rect: { x: 40, y: 40, width: 20, height: 10 } },
          ],
        },
      },
    });

    const imgEl = host.querySelector("img");
    if (imgEl && typeof imgEl.onload === "function") {
      Object.defineProperty(imgEl, "naturalWidth", { value: 800, configurable: true });
      Object.defineProperty(imgEl, "naturalHeight", { value: 600, configurable: true });
      imgEl.onload();
    }

    const firstOverlay = host.querySelector('[data-zone-id="z1"]');
    const firstInput = firstOverlay.querySelector('input[data-zone-input-index="0"]');
    const scrollSpy = vi.fn();
    const focusSpy = vi.fn();
    firstOverlay.scrollIntoView = scrollSpy;
    firstInput.focus = focusSpy;

    const res1 = dom.window.ImageLabelUI.validateBeforeSubmit();
    expect(res1.valid).toBe(false);
    expect(scrollSpy).toHaveBeenCalledTimes(1);
    expect(focusSpy).toHaveBeenCalledTimes(1);

    const res2 = dom.window.ImageLabelUI.validateBeforeSubmit();
    expect(res2.valid).toBe(true);
  });

  it("mounts ImageLabelUI L2 #lvl2-sidebar on image load and caps resetZoom() upscaling at <= 2.5", () => {
    const dom = new JSDOM(`<!DOCTYPE html><html><body><div id="host"></div></body></html>`, {
      url: "http://127.0.0.1:8000/session/sess-lbl-zoom",
      runScripts: "dangerously",
    });
    createdDoms.push(dom);
    bindGlobals(dom);
    dom.window.eval(imageLabelUiCode);

    const host = dom.window.document.getElementById("host");
    dom.window.ImageLabelUI.render(host, {
      task_id: "il-small",
      difficulty: 2,
      task_data: {
        type: "image_labeling",
        content: {
          image_url: "data:image/png;base64,iVBORw0KGgo=",
          zones: [
            { id: "z1", label: "Clavicle", rect: { x: 10, y: 10, width: 20, height: 10 } },
            { id: "z2", label: "Scapula", rect: { x: 40, y: 40, width: 20, height: 10 } },
          ],
        },
      },
    });

    const viewport = host.querySelector("#player-viewport");
    Object.defineProperty(viewport, "clientWidth", { value: 800, configurable: true });
    Object.defineProperty(viewport, "clientHeight", { value: 600, configurable: true });

    const imgEl = host.querySelector("#player-main-image");
    Object.defineProperty(imgEl, "naturalWidth", { value: 100, configurable: true });
    Object.defineProperty(imgEl, "naturalHeight", { value: 100, configurable: true });
    imgEl.dispatchEvent(new dom.window.Event("load"));

    expect(host.querySelector("#lvl2-sidebar")).not.toBeNull();
    expect(host.querySelector("#lvl2-progress-counter")?.textContent || "").toContain("0");
    expect(host.querySelector("#lvl2-progress-bar")).not.toBeNull();
    expect(host.querySelectorAll("#lvl2-zones-list > *").length).toBe(2);

    const canvasContainer = host.querySelector("#player-canvas-container");
    const scaleMatch = String(canvasContainer?.style?.transform || "").match(/scale\(([\d.]+)\)/);
    const scaleVal = scaleMatch ? parseFloat(scaleMatch[1]) : 1;
    expect(scaleVal).toBeGreaterThan(1);
    expect(scaleVal).toBeLessThanOrEqual(2.5);
  });

  it("does not spawn #success-confetti-canvas inside workspace during SuccessEffects.playResultEffects", () => {
    const { dom, w, doc } = createS1KeyboardHarness({ taskType: "open_answer" });
    w.eval(successEffectsCode);

    w.SuccessEffects.playResultEffects(true);
    expect(doc.querySelectorAll("#success-confetti-canvas").length).toBe(0);

    w.SuccessEffects.playResultEffects(false);
    expect(doc.querySelectorAll("#success-confetti-canvas").length).toBe(0);
    expect(typeof w.SuccessEffects.launchConfetti).toBe("function");
    expect(dom).toBeTruthy();
  });

  it("removes flags, corner badges, legend item, and .s1-attention-flash from TestUI", () => {
    const dom = new JSDOM(
      `<!DOCTYPE html><html><body><div id="app"></div><aside><ol id="question-panel-list"></ol></aside></body></html>`,
      { runScripts: "outside-only", url: "http://127.0.0.1:8000/session/test-ui-p15" }
    );
    createdDoms.push(dom);
    bindGlobals(dom);
    const w = dom.window;

    w.eval(fs.readFileSync(path.resolve(ROOT, "frontend/TestUI/testui-core.js"), "utf8"));
    w.eval(fs.readFileSync(path.resolve(ROOT, "frontend/TestUI/testui-layout.js"), "utf8"));
    w.eval(fs.readFileSync(path.resolve(ROOT, "frontend/TestUI/TestUI.sidebar.js"), "utf8"));
    w.eval(`
      var TestUIQuestion = window.TestUIQuestion = {
        createQuestionRenderer: function (_state, main) {
          return {
            renderQuestionView: function () {
              main.innerHTML = '<div data-testui="stub-question"></div>';
            }
          };
        }
      };
    `);
    w.eval(`${fs.readFileSync(path.resolve(ROOT, "frontend/TestUI/TestUI.web.js"), "utf8")}\nwindow.TestUI = TestUI;`);

    w.TestUI.render(w.document.getElementById("app"), {
      task_type: "test",
      difficulty: 1,
      task_data: {
        task_type: "test",
        content: {
          test_type: "single_choice",
          questions: [
            { id: "q1", text: "First", answers: [{ text: "A", correct: true }, { text: "B", correct: false }] },
            { id: "q2", text: "Second", answers: [{ text: "A", correct: true }, { text: "B", correct: false }] },
          ],
        },
      },
    });

    const bodyText = w.document.body.textContent || "";
    expect(bodyText).not.toContain("Отмечен");
    expect(bodyText).not.toContain("⚑");
    expect(w.document.querySelector('[data-testui="flag-button"]')).toBeNull();

    const sidebarButtons = Array.from(w.document.querySelectorAll("#question-panel-list button"));
    expect(sidebarButtons).toHaveLength(2);
    for (const btn of sidebarButtons) {
      expect(btn.textContent?.trim()).toMatch(/^[12]$/);
    }

    w.TestUI.restoreInput({ answers: { q1: 0 } });
    w.TestUI.setPendingUnansweredQuestionIds(["q2"]);
    expect(w.document.querySelectorAll(".s1-attention-flash").length).toBe(0);
    expect(w.TestUI.getAnswerProgress()?.answeredCount).toBe(1);
    expect(w.TestUI.getAnswerProgress()?.totalQuestions).toBe(2);
  });

  it("keeps ClickUI live markers constant in screen space across zoom and aligns review toolbar mode switch before metrics", () => {
    const dom = new JSDOM(`<!DOCTYPE html><html><body><div id="app"></div></body></html>`, {
      url: "http://127.0.0.1:8000/session/click-p15",
      runScripts: "dangerously",
    });
    createdDoms.push(dom);
    bindGlobals(dom);

    dom.window.PointerEvent = dom.window.PointerEvent || dom.window.MouseEvent;
    dom.window.requestAnimationFrame = (cb) => setTimeout(cb, 0);
    dom.window.cancelAnimationFrame = (id) => clearTimeout(id);
    dom.window.TaskMetadataPanel = {
      create() {
        return {
          rootEl: dom.window.document.createElement("div"),
          api: { collect: () => null, setLocked: () => {}, updateAnnotationTotals: () => {} },
        };
      },
    };
    dom.window.eval(fs.readFileSync(path.resolve(ROOT, "frontend/ClickUI/ClickUI.web.js"), "utf8"));

    const container = dom.window.document.getElementById("app");
    dom.window.ClickUI.render(
      container,
      {
        task_type: "click",
        difficulty: 1,
        task_data: {
          task_type: "click",
          _difficulty_level: 1,
          content: {
            prompt: "Найдите зону",
            image_url: "data:image/png;base64,iVBORw0KGgo=",
            mode: "click",
            annotations: [
              { type: "polygon", label: "Zone 1", points: [[20, 20], [40, 20], [40, 40], [20, 40]] },
            ],
          },
        },
      },
      { runtimeMode: true }
    );

    // Mock live canvas size & restore click marker
    const imgEl = container.querySelector('[data-clickui="viewport"] img');
    if (imgEl) {
      Object.defineProperty(imgEl, "naturalWidth", { value: 800, configurable: true });
      Object.defineProperty(imgEl, "naturalHeight", { value: 600, configurable: true });
      imgEl.dispatchEvent(new dom.window.Event("load"));
    }

    dom.window.ClickUI.restoreInput({
      clicks: [{ x: 30, y: 30 }],
      action_history: [{ kind: "click" }],
    });
    const zoomInBtn = container.querySelector('button[title="Увеличить"]');
    expect(zoomInBtn).not.toBeNull();
    for (let i = 0; i < 6; i += 1) zoomInBtn.click();

    const state = dom.window.ClickUI.getState();
    expect(state.zoom).toBeGreaterThanOrEqual(2);
    const liveDot = container.querySelector(".clickui-marker-entry");
    expect(liveDot).not.toBeNull();
    const cssWidth = parseFloat(liveDot.style.width);
    expect(cssWidth * state.zoom).toBeCloseTo(20, 0.5);

    // Trigger review toolbar & SVG markers
    dom.window.ClickUI.applyCheckFeedback({
      success: false,
      details: {
        found_targets: [],
        missed_targets: [0],
        off_target_clicks: [0],
      },
    });
    const reviewToolbar = container.querySelector('[data-clickui="result-viewport-toolbar"]');
    const modeSwitch = reviewToolbar?.querySelector('[data-clickui="result-mode-switch"]');
    expect(reviewToolbar).not.toBeNull();
    expect(modeSwitch).not.toBeNull();
    expect(reviewToolbar.firstElementChild).toBe(modeSwitch);

    const reviewGroups = container.querySelectorAll(".clickui-review-marker");
    expect(reviewGroups.length).toBeGreaterThan(0);
    const initialOuterRadii = [];
    for (const grp of reviewGroups) {
      expect(grp.getAttribute("data-base-radius")).toBe("10");
      const outer = grp.querySelector('[data-role="outer"]');
      const rVal = parseFloat(outer?.getAttribute("r") || "0");
      expect(rVal).toBeGreaterThan(0);
      initialOuterRadii.push(rVal);
    }

    const reviewZoomIn = container.querySelector('[data-clickui="result-zoom-in"]');
    expect(reviewZoomIn).not.toBeNull();
    reviewZoomIn.click();
    reviewZoomIn.click();
    const rescaledOuterR = parseFloat(
      container.querySelector('.clickui-review-marker [data-role="outer"]')?.getAttribute("r") || "0"
    );
    expect(rescaledOuterR).toBeLessThan(initialOuterRadii[0]);
    expect(rescaledOuterR).toBeGreaterThan(0);
  });
});
